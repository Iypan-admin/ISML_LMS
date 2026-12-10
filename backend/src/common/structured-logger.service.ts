import { AsyncLocalStorage } from 'async_hooks';
import { Injectable, LoggerService } from '@nestjs/common';
import { getTenantContext } from './tenant-context';

export interface CorrelationContext {
  requestId: string;
  tenantId?: string;
  userId?: string;
  method?: string;
  path?: string;
}

export const correlationStorage = new AsyncLocalStorage<CorrelationContext>();

export function getCorrelationId(): string | undefined {
  return correlationStorage.getStore()?.requestId;
}

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|api[-_]?key|authorization|cookie/i;
const BEARER_TOKEN_PATTERN = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const SECRET_KEY_PREFIX_PATTERN = /\bsk-[A-Za-z0-9_-]{3,}/g;

function redactString(input: string): string {
  return input
    .replace(BEARER_TOKEN_PATTERN, 'Bearer [REDACTED]')
    .replace(SECRET_KEY_PREFIX_PATTERN, '[REDACTED]');
}

function redactValue(value: any, seen: WeakSet<object>): any {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactString(value);
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (typeof value !== 'object') {
    return String(value);
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (value instanceof Error) {
    const redactedError: Record<string, any> = {
      name: value.name,
      message: redactString(value.message || ''),
    };
    if (value.stack) {
      redactedError.stack = redactString(value.stack);
    }
    for (const [k, v] of Object.entries(value)) {
      redactedError[k] = SENSITIVE_KEY_PATTERN.test(k)
        ? '[REDACTED]'
        : redactValue(v, seen);
    }
    return redactedError;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }

  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactValue(val, seen);
    }
  }
  return out;
}

export function redactSensitive(value: any): any {
  return redactValue(value, new WeakSet<object>());
}

type LogLevel = 'info' | 'warn' | 'error' | 'debug';

interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  service: string;
  requestId: string | null;
  tenantId: string | null;
  userId: string | null;
  context: string | null;
  message: any;
  meta: Record<string, any> | null;
}

@Injectable()
export class StructuredLoggerService implements LoggerService {
  private readonly serviceName = 'isml-backend';

  log(message: any, ...optionalParams: any[]): void {
    this.writeLog('info', message, optionalParams);
  }

  warn(message: any, ...optionalParams: any[]): void {
    this.writeLog('warn', message, optionalParams);
  }

  error(message: any, ...optionalParams: any[]): void {
    this.writeLog('error', message, optionalParams);
  }

  debug(message: any, ...optionalParams: any[]): void {
    this.writeLog('debug', message, optionalParams);
  }

  private writeLog(
    level: LogLevel,
    rawMessage: any,
    optionalParams: any[],
  ): void {
    const store = correlationStorage.getStore();
    const tenantCtx = getTenantContext();

    const { context, meta } = this.extractContextAndMeta(
      level,
      rawMessage,
      optionalParams,
    );

    const normalizedMessage =
      rawMessage instanceof Error
        ? redactString(rawMessage.message || rawMessage.name)
        : redactSensitive(rawMessage);

    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service: this.serviceName,
      requestId: store?.requestId ?? null,
      tenantId: store?.tenantId ?? tenantCtx?.tenantId ?? null,
      userId: store?.userId ?? tenantCtx?.userId ?? null,
      context: context ?? null,
      message: normalizedMessage,
      meta: meta ? redactSensitive(meta) : null,
    };

    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else if (level === 'debug') {
      console.debug(line);
    } else {
      console.log(line);
    }
  }

  private extractContextAndMeta(
    level: LogLevel,
    rawMessage: any,
    optionalParams: any[],
  ): { context?: string; meta?: Record<string, any> } {
    let context: string | undefined;
    let meta: Record<string, any> | undefined;

    if (rawMessage instanceof Error) {
      meta = {
        error: redactSensitive(rawMessage),
      };
    }

    const params = optionalParams.filter((p) => p !== undefined);
    if (params.length === 0) {
      return { context, meta };
    }

    const mergeMeta = (extra: Record<string, any>) => {
      meta = { ...(meta ?? {}), ...extra };
    };

    if (level === 'error') {
      if (params.length === 1) {
        const only = params[0];
        if (typeof only === 'string') {
          if (only.includes('\n') || /^\s*at\s+/.test(only)) {
            mergeMeta({ trace: only });
          } else {
            context = only;
          }
        } else if (only instanceof Error) {
          mergeMeta({ error: only });
        } else if (typeof only === 'object' && only !== null) {
          mergeMeta(only);
        } else {
          mergeMeta({ detail: only });
        }
        return { context, meta };
      }

      const last = params[params.length - 1];
      const rest = params.slice(0, -1);
      if (typeof last === 'string' && !last.includes('\n')) {
        context = last;
      } else if (last instanceof Error) {
        mergeMeta({ error: last });
      } else if (typeof last === 'object' && last !== null) {
        mergeMeta(last);
      } else if (typeof last === 'string') {
        mergeMeta({ trace: last });
      }

      for (const item of rest) {
        if (typeof item === 'string') {
          mergeMeta({ trace: item });
        } else if (item instanceof Error) {
          mergeMeta({ error: item });
        } else if (typeof item === 'object' && item !== null) {
          mergeMeta(item);
        }
      }
      return { context, meta };
    }

    for (const item of params) {
      if (typeof item === 'string' && !context) {
        context = item;
      } else if (item instanceof Error) {
        mergeMeta({ error: item });
      } else if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
        mergeMeta(item);
      } else {
        mergeMeta({ extra: item });
      }
    }

    return { context, meta };
  }
}
