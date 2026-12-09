import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private readonly windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
  private readonly maxRequests = Number(process.env.RATE_LIMIT_MAX || 120);

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';
    const tenantId = req.user?.tenantId || req.user?.campusId || 'public';
    const key = `${tenantId}:${ip}`;

    const now = Date.now();
    let bucket = this.buckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }

    bucket.count += 1;

    const remaining = Math.max(0, this.maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(this.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > this.maxRequests) {
      throw new HttpException(
        'Too many requests, please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Periodic cleanup to prevent unbounded memory growth
    if (this.buckets.size > 10_000) {
      for (const [k, b] of this.buckets.entries()) {
        if (now >= b.resetAt) {
          this.buckets.delete(k);
        }
      }
    }

    return true;
  }
}
