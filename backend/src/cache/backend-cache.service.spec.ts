import * as crypto from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RedisService } from '../common/redis.service';
import { BackendCacheService } from './backend-cache.service';

function createRedisMock() {
  return {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    deleteByPattern: vi.fn(),
  };
}

describe('BackendCacheService (L1 + L2 Distributed Cache)', () => {
  beforeEach(() => {
    BackendCacheService.invalidate();
    BackendCacheService.attachRedis(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    BackendCacheService.invalidate();
    BackendCacheService.attachRedis(null);
  });

  describe('attachRedis / getRedis', () => {
    it('attaches and retrieves RedisService and allows resetting to null', () => {
      expect(BackendCacheService.getRedis()).toBeNull();
      const redisMock = createRedisMock() as unknown as RedisService;

      BackendCacheService.attachRedis(redisMock);
      expect(BackendCacheService.getRedis()).toBe(redisMock);

      BackendCacheService.attachRedis(null);
      expect(BackendCacheService.getRedis()).toBeNull();
    });
  });

  describe('hashKey', () => {
    it('produces deterministic SHA-256 prefixed keys', () => {
      const url = 'https://cdn.example.com/audio/ref-1.mp3';
      const expectedDigest = crypto
        .createHash('sha256')
        .update(url)
        .digest('hex');

      const key1 = BackendCacheService.hashKey('stt:ref', url);
      const key2 = BackendCacheService.hashKey('stt:ref', url);

      expect(key1).toBe(`stt:ref:${expectedDigest}`);
      expect(key1).toBe(key2);
    });

    it('produces distinct keys for different prefixes or inputs', () => {
      const k1 = BackendCacheService.hashKey('stt:ref', 'input-a');
      const k2 = BackendCacheService.hashKey('stt:ref', 'input-b');
      const k3 = BackendCacheService.hashKey('other', 'input-a');

      expect(k1).not.toBe(k2);
      expect(k1).not.toBe(k3);
    });
  });

  describe('getDistributed & L1/L2 tiering', () => {
    it('returns L1 hit without touching Redis when entry is fresh', async () => {
      const redisMock = createRedisMock();
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      BackendCacheService.set('k:fresh', { ok: true, count: 7 });

      const result = await BackendCacheService.getDistributed<{
        ok: boolean;
        count: number;
      }>('k:fresh', 30_000);

      expect(result).toEqual({
        value: { ok: true, count: 7 },
        tier: 'L1',
      });
      expect(redisMock.get).not.toHaveBeenCalled();
    });

    it('falls back to L2 Redis on L1 miss and backfills L1', async () => {
      const redisMock = createRedisMock();
      redisMock.get.mockResolvedValueOnce(
        JSON.stringify({ transcript: 'bonjour le monde' }),
      );
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      const first = await BackendCacheService.getDistributed<{
        transcript: string;
      }>('stt:ref:abc', 30_000);

      expect(first).toEqual({
        value: { transcript: 'bonjour le monde' },
        tier: 'L2',
      });
      expect(redisMock.get).toHaveBeenCalledTimes(1);
      expect(redisMock.get).toHaveBeenCalledWith('l2:stt:ref:abc');

      // Backfilled into L1: second read must hit L1 without calling Redis again
      const second = await BackendCacheService.getDistributed<{
        transcript: string;
      }>('stt:ref:abc', 30_000);

      expect(second).toEqual({
        value: { transcript: 'bonjour le monde' },
        tier: 'L1',
      });
      expect(redisMock.get).toHaveBeenCalledTimes(1);
    });

    it('bypasses stale L1 entry after l1TtlMs, reads L2, and refreshes L1', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const redisMock = createRedisMock();
      redisMock.get.mockResolvedValueOnce(JSON.stringify({ version: 2 }));
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      BackendCacheService.set('item:1', { version: 1 });

      vi.advanceTimersByTime(5_000);

      const res = await BackendCacheService.getDistributed<{ version: number }>(
        'item:1',
        5_000,
      );
      expect(res).toEqual({ value: { version: 2 }, tier: 'L2' });
      expect(redisMock.get).toHaveBeenCalledWith('l2:item:1');

      // Refreshed L1 entry is now fresh again
      const subsequent = await BackendCacheService.getDistributed<{
        version: number;
      }>('item:1', 5_000);
      expect(subsequent).toEqual({ value: { version: 2 }, tier: 'L1' });
      expect(redisMock.get).toHaveBeenCalledTimes(1);
    });

    it('returns null when both L1 and L2 miss', async () => {
      const redisMock = createRedisMock();
      redisMock.get.mockResolvedValueOnce(null);
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      const res = await BackendCacheService.getDistributed('missing-key');
      expect(res).toBeNull();
      expect(redisMock.get).toHaveBeenCalledWith('l2:missing-key');
    });
  });

  describe('setDistributed & getOrFetchDistributed', () => {
    it('writes to both L1 and L2 Redis with prefixed key and TTL', async () => {
      const redisMock = createRedisMock();
      redisMock.set.mockResolvedValue(undefined);
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      await BackendCacheService.setDistributed(
        'course:42',
        { title: 'French A1' },
        600,
      );

      expect(BackendCacheService.get('course:42')).toEqual({
        title: 'French A1',
      });
      expect(redisMock.set).toHaveBeenCalledTimes(1);
      expect(redisMock.set).toHaveBeenCalledWith(
        'l2:course:42',
        JSON.stringify({ title: 'French A1' }),
        600,
      );
    });

    it('fetches from ORIGIN on L1+L2 miss, writes both L1 & L2, then hits L1', async () => {
      const redisMock = createRedisMock();
      redisMock.get.mockResolvedValueOnce(null);
      redisMock.set.mockResolvedValueOnce(undefined);
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      const fetcher = vi.fn().mockResolvedValue({ score: 98 });

      const first = await BackendCacheService.getOrFetchDistributed(
        'eval:99',
        fetcher,
        86400,
        30_000,
      );

      expect(first).toEqual({ value: { score: 98 }, source: 'ORIGIN' });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(redisMock.get).toHaveBeenCalledWith('l2:eval:99');
      expect(redisMock.set).toHaveBeenCalledWith(
        'l2:eval:99',
        JSON.stringify({ score: 98 }),
        86400,
      );

      const second = await BackendCacheService.getOrFetchDistributed(
        'eval:99',
        fetcher,
        86400,
        30_000,
      );
      expect(second).toEqual({ value: { score: 98 }, source: 'L1' });
      expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it('returns source L2 when L1 misses and Redis hits', async () => {
      const redisMock = createRedisMock();
      redisMock.get.mockResolvedValueOnce(JSON.stringify('cached-from-l2'));
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      const fetcher = vi.fn().mockResolvedValue('from-origin');

      const res = await BackendCacheService.getOrFetchDistributed(
        'stt:ref:xyz',
        fetcher,
      );

      expect(res).toEqual({ value: 'cached-from-l2', source: 'L2' });
      expect(fetcher).not.toHaveBeenCalled();
      expect(BackendCacheService.get('stt:ref:xyz')).toBe('cached-from-l2');
    });
  });

  describe('invalidateDistributed', () => {
    it('invalidates matching L1 keys and calls deleteByPattern with wildcarded L2 pattern', async () => {
      const redisMock = createRedisMock();
      redisMock.deleteByPattern.mockResolvedValue(2);
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      BackendCacheService.set('users:1', { id: 1 });
      BackendCacheService.set('users:2', { id: 2 });
      BackendCacheService.set('courses:1', { id: 10 });

      await BackendCacheService.invalidateDistributed('users');

      expect(BackendCacheService.get('users:1')).toBeNull();
      expect(BackendCacheService.get('users:2')).toBeNull();
      expect(BackendCacheService.get('courses:1')).toEqual({ id: 10 });
      expect(redisMock.deleteByPattern).toHaveBeenCalledWith('l2:*users*');
    });

    it('clears all L1 keys and deletes l2:* when called without pattern', async () => {
      const redisMock = createRedisMock();
      redisMock.deleteByPattern.mockResolvedValue(5);
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      BackendCacheService.set('a', 1);
      BackendCacheService.set('b', 2);

      await BackendCacheService.invalidateDistributed();

      expect(BackendCacheService.get('a')).toBeNull();
      expect(BackendCacheService.get('b')).toBeNull();
      expect(redisMock.deleteByPattern).toHaveBeenCalledWith('l2:*');
    });
  });

  describe('graceful degradation when Redis is null or errors', () => {
    it('works cleanly when Redis is null', async () => {
      BackendCacheService.attachRedis(null);

      expect(await BackendCacheService.getDistributed('no-redis')).toBeNull();

      await BackendCacheService.setDistributed('no-redis', { a: 1 }, 60);
      expect(await BackendCacheService.getDistributed('no-redis')).toEqual({
        value: { a: 1 },
        tier: 'L1',
      });

      const fetcher = vi.fn().mockResolvedValue('origin-val');
      const fetched = await BackendCacheService.getOrFetchDistributed(
        'no-redis-2',
        fetcher,
      );
      expect(fetched).toEqual({ value: 'origin-val', source: 'ORIGIN' });

      await expect(
        BackendCacheService.invalidateDistributed('no-redis'),
      ).resolves.toBeUndefined();
      expect(BackendCacheService.get('no-redis')).toBeNull();
    });

    it('degrades gracefully when Redis get/set/deleteByPattern reject or return invalid JSON', async () => {
      const redisMock = createRedisMock();
      redisMock.get.mockRejectedValueOnce(new Error('ECONNRESET'));
      redisMock.set.mockRejectedValueOnce(new Error('READONLY'));
      redisMock.deleteByPattern.mockRejectedValueOnce(new Error('ETIMEDOUT'));
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      // getDistributed returns null on Redis error
      expect(await BackendCacheService.getDistributed('err-key')).toBeNull();

      // getDistributed returns null on corrupt JSON without throwing
      redisMock.get.mockResolvedValueOnce('{not-valid-json');
      expect(await BackendCacheService.getDistributed('bad-json')).toBeNull();

      // setDistributed still caches in L1 even when Redis.set rejects
      await expect(
        BackendCacheService.setDistributed('err-set', { ok: true }, 120),
      ).resolves.toBeUndefined();
      expect(BackendCacheService.get('err-set')).toEqual({ ok: true });

      // getOrFetchDistributed falls back to ORIGIN when Redis.get rejects
      redisMock.get.mockRejectedValueOnce(new Error('Redis down'));
      redisMock.set.mockRejectedValueOnce(new Error('Redis down'));
      const fetcher = vi.fn().mockResolvedValue({ fallback: true });
      const res = await BackendCacheService.getOrFetchDistributed(
        'err-fetch',
        fetcher,
      );
      expect(res).toEqual({ value: { fallback: true }, source: 'ORIGIN' });

      // invalidateDistributed clears L1 even when deleteByPattern rejects
      await expect(
        BackendCacheService.invalidateDistributed('err-'),
      ).resolves.toBeUndefined();
      expect(BackendCacheService.get('err-set')).toBeNull();
      expect(BackendCacheService.get('err-fetch')).toBeNull();
    });
  });

  describe('legacy static methods remain intact', () => {
    it('supports get, set, invalidate, and getOrFetch', async () => {
      BackendCacheService.set('legacy:1', 'v1');
      expect(BackendCacheService.get('legacy:1')).toBe('v1');

      const fetched = await BackendCacheService.getOrFetch(
        'legacy:2',
        async () => 'v2',
      );
      expect(fetched).toBe('v2');

      BackendCacheService.invalidate('legacy:');
      expect(BackendCacheService.get('legacy:1')).toBeNull();
      expect(BackendCacheService.get('legacy:2')).toBeNull();
    });
  });
});

describe('RedisService.deleteByPattern', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns 0 when client is not configured or pattern is empty', async () => {
    const service = new RedisService();
    expect(await service.deleteByPattern('l2:*')).toBe(0);

    (service as any).client = {
      scan: vi.fn(),
      del: vi.fn(),
    };
    expect(await service.deleteByPattern('')).toBe(0);
  });

  it('scans incrementally with MATCH and COUNT 100 and deletes matching keys', async () => {
    const service = new RedisService();
    const scanMock = vi
      .fn()
      .mockResolvedValueOnce(['42', ['l2:a', 'l2:b']])
      .mockResolvedValueOnce(['0', ['l2:c']]);
    const delMock = vi
      .fn()
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1);

    (service as any).client = {
      scan: scanMock,
      del: delMock,
    };

    const deleted = await service.deleteByPattern('l2:*');

    expect(deleted).toBe(3);
    expect(scanMock).toHaveBeenNthCalledWith(
      1,
      '0',
      'MATCH',
      'l2:*',
      'COUNT',
      100,
    );
    expect(scanMock).toHaveBeenNthCalledWith(
      2,
      '42',
      'MATCH',
      'l2:*',
      'COUNT',
      100,
    );
    expect(delMock).toHaveBeenNthCalledWith(1, 'l2:a', 'l2:b');
    expect(delMock).toHaveBeenNthCalledWith(2, 'l2:c');
  });

  it('caps scan iterations to prevent infinite cursor loops', async () => {
    const service = new RedisService();
    const scanMock = vi.fn().mockResolvedValue(['1', []]);
    const delMock = vi.fn();

    (service as any).client = {
      scan: scanMock,
      del: delMock,
    };

    const deleted = await service.deleteByPattern('l2:*');

    expect(deleted).toBe(0);
    expect(scanMock).toHaveBeenCalledTimes(100);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('returns 0 gracefully on scan/del error or 1500ms timeout guard', async () => {
    const service = new RedisService();
    (service as any).client = {
      scan: vi.fn().mockRejectedValue(new Error('connection lost')),
      del: vi.fn(),
    };
    expect(await service.deleteByPattern('l2:*')).toBe(0);

    vi.useFakeTimers();
    (service as any).client = {
      scan: vi.fn(() => new Promise(() => {})),
      del: vi.fn(),
    };

    const pending = service.deleteByPattern('l2:*');
    await vi.advanceTimersByTimeAsync(1500);
    expect(await pending).toBe(0);
  });
});
