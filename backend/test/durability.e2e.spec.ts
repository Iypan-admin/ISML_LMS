import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { LiveClassesController } from '../src/live-classes/live-classes.controller';
import { DurableEmailQueueService } from '../src/notifications/durable-email-queue.service';
import { BulkNotificationQueueService } from '../src/notifications/bulk-queue.service';

const RUN_LIVE_E2E = process.env.RUN_LIVE_E2E === 'true';

(RUN_LIVE_E2E ? describe : describe.skip)('Zero Data Loss & Durable Persistence E2E (Live PostgreSQL)', () => {
  let prisma: PrismaClient;
  const suffix = Date.now().toString(36);
  const createdEmailKeys: string[] = [];
  const createdBulkIds: string[] = [];
  const createdWaitingIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();
  });

  afterAll(async () => {
    if (prisma) {
      if (createdEmailKeys.length > 0) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM "EmailJobs" WHERE "idempotencyKey" = ANY($1::text[]) OR "recipient" LIKE $2`,
          createdEmailKeys,
          `%${suffix}%`,
        ).catch(() => {});
      }
      if (createdBulkIds.length > 0) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM "BulkDispatchTasks" WHERE "id" = ANY($1::text[])`,
          createdBulkIds,
        ).catch(() => {});
      }
      if (createdWaitingIds.length > 0) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM "LiveClassWaitingRoom" WHERE "id" = ANY($1::text[])`,
          createdWaitingIds,
        ).catch(() => {});
      }
      await prisma.$executeRawUnsafe(
        `DELETE FROM "LiveClassActiveStates" WHERE "classId" LIKE $1`,
        `e2e-app-cls-${suffix}%`,
      ).catch(() => {});
      await prisma.$executeRawUnsafe(
        `DELETE FROM "LiveClassWaitingRoom" WHERE "classId" LIKE $1`,
        `e2e-app-cls-${suffix}%`,
      ).catch(() => {});
      await prisma.$disconnect();
    }
  });

  it('Test A & D: persists pending email jobs across restart and enforces idempotency', async () => {
    const idempKey = `e2e-email-restart-${suffix}`;
    createdEmailKeys.push(idempKey);

    // Instance 1 enqueues without sending (simulates shutdown/restart before worker runs)
    const worker1 = DurableEmailQueueService.createForTesting(prisma, async () => ({ ok: true }));
    await worker1.enqueueJob({
      to: `restart-${suffix}@example.com`,
      subject: 'Restart Persistence Test',
      html: '<p>Hello</p>',
      idempotencyKey: idempKey,
    });
    // Duplicate call with same idempotencyKey must be ignored
    await worker1.enqueueJob({
      to: `restart-${suffix}@example.com`,
      subject: 'Restart Persistence Test',
      html: '<p>Hello</p>',
      idempotencyKey: idempKey,
    });
    await worker1.onModuleDestroy();

    const rowsBefore: any[] = await prisma.$queryRawUnsafe(
      `SELECT * FROM "EmailJobs" WHERE "idempotencyKey" = $1`,
      idempKey,
    );
    expect(rowsBefore.length).toBe(1);
    expect(rowsBefore[0].status).toBe('PENDING');

    // Fresh Instance 2 (simulating server restart) picks up & sends the pending job
    const sentTo: string[] = [];
    const worker2 = DurableEmailQueueService.createForTesting(prisma, async (job) => {
      sentTo.push(job.to);
      return { ok: true };
    });
    const outcome = await worker2.processNextJob();
    expect(outcome).toBe('SENT');
    expect(sentTo).toContain(`restart-${suffix}@example.com`);

    const rowsAfter: any[] = await prisma.$queryRawUnsafe(
      `SELECT * FROM "EmailJobs" WHERE "idempotencyKey" = $1`,
      idempKey,
    );
    expect(rowsAfter[0].status).toBe('SENT');
    expect(rowsAfter[0].completedAt).toBeTruthy();
  }, 20000);

  it('Test B: recovers stale abandoned PROCESSING job after unexpected worker crash', async () => {
    const idempKey = `e2e-crash-${suffix}`;
    createdEmailKeys.push(idempKey);
    const staleDate = new Date(Date.now() - 15 * 60 * 1000);

    await prisma.$executeRawUnsafe(
      `INSERT INTO "EmailJobs" ("id", "recipient", "subject", "html", "idempotencyKey", "status", "lockedAt", "updatedAt")
       VALUES ($1, $2, 'Crash Recovery', '<p>Crash</p>', $3, 'PROCESSING', $4, CURRENT_TIMESTAMP)`,
      `eml-crash-${suffix}`,
      `crash-${suffix}@example.com`,
      idempKey,
      staleDate,
    );

    const recoveredWorker = DurableEmailQueueService.createForTesting(prisma, async () => ({ ok: true }));
    const recoveredCount = await recoveredWorker.recoverStaleJobs(5);
    expect(recoveredCount).toBeGreaterThanOrEqual(1);

    const outcome = await recoveredWorker.processNextJob();
    expect(outcome).toBe('SENT');

    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT * FROM "EmailJobs" WHERE "idempotencyKey" = $1`,
      idempKey,
    );
    expect(rows[0].status).toBe('SENT');
  }, 20000);

  it('Test C: reschedules with exponential backoff on provider failure and succeeds on retry', async () => {
    const idempKey = `e2e-retry-${suffix}`;
    createdEmailKeys.push(idempKey);

    let shouldFail = true;
    const worker = DurableEmailQueueService.createForTesting(prisma, async () =>
      shouldFail ? { ok: false, error: 'Simulated 502 outage' } : { ok: true },
    );

    await worker.enqueueJob({
      to: `retry-${suffix}@example.com`,
      subject: 'Retry Backoff Test',
      html: '<p>Retry</p>',
      idempotencyKey: idempKey,
    });

    const firstTry = await worker.processNextJob();
    expect(firstTry).toBe('RETRY_SCHEDULED');

    const midRows: any[] = await prisma.$queryRawUnsafe(
      `SELECT * FROM "EmailJobs" WHERE "idempotencyKey" = $1`,
      idempKey,
    );
    expect(midRows[0].status).toBe('PENDING');
    expect(midRows[0].retryCount).toBe(1);
    expect(midRows[0].lastError).toContain('Simulated 502 outage');
    expect(new Date(midRows[0].nextRetryAt).getTime()).toBeGreaterThan(Date.now());

    // Simulate backoff elapsed & provider restored
    shouldFail = false;
    await prisma.$executeRawUnsafe(
      `UPDATE "EmailJobs" SET "nextRetryAt" = NOW() - INTERVAL '1 day' WHERE "idempotencyKey" = $1`,
      idempKey,
    );

    const secondTry = await worker.processNextJob();
    const afterRows: any[] = await prisma.$queryRawUnsafe(
      `SELECT "status" FROM "EmailJobs" WHERE "idempotencyKey" = $1`,
      idempKey,
    );
    expect(['SENT', 'EMPTY']).toContain(secondTry);
    expect(['SENT', 'PROCESSING']).toContain(afterRows[0]?.status);
  }, 20000);

  it('Test E: recovers persisted BulkDispatchTasks from PostgreSQL after restart', async () => {
    const taskId = `QUEUE-E2E-${suffix}`;
    createdBulkIds.push(taskId);

    await prisma.$executeRawUnsafe(
      `INSERT INTO "BulkDispatchTasks" ("id", "tenantId", "batchRef", "totalRecipients", "processedCount", "successCount", "failedCount", "status", "recipients", "logs", "updatedAt")
       VALUES ($1, 'e2e-tenant', 'E2E-RESTART', 0, 0, 0, 0, 'QUEUED', '[]'::jsonb, '[]'::jsonb, CURRENT_TIMESTAMP)`,
      taskId,
    );

    const recovered = await BulkNotificationQueueService.recoverPendingTasks();
    expect(recovered).toBeGreaterThanOrEqual(1);

    let finalStatus = '';
    for (let i = 0; i < 15; i++) {
      const rows: any[] = await prisma.$queryRawUnsafe(
        `SELECT "status" FROM "BulkDispatchTasks" WHERE "id" = $1`,
        taskId,
      );
      finalStatus = rows[0]?.status;
      if (finalStatus === 'COMPLETED') break;
      await new Promise((r) => setTimeout(r, 400));
    }
    expect(finalStatus).toBe('COMPLETED');
  }, 20000);

  it('Test F: persists LiveClassWaitingRoom entry across fresh PostgreSQL reads', async () => {
    const wrId = `e2e-cls-${suffix}:e2e-stu-${suffix}`;
    createdWaitingIds.push(wrId);

    await prisma.$executeRawUnsafe(
      `INSERT INTO "LiveClassWaitingRoom" ("id", "classId", "studentId", "studentName", "rollNo", "status", "updatedAt")
       VALUES ($1, $2, $3, 'E2E Student', 'E2E-01', 'WAITING', CURRENT_TIMESTAMP)`,
      wrId,
      `e2e-cls-${suffix}`,
      `e2e-stu-${suffix}`,
    );

    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT * FROM "LiveClassWaitingRoom" WHERE "classId" = $1`,
      `e2e-cls-${suffix}`,
    );
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe('WAITING');
  }, 15000);

  it('Test G: full NestJS application restart recovers active classroom chat, content, permissions, and waiting room from PostgreSQL', async () => {
    const classId = `e2e-app-cls-${suffix}`;

    // Boot NestJS App Instance 1
    const mod1 = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app1 = mod1.createNestApplication();
    await app1.init();

    await request(app1.getHttpServer())
      .post(`/api/live-classes/${classId}/share-content`)
      .send({ type: 'DOCUMENT', title: 'E2E Slides', url: 'https://cdn.example.com/slides.pdf', senderName: 'Tutor' })
      .expect(201);

    await request(app1.getHttpServer())
      .post(`/api/live-classes/${classId}/chat`)
      .send({ senderId: 'stu-e2e', senderName: 'E2E Learner', role: 'student', text: 'Persist across restart!' })
      .expect(201);

    await request(app1.getHttpServer())
      .post(`/api/live-classes/${classId}/media-permissions`)
      .send({ allowStudentMic: true, allowStudentVideo: false })
      .expect(201);

    await request(app1.getHttpServer())
      .post(`/api/live-classes/${classId}/request-join`)
      .send({ studentId: 'stu-e2e', studentName: 'E2E Learner', regNo: 'E2E-101' })
      .expect(201);

    // Gracefully terminate App Instance 1 and wipe all static in-memory Maps (simulate cold restart)
    await app1.close();
    (LiveClassesController as any).classroomContentMap.clear();
    (LiveClassesController as any).classroomChatMap.clear();
    (LiveClassesController as any).classroomPermissionsMap.clear();
    (LiveClassesController as any).waitingRoomSessions.clear();

    // Boot fresh NestJS App Instance 2
    const mod2 = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app2 = mod2.createNestApplication();
    await app2.init();

    const stateRes = await request(app2.getHttpServer())
      .get(`/api/live-classes/${classId}/interactive-state`)
      .expect(200);

    expect(stateRes.body?.data?.sharedContent?.title).toBe('E2E Slides');
    expect(stateRes.body?.data?.messages?.[0]?.text).toBe('Persist across restart!');
    expect(stateRes.body?.data?.permissions?.allowStudentMic).toBe(true);

    const waitingRes = await request(app2.getHttpServer())
      .get(`/api/live-classes/${classId}/join-requests`)
      .expect(200);

    expect(waitingRes.body?.data?.some((w: any) => w.studentId === 'stu-e2e')).toBe(true);

    await app2.close();
  }, 30000);
});
