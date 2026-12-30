# RateMesh

Open-source, fault-tolerant currency exchange-rate aggregator that survives public API outages, filters provider anomalies via Median/MAD consensus, and reduces upstream calls with Stale-While-Revalidate (SWR) caching and in-flight deduplication.

**Live Demo:** [forexpulse-tc01.onrender.com](https://forexpulse-tc01.onrender.com)  
**Stack:** Node.js (18+) · Express · Zod · React · Vite · Docker · GitHub Actions  
**Docs:** [Architecture](docs/architecture.md) · [REST API Reference](docs/api.md) · [Engineering Decisions](decisions.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

---

## Why RateMesh?

Free foreign-exchange APIs enforce strict rate limits, occasionally return malformed or stale data, and fail unpredictably. Self-hosting RateMesh gives applications a single, validated REST endpoint that stays up during upstream outages and flags anomalous provider quotes before they reach your users.

---

## Architecture & Flow

```text
Clients (Web Dashboard, Node.js, Python, curl)
  └──▶ Express API (backend/server.js)
         ├──▶ Trust-Proxy IP Rate Limiter (120 req/min) ──▶ Zod ISO-4217 Guard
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

- **Concurrency Shielding:** Concurrent misses for the same `base` currency share one promise in `ForexCache.inflight` (`backend/cache.js`), collapsing traffic spikes into one upstream fetch cycle.
- **Consensus & Outlier Rejection:** `mergeSources` (`backend/consensus.js`) computes median $M$ and Median Absolute Deviation ($\text{MAD}$); values with modified Z-score $Z_i > 3.5$ or $> 2\%$ relative deviation are excluded from `agreeingSources`, replaced by the median, and flagged `disputed: true`.
- **Observability:** Exposes `/health`, `/health/live`, `/health/ready` (`503` when all breakers are `OPEN`), and `/metrics`. The web dashboard includes a live **Telemetry** view backed by `/metrics`.

---

## Key Engineering Decisions & Trade-offs

- **In-Memory SWR Cache vs. External Redis:** Keeps deployment zero-dependency for single-instance hosting (`Dockerfile`, `docker-compose.yml`, `render.yaml`). Trade-off: cache and rate-limit windows are per-instance unless moved to a shared store.
- **Median + MAD Z-Score vs. Simple Mean:** Arithmetic averages are skewed by a single inverted or corrupted upstream quote; Median/MAD filtering isolates bad feeds even with 3–4 providers.
- **Atomic Disk-Backed Quota (`QuotaStore`) vs. Optimistic Counters:** Writes via temp file + rename only after a validated authenticated response succeeds, so failed calls never consume daily quota.
- **Honest Freshness Metadata:** Free public feeds update daily (or hourly with `OXR_APP_ID`), so responses include both `asOf` (upstream market timestamp) and `lastCheckedAt` (server fetch timestamp).

---

## Quick Start

### Option 1: Docker Compose (Fastest)
```bash
git clone https://github.com/Kaushalpatil301/RateMesh.git
cd RateMesh
cp .env.example .env     # Optional; defaults work with public feeds
docker compose up --build
```
Open `http://localhost:3001`.

### Option 2: Local Node.js Setup
```bash
git clone https://github.com/Kaushalpatil301/RateMesh.git
cd RateMesh
cp .env.example .env

# Install backend and frontend dependencies
npm run install:all

# Terminal 1 — Backend API (http://localhost:3001)
npm run dev:backend

# Terminal 2 — Frontend Dashboard (http://localhost:5173)
npm run dev:frontend
```

### Production Build (Backend serves `frontend/dist`)
```bash
npm run build
npm start
```

---

## Integration Examples

Minimal client scripts are included in [`examples/`](examples/):

- **Zero-dependency JS/TS Client Package:** [`packages/ratemesh-client`](packages/ratemesh-client/README.md) (ready for `npm publish`)
- **Node.js (18+):** `node examples/node-client.js` ([examples/node-client.js](examples/node-client.js))
- **Python (stdlib only):** `python examples/python_client.py` ([examples/python_client.py](examples/python_client.py))
- **curl:**
  ```bash
  curl "http://localhost:3001/api/rates?base=USD&symbols=EUR,GBP,INR&amount=100"
  ```

See [docs/api.md](docs/api.md) for the full schema and error codes.

---

## Testing & Verification

`backend/tests/reliability.test.js` runs **24 automated unit and HTTP integration tests** using Node's built-in test runner (`node --test`) and `supertest`, covering:

- Multi-source consensus, Median/MAD outlier rejection, and non-outlier timestamp selection
- In-flight request deduplication (`10` concurrent misses → `1` upstream fetch, `9` dedupes)
- Circuit breaker `OPEN` trip, `HALF_OPEN` cooldown transition, and `CLOSED` recovery
- Retry with exponential backoff, Zod input/payload validation, and atomic `QuotaStore` persistence
- HTTP integration probes for `/health`, `/health/live`, `/health/ready` (`200` and `503`), `/metrics`, `/api/rates` (`200`, `400`, `503`), and `429` rate limiting

```bash
cd backend
npm test
```

CI runs across Node `18.x`, `20.x`, and `22.x` via [ci.yml](.github/workflows/ci.yml).

---

## Project Layout

```text
RateMesh/
├── backend/              # Express API, consensus engine, cache, circuit breakers, tests
├── frontend/             # React + Vite dashboard with live telemetry drawer
├── packages/
│   └── ratemesh-client/  # Zero-dependency JS/TS client SDK (ready to publish to npm)
├── docs/                 # API reference and architecture notes
├── examples/             # Node.js and Python client examples
├── .github/              # CI workflow, issue templates, PR template
├── Dockerfile            # Multi-stage production container image
├── docker-compose.yml    # One-command self-hosted deployment
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
└── CHANGELOG.md
```

---

**Maintainer:** Kaushal Patil · [GitHub](https://github.com/Kaushalpatil301) · [kaushalpatil301@gmail.com](mailto:kaushalpatil301@gmail.com) · [MIT License](LICENSE)
