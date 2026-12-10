import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { RedisService } from './redis.service';
import { StructuredLoggerService } from './structured-logger.service';

const DAILY_QUOTA_TTL_SECONDS = 86_400;
const DEFAULT_USER_DAILY_LIMIT = 100;
const DEFAULT_TENANT_DAILY_LIMIT = 2000;

interface MemoryQuotaEntry {
  count: number;
  day: string;
}

type QuotaBackend = 'redis' | 'memory';

function readPositiveEnvInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

@Injectable()
export class AiQuotaGuard implements CanActivate {
  private readonly memoryCounters = new Map<string, MemoryQuotaEntry>();

  constructor(
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const userLimit = readPositiveEnvInt(
      'AI_DAILY_USER_LIMIT',
      DEFAULT_USER_DAILY_LIMIT,
    );
    const tenantLimit = readPositiveEnvInt(
      'AI_DAILY_TENANT_LIMIT',
      DEFAULT_TENANT_DAILY_LIMIT,
    );

    const tenantId = this.resolveTenantId(req);
    const userId = this.resolveUserId(req);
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

    const userExceeded = userCounter.count > userLimit;
    const tenantExceeded = tenantCounter.count > tenantLimit;

    const userRemaining = Math.max(0, userLimit - userCounter.count);
    const tenantRemaining = Math.max(0, tenantLimit - tenantCounter.count);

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

    if (typeof res?.setHeader === 'function') {
      res.setHeader('X-AI-Quota-Limit', String(effectiveLimit));
      res.setHeader('X-AI-Quota-Remaining', String(effectiveRemaining));
      res.setHeader('X-AI-Quota-Backend', backend);
    }

    if (userExceeded || tenantExceeded) {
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
          exceededScope: userExceeded ? 'user' : 'tenant',
        },
        'AiQuotaGuard',
      );
      throw new HttpException(
        'Daily AI quota exceeded. Please try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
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
    if (this.redisService) {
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
      count: this.incrementMemoryCounter(key, day),
      backend: 'memory',
    };
  }

  private incrementMemoryCounter(key: string, day: string): number {
    let entry = this.memoryCounters.get(key);
    if (!entry || entry.day !== day) {
      entry = { count: 0, day };
      this.memoryCounters.set(key, entry);
    }

    entry.count += 1;

    if (this.memoryCounters.size > 10_000) {
      for (const [k, v] of this.memoryCounters.entries()) {
        if (v.day !== day) {
          this.memoryCounters.delete(k);
        }
      }
    }

    return entry.count;
  }
}
