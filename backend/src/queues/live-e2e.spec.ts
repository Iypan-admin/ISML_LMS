import { ExecutionContext, HttpException } from '@nestjs/common';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RateLimitGuard } from '../common/rate-limit.guard';
import { RedisService } from '../common/redis.service';
import { ResilienceService } from '../common/resilience.service';
import { BullMqQueueService } from './bullmq-queue.service';

loadEnv({ path: resolve(__dirname, '../../.env') });

const RUN_LIVE = process.env.RUN_LIVE_E2E === 'true' && Boolean(process.env.REDIS_URL);

describe.skipIf(!RUN_LIVE)('Live E2E & Chaos Tests (Redis + BullMQ + AI Resilience)', () => {
  let redisService: RedisService;
  let bullMqService: BullMqQueueService;

  beforeAll(async () => {
    redisService = new RedisService();

    bullMqService = new BullMqQueueService();
    await bullMqService.onModuleInit();
  }, 20000);

  afterAll(async () => {
    await bullMqService?.onModuleDestroy();
    await redisService?.onModuleDestroy();
  }, 15000);

  it('enforces live Redis sliding-window rate limiting via RateLimitGuard', async () => {
    const prevMax = process.env.RATE_LIMIT_MAX;
    const prevWindow = process.env.RATE_LIMIT_WINDOW_MS;
    process.env.RATE_LIMIT_MAX = '2';
    process.env.RATE_LIMIT_WINDOW_MS = '10000';

    try {
      const guard = new RateLimitGuard(redisService);
      const uniqueIp = `10.99.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200)}`;
      const headers: Record<string, string> = {};

      const makeContext = (): ExecutionContext =>
        ({
          switchToHttp: () => ({
            getRequest: () => ({
              ip: uniqueIp,
              method: 'GET',
              path: '/api/v1/live-e2e-test',
              headers: {},
            }),
            getResponse: () => ({
              setHeader: (k: string, v: string) => {
                headers[k] = v;
              },
            }),
          }),
        }) as unknown as ExecutionContext;

      expect(await guard.canActivate(makeContext())).toBe(true);
      expect(await guard.canActivate(makeContext())).toBe(true);

      await expect(guard.canActivate(makeContext())).rejects.toBeInstanceOf(HttpException);
      expect(headers['X-RateLimit-Limit']).toBe('2');
    } finally {
      if (prevMax === undefined) delete process.env.RATE_LIMIT_MAX;
      else process.env.RATE_LIMIT_MAX = prevMax;
      if (prevWindow === undefined) delete process.env.RATE_LIMIT_WINDOW_MS;
      else process.env.RATE_LIMIT_WINDOW_MS = prevWindow;
    }
  }, 15000);

  it('executes a live BullMQ job end-to-end with REDIS_URL', async () => {
    expect(bullMqService.isActive()).toBe(true);

    let processedPayload: Record<string, unknown> | null = null;
    bullMqService.registerHandler('ai_generation', async (job) => {
      processedPayload = job.payload;
      return { ok: true, echo: job.payload.probe };
    });

    const probeId = `live-probe-${Date.now()}`;
    const record = await bullMqService.enqueue({
      jobType: 'ai_generation',
      payload: { probe: probeId },
      maxAttempts: 2,
    });

    expect(record.id).toBeTruthy();

    const deadline = Date.now() + 10000;
    while (!processedPayload && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }

    expect(processedPayload).toEqual({ probe: probeId });
  }, 15000);

  it('trips and fast-fails AI circuit breaker under consecutive upstream failures', async () => {
    const resilience = new ResilienceService();
    const providerKey = `live-chaos-${Date.now()}`;

    for (let i = 0; i < 5; i++) {
      await expect(
        resilience.execute(
          providerKey,
          async () => {
            throw new Error('Simulated upstream 503');
          },
          { timeoutMs: 1000, maxRetries: 0 },
        ),
      ).rejects.toThrow('Simulated upstream 503');
    }

    await expect(
      resilience.execute(
        providerKey,
        async () => 'should-not-run',
        { timeoutMs: 1000, maxRetries: 0 },
      ),
    ).rejects.toThrow(/circuit/i);
  }, 10000);
});
