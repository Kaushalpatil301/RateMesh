import { useEffect, useState, useCallback, useRef } from 'react';
import {
  BrandMark,
  ArrowLeftRight,
  RefreshCw,
  SunIcon,
  MoonIcon,
  ActivityIcon,
  CopyIcon,
  CheckIcon,
  StarIcon,
  SearchIcon,
  ShieldCheckIcon,
  AlertTriangleIcon,
  ZapIcon,
  ClockIcon,
  ExternalLinkIcon
} from './icons.jsx';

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
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
};

const formatUptime = (secs) => {
  const s = Math.max(0, Math.round(secs || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
};

const BADGE_MAP = {
  live: { label: 'Live Authenticated', style: 'badge-live', Icon: ZapIcon },
  fresh: { label: 'Up to Date', style: 'badge-fresh', Icon: ShieldCheckIcon },
  aging: { label: 'Aging Reference', style: 'badge-aging', Icon: ClockIcon },
  stale: { label: 'Outdated', style: 'badge-stale', Icon: AlertTriangleIcon },
};

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5];

export default function App() {
  const [base, setBase] = useState('USD');
  const [target, setTarget] = useState('EUR');
  const [amount, setAmount] = useState('100');
  const [searchFilter, setSearchFilter] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [metrics, setMetrics] = useState(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState(null);
  const [copiedCur, setCopiedCur] = useState(null);

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('rm_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('rm_theme', theme);
    } catch {}
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const abortControllerRef = useRef(null);
  const requestIdRef = useRef(0);
  const lastFetchTimeRef = useRef(Date.now());
  const premiumEnabled = Boolean(data?.meta?.premiumBudget?.enabled);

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
  }, [base]);

  const fetchMetrics = useCallback(async () => {
    setMetricsLoading(true);
    setMetricsError(null);
    try {
      const res = await fetch('/metrics');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setMetrics(await res.json());
    } catch (err) {
      setMetricsError(err.message);
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  const toggleTelemetry = () => {
    setShowTelemetry((prev) => {
      const next = !prev;
      if (next) fetchMetrics();
      return next;
    });
  };

  // Fetch when base currency changes
  useEffect(() => {
    const isHighValue = Number(amount) >= HIGH_INTENT_AMOUNT && premiumEnabled;
    fetchRates(isHighValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, fetchRates]);

  // Only re-query on high-intent threshold crossing when an authenticated key is configured
  const isHighIntent = Number(amount) >= HIGH_INTENT_AMOUNT;
  useEffect(() => {
    if (!premiumEnabled || !isHighIntent) return;
    const timer = setTimeout(() => fetchRates(true), 350);
    return () => clearTimeout(timer);
  }, [isHighIntent, premiumEnabled, fetchRates]);

  // Track recent pairs only when base or target changes
  useEffect(() => {
    if (base === target) return;
    setRecents((prev) => {
      const item = `${base} → ${target}`;
      const updated = [item, ...prev.filter((i) => i !== item)].slice(0, 4);
      try { localStorage.setItem('rm_recents', JSON.stringify(updated)); } catch {}
      return updated;
    });
  }, [base, target]);

  // Background refresh paused while tab is hidden
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchRates(false);
      }
    }, 60000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchTimeRef.current > 120000) {
        fetchRates(false);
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
    setBase(target);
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
      setTimeout(() => setCopiedCur(null), 1800);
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
  const BadgeIcon = badge?.Icon;
  const numericAmount = isNaN(Number(amount)) || Number(amount) < 0 ? 0 : Number(amount);
  const targetRateObj = data?.rates?.[target];
  const targetRate = targetRateObj?.rate || 0;
  const targetConverted = (numericAmount * targetRate).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const allRateEntries = Object.entries(data?.rates || {});
  const filteredRates = allRateEntries
    .filter(([cur]) => !searchFilter || cur.toLowerCase().includes(searchFilter.trim().toLowerCase()))
    .sort(([a], [b]) => {
      const aFav = favorites.includes(a);
      const bFav = favorites.includes(b);
      if (aFav && !bFav) return -1;
      if (!aFav && bFav) return 1;
      return a.localeCompare(b);
    });

  return (
    <div className="app-shell">
      <header className="topbar" role="banner">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <BrandMark size={20} />
          </div>
          <div className="brand-text">
            <h1>RateMesh</h1>
            <p className="brand-subtitle">Multi-source FX consensus &amp; failover</p>
          </div>
        </div>

        <nav className="topbar-actions" aria-label="Workspace controls">
          <button
            type="button"
            className={`btn-control ${showTelemetry ? 'is-active' : ''}`}
            onClick={toggleTelemetry}
            aria-expanded={showTelemetry}
            aria-controls="telemetry-panel"
          >
            <ActivityIcon size={15} />
            <span>Telemetry</span>
          </button>

          <button
            type="button"
            className="btn-icon-control"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
          </button>

          <a
            className="btn-control"
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
          >
            <span>GitHub</span>
            <ExternalLinkIcon size={13} />
          </a>
        </nav>
      </header>

      <main className="main-content">
        {/* Inline System Telemetry Panel (progressive disclosure, no modal) */}
        {showTelemetry && (
          <section id="telemetry-panel" className="panel telemetry-panel" aria-label="System telemetry">
            <div className="panel-toolbar">
              <div className="panel-title-group">
                <h2>System Telemetry</h2>
                {metrics && (
                  <span className="muted-meta">Uptime {formatUptime(metrics.uptime)}</span>
                )}
              </div>
              <button
                type="button"
                className="btn-subtle"
                onClick={fetchMetrics}
                disabled={metricsLoading}
              >
                <RefreshCw size={13} className={metricsLoading ? 'spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            {metricsError && (
              <p className="inline-error">Could not load telemetry from /metrics: {metricsError}</p>
            )}

            {metrics && (
              <div className="telemetry-content">
                <div className="stat-strip">
                  <div className="stat-item">
                    <span className="stat-label">Cache hits</span>
                    <span className="stat-value tabular">{metrics.cache?.hits ?? 0}</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-label">Cache misses</span>
                    <span className="stat-value tabular">{metrics.cache?.misses ?? 0}</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-label">Deduped calls</span>
                    <span className="stat-value tabular">{metrics.cache?.dedupes ?? 0}</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-label">SWR refreshes</span>
                    <span className="stat-value tabular">{metrics.cache?.swrRefreshes ?? 0}</span>
                  </div>
                </div>

                <div className="breaker-list" role="list" aria-label="Provider circuit breakers">
                  {Object.entries(metrics.circuitBreakers || {}).map(([name, info]) => (
                    <div key={name} className="breaker-item" role="listitem">
                      <span className="breaker-name">{name}</span>
                      <span className={`state-pill state-${info.state.toLowerCase()}`}>
                        <span className="state-dot" aria-hidden="true" />
                        {info.state}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Primary Converter Panel */}
        <section className="panel converter-panel" aria-label="Currency converter">
          <div className="converter-grid">
            <div className="field field-amount">
              <label htmlFor="amount-input">Amount</label>
              <input
                id="amount-input"
                className="tabular"
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="100"
              />
            </div>

            <div className="field">
              <label htmlFor="base-select">From</label>
              <select
                id="base-select"
                value={base}
                onChange={(e) => {
                  const nextBase = e.target.value;
                  setBase(nextBase);
                  if (nextBase === target) {
                    setTarget(BASES.find((b) => b !== nextBase) || 'EUR');
                  }
                }}
              >
                {BASES.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div className="field-swap">
              <button
                type="button"
                className="btn-swap"
                onClick={handleSwap}
                title="Swap currencies"
                aria-label="Swap base and target currencies"
              >
                <ArrowLeftRight size={16} />
              </button>
            </div>

            <div className="field">
              <label htmlFor="target-select">To</label>
              <select
                id="target-select"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                {BASES.filter((b) => b !== base).map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div className="field-action">
              <button
                type="button"
                className="btn-primary"
                onClick={() => fetchRates(true)}
                disabled={loading}
              >
                <RefreshCw size={15} className={loading ? 'spin' : ''} />
                <span>{loading ? 'Updating' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          <div className="converter-output" aria-live="polite">
            <div className="conversion-readout">
              {targetRateObj ? (
                <>
                  <span className="readout-equation tabular">
                    {numericAmount.toLocaleString()} {base} =
                  </span>
                  <strong className="readout-total tabular">
                    {targetConverted} {target}
                  </strong>
                  <button
                    type="button"
                    className="btn-subtle"
                    onClick={() => handleCopy(`${targetConverted} ${target}`, target)}
                    aria-label="Copy converted amount"
                  >
                    {copiedCur === target ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    <span>{copiedCur === target ? 'Copied' : 'Copy'}</span>
                  </button>
                </>
              ) : (
                <span className="skeleton-bar skeleton-lg" aria-label="Loading conversion" />
              )}
            </div>

            {targetRateObj && (
              <div className="readout-unit tabular">
                1 {base} = {targetRate.toFixed(4)} {target}
                <span className="unit-source">{targetRateObj.source}</span>
              </div>
            )}
          </div>

          <div className="converter-meta-row">
            <div className="chip-group" role="group" aria-label="Quick amounts">
              {PRESET_AMOUNTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`chip ${numericAmount === p ? 'is-selected' : ''}`}
                  onClick={() => setAmount(String(p))}
                >
                  {p.toLocaleString()}
                </button>
              ))}
            </div>

            {recents.length > 0 && (
              <div className="chip-group chip-group-recents" role="group" aria-label="Recent pairs">
                <span className="chip-label">Recent</span>
                {recents.map((pair) => {
                  const [f, t] = pair.split(' → ');
                  return (
                    <button
                      key={pair}
                      type="button"
                      className="chip chip-quiet"
                      onClick={() => { setBase(f); setTarget(t); }}
                    >
                      {f}/{t}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Freshness Status Strip */}
        {meta && (
          <section className={`status-strip status-${meta.status}`} role="status" aria-live="polite">
            <div className="status-main">
              <span className={`status-pill ${badge.style}`}>
                <BadgeIcon size={13} />
                <span>{meta.freshnessLabel || badge.label}</span>
              </span>

              <div className="status-timestamps tabular">
                <span>Rates fixed {formatAgo(meta.ageSeconds)}</span>
                <span className="dot-sep" aria-hidden="true">·</span>
                <span>Checked {formatAgo(meta.lastCheckedSeconds)}</span>
                {meta.servedFromCache && (
                  <>
                    <span className="dot-sep" aria-hidden="true">·</span>
                    <span>Cache hit{meta.isSWR ? ' (SWR)' : ''}</span>
                  </>
                )}
                {meta.premiumUsed && (
                  <>
                    <span className="dot-sep" aria-hidden="true">·</span>
                    <span className="live-indicator">Authenticated live feed</span>
                  </>
                )}
              </div>
            </div>
            <p className="status-note">{meta.message}</p>
          </section>
        )}

        {/* Error Alert */}
        {error && (
          <section className="alert-error" role="alert">
            <AlertTriangleIcon size={16} />
            <div className="alert-body">
              <strong>
                {data ? 'Refresh interrupted — showing last verified rates.' : 'Unable to reach exchange-rate feeds.'}
              </strong>
              <span>{error}</span>
            </div>
            {!data && (
              <button type="button" className="btn-error-retry" onClick={() => fetchRates(false)}>
                Retry
              </button>
            )}
          </section>
        )}

        {/* Rates Data Table */}
        <section className="panel table-panel" aria-label="Consensus exchange rates">
          <div className="table-toolbar">
            <div>
              <h2>Consensus Rates</h2>
              <p className="muted-meta">
                {meta
                  ? `Cross-checked across ${meta.sourcesOk?.length || 1} active provider${meta.sourcesOk?.length === 1 ? '' : 's'}`
                  : 'Loading provider feeds…'}
              </p>
            </div>

            <div className="search-wrap">
              <SearchIcon size={14} />
              <input
                type="search"
                className="search-input"
                placeholder="Filter currency…"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchFilter('');
                }}
                aria-label="Filter currencies"
              />
            </div>
          </div>

          <div className="table-scroll">
            <table className="rates-table">
              <thead>
                <tr>
                  <th className="col-fav" aria-label="Favorite" />
                  <th>Currency</th>
                  <th className="col-num">1 {base}</th>
                  <th className="col-num">{numericAmount.toLocaleString()} {base}</th>
                  <th>Source</th>
                  <th>Consensus</th>
                  <th className="col-action"><span className="sr-only">Copy</span></th>
                </tr>
              </thead>
              <tbody>
                {!data && loading && SKELETON_ROWS.map((row) => (
                  <tr key={row} className="skeleton-row">
                    <td><span className="skeleton-bar skeleton-xs" /></td>
                    <td><span className="skeleton-bar skeleton-sm" /></td>
                    <td className="col-num"><span className="skeleton-bar skeleton-sm" /></td>
                    <td className="col-num"><span className="skeleton-bar skeleton-md" /></td>
                    <td><span className="skeleton-bar skeleton-md" /></td>
                    <td><span className="skeleton-bar skeleton-sm" /></td>
                    <td className="col-action"><span className="skeleton-bar skeleton-xs" /></td>
                  </tr>
                ))}

                {data && filteredRates.length === 0 && (
                  <tr>
                    <td colSpan={7} className="empty-state">
                      <p>No currencies match &ldquo;{searchFilter}&rdquo;.</p>
                      <button
                        type="button"
                        className="btn-subtle"
                        onClick={() => setSearchFilter('')}
                      >
                        Clear filter
                      </button>
                    </td>
                  </tr>
                )}

                {filteredRates.map(([cur, r]) => {
                  const convertedVal = (r.rate * numericAmount).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                  });
                  const isFav = favorites.includes(cur);

                  return (
                    <tr key={cur} className={r.disputed ? 'is-disputed' : ''}>
                      <td className="col-fav">
                        <button
                          type="button"
                          className={`btn-star ${isFav ? 'is-fav' : ''}`}
                          onClick={() => toggleFavorite(cur)}
                          title={isFav ? 'Remove from favorites' : 'Pin to top'}
                          aria-label={isFav ? `Unfavorite ${cur}` : `Favorite ${cur}`}
                        >
                          <StarIcon size={15} filled={isFav} />
                        </button>
                      </td>
                      <td>
                        <span className="currency-code">{cur}</span>
                      </td>
                      <td className="col-num tabular mono-data">
                        {r.rate.toFixed(4)}
                      </td>
                      <td className="col-num tabular total-val">
                        {convertedVal} <span className="muted-code">{cur}</span>
                      </td>
                      <td>
                        <span className="source-label">{r.source}</span>
                      </td>
                      <td>
                        <span
                          className={`consensus-pill ${r.disputed ? 'is-disputed' : 'is-verified'}`}
                          title={
                            r.disputed
                              ? 'An upstream provider deviated >2%; median consensus applied'
                              : `${r.agreeingSources} providers agree within tolerance`
                          }
                        >
                          {r.disputed ? 'Median fallback' : `${r.agreeingSources} agree`}
                        </span>
                      </td>
                      <td className="col-action">
                        <button
                          type="button"
                          className="btn-row-copy"
                          onClick={() => handleCopy(`${convertedVal} ${cur}`, cur)}
                          aria-label={`Copy ${convertedVal} ${cur}`}
                        >
                          {copiedCur === cur ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="footer" role="contentinfo">
        <div className="footer-links">
          <span>Data:</span>
          <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">open.er-api.com</a>
          <span className="dot-sep" aria-hidden="true">·</span>
          <a href="https://frankfurter.dev" target="_blank" rel="noreferrer">Frankfurter (ECB)</a>
          <span className="dot-sep" aria-hidden="true">·</span>
          <a href="https://github.com/fawazahmed0/exchange-api" target="_blank" rel="noreferrer">fawazahmed0/currency-api</a>
        </div>
        {meta && (
          <p className="footer-audit">
            Active: <strong>{meta.sourcesOk.join(', ')}</strong>
            {meta.sourcesFailed?.length > 0 && (
              <span className="audit-degraded">
                {' · '}Unavailable: {meta.sourcesFailed.map((s) => s.name).join(', ')}
              </span>
            )}
          </p>
        )}
        <p className="footer-audit">
          MIT License · <a href={`${REPO_URL}#quick-start`} target="_blank" rel="noreferrer">Self-host &amp; API Docs</a>
        </p>
      </footer>
    </div>
  );
}
