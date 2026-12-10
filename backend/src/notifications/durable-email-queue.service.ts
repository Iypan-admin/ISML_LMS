import { Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';

export interface EmailJobInput {
  to: string;
  subject: string;
  html: string;
  tenantId?: string;
  emailType?: string;
  idempotencyKey?: string;
  maxRetries?: number;
}

export interface EmailJobRecord {
  id: string;
  tenantId: string | null;
  recipient: string;
  subject: string;
  html: string;
  emailType: string;
  idempotencyKey: string | null;
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED';
  retryCount: number;
  maxRetries: number;
  nextRetryAt: Date | null;
  lastError: string | null;
  lockedAt: Date | null;
  processingStartedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type EmailSenderFn = (job: { to: string; subject: string; html: string }) => Promise<{ ok: boolean; error?: string }>;

@Injectable()
export class DurableEmailQueueService implements OnModuleInit, OnModuleDestroy {
  private static instance: DurableEmailQueueService | null = null;
  private prisma: PrismaClient | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private isShuttingDown = false;
  private activeProcessing: Promise<void> | null = null;
  private sender: EmailSenderFn;

  constructor(
    @Optional() prismaOverride?: PrismaClient,
    @Optional() senderOverride?: EmailSenderFn,
  ) {
    this.prisma = prismaOverride || null;
    this.sender = senderOverride || DurableEmailQueueService.defaultResendSender;
    if (!DurableEmailQueueService.instance) {
      DurableEmailQueueService.instance = this;
    }
  }

  public static createForTesting(prisma: PrismaClient, sender?: EmailSenderFn): DurableEmailQueueService {
    return new DurableEmailQueueService(prisma, sender);
  }

  private getPrisma(): PrismaClient | null {
    if (this.prisma) return this.prisma;
    if (process.env.VITEST && process.env.RUN_LIVE_E2E !== 'true') return null;
    try {
      this.prisma = new PrismaClient();
      return this.prisma;
    } catch {
      return null;
    }
  }

  private static async defaultResendSender(job: { to: string; subject: string; html: string }): Promise<{ ok: boolean; error?: string }> {
    const apiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'ISML LMS <onboarding@joyautomations.in>';
    if (!apiKey) {
      return { ok: false, error: 'RESEND_API_KEY is not configured' };
    }
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [job.to],
          subject: job.subject,
          html: job.html,
        }),
      });
      if (!res.ok) {
        return { ok: false, error: `Provider HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network failure' };
    }
  }

  async onModuleInit(): Promise<void> {
    if (process.env.VITEST && process.env.RUN_LIVE_E2E !== 'true') return;
    try {
      await this.recoverStaleJobs(5);
    } catch {}
    this.startWorkerLoop();
  }

  startWorkerLoop(intervalMs = 3000): void {
    if (this.pollTimer || this.isShuttingDown) return;
    this.pollTimer = setInterval(() => {
      void this.processAvailableBatch(5);
    }, intervalMs);
    if (typeof this.pollTimer.unref === 'function') {
      this.pollTimer.unref();
    }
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
    if (this.prisma && !process.env.VITEST) {
      await this.prisma.$disconnect().catch(() => {});
    }
  }

  /**
   * Static entrypoint compatible with legacy PortalsDataController callers.
   */
  public static async enqueue(input: EmailJobInput): Promise<string | null> {
    if (!input.to || input.to.endsWith('@isml.edu')) return null;
    if (!DurableEmailQueueService.instance) {
      DurableEmailQueueService.instance = new DurableEmailQueueService();
    }
    return DurableEmailQueueService.instance.enqueueJob(input);
  }

  public async enqueueJob(input: EmailJobInput): Promise<string | null> {
    if (!input.to || input.to.endsWith('@isml.edu')) return null;
    const prisma = this.getPrisma();
    const id = `eml-${randomUUID()}`;
    if (!prisma) {
      // Fallback only in isolated mocked Vitest environment
      return id;
    }

    const maxRetries = input.maxRetries ?? 5;
    await prisma.$executeRawUnsafe(
      `INSERT INTO "EmailJobs" ("id", "tenantId", "recipient", "subject", "html", "emailType", "idempotencyKey", "status", "retryCount", "maxRetries", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', 0, $8, CURRENT_TIMESTAMP)
       ON CONFLICT ("idempotencyKey") DO NOTHING`,
      id,
      input.tenantId || null,
      input.to,
      input.subject,
      input.html,
      input.emailType || 'TRANSACTIONAL',
      input.idempotencyKey || null,
      maxRetries,
    );

    if (!this.isShuttingDown && !(process.env.VITEST && process.env.RUN_LIVE_E2E === 'true')) {
      void this.processAvailableBatch(1);
    }
    return id;
  }

  public async recoverStaleJobs(staleMinutes = 5): Promise<number> {
    const prisma = this.getPrisma();
    if (!prisma) return 0;
    const cutoff = new Date(Date.now() - staleMinutes * 60 * 1000);
    const recovered = await prisma.$executeRawUnsafe(
      `UPDATE "EmailJobs"
       SET "status" = 'PENDING', "lockedAt" = NULL, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "status" = 'PROCESSING' AND ("lockedAt" IS NULL OR "lockedAt" < $1)`,
      cutoff,
    );
    return Number(recovered) || 0;
  }

  public async claimNextJob(): Promise<EmailJobRecord | null> {
    const prisma = this.getPrisma();
    if (!prisma || this.isShuttingDown) return null;
    const rows: EmailJobRecord[] = await prisma.$queryRawUnsafe(
      `UPDATE "EmailJobs"
       SET "status" = 'PROCESSING',
           "lockedAt" = NOW(),
           "processingStartedAt" = COALESCE("processingStartedAt", NOW()),
           "updatedAt" = NOW()
       WHERE "id" = (
         SELECT "id" FROM "EmailJobs"
         WHERE "status" = 'PENDING'
           AND ("nextRetryAt" IS NULL OR "nextRetryAt" <= NOW())
         ORDER BY "createdAt" ASC
         FOR UPDATE SKIP LOCKED
         LIMIT 1
       )
       RETURNING *`,
    );
    return rows[0] || null;
  }

  public async processNextJob(): Promise<'EMPTY' | 'SENT' | 'RETRY_SCHEDULED' | 'FAILED'> {
    const job = await this.claimNextJob();
    if (!job) return 'EMPTY';

    const prisma = this.getPrisma();
    if (!prisma) return 'EMPTY';

    const res = await this.sender({ to: job.recipient, subject: job.subject, html: job.html });
    if (res.ok) {
      await prisma.$executeRawUnsafe(
        `UPDATE "EmailJobs"
         SET "status" = 'SENT', "lockedAt" = NULL, "completedAt" = NOW(), "lastError" = NULL, "updatedAt" = NOW()
         WHERE "id" = $1`,
        job.id,
      );
      return 'SENT';
    }

    const nextRetryCount = (job.retryCount || 0) + 1;
    const maxRetries = job.maxRetries || 5;
    const safeError = String(res.error || 'Delivery error').slice(0, 300);

    if (nextRetryCount < maxRetries) {
      const backoffSeconds = Math.pow(2, nextRetryCount) * 5;
      await prisma.$executeRawUnsafe(
        `UPDATE "EmailJobs"
         SET "status" = 'PENDING',
             "retryCount" = $2,
             "nextRetryAt" = NOW() + ($3 * INTERVAL '1 second'),
             "lastError" = $4,
             "lockedAt" = NULL,
             "updatedAt" = NOW()
         WHERE "id" = $1`,
        job.id,
        nextRetryCount,
        backoffSeconds,
        safeError,
      );
      return 'RETRY_SCHEDULED';
    }

    await prisma.$executeRawUnsafe(
      `UPDATE "EmailJobs"
       SET "status" = 'FAILED',
           "retryCount" = $2,
           "lastError" = $3,
           "lockedAt" = NULL,
           "completedAt" = NOW(),
           "updatedAt" = NOW()
       WHERE "id" = $1`,
      job.id,
      nextRetryCount,
      safeError,
    );
    return 'FAILED';
  }

  public async processAvailableBatch(limit = 5): Promise<number> {
    if (this.activeProcessing || this.isShuttingDown) return 0;
    let processed = 0;
    this.activeProcessing = (async () => {
      for (let i = 0; i < limit; i++) {
        if (this.isShuttingDown) break;
        const outcome = await this.processNextJob();
        if (outcome === 'EMPTY') break;
        processed++;
        if (outcome === 'SENT' && i + 1 < limit) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    })();
    try {
      await this.activeProcessing;
    } finally {
      this.activeProcessing = null;
    }
    return processed;
  }
}
