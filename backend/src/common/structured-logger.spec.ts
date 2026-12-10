import { EventEmitter } from 'events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  StructuredLoggerService,
  correlationStorage,
  getCorrelationId,
  redactSensitive,
} from './structured-logger.service';
import { CorrelationMiddleware } from './correlation.middleware';

describe('StructuredLoggerService & CorrelationMiddleware', () => {
  let logger: StructuredLoggerService;
  let logSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let debugSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logger = new StructuredLoggerService();
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('JSON output format', () => {
    it('outputs single-line JSON with expected fields for log, warn, error, debug', () => {
      logger.log('Service initialized', { port: 4000 }, 'Bootstrap');
      logger.warn('Slow query detected', { durationMs: 850 }, 'Prisma');
      logger.error('Database failure', 'stack-line-1\n  at db.ts:12', 'Prisma');
      logger.debug('Cache miss', { key: 'courses:all' }, 'Cache');

      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(debugSpy).toHaveBeenCalledTimes(1);

      const logLine = logSpy.mock.calls[0][0] as string;
      expect(logLine).not.toContain('\n');
      const parsedLog = JSON.parse(logLine);
      expect(parsedLog).toMatchObject({
        level: 'info',
        service: 'isml-backend',
        requestId: null,
        tenantId: null,
        userId: null,
        context: 'Bootstrap',
        message: 'Service initialized',
        meta: { port: 4000 },
      });
      expect(typeof parsedLog.timestamp).toBe('string');
      expect(Number.isNaN(Date.parse(parsedLog.timestamp))).toBe(false);

      const parsedWarn = JSON.parse(warnSpy.mock.calls[0][0] as string);
      expect(parsedWarn.level).toBe('warn');
      expect(parsedWarn.context).toBe('Prisma');
      expect(parsedWarn.meta).toEqual({ durationMs: 850 });

      const parsedError = JSON.parse(errorSpy.mock.calls[0][0] as string);
      expect(parsedError.level).toBe('error');
      expect(parsedError.context).toBe('Prisma');
      expect(parsedError.message).toBe('Database failure');
      expect(parsedError.meta).toEqual({
        trace: 'stack-line-1\n  at db.ts:12',
      });

      const parsedDebug = JSON.parse(debugSpy.mock.calls[0][0] as string);
      expect(parsedDebug.level).toBe('debug');
      expect(parsedDebug.context).toBe('Cache');
      expect(parsedDebug.meta).toEqual({ key: 'courses:all' });
    });

    it('handles Error objects passed directly to error()', () => {
      const err = new Error('Connection failed with Bearer abc.def.ghi');
      logger.error(err, 'Redis');

      const parsed = JSON.parse(errorSpy.mock.calls[0][0] as string);
      expect(parsed.level).toBe('error');
      expect(parsed.context).toBe('Redis');
      expect(parsed.message).toBe('Connection failed with Bearer [REDACTED]');
      expect(parsed.meta.error.name).toBe('Error');
      expect(parsed.meta.error.message).toBe(
        'Connection failed with Bearer [REDACTED]',
      );
    });
  });

  describe('redactSensitive', () => {
    it('redacts sensitive keys recursively across nested objects and arrays', () => {
      const input = {
        email: 'student@isml.edu',
        password: 'SuperSecretPassword!',
        nested: {
          accessToken: 'jwt-123',
          refresh_token: 'ref-456',
          clientSecret: 'sec-789',
          apiKey: 'key-1',
          'api-key': 'key-2',
          api_key: 'key-3',
          Authorization: 'Bearer my-jwt-token',
          cookie: 'session=xyz',
          safeField: 'visible',
        },
        items: [{ secret: 'hidden', name: 'item-1' }],
      };

      const redacted = redactSensitive(input);
      expect(redacted).toEqual({
        email: 'student@isml.edu',
        password: '[REDACTED]',
        nested: {
          accessToken: '[REDACTED]',
          refresh_token: '[REDACTED]',
          clientSecret: '[REDACTED]',
          apiKey: '[REDACTED]',
          'api-key': '[REDACTED]',
          api_key: '[REDACTED]',
          Authorization: '[REDACTED]',
          cookie: '[REDACTED]',
          safeField: 'visible',
        },
        items: [{ secret: '[REDACTED]', name: 'item-1' }],
      });
    });

    it('redacts Bearer tokens and sk-... strings in string payloads', () => {
      const msg =
        'Auth header Bearer eyJhbGciOiJIUzI1NiJ9.abc.xyz failed using sk-proj-abc123XYZ999';
      expect(redactSensitive(msg)).toBe(
        'Auth header Bearer [REDACTED] failed using [REDACTED]',
      );

      logger.log(
        'Calling external API with Bearer token_12345',
        { keyHint: 'sk-live-9876543210', token: 'raw-token' },
        'ExternalAPI',
      );
      const parsed = JSON.parse(logSpy.mock.calls[0][0] as string);
      expect(parsed.message).toBe(
        'Calling external API with Bearer [REDACTED]',
      );
      expect(parsed.meta).toEqual({
        keyHint: '[REDACTED]',
        token: '[REDACTED]',
      });
    });

    it('handles circular references and primitives safely', () => {
      const circular: Record<string, any> = { name: 'root', password: '123' };
      circular.self = circular;

      const redacted = redactSensitive(circular);
      expect(redacted.name).toBe('root');
      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.self).toBe('[Circular]');
      expect(redactSensitive(null)).toBeNull();
      expect(redactSensitive(undefined)).toBeUndefined();
      expect(redactSensitive(42)).toBe(42);
    });
  });

  describe('Correlation ID propagation across async calls', () => {
    it('propagates requestId, tenantId, and userId across async/await and timers without leaking', async () => {
      expect(getCorrelationId()).toBeUndefined();

      const results = await Promise.all([
        correlationStorage.run(
          { requestId: 'req-alpha', tenantId: 'tenant-1', userId: 'user-a' },
          async () => {
            await Promise.resolve();
            await new Promise((resolve) => setTimeout(resolve, 15));
            logger.log('Alpha step', 'AsyncTest');
            return getCorrelationId();
          },
        ),
        correlationStorage.run(
          { requestId: 'req-beta', tenantId: 'tenant-2', userId: 'user-b' },
          async () => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            logger.log('Beta step', 'AsyncTest');
            return getCorrelationId();
          },
        ),
      ]);

      expect(results).toEqual(['req-alpha', 'req-beta']);
      expect(getCorrelationId()).toBeUndefined();

      const loggedEntries = logSpy.mock.calls.map((call) =>
        JSON.parse(call[0] as string),
      );
      const alphaLog = loggedEntries.find((e) => e.message === 'Alpha step');
      const betaLog = loggedEntries.find((e) => e.message === 'Beta step');

      expect(alphaLog).toMatchObject({
        requestId: 'req-alpha',
        tenantId: 'tenant-1',
        userId: 'user-a',
      });
      expect(betaLog).toMatchObject({
        requestId: 'req-beta',
        tenantId: 'tenant-2',
        userId: 'user-b',
      });
    });
  });

  describe('CorrelationMiddleware', () => {
    function createMockReqRes(headers: Record<string, string> = {}, extraReq: Record<string, any> = {}) {
      const req: any = {
        headers,
        method: 'GET',
        originalUrl: '/api/portals/courses?page=1',
        url: '/api/portals/courses?page=1',
        ...extraReq,
      };
      const emitter = new EventEmitter();
      const responseHeaders: Record<string, string> = {};
      const res: any = Object.assign(emitter, {
        statusCode: 200,
        setHeader: vi.fn((name: string, value: string) => {
          responseHeaders[name] = value;
        }),
        getHeader: (name: string) => responseHeaders[name],
      });
      return { req, res, responseHeaders };
    }

    it('generates a UUID X-Request-Id when missing and logs HTTP summary on finish', async () => {
      const middleware = new CorrelationMiddleware(logger);
      const { req, res, responseHeaders } = createMockReqRes();

      let capturedRequestIdInsideNext: string | undefined;
      await new Promise<void>((resolve) => {
        middleware.use(req, res, () => {
          Promise.resolve().then(() => {
            capturedRequestIdInsideNext = getCorrelationId();
            res.statusCode = 201;
            res.emit('finish');
            resolve();
          });
        });
      });

      const generatedId = responseHeaders['X-Request-Id'];
      expect(generatedId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
      expect(req.requestId).toBe(generatedId);
      expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', generatedId);
      expect(capturedRequestIdInsideNext).toBe(generatedId);

      expect(logSpy).toHaveBeenCalledTimes(1);
      const accessLog = JSON.parse(logSpy.mock.calls[0][0] as string);
      expect(accessLog).toMatchObject({
        level: 'info',
        service: 'isml-backend',
        requestId: generatedId,
        context: 'HTTP',
        meta: {
          method: 'GET',
          path: '/api/portals/courses?page=1',
          statusCode: 201,
        },
      });
      expect(typeof accessLog.meta.durationMs).toBe('number');
      expect(accessLog.meta.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('preserves incoming x-request-id and extracts tenantId/userId', () => {
      const middleware = new CorrelationMiddleware(logger);
      const { req, res, responseHeaders } = createMockReqRes(
        {
          'x-request-id': 'upstream-req-999',
          'x-tenant-id': 'inst-amer',
        },
        {
          method: 'POST',
          originalUrl: '/api/portals/enrollments',
          user: { sub: 'user-42', campusId: 'inst-amer' },
        },
      );

      let insideStore: any;
      middleware.use(req, res, () => {
        insideStore = correlationStorage.getStore();
        res.statusCode = 200;
        res.emit('finish');
      });

      expect(responseHeaders['X-Request-Id']).toBe('upstream-req-999');
      expect(req.requestId).toBe('upstream-req-999');
      expect(insideStore).toMatchObject({
        requestId: 'upstream-req-999',
        tenantId: 'inst-amer',
        userId: 'user-42',
      });

      const accessLog = JSON.parse(logSpy.mock.calls[0][0] as string);
      expect(accessLog).toMatchObject({
        requestId: 'upstream-req-999',
        tenantId: 'inst-amer',
        userId: 'user-42',
        meta: {
          method: 'POST',
          path: '/api/portals/enrollments',
          statusCode: 200,
        },
      });
    });

    it('falls back to x-correlation-id when x-request-id is not provided', () => {
      const middleware = new CorrelationMiddleware();
      const { req, res, responseHeaders } = createMockReqRes({
        'x-correlation-id': 'corr-abc-123',
      });

      middleware.use(req, res, () => {
        expect(getCorrelationId()).toBe('corr-abc-123');
        res.emit('finish');
      });

      expect(responseHeaders['X-Request-Id']).toBe('corr-abc-123');
      expect(req.requestId).toBe('corr-abc-123');
      expect(logSpy).toHaveBeenCalledTimes(1);
    });
  });
});
