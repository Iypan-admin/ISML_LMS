import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiQuotaGuard } from './ai-quota.guard';
import { RedisService } from './redis.service';
import { StructuredLoggerService } from './structured-logger.service';

interface MockRequestOptions {
  ip?: string;
  tenantId?: string;
  body?: any;
  file?: { size?: number; buffer?: Buffer };
  files?: any;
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
    body: reqOpts.body,
    file: reqOpts.file,
    files: reqOpts.files,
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

describe('RedisService.incrementByWithTtl', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns null when Redis client is not configured', async () => {
    const service = new RedisService();
    const result = await service.incrementByWithTtl(
      'aitpm:u:t1:u1:100',
      500,
      60,
    );
    expect(result).toBeNull();
  });

  it('returns null when delta is not finite', async () => {
    const service = new RedisService();
    const evalMock = vi.fn();
    (service as any).client = { eval: evalMock };

    const result = await service.incrementByWithTtl(
      'aitpm:u:t1:u1:100',
      Number.NaN,
      60,
    );
    expect(result).toBeNull();
    expect(evalMock).not.toHaveBeenCalled();
  });

  it('executes atomic Lua INCRBY + EXPIRE script and returns updated total', async () => {
    const service = new RedisService();
    const evalMock = vi.fn().mockResolvedValue(420);
    (service as any).client = { eval: evalMock };

    const result = await service.incrementByWithTtl(
      'aitpm:u:t1:u1:100',
      420,
      60,
    );

    expect(result).toBe(420);
    expect(evalMock).toHaveBeenCalledTimes(1);
    const [script, numKeys, key, deltaArg, ttlArg] = evalMock.mock.calls[0];
    expect(script).toContain("redis.call('INCRBY'");
    expect(script).toContain("redis.call('EXPIRE'");
    expect(numKeys).toBe(1);
    expect(key).toBe('aitpm:u:t1:u1:100');
    expect(deltaArg).toBe('420');
    expect(ttlArg).toBe('60');
  });

  it('returns null when Redis eval rejects', async () => {
    const service = new RedisService();
    (service as any).client = {
      eval: vi.fn().mockRejectedValue(new Error('READONLY')),
    };

    const result = await service.incrementByWithTtl(
      'aitpm:u:t1:u1:100',
      250,
      60,
    );
    expect(result).toBeNull();
  });

  it('returns null when Redis eval times out after 800ms', async () => {
    vi.useFakeTimers();
    const service = new RedisService();
    (service as any).client = {
      eval: vi.fn(() => new Promise(() => {})),
    };

    const promise = service.incrementByWithTtl('aitpm:u:t1:u1:100', 250, 60);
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
  const originalUserTpmLimit = process.env.AI_TPM_USER_LIMIT;
  const originalTenantTpmLimit = process.env.AI_TPM_TENANT_LIMIT;

  beforeEach(() => {
    delete process.env.AI_DAILY_USER_LIMIT;
    delete process.env.AI_DAILY_TENANT_LIMIT;
    delete process.env.AI_TPM_USER_LIMIT;
    delete process.env.AI_TPM_TENANT_LIMIT;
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
    if (originalUserTpmLimit === undefined) {
      delete process.env.AI_TPM_USER_LIMIT;
    } else {
      process.env.AI_TPM_USER_LIMIT = originalUserTpmLimit;
    }
    if (originalTenantTpmLimit === undefined) {
      delete process.env.AI_TPM_TENANT_LIMIT;
    } else {
      process.env.AI_TPM_TENANT_LIMIT = originalTenantTpmLimit;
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

  it('enforces Redis TPM limits with token estimation and sets TPM headers', async () => {
    vi.useFakeTimers();
    const now = new Date('2026-12-10T18:45:00.000Z');
    vi.setSystemTime(now);
    const minuteBucket = Math.floor(now.getTime() / 60_000);

    process.env.AI_TPM_USER_LIMIT = '2000';
    process.env.AI_TPM_TENANT_LIMIT = '10000';

    const incrementWithTtl = vi.fn().mockResolvedValue(1);
    const incrementByWithTtl = vi
      .fn()
      .mockResolvedValueOnce(500)
      .mockResolvedValueOnce(1500);

    const redisService = {
      incrementWithTtl,
      incrementByWithTtl,
    } as unknown as RedisService;
    const logger = { warn: vi.fn() } as unknown as StructuredLoggerService;
    const guard = new AiQuotaGuard(redisService, logger);

    // 800 chars + 200 bytes file = 1000 -> Math.ceil(1000/4) + 250 = 500 tokens
    const { context, headersSent } = createMockContext({
      user: { sub: 'student-tpm-1', tenantId: 'campus-a' },
      body: { question: 'a'.repeat(800) },
      file: { size: 200 },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(incrementByWithTtl).toHaveBeenCalledWith(
      `aitpm:u:campus-a:student-tpm-1:${minuteBucket}`,
      500,
      60,
    );
    expect(incrementByWithTtl).toHaveBeenCalledWith(
      `aitpm:t:campus-a:${minuteBucket}`,
      500,
      60,
    );
    expect(headersSent['X-AI-TPM-Limit']).toBe('2000');
    expect(headersSent['X-AI-TPM-Remaining']).toBe('1500');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('throws 429 and sets TPM remaining to 0 when user TPM exceeds limit in Redis', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:45:00.000Z'));

    process.env.AI_TPM_USER_LIMIT = '1000';
    process.env.AI_TPM_TENANT_LIMIT = '50000';

    const redisService = {
      incrementWithTtl: vi.fn().mockResolvedValue(1),
      incrementByWithTtl: vi
        .fn()
        .mockResolvedValueOnce(1250) // user TPM > 1000
        .mockResolvedValueOnce(1250), // tenant TPM <= 50000
    } as unknown as RedisService;
    const logger = { warn: vi.fn() } as unknown as StructuredLoggerService;
    const guard = new AiQuotaGuard(redisService, logger);

    const { context, headersSent } = createMockContext({
      user: { sub: 'student-tpm-2', tenantId: 'campus-a' },
      body: { prompt: 'x'.repeat(4000) },
    });

    let caught: unknown;
    try {
      await guard.canActivate(context);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(HttpException);
    expect((caught as HttpException).getStatus()).toBe(
      HttpStatus.TOO_MANY_REQUESTS,
    );
    expect((caught as HttpException).getResponse()).toBe(
      'AI token rate limit exceeded. Please try again in a minute.',
    );
    expect(headersSent['X-AI-TPM-Limit']).toBe('1000');
    expect(headersSent['X-AI-TPM-Remaining']).toBe('0');
    expect(logger.warn).toHaveBeenCalledWith(
      'AI TPM quota exceeded',
      expect.objectContaining({
        tenantId: 'campus-a',
        userId: 'student-tpm-2',
        userTokens: 1250,
        userTpmLimit: 1000,
        exceededScope: 'user',
      }),
      'AiQuotaGuard',
    );
  });

  it('throws 429 when tenant TPM exceeds limit in Redis even if user is below user TPM cap', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:45:00.000Z'));

    process.env.AI_TPM_USER_LIMIT = '12000';
    process.env.AI_TPM_TENANT_LIMIT = '2000';

    const redisService = {
      incrementWithTtl: vi.fn().mockResolvedValue(1),
      incrementByWithTtl: vi
        .fn()
        .mockResolvedValueOnce(500) // user TPM <= 12000
        .mockResolvedValueOnce(2100), // tenant TPM > 2000
    } as unknown as RedisService;
    const logger = { warn: vi.fn() } as unknown as StructuredLoggerService;
    const guard = new AiQuotaGuard(redisService, logger);

    const { context, headersSent } = createMockContext({
      user: { sub: 'student-tpm-3', tenantId: 'campus-b' },
      body: { text: 'Bonjour' },
    });

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(headersSent['X-AI-TPM-Limit']).toBe('2000');
    expect(headersSent['X-AI-TPM-Remaining']).toBe('0');
    expect(logger.warn).toHaveBeenCalledWith(
      'AI TPM quota exceeded',
      expect.objectContaining({
        tenantId: 'campus-b',
        exceededScope: 'tenant',
      }),
      'AiQuotaGuard',
    );
  });

  it('falls back to in-memory TPM counter when Redis fails and resets on next minute', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T18:45:10.000Z'));

    process.env.AI_TPM_USER_LIMIT = '700';
    process.env.AI_TPM_TENANT_LIMIT = '5000';

    const redisService = {
      incrementWithTtl: vi.fn().mockResolvedValue(null),
      incrementByWithTtl: vi
        .fn()
        .mockRejectedValueOnce(new Error('Redis timeout'))
        .mockResolvedValue(null),
    } as unknown as RedisService;
    const logger = { warn: vi.fn() } as unknown as StructuredLoggerService;
    const guard = new AiQuotaGuard(redisService, logger);

    // 400 chars -> 100 + 250 = 350 tokens
    const r1 = createMockContext({
      user: { sub: 'student-tpm-4', tenantId: 'campus-c' },
      body: { text: 'a'.repeat(400) },
    });
    await expect(guard.canActivate(r1.context)).resolves.toBe(true);
    expect(r1.headersSent['X-AI-TPM-Limit']).toBe('700');
    expect(r1.headersSent['X-AI-TPM-Remaining']).toBe('350');

    // Second 350 tokens -> total 700 (allowed, remaining 0)
    const r2 = createMockContext({
      user: { sub: 'student-tpm-4', tenantId: 'campus-c' },
      body: { text: 'a'.repeat(400) },
    });
    await expect(guard.canActivate(r2.context)).resolves.toBe(true);
    expect(r2.headersSent['X-AI-TPM-Remaining']).toBe('0');

    // Third request in same minute -> exceeds 700
    const r3 = createMockContext({
      user: { sub: 'student-tpm-4', tenantId: 'campus-c' },
      body: { text: 'a'.repeat(400) },
    });
    await expect(guard.canActivate(r3.context)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });

    // Advance into next minute bucket -> resets TPM counter
    vi.setSystemTime(new Date('2026-12-10T18:46:10.000Z'));
    const nextMin = createMockContext({
      user: { sub: 'student-tpm-4', tenantId: 'campus-c' },
      body: { text: 'a'.repeat(400) },
    });
    await expect(guard.canActivate(nextMin.context)).resolves.toBe(true);
    expect(nextMin.headersSent['X-AI-TPM-Remaining']).toBe('350');
  });
});
