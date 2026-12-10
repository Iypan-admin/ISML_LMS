import { HttpStatus } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller';
import { RedisService } from './redis.service';

describe('HealthController', () => {
  let mockPrisma: { $queryRaw: ReturnType<typeof vi.fn> };
  let mockRedis: { ping: ReturnType<typeof vi.fn> };
  let mockRes: { status: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockPrisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    mockRedis = {
      ping: vi.fn().mockResolvedValue({ ok: true, configured: true, latencyMs: 2 }),
    };
    mockRes = {
      status: vi.fn(),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('GET /health/live', () => {
    it('returns liveness payload with ok status and uptime', () => {
      const controller = new HealthController(mockPrisma as any, mockRedis as any);
      const result = controller.live();

      expect(result.status).toBe('ok');
      expect(result.service).toBe('isml-backend');
      expect(typeof result.uptimeSeconds).toBe('number');
      expect(Number.isInteger(result.uptimeSeconds)).toBe(true);
      expect(() => new Date(result.timestamp).toISOString()).not.toThrow();
    });
  });

  describe('GET /health/ready', () => {
    it('returns 200 ok when DB and Redis are both healthy', async () => {
      const controller = new HealthController(mockPrisma as any, mockRedis as any);
      const req = { requestId: 'req-123', headers: {} };

      const result = await controller.ready(req, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.OK);
      expect(result.status).toBe('ok');
      expect(result.requestId).toBe('req-123');
      expect(result.checks.database.ok).toBe(true);
      expect(typeof result.checks.database.latencyMs).toBe('number');
      expect(result.checks.redis).toEqual({ ok: true, configured: true, latencyMs: 2 });
      expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(mockRedis.ping).toHaveBeenCalledTimes(1);
    });

    it('falls back to x-request-id header or null for requestId', async () => {
      const controller = new HealthController(mockPrisma as any, mockRedis as any);

      const withHeader = await controller.ready(
        { headers: { 'x-request-id': 'hdr-456' } },
        mockRes,
      );
      expect(withHeader.requestId).toBe('hdr-456');

      const withoutId = await controller.ready({ headers: {} }, mockRes);
      expect(withoutId.requestId).toBeNull();
    });

    it('returns 200 ok when DB is healthy and Redis is unconfigured', async () => {
      mockRedis.ping.mockResolvedValue({ ok: false, configured: false });
      const controller = new HealthController(mockPrisma as any, mockRedis as any);

      const result = await controller.ready({ headers: {} }, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.OK);
      expect(result.status).toBe('ok');
      expect(result.checks.database.ok).toBe(true);
      expect(result.checks.redis).toEqual({ ok: false, configured: false });
    });

    it('returns 200 ok when DB is healthy and RedisService is omitted', async () => {
      const controller = new HealthController(mockPrisma as any);

      const result = await controller.ready({ headers: {} }, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.OK);
      expect(result.status).toBe('ok');
      expect(result.checks.redis).toEqual({ ok: false, configured: false });
    });

    it('returns 200 degraded when DB is healthy and Redis is down', async () => {
      mockRedis.ping.mockResolvedValue({ ok: false, configured: true });
      const controller = new HealthController(mockPrisma as any, mockRedis as any);

      const result = await controller.ready({ headers: {} }, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.OK);
      expect(result.status).toBe('degraded');
      expect(result.checks.database.ok).toBe(true);
      expect(result.checks.redis).toEqual({ ok: false, configured: true });
    });

    it('returns 503 down when DB query fails', async () => {
      mockPrisma.$queryRaw.mockRejectedValue(new Error('Connection refused'));
      const controller = new HealthController(mockPrisma as any, mockRedis as any);

      const result = await controller.ready({ headers: {} }, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
      expect(result.status).toBe('down');
      expect(result.checks.database).toEqual({
        ok: false,
        error: 'Connection refused',
      });
    });

    it('returns 503 down when DB probe times out after 1500ms', async () => {
      vi.useFakeTimers();
      mockPrisma.$queryRaw.mockImplementation(() => new Promise(() => {}));
      const controller = new HealthController(mockPrisma as any, mockRedis as any);

      const promise = controller.ready({ headers: {} }, mockRes);
      await vi.advanceTimersByTimeAsync(1500);
      const result = await promise;

      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
      expect(result.status).toBe('down');
      expect(result.checks.database.ok).toBe(false);
      expect(result.checks.database.error).toContain('timeout');
    });

    it('returns 503 down when PrismaService is omitted', async () => {
      const controller = new HealthController(undefined, mockRedis as any);

      const result = await controller.ready({ headers: {} }, mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
      expect(result.status).toBe('down');
      expect(result.checks.database.ok).toBe(false);
    });
  });

  describe('RedisService.ping', () => {
    it('returns unconfigured when client is null', async () => {
      const service = new RedisService();
      const result = await service.ping();
      expect(result).toEqual({ ok: false, configured: false });
    });

    it('returns ok with latencyMs when client ping succeeds', async () => {
      const service = new RedisService();
      (service as any).client = { ping: vi.fn().mockResolvedValue('PONG') };

      const result = await service.ping();

      expect(result.ok).toBe(true);
      expect(result.configured).toBe(true);
      expect(typeof result.latencyMs).toBe('number');
    });

    it('returns configured=true and ok=false when client ping throws', async () => {
      const service = new RedisService();
      (service as any).client = { ping: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')) };

      const result = await service.ping();

      expect(result).toEqual({ ok: false, configured: true });
    });

    it('returns configured=true and ok=false when client ping times out after 1500ms', async () => {
      vi.useFakeTimers();
      const service = new RedisService();
      (service as any).client = { ping: vi.fn(() => new Promise(() => {})) };

      const promise = service.ping();
      await vi.advanceTimersByTimeAsync(1500);
      const result = await promise;

      expect(result).toEqual({ ok: false, configured: true });
    });
  });
});
