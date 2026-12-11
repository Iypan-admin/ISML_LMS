import { Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { Job, Queue, Worker } from 'bullmq';
import { randomUUID } from 'crypto';
import { AlertingService } from '../common/alerting.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import type {
  DurableJobHandler,
  DurableJobRecord,
  DurableJobType,
  EnqueueJobInput,
  QueueStats,
} from './durable-job-queue.service';

const QUEUE_NAME = 'isml-ai-jobs';

@Injectable()
export class BullMqQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly handlers = new Map<DurableJobType, DurableJobHandler>();
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly alerting?: AlertingService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.VITEST && process.env.RUN_LIVE_E2E !== 'true') {
      return;
    }

    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      return;
    }

    const connection = this.buildConnectionOptions(redisUrl);
    const concurrency = Math.max(1, Number(process.env.BULLMQ_CONCURRENCY || 5));
    const workerEnabled = process.env.BULLMQ_WORKER_ENABLED !== 'false';

    this.queue = new Queue(QUEUE_NAME, { connection });

    if (workerEnabled) {
      this.worker = new Worker(
        QUEUE_NAME,
        async (job: Job) => {
          const jobType = job.name as DurableJobType;
          const handler = this.handlers.get(jobType);
          if (!handler) {
            throw new Error(`No handler registered for jobType=${jobType}`);
          }

          const record: DurableJobRecord = {
            id: String(job.id ?? `job-${randomUUID()}`),
            jobType,
            payload: (job.data?.payload ?? job.data ?? {}) as Record<string, any>,
            tenantId: job.data?.tenantId ?? null,
            idempotencyKey: job.data?.idempotencyKey ?? null,
            status: 'PROCESSING',
            retryCount: job.attemptsMade ?? 0,
            maxRetries: job.opts?.attempts ?? 3,
            nextRetryAt: new Date(),
            lastError: null,
            createdAt: new Date(job.timestamp ?? Date.now()),
            updatedAt: new Date(),
            completedAt: null,
          };

          await handler(record);
        },
        {
          connection,
          concurrency,
        },
      );

      this.worker.on('failed', (job, err) => {
        if (!job) return;
        const maxAttempts = job.opts?.attempts ?? 3;
        if (job.attemptsMade >= maxAttempts) {
          const errorMessage = err instanceof Error ? err.message : String(err);
          this.logger?.error('BullMQ job moved to dead-letter', errorMessage, {
            jobId: job.id,
            jobType: job.name,
            attemptsMade: job.attemptsMade,
            maxAttempts,
          });
          this.emitDeadLetterAlert(job, errorMessage, maxAttempts);
        }
      });
    }

    this.logger?.log('BullMqQueueService initialized', {
      queue: QUEUE_NAME,
      concurrency,
      workerEnabled,
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close().catch(() => {});
      this.worker = null;
    }
    if (this.queue) {
      await this.queue.close().catch(() => {});
      this.queue = null;
    }
  }

  isActive(): boolean {
    return Boolean(this.queue);
  }

  registerHandler(jobType: DurableJobType, fn: DurableJobHandler): void {
    this.handlers.set(jobType, fn);
  }

  async enqueue(input: EnqueueJobInput): Promise<DurableJobRecord> {
    if (!this.queue) {
      throw new Error('BullMqQueueService is not active');
    }

    const maxRetries = Math.max(1, input.maxRetries ?? 3);
    const idempotencyKey = input.idempotencyKey ?? null;
    const tenantId = input.tenantId ?? null;
    const now = new Date();

    const job = await this.queue.add(
      input.jobType,
      {
        payload: input.payload ?? {},
        tenantId,
        idempotencyKey,
      },
      {
        jobId: idempotencyKey ?? undefined,
        attempts: maxRetries,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    );

    return {
      id: String(job.id ?? `job-${randomUUID()}`),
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
  }

  async getStats(): Promise<QueueStats> {
    if (!this.queue) {
      return {
        pending: 0,
        processing: 0,
        completed: 0,
        deadLetter: 0,
        total: 0,
      };
    }

    const counts = await this.queue.getJobCounts(
      'waiting',
      'active',
      'completed',
      'failed',
      'delayed',
    );
    const pending = (counts.waiting ?? 0) + (counts.delayed ?? 0);
    const processing = counts.active ?? 0;
    const completed = counts.completed ?? 0;
    const deadLetter = counts.failed ?? 0;

    return {
      pending,
      processing,
      completed,
      deadLetter,
      total: pending + processing + completed + deadLetter,
    };
  }

  private buildConnectionOptions(redisUrl: string): Record<string, any> {
    const parsed = new URL(redisUrl);
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      username: parsed.username || undefined,
      password: parsed.password || undefined,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    };
  }

  private emitDeadLetterAlert(
    job: Job,
    errorMessage: string,
    maxAttempts: number,
  ): void {
    if (!this.alerting) {
      return;
    }
    try {
      void Promise.resolve(
        this.alerting.emitAlert({
          severity: 'CRITICAL',
          code: 'JOB_DEAD_LETTER',
          source: job.name,
          message: `BullMQ job ${job.id} (${job.name}) moved to dead-letter after ${job.attemptsMade} attempts: ${errorMessage}`,
          metadata: {
            jobId: job.id,
            attemptsMade: job.attemptsMade,
            maxAttempts,
            tenantId: job.data?.tenantId ?? null,
          },
        }),
      ).catch(() => {});
    } catch {
      // Never allow alerting failures to crash worker event handling
    }
  }
}
