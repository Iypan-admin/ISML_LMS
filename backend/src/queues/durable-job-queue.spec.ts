import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DurableJobQueueService } from './durable-job-queue.service';
import { QueuesController } from './queues.controller';

describe('DurableJobQueueService', () => {
  let queue: DurableJobQueueService;
  let mockLogger: {
    log: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockLogger = {
      log: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
    queue = new DurableJobQueueService(undefined, mockLogger as any);
  });

  afterEach(async () => {
    await queue.onModuleDestroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('enqueues a job in PENDING state with default maxRetries=3', async () => {
    const job = await queue.enqueue({
      jobType: 'ai_eval',
      payload: { submissionId: 'sub-1', rubric: 'cefr-b1' },
      tenantId: 'tenant-1',
    });

    expect(job.id).toMatch(/^job-/);
    expect(job.jobType).toBe('ai_eval');
    expect(job.payload).toEqual({ submissionId: 'sub-1', rubric: 'cefr-b1' });
    expect(job.tenantId).toBe('tenant-1');
    expect(job.status).toBe('PENDING');
    expect(job.retryCount).toBe(0);
    expect(job.maxRetries).toBe(3);
    expect(job.lastError).toBeNull();
    expect(job.completedAt).toBeNull();

    const stats = await queue.getStats();
    expect(stats).toEqual({
      pending: 1,
      processing: 0,
      completed: 0,
      deadLetter: 0,
      total: 1,
    });
  });

  it('deduplicates enqueued jobs with the same idempotencyKey', async () => {
    const first = await queue.enqueue({
      jobType: 'pdf_cert',
      payload: { enrollmentId: 'enr-42' },
      idempotencyKey: 'cert-enr-42',
    });

    const second = await queue.enqueue({
      jobType: 'pdf_cert',
      payload: { enrollmentId: 'enr-42', extra: 'ignored' },
      idempotencyKey: 'cert-enr-42',
    });

    expect(second.id).toBe(first.id);
    expect(second.payload).toEqual({ enrollmentId: 'enr-42' });

    const stats = await queue.getStats();
    expect(stats.total).toBe(1);
    expect(stats.pending).toBe(1);
  });

  it('marks job COMPLETED when registered handler succeeds', async () => {
    const received: any[] = [];
    queue.registerHandler('stt_batch', async (job) => {
      received.push(job.payload);
    });

    await queue.enqueue({
      jobType: 'stt_batch',
      payload: { audioKeys: ['a.wav', 'b.wav'] },
    });

    const result = await queue.processDueJobs(10);
    expect(result).toEqual({
      processed: 1,
      completed: 1,
      retried: 0,
      deadLettered: 0,
    });
    expect(received).toEqual([{ audioKeys: ['a.wav', 'b.wav'] }]);

    const stats = await queue.getStats();
    expect(stats).toEqual({
      pending: 0,
      processing: 0,
      completed: 1,
      deadLetter: 0,
      total: 1,
    });
  });

  it('applies exponential backoff (2^retryCount * 5s) and moves to DEAD_LETTER after maxRetries', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    let attempts = 0;
    queue.registerHandler('webhook_retry', async () => {
      attempts += 1;
      throw new Error(`upstream 503 attempt ${attempts}`);
    });

    const job = await queue.enqueue({
      jobType: 'webhook_retry',
      payload: { url: 'https://hooks.example/event' },
      maxRetries: 3,
    });

    // Attempt 1 fails -> retryCount = 1, backoff = 2^1 * 5s = 10s
    const r1 = await queue.processDueJobs(10);
    expect(r1).toEqual({ processed: 1, completed: 0, retried: 1, deadLettered: 0 });

    // Not due yet at +9s
    await vi.advanceTimersByTimeAsync(9000);
    const rEarly = await queue.processDueJobs(10);
    expect(rEarly.processed).toBe(0);

    // Due at +10s -> Attempt 2 fails -> retryCount = 2, backoff = 2^2 * 5s = 20s
    await vi.advanceTimersByTimeAsync(1000);
    const r2 = await queue.processDueJobs(10);
    expect(r2).toEqual({ processed: 1, completed: 0, retried: 1, deadLettered: 0 });

    // Not due yet at +19s
    await vi.advanceTimersByTimeAsync(19000);
    const rEarly2 = await queue.processDueJobs(10);
    expect(rEarly2.processed).toBe(0);

    // Due at +20s -> Attempt 3 fails -> retryCount = 3 >= maxRetries -> DEAD_LETTER
    await vi.advanceTimersByTimeAsync(1000);
    const r3 = await queue.processDueJobs(10);
    expect(r3).toEqual({ processed: 1, completed: 0, retried: 0, deadLettered: 1 });

    const dlq = await queue.listDeadLetters(50);
    expect(dlq).toHaveLength(1);
    expect(dlq[0].id).toBe(job.id);
    expect(dlq[0].status).toBe('DEAD_LETTER');
    expect(dlq[0].retryCount).toBe(3);
    expect(dlq[0].lastError).toBe('upstream 503 attempt 3');

    const stats = await queue.getStats();
    expect(stats.deadLetter).toBe(1);
    expect(stats.pending).toBe(0);
    expect(mockLogger.error).toHaveBeenCalledTimes(1);
  });

  it('replayDeadLetter restores DEAD_LETTER job to PENDING with retryCount=0 and allows reprocessing', async () => {
    let shouldFail = true;
    queue.registerHandler('ai_eval', async () => {
      if (shouldFail) {
        throw new Error('temporary outage');
      }
    });

    const job = await queue.enqueue({
      jobType: 'ai_eval',
      payload: { essayId: 'essay-99' },
      maxRetries: 1,
    });

    const failRun = await queue.processDueJobs(10);
    expect(failRun.deadLettered).toBe(1);

    const replayed = await queue.replayDeadLetter(job.id);
    expect(replayed).not.toBeNull();
    expect(replayed!.status).toBe('PENDING');
    expect(replayed!.retryCount).toBe(0);
    expect(replayed!.lastError).toBeNull();

    expect(await queue.listDeadLetters()).toHaveLength(0);

    shouldFail = false;
    const successRun = await queue.processDueJobs(10);
    expect(successRun).toEqual({
      processed: 1,
      completed: 1,
      retried: 0,
      deadLettered: 0,
    });

    // Replaying an unknown or already-completed job returns null
    expect(await queue.replayDeadLetter(job.id)).toBeNull();
    expect(await queue.replayDeadLetter('non-existent')).toBeNull();
  });

  it('lazily creates durable_job_queue table when Prisma is available and falls back to memory on DB error', async () => {
    const mockPrisma = {
      $executeRawUnsafe: vi.fn().mockRejectedValue(new Error('DB connection refused')),
      $queryRawUnsafe: vi.fn(),
    };

    const dbQueue = new DurableJobQueueService(mockPrisma as any, mockLogger as any);
    const job = await dbQueue.enqueue({
      jobType: 'pdf_cert',
      payload: { userId: 'u-1' },
    });

    expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$executeRawUnsafe.mock.calls[0][0]).toContain(
      'CREATE TABLE IF NOT EXISTS durable_job_queue',
    );
    expect(job.status).toBe('PENDING');
    expect(mockLogger.warn).toHaveBeenCalled();

    // Subsequent calls use memory fallback without retrying failed DB
    const stats = await dbQueue.getStats();
    expect(stats.pending).toBe(1);
    await dbQueue.onModuleDestroy();
  });
});

describe('QueuesController', () => {
  let queue: DurableJobQueueService;
  let controller: QueuesController;

  beforeEach(() => {
    queue = new DurableJobQueueService();
    controller = new QueuesController(queue);
  });

  afterEach(async () => {
    await queue.onModuleDestroy();
  });

  it('forbids non-admin roles from accessing queue endpoints', async () => {
    const studentReq = { user: { role: 'STUDENT' } };
    const facultyReq = { user: { role: 'FACULTY' } };

    await expect(controller.getStats(studentReq)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.listDeadLetters(facultyReq)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.replayDeadLetter(studentReq, 'job-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows SUPER_ADMIN, ADMIN_HEAD, and ACADEMIC_MANAGER to inspect stats, list DLQ, and replay jobs', async () => {
    queue.registerHandler('webhook_retry', async () => {
      throw new Error('webhook timeout');
    });

    const job = await queue.enqueue({
      jobType: 'webhook_retry',
      payload: { target: 'crm' },
      maxRetries: 1,
    });
    await queue.processDueJobs(10);

    const stats = await controller.getStats({ user: { role: 'SUPER_ADMIN' } });
    expect(stats.deadLetter).toBe(1);

    const dlq = await controller.listDeadLetters({ user: { role: 'ADMIN_HEAD' } }, '10');
    expect(dlq).toHaveLength(1);
    expect(dlq[0].id).toBe(job.id);

    const replayed = await controller.replayDeadLetter(
      { user: { role: 'ACADEMIC_MANAGER' } },
      job.id,
    );
    expect(replayed.status).toBe('PENDING');
    expect(replayed.retryCount).toBe(0);
  });

  it('throws NotFoundException (404) when replaying a non-existent dead-letter job', async () => {
    await expect(
      controller.replayDeadLetter({ user: { role: 'SUPER_ADMIN' } }, 'missing-job-id'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
