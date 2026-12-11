import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertingService } from './alerting.service';
import { AuditLogService } from './audit-log.service';
import { RealtimeEventBusService } from './realtime-event-bus.service';
import { ResilienceService, CircuitOpenError, UpstreamHttpError } from './resilience.service';
import {
  correlationStorage,
  StructuredLoggerService,
} from './structured-logger.service';
import { tenantContext } from './tenant-context';
import { DurableEmailQueueService } from '../notifications/durable-email-queue.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AlertingService', () => {
  let loggerMock: {
    log: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
  };
  let eventBusMock: { publish: ReturnType<typeof vi.fn> };
  let emailQueueMock: { enqueueJob: ReturnType<typeof vi.fn> };

  const originalEnv = {
    ALERT_COOLDOWN_MS: process.env.ALERT_COOLDOWN_MS,
    ALERT_WEBHOOK_URL: process.env.ALERT_WEBHOOK_URL,
    ALERT_EMAIL_TO: process.env.ALERT_EMAIL_TO,
  };

  beforeEach(() => {
    delete process.env.ALERT_COOLDOWN_MS;
    delete process.env.ALERT_WEBHOOK_URL;
    delete process.env.ALERT_EMAIL_TO;

    loggerMock = {
      log: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
    eventBusMock = {
      publish: vi.fn(),
    };
    emailQueueMock = {
      enqueueJob: vi.fn().mockResolvedValue('eml-123'),
    };
  });

  afterEach(() => {
    if (originalEnv.ALERT_COOLDOWN_MS === undefined) {
      delete process.env.ALERT_COOLDOWN_MS;
    } else {
      process.env.ALERT_COOLDOWN_MS = originalEnv.ALERT_COOLDOWN_MS;
    }

    if (originalEnv.ALERT_WEBHOOK_URL === undefined) {
      delete process.env.ALERT_WEBHOOK_URL;
    } else {
      process.env.ALERT_WEBHOOK_URL = originalEnv.ALERT_WEBHOOK_URL;
    }

    if (originalEnv.ALERT_EMAIL_TO === undefined) {
      delete process.env.ALERT_EMAIL_TO;
    } else {
      process.env.ALERT_EMAIL_TO = originalEnv.ALERT_EMAIL_TO;
    }

    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('logs, publishes SYSTEM_ALERT SSE event, enriches requestId, and stores in ring buffer', async () => {
    const service = new AlertingService(
      loggerMock as unknown as StructuredLoggerService,
      eventBusMock as unknown as RealtimeEventBusService,
      emailQueueMock as unknown as DurableEmailQueueService,
    );

    const emitted = await correlationStorage.run(
      { requestId: 'req-obs-42' },
      () =>
        service.emitAlert({
          severity: 'CRITICAL',
          code: 'JOB_DEAD_LETTER',
          source: 'pdf_cert',
          message: 'Job failed with Bearer secret-token-123',
          metadata: { apiKey: 'sk-live-secret', jobId: 'job-1' },
        }),
    );

    expect(emitted).not.toBeNull();
    expect(emitted).toMatchObject({
      severity: 'CRITICAL',
      code: 'JOB_DEAD_LETTER',
      source: 'pdf_cert',
      message: 'Job failed with Bearer [REDACTED]',
      requestId: 'req-obs-42',
      metadata: { apiKey: '[REDACTED]', jobId: 'job-1' },
    });
    expect(emitted?.id).toMatch(/^alert-/);
    expect(() => new Date(emitted!.timestamp).toISOString()).not.toThrow();

    expect(loggerMock.error).toHaveBeenCalledTimes(1);
    expect(eventBusMock.publish).toHaveBeenCalledWith('SYSTEM_ALERT', emitted);

    const recent = service.getRecentAlerts();
    expect(recent).toHaveLength(1);
    expect(recent[0]).toEqual(emitted);
  });

  it('deduplicates per code:source during cooldown and respects bypassCooldown & expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T06:00:00.000Z'));
    process.env.ALERT_COOLDOWN_MS = '60000';

    const service = new AlertingService(
      loggerMock as unknown as StructuredLoggerService,
      eventBusMock as unknown as RealtimeEventBusService,
    );

    const first = await service.emitAlert({
      severity: 'WARN',
      code: 'CLIENT_ERROR',
      source: '/dashboard',
      message: 'Render crash 1',
    });
    expect(first).not.toBeNull();

    // Same code:source within cooldown -> suppressed
    await vi.advanceTimersByTimeAsync(30_000);
    const suppressed = await service.emitAlert({
      severity: 'WARN',
      code: 'CLIENT_ERROR',
      source: '/dashboard',
      message: 'Render crash 2',
    });
    expect(suppressed).toBeNull();

    // Different source -> emitted
    const otherSource = await service.emitAlert({
      severity: 'WARN',
      code: 'CLIENT_ERROR',
      source: '/courses',
      message: 'Render crash on courses',
    });
    expect(otherSource).not.toBeNull();

    // bypassCooldown -> emitted despite active cooldown
    const bypassed = await service.emitAlert({
      severity: 'WARN',
      code: 'CLIENT_ERROR',
      source: '/dashboard',
      message: 'Forced alert',
      bypassCooldown: true,
    });
    expect(bypassed).not.toBeNull();

    // Wait past cooldown -> emitted again
    await vi.advanceTimersByTimeAsync(60_000);
    const afterCooldown = await service.emitAlert({
      severity: 'WARN',
      code: 'CLIENT_ERROR',
      source: '/dashboard',
      message: 'After cooldown',
    });
    expect(afterCooldown).not.toBeNull();
    expect(service.getRecentAlerts()).toHaveLength(4);
  });

  it('bounds the in-memory ring buffer to 200 entries (newest first)', async () => {
    const service = new AlertingService();

    for (let i = 0; i < 210; i++) {
      await service.emitAlert({
        severity: 'WARN',
        code: 'TEST_CODE',
        source: `src-${i}`,
        message: `Alert #${i}`,
      });
    }

    const all = service.getRecentAlerts(500);
    expect(all).toHaveLength(200);
    expect(all[0].source).toBe('src-209');
    expect(all[199].source).toBe('src-10');
  });

  it('POSTs JSON to ALERT_WEBHOOK_URL non-blockingly with 5s AbortController timeout', async () => {
    vi.useFakeTimers();
    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/alerts';

    let capturedSignal: AbortSignal | undefined;
    let capturedInit: RequestInit | undefined;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      capturedInit = init;
      capturedSignal = init?.signal as AbortSignal;
      return new Promise<Response>((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    const service = new AlertingService(
      loggerMock as unknown as StructuredLoggerService,
    );

    // Must resolve immediately without waiting for slow webhook
    const alert = await service.emitAlert({
      severity: 'CRITICAL',
      code: 'CIRCUIT_OPEN',
      source: 'openai',
      message: 'Circuit breaker opened for openai',
    });

    expect(alert).not.toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://hooks.example.com/alerts',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect(JSON.parse(String(capturedInit?.body))).toEqual(alert);
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedSignal?.aborted).toBe(false);

    // 5s timeout triggers abort and logs warning gracefully
    await vi.advanceTimersByTimeAsync(5_000);
    await Promise.resolve();
    expect(capturedSignal?.aborted).toBe(true);
    expect(loggerMock.warn).toHaveBeenCalled();
  });

  it('enqueues admin alert email to ALERT_EMAIL_TO via DurableEmailQueueService and tolerates queue errors', async () => {
    process.env.ALERT_EMAIL_TO = 'ops@example.com';

    const service = new AlertingService(
      loggerMock as unknown as StructuredLoggerService,
      undefined,
      emailQueueMock as unknown as DurableEmailQueueService,
    );

    const alert = await service.emitAlert({
      severity: 'CRITICAL',
      code: 'CIRCUIT_OPEN',
      source: 'gemini',
      message: 'Circuit breaker opened for gemini',
      metadata: { failures: 5 },
    });

    expect(emailQueueMock.enqueueJob).toHaveBeenCalledTimes(1);
    expect(emailQueueMock.enqueueJob).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ops@example.com',
        subject: '[CRITICAL] CIRCUIT_OPEN - gemini',
        emailType: 'SYSTEM_ALERT',
        idempotencyKey: `alert:${alert?.id}:ops@example.com`,
      }),
    );

    // Queue rejection must not reject emitAlert
    emailQueueMock.enqueueJob.mockRejectedValueOnce(new Error('DB offline'));
    const second = await service.emitAlert({
      severity: 'WARN',
      code: 'OTHER_ALERT',
      source: 'smtp',
      message: 'Slow response',
    });
    expect(second).not.toBeNull();
    await Promise.resolve();
    expect(loggerMock.warn).toHaveBeenCalled();
  });
});

describe('AuditLogService', () => {
  let loggerMock: {
    log: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
  };
  let prismaMock: {
    $executeRawUnsafe: ReturnType<typeof vi.fn>;
    $queryRawUnsafe: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    loggerMock = {
      log: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
    prismaMock = {
      $executeRawUnsafe: vi.fn().mockResolvedValue(1),
      $queryRawUnsafe: vi.fn().mockResolvedValue([]),
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('runs lazy DDL once, executes parameterized insert, and queries listRecent with tenant filter', async () => {
    const service = new AuditLogService(
      prismaMock as unknown as PrismaService,
      loggerMock as unknown as StructuredLoggerService,
    );

    const entry = await correlationStorage.run({ requestId: 'req-audit-1' }, () =>
      tenantContext.run(
        { tenantId: 'inst-1', userId: 'user-9', role: 'ADMIN_HEAD', isGlobalRole: false },
        () =>
          service.record({
            action: 'DLQ_JOB_REPLAY',
            resourceType: 'durable_job_queue',
            resourceId: 'job-77',
            metadata: { token: 'secret-123', reason: 'manual retry' },
          }),
      ),
    );

    expect(entry).toMatchObject({
      tenantId: 'inst-1',
      actorUserId: 'user-9',
      actorRole: 'ADMIN_HEAD',
      action: 'DLQ_JOB_REPLAY',
      resourceType: 'durable_job_queue',
      resourceId: 'job-77',
      requestId: 'req-audit-1',
      metadata: { token: '[REDACTED]', reason: 'manual retry' },
    });

    expect(prismaMock.$executeRawUnsafe).toHaveBeenCalledTimes(2);
    expect(prismaMock.$executeRawUnsafe.mock.calls[0][0]).toContain(
      'CREATE TABLE IF NOT EXISTS system_audit_logs',
    );
    expect(prismaMock.$executeRawUnsafe.mock.calls[1][0]).toContain(
      'INSERT INTO system_audit_logs',
    );
    expect(prismaMock.$executeRawUnsafe.mock.calls[1][1]).toBe(entry.id);
    expect(prismaMock.$executeRawUnsafe.mock.calls[1][2]).toBe('inst-1');
    expect(prismaMock.$executeRawUnsafe.mock.calls[1][5]).toBe('DLQ_JOB_REPLAY');

    prismaMock.$queryRawUnsafe.mockResolvedValueOnce([
      {
        id: entry.id,
        tenant_id: 'inst-1',
        actor_user_id: 'user-9',
        actor_role: 'ADMIN_HEAD',
        action: 'DLQ_JOB_REPLAY',
        resource_type: 'durable_job_queue',
        resource_id: 'job-77',
        request_id: 'req-audit-1',
        metadata: { token: '[REDACTED]', reason: 'manual retry' },
        created_at: new Date('2026-12-11T06:00:00.000Z'),
      },
    ]);

    const rows = await service.listRecent('inst-1', 25);
    expect(prismaMock.$queryRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('WHERE tenant_id = $1'),
      'inst-1',
      25,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].createdAt).toBe('2026-12-11T06:00:00.000Z');
    expect(rows[0].action).toBe('DLQ_JOB_REPLAY');

    // Second call skips DDL because tableReady=true
    await service.listRecent(undefined, 10);
    expect(prismaMock.$executeRawUnsafe).toHaveBeenCalledTimes(2);
    expect(prismaMock.$queryRawUnsafe).toHaveBeenLastCalledWith(
      expect.stringContaining('ORDER BY created_at DESC'),
      10,
    );
  });

  it('falls back to bounded 300-entry in-memory ring when DB is offline or throws', async () => {
    prismaMock.$executeRawUnsafe.mockRejectedValue(new Error('ECONNREFUSED'));
    prismaMock.$queryRawUnsafe.mockRejectedValue(new Error('ECONNREFUSED'));

    const service = new AuditLogService(
      prismaMock as unknown as PrismaService,
      loggerMock as unknown as StructuredLoggerService,
    );

    for (let i = 0; i < 310; i++) {
      await service.record({
        tenantId: i % 2 === 0 ? 'tenant-a' : 'tenant-b',
        actorUserId: `user-${i}`,
        actorRole: 'SUPER_ADMIN',
        action: `ACTION_${i}`,
      });
    }

    expect(loggerMock.warn).toHaveBeenCalled();

    const allRecent = await service.listRecent(undefined, 500);
    expect(allRecent).toHaveLength(300);
    expect(allRecent[0].action).toBe('ACTION_309');
    expect(allRecent[299].action).toBe('ACTION_10');

    const tenantARecent = await service.listRecent('tenant-a', 5);
    expect(tenantARecent).toHaveLength(5);
    expect(tenantARecent.every((e) => e.tenantId === 'tenant-a')).toBe(true);
    expect(tenantARecent[0].action).toBe('ACTION_308');
  });

  it('skips DB calls when PrismaService.isConnected is false', async () => {
    const prevConnected = PrismaService.isConnected;
    PrismaService.isConnected = false;

    try {
      const prismaInstance = Object.create(PrismaService.prototype) as PrismaService;
      (prismaInstance as any).$executeRawUnsafe = vi.fn();
      (prismaInstance as any).$queryRawUnsafe = vi.fn();

      const service = new AuditLogService(prismaInstance);
      await service.record({ action: 'OFFLINE_ACTION', tenantId: 't-1' });
      const items = await service.listRecent('t-1', 10);

      expect((prismaInstance as any).$executeRawUnsafe).not.toHaveBeenCalled();
      expect((prismaInstance as any).$queryRawUnsafe).not.toHaveBeenCalled();
      expect(items).toHaveLength(1);
      expect(items[0].action).toBe('OFFLINE_ACTION');
    } finally {
      PrismaService.isConnected = prevConnected;
    }
  });
});

describe('ResilienceService -> AlertingService CIRCUIT_OPEN integration', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('emits CIRCUIT_OPEN CRITICAL alert once when circuit trips OPEN and avoids duplicate triggers while OPEN', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T06:00:00.000Z'));

    const alerting = new AlertingService();
    const emitSpy = vi.spyOn(alerting, 'emitAlert');

    const resilience = new ResilienceService(undefined, undefined, alerting);
    const failingFn = vi
      .fn()
      .mockRejectedValue(new UpstreamHttpError('openai', 503));

    for (let i = 0; i < 3; i++) {
      await expect(
        resilience.execute('openai', failingFn, {
          failureThreshold: 3,
          cooldownMs: 30_000,
          maxRetries: 0,
        }),
      ).rejects.toBeInstanceOf(UpstreamHttpError);
    }

    expect(emitSpy).toHaveBeenCalledTimes(1);
    expect(emitSpy).toHaveBeenCalledWith({
      severity: 'CRITICAL',
      code: 'CIRCUIT_OPEN',
      source: 'openai',
      message: 'Circuit breaker opened for openai',
      metadata: { failures: 3, cooldownMs: 30_000 },
    });

    // Subsequent fast-fail calls while OPEN must NOT trigger emitAlert again
    await expect(
      resilience.execute('openai', failingFn, {
        failureThreshold: 3,
        cooldownMs: 30_000,
        maxRetries: 0,
      }),
    ).rejects.toBeInstanceOf(CircuitOpenError);

    expect(emitSpy).toHaveBeenCalledTimes(1);
    expect(alerting.getRecentAlerts()).toHaveLength(1);
    expect(alerting.getRecentAlerts()[0]).toMatchObject({
      severity: 'CRITICAL',
      code: 'CIRCUIT_OPEN',
      source: 'openai',
    });
  });
});
