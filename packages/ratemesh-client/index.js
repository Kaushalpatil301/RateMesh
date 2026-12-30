/**
 * Error thrown when a RateMesh API request returns a non-2xx status.
 */
export class RateMeshError extends Error {
  constructor(message, { status, code, details, retryAfter } = {}) {
    super(message);
    this.name = 'RateMeshError';
    this.status = status;
    this.code = code || 'REQUEST_FAILED';
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

/**
 * Zero-dependency client for a running RateMesh server (Node.js 18+ and browsers).
 */
export class RateMeshClient {
  constructor(options = {}) {
    const baseUrl = options.baseUrl || 'http://localhost:3001';
    this.baseUrl = String(baseUrl).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.fetchImpl = options.fetch || globalThis.fetch;

    if (typeof this.fetchImpl !== 'function') {
      throw new TypeError('A fetch implementation is required (Node.js 18+ or pass options.fetch).');
    }
  }

  async _request(pathname, { signal } = {}) {
    const url = `${this.baseUrl}${pathname}`;
    const timeoutSignal = this.timeoutMs > 0 && typeof AbortSignal?.timeout === 'function'
      ? AbortSignal.timeout(this.timeoutMs)
      : undefined;

    const combinedSignal = signal && timeoutSignal && typeof AbortSignal?.any === 'function'
      ? AbortSignal.any([signal, timeoutSignal])
      : signal || timeoutSignal;

    const res = await this.fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: combinedSignal
    });

    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }

    if (!res.ok) {
      const retryHeader = res.headers?.get?.('retry-after');
      const retryAfter = retryHeader != null ? Number(retryHeader) : undefined;
      throw new RateMeshError(body?.error || `HTTP ${res.status}`, {
        status: res.status,
        code: body?.code,
        details: body?.details,
        retryAfter: Number.isFinite(retryAfter) ? retryAfter : undefined
      });
    }

    return body;
  }

  /**
   * Fetch consensus exchange rates and optional converted amounts.
   */
  async getRates({ base = 'USD', symbols, amount, intent, signal } = {}) {
    const params = new URLSearchParams();
    if (base) params.set('base', String(base).toUpperCase());
    if (Array.isArray(symbols) && symbols.length > 0) {
      params.set('symbols', symbols.map((s) => String(s).toUpperCase()).join(','));
    } else if (typeof symbols === 'string' && symbols.trim()) {
      params.set('symbols', symbols.trim().toUpperCase());
    }
    if (amount !== undefined && amount !== null) {
      params.set('amount', String(amount));
    }
    if (intent) {
      params.set('intent', String(intent));
    }

    const qs = params.toString();
    return this._request(`/api/rates${qs ? `?${qs}` : ''}`, { signal });
  }

  async getHealth({ signal } = {}) {
    return this._request('/health', { signal });
  }

  async getReadiness({ signal } = {}) {
    return this._request('/health/ready', { signal });
  }

  async getMetrics({ signal } = {}) {
    return this._request('/metrics', { signal });
  }
}

export function createClient(options) {
  return new RateMeshClient(options);
}
