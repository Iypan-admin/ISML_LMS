import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { Observable, of, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { RedisService } from './redis.service';
import { StructuredLoggerService } from './structured-logger.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const MAX_IDEMPOTENCY_KEY_LENGTH = 128;
const PENDING_LOCK_TTL_SECONDS = 60;
const DEFAULT_IDEMPOTENCY_TTL_SECONDS = 300;
const MEMORY_CLEANUP_THRESHOLD = 1000;

type IdempotencyEntry =
  | { state: 'PENDING' }
  | { state: 'DONE'; statusCode: number; body: any };

interface MemoryIdempotencyRecord {
  entry: IdempotencyEntry;
  expiresAt: number;
}

function readPositiveEnvInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function extractHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string {
  if (!headers) return '';
  const raw = headers[name] ?? headers[name.toLowerCase()];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' ? value.trim() : '';
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly memoryStore = new Map<string, MemoryIdempotencyRecord>();

  constructor(
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<any>> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const method = String(req?.method || '').toUpperCase();
    if (!MUTATING_METHODS.has(method)) {
      return next.handle();
    }

    const idempotencyKey = extractHeader(req?.headers, 'idempotency-key');
    if (
      !idempotencyKey ||
      idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH
    ) {
      return next.handle();
    }

    const user = req?.user;
    const tenantId =
      user?.tenantId ||
      user?.campusId ||
      extractHeader(req?.headers, 'x-tenant-id') ||
      extractHeader(req?.headers, 'x-institution-id') ||
      'public';
    const userId = user?.sub || user?.id || req?.ip || 'anonymous';
    const path =
      (req?.path || req?.originalUrl || req?.url || '/').split('?')[0] || '/';

    const key = `idem:${tenantId}:${userId}:${method}:${path}:${idempotencyKey}`;
    const ttlSeconds = readPositiveEnvInt(
      'IDEMPOTENCY_TTL_SECONDS',
      DEFAULT_IDEMPOTENCY_TTL_SECONDS,
    );

    let usingRedis = false;

    if (this.redisService) {
      let cachedRaw: string | null = null;
      try {
        cachedRaw = await this.redisService.get(key);
      } catch {
        cachedRaw = null;
      }

      if (cachedRaw !== null) {
        const parsed = this.parseEntry(cachedRaw);
        if (parsed?.state === 'PENDING') {
          throw new ConflictException(
            'Request with this Idempotency-Key is already in progress.',
          );
        }
        if (parsed?.state === 'DONE') {
          res?.setHeader?.('X-Idempotency-Replayed', 'true');
          return of(parsed.body);
        }
      }

      let acquired: boolean | null = null;
      try {
        acquired = await this.redisService.setNxEx(
          key,
          JSON.stringify({ state: 'PENDING' } satisfies IdempotencyEntry),
          PENDING_LOCK_TTL_SECONDS,
        );
      } catch {
        acquired = null;
      }

      if (acquired === false) {
        throw new ConflictException(
          'Request with this Idempotency-Key is already in progress.',
        );
      }
      if (acquired === true) {
        usingRedis = true;
      }
    }

    if (!usingRedis) {
      const existing = this.getMemoryEntry(key);
      if (existing?.state === 'PENDING') {
        throw new ConflictException(
          'Request with this Idempotency-Key is already in progress.',
        );
      }
      if (existing?.state === 'DONE') {
        res?.setHeader?.('X-Idempotency-Replayed', 'true');
        return of(existing.body);
      }
      this.setMemoryEntry(key, { state: 'PENDING' }, PENDING_LOCK_TTL_SECONDS);
    }

    return next.handle().pipe(
      tap((body) => {
        const statusCode =
          typeof res?.statusCode === 'number' ? res.statusCode : 200;
        const doneEntry: IdempotencyEntry = {
          state: 'DONE',
          statusCode,
          body,
        };
        this.storeDone(key, doneEntry, ttlSeconds, usingRedis);
      }),
      catchError((err) => {
        this.releaseLock(key, usingRedis);
        return throwError(() => err);
      }),
    );
  }

  private parseEntry(raw: string): IdempotencyEntry | null {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.state === 'PENDING' || parsed.state === 'DONE')) {
        return parsed as IdempotencyEntry;
      }
      return null;
    } catch {
      return null;
    }
  }

  private getMemoryEntry(key: string): IdempotencyEntry | null {
    const record = this.memoryStore.get(key);
    if (!record) return null;
    if (record.expiresAt <= Date.now()) {
      this.memoryStore.delete(key);
      return null;
    }
    return record.entry;
  }

  private setMemoryEntry(
    key: string,
    entry: IdempotencyEntry,
    ttlSeconds: number,
  ): void {
    if (this.memoryStore.size > MEMORY_CLEANUP_THRESHOLD) {
      const now = Date.now();
      for (const [k, v] of this.memoryStore.entries()) {
        if (v.expiresAt <= now) {
          this.memoryStore.delete(k);
        }
      }
    }
    this.memoryStore.set(key, {
      entry,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  private storeDone(
    key: string,
    entry: IdempotencyEntry,
    ttlSeconds: number,
    usingRedis: boolean,
  ): void {
    if (usingRedis && this.redisService) {
      this.redisService
        .set(key, JSON.stringify(entry), ttlSeconds)
        .catch((err) => {
          this.logger?.warn('Failed to store idempotency response in Redis', {
            key,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      return;
    }
    this.setMemoryEntry(key, entry, ttlSeconds);
  }

  private releaseLock(key: string, usingRedis: boolean): void {
    if (usingRedis && this.redisService) {
      this.redisService.del(key).catch((err) => {
        this.logger?.warn('Failed to release idempotency lock in Redis', {
          key,
          error: err instanceof Error ? err.message : String(err),
        });
      });
      return;
    }
    this.memoryStore.delete(key);
  }
}
