import {
  CallHandler,
  ConflictException,
  ExecutionContext,
} from '@nestjs/common';
import { lastValueFrom, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { RedisService } from './redis.service';

interface MockHttpOptions {
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  ip?: string;
  statusCode?: number;
  user?: {
    sub?: string;
    id?: string;
    tenantId?: string;
    campusId?: string;
  };
}

function createMockContext(opts: MockHttpOptions = {}) {
  const headersSent: Record<string, string> = {};
  const req = {
    method: opts.method ?? 'POST',
    path: opts.path ?? '/api/portals/speaking-match',
    headers: opts.headers ?? {},
    ip: opts.ip ?? '127.0.0.1',
    user: opts.user ?? { sub: 'student-1', tenantId: 'campus-a' },
  };
  const res = {
    statusCode: opts.statusCode ?? 201,
    setHeader: vi.fn((name: string, value: string) => {
      headersSent[name] = value;
    }),
  };

  const context = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ExecutionContext;

  return { context, req, res, headersSent };
}

function createMockRedis() {
  const store = new Map<string, string>();
  return {
    store,
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    del: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    setNxEx: vi.fn(async (key: string, value: string) => {
      if (store.has(key)) return false;
      store.set(key, value);
      return true;
    }),
  };
}

describe('IdempotencyInterceptor', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete process.env.IDEMPOTENCY_TTL_SECONDS;
  });

  it('passes through untouched when Idempotency-Key header is missing', async () => {
    const mockRedis = createMockRedis();
    const interceptor = new IdempotencyInterceptor(
      mockRedis as unknown as RedisService,
    );
    const { context } = createMockContext({ method: 'POST', headers: {} });
    const next: CallHandler = {
      handle: vi.fn(() => of({ ok: true })),
    };

    const obs = await interceptor.intercept(context, next);
    const result = await lastValueFrom(obs);

    expect(result).toEqual({ ok: true });
    expect(next.handle).toHaveBeenCalledTimes(1);
    expect(mockRedis.get).not.toHaveBeenCalled();
    expect(mockRedis.setNxEx).not.toHaveBeenCalled();
  });

  it('passes through untouched on non-mutating GET requests even with Idempotency-Key', async () => {
    const mockRedis = createMockRedis();
    const interceptor = new IdempotencyInterceptor(
      mockRedis as unknown as RedisService,
    );
    const { context } = createMockContext({
      method: 'GET',
      headers: { 'idempotency-key': 'req-get-1' },
    });
    const next: CallHandler = {
      handle: vi.fn(() => of({ items: [] })),
    };

    const obs = await interceptor.intercept(context, next);
    const result = await lastValueFrom(obs);

    expect(result).toEqual({ items: [] });
    expect(next.handle).toHaveBeenCalledTimes(1);
    expect(mockRedis.get).not.toHaveBeenCalled();
  });

  it('passes through when Idempotency-Key exceeds 128 characters', async () => {
    const mockRedis = createMockRedis();
    const interceptor = new IdempotencyInterceptor(
      mockRedis as unknown as RedisService,
    );
    const { context } = createMockContext({
      method: 'POST',
      headers: { 'idempotency-key': 'x'.repeat(129) },
    });
    const next: CallHandler = {
      handle: vi.fn(() => of({ ok: true })),
    };

    const obs = await interceptor.intercept(context, next);
    const result = await lastValueFrom(obs);

    expect(result).toEqual({ ok: true });
    expect(mockRedis.get).not.toHaveBeenCalled();
  });

  it('caches first execution in Redis and replays subsequent request with X-Idempotency-Replayed: true', async () => {
    process.env.IDEMPOTENCY_TTL_SECONDS = '420';
    const mockRedis = createMockRedis();
    const interceptor = new IdempotencyInterceptor(
      mockRedis as unknown as RedisService,
    );
    const expectedKey =
      'idem:campus-a:student-1:POST:/api/portals/speaking-match:idem-key-1';

    const firstCtx = createMockContext({
      method: 'POST',
      path: '/api/portals/speaking-match',
      headers: { 'idempotency-key': 'idem-key-1' },
      statusCode: 201,
    });
    const firstNext: CallHandler = {
      handle: vi.fn(() => of({ status: 'success', score: 94 })),
    };

    const firstObs = await interceptor.intercept(firstCtx.context, firstNext);
    const firstResult = await lastValueFrom(firstObs);

    expect(firstResult).toEqual({ status: 'success', score: 94 });
    expect(firstNext.handle).toHaveBeenCalledTimes(1);
    expect(firstCtx.headersSent['X-Idempotency-Replayed']).toBeUndefined();
    expect(mockRedis.setNxEx).toHaveBeenCalledWith(
      expectedKey,
      JSON.stringify({ state: 'PENDING' }),
      60,
    );
    expect(mockRedis.set).toHaveBeenCalledWith(
      expectedKey,
      JSON.stringify({
        state: 'DONE',
        statusCode: 201,
        body: { status: 'success', score: 94 },
      }),
      420,
    );

    const replayCtx = createMockContext({
      method: 'POST',
      path: '/api/portals/speaking-match',
      headers: { 'idempotency-key': 'idem-key-1' },
    });
    const replayNext: CallHandler = {
      handle: vi.fn(() => of({ status: 'should-not-run' })),
    };

    const replayObs = await interceptor.intercept(
      replayCtx.context,
      replayNext,
    );
    const replayResult = await lastValueFrom(replayObs);

    expect(replayResult).toEqual({ status: 'success', score: 94 });
    expect(replayNext.handle).not.toHaveBeenCalled();
    expect(replayCtx.headersSent['X-Idempotency-Replayed']).toBe('true');
  });

  it('throws 409 ConflictException when a concurrent request is PENDING in Redis', async () => {
    const mockRedis = createMockRedis();
    const interceptor = new IdempotencyInterceptor(
      mockRedis as unknown as RedisService,
    );
    const key =
      'idem:campus-a:student-1:POST:/api/portals/speaking-match:concurrent-1';
    mockRedis.store.set(key, JSON.stringify({ state: 'PENDING' }));

    const { context } = createMockContext({
      method: 'POST',
      headers: { 'idempotency-key': 'concurrent-1' },
    });
    const next: CallHandler = {
      handle: vi.fn(() => of({ ok: true })),
    };

    await expect(interceptor.intercept(context, next)).rejects.toThrow(
      ConflictException,
    );
    expect(next.handle).not.toHaveBeenCalled();
  });

  it('throws 409 ConflictException when setNxEx loses the race and returns false', async () => {
    const mockRedis = createMockRedis();
    mockRedis.setNxEx.mockResolvedValueOnce(false);
    const interceptor = new IdempotencyInterceptor(
      mockRedis as unknown as RedisService,
    );

    const { context } = createMockContext({
      method: 'PATCH',
      path: '/api/portals/profile',
      headers: { 'idempotency-key': 'race-1' },
    });
    const next: CallHandler = {
      handle: vi.fn(() => of({ ok: true })),
    };

    await expect(interceptor.intercept(context, next)).rejects.toThrow(
      ConflictException,
    );
    expect(next.handle).not.toHaveBeenCalled();
  });

  it('deletes PENDING lock on handler error so legitimate retries can proceed', async () => {
    const mockRedis = createMockRedis();
    const interceptor = new IdempotencyInterceptor(
      mockRedis as unknown as RedisService,
    );
    const expectedKey =
      'idem:campus-a:student-1:POST:/api/portals/speaking-match:retry-1';

    const firstCtx = createMockContext({
      method: 'POST',
      headers: { 'idempotency-key': 'retry-1' },
    });
    const failingNext: CallHandler = {
      handle: vi.fn(() => throwError(() => new Error('Upstream timeout'))),
    };

    const firstObs = await interceptor.intercept(
      firstCtx.context,
      failingNext,
    );
    await expect(lastValueFrom(firstObs)).rejects.toThrow('Upstream timeout');
    expect(mockRedis.del).toHaveBeenCalledWith(expectedKey);
    expect(mockRedis.store.has(expectedKey)).toBe(false);

    const retryCtx = createMockContext({
      method: 'POST',
      headers: { 'idempotency-key': 'retry-1' },
    });
    const retryNext: CallHandler = {
      handle: vi.fn(() => of({ recovered: true })),
    };

    const retryObs = await interceptor.intercept(retryCtx.context, retryNext);
    const retryResult = await lastValueFrom(retryObs);

    expect(retryResult).toEqual({ recovered: true });
    expect(retryNext.handle).toHaveBeenCalledTimes(1);
    expect(retryCtx.headersSent['X-Idempotency-Replayed']).toBeUndefined();
  });

  it('falls back to in-memory Map when RedisService is unavailable (cache, replay, 409 PENDING, error release, TTL)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:00:00.000Z'));

    const fallbackRedis = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
      del: vi.fn().mockResolvedValue(undefined),
      setNxEx: vi.fn().mockResolvedValue(null),
    };
    const interceptor = new IdempotencyInterceptor(
      fallbackRedis as unknown as RedisService,
    );

    // 1. In-flight PENDING conflict in memory
    const subject = new Subject<any>();
    const pendingCtx = createMockContext({
      method: 'POST',
      headers: { 'idempotency-key': 'mem-1' },
    });
    const pendingObs = await interceptor.intercept(pendingCtx.context, {
      handle: () => subject.asObservable(),
    });
    const pendingPromise = lastValueFrom(pendingObs);

    const dupCtx = createMockContext({
      method: 'POST',
      headers: { 'idempotency-key': 'mem-1' },
    });
    await expect(
      interceptor.intercept(dupCtx.context, { handle: () => of({ ok: true }) }),
    ).rejects.toThrow(ConflictException);

    // Complete first request -> stored in memory
    subject.next({ saved: 1 });
    subject.complete();
    expect(await pendingPromise).toEqual({ saved: 1 });

    // 2. Replay from memory
    const replayCtx = createMockContext({
      method: 'POST',
      headers: { 'idempotency-key': 'mem-1' },
    });
    const replayNext: CallHandler = {
      handle: vi.fn(() => of({ saved: 2 })),
    };
    const replayObs = await interceptor.intercept(
      replayCtx.context,
      replayNext,
    );
    expect(await lastValueFrom(replayObs)).toEqual({ saved: 1 });
    expect(replayCtx.headersSent['X-Idempotency-Replayed']).toBe('true');
    expect(replayNext.handle).not.toHaveBeenCalled();

    // 3. TTL expiration clears memory entry
    vi.advanceTimersByTime(301_000);
    const expiredCtx = createMockContext({
      method: 'POST',
      headers: { 'idempotency-key': 'mem-1' },
    });
    const expiredNext: CallHandler = {
      handle: vi.fn(() => of({ saved: 3 })),
    };
    const expiredObs = await interceptor.intercept(
      expiredCtx.context,
      expiredNext,
    );
    expect(await lastValueFrom(expiredObs)).toEqual({ saved: 3 });
    expect(expiredNext.handle).toHaveBeenCalledTimes(1);
    expect(expiredCtx.headersSent['X-Idempotency-Replayed']).toBeUndefined();

    // 4. Error releases memory lock
    const errCtx = createMockContext({
      method: 'DELETE',
      headers: { 'idempotency-key': 'mem-err' },
    });
    const errObs = await interceptor.intercept(errCtx.context, {
      handle: () => throwError(() => new Error('DB error')),
    });
    await expect(lastValueFrom(errObs)).rejects.toThrow('DB error');

    const retryCtx = createMockContext({
      method: 'DELETE',
      headers: { 'idempotency-key': 'mem-err' },
    });
    const retryObs = await interceptor.intercept(retryCtx.context, {
      handle: () => of({ deleted: true }),
    });
    expect(await lastValueFrom(retryObs)).toEqual({ deleted: true });
  });
});
