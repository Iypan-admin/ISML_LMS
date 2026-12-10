import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RateLimitGuard } from './rate-limit.guard';
import { RedisService } from './redis.service';

interface MockRequestOptions {
  path?: string;
  originalUrl?: string;
  url?: string;
  ip?: string;
  headers?: Record<string, string>;
  user?: {
    sub?: string;
    id?: string;
    tenantId?: string;
    campusId?: string;
  };
}

function createMockContext(reqOpts: MockRequestOptions = {}) {
  const headersSent: Record<string, string> = {};
  const req = {
    path: reqOpts.path,
    originalUrl: reqOpts.originalUrl,
    url: reqOpts.url,
    ip: reqOpts.ip ?? '127.0.0.1',
    headers: reqOpts.headers ?? {},
    user: reqOpts.user,
  };
  const res = {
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

describe('RedisService.checkSlidingWindowRateLimit', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns null when Redis client is not configured', async () => {
    const service = new RedisService();
    const result = await service.checkSlidingWindowRateLimit('rl:test', 60_000, 10);
    expect(result).toBeNull();
  });

  it('runs atomic Lua sliding-window script and returns allowed=true when within cap', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:00:00.000Z'));
    const now = Date.now();

    const service = new RedisService();
    const evalMock = vi.fn().mockResolvedValue([2, now - 1000]);
    (service as any).client = { eval: evalMock };

    const result = await service.checkSlidingWindowRateLimit('rl:standard:t1:u1', 60_000, 10);

    expect(evalMock).toHaveBeenCalledTimes(1);
    const [script, numKeys, key, argNow, argWindow, argMember] = evalMock.mock.calls[0];
    expect(script).toContain('ZREMRANGEBYSCORE');
    expect(script).toContain('ZADD');
    expect(script).toContain('ZCARD');
    expect(script).toContain('PEXPIRE');
    expect(numKeys).toBe(1);
    expect(key).toBe('rl:standard:t1:u1');
    expect(argNow).toBe(String(now));
    expect(argWindow).toBe('60000');
    expect(argMember).toMatch(new RegExp(`^${now}:`));

    expect(result).toEqual({
      allowed: true,
      count: 2,
      remaining: 8,
      resetAtMs: now - 1000 + 60_000,
    });
  });

  it('returns allowed=false and remaining=0 when count exceeds maxRequests', async () => {
    const service = new RedisService();
    const now = Date.now();
    (service as any).client = {
      eval: vi.fn().mockResolvedValue([21, now]),
    };

    const result = await service.checkSlidingWindowRateLimit('rl:auth:public:1.2.3.4', 60_000, 20);

    expect(result).toEqual({
      allowed: false,
      count: 21,
      remaining: 0,
      resetAtMs: now + 60_000,
    });
  });

  it('returns null when Redis eval rejects', async () => {
    const service = new RedisService();
    (service as any).client = {
      eval: vi.fn().mockRejectedValue(new Error('READONLY')),
    };

    const result = await service.checkSlidingWindowRateLimit('rl:test', 60_000, 10);
    expect(result).toBeNull();
  });

  it('returns null when Redis eval times out after 800ms', async () => {
    vi.useFakeTimers();
    const service = new RedisService();
    (service as any).client = {
      eval: vi.fn(() => new Promise(() => {})),
    };

    const promise = service.checkSlidingWindowRateLimit('rl:test', 60_000, 10);
    await vi.advanceTimersByTimeAsync(800);
    const result = await promise;

    expect(result).toBeNull();
  });
});

describe('RateLimitGuard', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.RATE_LIMIT_WINDOW_MS;
    delete process.env.RATE_LIMIT_MAX;
    delete process.env.RATE_LIMIT_AI_MAX;
    delete process.env.RATE_LIMIT_AUTH_MAX;
    delete process.env.RATE_LIMIT_UPLOAD_MAX;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('bypasses rate limiting for /health routes', async () => {
    const redis = {
      checkSlidingWindowRateLimit: vi.fn(),
    };
    const logger = { warn: vi.fn() };
    const guard = new RateLimitGuard(redis as any, logger as any);

    const { context: liveCtx, res: liveRes } = createMockContext({ path: '/health/live' });
    const { context: readyCtx, res: readyRes } = createMockContext({ path: '/health/ready' });

    await expect(guard.canActivate(liveCtx)).resolves.toBe(true);
    await expect(guard.canActivate(readyCtx)).resolves.toBe(true);

    expect(redis.checkSlidingWindowRateLimit).not.toHaveBeenCalled();
    expect(liveRes.setHeader).not.toHaveBeenCalled();
    expect(readyRes.setHeader).not.toHaveBeenCalled();
  });

  it('uses Redis sliding window when available and sets X-RateLimit-Backend: redis', async () => {
    const resetAtMs = 1_700_000_060_100;
    const redis = {
      checkSlidingWindowRateLimit: vi.fn().mockResolvedValue({
        allowed: true,
        count: 5,
        remaining: 115,
        resetAtMs,
      }),
    };
    const logger = { warn: vi.fn() };
    const guard = new RateLimitGuard(redis as any, logger as any);

    const { context, headersSent } = createMockContext({
      path: '/api/courses',
      user: { sub: 'user-42', tenantId: 'inst-1' },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(redis.checkSlidingWindowRateLimit).toHaveBeenCalledWith(
      'rl:standard:inst-1:user-42',
      60_000,
      120,
    );
    expect(headersSent['X-RateLimit-Limit']).toBe('120');
    expect(headersSent['X-RateLimit-Remaining']).toBe('115');
    expect(headersSent['X-RateLimit-Reset']).toBe(String(Math.ceil(resetAtMs / 1000)));
    expect(headersSent['X-RateLimit-Backend']).toBe('redis');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('throws 429 and logs warning when Redis sliding window limit is exceeded', async () => {
    const resetAtMs = Date.now() + 30_000;
    const redis = {
      checkSlidingWindowRateLimit: vi.fn().mockResolvedValue({
        allowed: false,
        count: 121,
        remaining: 0,
        resetAtMs,
      }),
    };
    const logger = { warn: vi.fn() };
    const guard = new RateLimitGuard(redis as any, logger as any);

    const { context, headersSent } = createMockContext({
      path: '/courses',
      user: { id: 'user-99', campusId: 'campus-7' },
    });

    await expect(guard.canActivate(context)).rejects.toThrowError(HttpException);

    try {
      await guard.canActivate(context);
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }

    expect(headersSent['X-RateLimit-Backend']).toBe('redis');
    expect(headersSent['X-RateLimit-Remaining']).toBe('0');
    expect(logger.warn).toHaveBeenCalledWith(
      'Rate limit exceeded',
      expect.objectContaining({
        tier: 'standard',
        key: 'rl:standard:campus-7:user-99',
        count: 121,
        limit: 120,
        backend: 'redis',
        path: '/courses',
      }),
      'RateLimitGuard',
    );
  });

  it('falls back to memory backend when Redis returns null', async () => {
    process.env.RATE_LIMIT_MAX = '2';
    const redis = {
      checkSlidingWindowRateLimit: vi.fn().mockResolvedValue(null),
    };
    const logger = { warn: vi.fn() };
    const guard = new RateLimitGuard(redis as any, logger as any);

    const reqOpts: MockRequestOptions = {
      path: '/courses',
      headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
    };

    const r1 = createMockContext(reqOpts);
    await expect(guard.canActivate(r1.context)).resolves.toBe(true);
    expect(r1.headersSent['X-RateLimit-Backend']).toBe('memory');
    expect(r1.headersSent['X-RateLimit-Remaining']).toBe('1');
    expect(r1.headersSent['X-RateLimit-Limit']).toBe('2');

    const r2 = createMockContext(reqOpts);
    await expect(guard.canActivate(r2.context)).resolves.toBe(true);
    expect(r2.headersSent['X-RateLimit-Remaining']).toBe('0');

    const r3 = createMockContext(reqOpts);
    await expect(guard.canActivate(r3.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(r3.headersSent['X-RateLimit-Backend']).toBe('memory');
    expect(logger.warn).toHaveBeenCalledWith(
      'Rate limit exceeded',
      expect.objectContaining({
        tier: 'standard',
        key: 'rl:standard:public:203.0.113.10',
        backend: 'memory',
      }),
      'RateLimitGuard',
    );
  });

  it('falls back to memory backend when Redis throws an error', async () => {
    process.env.RATE_LIMIT_MAX = '3';
    const redis = {
      checkSlidingWindowRateLimit: vi.fn().mockRejectedValue(new Error('ECONNRESET')),
    };
    const guard = new RateLimitGuard(redis as any);

    const { context, headersSent } = createMockContext({
      path: '/dashboard',
      ip: '198.51.100.5',
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(headersSent['X-RateLimit-Backend']).toBe('memory');
    expect(headersSent['X-RateLimit-Limit']).toBe('3');
    expect(headersSent['X-RateLimit-Remaining']).toBe('2');
  });

  it('enforces stricter AI and auth tier limits and scopes keys per tier', async () => {
    const redis = {
      checkSlidingWindowRateLimit: vi
        .fn()
        .mockImplementation(async (_key: string, _w: number, max: number) => ({
          allowed: true,
          count: 1,
          remaining: max - 1,
          resetAtMs: Date.now() + 60_000,
        })),
    };
    const guard = new RateLimitGuard(redis as any);

    const speakingMatch = createMockContext({
      path: '/speaking-match',
      user: { sub: 'stu-1', tenantId: 't-1' },
    });
    await guard.canActivate(speakingMatch.context);
    expect(redis.checkSlidingWindowRateLimit).toHaveBeenLastCalledWith(
      'rl:ai:t-1:stu-1',
      60_000,
      30,
    );
    expect(speakingMatch.headersSent['X-RateLimit-Limit']).toBe('30');

    const speakingNested = createMockContext({
      path: '/speaking/evaluate',
      user: { sub: 'stu-1', tenantId: 't-1' },
    });
    await guard.canActivate(speakingNested.context);
    expect(redis.checkSlidingWindowRateLimit).toHaveBeenLastCalledWith(
      'rl:ai:t-1:stu-1',
      60_000,
      30,
    );

    const authLogin = createMockContext({
      path: '/auth/login',
      ip: '192.0.2.50',
    });
    await guard.canActivate(authLogin.context);
    expect(redis.checkSlidingWindowRateLimit).toHaveBeenLastCalledWith(
      'rl:auth:public:192.0.2.50',
      60_000,
      20,
    );
    expect(authLogin.headersSent['X-RateLimit-Limit']).toBe('20');

    const upload = createMockContext({
      path: '/upload/avatar',
      user: { sub: 'stu-1', tenantId: 't-1' },
    });
    await guard.canActivate(upload.context);
    expect(redis.checkSlidingWindowRateLimit).toHaveBeenLastCalledWith(
      'rl:upload:t-1:stu-1',
      60_000,
      30,
    );
  });

  it('respects configurable RATE_LIMIT_AI_MAX, RATE_LIMIT_AUTH_MAX, and RATE_LIMIT_WINDOW_MS', async () => {
    process.env.RATE_LIMIT_AI_MAX = '2';
    process.env.RATE_LIMIT_AUTH_MAX = '1';
    process.env.RATE_LIMIT_WINDOW_MS = '10000';

    const logger = { warn: vi.fn() };
    const guard = new RateLimitGuard(undefined, logger as any);

    const aiCtx1 = createMockContext({ path: '/speaking-match', ip: '10.0.0.2' });
    const aiCtx2 = createMockContext({ path: '/speaking-match', ip: '10.0.0.2' });
    const aiCtx3 = createMockContext({ path: '/speaking-match', ip: '10.0.0.2' });

    await expect(guard.canActivate(aiCtx1.context)).resolves.toBe(true);
    await expect(guard.canActivate(aiCtx2.context)).resolves.toBe(true);
    await expect(guard.canActivate(aiCtx3.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(aiCtx1.headersSent['X-RateLimit-Limit']).toBe('2');

    const authCtx1 = createMockContext({ path: '/auth/login', ip: '10.0.0.2' });
    const authCtx2 = createMockContext({ path: '/auth/login', ip: '10.0.0.2' });

    await expect(guard.canActivate(authCtx1.context)).resolves.toBe(true);
    await expect(guard.canActivate(authCtx2.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(authCtx1.headersSent['X-RateLimit-Limit']).toBe('1');
  });

  it('resets in-memory window after RATE_LIMIT_WINDOW_MS elapses', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:00:00.000Z'));
    process.env.RATE_LIMIT_MAX = '1';
    process.env.RATE_LIMIT_WINDOW_MS = '5000';

    const guard = new RateLimitGuard();
    const ctx1 = createMockContext({ path: '/courses', ip: '10.0.0.9' });
    const ctx2 = createMockContext({ path: '/courses', ip: '10.0.0.9' });
    const ctx3 = createMockContext({ path: '/courses', ip: '10.0.0.9' });

    await expect(guard.canActivate(ctx1.context)).resolves.toBe(true);
    await expect(guard.canActivate(ctx2.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });

    await vi.advanceTimersByTimeAsync(5000);
    await expect(guard.canActivate(ctx3.context)).resolves.toBe(true);
    expect(ctx3.headersSent['X-RateLimit-Remaining']).toBe('0');
  });

  it('isolates rate-limit buckets for two authenticated users sharing the same 127.0.0.1 proxy IP via verified JWT', async () => {
    process.env.RATE_LIMIT_MAX = '1';
    const redis = {
      checkSlidingWindowRateLimit: vi.fn().mockResolvedValue(null),
    };
    const jwtService = {
      verify: vi.fn((token: string) => {
        if (token === 'valid-token-student-1') {
          return { sub: 'student-1', tenantId: 'tenant-a' };
        }
        if (token === 'valid-token-student-2') {
          return { sub: 'student-2', tenantId: 'tenant-a' };
        }
        throw new Error('Unknown token');
      }),
    };
    const guard = new RateLimitGuard(redis as any, undefined, jwtService as any);

    const s1Req1 = createMockContext({
      path: '/courses',
      ip: '127.0.0.1',
      headers: { authorization: 'Bearer valid-token-student-1' },
    });
    const s1Req2 = createMockContext({
      path: '/courses',
      ip: '127.0.0.1',
      headers: { authorization: 'Bearer valid-token-student-1' },
    });
    const s2Req1 = createMockContext({
      path: '/courses',
      ip: '127.0.0.1',
      headers: { authorization: 'Bearer valid-token-student-2' },
    });

    await expect(guard.canActivate(s1Req1.context)).resolves.toBe(true);
    await expect(guard.canActivate(s1Req2.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    // Student 2 behind the same 127.0.0.1 proxy still has a fresh bucket
    await expect(guard.canActivate(s2Req1.context)).resolves.toBe(true);

    expect(jwtService.verify).toHaveBeenCalledWith('valid-token-student-1');
    expect(jwtService.verify).toHaveBeenCalledWith('valid-token-student-2');
    expect(redis.checkSlidingWindowRateLimit).toHaveBeenNthCalledWith(
      1,
      'rl:standard:tenant-a:student-1',
      60_000,
      1,
    );
    expect(redis.checkSlidingWindowRateLimit).toHaveBeenNthCalledWith(
      3,
      'rl:standard:tenant-a:student-2',
      60_000,
      1,
    );
  });

  it('falls back to IP bucket on invalid/spoofed Bearer tokens so rotating fake JWTs cannot evade rate limits', async () => {
    process.env.RATE_LIMIT_MAX = '1';
    const redis = {
      checkSlidingWindowRateLimit: vi.fn().mockResolvedValue(null),
    };
    const jwtService = {
      verify: vi.fn(() => {
        throw new Error('invalid signature');
      }),
    };
    const guard = new RateLimitGuard(redis as any, undefined, jwtService as any);

    const fakePayload1 = Buffer.from(
      JSON.stringify({ sub: 'spoofed-1', tenantId: 't1' }),
    ).toString('base64url');
    const fakePayload2 = Buffer.from(
      JSON.stringify({ sub: 'spoofed-2', tenantId: 't2' }),
    ).toString('base64url');

    const req1 = createMockContext({
      path: '/courses',
      ip: '127.0.0.1',
      headers: {
        authorization: `Bearer header.${fakePayload1}.sig1`,
        'x-real-ip': '203.0.113.77',
      },
    });
    const req2 = createMockContext({
      path: '/courses',
      ip: '127.0.0.1',
      headers: {
        authorization: `Bearer header.${fakePayload2}.sig2`,
        'x-real-ip': '203.0.113.77',
      },
    });

    await expect(guard.canActivate(req1.context)).resolves.toBe(true);
    await expect(guard.canActivate(req2.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });

    expect(redis.checkSlidingWindowRateLimit).toHaveBeenNthCalledWith(
      1,
      'rl:standard:public:203.0.113.77',
      60_000,
      1,
    );
    expect(redis.checkSlidingWindowRateLimit).toHaveBeenNthCalledWith(
      2,
      'rl:standard:public:203.0.113.77',
      60_000,
      1,
    );
  });

  it('gives separate buckets to unauthenticated /auth/login requests with different x-forwarded-for IPs', async () => {
    process.env.RATE_LIMIT_AUTH_MAX = '1';
    const redis = {
      checkSlidingWindowRateLimit: vi.fn().mockResolvedValue(null),
    };
    const guard = new RateLimitGuard(redis as any);

    const clientAReq1 = createMockContext({
      path: '/auth/login',
      ip: '127.0.0.1',
      headers: { 'x-forwarded-for': '198.51.100.10, 127.0.0.1' },
    });
    const clientAReq2 = createMockContext({
      path: '/auth/login',
      ip: '127.0.0.1',
      headers: { 'x-forwarded-for': '198.51.100.10, 127.0.0.1' },
    });
    const clientBReq1 = createMockContext({
      path: '/auth/login',
      ip: '127.0.0.1',
      headers: { 'x-forwarded-for': '198.51.100.20, 127.0.0.1' },
    });

    await expect(guard.canActivate(clientAReq1.context)).resolves.toBe(true);
    await expect(guard.canActivate(clientAReq2.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    await expect(guard.canActivate(clientBReq1.context)).resolves.toBe(true);

    expect(redis.checkSlidingWindowRateLimit).toHaveBeenNthCalledWith(
      1,
      'rl:auth:public:198.51.100.10',
      60_000,
      1,
    );
    expect(redis.checkSlidingWindowRateLimit).toHaveBeenNthCalledWith(
      3,
      'rl:auth:public:198.51.100.20',
      60_000,
      1,
    );
  });
});
