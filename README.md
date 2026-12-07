# RateMesh

Resilient currency exchange-rate aggregation service that survives public API outages, filters provider anomalies via Median/MAD consensus, and reduces upstream calls with Stale-While-Revalidate caching and in-flight deduplication.

**Live Demo:** [forexpulse-tc01.onrender.com](https://forexpulse-tc01.onrender.com)  
**Stack:** Node.js (18+) · Express · Zod · React · Vite · GitHub Actions · Render  
**Docs:** [Architecture](docs/architecture.md) · [REST API Reference](docs/api.md) · [Engineering Decisions](decisions.md) · [GitHub About Metadata](.github/ABOUT.md)

---

## Architecture & Flow

```text
React Client (Vite + AbortController + Visibility Pause)
  └──▶ Express API (backend/server.js)
         ├──▶ IP Rate Limiter (120 req/min) ──▶ Zod Query & ISO-4217 Whitelist Guard
         └──▶ In-Memory SWR Cache (3m fresh / 5m TTL) + In-Flight Deduplication Map
                ├── Cache Hit / SWR ──▶ Return instantly (background refresh in 3–5m window)
                ├── Cache Miss ───────▶ Promise.allSettled (3,000ms timeout per provider):
                │                         ├── open.er-api.com (CircuitBreaker + 1 retry)
                │                         ├── fawazahmed0/currency-api CDN (CircuitBreaker + 1 retry)
                │                         ├── frankfurter.dev ECB (CircuitBreaker + 1 retry)
                │                         └── Open Exchange Rates (optional hourly, OXR_APP_ID)
                └── Merge Engine ─────▶ Median & MAD Z-Score Outlier Rejection
                                          └──▶ Last-Known-Good Fallback on total outage
```

- **Concurrency Shielding:** Concurrent misses for the same `base` currency await a single shared promise in `ForexCache.inflight` (`backend/cache.js`), collapsing traffic spikes into one upstream fetch cycle.
- **Consensus & Outlier Rejection:** `mergeSources` (`backend/consensus.js`) computes median $M$ and Median Absolute Deviation ($\text{MAD}$); values with modified Z-score $Z_i > 3.5$ or $> 2\%$ relative deviation are discarded in favor of the median and flagged `disputed: true`.
- **Observability:** Exposes `/health`, `/health/live`, `/health/ready` (`503` when all breakers are `OPEN`), and `/metrics`.

---

## Key Engineering Decisions & Trade-offs

- **In-Memory SWR Cache vs. External Redis:** Keeping the SWR cache and `inflight` promise map in-process eliminates external network hops and keeps the service zero-dependency for single-instance deployment (`render.yaml`). The trade-off is that cache and per-instance rate limits do not share state across multiple horizontal workers without moving them to Redis.
- **Median + MAD Z-Score vs. Simple Mean:** Arithmetic averages get skewed by a single inverted or corrupted upstream quote; Median/MAD filtering isolates bad feeds even with only 3–4 providers.
- **Atomic Disk-Backed Quota (`QuotaStore`) vs. Optimistic Counters:** High-intent live-rate usage commits to `.data/quota.json` only after a validated upstream response succeeds, preventing failed calls from draining daily budgets.
- **Remaining Limitations:** Free public feeds update daily (or hourly with `OXR_APP_ID`), so rates are labeled explicitly with dual timestamps (`asOf` and `lastCheckedAt`) rather than claiming sub-second market ticks.

---

## Quick Start (Local Setup)

### 1. Clone and Optional Environment Setup
```bash
git clone https://github.com/Kaushalpatil301/RateMesh.git
cd RateMesh
cp .env.example .env     # All environment variables are optional for public feeds
```

### 2. Install & Run Locally
```bash
# Install backend and frontend dependencies
npm run install:all

# Terminal 1 — Backend API (http://localhost:3001)
npm run dev:backend

# Terminal 2 — Frontend Dashboard (http://localhost:5173)
npm run dev:frontend
```

### 3. Production Build (Backend serves `frontend/dist`)
```bash
npm run build
npm start
```

---

## Benchmarks / Verification

`backend/tests/reliability.test.js` runs **15 automated reliability and consensus tests** using Node's built-in test runner (`node --test`) and Supertest (run in CI across Node `18.x`, `20.x`, and `22.x` via [ci.yml](.github/workflows/ci.yml)):

- **In-Flight Deduplication:** Dispatches `10` concurrent requests for `USD` and verifies `upstreamCallCount === 1` with `cache.stats.dedupes === 9`.
- **Outlier Consensus:** Injects a corrupted `1.15` quote alongside `0.90` and `0.905` and verifies rejection to `0.905` (`disputed: true`).
- **Circuit Breaker & Outage Fallback:** Verifies breaker trips `OPEN` on the `3rd` consecutive failure, serves last-known-good snapshots on total upstream failure, returns structured `503` on cold-start outage, enforces Zod input bounds, and preserves quota on failed upstream calls.

```bash
cd backend
npm install
npm test
```

---

**Author:** Kaushal Patil · [GitHub](https://github.com/Kaushalpatil301) · [kaushalpatil301@gmail.com](mailto:kaushalpatil301@gmail.com) · [MIT License](LICENSE)
