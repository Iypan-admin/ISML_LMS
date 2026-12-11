import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendCacheService } from '../cache/backend-cache.service';
import { RedisService } from '../common/redis.service';
import { ResilienceService } from '../common/resilience.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { AI_UNIT_PRICING, AiFinOpsService } from './ai-finops.service';
import { AiGatewayService } from './ai-gateway.service';

describe('AiGatewayService & AiFinOpsService', () => {
  const originalEnv = { ...process.env };
  let loggerMock: {
    log: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
  };
  let prismaMock: { $executeRawUnsafe: ReturnType<typeof vi.fn> };
  let redisMock: {
    get: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    del: ReturnType<typeof vi.fn>;
    deleteByPattern: ReturnType<typeof vi.fn>;
  };
  let resilience: ResilienceService;
  let finOps: AiFinOpsService;
  let gateway: AiGatewayService;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.DEEPGRAM_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    delete process.env.OPENAI_API_KEY;

    BackendCacheService.invalidate();
    BackendCacheService.attachRedis(null);

    loggerMock = {
      log: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
    prismaMock = {
      $executeRawUnsafe: vi.fn().mockResolvedValue(1),
    };
    redisMock = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
      del: vi.fn().mockResolvedValue(1),
      deleteByPattern: vi.fn().mockResolvedValue(0),
    };

    resilience = new ResilienceService(
      undefined,
      loggerMock as unknown as StructuredLoggerService,
    );
    finOps = new AiFinOpsService(
      prismaMock as unknown as PrismaService,
      loggerMock as unknown as StructuredLoggerService,
    );
    gateway = new AiGatewayService(
      resilience,
      finOps,
      loggerMock as unknown as StructuredLoggerService,
    );
  });

  afterEach(() => {
    process.env = originalEnv;
    BackendCacheService.invalidate();
    BackendCacheService.attachRedis(null);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('AiFinOpsService.getProviderReadiness()', () => {
    it('reports missing OPENAI_API_KEY honestly when primary keys are configured', () => {
      process.env.DEEPGRAM_API_KEY = 'dg-test-key';
      process.env.GEMINI_API_KEY = 'gem-test-key';
      delete process.env.OPENAI_API_KEY;

      const readiness = finOps.getProviderReadiness();

      expect(readiness).toEqual({
        stt: {
          primary: 'deepgram',
          configured: true,
          fallbacks: [
            { provider: 'openai', configured: false },
            { provider: 'gemini', configured: true },
          ],
        },
        llm: {
          primary: 'gemini',
          configured: true,
          fallbacks: [{ provider: 'openai', configured: false }],
        },
        failoverReady: false,
      });
    });

    it('reports failoverReady: true when primary and secondary keys are all configured', () => {
      process.env.DEEPGRAM_API_KEY = 'dg-test-key';
      process.env.GEMINI_API_KEY = 'gem-test-key';
      process.env.OPENAI_API_KEY = 'sk-test-openai-key';

      const readiness = finOps.getProviderReadiness();

      expect(readiness.stt.configured).toBe(true);
      expect(readiness.llm.configured).toBe(true);
      expect(readiness.failoverReady).toBe(true);
    });
  });

  describe('AiGatewayService.transcribeUrl()', () => {
    it('returns L2 Redis cache hit with $0 FinOps cost without calling fetch', async () => {
      const audioUrl = 'https://cdn.isml.edu/audio/bonjour.mp3';
      const cacheKey = BackendCacheService.hashKey('stt:ref', audioUrl);
      redisMock.get.mockResolvedValueOnce(JSON.stringify('Bonjour tout le monde'));
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const result = await gateway.transcribeUrl(audioUrl, {
        tenantId: 'inst-01',
        userId: 'stu-42',
      });

      expect(result).toEqual({
        transcript: 'Bonjour tout le monde',
        provider: 'cache',
        cacheHit: true,
        failoverUsed: false,
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(redisMock.get).toHaveBeenCalledWith(`l2:${cacheKey}`);

      const summary = await finOps.getSummary('inst-01');
      expect(summary.totalCalls).toBe(1);
      expect(summary.cacheHits).toBe(1);
      expect(summary.totalCostUsd).toBe(0);
      expect(summary.byProvider.cache.calls).toBe(1);
      expect(summary.byProvider.cache.costUsd).toBe(0);
    });

    it('calls Deepgram primary, caches transcript, and records FinOps cost', async () => {
      process.env.DEEPGRAM_API_KEY = 'dg-key-123';
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      const audioUrl = 'https://cdn.isml.edu/audio/hallo.mp3';
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            metadata: { duration: 30 },
            results: {
              channels: [
                { alternatives: [{ transcript: 'Hallo zusammen' }] },
              ],
            },
          }),
          { status: 200 },
        ),
      );

      const result = await gateway.transcribeUrl(audioUrl, {
        tenantId: 'inst-02',
        userId: 'stu-07',
      });

      expect(result).toEqual({
        transcript: 'Hallo zusammen',
        provider: 'deepgram',
        cacheHit: false,
        failoverUsed: false,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain(
        'api.deepgram.com/v1/listen',
      );

      const cacheKey = BackendCacheService.hashKey('stt:ref', audioUrl);
      expect(redisMock.set).toHaveBeenCalledWith(
        `l2:${cacheKey}`,
        JSON.stringify('Hallo zusammen'),
        86400,
      );

      const expectedCost = Number(
        ((30 / 60) * AI_UNIT_PRICING['deepgram:nova-2'].perAudioMinuteUsd!).toFixed(
          8,
        ),
      );
      const summary = await finOps.getSummary('inst-02');
      expect(summary.totalCalls).toBe(1);
      expect(summary.cacheHits).toBe(0);
      expect(summary.failoverCalls).toBe(0);
      expect(summary.totalCostUsd).toBe(expectedCost);
      expect(summary.byProvider.deepgram.durationSeconds).toBe(30);
    });

    it('fails over from Deepgram to OpenAI Whisper on URL transcription error', async () => {
      process.env.DEEPGRAM_API_KEY = 'dg-key-123';
      process.env.OPENAI_API_KEY = 'sk-openai-123';

      const audioUrl = 'https://cdn.isml.edu/audio/spanish.mp3';
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        // Deepgram fails twice (1 initial + 1 retry)
        .mockResolvedValueOnce(new Response('dg error', { status: 503 }))
        .mockResolvedValueOnce(new Response('dg error', { status: 503 }))
        // Audio URL download succeeds
        .mockResolvedValueOnce(
          new Response(Uint8Array.from([1, 2, 3, 4]), {
            status: 200,
            headers: { 'content-type': 'audio/mpeg' },
          }),
        )
        // OpenAI Whisper succeeds
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ text: 'Buenos dias', duration: 15 }),
            { status: 200 },
          ),
        );

      const result = await gateway.transcribeUrl(audioUrl, {
        tenantId: 'inst-03',
      });

      expect(result).toEqual({
        transcript: 'Buenos dias',
        provider: 'openai',
        cacheHit: false,
        failoverUsed: true,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(4);

      const summary = await finOps.getSummary('inst-03');
      expect(summary.totalCalls).toBe(2);
      expect(summary.errorCalls).toBe(1);
      expect(summary.failoverCalls).toBe(1);
      expect(summary.byProvider.deepgram.errorCalls).toBe(1);
      expect(summary.byProvider.openai.calls).toBe(1);
    });
  });

  describe('AiGatewayService.transcribeBuffer()', () => {
    it('fails over from Deepgram HTTP 500 to OpenAI Whisper with failoverUsed: true', async () => {
      process.env.DEEPGRAM_API_KEY = 'dg-key-123';
      process.env.OPENAI_API_KEY = 'sk-openai-123';

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        // Deepgram 500 + 1 retry
        .mockResolvedValueOnce(new Response('server error', { status: 500 }))
        .mockResolvedValueOnce(new Response('server error', { status: 500 }))
        // OpenAI Whisper 200
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ text: 'Je voudrais un cafe', duration: 12 }),
            { status: 200 },
          ),
        );

      const result = await gateway.transcribeBuffer(
        Buffer.from('fake-webm-audio'),
        'audio/webm',
        { tenantId: 'inst-04', userId: 'stu-10' },
      );

      expect(result).toEqual({
        transcript: 'Je voudrais un cafe',
        provider: 'openai',
        cacheHit: false,
        failoverUsed: true,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(String(fetchSpy.mock.calls[2][0])).toBe(
        'https://api.openai.com/v1/audio/transcriptions',
      );

      const summary = await finOps.getSummary('inst-04');
      expect(summary.errorCalls).toBe(1);
      expect(summary.failoverCalls).toBe(1);
      expect(summary.byProvider.openai.costUsd).toBeGreaterThan(0);
    });

    it('immediately skips Deepgram when circuit is OPEN and fails over to Gemini inline audio', async () => {
      process.env.DEEPGRAM_API_KEY = 'dg-key-123';
      process.env.GEMINI_API_KEY = 'gem-key-123';

      // Trip the Deepgram circuit breaker (failureThreshold = 5)
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('deepgram down', { status: 503 }),
      );
      for (let i = 0; i < 5; i++) {
        await expect(
          resilience.executeFetch(
            'deepgram',
            'https://api.deepgram.com/v1/listen',
            { method: 'POST' },
            { maxRetries: 0, failureThreshold: 5, cooldownMs: 30_000 },
          ),
        ).rejects.toThrow();
      }

      const dgSnapshot = resilience
        .getCircuitSnapshots()
        .find((s) => s.provider === 'deepgram');
      expect(dgSnapshot?.state).toBe('OPEN');

      vi.restoreAllMocks();
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: 'Konnichiwa sensei' }] } },
            ],
            usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 10 },
          }),
          { status: 200 },
        ),
      );

      const result = await gateway.transcribeBuffer(
        Buffer.from('japanese-audio-bytes'),
        'audio/webm',
        { tenantId: 'inst-05' },
      );

      expect(result).toEqual({
        transcript: 'Konnichiwa sensei',
        provider: 'gemini',
        cacheHit: false,
        failoverUsed: true,
      });
      // Deepgram was skipped completely because circuit is OPEN; only Gemini was fetched
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain(
        'generativelanguage.googleapis.com',
      );

      const summary = await finOps.getSummary('inst-05');
      expect(summary.totalCalls).toBe(2);
      expect(summary.errorCalls).toBe(1);
      expect(summary.failoverCalls).toBe(1);
      expect(summary.byProvider.deepgram.errorCalls).toBe(1);
      expect(summary.byProvider.gemini.calls).toBe(1);
    });
  });

  describe('AiGatewayService.generateText()', () => {
    it('uses Gemini primary and records token-based FinOps cost', async () => {
      process.env.GEMINI_API_KEY = 'gem-key-123';
      process.env.OPENAI_API_KEY = 'sk-openai-123';

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: 'Great pronunciation!' }] } },
            ],
            usageMetadata: {
              promptTokenCount: 1_000,
              candidatesTokenCount: 500,
            },
          }),
          { status: 200 },
        ),
      );

      const result = await gateway.generateText(
        'Evaluate student sentence',
        'You are a coach.',
        { tenantId: 'inst-06', userId: 'stu-88' },
      );

      expect(result).toEqual({
        text: 'Great pronunciation!',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        cacheHit: false,
        failoverUsed: false,
        inputTokens: 1_000,
        outputTokens: 500,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const summary = await finOps.getSummary('inst-06');
      expect(summary.totalCalls).toBe(1);
      expect(summary.failoverCalls).toBe(0);
      expect(summary.byProvider.gemini.inputTokens).toBe(1_000);
      expect(summary.byProvider.gemini.outputTokens).toBe(500);
      expect(summary.totalCostUsd).toBeGreaterThan(0);
    });

    it('fails over across Gemini models (gemini-2.5-flash 503 -> gemini-2.0-flash 200) with failoverUsed: true', async () => {
      process.env.GEMINI_API_KEY = 'gem-key-123';

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        // gemini-2.5-flash fails twice (1 initial + 1 retry)
        .mockResolvedValueOnce(new Response('gemini 2.5 flash overloaded', { status: 503 }))
        .mockResolvedValueOnce(new Response('gemini 2.5 flash overloaded', { status: 503 }))
        // gemini-2.0-flash succeeds
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [
                { content: { parts: [{ text: 'Fallback Gemini response' }] } },
              ],
              usageMetadata: {
                promptTokenCount: 250,
                candidatesTokenCount: 80,
              },
            }),
            { status: 200 },
          ),
        );

      const result = await gateway.generateText(
        'Explain subjunctive mood',
        'You are a French tutor.',
        { tenantId: 'inst-06b', userId: 'stu-89' },
      );

      expect(result).toEqual({
        text: 'Fallback Gemini response',
        provider: 'gemini',
        model: 'gemini-2.0-flash',
        cacheHit: false,
        failoverUsed: true,
        inputTokens: 250,
        outputTokens: 80,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(String(fetchSpy.mock.calls[0][0])).toContain(
        '/models/gemini-2.5-flash:generateContent',
      );
      expect(String(fetchSpy.mock.calls[2][0])).toContain(
        '/models/gemini-2.0-flash:generateContent',
      );

      const summary = await finOps.getSummary('inst-06b');
      expect(summary.totalCalls).toBe(2);
      expect(summary.errorCalls).toBe(1);
      expect(summary.failoverCalls).toBe(1);
      expect(summary.byProvider.gemini.calls).toBe(2);
      expect(summary.byProvider.gemini.errorCalls).toBe(1);
    });

    it('uses per-model circuit breakers so tripping gemini-2.5-flash skips straight to gemini-2.0-flash', async () => {
      process.env.GEMINI_API_KEY = 'gem-key-123';

      // Trip only gemini:gemini-2.5-flash circuit breaker (failureThreshold = 5)
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('gemini 2.5 flash down', { status: 503 }),
      );
      for (let i = 0; i < 5; i++) {
        await expect(
          resilience.executeFetch(
            'gemini:gemini-2.5-flash',
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
            { method: 'POST' },
            { maxRetries: 0, failureThreshold: 5, cooldownMs: 30_000 },
          ),
        ).rejects.toThrow();
      }

      const snapshot25 = resilience
        .getCircuitSnapshots()
        .find((s) => s.provider === 'gemini:gemini-2.5-flash');
      expect(snapshot25?.state).toBe('OPEN');

      vi.restoreAllMocks();
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: 'Circuit failover works!' }] } },
            ],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40 },
          }),
          { status: 200 },
        ),
      );

      const result = await gateway.generateText('Hello', undefined, {
        tenantId: 'inst-cb',
      });

      expect(result).toEqual({
        text: 'Circuit failover works!',
        provider: 'gemini',
        model: 'gemini-2.0-flash',
        cacheHit: false,
        failoverUsed: true,
        inputTokens: 100,
        outputTokens: 40,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain(
        '/models/gemini-2.0-flash:generateContent',
      );
    });

    it('selects gemini-2.0-flash-lite first when tier is "fast"', async () => {
      process.env.GEMINI_API_KEY = 'gem-key-123';

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: 'Fast tier reply' }] } },
            ],
            usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 20 },
          }),
          { status: 200 },
        ),
      );

      const result = await gateway.generateText(
        'Quick check',
        'Be brief.',
        { tenantId: 'inst-fast', tier: 'fast' },
      );

      expect(result).toEqual({
        text: 'Fast tier reply',
        provider: 'gemini',
        model: 'gemini-2.0-flash-lite',
        cacheHit: false,
        failoverUsed: false,
        inputTokens: 50,
        outputTokens: 20,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain(
        '/models/gemini-2.0-flash-lite:generateContent',
      );
    });

    it('selects gemini-2.5-pro first when tier is "pro" and deduplicates GEMINI_MODEL in balanced tier', async () => {
      process.env.GEMINI_API_KEY = 'gem-key-123';

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Pro tier reply' }] } }],
              usageMetadata: { promptTokenCount: 60, candidatesTokenCount: 30 },
            }),
            { status: 200 },
          ),
        )
        // Balanced with GEMINI_MODEL=gemini-2.0-flash deduplicated: [gemini-2.0-flash, gemini-2.0-flash-lite]
        .mockResolvedValueOnce(new Response('2.0 flash down', { status: 429 }))
        .mockResolvedValueOnce(new Response('2.0 flash down', { status: 429 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Deduped lite reply' }] } }],
              usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 15 },
            }),
            { status: 200 },
          ),
        );

      const proResult = await gateway.generateText('Deep essay feedback', undefined, {
        tier: 'pro',
      });
      expect(proResult.model).toBe('gemini-2.5-pro');
      expect(proResult.failoverUsed).toBe(false);
      expect(String(fetchSpy.mock.calls[0][0])).toContain(
        '/models/gemini-2.5-pro:generateContent',
      );

      process.env.GEMINI_MODEL = 'gemini-2.0-flash';
      const dedupResult = await gateway.generateText('Dedupe check');
      expect(dedupResult.model).toBe('gemini-2.0-flash-lite');
      expect(dedupResult.failoverUsed).toBe(true);
      expect(String(fetchSpy.mock.calls[1][0])).toContain(
        '/models/gemini-2.0-flash:generateContent',
      );
      expect(String(fetchSpy.mock.calls[3][0])).toContain(
        '/models/gemini-2.0-flash-lite:generateContent',
      );
    });

    it('fails over from Gemini to OpenAI gpt-4o-mini on upstream error', async () => {
      process.env.GEMINI_API_KEY = 'gem-key-123';
      process.env.OPENAI_API_KEY = 'sk-openai-123';

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        // All 3 balanced Gemini models fail twice each (1 initial + 1 retry)
        .mockResolvedValueOnce(new Response('gemini 2.5 flash overloaded', { status: 503 }))
        .mockResolvedValueOnce(new Response('gemini 2.5 flash overloaded', { status: 503 }))
        .mockResolvedValueOnce(new Response('gemini 2.0 flash overloaded', { status: 503 }))
        .mockResolvedValueOnce(new Response('gemini 2.0 flash overloaded', { status: 503 }))
        .mockResolvedValueOnce(new Response('gemini 2.0 flash lite overloaded', { status: 503 }))
        .mockResolvedValueOnce(new Response('gemini 2.0 flash lite overloaded', { status: 503 }))
        // OpenAI succeeds
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              choices: [
                { message: { content: 'Try saying: Je suis etudiant.' } },
              ],
              usage: { prompt_tokens: 400, completion_tokens: 100 },
            }),
            { status: 200 },
          ),
        );

      const result = await gateway.generateText(
        'Correct my French',
        'You are a French tutor.',
        { tenantId: 'inst-07' },
      );

      expect(result).toEqual({
        text: 'Try saying: Je suis etudiant.',
        provider: 'openai',
        model: 'gpt-4o-mini',
        cacheHit: false,
        failoverUsed: true,
        inputTokens: 400,
        outputTokens: 100,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(7);
      expect(String(fetchSpy.mock.calls[6][0])).toBe(
        'https://api.openai.com/v1/chat/completions',
      );

      const summary = await finOps.getSummary('inst-07');
      expect(summary.totalCalls).toBe(4);
      expect(summary.errorCalls).toBe(3);
      expect(summary.failoverCalls).toBe(3);
      expect(summary.byProvider.gemini.errorCalls).toBe(3);
      expect(summary.byProvider.openai.calls).toBe(1);
      expect(summary.byProvider.openai.costUsd).toBeGreaterThan(0);
    });
  });

  describe('AiFinOpsService ring buffer & ledger persistence', () => {
    it('enforces max 500 ring buffer entries and lazily creates ai_usage_ledger once', async () => {
      for (let i = 0; i < 510; i++) {
        finOps.recordUsage({
          provider: 'deepgram',
          model: 'nova-2',
          operation: 'stt',
          tenantId: 'inst-ring',
          durationSeconds: 6,
          latencyMs: 120,
          status: 'success',
        });
      }

      // Allow async microtasks for DB writes to flush
      await new Promise((resolve) => setTimeout(resolve, 20));

      const summary = await finOps.getSummary('inst-ring');
      expect(summary.totalCalls).toBe(500);
      expect(loggerMock.log).toHaveBeenCalledTimes(510);

      // 1 CREATE TABLE IF NOT EXISTS + 510 parameterized INSERT calls
      expect(prismaMock.$executeRawUnsafe).toHaveBeenCalledTimes(511);
      const firstSql = String(prismaMock.$executeRawUnsafe.mock.calls[0][0]);
      expect(firstSql).toContain('CREATE TABLE IF NOT EXISTS ai_usage_ledger');
      const secondSql = String(prismaMock.$executeRawUnsafe.mock.calls[1][0]);
      expect(secondSql).toContain('INSERT INTO ai_usage_ledger');
    });

    it('never throws or blocks if PostgreSQL persistence fails', async () => {
      prismaMock.$executeRawUnsafe.mockRejectedValue(
        new Error('Connection refused'),
      );

      const record = finOps.recordUsage({
        provider: 'openai',
        model: 'gpt-4o-mini',
        operation: 'llm',
        inputTokens: 100,
        outputTokens: 50,
        latencyMs: 250,
        status: 'success',
      });

      expect(record.provider).toBe('openai');
      expect(record.estimatedCostUsd).toBeGreaterThan(0);

      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(loggerMock.warn).toHaveBeenCalled();
    });
  });
});
