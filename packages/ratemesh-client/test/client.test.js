import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RateMeshClient, RateMeshError, createClient } from '../index.js';

describe('ratemesh-client', () => {
  it('builds /api/rates URL cleanly and returns parsed JSON', async () => {
    let seenUrl = '';
    const client = createClient({
      baseUrl: 'https://example.com///',
      fetch: async (url) => {
        seenUrl = url;
        return new Response(JSON.stringify({
          base: 'USD',
          amount: 250,
          rates: { EUR: { rate: 0.9 } },
          converted: { EUR: 225 },
          meta: { status: 'fresh', sourcesOk: ['open.er-api.com'] }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    });

    const data = await client.getRates({
      base: 'usd',
      symbols: ['eur', 'gbp'],
      amount: 250,
      intent: 'high'
    });

    assert.strictEqual(seenUrl, 'https://example.com/api/rates?base=USD&symbols=EUR%2CGBP&amount=250&intent=high');
    assert.strictEqual(data.converted.EUR, 225);
  });

  it('throws RateMeshError with code and Retry-After on HTTP error', async () => {
    const client = new RateMeshClient({
      baseUrl: 'http://localhost:3001',
      fetch: async () => new Response(JSON.stringify({
        error: 'Too many requests',
        code: 'RATE_LIMIT_EXCEEDED'
      }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '42' }
      })
    });

    await assert.rejects(
      () => client.getRates({ base: 'USD' }),
      (err) => {
        assert.ok(err instanceof RateMeshError);
        assert.strictEqual(err.status, 429);
        assert.strictEqual(err.code, 'RATE_LIMIT_EXCEEDED');
        assert.strictEqual(err.retryAfter, 42);
        return true;
      }
    );
  });

  it('calls health, readiness, and metrics endpoints', async () => {
    const urls = [];
    const client = new RateMeshClient({
      baseUrl: 'http://localhost:3001',
      fetch: async (url) => {
        urls.push(url);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
    });

    await client.getHealth();
    await client.getReadiness();
    await client.getMetrics();

    assert.deepStrictEqual(urls, [
      'http://localhost:3001/health',
      'http://localhost:3001/health/ready',
      'http://localhost:3001/metrics'
    ]);
  });
});
