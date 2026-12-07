# RateMesh Architecture & Failure Modes

This document details the request lifecycle, concurrency shielding, mathematical consensus, and degraded-state guarantees that power **RateMesh**.

---

## 1. Request Lifecycle & Concurrency Shielding

Requests to `GET /api/rates` pass through a multi-stage resilience pipeline (`backend/server.js`):

1. **Rate Limiter (`backend/rateLimiter.js`):** Enforces a sliding window of `120` requests per minute per client IP.
2. **Input & Whitelist Guard (`backend/validator.js`):** Validates `base`, `symbols`, `intent`, and `amount` with Zod against the supported ISO-4217 currency whitelist (`400 INVALID_INPUT` on bad input).
3. **SWR Memory Cache & Deduplication (`backend/cache.js`):**
   - **Fresh Window (`< 3 min`):** Returns cached rates immediately.
   - **Stale-While-Revalidate Window (`3–5 min`):** Returns the cached snapshot immediately and triggers an asynchronous background refresh.
   - **Cache Miss (`> 5 min` or cold start):** Collapses concurrent requests for the same `base` currency into a single `inflight` promise so upstream rate limits are protected under traffic spikes.
4. **Parallel Multi-Source Fetch (`backend/aggregate.js`, `backend/sources.js`):**
   - Queries `open.er-api.com`, `fawazahmed0/currency-api`, `frankfurter (ECB)`, and optional `openexchangerates` concurrently via `Promise.allSettled`.
   - Each provider enforces a `3,000ms` `AbortSignal.timeout`, Zod payload validation, bounded retries (`maxRetries: 1`, `baseBackoffMs: 150`), and a per-provider `CircuitBreaker` (`failureThreshold: 3`, `cooldownMs: 25000`).
5. **Boot Warm-Up & Last-Known-Good Fallback:** Pre-warms `USD`, `EUR`, and `GBP` on server boot and falls back to the last cached snapshot (`degraded: true`) if all live providers fail simultaneously.

---

## 2. Mathematical Consensus & Outlier Rejection

When multiple providers return rates for the same target currency (`backend/consensus.js`):

1. **Live Feed Prioritization:** Validated live high-intent rates take priority when available.
2. **Median & MAD Calculation:** For multi-source free feeds, the engine computes the median $M = \text{median}(r_1, \dots, r_n)$ and Median Absolute Deviation:
   $$\text{MAD} = \text{median}(|r_i - M|)$$
3. **Modified Z-Score & Deviation Rule:**
   $$Z_i = \frac{0.6745 \times |r_i - M|}{\text{MAD}}$$
   - A source is rejected as an outlier if $Z_i > 3.5$ or its relative deviation from $M$ exceeds $2\%$.
   - When an outlier is detected (or two remaining sources diverge by $> 2\%$), the engine falls back to the mathematical median of the available rates, marks `disputed: true`, and exposes that flag to the UI.

---

## 3. Degraded-State Matrix

| Scenario | Upstream Status | Cache Status | API & UI Behavior | HTTP Status |
| :--- | :--- | :--- | :--- | :--- |
| **Healthy** | All active | Warm or fresh fetch | Green freshness badge with dual timestamps (`asOf` and `lastCheckedAt`) | `200 OK` |
| **Partial Provider Outage** | 1+ failed, others healthy | Resolved live | Healthy feeds merged seamlessly; `meta.sourcesFailed` lists unavailable feeds | `200 OK` |
| **Anomalous Provider Rate** | Outlier detected | Resolved live | Outlier rejected; median consensus applied with `disputed: true` | `200 OK` |
| **Total Upstream Outage** | All unreachable | Previous snapshot exists | Serves last-known-good snapshot with `degraded: true` and warning banner | `200 OK` |
| **Cold-Start Total Outage** | All unreachable | Empty | Returns structured `ALL_SOURCES_DOWN` payload with retry UI action | `503` |
