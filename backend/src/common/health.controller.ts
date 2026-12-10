import { Controller, Get, HttpStatus, Optional, Req, Res } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from './redis.service';

const PROBE_TIMEOUT_MS = 1500;

interface DatabaseCheckResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

@Controller('health')
export class HealthController {
  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  @Get('live')
  live() {
    return {
      status: 'ok',
      service: 'isml-backend',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async ready(@Req() req: any, @Res({ passthrough: true }) res: any) {
    const [database, redis] = await Promise.all([
      this.probeDatabase(),
      this.probeRedis(),
    ]);

    let status: 'ok' | 'degraded' | 'down';
    if (!database.ok) {
      status = 'down';
    } else if (redis.configured && !redis.ok) {
      status = 'degraded';
    } else {
      status = 'ok';
    }

    const httpStatus =
      status === 'down' ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.OK;
    res.status(httpStatus);

    return {
      status,
      requestId: req?.requestId || req?.headers?.['x-request-id'] || null,
      checks: {
        database,
        redis,
      },
      timestamp: new Date().toISOString(),
    };
  }

  private async probeDatabase(): Promise<DatabaseCheckResult> {
    if (!this.prisma) {
      return { ok: false, error: 'PrismaService unavailable' };
    }

    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Database probe timeout')),
            PROBE_TIMEOUT_MS,
          );
        }),
      ]);
      return {
        ok: true,
        latencyMs: Math.max(0, Date.now() - start),
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Database check failed',
      };
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private async probeRedis() {
    if (!this.redisService) {
      return { ok: false, configured: false };
    }
    return this.redisService.ping();
  }
}
