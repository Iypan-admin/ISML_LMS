import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiQuotaGuard } from './ai-quota.guard';
import { RedisService } from './redis.service';
import { StructuredLoggerService } from './structured-logger.service';

interface MockRequestOptions {
  ip?: string;
  tenantId?: string;
  user?: {
    sub?: string;
    id?: string;
    userId?: string;
    tenantId?: string;
    campusId?: string;
  };
}

function createMockContext(reqOpts: MockRequestOptions = {}) {
  const headersSent: Record<string, string> = {};
  const req = {
    ip: reqOpts.ip ?? '127.0.0.1',
    tenantId: reqOpts.tenantId,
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

describe('RedisService.incrementWithTtl', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns null when Redis client is not configured', async () => {
    const service = new RedisService();
    const result = await service.incrementWithTtl('aiq:u:t1:u1:2026-12-10', 86400);
    expect(result).toBeNull();
  });

  it('executes atomic Lua INCR + EXPIRE script and returns count', async () => {
    const service = new RedisService();
    const evalMock = vi.fn().mockResolvedValue(1);
    (service as any).client = { eval: evalMock };

    const result = await service.incrementWithTtl('aiq:u:t1:u1:2026-12-10', 86400);

    expect(result).toBe(1);
    expect(evalMock).toHaveBeenCalledTimes(1);
    const [script, numKeys, key, ttlArg] = evalMock.mock.calls[0];
    expect(script).toContain("redis.call('INCR'");
    expect(script).toContain("redis.call('EXPIRE'");
    expect(numKeys).toBe(1);
    expect(key).toBe('aiq:u:t1:u1:2026-12-10');
    expect(ttlArg).toBe('86400');
  });

  it('returns null when Redis eval rejects', async () => {
    const service = new RedisService();
    (service as any).client = {
      eval: vi.fn().mockRejectedValue(new Error('READONLY')),
    };

    const result = await service.incrementWithTtl('aiq:u:t1:u1:2026-12-10', 86400);
    expect(result).toBeNull();
  });

  it('returns null when Redis eval times out after 800ms', async () => {
    vi.useFakeTimers();
    const service = new RedisService();
    (service as any).client = {
      eval: vi.fn(() => new Promise(() => {})),
    };

    const promise = service.incrementWithTtl('aiq:u:t1:u1:2026-12-10', 86400);
    await vi.advanceTimersByTimeAsync(850);

    await expect(promise).resolves.toBeNull();
  });
});

describe('RedisService.setNxEx', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns null when Redis client is not configured', async () => {
    const service = new RedisService();
    const result = await service.setNxEx('lock:job1', '1', 30);
    expect(result).toBeNull();
  });

  it('returns true when SET EX NX acquires the key', async () => {
    const service = new RedisService();
    const setMock = vi.fn().mockResolvedValue('OK');
    (service as any).client = { set: setMock };

    const result = await service.setNxEx('lock:job1', 'owner-1', 30);

    expect(result).toBe(true);
    expect(setMock).toHaveBeenCalledWith('lock:job1', 'owner-1', 'EX', 30, 'NX');
  });

  it('returns false when SET EX NX returns null (key already exists)', async () => {
    const service = new RedisService();
    (service as any).client = {
      set: vi.fn().mockResolvedValue(null),
    };

    const result = await service.setNxEx('lock:job1', 'owner-1', 30);
    expect(result).toBe(false);
  });

  it('returns null when Redis set rejects', async () => {
    const service = new RedisService();
    (service as any).client = {
      set: vi.fn().mockRejectedValue(new Error('Connection lost')),
    };

    const result = await service.setNxEx('lock:job1', 'owner-1', 30);
    expect(result).toBeNull();
  });

  it('returns null when Redis set times out after 800ms', async () => {
    vi.useFakeTimers();
    const service = new RedisService();
    (service as any).client = {
      set: vi.fn(() => new Promise(() => {})),
    };

    const promise = service.setNxEx('lock:job1', 'owner-1', 30);
    await vi.advanceTimersByTimeAsync(850);

    await expect(promise).resolves.toBeNull();
  });
});

describe('AiQuotaGuard', () => {
  const originalUserLimit = process.env.AI_DAILY_USER_LIMIT;
  const originalTenantLimit = process.env.AI_DAILY_TENANT_LIMIT;

  beforeEach(() => {
    delete process.env.AI_DAILY_USER_LIMIT;
    delete process.env.AI_DAILY_TENANT_LIMIT;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalUserLimit === undefined) {
      delete process.env.AI_DAILY_USER_LIMIT;
    } else {
      process.env.AI_DAILY_USER_LIMIT = originalUserLimit;
    }
    if (originalTenantLimit === undefined) {
      delete process.env.AI_DAILY_TENANT_LIMIT;
    } else {
      process.env.AI_DAILY_TENANT_LIMIT = originalTenantLimit;
    }
  });

  it('allows requests under Redis user and tenant limits and sets quota headers', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:45:00.000Z'));

    process.env.AI_DAILY_USER_LIMIT = '10';
    process.env.AI_DAILY_TENANT_LIMIT = '50';

    const incrementWithTtl = vi
      .fn()
      .mockResolvedValueOnce(3) // user count
      .mockResolvedValueOnce(12); // tenant count

    const redisService = { incrementWithTtl } as unknown as RedisService;
    const logger = { warn: vi.fn() } as unknown as StructuredLoggerService;
    const guard = new AiQuotaGuard(redisService, logger);

    const { context, headersSent } = createMockContext({
      user: { sub: 'student-1', tenantId: 'campus-a' },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(incrementWithTtl).toHaveBeenCalledWith(
      'aiq:u:campus-a:student-1:2026-12-10',
      86400,
    );
    expect(incrementWithTtl).toHaveBeenCalledWith(
      'aiq:t:campus-a:2026-12-10',
      86400,
    );
    expect(headersSent['X-AI-Quota-Limit']).toBe('10');
    expect(headersSent['X-AI-Quota-Remaining']).toBe('7');
    expect(headersSent['X-AI-Quota-Backend']).toBe('redis');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('throws 429 and logs warning when user exceeds daily cap in Redis', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:45:00.000Z'));

    process.env.AI_DAILY_USER_LIMIT = '5';
    process.env.AI_DAILY_TENANT_LIMIT = '100';

    const incrementWithTtl = vi
      .fn()
      .mockResolvedValueOnce(6) // user count > 5
      .mockResolvedValueOnce(20); // tenant count <= 100

    const redisService = { incrementWithTtl } as unknown as RedisService;
    const logger = { warn: vi.fn() } as unknown as StructuredLoggerService;
    const guard = new AiQuotaGuard(redisService, logger);

    const { context, headersSent } = createMockContext({
      user: { sub: 'student-2', tenantId: 'campus-a' },
    });

    let caught: unknown;
    try {
      await guard.canActivate(context);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(HttpException);
    expect((caught as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect((caught as HttpException).getResponse()).toBe(
      'Daily AI quota exceeded. Please try again tomorrow.',
    );
    expect(headersSent['X-AI-Quota-Limit']).toBe('5');
    expect(headersSent['X-AI-Quota-Remaining']).toBe('0');
    expect(headersSent['X-AI-Quota-Backend']).toBe('redis');
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      'Daily AI quota exceeded',
      expect.objectContaining({
        tenantId: 'campus-a',
        userId: 'student-2',
        day: '2026-12-10',
        userCount: 6,
        userLimit: 5,
        backend: 'redis',
        exceededScope: 'user',
      }),
      'AiQuotaGuard',
    );
  });

  it('throws 429 when tenant exceeds daily cap in Redis even if user is below user cap', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:45:00.000Z'));

    process.env.AI_DAILY_USER_LIMIT = '100';
    process.env.AI_DAILY_TENANT_LIMIT = '50';

    const incrementWithTtl = vi
      .fn()
      .mockResolvedValueOnce(1) // user count <= 100
      .mockResolvedValueOnce(51); // tenant count > 50

    const redisService = { incrementWithTtl } as unknown as RedisService;
    const logger = { warn: vi.fn() } as unknown as StructuredLoggerService;
    const guard = new AiQuotaGuard(redisService, logger);

    const { context, headersSent } = createMockContext({
      user: { sub: 'student-3', tenantId: 'campus-b' },
    });

    let caught: unknown;
    try {
      await guard.canActivate(context);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(HttpException);
    expect((caught as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect((caught as HttpException).getResponse()).toBe(
      'Daily AI quota exceeded. Please try again tomorrow.',
    );
    expect(headersSent['X-AI-Quota-Limit']).toBe('50');
    expect(headersSent['X-AI-Quota-Remaining']).toBe('0');
    expect(headersSent['X-AI-Quota-Backend']).toBe('redis');
    expect(logger.warn).toHaveBeenCalledWith(
      'Daily AI quota exceeded',
      expect.objectContaining({
        tenantId: 'campus-b',
        userId: 'student-3',
        tenantCount: 51,
        tenantLimit: 50,
        exceededScope: 'tenant',
      }),
      'AiQuotaGuard',
    );
  });

  it('falls back to in-memory Map when Redis returns null or throws', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:45:00.000Z'));

    process.env.AI_DAILY_USER_LIMIT = '2';
    process.env.AI_DAILY_TENANT_LIMIT = '10';

    const redisService = {
      incrementWithTtl: vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error('Redis down'))
        .mockResolvedValue(null),
    } as unknown as RedisService;

    const logger = { warn: vi.fn() } as unknown as StructuredLoggerService;
    const guard = new AiQuotaGuard(redisService, logger);

    const first = createMockContext({
      user: { sub: 'student-4', tenantId: 'campus-c' },
    });
    await expect(guard.canActivate(first.context)).resolves.toBe(true);
    expect(first.headersSent['X-AI-Quota-Backend']).toBe('memory');
    expect(first.headersSent['X-AI-Quota-Limit']).toBe('2');
    expect(first.headersSent['X-AI-Quota-Remaining']).toBe('1');

    const second = createMockContext({
      user: { sub: 'student-4', tenantId: 'campus-c' },
    });
    await expect(guard.canActivate(second.context)).resolves.toBe(true);
    expect(second.headersSent['X-AI-Quota-Remaining']).toBe('0');

    const third = createMockContext({
      user: { sub: 'student-4', tenantId: 'campus-c' },
    });
    await expect(guard.canActivate(third.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(third.headersSent['X-AI-Quota-Backend']).toBe('memory');
    expect(logger.warn).toHaveBeenCalledTimes(1);

    // Next UTC day resets in-memory counters
    vi.setSystemTime(new Date('2026-12-11T00:00:01.000Z'));
    const nextDay = createMockContext({
      user: { sub: 'student-4', tenantId: 'campus-c' },
    });
    await expect(guard.canActivate(nextDay.context)).resolves.toBe(true);
    expect(nextDay.headersSent['X-AI-Quota-Remaining']).toBe('1');
  });

  it('works with no RedisService injected and enforces memory tenant cap', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:45:00.000Z'));

    process.env.AI_DAILY_USER_LIMIT = '100';
    process.env.AI_DAILY_TENANT_LIMIT = '2';

    const guard = new AiQuotaGuard();

    const r1 = createMockContext({ user: { id: 'u1', campusId: 'c1' } });
    const r2 = createMockContext({ user: { id: 'u2', campusId: 'c1' } });
    const r3 = createMockContext({ user: { id: 'u3', campusId: 'c1' } });

    await expect(guard.canActivate(r1.context)).resolves.toBe(true);
    expect(r1.headersSent['X-AI-Quota-Backend']).toBe('memory');
    await expect(guard.canActivate(r2.context)).resolves.toBe(true);
    await expect(guard.canActivate(r3.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
  });
});
