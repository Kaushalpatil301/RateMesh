# RateMesh Engineering Approach

## 1. Core Problem: Perceived Reliability & Data Transparency
Free exchange-rate APIs update periodically, impose rate limits, and occasionally fail. When users encounter blank error states or unexplained rate differences, trust breaks down immediately. RateMesh addresses this by guaranteeing availability, surfacing explicit freshness metadata, and filtering provider anomalies automatically.

## 2. Design Principles
- **Zero Blank Error Screens:** Multi-provider fan-out (`Promise.allSettled`) paired with last-known-good cache fallback ensures users continue seeing verified rates with clear status banners even during upstream outages.
- **Honest Freshness Signals:** Surfaces both the upstream market fixing timestamp (`asOf`) and the server's verification timestamp (`lastCheckedAt`), alongside `fresh`, `aging`, and `stale` indicators.
- **Consensus Over Single-Source Trust:** Rejects anomalous spikes or inverted rates using Median and Median Absolute Deviation (MAD) filtering before responses reach the client.
- **Bounded Cost & Abuse Protection:** Combines per-IP sliding-window rate limiting (`120 req/min`), strict Zod ISO-4217 whitelisting, in-flight request deduplication, and atomic quota accounting (`QuotaStore`) for optional live-tier calls.
- **Client Efficiency:** Pauses background polling when browser tabs are hidden (`document.visibilityState`) and cancels superseded requests with `AbortController` to prevent race conditions during rapid currency switches.
