import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { AuditLogService } from '../common/audit-log.service';
import { RedisService } from '../common/redis.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { AiFinOpsService } from './ai-finops.service';
import type { AiModelTier } from './ai-gateway.service';

export type AiPlanTier = 'FREE' | 'STANDARD' | 'ENTERPRISE';

export interface AiPlanPreset {
  planTier: AiPlanTier;
  monthlyBudgetInr: number;
  dailyCallLimit: number;
  tpmLimit: number;
  allowedTiers: AiModelTier[];
}

export const AI_PLAN_PRESETS: Record<AiPlanTier, AiPlanPreset> = {
  FREE: {
    planTier: 'FREE',
    monthlyBudgetInr: 500,
    dailyCallLimit: 200,
    tpmLimit: 40_000,
    allowedTiers: ['fast'],
  },
  STANDARD: {
    planTier: 'STANDARD',
    monthlyBudgetInr: 5_000,
    dailyCallLimit: 2_000,
    tpmLimit: 100_000,
    allowedTiers: ['fast', 'balanced'],
  },
  ENTERPRISE: {
    planTier: 'ENTERPRISE',
    monthlyBudgetInr: 50_000,
    dailyCallLimit: 20_000,
    tpmLimit: 500_000,
    allowedTiers: ['fast', 'balanced', 'pro'],
  },
};

export interface TenantAiPolicy {
  tenantId: string;
  planTier: AiPlanTier;
  monthlyBudgetInr: number;
  dailyCallLimit: number;
  tpmLimit: number;
  allowedTiers: AiModelTier[];
  hardStopEnabled: boolean;
  updatedAt: string;
  updatedBy?: string | null;
}

export interface TenantAiPolicySummary extends TenantAiPolicy {
  monthlySpentInr: number;
  monthlySpendUsd: number;
  institutionName?: string;
  institutionCode?: string;
}

export interface UpsertTenantAiPolicyInput {
  planTier?: AiPlanTier | string;
  monthlyBudgetInr?: number;
  dailyCallLimit?: number;
  tpmLimit?: number;
  allowedTiers?: AiModelTier[];
  hardStopEnabled?: boolean;
}

export interface PolicyUpdateActor {
  userId?: string | null;
  role?: string | null;
  tenantId?: string | null;
  requestId?: string | null;
}

export interface BudgetCheckResult {
  allowed: boolean;
  reason?: string;
  monthlySpentInr: number;
  monthlyBudgetInr: number;
  policy: TenantAiPolicy;
}

const POLICY_CACHE_TTL_SECONDS = 60;
const POLICY_CACHE_TTL_MS = 60_000;
const DEFAULT_USD_TO_INR = 84.5;
const VALID_MODEL_TIERS: AiModelTier[] = ['fast', 'balanced', 'pro'];
const TIER_DOWNGRADE_ORDER: AiModelTier[] = ['pro', 'balanced', 'fast'];

@Injectable()
export class TenantAiPolicyService {
  private readonly memoryPolicies = new Map<string, TenantAiPolicy>();
  private readonly memoryCache = new Map<
    string,
    { policy: TenantAiPolicy; expiresAt: number }
  >();
  private tableEnsured = false;
  private ensureTablePromise: Promise<boolean> | null = null;

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly finOps?: AiFinOpsService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  async getPolicy(tenantId: string): Promise<TenantAiPolicy> {
    const cleanTenantId = this.normalizeTenantId(tenantId);
    const cacheKey = this.cacheKey(cleanTenantId);

    const cachedMem = this.memoryCache.get(cacheKey);
    if (cachedMem && cachedMem.expiresAt > Date.now()) {
      return this.clonePolicy(cachedMem.policy);
    }

    if (typeof this.redisService?.get === 'function') {
      try {
        const raw = await this.redisService.get(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw) as TenantAiPolicy;
          if (parsed && parsed.tenantId) {
            const normalized = this.normalizePolicyRecord(parsed, cleanTenantId);
            this.setMemoryCache(cacheKey, normalized);
            return this.clonePolicy(normalized);
          }
        }
      } catch {
        // Fall through to DB / in-memory store
      }
    }

    if (
      await this.ensureTable() &&
      typeof (this.prisma as any).$queryRawUnsafe === 'function'
    ) {
      try {
        const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
          `SELECT tenant_id, plan_tier, monthly_budget_inr, daily_call_limit,
                  tpm_limit, allowed_tiers, hard_stop_enabled, updated_by, updated_at
           FROM tenant_ai_policies
           WHERE tenant_id = $1
           LIMIT 1`,
          cleanTenantId,
        );
        if (Array.isArray(rows) && rows[0]) {
          const policy = this.mapRowToPolicy(rows[0]);
          this.memoryPolicies.set(cleanTenantId, policy);
          await this.writePolicyCache(cacheKey, policy);
          return this.clonePolicy(policy);
        }
      } catch (err: any) {
        this.logger?.warn(
          'Failed to load tenant AI policy from DB, using fallback',
          { error: err?.message || String(err), tenantId: cleanTenantId },
          'TenantAiPolicyService',
        );
      }
    }

    const stored = this.memoryPolicies.get(cleanTenantId);
    if (stored) {
      await this.writePolicyCache(cacheKey, stored);
      return this.clonePolicy(stored);
    }

    const defaultPolicy = this.buildDefaultPolicy(cleanTenantId);
    await this.writePolicyCache(cacheKey, defaultPolicy);
    return this.clonePolicy(defaultPolicy);
  }

  async listPolicies(): Promise<TenantAiPolicySummary[]> {
    const policyMap = new Map<string, TenantAiPolicy>();

    for (const [key, value] of this.memoryPolicies.entries()) {
      policyMap.set(key, this.clonePolicy(value));
    }

    if (
      (await this.ensureTable()) &&
      typeof (this.prisma as any).$queryRawUnsafe === 'function'
    ) {
      try {
        const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
          `SELECT tenant_id, plan_tier, monthly_budget_inr, daily_call_limit,
                  tpm_limit, allowed_tiers, hard_stop_enabled, updated_by, updated_at
           FROM tenant_ai_policies
           ORDER BY updated_at DESC`,
        );
        if (Array.isArray(rows)) {
          for (const row of rows) {
            const mapped = this.mapRowToPolicy(row);
            policyMap.set(mapped.tenantId, mapped);
            this.memoryPolicies.set(mapped.tenantId, mapped);
          }
        }
      } catch (err: any) {
        this.logger?.warn(
          'Failed to list tenant AI policies from DB, using memory store',
          { error: err?.message || String(err) },
          'TenantAiPolicyService',
        );
      }
    }

    const institutionMeta = new Map<string, { name?: string; code?: string }>();
    if (
      this.canUseDatabase() &&
      typeof (this.prisma as any)?.institutions?.findMany === 'function'
    ) {
      try {
        const institutions: Array<{ id: string; name?: string; code?: string }> =
          await (this.prisma as any).institutions.findMany({
            select: { id: true, name: true, code: true },
          });
        if (Array.isArray(institutions)) {
          for (const inst of institutions) {
            if (!inst?.id) continue;
            institutionMeta.set(inst.id, {
              name: inst.name,
              code: inst.code,
            });
            if (!policyMap.has(inst.id)) {
              policyMap.set(inst.id, this.buildDefaultPolicy(inst.id));
            }
          }
        }
      } catch {
        // Optional enrichment from Institutions table
      }
    }

    const usdToInr = this.getUsdToInrRate();
    const results: TenantAiPolicySummary[] = [];
    for (const policy of policyMap.values()) {
      const monthlySpendUsd =
        (await this.finOps?.getMonthlySpendUsd(policy.tenantId)) ?? 0;
      const monthlySpentInr = Number((monthlySpendUsd * usdToInr).toFixed(2));
      const meta = institutionMeta.get(policy.tenantId);
      results.push({
        ...this.clonePolicy(policy),
        monthlySpendUsd,
        monthlySpentInr,
        ...(meta?.name ? { institutionName: meta.name } : {}),
        ...(meta?.code ? { institutionCode: meta.code } : {}),
      });
    }

    return results;
  }

  async upsertPolicy(
    tenantId: string,
    input: UpsertTenantAiPolicyInput,
    actor?: string | PolicyUpdateActor,
  ): Promise<TenantAiPolicy> {
    const cleanTenantId = String(tenantId || '').trim();
    if (!cleanTenantId) {
      throw new BadRequestException('tenantId is required');
    }

    const normalizedTier =
      input.planTier !== undefined
        ? this.normalizePlanTier(input.planTier)
        : undefined;
    if (input.planTier !== undefined && !normalizedTier) {
      throw new BadRequestException(
        `Invalid planTier "${String(input.planTier)}". Expected FREE, STANDARD, or ENTERPRISE.`,
      );
    }

    const previous = await this.getPolicy(cleanTenantId);
    const resolvedPlanTier: AiPlanTier = normalizedTier ?? previous.planTier;
    const base = normalizedTier ? AI_PLAN_PRESETS[normalizedTier] : previous;

    const monthlyBudgetInr =
      input.monthlyBudgetInr !== undefined
        ? this.validateNonNegativeNumber(
            input.monthlyBudgetInr,
            'monthlyBudgetInr',
          )
        : base.monthlyBudgetInr;

    const dailyCallLimit =
      input.dailyCallLimit !== undefined
        ? this.validatePositiveInt(input.dailyCallLimit, 'dailyCallLimit')
        : base.dailyCallLimit;

    const tpmLimit =
      input.tpmLimit !== undefined
        ? this.validatePositiveInt(input.tpmLimit, 'tpmLimit')
        : base.tpmLimit;

    const allowedTiers =
      input.allowedTiers !== undefined
        ? this.normalizeAllowedTiers(input.allowedTiers, base.allowedTiers)
        : [...base.allowedTiers];

    const hardStopEnabled =
      input.hardStopEnabled !== undefined
        ? Boolean(input.hardStopEnabled)
        : previous.hardStopEnabled;

    const actorInfo = this.resolveActor(actor);
    const updatedAt = new Date().toISOString();

    const nextPolicy: TenantAiPolicy = {
      tenantId: cleanTenantId,
      planTier: resolvedPlanTier,
      monthlyBudgetInr,
      dailyCallLimit,
      tpmLimit,
      allowedTiers,
      hardStopEnabled,
      updatedAt,
      updatedBy: actorInfo.userId,
    };

    this.memoryPolicies.set(cleanTenantId, this.clonePolicy(nextPolicy));

    if (await this.ensureTable()) {
      try {
        await (this.prisma as any).$executeRawUnsafe(
          `INSERT INTO tenant_ai_policies (
            tenant_id, plan_tier, monthly_budget_inr, daily_call_limit,
            tpm_limit, allowed_tiers, hard_stop_enabled, updated_by, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
          ON CONFLICT (tenant_id) DO UPDATE SET
            plan_tier = EXCLUDED.plan_tier,
            monthly_budget_inr = EXCLUDED.monthly_budget_inr,
            daily_call_limit = EXCLUDED.daily_call_limit,
            tpm_limit = EXCLUDED.tpm_limit,
            allowed_tiers = EXCLUDED.allowed_tiers,
            hard_stop_enabled = EXCLUDED.hard_stop_enabled,
            updated_by = EXCLUDED.updated_by,
            updated_at = EXCLUDED.updated_at`,
          nextPolicy.tenantId,
          nextPolicy.planTier,
          nextPolicy.monthlyBudgetInr,
          nextPolicy.dailyCallLimit,
          nextPolicy.tpmLimit,
          JSON.stringify(nextPolicy.allowedTiers),
          nextPolicy.hardStopEnabled,
          nextPolicy.updatedBy ?? null,
          new Date(nextPolicy.updatedAt),
        );
      } catch (err: any) {
        this.logger?.warn(
          'Failed to persist tenant AI policy to DB, retained in memory',
          { error: err?.message || String(err), tenantId: cleanTenantId },
          'TenantAiPolicyService',
        );
      }
    }

    await this.writePolicyCache(this.cacheKey(cleanTenantId), nextPolicy);

    try {
      await this.auditLog?.record({
        tenantId: cleanTenantId,
        actorUserId: actorInfo.userId,
        actorRole: actorInfo.role,
        action: 'TENANT_AI_POLICY_UPDATED',
        resourceType: 'tenant_ai_policy',
        resourceId: cleanTenantId,
        requestId: actorInfo.requestId,
        metadata: {
          previousPlanTier: previous.planTier,
          planTier: nextPolicy.planTier,
          previousMonthlyBudgetInr: previous.monthlyBudgetInr,
          monthlyBudgetInr: nextPolicy.monthlyBudgetInr,
          dailyCallLimit: nextPolicy.dailyCallLimit,
          tpmLimit: nextPolicy.tpmLimit,
          allowedTiers: nextPolicy.allowedTiers,
          hardStopEnabled: nextPolicy.hardStopEnabled,
        },
      });
    } catch {
      // Audit logging must not block policy updates
    }

    return this.clonePolicy(nextPolicy);
  }

  async resolveAllowedTier(
    tenantId: string,
    requestedTier?: AiModelTier,
  ): Promise<AiModelTier> {
    const policy = await this.getPolicy(tenantId);
    const desired: AiModelTier =
      requestedTier && VALID_MODEL_TIERS.includes(requestedTier)
        ? requestedTier
        : 'balanced';

    if (policy.allowedTiers.includes(desired)) {
      return desired;
    }

    const desiredIdx = TIER_DOWNGRADE_ORDER.indexOf(desired);
    for (let i = desiredIdx + 1; i < TIER_DOWNGRADE_ORDER.length; i++) {
      const candidate = TIER_DOWNGRADE_ORDER[i];
      if (policy.allowedTiers.includes(candidate)) {
        this.logger?.log(
          'Downgrading AI model tier based on tenant plan policy',
          {
            tenantId: policy.tenantId,
            planTier: policy.planTier,
            requestedTier: desired,
            effectiveTier: candidate,
          },
          'TenantAiPolicyService',
        );
        return candidate;
      }
    }

    const fallback = policy.allowedTiers[0] ?? 'fast';
    this.logger?.log(
      'Falling back AI model tier based on tenant plan policy',
      {
        tenantId: policy.tenantId,
        planTier: policy.planTier,
        requestedTier: desired,
        effectiveTier: fallback,
      },
      'TenantAiPolicyService',
    );
    return fallback;
  }

  async checkBudgetAndLimits(tenantId: string): Promise<BudgetCheckResult> {
    const cleanTenantId = this.normalizeTenantId(tenantId);
    const policy = await this.getPolicy(cleanTenantId);
    const monthlySpendUsd =
      (await this.finOps?.getMonthlySpendUsd(cleanTenantId)) ?? 0;
    const usdToInr = this.getUsdToInrRate();
    const monthlySpentInr = Number((monthlySpendUsd * usdToInr).toFixed(2));
    const monthlyBudgetInr = policy.monthlyBudgetInr;

    const allowed =
      monthlyBudgetInr > 0 ? monthlySpentInr < monthlyBudgetInr : false;

    if (!allowed) {
      return {
        allowed: false,
        reason: `Monthly AI budget of ₹${monthlyBudgetInr} exceeded for tenant "${cleanTenantId}" (spent ₹${monthlySpentInr}).`,
        monthlySpentInr,
        monthlyBudgetInr,
        policy,
      };
    }

    return {
      allowed: true,
      monthlySpentInr,
      monthlyBudgetInr,
      policy,
    };
  }

  private getUsdToInrRate(): number {
    const parsed = Number(process.env.USD_TO_INR || DEFAULT_USD_TO_INR);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_USD_TO_INR;
  }

  private normalizeTenantId(tenantId?: string): string {
    return String(tenantId || 'public').trim() || 'public';
  }

  private cacheKey(tenantId: string): string {
    return `tenant:ai_policy:${tenantId}`;
  }

  private buildDefaultPolicy(tenantId: string): TenantAiPolicy {
    const preset = AI_PLAN_PRESETS.STANDARD;
    return {
      tenantId,
      planTier: preset.planTier,
      monthlyBudgetInr: preset.monthlyBudgetInr,
      dailyCallLimit: preset.dailyCallLimit,
      tpmLimit: preset.tpmLimit,
      allowedTiers: [...preset.allowedTiers],
      hardStopEnabled: true,
      updatedAt: new Date(0).toISOString(),
      updatedBy: null,
    };
  }

  private clonePolicy(policy: TenantAiPolicy): TenantAiPolicy {
    return {
      ...policy,
      allowedTiers: [...policy.allowedTiers],
    };
  }

  private setMemoryCache(cacheKey: string, policy: TenantAiPolicy): void {
    this.memoryCache.set(cacheKey, {
      policy: this.clonePolicy(policy),
      expiresAt: Date.now() + POLICY_CACHE_TTL_MS,
    });
  }

  private async writePolicyCache(
    cacheKey: string,
    policy: TenantAiPolicy,
  ): Promise<void> {
    this.setMemoryCache(cacheKey, policy);
    if (typeof this.redisService?.set === 'function') {
      try {
        await this.redisService.set(
          cacheKey,
          JSON.stringify(policy),
          POLICY_CACHE_TTL_SECONDS,
        );
      } catch {
        // Ignore Redis cache write failures
      }
    }
  }

  private normalizePlanTier(raw: unknown): AiPlanTier | undefined {
    const upper = String(raw || '')
      .trim()
      .toUpperCase();
    if (upper === 'FREE' || upper === 'STANDARD' || upper === 'ENTERPRISE') {
      return upper;
    }
    return undefined;
  }

  private normalizeAllowedTiers(
    raw: unknown,
    fallback: AiModelTier[],
  ): AiModelTier[] {
    let items: unknown[] = [];
    if (Array.isArray(raw)) {
      items = raw;
    } else if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
    }
    const filtered = items.filter((item): item is AiModelTier =>
      VALID_MODEL_TIERS.includes(item as AiModelTier),
    );
    const deduped = Array.from(new Set(filtered));
    return deduped.length > 0 ? deduped : [...fallback];
  }

  private validateNonNegativeNumber(value: unknown, field: string): number {
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) {
      throw new BadRequestException(`${field} must be a non-negative number`);
    }
    return Number(num.toFixed(2));
  }

  private validatePositiveInt(value: unknown, field: string): number {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) {
      throw new BadRequestException(`${field} must be a positive integer`);
    }
    return Math.floor(num);
  }

  private resolveActor(actor?: string | PolicyUpdateActor): {
    userId: string | null;
    role: string | null;
    requestId: string | null;
  } {
    if (!actor) {
      return { userId: null, role: null, requestId: null };
    }
    if (typeof actor === 'string') {
      return { userId: actor, role: null, requestId: null };
    }
    return {
      userId: actor.userId ?? null,
      role: actor.role ?? null,
      requestId: actor.requestId ?? null,
    };
  }

  private normalizePolicyRecord(
    raw: Partial<TenantAiPolicy>,
    tenantId: string,
  ): TenantAiPolicy {
    const tier = this.normalizePlanTier(raw.planTier) ?? 'STANDARD';
    const preset = AI_PLAN_PRESETS[tier];
    return {
      tenantId: String(raw.tenantId || tenantId),
      planTier: tier,
      monthlyBudgetInr:
        typeof raw.monthlyBudgetInr === 'number' &&
        Number.isFinite(raw.monthlyBudgetInr)
          ? raw.monthlyBudgetInr
          : preset.monthlyBudgetInr,
      dailyCallLimit:
        typeof raw.dailyCallLimit === 'number' &&
        Number.isFinite(raw.dailyCallLimit) &&
        raw.dailyCallLimit > 0
          ? Math.floor(raw.dailyCallLimit)
          : preset.dailyCallLimit,
      tpmLimit:
        typeof raw.tpmLimit === 'number' &&
        Number.isFinite(raw.tpmLimit) &&
        raw.tpmLimit > 0
          ? Math.floor(raw.tpmLimit)
          : preset.tpmLimit,
      allowedTiers: this.normalizeAllowedTiers(
        raw.allowedTiers,
        preset.allowedTiers,
      ),
      hardStopEnabled:
        raw.hardStopEnabled !== undefined ? Boolean(raw.hardStopEnabled) : true,
      updatedAt:
        typeof raw.updatedAt === 'string'
          ? raw.updatedAt
          : new Date().toISOString(),
      updatedBy: raw.updatedBy ?? null,
    };
  }

  private mapRowToPolicy(row: any): TenantAiPolicy {
    const tier = this.normalizePlanTier(row.plan_tier) ?? 'STANDARD';
    const preset = AI_PLAN_PRESETS[tier];
    const updatedAt =
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : row.updated_at
          ? new Date(row.updated_at).toISOString()
          : new Date().toISOString();

    return {
      tenantId: String(row.tenant_id),
      planTier: tier,
      monthlyBudgetInr: Number(row.monthly_budget_inr ?? preset.monthlyBudgetInr),
      dailyCallLimit: Number(row.daily_call_limit ?? preset.dailyCallLimit),
      tpmLimit: Number(row.tpm_limit ?? preset.tpmLimit),
      allowedTiers: this.normalizeAllowedTiers(
        row.allowed_tiers,
        preset.allowedTiers,
      ),
      hardStopEnabled:
        row.hard_stop_enabled !== undefined
          ? Boolean(row.hard_stop_enabled)
          : true,
      updatedAt,
      updatedBy: row.updated_by ?? null,
    };
  }

  private canUseDatabase(): boolean {
    if (!this.prisma) {
      return false;
    }
    if (this.prisma instanceof PrismaService && !PrismaService.isConnected) {
      return false;
    }
    return typeof (this.prisma as any).$executeRawUnsafe === 'function';
  }

  private async ensureTable(): Promise<boolean> {
    if (!this.canUseDatabase()) {
      return false;
    }
    if (this.tableEnsured) {
      return true;
    }
    if (!this.ensureTablePromise) {
      this.ensureTablePromise = (async () => {
        try {
          await (this.prisma as any).$executeRawUnsafe(`
            CREATE TABLE IF NOT EXISTS tenant_ai_policies (
              tenant_id TEXT PRIMARY KEY,
              plan_tier TEXT NOT NULL DEFAULT 'STANDARD',
              monthly_budget_inr DOUBLE PRECISION NOT NULL DEFAULT 5000,
              daily_call_limit INTEGER NOT NULL DEFAULT 2000,
              tpm_limit INTEGER NOT NULL DEFAULT 100000,
              allowed_tiers JSONB NOT NULL DEFAULT '["fast","balanced"]'::jsonb,
              hard_stop_enabled BOOLEAN NOT NULL DEFAULT TRUE,
              updated_by TEXT,
              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
          `);
          this.tableEnsured = true;
          return true;
        } catch (err: any) {
          this.logger?.warn(
            'Failed to ensure tenant_ai_policies table, using memory fallback',
            { error: err?.message || String(err) },
            'TenantAiPolicyService',
          );
          return false;
        } finally {
          this.ensureTablePromise = null;
        }
      })();
    }
    return this.ensureTablePromise;
  }
}
