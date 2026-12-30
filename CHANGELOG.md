# Changelog

All notable changes to **RateMesh** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.2.1] - 2026-12-30

### Added
- `supertest` HTTP integration tests covering `/health`, `/health/live`, `/health/ready` (`200` & `503`), `/metrics`, `/api/rates` (`200`, `400`, `503`), and `429` rate limiting.
- Live **Telemetry** modal in the dashboard showing cache stats and per-provider circuit breaker states from `/metrics`.
- `CODE_OF_CONDUCT.md`, `SECURITY.md`, GitHub issue templates, and pull request template.
- Multi-stage `Dockerfile`, `.dockerignore`, and `docker-compose.yml` for self-hosting.
- Node.js (`examples/node-client.js`) and Python (`examples/python_client.py`) integration examples.
- Zero-dependency JS/TS client package in `packages/ratemesh-client/` with TypeScript declarations and unit tests.
- `TRUST_PROXY` configuration in `backend/server.js` for accurate per-IP rate limiting behind reverse proxies.

### Fixed
- `agreeingSources` in `backend/consensus.js` now excludes detected outliers, and median fallback uses the median timestamp of agreeing sources.
- `getPremiumStatus()` in `backend/premium.js` now recognizes `PREMIUM_API_KEY` as well as `EXCHANGERATE_API_KEY`, and `PREMIUM_API_URL` query parameter appending uses `URL`.
- `backend/quotaStore.js` now writes atomically via temp file and rename.
- `openexchangerates (hourly)` in `backend/sources.js` now filters keys to 3-letter ISO-4217 codes and normalizes date parsing safely.
- Replaced mock SaaS paywall UI and remaining `ForexPulse` / `forex-rate-tracker` branding across configs, logs, and frontend storage keys.
- Aligned package versions across root, `backend/`, and `frontend/` to `1.2.1`.

### Changed
- Isolated `QuotaStore` unit tests to temporary directories so running `npm test` never mutates `.data/quota.json`.
- Expanded circuit breaker and retry unit tests to verify `HALF_OPEN` recovery and backoff exhaustion.

---

## [1.2.0] - 2026-11-01

### Added
- Prioritization of validated live rates in the consensus engine.
- Outlier detection using Median and Median Absolute Deviation (MAD) with modified Z-scores.
- Persistent quota store (`quotaStore.js`) surviving process restarts.
- Runtime Zod schema validation for query parameters and upstream provider responses.
- Per-provider `CircuitBreaker` instances tripping open after `3` consecutive failures.
- Exponential-backoff retries on transient network timeouts.
- Stale-While-Revalidate (SWR) cache strategy with Last-Known-Good fallback.
- IP-based sliding-window rate limiter (`120 req/min`).
- Structured JSON request logging and `/health/live`, `/health/ready`, and `/metrics` endpoints.
- Automated reliability and consensus test suite (`backend/tests/reliability.test.js`).
- GitHub Actions CI pipeline across Node 18, 20, and 22.

### Fixed
- Debounced amount handler for high-intent live rate checks.
- Per-currency freshness calculation (`oldestAsOf`, `newestAsOf`, `medianAsOf`).
- `AbortController` request cancellation to prevent race conditions on rapid currency switches.
- Clipboard copy support with safe fallback.

---

## [1.1.0] - 2026-11-01

### Added
- Base-currency ISO-4217 whitelist and input validation guards.
- Dual timestamp transparency (`asOf` and `lastCheckedAt`).
- Boot-time cache warm-up for `USD`, `EUR`, and `GBP`.
- Tab visibility polling pause and single-pair currency swap spotlight.

---

## [1.0.0] - 2026-11-01

### Added
- Initial release with multi-source ingestion (`open.er-api.com`, `fawazahmed0/currency-api`, `frankfurter.dev`).
- In-flight request deduplication and 5-minute in-memory cache.
- Render deployment configuration (`render.yaml`).
