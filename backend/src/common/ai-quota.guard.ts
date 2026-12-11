import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { TenantAiPolicyService } from '../ai/tenant-ai-policy.service';
import { RedisService } from './redis.service';
import { StructuredLoggerService } from './structured-logger.service';

const DAILY_QUOTA_TTL_SECONDS = 86_400;
const DEFAULT_USER_DAILY_LIMIT = 100;
const DEFAULT_TENANT_DAILY_LIMIT = 2000;

const TPM_QUOTA_TTL_SECONDS = 60;
const DEFAULT_USER_TPM_LIMIT = 12_000;
const DEFAULT_TENANT_TPM_LIMIT = 100_000;
const TPM_OUTPUT_BUFFER_TOKENS = 250;
const MAX_BODY_SCAN_DEPTH = 5;

interface MemoryCounterEntry {
  count: number;
  bucket: string;
}

type QuotaBackend = 'redis' | 'memory';

function readPositiveEnvInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function resolveEffectiveQuota(
  userCount: number,
  userLimit: number,
  tenantCount: number,
  tenantLimit: number,
): {
  userExceeded: boolean;
  tenantExceeded: boolean;
  effectiveLimit: number;
  effectiveRemaining: number;
} {
  const userExceeded = userCount > userLimit;
  const tenantExceeded = tenantCount > tenantLimit;

  const userRemaining = Math.max(0, userLimit - userCount);
  const tenantRemaining = Math.max(0, tenantLimit - tenantCount);

  let effectiveLimit: number;
  let effectiveRemaining: number;

  if (tenantExceeded && !userExceeded) {
    effectiveLimit = tenantLimit;
    effectiveRemaining = 0;
  } else if (userExceeded) {
    effectiveLimit = userLimit;
    effectiveRemaining = 0;
  } else if (tenantRemaining < userRemaining) {
    effectiveLimit = tenantLimit;
    effectiveRemaining = tenantRemaining;
  } else {
    effectiveLimit = userLimit;
    effectiveRemaining = userRemaining;
  }

  return {
    userExceeded,
    tenantExceeded,
    effectiveLimit,
    effectiveRemaining,
  };
}

function countInputChars(
  value: unknown,
  depth: number,
  seen: WeakSet<object>,
): number {
  if (value === null || value === undefined || depth > MAX_BODY_SCAN_DEPTH) {
    return 0;
  }
  if (typeof value === 'string') {
    return value.length;
  }
  if (typeof value !== 'object') {
    return 0;
  }
  if (Buffer.isBuffer(value)) {
    return value.length;
  }
  if (seen.has(value)) {
    return 0;
  }
  seen.add(value);

  let total = 0;
  if (Array.isArray(value)) {
    for (const item of value) {
      total += countInputChars(item, depth + 1, seen);
    }
    return total;
  }

  for (const prop of Object.values(value)) {
    total += countInputChars(prop, depth + 1, seen);
  }
  return total;
}

function extractSingleFileSize(file: any): number {
  if (!file || typeof file !== 'object') return 0;
  if (typeof file.size === 'number' && Number.isFinite(file.size) && file.size > 0) {
    return Math.floor(file.size);
  }
  if (Buffer.isBuffer(file.buffer)) {
    return file.buffer.length;
  }
  return 0;
}

@Injectable()
export class AiQuotaGuard implements CanActivate {
  private readonly memoryCounters = new Map<string, MemoryCounterEntry>();
  private readonly memoryTpmCounters = new Map<string, MemoryCounterEntry>();

  constructor(
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly tenantPolicy?: TenantAiPolicyService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const tenantId = this.resolveTenantId(req);
    const userId = this.resolveUserId(req);

    const budgetCheck = this.tenantPolicy
      ? await this.tenantPolicy.checkBudgetAndLimits(tenantId)
      : undefined;

    if (budgetCheck && typeof res?.setHeader === 'function') {
      res.setHeader(
        'X-AI-Monthly-Budget-INR',
        String(budgetCheck.monthlyBudgetInr),
      );
      res.setHeader(
        'X-AI-Monthly-Spent-INR',
        String(budgetCheck.monthlySpentInr),
      );
    }

    if (
      budgetCheck &&
      budgetCheck.policy.hardStopEnabled &&
      !budgetCheck.allowed
    ) {
      this.logger?.warn(
        'Monthly AI budget hard-stop exceeded',
        {
          tenantId,
          userId,
          planTier: budgetCheck.policy.planTier,
          monthlySpentInr: budgetCheck.monthlySpentInr,
          monthlyBudgetInr: budgetCheck.monthlyBudgetInr,
          reason: budgetCheck.reason,
        },
        'AiQuotaGuard',
      );
      throw new HttpException(
        budgetCheck.reason ||
          'Monthly AI budget exceeded. Please contact your administrator.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const userLimit = readPositiveEnvInt(
      'AI_DAILY_USER_LIMIT',
      DEFAULT_USER_DAILY_LIMIT,
    );
    const tenantLimit =
      budgetCheck?.policy?.dailyCallLimit &&
      budgetCheck.policy.dailyCallLimit > 0
        ? budgetCheck.policy.dailyCallLimit
        : readPositiveEnvInt(
            'AI_DAILY_TENANT_LIMIT',
            DEFAULT_TENANT_DAILY_LIMIT,
          );

    const day = new Date().toISOString().slice(0, 10);

    const userKey = `aiq:u:${tenantId}:${userId}:${day}`;
    const tenantKey = `aiq:t:${tenantId}:${day}`;

    const [userCounter, tenantCounter] = await Promise.all([
      this.incrementCounter(userKey, day),
      this.incrementCounter(tenantKey, day),
    ]);

    const backend: QuotaBackend =
      userCounter.backend === 'redis' && tenantCounter.backend === 'redis'
        ? 'redis'
        : 'memory';

    const dailyQuota = resolveEffectiveQuota(
      userCounter.count,
      userLimit,
      tenantCounter.count,
      tenantLimit,
    );

    if (typeof res?.setHeader === 'function') {
      res.setHeader('X-AI-Quota-Limit', String(dailyQuota.effectiveLimit));
      res.setHeader(
        'X-AI-Quota-Remaining',
        String(dailyQuota.effectiveRemaining),
      );
      res.setHeader('X-AI-Quota-Backend', backend);
    }

    if (dailyQuota.userExceeded || dailyQuota.tenantExceeded) {
      this.logger?.warn(
        'Daily AI quota exceeded',
        {
          tenantId,
          userId,
          day,
          userCount: userCounter.count,
          userLimit,
          tenantCount: tenantCounter.count,
          tenantLimit,
          backend,
          exceededScope: dailyQuota.userExceeded ? 'user' : 'tenant',
        },
        'AiQuotaGuard',
      );
      throw new HttpException(
        'Daily AI quota exceeded. Please try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const userTpmLimit = readPositiveEnvInt(
      'AI_TPM_USER_LIMIT',
      DEFAULT_USER_TPM_LIMIT,
    );
    const tenantTpmLimit =
      budgetCheck?.policy?.tpmLimit && budgetCheck.policy.tpmLimit > 0
        ? budgetCheck.policy.tpmLimit
        : readPositiveEnvInt(
            'AI_TPM_TENANT_LIMIT',
            DEFAULT_TENANT_TPM_LIMIT,
          );

    const estimatedTokens = this.estimateRequestTokens(req);
    const minuteBucket = String(Math.floor(Date.now() / 60_000));
    const userTpmKey = `aitpm:u:${tenantId}:${userId}:${minuteBucket}`;
    const tenantTpmKey = `aitpm:t:${tenantId}:${minuteBucket}`;

    const [userTpm, tenantTpm] = await Promise.all([
      this.incrementTpmCounter(userTpmKey, estimatedTokens, minuteBucket),
      this.incrementTpmCounter(tenantTpmKey, estimatedTokens, minuteBucket),
    ]);

    const tpmBackend: QuotaBackend =
      userTpm.backend === 'redis' && tenantTpm.backend === 'redis'
        ? 'redis'
        : 'memory';

    const tpmQuota = resolveEffectiveQuota(
      userTpm.count,
      userTpmLimit,
      tenantTpm.count,
      tenantTpmLimit,
    );

    if (typeof res?.setHeader === 'function') {
      res.setHeader('X-AI-TPM-Limit', String(tpmQuota.effectiveLimit));
      res.setHeader('X-AI-TPM-Remaining', String(tpmQuota.effectiveRemaining));
    }

    if (tpmQuota.userExceeded || tpmQuota.tenantExceeded) {
      this.logger?.warn(
        'AI TPM quota exceeded',
        {
          tenantId,
          userId,
          minuteBucket,
          estimatedTokens,
          userTokens: userTpm.count,
          userTpmLimit,
          tenantTokens: tenantTpm.count,
          tenantTpmLimit,
          backend: tpmBackend,
          exceededScope: tpmQuota.userExceeded ? 'user' : 'tenant',
        },
        'AiQuotaGuard',
      );
      throw new HttpException(
        'AI token rate limit exceeded. Please try again in a minute.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private estimateRequestTokens(req: any): number {
    let chars = countInputChars(req?.body, 0, new WeakSet<object>());
    chars += extractSingleFileSize(req?.file);

    if (Array.isArray(req?.files)) {
      for (const f of req.files) {
        chars += extractSingleFileSize(f);
      }
    } else if (req?.files && typeof req.files === 'object') {
      for (const group of Object.values(req.files)) {
        if (Array.isArray(group)) {
          for (const f of group) {
            chars += extractSingleFileSize(f);
          }
        }
      }
    }

    return Math.ceil(chars / 4) + TPM_OUTPUT_BUFFER_TOKENS;
  }

  private resolveTenantId(req: any): string {
    const raw =
      req?.user?.tenantId ??
      req?.user?.campusId ??
      req?.tenantId ??
      'public';
    return String(raw || 'public');
  }

  private resolveUserId(req: any): string {
    const raw =
      req?.user?.sub ??
      req?.user?.id ??
      req?.user?.userId ??
      req?.ip ??
      'anonymous';
    return String(raw || 'anonymous');
  }

  private async incrementCounter(
    key: string,
    day: string,
  ): Promise<{ count: number; backend: QuotaBackend }> {
    if (typeof this.redisService?.incrementWithTtl === 'function') {
      try {
        const redisCount = await this.redisService.incrementWithTtl(
          key,
          DAILY_QUOTA_TTL_SECONDS,
        );
        if (typeof redisCount === 'number' && Number.isFinite(redisCount)) {
          return { count: redisCount, backend: 'redis' };
        }
      } catch {
        // Fall back to in-memory counter when Redis is unavailable or errors.
      }
    }

    return {
      count: this.incrementMemoryBucket(this.memoryCounters, key, day, 1),
      backend: 'memory',
    };
  }

  private async incrementTpmCounter(
    key: string,
    delta: number,
    minuteBucket: string,
  ): Promise<{ count: number; backend: QuotaBackend }> {
    if (typeof this.redisService?.incrementByWithTtl === 'function') {
      try {
        const redisCount = await this.redisService.incrementByWithTtl(
          key,
          delta,
          TPM_QUOTA_TTL_SECONDS,
        );
        if (typeof redisCount === 'number' && Number.isFinite(redisCount)) {
          return { count: redisCount, backend: 'redis' };
        }
      } catch {
        // Fall back to in-memory counter when Redis is unavailable or errors.
      }
    }

    return {
      count: this.incrementMemoryBucket(
        this.memoryTpmCounters,
        key,
        minuteBucket,
        delta,
      ),
      backend: 'memory',
    };
  }

  private incrementMemoryBucket(
    store: Map<string, MemoryCounterEntry>,
    key: string,
    bucket: string,
    delta: number,
  ): number {
    let entry = store.get(key);
    if (!entry || entry.bucket !== bucket) {
      entry = { count: 0, bucket };
      store.set(key, entry);
    }

    entry.count += delta;

    if (store.size > 10_000) {
      for (const [k, v] of store.entries()) {
        if (v.bucket !== bucket) {
          store.delete(k);
        }
      }
    }

    return entry.count;
  }
}
