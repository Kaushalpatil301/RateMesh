# Changelog

All notable changes to **RateMesh** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.2.0] - 2026-11-01

### Added
- Prioritization of validated live rates in the consensus engine.
- Outlier detection using Median and Median Absolute Deviation (MAD) with modified Z-scores.
- Persistent atomic quota store (`quotaStore.js`) surviving process restarts.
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
