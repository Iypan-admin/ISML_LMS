import * as crypto from 'crypto';
import { Injectable, NestMiddleware, Optional } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import {
  CorrelationContext,
  StructuredLoggerService,
  correlationStorage,
} from './structured-logger.service';

function readHeader(req: Request, name: string): string | undefined {
  const raw = req.headers?.[name];
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

@Injectable()
export class CorrelationMiddleware implements NestMiddleware {
  private readonly fallbackLogger = new StructuredLoggerService();

  constructor(
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const startMs = Date.now();
    const requestId =
      readHeader(req, 'x-request-id') ||
      readHeader(req, 'x-correlation-id') ||
      crypto.randomUUID();

    res.setHeader('X-Request-Id', requestId);
    (req as any).requestId = requestId;

    const reqUser = (req as any).user;
    const tenantId =
      reqUser?.tenantId ||
      reqUser?.campusId ||
      readHeader(req, 'x-tenant-id') ||
      readHeader(req, 'x-institution-id');
    const userId =
      reqUser?.sub || reqUser?.id || readHeader(req, 'x-user-id');

    const ctx: CorrelationContext = {
      requestId,
      tenantId,
      userId,
      method: req.method,
      path: req.originalUrl || req.url,
    };

    const activeLogger = this.logger ?? this.fallbackLogger;

    correlationStorage.run(ctx, () => {
      if (typeof res.on === 'function') {
        res.on('finish', () => {
          const latestUser = (req as any).user;
          const resolvedCtx: CorrelationContext = {
            ...ctx,
            tenantId:
              ctx.tenantId || latestUser?.tenantId || latestUser?.campusId,
            userId: ctx.userId || latestUser?.sub || latestUser?.id,
          };

          const durationMs = Math.max(0, Date.now() - startMs);
          correlationStorage.run(resolvedCtx, () => {
            activeLogger.log(
              'HTTP request completed',
              {
                method: req.method,
                path: req.originalUrl || req.url,
                statusCode: res.statusCode,
                durationMs,
              },
              'HTTP',
            );
          });
        });
      }

      next();
    });
  }
}
