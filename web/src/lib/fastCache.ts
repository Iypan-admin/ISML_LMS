// ============================================================================
// AiYpan ENTERPRISE ZERO-LATENCY IN-MEMORY DATA CACHE (0ms SWR ENGINE)
// Instantly serves cached responses (0ms) on page navigation or refresh,
// and background revalidates or updates via SSE Webhook push.
// ============================================================================
import { getTabToken, getTabUser } from '@/lib/tabSession';

type CacheEntry<T = any> = {
  data: T;
  timestamp: number;
};

class ClientFastCache {
  private cache: Map<string, CacheEntry> = new Map();

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('isml_fast_cache');
        if (stored) {
          const parsed = JSON.parse(stored);
          Object.entries(parsed).forEach(([key, val]) => {
            this.cache.set(key, val as CacheEntry);
          });
        }
      } catch {}
    }
  }

  get<T = any>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    return entry.data as T;
  }

  set<T = any>(key: string, data: T) {
    const entry: CacheEntry<T> = {
      data,
      timestamp: Date.now(),
    };
    this.cache.set(key, entry);

    if (typeof window !== 'undefined') {
      try {
        const obj: Record<string, any> = {};
        this.cache.forEach((v, k) => {
          obj[k] = v;
        });
        sessionStorage.setItem('isml_fast_cache', JSON.stringify(obj));
      } catch {}
    }
  }

  clear(pattern?: string) {
    if (!pattern) {
      this.cache.clear();
      if (typeof window !== 'undefined') sessionStorage.removeItem('isml_fast_cache');
      return;
    }
    const toDelete: string[] = [];
    this.cache.forEach((_, k) => {
      if (k.includes(pattern)) toDelete.push(k);
    });
    toDelete.forEach((k) => this.cache.delete(k));
    if (toDelete.length > 0 && typeof window !== 'undefined') {
      try {
        const obj: Record<string, any> = {};
        this.cache.forEach((v, k) => {
          obj[k] = v;
        });
        sessionStorage.setItem('isml_fast_cache', JSON.stringify(obj));
      } catch {}
    }
  }
}

export const fastCache = new ClientFastCache();

const ADMIN_PREFETCH_ENDPOINTS = [
  '/api/live-classes',
  '/api/portals/batches',
  '/api/portals/courses',
  '/api/portals/faculty',
  '/api/portals/approvals',
  '/api/portals/institutions',
  '/api/portals/users',
  '/api/portals/students',
  '/api/portals/assignments',
];

const ROLE_PREFETCH_ENDPOINTS: Record<string, string[]> = {
  STUDENT: ['/api/live-classes', '/api/portals/assignments'],
  PARENT: ['/api/live-classes'],
  TUTOR: [
    '/api/live-classes',
    '/api/portals/batches',
    '/api/portals/courses',
    '/api/portals/faculty',
    '/api/portals/students',
    '/api/portals/assignments',
  ],
  FACULTY: [
    '/api/live-classes',
    '/api/portals/batches',
    '/api/portals/courses',
    '/api/portals/faculty',
    '/api/portals/students',
    '/api/portals/assignments',
  ],
  FINANCE: [
    '/api/live-classes',
    '/api/portals/batches',
    '/api/portals/courses',
    '/api/portals/institutions',
    '/api/portals/students',
  ],
  SALES: [
    '/api/live-classes',
    '/api/portals/batches',
    '/api/portals/courses',
    '/api/portals/institutions',
    '/api/portals/students',
  ],
  SUPER_ADMIN: ADMIN_PREFETCH_ENDPOINTS,
  ADMIN_HEAD: ADMIN_PREFETCH_ENDPOINTS,
  ACADEMIC_MANAGER: ADMIN_PREFETCH_ENDPOINTS,
  COLLEGE_ADMIN: ADMIN_PREFETCH_ENDPOINTS,
  SCHOOL_ADMIN: ADMIN_PREFETCH_ENDPOINTS,
};

function parseRoleFromStoredUser(raw: string | null): string {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    const candidate = parsed?.role ?? parsed?.userType ?? parsed?.roleCode ?? '';
    return String(candidate || '').trim().toUpperCase();
  } catch {
    return raw.trim().toUpperCase();
  }
}

function resolveActiveUserRole(token: string): string {
  const tabUser = getTabUser();
  const tabRole = String(tabUser?.role ?? tabUser?.userType ?? tabUser?.roleCode ?? '').trim().toUpperCase();
  if (tabRole) return tabRole;

  try {
    const fromUser = parseRoleFromStoredUser(localStorage.getItem('user'));
    if (fromUser) return fromUser;

    const fromIsmlUser = parseRoleFromStoredUser(localStorage.getItem('isml_user'));
    if (fromIsmlUser) return fromIsmlUser;

    const fromIsmlRole = localStorage.getItem('isml_role');
    if (fromIsmlRole) return fromIsmlRole.trim().toUpperCase();
  } catch {}

  if (token && token.split('.').length === 3) {
    try {
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(base64));
      const jwtRole = String(payload?.role ?? payload?.userType ?? '').trim().toUpperCase();
      if (jwtRole) return jwtRole;
    } catch {}
  }

  return '';
}

// 🚀 Preload role-appropriate portal endpoints in background on first load
export function prefetchAllPortalData() {
  if (typeof window === 'undefined') return;

  const token = getTabToken() || localStorage.getItem('token') || '';
  if (!token) return;

  const role = resolveActiveUserRole(token);
  const endpoints = ROLE_PREFETCH_ENDPOINTS[role] || [];
  if (endpoints.length === 0) return;

  endpoints.forEach((url) => {
    if (!fastCache.get(url)) {
      fetch(url, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) fastCache.set(url, data);
        })
        .catch(() => {});
    }
  });
}

export interface ResilientFetchOptions extends RequestInit {
  idempotencyKey?: string;
}

const MAX_RETRY_AFTER_MS = 2000;
const DEFAULT_RETRY_DELAY_MS = 500;
const RETRYABLE_STATUS_CODES = new Set([429, 503]);

function generateRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseRetryAfterMs(headerValue: string | null): number {
  if (!headerValue) return DEFAULT_RETRY_DELAY_MS;
  const trimmed = headerValue.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds)) {
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, Math.round(seconds * 1000)));
  }
  const targetMs = Date.parse(trimmed);
  if (Number.isFinite(targetMs)) {
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, targetMs - Date.now()));
  }
  return DEFAULT_RETRY_DELAY_MS;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resilient fetch helper:
 * - Generates an X-Request-Id header automatically if absent.
 * - Attaches optional Idempotency-Key header for safe mutation retries.
 * - Performs at most 1 bounded retry on HTTP 429/503 honoring Retry-After up to 2s
 *   (and 1 retry on transient network errors when idempotent or GET/HEAD).
 */
export async function resilientFetch(
  url: string,
  options: ResilientFetchOptions = {}
): Promise<Response> {
  const { idempotencyKey, headers: rawHeaders, ...fetchOptions } = options;
  const headers = new Headers(rawHeaders);

  if (!headers.has('X-Request-Id')) {
    headers.set('X-Request-Id', generateRequestId());
  }
  if (idempotencyKey && !headers.has('Idempotency-Key')) {
    headers.set('Idempotency-Key', idempotencyKey);
  }

  const method = String(fetchOptions.method || 'GET').toUpperCase();
  const isSafeToRetryNetworkError = Boolean(idempotencyKey) || method === 'GET' || method === 'HEAD';
  const requestInit: RequestInit = { ...fetchOptions, headers };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, requestInit);
      if (attempt === 0 && RETRYABLE_STATUS_CODES.has(res.status) && !fetchOptions.signal?.aborted) {
        const delayMs = parseRetryAfterMs(res.headers.get('Retry-After'));
        await sleep(delayMs);
        continue;
      }
      return res;
    } catch (err) {
      if (attempt === 0 && isSafeToRetryNetworkError && !fetchOptions.signal?.aborted) {
        await sleep(DEFAULT_RETRY_DELAY_MS);
        continue;
      }
      throw err;
    }
  }

  return fetch(url, requestInit);
}

/**
 * 0ms Instant Fetch Wrapper (Stale-While-Revalidate):
 * 1. Immediately returns cached data in 0ms if present.
 * 2. Background revalidates with backend API.
 * 3. Calls onSuccess callback with fresh data.
 */
export async function fastFetch<T = any>(
  url: string,
  onData: (data: T, fromCache: boolean) => void,
  options?: RequestInit
): Promise<T | null> {
  // 1. Instant 0ms Cache Return
  const cached = fastCache.get<T>(url);
  if (cached) {
    onData(cached, true);
  }

  // 2. Fast background revalidation
  try {
    const token = getTabToken();
    const headers = new Headers(options?.headers);
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    const res = await fetch(url, {
      ...options,
      credentials: options?.credentials ?? 'include',
      headers,
    });
    if (res.ok) {
      const fresh = await res.json();
      fastCache.set<T>(url, fresh);
      onData(fresh, false);
      return fresh;
    }
  } catch (e) {
    // If backend is slow/offline, cached was already served at 0ms!
  }

  return cached;
}
