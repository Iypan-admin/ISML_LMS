// ============================================================================
// ISML ENTERPRISE ZERO-LATENCY IN-MEMORY CACHE (0ms - 5ms SWR BACKEND ENGINE)
// Avoids blocking remote PostgreSQL Supabase network queries (1500ms - 2000ms latency)
// Serves instantly from memory and performs background asynchronous revalidation.
// ============================================================================

import * as crypto from 'crypto';
import type { RedisService } from '../common/redis.service';

export interface CacheEntry<T = any> {
  data: T;
  timestamp: number;
}

export class BackendCacheService {
  private static store: Map<string, CacheEntry> = new Map();
  private static activeSyncs: Set<string> = new Set();
  private static redis: RedisService | null = null;

  /**
   * Attach optional L2 Redis service for distributed caching
   */
  public static attachRedis(redis: RedisService | null): void {
    this.redis = redis;
  }

  /**
   * Return currently attached L2 Redis service (or null)
   */
  public static getRedis(): RedisService | null {
    return this.redis;
  }

  /**
   * Deterministic SHA-256 cache key builder
   */
  public static hashKey(prefix: string, input: string): string {
    const hash = crypto.createHash('sha256').update(input).digest('hex');
    return `${prefix}:${hash}`;
  }

  /**
   * Get cached data synchronously in < 1ms
   */
  public static get<T = any>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    return entry.data as T;
  }

  /**
   * Set cached data
   */
  public static set<T = any>(key: string, data: T): void {
    this.store.set(key, {
      data,
      timestamp: Date.now(),
    });
  }

  /**
   * Invalidate specific cache keys or matching pattern
   */
  public static invalidate(pattern?: string): void {
    if (!pattern) {
      this.store.clear();
      return;
    }
    const toDelete: string[] = [];
    this.store.forEach((_, key) => {
      if (key.includes(pattern)) toDelete.push(key);
    });
    toDelete.forEach((k) => this.store.delete(k));
  }

  /**
   * Fast Stale-While-Revalidate Engine:
   * 1. If cache hit -> returns cached result INSTANTLY (< 2ms)
   *    and triggers background revalidation if older than ttlMs or when forceRefresh is requested.
   * 2. If cache miss -> executes async fetcher, caches it, and returns it.
   */
  public static async getOrFetch<T = any>(
    key: string,
    fetcher: () => Promise<T>,
    fallbackData?: T,
    ttlMs: number = 30000 // 30 seconds fresh cache
  ): Promise<T> {
    const existing = this.store.get(key);

    if (existing) {
      const isStale = Date.now() - existing.timestamp > ttlMs;
      // If stale and not currently syncing, sync in background without blocking response
      if (isStale && !this.activeSyncs.has(key)) {
        this.activeSyncs.add(key);
        fetcher()
          .then((fresh) => {
            if (fresh !== undefined && fresh !== null) {
              this.set(key, fresh);
            }
          })
          .catch(() => {})
          .finally(() => {
            this.activeSyncs.delete(key);
          });
      }
      return existing.data as T;
    }

    // Cache Miss:
    // If fallbackData is provided, seed the cache with fallback immediately,
    // trigger background fetch, and return fallback in 0ms!
    if (fallbackData !== undefined) {
      this.set(key, fallbackData);
      if (!this.activeSyncs.has(key)) {
        this.activeSyncs.add(key);
        fetcher()
          .then((fresh) => {
            if (fresh !== undefined && fresh !== null) {
              this.set(key, fresh);
            }
          })
          .catch(() => {})
          .finally(() => {
            this.activeSyncs.delete(key);
          });
      }
      return fallbackData;
    }

    // Otherwise await once to seed cache
    try {
      const fresh = await fetcher();
      this.set(key, fresh);
      return fresh;
    } catch (err) {
      if (fallbackData !== undefined) return fallbackData;
      throw err;
    }
  }

  /**
   * Read from L1 memory (if fresh within l1TtlMs) or fall back to L2 Redis (backfilling L1).
   * Fails gracefully if Redis is unavailable or returns invalid JSON.
   */
  public static async getDistributed<T = any>(
    key: string,
    l1TtlMs: number = 30_000,
  ): Promise<{ value: T; tier: 'L1' | 'L2' } | null> {
    const existing = this.store.get(key);
    if (existing && l1TtlMs > 0 && Date.now() - existing.timestamp < l1TtlMs) {
      return { value: existing.data as T, tier: 'L1' };
    }

    if (!this.redis) {
      return null;
    }

    try {
      const raw = await this.redis.get(`l2:${key}`);
      if (raw === null || raw === undefined) {
        return null;
      }
      const parsed = JSON.parse(raw) as T;
      this.set(key, parsed);
      return { value: parsed, tier: 'L2' };
    } catch {
      return null;
    }
  }

  /**
   * Write to L1 memory and L2 Redis (with TTL in seconds).
   * Fails gracefully if Redis is unavailable or errors.
   */
  public static async setDistributed<T = any>(
    key: string,
    data: T,
    ttlSeconds: number = 300,
  ): Promise<void> {
    this.set(key, data);

    if (!this.redis || data === undefined) {
      return;
    }

    try {
      await this.redis.set(`l2:${key}`, JSON.stringify(data), ttlSeconds);
    } catch {
      // L1 remains populated; L2 failure must not break callers
    }
  }

  /**
   * Tiered read-through fetch: L1 memory -> L2 Redis -> origin fetcher.
   */
  public static async getOrFetchDistributed<T = any>(
    key: string,
    fetcher: () => Promise<T>,
    ttlSeconds: number = 300,
    l1TtlMs: number = 30_000,
  ): Promise<{ value: T; source: 'L1' | 'L2' | 'ORIGIN' }> {
    const cached = await this.getDistributed<T>(key, l1TtlMs);
    if (cached !== null) {
      return { value: cached.value, source: cached.tier };
    }

    const value = await fetcher();
    if (value !== undefined) {
      await this.setDistributed(key, value, ttlSeconds);
    }
    return { value, source: 'ORIGIN' };
  }

  /**
   * Invalidate L1 memory keys and matching L2 Redis keys via SCAN.
   */
  public static async invalidateDistributed(pattern?: string): Promise<void> {
    this.invalidate(pattern);

    if (!this.redis) {
      return;
    }

    try {
      await this.redis.deleteByPattern(pattern ? `l2:*${pattern}*` : 'l2:*');
    } catch {
      // L1 already invalidated; L2 failure must not break callers
    }
  }
}

