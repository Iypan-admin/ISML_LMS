-- Non-destructive, idempotent migration for durable queues & live-classroom persistence tables

CREATE TABLE IF NOT EXISTS "BulkDispatchTasks" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT,
  "batchRef" TEXT NOT NULL,
  "totalRecipients" INTEGER NOT NULL DEFAULT 0,
  "processedCount" INTEGER NOT NULL DEFAULT 0,
  "successCount" INTEGER NOT NULL DEFAULT 0,
  "failedCount" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "startedAt" TEXT,
  "completedAt" TEXT,
  "recipients" JSONB NOT NULL DEFAULT '[]',
  "logs" JSONB NOT NULL DEFAULT '[]',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "BulkDispatchTasks_tenantId_idx" ON "BulkDispatchTasks" ("tenantId");
CREATE INDEX IF NOT EXISTS "BulkDispatchTasks_status_idx" ON "BulkDispatchTasks" ("status");

CREATE TABLE IF NOT EXISTS "LiveClassWaitingRoom" (
  "id" TEXT PRIMARY KEY,
  "classId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "studentName" TEXT NOT NULL,
  "rollNo" TEXT,
  "collegeName" TEXT,
  "status" TEXT NOT NULL DEFAULT 'WAITING',
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE("classId", "studentId")
);
CREATE INDEX IF NOT EXISTS "LiveClassWaitingRoom_classId_status_idx" ON "LiveClassWaitingRoom" ("classId", "status");

CREATE TABLE IF NOT EXISTS "EmailJobs" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT,
  "recipient" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "html" TEXT NOT NULL,
  "emailType" TEXT NOT NULL DEFAULT 'TRANSACTIONAL',
  "idempotencyKey" TEXT UNIQUE,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  "maxRetries" INTEGER NOT NULL DEFAULT 5,
  "nextRetryAt" TIMESTAMP(3),
  "lastError" TEXT,
  "lockedAt" TIMESTAMP(3),
  "processingStartedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "EmailJobs_status_nextRetryAt_idx" ON "EmailJobs" ("status", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "EmailJobs_lockedAt_idx" ON "EmailJobs" ("lockedAt");
CREATE INDEX IF NOT EXISTS "EmailJobs_tenantId_idx" ON "EmailJobs" ("tenantId");

CREATE TABLE IF NOT EXISTS "LiveClassActiveStates" (
  "classId" TEXT PRIMARY KEY,
  "sharedContent" JSONB,
  "messages" JSONB NOT NULL DEFAULT '[]',
  "permissions" JSONB NOT NULL DEFAULT '{"allowStudentMic":false,"allowStudentVideo":false}',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
