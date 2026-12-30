export interface RateMeshClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export interface GetRatesOptions {
  base?: string;
  symbols?: string[] | string;
  amount?: number;
  intent?: 'normal' | 'high';
  signal?: AbortSignal;
}

export interface RateQuote {
  rate: number;
  source: string;
  asOf: number;
  ageSeconds: number;
  freshness: 'live' | 'fresh' | 'aging' | 'stale';
  agreeingSources: number;
  disputed: boolean;
  isPremium: boolean;
}

export interface RatesResponse {
  base: string;
  amount: number;
  rates: Record<string, RateQuote>;
  converted: Record<string, number>;
  meta: {
    status: 'live' | 'fresh' | 'aging' | 'stale';
    freshnessLabel: string;
    degraded: boolean;
    message: string;
    asOf: number;
    oldestAsOf: number;
    medianAsOf: number;
    asOfFormatted: string;
    ageSeconds: number;
    lastCheckedAt: number;
    lastCheckedSeconds: number;
    servedFromCache: boolean;
    isSWR: boolean;
    premiumUsed: boolean;
    sourcesOk: string[];
    sourcesFailed: Array<{ name: string; error: string }>;
    premiumBudget: {
      enabled: boolean;
      day: string;
      used: number;
      limit: number;
      perUserLimit: number;
    };
  };
}

export class RateMeshError extends Error {
  status?: number;
  code: string;
  details?: unknown;
  retryAfter?: number;
  constructor(
    message: string,
    info?: { status?: number; code?: string; details?: unknown; retryAfter?: number }
  );
}

export class RateMeshClient {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  constructor(options?: RateMeshClientOptions);
  getRates(options?: GetRatesOptions): Promise<RatesResponse>;
  getHealth(options?: { signal?: AbortSignal }): Promise<{ status: string; uptime: number; timestamp: number }>;
  getReadiness(options?: { signal?: AbortSignal }): Promise<Record<string, unknown>>;
  getMetrics(options?: { signal?: AbortSignal }): Promise<Record<string, unknown>>;
}

export function createClient(options?: RateMeshClientOptions): RateMeshClient;
