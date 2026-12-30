import { useEffect, useState, useCallback, useRef } from 'react';

const BASES = [
  'USD', 'EUR', 'GBP', 'INR', 'JPY', 'AUD', 'CAD', 'CHF', 'SGD', 'AED',
  'NZD', 'CNY', 'HKD', 'SEK', 'NOK', 'MXN', 'BRL', 'ZAR', 'KRW', 'THB'
];

const PRESET_AMOUNTS = [100, 500, 1000, 5000];
const HIGH_INTENT_AMOUNT = 1000;
const REPO_URL = 'https://github.com/Kaushalpatil301/RateMesh';

const formatAgo = (seconds) => {
  if (seconds == null || isNaN(seconds)) return 'just now';
  if (seconds < 45) return 'just now';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
};

const BADGE_MAP = {
  live: { label: 'Live Authenticated', style: 'badge-live', icon: '⚡' },
  fresh: { label: 'Up to Date', style: 'badge-fresh', icon: '●' },
  aging: { label: 'Aging Reference', style: 'badge-aging', icon: '▲' },
  stale: { label: 'Outdated', style: 'badge-stale', icon: '✕' },
};

export default function App() {
  const [base, setBase] = useState('USD');
  const [target, setTarget] = useState('EUR');
  const [amount, setAmount] = useState('100');
  const [searchFilter, setSearchFilter] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showMetrics, setShowMetrics] = useState(false);
  const [metrics, setMetrics] = useState(null);
  const [metricsError, setMetricsError] = useState(null);
  const [copiedCur, setCopiedCur] = useState(null);

  const [favorites, setFavorites] = useState(() => {
    try {
      const saved = localStorage.getItem('rm_favorites');
      return saved ? JSON.parse(saved) : ['EUR', 'GBP', 'INR'];
    } catch {
      return ['EUR', 'GBP', 'INR'];
    }
  });

  const [recents, setRecents] = useState(() => {
    try {
      const saved = localStorage.getItem('rm_recents');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const abortControllerRef = useRef(null);
  const requestIdRef = useRef(0);
  const lastFetchTimeRef = useRef(Date.now());

  const fetchRates = useCallback(async (intent = false) => {
    const currentReqId = ++requestIdRef.current;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);

    try {
      const query = new URLSearchParams({ base });
      if (intent) query.set('intent', 'high');

      const res = await fetch(`/api/rates?${query.toString()}`, {
        signal: controller.signal
      });

      const json = await res.json();

      if (currentReqId !== requestIdRef.current) return;

      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }

      setData(json);
      setError(null);
      lastFetchTimeRef.current = Date.now();

      setRecents((prev) => {
        const item = `${base} → ${target}`;
        const updated = [item, ...prev.filter((i) => i !== item)].slice(0, 5);
        try { localStorage.setItem('rm_recents', JSON.stringify(updated)); } catch {}
        return updated;
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (currentReqId === requestIdRef.current) {
        setError(err.message);
      }
    } finally {
      if (currentReqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [base, target]);

  const openMetricsModal = async () => {
    setShowMetrics(true);
    setMetricsError(null);
    try {
      const res = await fetch('/metrics');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setMetrics(await res.json());
    } catch (err) {
      setMetricsError(err.message);
    }
  };

  useEffect(() => {
    const isHighValue = Number(amount) >= HIGH_INTENT_AMOUNT;
    const timer = setTimeout(() => {
      fetchRates(isHighValue);
    }, 350);
    return () => clearTimeout(timer);
  }, [amount, base, fetchRates]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchRates(false);
      }
    }, 60000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastFetchTimeRef.current > 120000) {
          fetchRates(false);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchRates]);

  const handleSwap = () => {
    if (base === target) return;
    const oldBase = base;
    const oldTarget = target;
    setBase(oldTarget);
    setTarget(oldBase);
  };

  const handleCopy = async (text, cur) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedCur(cur);
      setTimeout(() => setCopiedCur(null), 2000);
    } catch {
      // Graceful no-op on permission deny
    }
  };

  const toggleFavorite = (cur) => {
    setFavorites((prev) => {
      const updated = prev.includes(cur) ? prev.filter((c) => c !== cur) : [...prev, cur];
      try { localStorage.setItem('rm_favorites', JSON.stringify(updated)); } catch {}
      return updated;
    });
  };

  const meta = data?.meta;
  const badge = meta ? (BADGE_MAP[meta.status] || BADGE_MAP.fresh) : null;
  const numericAmount = isNaN(Number(amount)) || Number(amount) < 0 ? 0 : Number(amount);
  const targetRateObj = data?.rates?.[target];
  const targetRate = targetRateObj?.rate || 0;
  const targetConverted = (numericAmount * targetRate).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const filteredRates = Object.entries(data?.rates || {})
    .filter(([cur]) => !searchFilter || cur.toLowerCase().includes(searchFilter.toLowerCase()))
    .sort(([a], [b]) => {
      const aFav = favorites.includes(a);
      const bFav = favorites.includes(b);
      if (aFav && !bFav) return -1;
      if (!aFav && bFav) return 1;
      return a.localeCompare(b);
    });

  return (
    <div className="app-container">
      {/* Header */}
      <header className="header" role="banner">
        <div className="brand">
          <div className="logo-icon" aria-hidden="true">⇄</div>
          <div>
            <h1>RateMesh</h1>
            <p className="subtitle">Fault-Tolerant FX Rate Aggregator & Consensus Engine</p>
          </div>
        </div>
        <div className="tier-tag">
          <span className="pill pill-free">MIT Open Source</span>
          <button
            className="btn-upgrade"
            onClick={openMetricsModal}
            aria-label="Inspect live provider and cache telemetry"
          >
            Telemetry
          </button>
          <a
            className="btn-repo-link"
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
        </div>
      </header>

      {/* Main Single-Pair Converter Card */}
      <section className="card converter-card" aria-label="Currency converter controls">
        <div className="converter-top-row">
          <div className="input-group">
            <label htmlFor="amount-input">Amount</label>
            <input
              id="amount-input"
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="100"
              aria-label="Conversion amount"
            />
          </div>

          <div className="input-group">
            <label htmlFor="base-select">From</label>
            <select
              id="base-select"
              value={base}
              onChange={(e) => setBase(e.target.value)}
              aria-label="Base currency"
            >
              {BASES.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          <div className="swap-group">
            <button
              type="button"
              className="btn-swap"
              onClick={handleSwap}
              title="Swap From and To currencies"
              aria-label="Swap currencies"
            >
              ⇄
            </button>
          </div>

          <div className="input-group">
            <label htmlFor="target-select">To</label>
            <select
              id="target-select"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              aria-label="Target currency"
            >
              {BASES.filter((b) => b !== base).map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          <div className="action-group">
            <button
              className="btn-refresh"
              onClick={() => fetchRates(true)}
              disabled={loading}
              title="Queries fresh rates from upstream providers"
              aria-label="Refresh rates"
            >
              {loading ? 'Refreshing…' : '↻ Refresh'}
            </button>
          </div>
        </div>

        {/* Quick Amount Presets */}
        <div className="presets-row">
          <span className="preset-label">Quick amounts:</span>
          {PRESET_AMOUNTS.map((p) => (
            <button
              key={p}
              type="button"
              className={`btn-chip ${numericAmount === p ? 'active' : ''}`}
              onClick={() => setAmount(String(p))}
            >
              {p.toLocaleString()}
            </button>
          ))}
          {numericAmount >= HIGH_INTENT_AMOUNT && meta?.premiumBudget?.enabled && (
            <span className="high-intent-chip" title="High-value conversions route through configured authenticated provider">
              ⚡ Live Key Routing Active
            </span>
          )}
        </div>

        {/* Single Pair Conversion Spotlight */}
        {targetRateObj && (
          <div className="spotlight-row" role="region" aria-label="Spotlight conversion result">
            <div className="spotlight-converted">
              <span className="spotlight-label">{numericAmount.toLocaleString()} {base} =</span>
              <span className="spotlight-value">{targetConverted} {target}</span>
              <button
                className="btn-copy-mini"
                onClick={() => handleCopy(`${targetConverted} ${target}`, target)}
                title="Copy to clipboard"
                aria-label="Copy spotlight conversion result"
              >
                {copiedCur === target ? '✓ Copied' : 'Copy'}
              </button>
            </div>
            <div className="spotlight-rate">
              1 {base} = {targetRate.toFixed(4)} {target}
              <span className="spotlight-source">({targetRateObj.source})</span>
            </div>
          </div>
        )}

        {/* Recent Pairs */}
        {recents.length > 0 && (
          <div className="recents-row">
            <span className="recents-label">Recent pairs:</span>
            {recents.map((pair) => {
              const [f, t] = pair.split(' → ');
              return (
                <button
                  key={pair}
                  type="button"
                  className="btn-recent-chip"
                  onClick={() => { setBase(f); setTarget(t); }}
                >
                  {pair}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Freshness, Dual Timestamps, & Trust Banner */}
      {meta && (
        <section className={`status-banner ${meta.status}`} role="status">
          <div className="banner-header">
            <span className={`status-badge ${badge.style}`}>
              <span className="badge-dot" aria-hidden="true">{badge.icon}</span> {meta.freshnessLabel || badge.label}
            </span>

            <span className="timestamp">
              <strong>Rates as of:</strong> {formatAgo(meta.ageSeconds)}
            </span>
            <span className="separator" aria-hidden="true">·</span>
            <span className="timestamp">
              <strong>Last checked:</strong> {formatAgo(meta.lastCheckedSeconds)}
            </span>

            {meta.servedFromCache && (
              <span className="cache-pill">Cached (5m TTL)</span>
            )}
            {meta.isSWR && (
              <span className="cache-pill">SWR Refresh</span>
            )}
            {meta.premiumUsed && (
              <span className="premium-pill">⚡ Live Provider Used</span>
            )}
          </div>
          <p className="banner-msg">{meta.message}</p>
        </section>
      )}

      {/* Degraded State & Error Notice */}
      {error && (
        <section className="error-banner" role="alert">
          <div className="error-header">
            <span>Service Notice</span>
          </div>
          <p>
            {data
              ? `Temporary refresh error (${error}). Retaining last verified exchange rates.`
              : `Unable to connect to upstream rate feeds (${error}).`}
          </p>
          {!data && (
            <button className="btn-retry" onClick={() => fetchRates(false)}>
              Retry Connection
            </button>
          )}
        </section>
      )}

      {/* Comprehensive Rates Table */}
      {data?.rates && (
        <section className="card table-card" aria-label="Currency exchange rates table">
          <div className="table-header">
            <div>
              <h3>Consensus Exchange Rates</h3>
              <span className="feed-count">
                Cross-checked across {meta.sourcesOk?.length || 1} active source{meta.sourcesOk?.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="table-actions">
              <input
                type="text"
                className="input-search"
                placeholder="Search currency…"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                aria-label="Filter currencies"
              />
            </div>
          </div>

          <div className="table-wrapper">
            <table className="rates-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>Fav</th>
                  <th>Currency</th>
                  <th>1 {base} =</th>
                  <th>{numericAmount.toLocaleString()} {base} =</th>
                  <th>Consensus Source</th>
                  <th>Agreement</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredRates.map(([cur, r]) => {
                  const convertedVal = (r.rate * numericAmount).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                  });
                  const isFav = favorites.includes(cur);

                  return (
                    <tr key={cur} className={r.disputed ? 'row-disputed' : ''}>
                      <td className="fav-cell">
                        <button
                          type="button"
                          className={`btn-fav ${isFav ? 'active' : ''}`}
                          onClick={() => toggleFavorite(cur)}
                          title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                          aria-label={`Favorite ${cur}`}
                        >
                          {isFav ? '★' : '☆'}
                        </button>
                      </td>
                      <td className="currency-cell">
                        <span className="cur-code">{cur}</span>
                      </td>
                      <td className="rate-cell">
                        {r.rate.toFixed(4)}
                        {r.disputed && (
                          <span
                            className="dispute-warn"
                            title="An upstream provider deviated >2%; median consensus applied"
                          >
                            median
                          </span>
                        )}
                      </td>
                      <td className="total-cell">
                        <strong>{convertedVal}</strong> {cur}
                      </td>
                      <td className="source-cell">
                        <span className="source-tag">{r.source}</span>
                      </td>
                      <td className="agreement-cell">
                        <span className={`agreement-pill ${r.disputed ? 'disputed' : 'ok'}`}>
                          {r.agreeingSources} source{r.agreeingSources === 1 ? '' : 's'}
                        </span>
                      </td>
                      <td className="action-cell">
                        <button
                          className="btn-copy-table"
                          onClick={() => handleCopy(`${convertedVal} ${cur}`, cur)}
                          title="Copy amount to clipboard"
                          aria-label={`Copy converted ${cur} amount`}
                        >
                          {copiedCur === cur ? '✓' : 'Copy'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Footer & Compliance Attributions */}
      <footer className="footer" role="contentinfo">
        <p className="attribution">
          <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">
            open.er-api.com
          </a>
          {' · '}
          <a href="https://frankfurter.dev" target="_blank" rel="noreferrer">
            Frankfurter (ECB)
          </a>
          {' · '}
          <a href="https://github.com/fawazahmed0/exchange-api" target="_blank" rel="noreferrer">
            fawazahmed0/currency-api
          </a>
        </p>
        {meta && (
          <p className="sources-audit">
            Active feeds: <strong>{meta.sourcesOk.join(', ')}</strong>
            {meta.sourcesFailed?.length > 0 && (
              <span className="failed-sources">
                {' · '}Unavailable: {meta.sourcesFailed.map((s) => s.name).join(', ')}
              </span>
            )}
          </p>
        )}
        <p className="sources-audit">
          Self-host or integrate via REST API · <a href={`${REPO_URL}#quick-start-local-setup`} target="_blank" rel="noreferrer">Docs &amp; API Reference</a>
        </p>
      </footer>

      {/* Live Telemetry Modal */}
      {showMetrics && (
        <div className="modal-backdrop" onClick={() => setShowMetrics(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Service telemetry">
            <button className="btn-modal-close" onClick={() => setShowMetrics(false)} aria-label="Close telemetry modal">✕</button>
            <div className="modal-badge">LIVE TELEMETRY</div>
            <h2>Service Health &amp; Circuit Breakers</h2>

            {metricsError && (
              <p className="metrics-error">Failed to load /metrics: {metricsError}</p>
            )}

            {!metrics && !metricsError && (
              <p className="modal-subtext">Loading metrics…</p>
            )}

            {metrics && (
              <div className="metrics-body">
                <div className="metrics-grid">
                  <div className="metric-box">
                    <span className="metric-label">Cache Hits</span>
                    <strong>{metrics.cache?.hits ?? 0}</strong>
                  </div>
                  <div className="metric-box">
                    <span className="metric-label">Cache Misses</span>
                    <strong>{metrics.cache?.misses ?? 0}</strong>
                  </div>
                  <div className="metric-box">
                    <span className="metric-label">Deduped</span>
                    <strong>{metrics.cache?.dedupes ?? 0}</strong>
                  </div>
                  <div className="metric-box">
                    <span className="metric-label">SWR Refreshes</span>
                    <strong>{metrics.cache?.swrRefreshes ?? 0}</strong>
                  </div>
                </div>

                <h4 className="metrics-heading">Provider Circuit Breakers</h4>
                <ul className="modal-features">
                  {Object.entries(metrics.circuitBreakers || {}).map(([name, info]) => (
                    <li key={name} className="breaker-row">
                      <span>{name}</span>
                      <span className={`breaker-pill breaker-${info.state.toLowerCase()}`}>
                        {info.state}
                      </span>
                    </li>
                  ))}
                </ul>

                <p className="modal-subtext">
                  Uptime: {Math.round(metrics.uptime || 0)}s · Live key routing: {metrics.premium?.enabled ? 'enabled' : 'not configured'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
