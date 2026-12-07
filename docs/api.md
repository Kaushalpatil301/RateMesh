# RateMesh REST API Reference

Base URL (local development): `http://localhost:3001`

---

## Endpoints

### 1. Health & Readiness
- `GET /health` — Basic process health and uptime.
- `GET /health/live` — Liveness probe returning `pid` and `uptime`.
- `GET /health/ready` — Readiness probe inspecting `PROVIDER_CIRCUIT_BREAKERS`; returns `503` (`ALL_PROVIDERS_TRIPPED`) if every provider breaker is `OPEN`.

### 2. Telemetry Metrics
```http
GET /metrics
```
Returns cache statistics (`hits`, `misses`, `dedupes`, `swrRefreshes`), per-provider circuit breaker states, provider latencies, and live quota status.

### 3. Get Exchange Rates
```http
GET /api/rates?base=USD&symbols=EUR,INR&intent=high&amount=1000
```

#### Query Parameters
| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `base` | `string` | `USD` | 3-letter ISO-4217 base currency validated against `ALLOWED_CURRENCIES`. |
| `symbols` | `string` | Default major pairs | Comma-separated target currency codes. |
| `intent` | `string` | `none` | Pass `high` on explicit refreshes or high-value conversions to attempt live quota routing. |
| `amount` | `number` | — | Optional positive amount to return precomputed `converted` values. |

#### Response (`200 OK`)
```json
{
  "base": "USD",
  "amount": 1000,
  "rates": {
    "EUR": {
      "rate": 0.8955,
      "source": "open.er-api.com",
      "asOf": 1793491351000,
      "ageSeconds": 330,
      "freshness": "fresh",
      "agreeingSources": 3,
      "disputed": false,
      "isPremium": false
    }
  },
  "converted": {
    "EUR": 895.5
  },
  "meta": {
    "status": "fresh",
    "freshnessLabel": "Daily Central Bank & Market Rate",
    "degraded": false,
    "servedFromCache": true,
    "isSWR": false,
    "premiumUsed": false,
    "sourcesOk": ["open.er-api.com", "fawazahmed0/currency-api", "frankfurter (ECB)"],
    "sourcesFailed": []
  }
}
```

#### Error Codes
- `400 INVALID_INPUT` — Invalid currency code, negative amount, or malformed query parameter.
- `429` — Client exceeded the `120 req/min` rate limit window.
- `503 ALL_SOURCES_DOWN` — All upstream providers failed on a cold cache.
