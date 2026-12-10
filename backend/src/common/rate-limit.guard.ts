import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { RedisService } from './redis.service';
import { StructuredLoggerService } from './structured-logger.service';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

type RateLimitTier = 'ai' | 'auth' | 'upload' | 'standard';

interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  resetAtMs: number;
}

function readPositiveEnvInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, RateLimitBucket>();

  constructor(
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly jwtService?: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    if (req.path?.startsWith('/health')) return true;

    const reqPath = (req.path || req.originalUrl || req.url || '').split('?')[0];
    if (reqPath.startsWith('/health')) return true;

    const tier = this.resolveTier(reqPath);
    const windowMs = readPositiveEnvInt('RATE_LIMIT_WINDOW_MS', 60_000);
    const maxRequests = this.getTierLimit(tier);

    const { tenantId, userIdOrIp } = this.resolveIdentity(req);
    const key = `rl:${tier}:${tenantId}:${userIdOrIp}`;

    let result: RateLimitResult | null = null;
    let backend: 'redis' | 'memory' = 'memory';

    if (this.redisService) {
      try {
        const redisResult = await this.redisService.checkSlidingWindowRateLimit(
          key,
          windowMs,
          maxRequests,
        );
        if (redisResult) {
          result = redisResult;
          backend = 'redis';
        }
      } catch {
        result = null;
      }
    }

    if (!result) {
      result = this.checkMemoryBucket(key, windowMs, maxRequests);
      backend = 'memory';
    }

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(result.resetAtMs / 1000)));
    res.setHeader('X-RateLimit-Backend', backend);

    if (!result.allowed) {
      this.logger?.warn(
        'Rate limit exceeded',
        {
          tier,
          key,
          count: result.count,
          limit: maxRequests,
          backend,
          path: reqPath,
        },
        'RateLimitGuard',
      );
      throw new HttpException(
        'Too many requests, please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  /**
   * Resolves tenant and user/IP identity for rate-limit bucketing.
   * Because APP_GUARD executes before route-level JwtAuthGuard, req.user may not
   * be populated yet; verify Bearer tokens cryptographically and fall back to
   * client IP if verification fails or JwtService is unavailable.
   */
  private resolveIdentity(req: any): { tenantId: string; userIdOrIp: string } {
    let user = req.user;

    if (!user) {
      const authHeader = req.headers?.authorization;
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        if (token && this.jwtService) {
          try {
            const verified = this.jwtService.verify(token);
            if (verified && typeof verified === 'object') {
              user = verified;
            }
          } catch {
            // Never trust unverified JWT claims; fall back to client IP.
          }
        }
      }
    }

    const ip = this.extractClientIp(req);
    const tenantId = user?.tenantId || user?.campusId || 'public';
    const userIdOrIp = user?.sub || user?.id || ip;
    return { tenantId, userIdOrIp };
  }

  private extractClientIp(req: any): string {
    const forwardedFor = req.headers?.['x-forwarded-for'];
    const rawForwarded = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : forwardedFor;
    const firstHop =
      typeof rawForwarded === 'string'
        ? rawForwarded.split(',')[0]?.trim()
        : '';
    if (firstHop) return firstHop;

    const realIp = req.headers?.['x-real-ip'];
    const rawRealIp = Array.isArray(realIp) ? realIp[0] : realIp;
    if (typeof rawRealIp === 'string' && rawRealIp.trim()) {
      return rawRealIp.trim();
    }

    return req.ip || req.socket?.remoteAddress || 'unknown';
  }

  private resolveTier(path: string): RateLimitTier {
    if (
      path.includes('/speaking-match') ||
      path.includes('/speaking/') ||
      path.endsWith('/speaking')
    ) {
      return 'ai';
    }
    if (path.includes('/auth/login')) {
      return 'auth';
    }
    if (path.includes('/upload')) {
      return 'upload';
    }
    return 'standard';
  }

  private getTierLimit(tier: RateLimitTier): number {
    switch (tier) {
      case 'ai':
        return readPositiveEnvInt('RATE_LIMIT_AI_MAX', 30);
      case 'auth':
        return readPositiveEnvInt('RATE_LIMIT_AUTH_MAX', 20);
      case 'upload':
        return readPositiveEnvInt('RATE_LIMIT_UPLOAD_MAX', 30);
      case 'standard':
      default:
        return readPositiveEnvInt('RATE_LIMIT_MAX', 120);
    }
  }

  private checkMemoryBucket(
    key: string,
    windowMs: number,
    maxRequests: number,
  ): RateLimitResult {
    const now = Date.now();
    let bucket = this.buckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      this.buckets.set(key, bucket);
    }

    bucket.count += 1;

    // Periodic cleanup to prevent unbounded memory growth
    if (this.buckets.size > 10_000) {
      for (const [k, b] of this.buckets.entries()) {
        if (now >= b.resetAt) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: bucket.count <= maxRequests,
      count: bucket.count,
      remaining: Math.max(0, maxRequests - bucket.count),
      resetAtMs: bucket.resetAt,
    };
  }
}
