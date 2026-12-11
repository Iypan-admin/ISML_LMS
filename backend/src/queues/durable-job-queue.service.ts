import { Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { RealtimeEventBusService } from '../common/realtime-event-bus.service';
import { AlertingService } from '../common/alerting.service';
import { BullMqQueueService } from './bullmq-queue.service';

export type DurableJobType =
  | 'ai_eval'
  | 'stt_batch'
  | 'pdf_cert'
  | 'webhook_retry'
  | 'rag_ingest';

export type DurableJobStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'DEAD_LETTER';

export interface EnqueueJobInput {
  jobType: DurableJobType;
  payload: Record<string, any>;
  tenantId?: string | null;
  idempotencyKey?: string | null;
  maxRetries?: number;
}

export interface DurableJobRecord {
  id: string;
  jobType: DurableJobType;
  payload: Record<string, any>;
  tenantId: string | null;
  idempotencyKey: string | null;
  status: DurableJobStatus;
  retryCount: number;
  maxRetries: number;
  nextRetryAt: Date;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
}

export interface ProcessDueJobsResult {
  processed: number;
  completed: number;
  retried: number;
  deadLettered: number;
}

export interface QueueStats {
  pending: number;
  processing: number;
  completed: number;
  deadLetter: number;
  total: number;
}

export type DurableJobHandler = (job: DurableJobRecord) => Promise<void> | void;

@Injectable()
export class DurableJobQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly handlers = new Map<DurableJobType, DurableJobHandler>();
  private readonly memoryJobs = new Map<string, DurableJobRecord>();
  private readonly memoryIdempotencyIndex = new Map<string, string>();

  private tableReady = false;
  private tableInitPromise: Promise<void> | null = null;
  private useMemoryFallback = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private isShuttingDown = false;
  private activeProcessing: Promise<ProcessDueJobsResult> | null = null;

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly eventBus?: RealtimeEventBusService,
    @Optional() private readonly alerting?: AlertingService,
    @Optional() private readonly bullMq?: BullMqQueueService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.VITEST && process.env.RUN_LIVE_E2E !== 'true') {
      return;
    }
    if (this.bullMq?.isActive()) {
      return;
    }
    this.startWorkerLoop(4000);
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.activeProcessing) {
      await this.activeProcessing.catch(() => {});
    }
  }

  startWorkerLoop(intervalMs = 4000): void {
    if (this.pollTimer || this.isShuttingDown) return;
    this.pollTimer = setInterval(() => {
      if (this.activeProcessing || this.isShuttingDown) return;
      this.activeProcessing = this.processDueJobs(10)
        .catch((err) => {
          this.logger?.warn('DurableJobQueueService worker tick failed', {
            error: err instanceof Error ? err.message : String(err),
          });
          return { processed: 0, completed: 0, retried: 0, deadLettered: 0 };
        })
        .finally(() => {
          this.activeProcessing = null;
        });
    }, intervalMs);
    if (typeof this.pollTimer.unref === 'function') {
      this.pollTimer.unref();
    }
  }

  private publishJobEvent(
    type: 'JOB_COMPLETED' | 'JOB_DEAD_LETTER',
    payload: Record<string, any>,
  ): void {
    try {
      this.eventBus?.publish(type, payload);
    } catch {
      // Never allow SSE bus failures to break job execution
    }
  }

  private emitDeadLetterAlert(
    job: DurableJobRecord,
    retryCount: number,
    errorMessage: string,
  ): void {
    if (!this.alerting) {
      return;
    }
    try {
      void Promise.resolve(
        this.alerting.emitAlert({
          severity: 'CRITICAL',
          code: 'JOB_DEAD_LETTER',
          source: job.jobType,
          message: `Durable job ${job.id} (${job.jobType}) moved to dead-letter queue after ${retryCount} attempts: ${errorMessage}`,
          metadata: {
            jobId: job.id,
            retryCount,
            maxRetries: job.maxRetries,
            tenantId: job.tenantId,
          },
        }),
      ).catch(() => {});
    } catch {
      // Never allow alerting failures to break job queue processing
    }
  }

  registerHandler(jobType: DurableJobType, fn: DurableJobHandler): void {
    if (this.bullMq?.isActive()) {
      this.bullMq.registerHandler(jobType, fn);
      return;
    }
    this.handlers.set(jobType, fn);
  }

  private canUseDatabase(): boolean {
    if (!this.prisma || this.useMemoryFallback) {
      return false;
    }
    if (this.prisma instanceof PrismaService && !PrismaService.isConnected) {
      return false;
    }
    return (
      typeof (this.prisma as any).$executeRawUnsafe === 'function' &&
      typeof (this.prisma as any).$queryRawUnsafe === 'function'
    );
  }

  private async ensureTable(): Promise<boolean> {
    if (!this.canUseDatabase()) {
      return false;
    }
    if (this.tableReady) {
      return true;
    }
    if (!this.tableInitPromise) {
      this.tableInitPromise = (async () => {
        try {
          await (this.prisma as any).$executeRawUnsafe(`
            CREATE TABLE IF NOT EXISTS durable_job_queue (
              id TEXT PRIMARY KEY,
              job_type TEXT NOT NULL,
              payload JSONB NOT NULL DEFAULT '{}'::jsonb,
              tenant_id TEXT NULL,
              idempotency_key TEXT UNIQUE NULL,
              status TEXT NOT NULL DEFAULT 'PENDING',
              retry_count INTEGER NOT NULL DEFAULT 0,
              max_retries INTEGER NOT NULL DEFAULT 3,
              next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              last_error TEXT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              completed_at TIMESTAMPTZ NULL
            )
          `);
          await (this.prisma as any).$executeRawUnsafe(`
            CREATE INDEX IF NOT EXISTS idx_durable_job_queue_status_next_retry
              ON durable_job_queue (status, next_retry_at)
          `);
          this.tableReady = true;
        } catch (err) {
          this.useMemoryFallback = true;
          this.logger?.warn('DurableJobQueueService falling back to in-memory queue', {
            error: err instanceof Error ? err.message : String(err),
          });
        } finally {
          this.tableInitPromise = null;
        }
      })();
    }
    await this.tableInitPromise;
    return this.tableReady && !this.useMemoryFallback;
  }

  private mapDbRow(row: any): DurableJobRecord {
    const payload =
      typeof row.payload === 'string'
        ? JSON.parse(row.payload)
        : (row.payload ?? {});
    return {
      id: String(row.id),
      jobType: row.job_type as DurableJobType,
      payload,
      tenantId: row.tenant_id ?? null,
      idempotencyKey: row.idempotency_key ?? null,
      status: row.status as DurableJobStatus,
      retryCount: Number(row.retry_count ?? 0),
      maxRetries: Number(row.max_retries ?? 3),
      nextRetryAt: new Date(row.next_retry_at),
      lastError: row.last_error ?? null,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      completedAt: row.completed_at ? new Date(row.completed_at) : null,
    };
  }

  async enqueue(input: EnqueueJobInput): Promise<DurableJobRecord> {
    if (this.bullMq?.isActive()) {
      return this.bullMq.enqueue(input);
    }
    const maxRetries = Math.max(1, input.maxRetries ?? 3);
    const idempotencyKey = input.idempotencyKey ?? null;
    const tenantId = input.tenantId ?? null;
    const now = new Date();

    if (await this.ensureTable()) {
      try {
        if (idempotencyKey) {
          const existing: any[] = await (this.prisma as any).$queryRawUnsafe(
            `SELECT * FROM durable_job_queue WHERE idempotency_key = $1 LIMIT 1`,
            idempotencyKey,
          );
          if (existing.length > 0) {
            return this.mapDbRow(existing[0]);
          }
        }

        const id = `job-${randomUUID()}`;
        await (this.prisma as any).$executeRawUnsafe(
          `INSERT INTO durable_job_queue (
             id, job_type, payload, tenant_id, idempotency_key,
             status, retry_count, max_retries, next_retry_at, created_at, updated_at
           )
           VALUES ($1, $2, $3::jsonb, $4, $5, 'PENDING', 0, $6, $7, $7, $7)
           ON CONFLICT (idempotency_key) DO NOTHING`,
          id,
          input.jobType,
          JSON.stringify(input.payload ?? {}),
          tenantId,
          idempotencyKey,
          maxRetries,
          now,
        );

        const rows: any[] = idempotencyKey
          ? await (this.prisma as any).$queryRawUnsafe(
              `SELECT * FROM durable_job_queue WHERE idempotency_key = $1 LIMIT 1`,
              idempotencyKey,
            )
          : await (this.prisma as any).$queryRawUnsafe(
              `SELECT * FROM durable_job_queue WHERE id = $1 LIMIT 1`,
              id,
            );

        if (rows.length > 0) {
          return this.mapDbRow(rows[0]);
        }
      } catch (err) {
        this.useMemoryFallback = true;
        this.logger?.warn('DurableJobQueueService enqueue failed on DB, using memory fallback', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (idempotencyKey) {
      const existingId = this.memoryIdempotencyIndex.get(idempotencyKey);
      if (existingId) {
        const existing = this.memoryJobs.get(existingId);
        if (existing) {
          return { ...existing };
        }
      }
    }

    const record: DurableJobRecord = {
      id: `job-${randomUUID()}`,
      jobType: input.jobType,
      payload: input.payload ?? {},
      tenantId,
      idempotencyKey,
      status: 'PENDING',
      retryCount: 0,
      maxRetries,
      nextRetryAt: now,
      lastError: null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };

    this.memoryJobs.set(record.id, record);
    if (idempotencyKey) {
      this.memoryIdempotencyIndex.set(idempotencyKey, record.id);
    }
    return { ...record };
  }

  async processDueJobs(limit = 10): Promise<ProcessDueJobsResult> {
    const result: ProcessDueJobsResult = {
      processed: 0,
      completed: 0,
      retried: 0,
      deadLettered: 0,
    };

    let jobs: DurableJobRecord[] = [];
    try {
      jobs = await this.claimDueJobs(limit);
    } catch (err) {
      this.logger?.warn('DurableJobQueueService processDueJobs claim failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      return result;
    }

    for (const job of jobs) {
      result.processed += 1;
      const handler = this.handlers.get(job.jobType);
      try {
        if (!handler) {
          throw new Error(`No handler registered for jobType "${job.jobType}"`);
        }
        await handler(job);
        await this.markCompleted(job.id);
        result.completed += 1;
        this.publishJobEvent('JOB_COMPLETED', {
          jobId: job.id,
          jobType: job.jobType,
          tenantId: job.tenantId,
          idempotencyKey: job.idempotencyKey,
        });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        const nextRetryCount = job.retryCount + 1;
        if (nextRetryCount >= job.maxRetries) {
          await this.markDeadLetter(job.id, nextRetryCount, errorMessage);
          result.deadLettered += 1;
          this.logger?.error('Durable job moved to dead-letter queue', {
            jobId: job.id,
            jobType: job.jobType,
            retryCount: nextRetryCount,
            maxRetries: job.maxRetries,
            error: errorMessage,
          });
          this.publishJobEvent('JOB_DEAD_LETTER', {
            jobId: job.id,
            jobType: job.jobType,
            tenantId: job.tenantId,
            retryCount: nextRetryCount,
            maxRetries: job.maxRetries,
            error: errorMessage,
          });
          this.emitDeadLetterAlert(job, nextRetryCount, errorMessage);
        } else {
          const backoffMs = Math.pow(2, nextRetryCount) * 5000;
          const nextRetryAt = new Date(Date.now() + backoffMs);
          await this.markRetry(job.id, nextRetryCount, nextRetryAt, errorMessage);
          result.retried += 1;
          this.logger?.warn('Durable job scheduled for retry', {
            jobId: job.id,
            jobType: job.jobType,
            retryCount: nextRetryCount,
            nextRetryAt: nextRetryAt.toISOString(),
            error: errorMessage,
          });
        }
      }
    }

    return result;
  }

  private async claimDueJobs(limit: number): Promise<DurableJobRecord[]> {
    const safeLimit = Math.max(1, Math.min(limit, 100));
    const now = new Date();

    if (await this.ensureTable()) {
      try {
        const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
          `WITH due AS (
             SELECT id
             FROM durable_job_queue
             WHERE status = 'PENDING' AND next_retry_at <= $1
             ORDER BY next_retry_at ASC, created_at ASC
             LIMIT $2
             FOR UPDATE SKIP LOCKED
           )
           UPDATE durable_job_queue q
           SET status = 'PROCESSING', updated_at = $1
           FROM due
           WHERE q.id = due.id
           RETURNING q.*`,
          now,
          safeLimit,
        );
        return rows.map((r) => this.mapDbRow(r));
      } catch (err) {
        this.useMemoryFallback = true;
        this.logger?.warn('DurableJobQueueService claimDueJobs failed on DB, using memory fallback', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const due = Array.from(this.memoryJobs.values())
      .filter((job) => job.status === 'PENDING' && job.nextRetryAt.getTime() <= now.getTime())
      .sort((a, b) => a.nextRetryAt.getTime() - b.nextRetryAt.getTime() || a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, safeLimit);

    for (const job of due) {
      job.status = 'PROCESSING';
      job.updatedAt = now;
    }

    return due.map((job) => ({ ...job }));
  }

  private async markCompleted(id: string): Promise<void> {
    const now = new Date();
    if (await this.ensureTable()) {
      try {
        await (this.prisma as any).$executeRawUnsafe(
          `UPDATE durable_job_queue
           SET status = 'COMPLETED', last_error = NULL, completed_at = $2, updated_at = $2
           WHERE id = $1`,
          id,
          now,
        );
        return;
      } catch (err) {
        this.useMemoryFallback = true;
        this.logger?.warn('DurableJobQueueService markCompleted failed on DB, using memory fallback', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const job = this.memoryJobs.get(id);
    if (job) {
      job.status = 'COMPLETED';
      job.lastError = null;
      job.completedAt = now;
      job.updatedAt = now;
    }
  }

  private async markRetry(
    id: string,
    retryCount: number,
    nextRetryAt: Date,
    lastError: string,
  ): Promise<void> {
    const now = new Date();
    if (await this.ensureTable()) {
      try {
        await (this.prisma as any).$executeRawUnsafe(
          `UPDATE durable_job_queue
           SET status = 'PENDING', retry_count = $2, next_retry_at = $3, last_error = $4, updated_at = $5
           WHERE id = $1`,
          id,
          retryCount,
          nextRetryAt,
          lastError,
          now,
        );
        return;
      } catch (err) {
        this.useMemoryFallback = true;
        this.logger?.warn('DurableJobQueueService markRetry failed on DB, using memory fallback', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const job = this.memoryJobs.get(id);
    if (job) {
      job.status = 'PENDING';
      job.retryCount = retryCount;
      job.nextRetryAt = nextRetryAt;
      job.lastError = lastError;
      job.updatedAt = now;
    }
  }

  private async markDeadLetter(id: string, retryCount: number, lastError: string): Promise<void> {
    const now = new Date();
    if (await this.ensureTable()) {
      try {
        await (this.prisma as any).$executeRawUnsafe(
          `UPDATE durable_job_queue
           SET status = 'DEAD_LETTER', retry_count = $2, last_error = $3, updated_at = $4
           WHERE id = $1`,
          id,
          retryCount,
          lastError,
          now,
        );
        return;
      } catch (err) {
        this.useMemoryFallback = true;
        this.logger?.warn('DurableJobQueueService markDeadLetter failed on DB, using memory fallback', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const job = this.memoryJobs.get(id);
    if (job) {
      job.status = 'DEAD_LETTER';
      job.retryCount = retryCount;
      job.lastError = lastError;
      job.updatedAt = now;
    }
  }

  async listDeadLetters(limit = 50): Promise<DurableJobRecord[]> {
    const safeLimit = Math.max(1, Math.min(limit, 500));

    if (await this.ensureTable()) {
      try {
        const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
          `SELECT * FROM durable_job_queue
           WHERE status = 'DEAD_LETTER'
           ORDER BY updated_at DESC
           LIMIT $1`,
          safeLimit,
        );
        return rows.map((r) => this.mapDbRow(r));
      } catch (err) {
        this.useMemoryFallback = true;
        this.logger?.warn('DurableJobQueueService listDeadLetters failed on DB, using memory fallback', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return Array.from(this.memoryJobs.values())
      .filter((job) => job.status === 'DEAD_LETTER')
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, safeLimit)
      .map((job) => ({ ...job }));
  }

  async replayDeadLetter(id: string): Promise<DurableJobRecord | null> {
    const now = new Date();

    if (await this.ensureTable()) {
      try {
        const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
          `UPDATE durable_job_queue
           SET status = 'PENDING', retry_count = 0, next_retry_at = $2, last_error = NULL, updated_at = $2
           WHERE id = $1 AND status = 'DEAD_LETTER'
           RETURNING *`,
          id,
          now,
        );
        return rows.length > 0 ? this.mapDbRow(rows[0]) : null;
      } catch (err) {
        this.useMemoryFallback = true;
        this.logger?.warn('DurableJobQueueService replayDeadLetter failed on DB, using memory fallback', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const job = this.memoryJobs.get(id);
    if (!job || job.status !== 'DEAD_LETTER') {
      return null;
    }

    job.status = 'PENDING';
    job.retryCount = 0;
    job.nextRetryAt = now;
    job.lastError = null;
    job.updatedAt = now;
    return { ...job };
  }

  async getStats(): Promise<QueueStats> {
    if (this.bullMq?.isActive()) {
      return this.bullMq.getStats();
    }
    if (await this.ensureTable()) {
      try {
        const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
          `SELECT status, COUNT(*)::int AS count FROM durable_job_queue GROUP BY status`,
        );
        const stats: QueueStats = {
          pending: 0,
          processing: 0,
          completed: 0,
          deadLetter: 0,
          total: 0,
        };
        for (const row of rows) {
          const count = Number(row.count ?? 0);
          if (row.status === 'PENDING') stats.pending = count;
          else if (row.status === 'PROCESSING') stats.processing = count;
          else if (row.status === 'COMPLETED') stats.completed = count;
          else if (row.status === 'DEAD_LETTER') stats.deadLetter = count;
          stats.total += count;
        }
        return stats;
      } catch (err) {
        this.useMemoryFallback = true;
        this.logger?.warn('DurableJobQueueService getStats failed on DB, using memory fallback', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const stats: QueueStats = {
      pending: 0,
      processing: 0,
      completed: 0,
      deadLetter: 0,
      total: 0,
    };
    for (const job of this.memoryJobs.values()) {
      if (job.status === 'PENDING') stats.pending += 1;
      else if (job.status === 'PROCESSING') stats.processing += 1;
      else if (job.status === 'COMPLETED') stats.completed += 1;
      else if (job.status === 'DEAD_LETTER') stats.deadLetter += 1;
      stats.total += 1;
    }
    return stats;
  }
}
