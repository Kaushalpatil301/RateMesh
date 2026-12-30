import test, { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import supertest from 'supertest';
import { app } from '../server.js';
import { mergeSources, calculateMedian } from '../consensus.js';
import { validateProviderData, RatesQuerySchema } from '../validator.js';
import { ForexCache, defaultForexCache } from '../cache.js';
import { QuotaStore } from '../quotaStore.js';
import { CircuitBreaker, retryWithBackoff } from '../circuitBreaker.js';
import { PROVIDER_CIRCUIT_BREAKERS, resetCircuitBreakers } from '../sources.js';
import { createRateLimiter } from '../rateLimiter.js';
import { getPremiumStatus, tryPremium } from '../premium.js';

const request = supertest(app);

function makeTempQuotaPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ratemesh-quota-'));
  return { dir, filePath: path.join(dir, 'quota.json') };
}

function makeMockUpstreamFetch(ratesByBase = {}) {
  return async (url) => {
    const urlStr = String(url);
    const nowSec = Math.floor(Date.now() / 1000);
    const today = new Date().toISOString().slice(0, 10);

    if (urlStr.includes('open.er-api.com')) {
      const base = urlStr.split('/').pop();
      const rates = ratesByBase[base]?.erApi;
      if (!rates) return new Response(JSON.stringify({ result: 'error' }), { status: 503 });
      return new Response(JSON.stringify({
        result: 'success',
        time_last_update_unix: nowSec - 60,
        rates
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (urlStr.includes('currency-api')) {
      const match = urlStr.match(/currencies\/([a-z]{3})\.json/i);
      const base = match ? match[1].toUpperCase() : 'USD';
      const rates = ratesByBase[base]?.fawaz;
      if (!rates) return new Response('not found', { status: 503 });
      const lower = base.toLowerCase();
      return new Response(JSON.stringify({
        date: today,
        [lower]: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k.toLowerCase(), v]))
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (urlStr.includes('frankfurter.dev')) {
      const u = new URL(urlStr);
      const base = u.searchParams.get('base') || 'USD';
      const rates = ratesByBase[base]?.frankfurter;
      if (!rates) return new Response('unavailable', { status: 503 });
      return new Response(JSON.stringify({
        date: today,
        base,
        rates
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    throw new Error(`Unexpected URL in mock fetch: ${urlStr}`);
  };
}

describe('RateMesh Reliability & Consensus Unit Tests', () => {
  const tempDirs = [];

  afterEach(() => {
    while (tempDirs.length) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it('FP-21: aggregates cleanly when all providers succeed', () => {
    const now = Date.now();
    const mockSources = [
      { name: 'open.er-api.com', rates: { EUR: 0.90, GBP: 0.75 }, asOf: now - 1000 },
      { name: 'fawazahmed0/currency-api', rates: { EUR: 0.901, GBP: 0.751 }, asOf: now - 2000 },
      { name: 'frankfurter (ECB)', rates: { EUR: 0.899, GBP: 0.749 }, asOf: now - 3000 }
    ];

    const { rates, freshnessMetrics } = mergeSources(mockSources, ['EUR', 'GBP']);
    assert.ok(rates.EUR);
    assert.ok(rates.GBP);
    assert.strictEqual(rates.EUR.disputed, false);
    assert.strictEqual(rates.EUR.agreeingSources, 3);
    assert.strictEqual(freshnessMetrics.overallFreshness, 'fresh');
  });

  it('FP-22: continues seamlessly when one provider fails', () => {
    const now = Date.now();
    const mockHealthySources = [
      { name: 'open.er-api.com', rates: { EUR: 0.90, INR: 90.0 }, asOf: now - 1000 },
      { name: 'frankfurter (ECB)', rates: { EUR: 0.902, INR: 90.1 }, asOf: now - 2000 }
    ];

    const { rates } = mergeSources(mockHealthySources, ['EUR', 'INR']);
    assert.ok(rates.EUR);
    assert.ok(rates.INR);
    assert.strictEqual(rates.EUR.agreeingSources, 2);
    assert.strictEqual(rates.EUR.disputed, false);
  });

  it('FP-23: serves last-known-good cache if all live providers fail', async () => {
    const testCache = new ForexCache({ ttlMs: 100, swrMs: 50 });
    testCache.set('USD', {
      ok: [{ name: 'open.er-api.com', rates: { EUR: 0.89 }, asOf: Date.now() - 5000 }],
      failed: [],
      fetchedAt: Date.now() - 5000
    });

    const failingFetch = async () => ({ ok: [], failed: [{ name: 'all', error: 'down' }] });
    const snap = await testCache.get('USD', failingFetch);

    assert.ok(snap);
    assert.strictEqual(snap.fromCache, true);
    assert.strictEqual(snap.allFailed, true);
    assert.strictEqual(snap.ok[0].rates.EUR, 0.89);
  });

  it('FP-24: returns null from cache on cold start total outage', async () => {
    const emptyCache = new ForexCache();
    const failingFetch = async () => ({ ok: [], failed: [{ name: 'all', error: 'Network timeout' }] });
    const snap = await emptyCache.get('CAD', failingFetch);
    assert.strictEqual(snap, null);
  });

  it('FP-25: rejects malformed provider response with missing rates', () => {
    assert.throws(() => {
      validateProviderData({ asOf: Date.now() }, 'bad-source');
    }, /Schema Validation Failed/);
  });

  it('FP-26: rejects negative, zero, and non-finite exchange rates', () => {
    assert.throws(() => {
      validateProviderData({ rates: { EUR: -0.92, GBP: 0.75 }, asOf: Date.now() }, 'negative-source');
    }, /Rate must be positive/);

    assert.throws(() => {
      validateProviderData({ rates: { EUR: Number.POSITIVE_INFINITY }, asOf: Date.now() }, 'inf-source');
    }, /Schema Validation Failed/);
  });

  it('FP-27: detects outliers (>2% deviation), excludes them from agreeingSources, and uses median timestamp', () => {
    const now = Date.now();
    const sources = [
      { name: 'rogue-source', rates: { EUR: 1.15 }, asOf: now - 100 },
      { name: 'stable-1', rates: { EUR: 0.90 }, asOf: now - 5000 },
      { name: 'stable-2', rates: { EUR: 0.905 }, asOf: now - 9000 }
    ];

    const { rates } = mergeSources(sources, ['EUR']);
    assert.strictEqual(rates.EUR.disputed, true);
    assert.strictEqual(rates.EUR.source, 'median consensus');
    assert.strictEqual(rates.EUR.rate, 0.905);
    assert.strictEqual(rates.EUR.agreeingSources, 2);
    assert.strictEqual(rates.EUR.asOf, now - 7000);
  });

  it('FP-28: collapses concurrent requests into a single in-flight promise', async () => {
    const dedupeCache = new ForexCache();
    let upstreamCallCount = 0;

    const mockFetch = async () => {
      upstreamCallCount++;
      await new Promise((res) => setTimeout(res, 50));
      return { ok: [{ name: 'test', rates: { EUR: 0.91 }, asOf: Date.now() }], failed: [] };
    };

    const requests = Array.from({ length: 10 }, () => dedupeCache.get('USD', mockFetch));
    const results = await Promise.all(requests);

    assert.strictEqual(upstreamCallCount, 1);
    assert.strictEqual(dedupeCache.stats.dedupes, 9);
    assert.strictEqual(results[0].ok[0].rates.EUR, 0.91);
  });

  it('FP-29: falls back cleanly when optional live provider is unconfigured', async () => {
    const prevKey = process.env.PREMIUM_API_KEY;
    const prevExKey = process.env.EXCHANGERATE_API_KEY;
    const prevUrl = process.env.PREMIUM_API_URL;
    delete process.env.PREMIUM_API_KEY;
    delete process.env.EXCHANGERATE_API_KEY;
    delete process.env.PREMIUM_API_URL;

    try {
      assert.strictEqual(getPremiumStatus().enabled, false);
      assert.strictEqual(await tryPremium('USD', 'test-client'), null);
    } finally {
      if (prevKey !== undefined) process.env.PREMIUM_API_KEY = prevKey;
      if (prevExKey !== undefined) process.env.EXCHANGERATE_API_KEY = prevExKey;
      if (prevUrl !== undefined) process.env.PREMIUM_API_URL = prevUrl;
    }
  });

  it('FP-29b: getPremiumStatus reflects PREMIUM_API_KEY when set', () => {
    const prevKey = process.env.PREMIUM_API_KEY;
    const prevUrl = process.env.PREMIUM_API_URL;
    const prevExKey = process.env.EXCHANGERATE_API_KEY;
    delete process.env.PREMIUM_API_URL;
    delete process.env.EXCHANGERATE_API_KEY;
    process.env.PREMIUM_API_KEY = 'test-key';

    try {
      assert.strictEqual(getPremiumStatus().enabled, true);
    } finally {
      if (prevKey === undefined) delete process.env.PREMIUM_API_KEY;
      else process.env.PREMIUM_API_KEY = prevKey;
      if (prevUrl !== undefined) process.env.PREMIUM_API_URL = prevUrl;
      if (prevExKey !== undefined) process.env.EXCHANGERATE_API_KEY = prevExKey;
    }
  });

  it('FP-30: blocks quota usage when daily limit is exhausted (isolated temp store)', () => {
    const { dir, filePath } = makeTempQuotaPath();
    tempDirs.push(dir);
    const mockQuota = new QuotaStore({ dailyLimit: 2, perUserDaily: 5, storagePath: filePath });
    mockQuota.commitUsage('user-a');
    mockQuota.commitUsage('user-b');

    const allowance = mockQuota.canSpend('user-c');
    assert.strictEqual(allowance.allowed, false);
    assert.strictEqual(allowance.reason, 'GLOBAL_DAILY_LIMIT_EXCEEDED');
  });

  it('FP-31: preserves quota on failure and persists committed usage atomically', () => {
    const { dir, filePath } = makeTempQuotaPath();
    tempDirs.push(dir);
    const mockQuota = new QuotaStore({ dailyLimit: 5, perUserDaily: 2, storagePath: filePath });

    const check = mockQuota.canSpend('user-test');
    assert.strictEqual(check.allowed, true);
    assert.strictEqual(mockQuota.used, 0);

    mockQuota.commitUsage('user-test');
    assert.strictEqual(mockQuota.used, 1);

    const reloaded = new QuotaStore({ dailyLimit: 5, perUserDaily: 2, storagePath: filePath });
    assert.strictEqual(reloaded.used, 1);
    assert.strictEqual(reloaded.canSpend('user-test').remainingUser, 1);
  });

  it('FP-32: retryWithBackoff recovers from transient failure and stops at maxRetries', async () => {
    let attempts = 0;
    const recovered = await retryWithBackoff(async () => {
      attempts++;
      if (attempts < 2) throw new Error('transient');
      return 'ok';
    }, { maxRetries: 1, baseBackoffMs: 5 });

    assert.strictEqual(recovered, 'ok');
    assert.strictEqual(attempts, 2);

    let failAttempts = 0;
    await assert.rejects(
      retryWithBackoff(async () => {
        failAttempts++;
        throw new Error('permanent');
      }, { maxRetries: 1, baseBackoffMs: 5 }),
      /permanent/
    );
    assert.strictEqual(failAttempts, 2);
  });

  it('FP-33: rejects negative amounts, invalid base currency, and invalid symbols', () => {
    const negativeRes = RatesQuerySchema.safeParse({ base: 'USD', amount: -50 });
    assert.strictEqual(negativeRes.success, false);
    const issues = negativeRes.error.issues || negativeRes.error.errors || [];
    assert.ok(issues.some((i) => i.message.includes('greater than or equal to 0')));

    assert.strictEqual(RatesQuerySchema.safeParse({ base: 'NOT_A_CURRENCY' }).success, false);
    assert.strictEqual(RatesQuerySchema.safeParse({ base: 'USD', symbols: 'ZZZ,QQQ' }).success, false);
  });

  it('FP-34: accurately categorizes freshness based on data age', () => {
    const now = Date.now();
    const fresh = mergeSources([{ name: 's1', rates: { EUR: 0.90 }, asOf: now - 2 * 3600 * 1000 }], ['EUR']);
    const aging = mergeSources([{ name: 's2', rates: { EUR: 0.90 }, asOf: now - 30 * 3600 * 1000 }], ['EUR']);
    const stale = mergeSources([{ name: 's3', rates: { EUR: 0.90 }, asOf: now - 55 * 3600 * 1000 }], ['EUR']);

    assert.strictEqual(fresh.freshnessMetrics.overallFreshness, 'fresh');
    assert.strictEqual(aging.freshnessMetrics.overallFreshness, 'aging');
    assert.strictEqual(stale.freshnessMetrics.overallFreshness, 'stale');
  });

  it('FP-13: circuit breaker trips OPEN, enters HALF_OPEN after cooldown, and recovers to CLOSED', async () => {
    const breaker = new CircuitBreaker('test-provider', { failureThreshold: 3, cooldownMs: 30 });
    assert.strictEqual(breaker.isOpen(), false);

    breaker.recordFailure();
    breaker.recordFailure();
    assert.strictEqual(breaker.isOpen(), false);

    breaker.recordFailure();
    assert.strictEqual(breaker.isOpen(), true);
    assert.strictEqual(breaker.state, 'OPEN');

    await new Promise((res) => setTimeout(res, 45));
    assert.strictEqual(breaker.isOpen(), false);
    assert.strictEqual(breaker.state, 'HALF_OPEN');

    breaker.recordSuccess();
    assert.strictEqual(breaker.state, 'CLOSED');
    assert.strictEqual(breaker.consecutiveFailures, 0);
  });

  it('helper calculateMedian handles odd and even sets', () => {
    assert.strictEqual(calculateMedian([0.89, 0.90, 0.91]), 0.90);
    assert.strictEqual(calculateMedian([1, 2, 3, 4]), 2.5);
  });
});

describe('RateMesh HTTP Integration Tests (supertest)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    defaultForexCache.clear();
    resetCircuitBreakers();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    defaultForexCache.clear();
    resetCircuitBreakers();
  });

  it('GET /health and /health/live return process status', async () => {
    const health = await request.get('/health').expect(200);
    assert.strictEqual(health.body.status, 'ok');
    assert.strictEqual(typeof health.body.uptime, 'number');

    const live = await request.get('/health/live').expect(200);
    assert.strictEqual(live.body.status, 'live');
    assert.strictEqual(typeof live.body.pid, 'number');
  });

  it('GET /health/ready returns 200 when healthy and 503 when all breakers are OPEN', async () => {
    const okRes = await request.get('/health/ready').expect(200);
    assert.strictEqual(okRes.body.status, 'ready');

    for (const breaker of Object.values(PROVIDER_CIRCUIT_BREAKERS)) {
      breaker.state = 'OPEN';
      breaker.lastFailureTime = Date.now();
    }

    const downRes = await request.get('/health/ready').expect(503);
    assert.strictEqual(downRes.body.status, 'not_ready');
    assert.strictEqual(downRes.body.reason, 'ALL_PROVIDERS_TRIPPED');
  });

  it('GET /metrics exposes cache, circuit breaker, and provider status', async () => {
    const res = await request.get('/metrics').expect(200);
    assert.ok(res.body.cache);
    assert.ok(res.body.circuitBreakers);
    assert.ok(res.body.providerMetrics);
    assert.ok(res.body.premium);
  });

  it('GET /api/rates validates query parameters and returns 400 INVALID_INPUT', async () => {
    const badBase = await request.get('/api/rates?base=NOPE').expect(400);
    assert.strictEqual(badBase.body.code, 'INVALID_INPUT');
    assert.ok(Array.isArray(badBase.body.supportedCurrencies));

    const badAmount = await request.get('/api/rates?base=USD&amount=-10').expect(400);
    assert.strictEqual(badAmount.body.code, 'INVALID_INPUT');

    const badSymbols = await request.get('/api/rates?base=USD&symbols=ZZZ').expect(400);
    assert.strictEqual(badSymbols.body.code, 'INVALID_INPUT');
  });

  it('GET /api/rates aggregates mocked providers, converts amount, caches response, and sets rate limit headers', async () => {
    global.fetch = makeMockUpstreamFetch({
      USD: {
        erApi: { EUR: 0.90, GBP: 0.78 },
        fawaz: { EUR: 0.902, GBP: 0.781 },
        frankfurter: { EUR: 0.899, GBP: 0.779 }
      }
    });

    const first = await request.get('/api/rates?base=USD&symbols=EUR,GBP&amount=100').expect(200);
    assert.strictEqual(first.body.base, 'USD');
    assert.strictEqual(first.body.meta.servedFromCache, false);
    assert.strictEqual(first.body.meta.sourcesOk.length, 3);
    assert.strictEqual(first.body.rates.EUR.disputed, false);
    assert.strictEqual(first.body.converted.EUR, Number((first.body.rates.EUR.rate * 100).toFixed(4)));
    assert.ok(first.headers['x-ratelimit-limit']);
    assert.ok(first.headers['x-ratelimit-remaining']);

    const second = await request.get('/api/rates?base=USD&symbols=EUR,GBP&amount=50').expect(200);
    assert.strictEqual(second.body.meta.servedFromCache, true);
  });

  it('GET /api/rates returns 503 ALL_SOURCES_DOWN when all upstreams fail on a cold cache', async () => {
    global.fetch = async () => new Response('down', { status: 503 });

    const res = await request.get('/api/rates?base=CAD&symbols=EUR').expect(503);
    assert.strictEqual(res.body.code, 'ALL_SOURCES_DOWN');
  });

  it('rate limiter enforces 429 RATE_LIMIT_EXCEEDED with Retry-After header', async () => {
    const limitedApp = express();
    limitedApp.use(createRateLimiter({ windowMs: 60000, maxRequests: 2 }));
    limitedApp.get('/ping', (_req, res) => res.json({ ok: true }));

    const limitedReq = supertest(limitedApp);
    await limitedReq.get('/ping').expect(200);
    await limitedReq.get('/ping').expect(200);
    const blocked = await limitedReq.get('/ping').expect(429);
    assert.strictEqual(blocked.body.code, 'RATE_LIMIT_EXCEEDED');
    assert.ok(blocked.headers['retry-after']);
  });
});
