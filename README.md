# RateMesh

**RateMesh** is a fault-tolerant currency exchange-rate aggregation service and React dashboard designed to survive upstream public API outages, reject anomalous provider responses via Median/MAD consensus, and surface transparent rate freshness metadata.

**Live demo:** [forexpulse-tc01.onrender.com](https://forexpulse-tc01.onrender.com) · **Architecture:** [docs/architecture.md](docs/architecture.md) · **API Reference:** [docs/api.md](docs/api.md)

---

## Key Engineering Highlights

- **Multi-Source Consensus & Outlier Filtering:** Queries 3 independent public FX providers in parallel (`open.er-api.com`, `fawazahmed0/currency-api` on jsDelivr CDN, and `frankfurter.dev` ECB rates) plus optional hourly `Open Exchange Rates` data, rejecting rogue values via Median and Median Absolute Deviation (MAD) modified Z-scores.
- **Per-Provider Circuit Breakers & Bounded Retries:** Wraps each upstream provider in a dedicated `CircuitBreaker` (trips `OPEN` after `3` consecutive failures for `25s`) with `3,000ms` abort timeouts and bounded exponential-backoff retries.
- **Stale-While-Revalidate (SWR) Cache & Request Deduplication:** Combines an in-memory SWR cache (`3 min` fresh window, `5 min` TTL), concurrent in-flight request deduplication (`inflight` map), boot-time cache warm-up (`USD`, `EUR`, `GBP`), and last-known-good fallback during total upstream outages.
- **Input Validation, Rate Limiting & Budgeted Live Routing:** Validates queries and provider payloads with Zod, enforces a `120 req/min` per-IP sliding-window rate limiter, and tracks optional high-intent live API quotas atomically on disk (`QuotaStore`).
- **Observability & Automated Reliability Suite:** Exposes `/health`, `/health/live`, `/health/ready`, and `/metrics`, backed by 15 automated reliability and consensus tests (`node --test` + Supertest).

---

## Architecture Overview

```mermaid
flowchart LR
    UI["React + Vite Client"] -->|GET /api/rates| RL["IP Rate Limiter (120 req/min)"]
    RL --> ZOD["Zod Query & Whitelist Guard"]
    ZOD --> CACHE["In-Memory SWR Cache + In-Flight Deduplication"]
    CACHE -->|Cache Miss / SWR Refresh| AGG["Parallel Provider Fetcher (3s Timeout)"]
    AGG --> P1["open.er-api.com (Circuit Breaker + Retry)"]
    AGG --> P2["jsDelivr currency-api (Circuit Breaker + Retry)"]
    AGG --> P3["frankfurter.dev ECB (Circuit Breaker + Retry)"]
    AGG --> P4["Open Exchange Rates (Optional Hourly)"]
    P1 & P2 & P3 & P4 --> CONS["Median & MAD Outlier Consensus"]
    CONS --> CACHE
```

---

## Repository Structure

```text
ForexPulse/
├── backend/
│   ├── aggregate.js        # Parallel provider orchestration and merge entrypoints
│   ├── cache.js            # SWR cache, in-flight request deduplication, and LKG fallback
│   ├── circuitBreaker.js   # Per-provider circuit breaker and exponential-backoff retries
│   ├── consensus.js        # Median & MAD Z-score outlier rejection and freshness metrics
│   ├── premium.js          # Optional high-intent live rate routing
│   ├── quotaStore.js       # Persistent daily global & per-client quota store
│   ├── rateLimiter.js      # Sliding-window IP rate limiter
│   ├── server.js           # Express server, telemetry endpoints, and static bundle host
│   ├── sources.js          # Upstream provider adapters and schema normalization
│   ├── validator.js        # Zod schemas for query parameters and upstream responses
│   └── tests/
│       └── reliability.test.js
├── frontend/               # React + Vite currency converter and freshness dashboard
├── docs/
│   ├── api.md              # REST API endpoints, query parameters, and response schemas
│   └── architecture.md     # Lifecycle, consensus math, and degraded-state matrix
├── .github/workflows/ci.yml
├── CHANGELOG.md
├── CONTRIBUTING.md
├── decisions.md
├── LICENSE
├── MY_APPROACH.md
├── package.json
└── render.yaml
```

---

## Tech Stack

- **Backend:** Node.js (18+), Express, Zod, `node:test`, Supertest
- **Frontend:** React, Vite, CSS
- **CI/CD & Deployment:** GitHub Actions (Node 18.x, 20.x, 22.x), Render (`render.yaml`)

---

## Getting Started

### 1. Clone the Repository
```bash
git clone https://github.com/Kaushalpatil301/ForexPulse.git
cd ForexPulse
```

### 2. Install & Run in Development
```bash
# Backend (http://localhost:3001)
cd backend && npm install && npm run dev

# Frontend in a second terminal (http://localhost:5173)
cd frontend && npm install && npm run dev
```

### 3. Production Build
```bash
cd frontend && npm install && npm run build
cd ../backend && npm install && npm start
```

---

## Running Tests

```bash
cd backend
npm test
```

---

## Configuration

| Variable | Purpose | Default |
| :--- | :--- | :--- |
| `PORT` | Backend HTTP port | `3001` |
| `CORS_ORIGIN` | Comma-separated allowed origins | `*` |
| `OXR_APP_ID` | Enables optional hourly Open Exchange Rates adapter | — |
| `PREMIUM_API_URL` | Optional live rate endpoint | — |
| `PREMIUM_API_KEY` | Authorization token for live rate endpoint | — |
| `PREMIUM_DAILY_CALLS` | Global daily cap for live calls | `5000` |
| `PREMIUM_PER_USER` | Per-client daily cap for live calls | `10` |

---

## Author

**Kaushal Patil** · [GitHub](https://github.com/Kaushalpatil301) · [kaushalpatil301@gmail.com](mailto:kaushalpatil301@gmail.com)

## License

Distributed under the [MIT License](LICENSE).
