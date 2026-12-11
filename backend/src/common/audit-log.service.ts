import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  getCorrelationId,
  redactSensitive,
  StructuredLoggerService,
} from './structured-logger.service';
import { getTenantContext } from './tenant-context';

export interface AuditLogInput {
  id?: string;
  tenantId?: string | null;
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType?: string | null;
  resourceId?: string | null;
  requestId?: string | null;
  metadata?: Record<string, any> | null;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string | null;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  requestId: string | null;
  metadata: Record<string, any> | null;
  createdAt: string;
}

const MAX_AUDIT_RING_SIZE = 300;

@Injectable()
export class AuditLogService {
  private readonly ringBuffer: AuditLogEntry[] = [];
  private tableReady = false;
  private tableInitPromise: Promise<boolean> | null = null;

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  async record(entry: AuditLogInput): Promise<AuditLogEntry> {
    const tenantCtx = getTenantContext();
    const now = new Date();
    const sanitizedMetadata =
      entry.metadata !== undefined && entry.metadata !== null
        ? (redactSensitive(entry.metadata) as Record<string, any>)
        : null;

    const record: AuditLogEntry = {
      id: entry.id || `audit-${randomUUID()}`,
      tenantId: entry.tenantId !== undefined ? entry.tenantId : (tenantCtx?.tenantId ?? null),
      actorUserId:
        entry.actorUserId !== undefined
          ? entry.actorUserId
          : (tenantCtx?.userId ?? null),
      actorRole:
        entry.actorRole !== undefined ? entry.actorRole : (tenantCtx?.role ?? null),
      action: entry.action,
      resourceType: entry.resourceType ?? null,
      resourceId: entry.resourceId ?? null,
      requestId:
        entry.requestId !== undefined
          ? entry.requestId
          : (getCorrelationId() ?? null),
      metadata: sanitizedMetadata,
      createdAt: now.toISOString(),
    };

    this.pushToRingBuffer(record);
    this.logger?.log(
      `[AUDIT:${record.action}]`,
      {
        auditId: record.id,
        tenantId: record.tenantId,
        actorUserId: record.actorUserId,
        actorRole: record.actorRole,
        action: record.action,
        resourceType: record.resourceType,
        resourceId: record.resourceId,
        requestId: record.requestId,
        metadata: record.metadata,
      },
      'AuditLogService',
    );

    if (await this.ensureTable()) {
      try {
        await (this.prisma as any).$executeRawUnsafe(
          `INSERT INTO system_audit_logs (
            id, tenant_id, actor_user_id, actor_role, action,
            resource_type, resource_id, request_id, metadata, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
          record.id,
          record.tenantId,
          record.actorUserId,
          record.actorRole,
          record.action,
          record.resourceType,
          record.resourceId,
          record.requestId,
          record.metadata ? JSON.stringify(record.metadata) : null,
          now,
        );
      } catch (err: any) {
        this.logger?.warn(
          `AuditLogService DB insert failed, retained in memory ring: ${err?.message || String(err)}`,
          { auditId: record.id, action: record.action },
          'AuditLogService',
        );
      }
    }

    return { ...record };
  }

  async listRecent(tenantId?: string, limit = 50): Promise<AuditLogEntry[]> {
    if (!Number.isFinite(limit) || limit <= 0) {
      return [];
    }
    const safeLimit = Math.min(Math.floor(limit), MAX_AUDIT_RING_SIZE);

    if (await this.ensureTable()) {
      try {
        const rows: any[] = tenantId
          ? await (this.prisma as any).$queryRawUnsafe(
              `SELECT id, tenant_id, actor_user_id, actor_role, action,
                      resource_type, resource_id, request_id, metadata, created_at
               FROM system_audit_logs
               WHERE tenant_id = $1
               ORDER BY created_at DESC
               LIMIT $2`,
              tenantId,
              safeLimit,
            )
          : await (this.prisma as any).$queryRawUnsafe(
              `SELECT id, tenant_id, actor_user_id, actor_role, action,
                      resource_type, resource_id, request_id, metadata, created_at
               FROM system_audit_logs
               ORDER BY created_at DESC
               LIMIT $1`,
              safeLimit,
            );

        return rows.map((row) => this.mapRow(row));
      } catch (err: any) {
        this.logger?.warn(
          `AuditLogService DB query failed, falling back to memory ring: ${err?.message || String(err)}`,
          { tenantId: tenantId ?? null },
          'AuditLogService',
        );
      }
    }

    return this.ringBuffer
      .filter((entry) => (tenantId ? entry.tenantId === tenantId : true))
      .slice(0, safeLimit)
      .map((entry) => ({ ...entry }));
  }

  private pushToRingBuffer(entry: AuditLogEntry): void {
    this.ringBuffer.unshift(entry);
    if (this.ringBuffer.length > MAX_AUDIT_RING_SIZE) {
      this.ringBuffer.length = MAX_AUDIT_RING_SIZE;
    }
  }

  private canUseDatabase(): boolean {
    if (!this.prisma) {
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
          await (this.prisma as any).$executeRawUnsafe(
            `CREATE TABLE IF NOT EXISTS system_audit_logs (
              id TEXT PRIMARY KEY,
              tenant_id TEXT,
              actor_user_id TEXT,
              actor_role TEXT,
              action TEXT NOT NULL,
              resource_type TEXT,
              resource_id TEXT,
              request_id TEXT,
              metadata JSONB,
              created_at TIMESTAMPTZ DEFAULT NOW()
            )`,
          );
          this.tableReady = true;
          return true;
        } catch (err: any) {
          this.logger?.warn(
            `AuditLogService table DDL failed, using memory ring fallback: ${err?.message || String(err)}`,
            undefined,
            'AuditLogService',
          );
          return false;
        } finally {
          this.tableInitPromise = null;
        }
      })();
    }
    return this.tableInitPromise;
  }

  private mapRow(row: any): AuditLogEntry {
    let parsedMetadata: Record<string, any> | null = null;
    if (typeof row.metadata === 'string') {
      try {
        parsedMetadata = JSON.parse(row.metadata);
      } catch {
        parsedMetadata = null;
      }
    } else if (row.metadata && typeof row.metadata === 'object') {
      parsedMetadata = row.metadata;
    }

    let createdAtIso: string;
    if (row.created_at instanceof Date) {
      createdAtIso = row.created_at.toISOString();
    } else if (row.created_at) {
      const parsed = new Date(row.created_at);
      createdAtIso = Number.isNaN(parsed.getTime())
        ? String(row.created_at)
        : parsed.toISOString();
    } else {
      createdAtIso = new Date().toISOString();
    }

    return {
      id: String(row.id),
      tenantId: row.tenant_id ?? null,
      actorUserId: row.actor_user_id ?? null,
      actorRole: row.actor_role ?? null,
      action: String(row.action),
      resourceType: row.resource_type ?? null,
      resourceId: row.resource_id ?? null,
      requestId: row.request_id ?? null,
      metadata: parsedMetadata,
      createdAt: createdAtIso,
    };
  }
}
