import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AuditLogService } from '../common/audit-log.service';
import { RedisService } from '../common/redis.service';
import { ResilienceService } from '../common/resilience.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { AiFinOpsService } from './ai-finops.service';
import { AiGatewayService } from './ai-gateway.service';
import {
  AI_PLAN_PRESETS,
  TenantAiPolicyService,
} from './tenant-ai-policy.service';

function createMockContext(opts: {
  tenantId?: string;
  userId?: string;
  body?: any;
} = {}) {
  const headersSent: Record<string, string> = {};
  const req = {
    ip: '127.0.0.1',
    tenantId: opts.tenantId,
    body: opts.body,
    user: {
      sub: opts.userId ?? 'stu-1',
      tenantId: opts.tenantId ?? 'school-1',
    },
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
  return { context, headersSent, res };
}

describe('Sprint 5: TenantAiPolicyService, Monthly ₹ Hard-Stop & Tier RBAC', () => {
  const originalEnv = { ...process.env };
  let loggerMock: {
    log: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.USD_TO_INR;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.AI_DAILY_USER_LIMIT;
    delete process.env.AI_DAILY_TENANT_LIMIT;
    delete process.env.AI_TPM_USER_LIMIT;
    delete process.env.AI_TPM_TENANT_LIMIT;

    loggerMock = {
      log: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('AiFinOpsService.getMonthlySpendUsd()', () => {
    it('queries current UTC month sum from ai_usage_ledger when DB is available', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-15T10:00:00.000Z'));

      const prismaMock = {
        $executeRawUnsafe: vi.fn().mockResolvedValue(1),
        $queryRawUnsafe: vi.fn().mockResolvedValue([{ total_usd: 12.3456 }]),
      };
      const finOps = new AiFinOpsService(
        prismaMock as unknown as PrismaService,
        loggerMock as unknown as StructuredLoggerService,
      );

      const spend = await finOps.getMonthlySpendUsd('school-db');

      expect(spend).toBe(12.3456);
      expect(prismaMock.$executeRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS ai_usage_ledger'),
      );
      expect(prismaMock.$queryRawUnsafe).toHaveBeenCalledTimes(1);
      const [sql, tenantArg, startArg, endArg] =
        prismaMock.$queryRawUnsafe.mock.calls[0];
      expect(sql).toContain('SUM(estimated_cost_usd)');
      expect(tenantArg).toBe('school-db');
      expect((startArg as Date).toISOString()).toBe('2026-12-01T00:00:00.000Z');
      expect((endArg as Date).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    });

    it('falls back to in-memory ring buffer filtered by tenantId & current UTC month when DB fails or is absent', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-20T09:00:00.000Z'));

      const finOps = new AiFinOpsService(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );

      // Previous month entry (Nov 2026) — should be excluded in Dec 2026
      finOps.recordUsage({
        provider: 'openai',
        model: 'gpt-4o-mini',
        operation: 'llm',
        tenantId: 'school-mem',
        inputTokens: 1_000_000,
        outputTokens: 0,
        latencyMs: 100,
        status: 'success',
      });

      vi.setSystemTime(new Date('2026-12-11T12:00:00.000Z'));

      // Current month entry for target tenant ($0.15)
      finOps.recordUsage({
        provider: 'openai',
        model: 'gpt-4o-mini',
        operation: 'llm',
        tenantId: 'school-mem',
        inputTokens: 1_000_000,
        outputTokens: 0,
        latencyMs: 120,
        status: 'success',
      });

      // Current month entry for different tenant — must be isolated
      finOps.recordUsage({
        provider: 'openai',
        model: 'gpt-4o-mini',
        operation: 'llm',
        tenantId: 'other-school',
        inputTokens: 2_000_000,
        outputTokens: 0,
        latencyMs: 120,
        status: 'success',
      });

      const spend = await finOps.getMonthlySpendUsd('school-mem');
      expect(spend).toBe(0.15);

      // Also verify fallback when DB query throws
      const brokenPrisma = {
        $executeRawUnsafe: vi.fn().mockResolvedValue(1),
        $queryRawUnsafe: vi.fn().mockRejectedValue(new Error('DB offline')),
      };
      const finOpsWithBrokenDb = new AiFinOpsService(
        brokenPrisma as unknown as PrismaService,
        loggerMock as unknown as StructuredLoggerService,
      );
      finOpsWithBrokenDb.recordUsage({
        provider: 'openai',
        model: 'gpt-4o-mini',
        operation: 'llm',
        tenantId: 'school-fallback',
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        latencyMs: 90,
        status: 'success',
      });
      await expect(
        finOpsWithBrokenDb.getMonthlySpendUsd('school-fallback'),
      ).resolves.toBe(0.75);
    });
  });

  describe('Plan presets, Redis cache, lazy DDL & AuditLogService', () => {
    it('returns STANDARD preset defaults for unconfigured tenants', async () => {
      const policyService = new TenantAiPolicyService();
      const policy = await policyService.getPolicy('school-default');

      expect(policy).toMatchObject({
        tenantId: 'school-default',
        planTier: 'STANDARD',
        monthlyBudgetInr: AI_PLAN_PRESETS.STANDARD.monthlyBudgetInr, // 5000
        dailyCallLimit: AI_PLAN_PRESETS.STANDARD.dailyCallLimit, // 2000
        tpmLimit: AI_PLAN_PRESETS.STANDARD.tpmLimit, // 100000
        allowedTiers: ['fast', 'balanced'],
        hardStopEnabled: true,
      });
      expect(policy.monthlyBudgetInr).toBe(5000);
      expect(policy.dailyCallLimit).toBe(2000);
      expect(policy.tpmLimit).toBe(100_000);
    });

    it('applies FREE & ENTERPRISE presets, persists via lazy DDL, caches in Redis (60s), and records TENANT_AI_POLICY_UPDATED audit log', async () => {
      const prismaMock = {
        $executeRawUnsafe: vi.fn().mockResolvedValue(1),
        $queryRawUnsafe: vi.fn().mockResolvedValue([]),
      };
      const redisMock = {
        get: vi.fn().mockResolvedValue(null),
        set: vi.fn().mockResolvedValue(undefined),
      };
      const finOps = new AiFinOpsService(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );
      const auditLog = new AuditLogService(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );
      const auditSpy = vi.spyOn(auditLog, 'record');

      const policyService = new TenantAiPolicyService(
        prismaMock as unknown as PrismaService,
        redisMock as unknown as RedisService,
        finOps,
        auditLog,
        loggerMock as unknown as StructuredLoggerService,
      );

      const freePolicy = await policyService.upsertPolicy(
        'school-free',
        { planTier: 'FREE' },
        { userId: 'super-1', role: 'SUPER_ADMIN', requestId: 'req-101' },
      );
      expect(freePolicy).toMatchObject({
        tenantId: 'school-free',
        planTier: 'FREE',
        monthlyBudgetInr: 500,
        dailyCallLimit: 200,
        tpmLimit: 40_000,
        allowedTiers: ['fast'],
        hardStopEnabled: true,
        updatedBy: 'super-1',
      });

      const entPolicy = await policyService.upsertPolicy(
        'school-ent',
        { planTier: 'ENTERPRISE' },
        'super-2',
      );
      expect(entPolicy).toMatchObject({
        tenantId: 'school-ent',
        planTier: 'ENTERPRISE',
        monthlyBudgetInr: 50_000,
        dailyCallLimit: 20_000,
        tpmLimit: 500_000,
        allowedTiers: ['fast', 'balanced', 'pro'],
      });

      // Lazy DDL ran once + 2 upsert INSERTs
      expect(prismaMock.$executeRawUnsafe).toHaveBeenCalledTimes(3);
      expect(prismaMock.$executeRawUnsafe.mock.calls[0][0]).toContain(
        'CREATE TABLE IF NOT EXISTS tenant_ai_policies',
      );
      expect(prismaMock.$executeRawUnsafe.mock.calls[1][0]).toContain(
        'INSERT INTO tenant_ai_policies',
      );

      // Redis cached with 60s TTL
      expect(redisMock.set).toHaveBeenCalledWith(
        'tenant:ai_policy:school-free',
        expect.any(String),
        60,
      );
      expect(redisMock.set).toHaveBeenCalledWith(
        'tenant:ai_policy:school-ent',
        expect.any(String),
        60,
      );

      // Audit log recorded TENANT_AI_POLICY_UPDATED
      expect(auditSpy).toHaveBeenCalledTimes(2);
      expect(auditSpy).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          tenantId: 'school-free',
          actorUserId: 'super-1',
          actorRole: 'SUPER_ADMIN',
          action: 'TENANT_AI_POLICY_UPDATED',
          resourceType: 'tenant_ai_policy',
          resourceId: 'school-free',
          requestId: 'req-101',
          metadata: expect.objectContaining({
            previousPlanTier: 'STANDARD',
            planTier: 'FREE',
            monthlyBudgetInr: 500,
          }),
        }),
      );

      const recentAudits = await auditLog.listRecent('school-free', 10);
      expect(recentAudits).toHaveLength(1);
      expect(recentAudits[0].action).toBe('TENANT_AI_POLICY_UPDATED');
    });

    it('reads cached policy from Redis and lists policies with live monthlySpentInr', async () => {
      const redisCached = JSON.stringify({
        tenantId: 'school-cached',
        planTier: 'FREE',
        monthlyBudgetInr: 500,
        dailyCallLimit: 200,
        tpmLimit: 40_000,
        allowedTiers: ['fast'],
        hardStopEnabled: true,
        updatedAt: '2026-12-11T00:00:00.000Z',
      });
      const redisMock = {
        get: vi.fn().mockResolvedValueOnce(redisCached),
        set: vi.fn().mockResolvedValue(undefined),
      };
      const finOps = new AiFinOpsService();
      vi.spyOn(finOps, 'getMonthlySpendUsd').mockResolvedValue(2); // 2 * 84.5 = 169 INR

      const policyService = new TenantAiPolicyService(
        undefined,
        redisMock as unknown as RedisService,
        finOps,
      );

      const fetched = await policyService.getPolicy('school-cached');
      expect(fetched.planTier).toBe('FREE');
      expect(redisMock.get).toHaveBeenCalledWith(
        'tenant:ai_policy:school-cached',
      );

      await policyService.upsertPolicy('school-listed', {
        planTier: 'STANDARD',
      });
      const listed = await policyService.listPolicies();
      const entry = listed.find((p) => p.tenantId === 'school-listed');
      expect(entry).toBeDefined();
      expect(entry?.monthlySpentInr).toBe(169);
      expect(entry?.monthlyBudgetInr).toBe(5000);
    });
  });

  describe('Monthly ₹ spend hard-stop & AiQuotaGuard integration', () => {
    it('allows requests under ₹ budget and sets X-AI-Monthly-Budget-INR and X-AI-Monthly-Spent-INR headers', async () => {
      process.env.USD_TO_INR = '84.5';
      const finOps = new AiFinOpsService();
      vi.spyOn(finOps, 'getMonthlySpendUsd').mockResolvedValue(1); // ₹84.50

      const policyService = new TenantAiPolicyService(
        undefined,
        undefined,
        finOps,
      );
      await policyService.upsertPolicy('school-ok', { planTier: 'FREE' }); // ₹500 budget

      const guard = new AiQuotaGuard(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
        policyService,
      );
      const { context, headersSent } = createMockContext({
        tenantId: 'school-ok',
        userId: 'stu-ok',
      });

      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(headersSent['X-AI-Monthly-Budget-INR']).toBe('500');
      expect(headersSent['X-AI-Monthly-Spent-INR']).toBe('84.5');
    });

    it('throws 429 when monthly ₹ spend meets or exceeds budget with hardStopEnabled: true', async () => {
      process.env.USD_TO_INR = '84.5';
      const finOps = new AiFinOpsService();
      vi.spyOn(finOps, 'getMonthlySpendUsd').mockResolvedValue(6); // 6 * 84.5 = ₹507 > ₹500

      const policyService = new TenantAiPolicyService(
        undefined,
        undefined,
        finOps,
      );
      await policyService.upsertPolicy('school-over', {
        planTier: 'FREE',
        hardStopEnabled: true,
      });

      const budgetResult = await policyService.checkBudgetAndLimits('school-over');
      expect(budgetResult.allowed).toBe(false);
      expect(budgetResult.monthlySpentInr).toBe(507);
      expect(budgetResult.monthlyBudgetInr).toBe(500);
      expect(budgetResult.reason).toContain('Monthly AI budget');

      const guard = new AiQuotaGuard(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
        policyService,
      );
      const { context, headersSent } = createMockContext({
        tenantId: 'school-over',
        userId: 'stu-over',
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
      expect(headersSent['X-AI-Monthly-Budget-INR']).toBe('500');
      expect(headersSent['X-AI-Monthly-Spent-INR']).toBe('507');
    });

    it('does not hard-stop when hardStopEnabled is false even if monthly ₹ spend exceeds budget', async () => {
      const finOps = new AiFinOpsService();
      vi.spyOn(finOps, 'getMonthlySpendUsd').mockResolvedValue(10); // ₹845 > ₹500

      const policyService = new TenantAiPolicyService(
        undefined,
        undefined,
        finOps,
      );
      await policyService.upsertPolicy('school-soft', {
        planTier: 'FREE',
        hardStopEnabled: false,
      });

      const guard = new AiQuotaGuard(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
        policyService,
      );
      const { context, headersSent } = createMockContext({
        tenantId: 'school-soft',
        userId: 'stu-soft',
      });

      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(headersSent['X-AI-Monthly-Budget-INR']).toBe('500');
      expect(headersSent['X-AI-Monthly-Spent-INR']).toBe('845');
    });

    it('applies dynamic policy.dailyCallLimit and policy.tpmLimit in AiQuotaGuard', async () => {
      const finOps = new AiFinOpsService();
      vi.spyOn(finOps, 'getMonthlySpendUsd').mockResolvedValue(0);

      const policyService = new TenantAiPolicyService(
        undefined,
        undefined,
        finOps,
      );
      // Set tight custom tenant limits: 2 calls/day, 600 TPM
      await policyService.upsertPolicy('school-dyn', {
        planTier: 'FREE',
        dailyCallLimit: 2,
        tpmLimit: 600,
      });

      const guard = new AiQuotaGuard(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
        policyService,
      );

      // Call 1 (260 tokens) — passes
      const c1 = createMockContext({
        tenantId: 'school-dyn',
        userId: 'u-1',
        body: { q: 'hi' },
      });
      await expect(guard.canActivate(c1.context)).resolves.toBe(true);
      expect(c1.headersSent['X-AI-Quota-Limit']).toBe('2');
      expect(c1.headersSent['X-AI-Quota-Remaining']).toBe('1');
      expect(c1.headersSent['X-AI-TPM-Limit']).toBe('600');

      // Call 2 from another user in same tenant — passes (tenant count = 2/2)
      const c2 = createMockContext({
        tenantId: 'school-dyn',
        userId: 'u-2',
        body: { q: 'hi' },
      });
      await expect(guard.canActivate(c2.context)).resolves.toBe(true);
      expect(c2.headersSent['X-AI-Quota-Remaining']).toBe('0');

      // Call 3 exceeds dynamic tenant dailyCallLimit = 2
      const c3 = createMockContext({
        tenantId: 'school-dyn',
        userId: 'u-3',
        body: { q: 'hi' },
      });
      await expect(guard.canActivate(c3.context)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });

      // Now test dynamic tpmLimit enforcement on a fresh tenant
      await policyService.upsertPolicy('school-tpm', {
        planTier: 'FREE',
        dailyCallLimit: 100,
        tpmLimit: 500,
      });
      // 1200 chars -> 300 + 250 = 550 tokens > tpmLimit 500
      const bigReq = createMockContext({
        tenantId: 'school-tpm',
        userId: 'u-big',
        body: { prompt: 'x'.repeat(1200) },
      });
      await expect(guard.canActivate(bigReq.context)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });
      expect(bigReq.headersSent['X-AI-TPM-Limit']).toBe('500');
      expect(bigReq.headersSent['X-AI-TPM-Remaining']).toBe('0');
    });
  });

  describe('Model tier enforcement & AiGatewayService downgrade', () => {
    it('resolveAllowedTier downgrades disallowed tiers cleanly per plan', async () => {
      const policyService = new TenantAiPolicyService();
      await policyService.upsertPolicy('school-free', { planTier: 'FREE' });
      await policyService.upsertPolicy('school-std', { planTier: 'STANDARD' });
      await policyService.upsertPolicy('school-ent', {
        planTier: 'ENTERPRISE',
      });

      await expect(
        policyService.resolveAllowedTier('school-free', 'pro'),
      ).resolves.toBe('fast');
      await expect(
        policyService.resolveAllowedTier('school-free', 'balanced'),
      ).resolves.toBe('fast');
      await expect(
        policyService.resolveAllowedTier('school-free', 'fast'),
      ).resolves.toBe('fast');

      await expect(
        policyService.resolveAllowedTier('school-std', 'pro'),
      ).resolves.toBe('balanced');
      await expect(
        policyService.resolveAllowedTier('school-std', 'balanced'),
      ).resolves.toBe('balanced');

      await expect(
        policyService.resolveAllowedTier('school-ent', 'pro'),
      ).resolves.toBe('pro');
    });

    it('AiGatewayService.generateText downgrades disallowed pro request on FREE & STANDARD schools', async () => {
      process.env.GEMINI_API_KEY = 'gem-test-key';

      const policyService = new TenantAiPolicyService(
        undefined,
        undefined,
        undefined,
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );
      await policyService.upsertPolicy('school-free', { planTier: 'FREE' });
      await policyService.upsertPolicy('school-std', { planTier: 'STANDARD' });
      await policyService.upsertPolicy('school-ent', {
        planTier: 'ENTERPRISE',
      });

      const resilience = new ResilienceService(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );
      const finOps = new AiFinOpsService();
      const gateway = new AiGatewayService(
        resilience,
        finOps,
        loggerMock as unknown as StructuredLoggerService,
        undefined,
        policyService,
      );

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Fast reply' }] } }],
              usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Balanced reply' }] } }],
              usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 10 },
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Pro reply' }] } }],
              usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 15 },
            }),
            { status: 200 },
          ),
        );

      // FREE school requesting 'pro' -> downgraded to 'fast' -> gemini-2.0-flash-lite
      const freeRes = await gateway.generateText('Essay review', undefined, {
        tenantId: 'school-free',
        tier: 'pro',
      });
      expect(freeRes.model).toBe('gemini-2.0-flash-lite');
      expect(String(fetchSpy.mock.calls[0][0])).toContain(
        '/models/gemini-2.0-flash-lite:generateContent',
      );

      // STANDARD school requesting 'pro' -> downgraded to 'balanced' -> gemini-2.5-flash
      const stdRes = await gateway.generateText('Essay review', undefined, {
        tenantId: 'school-std',
        tier: 'pro',
      });
      expect(stdRes.model).toBe('gemini-2.5-flash');
      expect(String(fetchSpy.mock.calls[1][0])).toContain(
        '/models/gemini-2.5-flash:generateContent',
      );

      // ENTERPRISE school requesting 'pro' -> allowed 'pro' -> gemini-2.5-pro
      const entRes = await gateway.generateText('Essay review', undefined, {
        tenantId: 'school-ent',
        tier: 'pro',
      });
      expect(entRes.model).toBe('gemini-2.5-pro');
      expect(String(fetchSpy.mock.calls[2][0])).toContain(
        '/models/gemini-2.5-pro:generateContent',
      );
    });
  });
});
