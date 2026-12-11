import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Optional,
  Post,
  Put,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  AI_PLAN_PRESETS,
  TenantAiPolicyService,
} from '../ai/tenant-ai-policy.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AlertingService } from './alerting.service';
import { AuditLogService } from './audit-log.service';
import {
  getCorrelationId,
  redactSensitive,
  StructuredLoggerService,
} from './structured-logger.service';

const ALLOWED_TELEMETRY_ROLES = [
  'SUPER_ADMIN',
  'ADMIN_HEAD',
  'ACADEMIC_MANAGER',
];

export interface ClientErrorReportDto {
  message?: string;
  digest?: string;
  path?: string;
  component?: string;
}

@Controller('api/portals/telemetry')
export class TelemetryController {
  constructor(
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly alerting?: AlertingService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly tenantPolicy?: TenantAiPolicyService,
  ) {}

  @Post('client-error')
  async reportClientError(
    @Req() req: any,
    @Body() body: ClientErrorReportDto,
  ): Promise<{ status: 'logged'; requestId: string }> {
    const rawHeaderId = req?.headers?.['x-request-id'];
    const headerRequestId = Array.isArray(rawHeaderId)
      ? rawHeaderId[0]
      : rawHeaderId;
    const requestId =
      req?.requestId ||
      getCorrelationId() ||
      (typeof headerRequestId === 'string' && headerRequestId.trim()
        ? headerRequestId.trim()
        : undefined) ||
      randomUUID();

    const payload = body && typeof body === 'object' ? body : {};
    const rawMessage =
      typeof payload.message === 'string'
        ? payload.message
        : payload.message !== undefined && payload.message !== null
          ? JSON.stringify(redactSensitive(payload.message))
          : 'Unknown UI error';

    const sanitized = redactSensitive({
      message: rawMessage.trim().slice(0, 1000) || 'Unknown UI error',
      digest:
        typeof payload.digest === 'string' && payload.digest.trim()
          ? payload.digest.trim().slice(0, 200)
          : undefined,
      path:
        typeof payload.path === 'string' && payload.path.trim()
          ? payload.path.trim().slice(0, 500)
          : undefined,
      component:
        typeof payload.component === 'string' && payload.component.trim()
          ? payload.component.trim().slice(0, 200)
          : undefined,
    }) as {
      message: string;
      digest?: string;
      path?: string;
      component?: string;
    };

    this.logger?.error(
      `Client error reported: ${sanitized.message}`,
      {
        requestId,
        digest: sanitized.digest ?? null,
        path: sanitized.path ?? null,
        component: sanitized.component ?? null,
      },
      'TelemetryController',
    );

    try {
      await this.alerting?.emitAlert({
        severity: 'WARN',
        code: 'CLIENT_ERROR',
        source: sanitized.path || sanitized.component || 'web-portal',
        message: sanitized.message,
        requestId,
        metadata: {
          ...(sanitized.digest ? { digest: sanitized.digest } : {}),
          ...(sanitized.path ? { path: sanitized.path } : {}),
          ...(sanitized.component ? { component: sanitized.component } : {}),
        },
      });
    } catch {
      // Never fail client error telemetry ingestion if alert emission throws
    }

    return { status: 'logged', requestId };
  }

  @UseGuards(JwtAuthGuard)
  @Get('alerts-audit')
  async getAlertsAudit(
    @Req() req: any,
    @Query('tenantId') requestedTenantId?: string,
  ) {
    const role = String(req?.user?.role || '').toUpperCase();
    if (!ALLOWED_TELEMETRY_ROLES.includes(role)) {
      throw new ForbiddenException(
        'Insufficient permissions to access telemetry alerts and audit logs.',
      );
    }

    const tenantScope =
      (typeof requestedTenantId === 'string' && requestedTenantId.trim()) ||
      req?.user?.tenantId ||
      req?.user?.campusId ||
      undefined;

    const alerts = this.alerting?.getRecentAlerts(50) || [];
    const auditLogs = (await this.auditLog?.listRecent(tenantScope, 50)) || [];

    return {
      status: 'success',
      data: {
        alerts,
        auditLogs,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get('tenant-policies')
  async getTenantPolicies(
    @Req() req: any,
    @Query('tenantId') requestedTenantId?: string,
  ) {
    const role = String(req?.user?.role || '').toUpperCase();
    if (!ALLOWED_TELEMETRY_ROLES.includes(role)) {
      throw new ForbiddenException(
        'Insufficient permissions to view tenant AI policies.',
      );
    }

    const cleanTenantId =
      typeof requestedTenantId === 'string' && requestedTenantId.trim()
        ? requestedTenantId.trim()
        : undefined;

    let policies = (await this.tenantPolicy?.listPolicies()) || [];
    if (cleanTenantId) {
      const matched = policies.filter((p) => p.tenantId === cleanTenantId);
      if (matched.length > 0) {
        policies = matched;
      } else if (this.tenantPolicy) {
        const budget = await this.tenantPolicy.checkBudgetAndLimits(cleanTenantId);
        policies = [
          {
            ...budget.policy,
            monthlySpentInr: budget.monthlySpentInr,
            monthlySpendUsd: 0,
          },
        ];
      }
    }

    return {
      status: 'success',
      data: {
        policies,
        presets: AI_PLAN_PRESETS,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Put('tenant-policies')
  async upsertTenantPolicy(
    @Req() req: any,
    @Body() body: any,
    @Query('tenantId') queryTenantId?: string,
  ) {
    const role = String(req?.user?.role || '').toUpperCase();
    if (!ALLOWED_TELEMETRY_ROLES.includes(role)) {
      throw new ForbiddenException(
        'Insufficient permissions to update tenant AI policies.',
      );
    }

    if (!this.tenantPolicy) {
      throw new ServiceUnavailableException(
        'TenantAiPolicyService is unavailable.',
      );
    }

    const tenantId = String(body?.tenantId || queryTenantId || '').trim();
    if (!tenantId) {
      throw new BadRequestException('tenantId is required.');
    }

    const updated = await this.tenantPolicy.upsertPolicy(
      tenantId,
      {
        planTier: body?.planTier,
        monthlyBudgetInr: body?.monthlyBudgetInr,
        dailyCallLimit: body?.dailyCallLimit,
        tpmLimit: body?.tpmLimit,
        allowedTiers: body?.allowedTiers,
        hardStopEnabled: body?.hardStopEnabled,
      },
      {
        userId: req?.user?.sub || req?.user?.userId || req?.user?.id || null,
        role,
        tenantId: req?.user?.tenantId || req?.user?.campusId || null,
        requestId: req?.requestId || getCorrelationId() || null,
      },
    );

    return {
      status: 'success',
      data: updated,
    };
  }
}
