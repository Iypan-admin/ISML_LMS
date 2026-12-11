import * as crypto from 'crypto';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

const SLIDING_WINDOW_TIMEOUT_MS = 800;
const REDIS_OP_TIMEOUT_MS = 800;

const INCREMENT_WITH_TTL_LUA = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return count
`.trim();

const INCREMENT_BY_WITH_TTL_LUA = `
local delta = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local existed = redis.call('EXISTS', KEYS[1])
local count = redis.call('INCRBY', KEYS[1], delta)
if existed == 0 or count == delta then
  redis.call('EXPIRE', KEYS[1], ttl)
end
return count
`.trim();

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local member = ARGV[3]
local cutoff = now - windowMs
redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
redis.call('ZADD', key, now, member)
local count = redis.call('ZCARD', key)
redis.call('PEXPIRE', key, windowMs)
local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local oldestScore = tonumber(oldest[2]) or now
return { count, oldestScore }
`.trim();

@Injectable()
export class RedisService implements OnModuleDestroy {
  private client: Redis | null = null;

  constructor() {
    const url = process.env.REDIS_URL;
    if (url && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
      try {
        this.client = new Redis(url, {
          maxRetriesPerRequest: 2,
          enableReadyCheck: true,
          lazyConnect: true,
        });
        this.client.on('error', (err) => {
          console.warn('[RedisService] Connection notice:', err?.message || err);
        });
      } catch {
        this.client = null;
      }
    }
  }

  async get(key: string): Promise<string | null> {
    if (!this.client) return null;
    try {
      return await this.client.get(key);
    } catch {
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (!this.client) return;
    try {
      if (ttlSeconds && ttlSeconds > 0) {
        await this.client.set(key, value, 'EX', ttlSeconds);
      } else {
        await this.client.set(key, value);
      }
    } catch {}
  }

  async del(key: string): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.del(key);
    } catch {}
  }

  async deleteByPattern(pattern: string): Promise<number> {
    if (!this.client || !pattern) return 0;

    const MAX_ITERATIONS = 100;
    const SCAN_COUNT = 100;
    const GUARD_MS = 1500;
    const deadline = Date.now() + GUARD_MS;

    let cursor = '0';
    let deleted = 0;

    try {
      for (let i = 0; i < MAX_ITERATIONS; i++) {
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) break;

        let timer: ReturnType<typeof setTimeout> | undefined;
        let scanResult: [string, string[]];
        try {
          scanResult = await Promise.race([
            this.client.scan(cursor, 'MATCH', pattern, 'COUNT', SCAN_COUNT),
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () => reject(new Error('Redis scan timeout')),
                remainingMs,
              );
            }),
          ]);
        } finally {
          if (timer) {
            clearTimeout(timer);
          }
        }

        const [nextCursor, keys] = scanResult ?? ['0', []];
        if (Array.isArray(keys) && keys.length > 0) {
          const delRemainingMs = deadline - Date.now();
          if (delRemainingMs <= 0) break;

          let delTimer: ReturnType<typeof setTimeout> | undefined;
          let removed: number;
          try {
            removed = await Promise.race([
              this.client.del(...keys),
              new Promise<never>((_, reject) => {
                delTimer = setTimeout(
                  () => reject(new Error('Redis del timeout')),
                  delRemainingMs,
                );
              }),
            ]);
          } finally {
            if (delTimer) {
              clearTimeout(delTimer);
            }
          }

          deleted += typeof removed === 'number' ? removed : keys.length;
        }

        cursor = String(nextCursor ?? '0');
        if (cursor === '0') break;
      }

      return deleted;
    } catch {
      return 0;
    }
  }

  async ping(): Promise<{ ok: boolean; configured: boolean; latencyMs?: number }> {
    if (!this.client) {
      return { ok: false, configured: false };
    }

    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      await Promise.race([
        this.client.ping(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Redis ping timeout')), 1500);
        }),
      ]);
      return {
        ok: true,
        configured: true,
        latencyMs: Math.max(0, Date.now() - start),
      };
    } catch {
      return { ok: false, configured: true };
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  async checkSlidingWindowRateLimit(
    key: string,
    windowMs: number,
    maxRequests: number,
  ): Promise<{
    allowed: boolean;
    count: number;
    remaining: number;
    resetAtMs: number;
  } | null> {
    if (!this.client) return null;

    const now = Date.now();
    const effectiveWindowMs = Math.max(1, Math.floor(windowMs));
    const member = `${now}:${crypto.randomUUID()}`;
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const raw = await Promise.race([
        this.client.eval(
          SLIDING_WINDOW_LUA,
          1,
          key,
          String(now),
          String(effectiveWindowMs),
          member,
        ),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Redis rate limit timeout')),
            SLIDING_WINDOW_TIMEOUT_MS,
          );
        }),
      ]);

      let count: number;
      let oldestScore = now;

      if (Array.isArray(raw)) {
        count = Number(raw[0]);
        if (raw[1] !== undefined && raw[1] !== null) {
          const parsedOldest = Number(raw[1]);
          if (Number.isFinite(parsedOldest)) {
            oldestScore = parsedOldest;
          }
        }
      } else {
        count = Number(raw);
      }

      if (!Number.isFinite(count)) {
        return null;
      }

      return {
        allowed: count <= maxRequests,
        count,
        remaining: Math.max(0, maxRequests - count),
        resetAtMs: oldestScore + effectiveWindowMs,
      };
    } catch {
      return null;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  async incrementWithTtl(key: string, ttlSeconds: number): Promise<number | null> {
    if (!this.client) return null;

    const effectiveTtl =
      Number.isFinite(ttlSeconds) && ttlSeconds > 0
        ? Math.floor(ttlSeconds)
        : 1;

    try {
      const raw = await this.withTimeout(
        this.client.eval(INCREMENT_WITH_TTL_LUA, 1, key, String(effectiveTtl)),
        REDIS_OP_TIMEOUT_MS,
        'Redis incrementWithTtl timeout',
      );
      const count = Number(raw);
      return Number.isFinite(count) ? count : null;
    } catch {
      return null;
    }
  }

  async incrementByWithTtl(
    key: string,
    delta: number,
    ttlSeconds: number,
  ): Promise<number | null> {
    if (!this.client) return null;
    if (!Number.isFinite(delta)) return null;

    const effectiveDelta = Math.max(0, Math.floor(delta));
    const effectiveTtl =
      Number.isFinite(ttlSeconds) && ttlSeconds > 0
        ? Math.floor(ttlSeconds)
        : 1;

    try {
      const raw = await this.withTimeout(
        this.client.eval(
          INCREMENT_BY_WITH_TTL_LUA,
          1,
          key,
          String(effectiveDelta),
          String(effectiveTtl),
        ),
        REDIS_OP_TIMEOUT_MS,
        'Redis incrementByWithTtl timeout',
      );
      const count = Number(raw);
      return Number.isFinite(count) ? count : null;
    } catch {
      return null;
    }
  }

  async setNxEx(
    key: string,
    value: string,
    ttlSeconds: number,
  ): Promise<boolean | null> {
    if (!this.client) return null;

    const effectiveTtl =
      Number.isFinite(ttlSeconds) && ttlSeconds > 0
        ? Math.floor(ttlSeconds)
        : 1;

    try {
      const result = await this.withTimeout(
        this.client.set(key, value, 'EX', effectiveTtl, 'NX'),
        REDIS_OP_TIMEOUT_MS,
        'Redis setNxEx timeout',
      );
      if (result === 'OK') return true;
      if (result === null) return false;
      return null;
    } catch {
      return null;
    }
  }

  private async withTimeout<T>(
    operation: Promise<T>,
    timeoutMs: number,
    message: string,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(message)), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit().catch(() => {});
    }
  }
}
