# Engineering & Product Decisions

## 1. Upstream Provider Selection
RateMesh aggregates three independent, zero-cost public feeds plus an optional hourly feed so no single provider outage or schema glitch can disrupt availability:

1. **`open.er-api.com`:** Exposes an exact Unix epoch `time_last_update_unix` timestamp for granular freshness tracking across 160+ pairs.
2. **`fawazahmed0/currency-api` (jsDelivr CDN):** CDN-backed static currency snapshots across Cloudflare and Fastly for high availability.
3. **`frankfurter.dev` (ECB):** Official European Central Bank weekday reference rates serving as an institutional baseline.
4. **`Open Exchange Rates` (optional via `OXR_APP_ID`):** Hourly feed with derived cross-currency calculation (`target / base`).

---

## 2. Resilience & Caching Strategy
1. **Per-Provider Circuit Breakers & Timeouts:** Each source uses a `3,000ms` abort timeout, exponential-backoff retries (`maxRetries: 1`), and a `CircuitBreaker` (`failureThreshold: 3`, `cooldownMs: 25s`).
2. **In-Flight Request Deduplication:** Concurrent requests for the same base currency share one upstream fetch promise via an `inflight` `Map`.
3. **Stale-While-Revalidate (SWR) Cache:** Serves fresh hits (`< 3 min`), serves-and-refreshes asynchronously in the `3–5 min` window, and preserves last-known-good snapshots if all upstream providers fail.
4. **Boot-Time Warm-Up:** Preloads `USD`, `EUR`, and `GBP` on startup so initial requests resolve immediately from memory.

---

## 3. Outlier Consensus (Median + MAD)
Public feeds occasionally diverge due to different market fixing cutoffs or corrupted responses. Rather than trusting a single feed blindly, RateMesh sorts candidate feeds by freshness and validates them against the peer median ($M$) and Median Absolute Deviation ($\text{MAD}$). Any value with modified Z-score $Z_i > 3.5$ or $> 2\%$ deviation is rejected in favor of the median consensus and tagged `disputed: true`.

---

## 4. Transparent Degraded States & Quota Accounting
- **Dual Timestamps:** Separates when the market rate was fixed (`asOf`) from when the server last checked upstream feeds (`lastCheckedAt`).
- **Freshness Tiers:** Classifies rates as `fresh` ($\le 25\text{h}$), `aging` ($25\text{–}49\text{h}$), or `stale` ($> 49\text{h}$).
- **Atomic Quota Commit:** `QuotaStore` checks daily global and per-IP caps before live-tier requests and commits usage strictly after a validated response succeeds.
