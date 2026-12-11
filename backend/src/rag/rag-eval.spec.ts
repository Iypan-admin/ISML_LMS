import { ForbiddenException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { OutputGuardrailService } from '../ai/output-guardrail.service';
import { BackendCacheService } from '../cache/backend-cache.service';
import { AlertingService } from '../common/alerting.service';
import { AuditLogService } from '../common/audit-log.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { DurableJobQueueService } from '../queues/durable-job-queue.service';
import { EmbeddingService } from './embedding.service';
import {
  GOLDEN_EVAL_CASES,
  GOLDEN_SYLLABUS_DOCS,
} from './golden-dataset';
import {
  GOLDEN_EVAL_PASS_THRESHOLD_PCT,
  RagEvalService,
  computeDeterministicScores,
  parseJudgeJsonResponse,
} from './rag-eval.service';
import { RagController } from './rag.controller';
import { RagService } from './rag.service';

describe('RagEvalService & Golden Dataset Evaluation', () => {
  const originalEnv = { ...process.env };
  let loggerMock: {
    log: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    BackendCacheService.invalidate();
    BackendCacheService.attachRedis(null);

    loggerMock = {
      log: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    BackendCacheService.invalidate();
    BackendCacheService.attachRedis(null);
    vi.restoreAllMocks();
  });

  it('defines 10 curated golden evaluation cases spanning French A1, Japanese JLPT N5, Korean TOPIK I, and English grammar', () => {
    expect(GOLDEN_EVAL_CASES).toHaveLength(10);
    expect(GOLDEN_SYLLABUS_DOCS.length).toBeGreaterThanOrEqual(10);

    const languages = new Set(GOLDEN_EVAL_CASES.map((c) => c.language));
    expect(languages).toEqual(
      new Set(['French', 'Japanese', 'Korean', 'English']),
    );

    const docIds = new Set(GOLDEN_SYLLABUS_DOCS.map((d) => d.sourceId));
    for (const c of GOLDEN_EVAL_CASES) {
      expect(docIds.has(c.referenceDocId)).toBe(true);
      expect(c.expectedKeywords.length).toBeGreaterThanOrEqual(3);
      expect(c.groundTruthAnswer.trim().length).toBeGreaterThan(20);
    }
  });

  it('passes Golden Dataset evaluation with >= 95% accuracy in offline deterministic mode and records run + audit log', async () => {
    const ragService = new RagService(
      undefined,
      new EmbeddingService(),
      undefined,
      new OutputGuardrailService(),
      loggerMock as unknown as StructuredLoggerService,
    );
    const auditLog = new AuditLogService(
      undefined,
      loggerMock as unknown as StructuredLoggerService,
    );

    const evalService = new RagEvalService(
      ragService,
      undefined,
      auditLog,
      loggerMock as unknown as StructuredLoggerService,
    );

    const report = await evalService.runGoldenEvaluation({
      useLlmJudge: false,
      actorUserId: 'admin-1',
    });

    expect(report.totalCases).toBe(10);
    expect(report.judgeMode).toBe('deterministic');
    expect(report.accuracyPct).toBeGreaterThanOrEqual(
      GOLDEN_EVAL_PASS_THRESHOLD_PCT,
    );
    expect(report.passThresholdMet).toBe(true);
    expect(report.avgFaithfulness).toBeGreaterThanOrEqual(0.8);
    expect(report.avgRelevance).toBeGreaterThanOrEqual(0.8);
    expect(report.results.every((r) => r.retrievalHit)).toBe(true);

    const recentRuns = await evalService.getRecentRuns(5);
    expect(recentRuns).toHaveLength(1);
    expect(recentRuns[0].id).toBe(report.id);

    const auditEntries = await auditLog.listRecent('__golden_eval__', 10);
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0].action).toBe('RAG_GOLDEN_EVAL_RUN');
    expect(auditEntries[0].actorUserId).toBe('admin-1');
  });

  it('parses LLM-as-a-Judge JSON responses (including fenced JSON) and invokes AiGatewayService with fast tier', async () => {
    expect(
      parseJudgeJsonResponse(
        '{"faithfulness": 0.96, "relevance": 0.92, "reason": "Well grounded."}',
      ),
    ).toEqual({
      faithfulness: 0.96,
      relevance: 0.92,
      reason: 'Well grounded.',
    });

    expect(
      parseJudgeJsonResponse(
        '```json\n{"faithfulness": 1.2, "relevance": 0.88, "reason": "Clamped"}\n```',
      ),
    ).toEqual({
      faithfulness: 1,
      relevance: 0.88,
      reason: 'Clamped',
    });

    expect(parseJudgeJsonResponse('not json at all')).toBeNull();
    expect(parseJudgeJsonResponse('{"faithfulness": "bad"}')).toBeNull();

    process.env.GEMINI_API_KEY = 'test-gemini-key';

    const ragService = new RagService(
      undefined,
      new EmbeddingService(),
      undefined,
      new OutputGuardrailService(),
    );

    const aiGatewayMock = {
      generateText: vi.fn().mockResolvedValue({
        text: '```json\n{"faithfulness": 0.98, "relevance": 0.95, "reason": "Accurate and grounded."}\n```',
        provider: 'gemini',
        model: 'gemini-2.0-flash-lite',
        cacheHit: false,
        failoverUsed: false,
        inputTokens: 120,
        outputTokens: 25,
      }),
    };

    const evalService = new RagEvalService(
      ragService,
      aiGatewayMock as unknown as AiGatewayService,
      undefined,
      loggerMock as unknown as StructuredLoggerService,
    );

    const report = await evalService.runGoldenEvaluation({
      useLlmJudge: true,
      actorUserId: 'admin-2',
    });

    expect(aiGatewayMock.generateText).toHaveBeenCalledTimes(10);
    const [, , firstOptions] = aiGatewayMock.generateText.mock.calls[0];
    expect(firstOptions.tier).toBe('fast');
    expect(report.judgeMode).toBe('llm');
    expect(report.accuracyPct).toBe(100);
    expect(report.avgFaithfulness).toBeCloseTo(0.98, 2);
    expect(report.avgRelevance).toBeCloseTo(0.95, 2);
    expect(report.passThresholdMet).toBe(true);
  });

  it('detects low faithfulness and relevance on irrelevant or empty answers and flags passThresholdMet=false', async () => {
    const sampleCase = GOLDEN_EVAL_CASES[0];
    const sampleDoc = GOLDEN_SYLLABUS_DOCS[0];

    const irrelevantScore = computeDeterministicScores(
      sampleCase,
      'Quantum mechanics describes wave-particle duality of photons in a vacuum.',
      `${sampleDoc.title} ${sampleDoc.content}`,
      true,
    );
    expect(irrelevantScore.faithfulness).toBeLessThan(0.4);
    expect(irrelevantScore.relevance).toBeLessThan(0.3);

    const emptyScore = computeDeterministicScores(
      sampleCase,
      'No matching chunk was found in your enrolled syllabus.',
      '',
      false,
    );
    expect(emptyScore.faithfulness).toBe(0);
    expect(emptyScore.relevance).toBe(0);

    const failingRagMock = {
      ingestDocument: vi.fn().mockResolvedValue({
        sourceId: 'x',
        chunksIngested: 1,
        totalTokens: 20,
        pgvectorActive: false,
      }),
      askWithRag: vi.fn().mockResolvedValue({
        answer: 'Mars has two small moons named Phobos and Deimos.',
        citations: [
          {
            chunkId: 'c-1',
            sourceId: 'golden-fr-a1-greetings',
            title: sampleDoc.title,
            sessionNumber: 1,
            courseId: 'fr-a1',
            score: 0.9,
            excerpt: sampleDoc.content,
          },
        ],
        contextUsedTokens: 30,
        pgvectorActive: false,
      }),
    };

    const evalService = new RagEvalService(
      failingRagMock as unknown as RagService,
    );

    const report = await evalService.runGoldenEvaluation({
      useLlmJudge: false,
    });

    expect(report.passedCases).toBe(0);
    expect(report.accuracyPct).toBe(0);
    expect(report.passThresholdMet).toBe(false);
    expect(report.avgFaithfulness).toBeLessThan(0.4);
    expect(report.avgRelevance).toBeLessThan(0.3);
  });

  it('persists evaluation runs to rag_eval_runs via Prisma when connected', async () => {
    const executedSql: string[] = [];
    const prismaMock = {
      $executeRawUnsafe: vi.fn(async (sql: string) => {
        executedSql.push(sql);
        return 1;
      }),
      $queryRawUnsafe: vi.fn(async () => [
        {
          id: 'rag-eval-db-1',
          tenant_id: '__golden_eval__',
          actor_user_id: 'admin-1',
          judge_mode: 'deterministic',
          total_cases: 10,
          passed_cases: 10,
          accuracy_pct: 100,
          avg_faithfulness: 0.95,
          avg_relevance: 0.92,
          pass_threshold_met: true,
          results: [],
          duration_ms: 42,
          created_at: new Date('2026-12-11T00:00:00Z'),
        },
      ]),
    };

    const ragService = new RagService(undefined, new EmbeddingService());
    const evalService = new RagEvalService(
      ragService,
      undefined,
      undefined,
      undefined,
      prismaMock as unknown as PrismaService,
    );

    await evalService.runGoldenEvaluation({ actorUserId: 'admin-1' });
    const runs = await evalService.getRecentRuns(5);

    expect(
      executedSql.some((s) => s.includes('CREATE TABLE IF NOT EXISTS rag_eval_runs')),
    ).toBe(true);
    expect(
      executedSql.some((s) => s.includes('INSERT INTO rag_eval_runs')),
    ).toBe(true);
    expect(runs).toHaveLength(1);
    expect(runs[0].id).toBe('rag-eval-db-1');
    expect(runs[0].passThresholdMet).toBe(true);
  });

  it('enforces role-based access control on RagController GET/POST /eval', async () => {
    const ragService = new RagService(undefined, new EmbeddingService());
    const evalService = new RagEvalService(ragService);
    const controller = new RagController(ragService, undefined, evalService);

    await expect(
      controller.getEvalRuns({ user: { role: 'STUDENT' } }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      controller.runEval({ user: { role: 'TUTOR' } }, {}),
    ).rejects.toThrow(ForbiddenException);

    const postRes = await controller.runEval(
      { user: { role: 'SUPER_ADMIN', sub: 'admin-99' } },
      { useLlmJudge: false },
    );
    expect(postRes.status).toBe('success');
    expect(postRes.data?.passThresholdMet).toBe(true);

    const tutorGetRes = await controller.getEvalRuns(
      { user: { role: 'TUTOR' } },
      '5',
    );
    expect(tutorGetRes.status).toBe('success');
    expect(tutorGetRes.data.runs).toHaveLength(1);
    expect(tutorGetRes.data.prodEval).toBeDefined();
    expect(tutorGetRes.data.prodEval?.totalSamples).toBe(0);
  });

  it('samples live RAG turns into DurableJobQueueService ai_eval jobs and processes them via RagController handler', async () => {
    const queue = new DurableJobQueueService(
      undefined,
      loggerMock as unknown as StructuredLoggerService,
    );
    const ragService = new RagService(undefined, new EmbeddingService());
    const evalService = new RagEvalService(
      ragService,
      undefined,
      undefined,
      loggerMock as unknown as StructuredLoggerService,
      undefined,
      queue,
    );
    const controller = new RagController(ragService, queue, evalService);
    controller.onModuleInit();

    const sampleRes = await evalService.maybeSampleLiveTurn({
      question: 'How do you greet politely in French?',
      answer:
        'Based on Session 1 (French A1 Greetings), you say Bonjour for polite daytime greetings and Bonsoir in the evening.',
      contextText:
        'Session 1: French A1 Greetings. Say Bonjour for polite daytime greetings and Bonsoir in the evening.',
      tenantId: 'tenant-fr-1',
      courseId: 'fr-a1',
      force: true,
    });

    expect(sampleRes.sampled).toBe(true);
    expect(sampleRes.queued).toBe(true);
    expect(sampleRes.jobId).toBeTruthy();

    const processed = await queue.processDueJobs(10);
    expect(processed.processed).toBe(1);
    expect(processed.completed).toBe(1);

    const summary = await evalService.getProdEvalSummary();
    expect(summary.totalSamples).toBe(1);
    expect(summary.passedSamples).toBe(1);
    expect(summary.rollingAccuracyPct).toBe(100);
    expect(summary.avgFaithfulness).toBeGreaterThanOrEqual(0.7);
    expect(summary.avgRelevance).toBeGreaterThanOrEqual(0.7);
  });

  it('computes rolling prod accuracy and emits CRITICAL PROD_RAG_ACCURACY_DROP alert when totalSamples >= 5 and accuracy < 95%', async () => {
    const alerting = new AlertingService(
      loggerMock as unknown as StructuredLoggerService,
    );
    const emitSpy = vi.spyOn(alerting, 'emitAlert');
    const ragService = new RagService(undefined, new EmbeddingService());
    const evalService = new RagEvalService(
      ragService,
      undefined,
      undefined,
      loggerMock as unknown as StructuredLoggerService,
      undefined,
      undefined,
      alerting,
    );

    const goodContext =
      'Session 1 French Greetings: Bonjour means hello or good day. Bonsoir means good evening. Merci means thank you.';
    const goodQuestion = 'What do Bonjour and Bonsoir mean in French?';
    const goodAnswer =
      'In Session 1 French Greetings, Bonjour means hello or good day and Bonsoir means good evening.';

    // 4 passing samples -> < 5 samples, no alert yet
    for (let i = 0; i < 4; i++) {
      const res = await evalService.evaluateLiveSampleJob({
        question: goodQuestion,
        answer: goodAnswer,
        contextText: goodContext,
        tenantId: 'inst-alpha',
        courseId: 'fr-a1',
      });
      expect(res.passed).toBe(true);
    }
    expect(emitSpy).not.toHaveBeenCalled();

    // 5th sample is hallucinated/irrelevant -> 4/5 = 80% < 95% -> triggers CRITICAL PROD_RAG_ACCURACY_DROP
    const badRes = await evalService.evaluateLiveSampleJob({
      question: goodQuestion,
      answer:
        'Quantum electrodynamics describes photon scattering in particle accelerators.',
      contextText: goodContext,
      tenantId: 'inst-alpha',
      courseId: 'fr-a1',
    });

    expect(badRes.passed).toBe(false);
    expect(badRes.totalSamples).toBe(5);
    expect(badRes.rollingAccuracyPct).toBe(80);
    expect(emitSpy).toHaveBeenCalledTimes(1);
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'CRITICAL',
        code: 'PROD_RAG_ACCURACY_DROP',
        source: 'inst-alpha',
      }),
    );

    const summary = await evalService.getProdEvalSummary();
    expect(summary.totalSamples).toBe(5);
    expect(summary.passedSamples).toBe(4);
    expect(summary.rollingAccuracyPct).toBe(80);
    expect(summary.recentSamples).toHaveLength(5);
  });

  it('invokes non-blocking maybeSampleLiveTurn hook in RagService.askWithRag when generating a fresh LLM response', async () => {
    const aiGatewayMock = {
      generateText: vi.fn().mockResolvedValue({
        text: 'Based on Session 1, Bonjour is used for polite daytime greetings.',
        provider: 'gemini',
        model: 'gemini-2.0-flash',
        cacheHit: false,
        failoverUsed: false,
        inputTokens: 100,
        outputTokens: 20,
      }),
    };
    const ragEvalMock = {
      maybeSampleLiveTurn: vi.fn().mockResolvedValue({ sampled: false }),
    };

    const ragService = new RagService(
      undefined,
      new EmbeddingService(),
      aiGatewayMock as unknown as AiGatewayService,
      new OutputGuardrailService(),
      loggerMock as unknown as StructuredLoggerService,
      undefined,
      undefined,
      ragEvalMock as unknown as RagEvalService,
    );

    await ragService.ingestDocument({
      sourceId: 'fr-s1',
      title: 'French Greetings',
      content: 'Session 1: Bonjour is used for polite daytime greetings.',
      tenantId: 'tenant-1',
      courseId: 'fr-a1',
      sessionNumber: 1,
    });

    const res = await ragService.askWithRag('How do I greet in French?', {
      tenantId: 'tenant-1',
      courseId: 'fr-a1',
    });

    expect(res.provider).toBe('gemini');
    expect(ragEvalMock.maybeSampleLiveTurn).toHaveBeenCalledTimes(1);
    expect(ragEvalMock.maybeSampleLiveTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        question: 'How do I greet in French?',
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
      }),
    );
  });
});
