import { randomUUID } from 'crypto';
import { forwardRef, Inject, Injectable, Optional } from '@nestjs/common';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { AlertingService } from '../common/alerting.service';
import { AuditLogService } from '../common/audit-log.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { DurableJobQueueService } from '../queues/durable-job-queue.service';
import {
  GOLDEN_EVAL_CASES,
  GOLDEN_EVAL_TENANT_ID,
  GOLDEN_SYLLABUS_DOCS,
  GoldenEvalCase,
} from './golden-dataset';
import { RagCitation, RagService } from './rag.service';

export const GOLDEN_EVAL_PASS_THRESHOLD_PCT = 95;
const CASE_PASS_SCORE_THRESHOLD = 0.7;
const MAX_EVAL_RUNS_RING = 50;
const MAX_PROD_EVAL_SAMPLES_RING = 200;
const DEFAULT_PROD_EVAL_SAMPLE_RATE = 0.1;

const STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'in',
  'on',
  'at',
  'to',
  'of',
  'and',
  'or',
  'for',
  'with',
  'by',
  'as',
  'that',
  'this',
  'it',
  'how',
  'what',
  'when',
  'where',
  'which',
  'who',
  'do',
  'does',
  'did',
  'you',
  'your',
  'use',
  'used',
  'based',
  'session',
]);

const CJK_CHAR_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;

export interface RunGoldenEvalOptions {
  useLlmJudge?: boolean;
  actorUserId?: string;
  tenantId?: string;
}

export interface JudgeScoreResult {
  faithfulness: number;
  relevance: number;
  reason?: string;
}

export interface RagEvalCaseResult {
  caseId: string;
  language: string;
  level: string;
  topic: string;
  question: string;
  answer: string;
  expectedDocId: string;
  retrievedDocIds: string[];
  retrievalHit: boolean;
  matchedKeywords: string[];
  expectedKeywords: string[];
  faithfulness: number;
  relevance: number;
  passed: boolean;
  judgeMode: 'llm' | 'deterministic';
  judgeReason?: string;
}

export interface RagEvalReport {
  id: string;
  tenantId: string;
  actorUserId: string | null;
  judgeMode: 'llm' | 'deterministic';
  totalCases: number;
  passedCases: number;
  accuracyPct: number;
  avgFaithfulness: number;
  avgRelevance: number;
  passThresholdMet: boolean;
  targetAccuracyPct: number;
  durationMs: number;
  createdAt: string;
  results: RagEvalCaseResult[];
}

export interface LiveTurnSampleInput {
  question: string;
  answer: string;
  contextText: string;
  tenantId?: string | null;
  courseId?: string | null;
  sampleRate?: number;
  force?: boolean;
}

export interface LiveEvalSamplePayload {
  question: string;
  answer: string;
  contextText: string;
  tenantId?: string | null;
  courseId?: string | null;
  sampledAt?: string;
  useLlmJudge?: boolean;
}

export interface ProdEvalSampleRecord {
  id: string;
  tenantId: string | null;
  courseId: string | null;
  question: string;
  answer: string;
  faithfulness: number;
  relevance: number;
  passed: boolean;
  judgeMode: 'llm' | 'deterministic';
  judgeReason?: string;
  createdAt: string;
}

export interface ProdEvalSummary {
  sampleRate: number;
  rollingAccuracyPct: number;
  totalSamples: number;
  passedSamples: number;
  avgFaithfulness: number;
  avgRelevance: number;
  recentSamples: ProdEvalSampleRecord[];
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(Math.max(0, Math.min(1, value)).toFixed(4));
}

export function normalizeForMatch(text: string): string {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeMultilingual(text: string): string[] {
  const normalized = normalizeForMatch(text);
  if (!normalized) return [];

  const rawTokens = normalized.match(/[\p{L}\p{N}]+/gu) || [];
  const tokens: string[] = [];

  for (const tok of rawTokens) {
    if (STOPWORDS.has(tok)) continue;
    if (/^\d+$/.test(tok)) continue;
    tokens.push(tok);

    if (CJK_CHAR_RE.test(tok)) {
      const chars = Array.from(tok);
      for (const ch of chars) {
        if (CJK_CHAR_RE.test(ch)) {
          tokens.push(ch);
        }
      }
      for (let i = 0; i < chars.length - 1; i++) {
        tokens.push(`${chars[i]}${chars[i + 1]}`);
      }
    }
  }

  return tokens;
}

export function parseJudgeJsonResponse(rawText: string): JudgeScoreResult | null {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonMatch = unfenced.match(/\{[\s\S]*\}/);
  const candidate = jsonMatch ? jsonMatch[0] : unfenced;

  try {
    const parsed = JSON.parse(candidate);
    if (!parsed || typeof parsed !== 'object') return null;

    const rawFaithfulness = Number(parsed.faithfulness);
    const rawRelevance = Number(parsed.relevance);
    if (!Number.isFinite(rawFaithfulness) || !Number.isFinite(rawRelevance)) {
      return null;
    }

    return {
      faithfulness: clamp01(rawFaithfulness),
      relevance: clamp01(rawRelevance),
      reason:
        typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim().slice(0, 300)
          : undefined,
    };
  } catch {
    return null;
  }
}

export function computeDeterministicScores(
  evalCase: GoldenEvalCase,
  answer: string,
  retrievedContext: string,
  retrievalHit: boolean,
): JudgeScoreResult {
  const cleanAnswer = String(answer || '').trim();
  if (!cleanAnswer || /no matching (?:syllabus )?chunk/i.test(cleanAnswer)) {
    return {
      faithfulness: 0,
      relevance: 0,
      reason: 'Empty or no-matching-context fallback answer.',
    };
  }

  const normalizedAnswer = normalizeForMatch(cleanAnswer);
  const answerTokens = tokenizeMultilingual(cleanAnswer);
  const uniqueAnswerTokens = Array.from(new Set(answerTokens));
  const contextTokens = new Set(tokenizeMultilingual(retrievedContext));
  const gtTokens = Array.from(
    new Set(tokenizeMultilingual(evalCase.groundTruthAnswer)),
  );
  const qTokens = Array.from(new Set(tokenizeMultilingual(evalCase.question)));

  const matchedAnswerKeywords = evalCase.expectedKeywords.filter((kw) =>
    normalizedAnswer.includes(normalizeForMatch(kw)),
  );
  const keywordCoverage =
    evalCase.expectedKeywords.length > 0
      ? matchedAnswerKeywords.length / evalCase.expectedKeywords.length
      : 1;

  // Faithfulness: share of answer tokens grounded in retrieved context
  let faithfulness = 0;
  if (contextTokens.size > 0 && uniqueAnswerTokens.length > 0) {
    const groundedCount = uniqueAnswerTokens.filter((t) =>
      contextTokens.has(t),
    ).length;
    const groundedRatio = groundedCount / uniqueAnswerTokens.length;
    faithfulness = clamp01(groundedRatio * 0.8 + (retrievalHit ? 0.2 : 0));
  }

  // Relevance: alignment with expected keywords, ground-truth answer, and question
  const answerTokenSet = new Set(answerTokens);
  const gtRecall =
    gtTokens.length > 0
      ? gtTokens.filter((t) => answerTokenSet.has(t)).length / gtTokens.length
      : 1;
  const qRecall =
    qTokens.length > 0
      ? qTokens.filter((t) => answerTokenSet.has(t)).length / qTokens.length
      : 1;

  const relevance = clamp01(
    keywordCoverage * 0.5 + gtRecall * 0.35 + qRecall * 0.15,
  );

  return {
    faithfulness,
    relevance,
    reason: `Deterministic score (keywords ${matchedAnswerKeywords.length}/${evalCase.expectedKeywords.length}, gtRecall ${gtRecall.toFixed(2)})`,
  };
}

export function computeLiveDeterministicScores(
  question: string,
  answer: string,
  contextText: string,
): JudgeScoreResult {
  const cleanAnswer = String(answer || '').trim();
  if (!cleanAnswer || /no matching (?:syllabus )?chunk/i.test(cleanAnswer)) {
    return {
      faithfulness: 0,
      relevance: 0,
      reason: 'Empty or no-matching-context fallback answer.',
    };
  }

  const normalizedAnswer = normalizeForMatch(cleanAnswer);
  const answerTokens = tokenizeMultilingual(cleanAnswer);
  const uniqueAnswerTokens = Array.from(new Set(answerTokens));
  const answerTokenSet = new Set(answerTokens);
  const contextTokens = new Set(tokenizeMultilingual(contextText));
  const questionTokens = Array.from(new Set(tokenizeMultilingual(question)));

  const groundedCount =
    contextTokens.size > 0 && uniqueAnswerTokens.length > 0
      ? uniqueAnswerTokens.filter((t) => contextTokens.has(t)).length
      : 0;
  const groundedRatio =
    uniqueAnswerTokens.length > 0 ? groundedCount / uniqueAnswerTokens.length : 0;

  const faithfulness =
    groundedCount > 0 ? clamp01(groundedRatio * 0.8 + 0.2) : 0;

  let qMatched = 0;
  for (const qTok of questionTokens) {
    if (answerTokenSet.has(qTok)) {
      qMatched += 1;
    } else if (
      qTok.length >= 4 &&
      normalizedAnswer.includes(qTok.slice(0, Math.min(qTok.length, 5)))
    ) {
      qMatched += 0.7;
    }
  }
  const qRecall = questionTokens.length > 0 ? qMatched / questionTokens.length : 1;
  const relevance = clamp01(
    qRecall * 0.4 + Math.min(1, groundedRatio * 1.15) * 0.6,
  );

  return {
    faithfulness,
    relevance,
    reason: `Live deterministic score (grounded ${(groundedRatio * 100).toFixed(0)}%, qRecall ${qRecall.toFixed(2)})`,
  };
}

@Injectable()
export class RagEvalService {
  private readonly ringBuffer: RagEvalReport[] = [];
  private readonly prodSamplesRing: ProdEvalSampleRecord[] = [];
  private tableReady = false;
  private tableInitPromise: Promise<boolean> | null = null;
  private prodSamplesTableReady = false;
  private prodSamplesTableInitPromise: Promise<boolean> | null = null;

  constructor(
    @Inject(forwardRef(() => RagService))
    private readonly ragService: RagService,
    @Optional() private readonly aiGateway?: AiGatewayService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly durableJobQueue?: DurableJobQueueService,
    @Optional() private readonly alerting?: AlertingService,
  ) {}

  async runGoldenEvaluation(
    options?: RunGoldenEvalOptions,
  ): Promise<RagEvalReport> {
    const startedAt = Date.now();
    const evalTenantId = options?.tenantId?.trim() || GOLDEN_EVAL_TENANT_ID;
    const actorUserId = options?.actorUserId?.trim() || null;

    for (const doc of GOLDEN_SYLLABUS_DOCS) {
      await this.ragService.ingestDocument({
        sourceId: doc.sourceId,
        title: doc.title,
        content: doc.content,
        tenantId: evalTenantId,
        courseId: doc.courseId,
        sessionNumber: doc.sessionNumber,
        skillType: doc.skillType,
        sourceType: 'GOLDEN_EVAL',
        metadata: {
          cefrLevel: doc.cefrLevel,
          language: doc.language,
        },
      });
    }

    const hasApiKey = Boolean(
      process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim(),
    );
    const useLlmJudge = Boolean(
      options?.useLlmJudge && this.aiGateway && hasApiKey,
    );

    const results: RagEvalCaseResult[] = [];
    for (const evalCase of GOLDEN_EVAL_CASES) {
      const askResult = await this.ragService.askWithRag(evalCase.question, {
        tenantId: evalTenantId,
        userId: actorUserId ?? undefined,
        courseId: evalCase.courseId,
        level: evalCase.level,
        topK: 3,
      });

      const caseResult = await this.evaluateCase(
        evalCase,
        askResult.answer,
        askResult.citations || [],
        {
          useLlmJudge,
          tenantId: evalTenantId,
          actorUserId: actorUserId ?? undefined,
        },
      );
      results.push(caseResult);
    }

    const totalCases = results.length;
    const passedCases = results.filter((r) => r.passed).length;
    const accuracyPct =
      totalCases > 0
        ? Number(((passedCases / totalCases) * 100).toFixed(2))
        : 0;
    const avgFaithfulness =
      totalCases > 0
        ? clamp01(
            results.reduce((sum, r) => sum + r.faithfulness, 0) / totalCases,
          )
        : 0;
    const avgRelevance =
      totalCases > 0
        ? clamp01(results.reduce((sum, r) => sum + r.relevance, 0) / totalCases)
        : 0;
    const passThresholdMet = accuracyPct >= GOLDEN_EVAL_PASS_THRESHOLD_PCT;
    const judgeMode: 'llm' | 'deterministic' = results.some(
      (r) => r.judgeMode === 'llm',
    )
      ? 'llm'
      : 'deterministic';

    const report: RagEvalReport = {
      id: `rag-eval-${randomUUID()}`,
      tenantId: evalTenantId,
      actorUserId,
      judgeMode,
      totalCases,
      passedCases,
      accuracyPct,
      avgFaithfulness,
      avgRelevance,
      passThresholdMet,
      targetAccuracyPct: GOLDEN_EVAL_PASS_THRESHOLD_PCT,
      durationMs: Math.max(1, Date.now() - startedAt),
      createdAt: new Date().toISOString(),
      results,
    };

    await this.persistRun(report);

    try {
      await this.auditLog?.record({
        tenantId: evalTenantId,
        actorUserId,
        action: 'RAG_GOLDEN_EVAL_RUN',
        resourceType: 'rag_eval_runs',
        resourceId: report.id,
        metadata: {
          judgeMode: report.judgeMode,
          totalCases: report.totalCases,
          passedCases: report.passedCases,
          accuracyPct: report.accuracyPct,
          avgFaithfulness: report.avgFaithfulness,
          avgRelevance: report.avgRelevance,
          passThresholdMet: report.passThresholdMet,
          durationMs: report.durationMs,
        },
      });
    } catch (err: any) {
      this.logger?.warn(
        'Failed recording AuditLog entry for RAG golden evaluation',
        { evalId: report.id, error: err?.message || String(err) },
        'RagEvalService',
      );
    }

    this.logger?.log(
      `Golden RAG evaluation completed: ${report.passedCases}/${report.totalCases} (${report.accuracyPct}%)`,
      {
        evalId: report.id,
        judgeMode: report.judgeMode,
        passThresholdMet: report.passThresholdMet,
        avgFaithfulness: report.avgFaithfulness,
        avgRelevance: report.avgRelevance,
      },
      'RagEvalService',
    );

    return report;
  }

  async evaluateCase(
    evalCase: GoldenEvalCase,
    answer: string,
    citations: RagCitation[],
    options?: {
      useLlmJudge?: boolean;
      tenantId?: string;
      actorUserId?: string;
    },
  ): Promise<RagEvalCaseResult> {
    const retrievedContext = citations
      .map((c) => `${c.title || ''} ${c.excerpt || ''}`.trim())
      .filter(Boolean)
      .join('\n');
    const normalizedRetrieved = normalizeForMatch(retrievedContext);
    const matchedKeywords = evalCase.expectedKeywords.filter((kw) =>
      normalizedRetrieved.includes(normalizeForMatch(kw)),
    );
    const keywordHitRatio =
      evalCase.expectedKeywords.length > 0
        ? matchedKeywords.length / evalCase.expectedKeywords.length
        : 1;
    const retrievedDocIds = citations.map((c) => c.sourceId);
    const docMatched = retrievedDocIds.includes(evalCase.referenceDocId);
    const retrievalHit =
      citations.length > 0 &&
      (docMatched ? keywordHitRatio >= 0.6 : keywordHitRatio >= 0.8);

    let judgeMode: 'llm' | 'deterministic' = 'deterministic';
    let score: JudgeScoreResult | null = null;

    if (options?.useLlmJudge && this.aiGateway) {
      score = await this.scoreWithLlmJudge(
        evalCase,
        answer,
        retrievedContext,
        options,
      );
      if (score) {
        judgeMode = 'llm';
      }
    }

    if (!score) {
      score = computeDeterministicScores(
        evalCase,
        answer,
        retrievedContext,
        retrievalHit,
      );
      judgeMode = 'deterministic';
    }

    const passed =
      retrievalHit &&
      score.faithfulness >= CASE_PASS_SCORE_THRESHOLD &&
      score.relevance >= CASE_PASS_SCORE_THRESHOLD;

    return {
      caseId: evalCase.id,
      language: evalCase.language,
      level: evalCase.level,
      topic: evalCase.topic,
      question: evalCase.question,
      answer,
      expectedDocId: evalCase.referenceDocId,
      retrievedDocIds,
      retrievalHit,
      matchedKeywords,
      expectedKeywords: evalCase.expectedKeywords,
      faithfulness: score.faithfulness,
      relevance: score.relevance,
      passed,
      judgeMode,
      judgeReason: score.reason,
    };
  }

  async getRecentRuns(limit = 10): Promise<RagEvalReport[]> {
    if (!Number.isFinite(limit) || limit <= 0) {
      return [];
    }
    const safeLimit = Math.max(1, Math.min(MAX_EVAL_RUNS_RING, Math.floor(limit)));

    if (await this.ensureTable()) {
      try {
        const prismaClient = this.getPrismaClient() as any;
        const rows: any[] = await prismaClient.$queryRawUnsafe(
          `SELECT id, tenant_id, actor_user_id, judge_mode, total_cases,
                  passed_cases, accuracy_pct, avg_faithfulness, avg_relevance,
                  pass_threshold_met, results, duration_ms, created_at
           FROM rag_eval_runs
           ORDER BY created_at DESC
           LIMIT $1`,
          safeLimit,
        );
        return (rows || []).map((row) => this.mapRow(row));
      } catch (err: any) {
        this.logger?.warn(
          `RagEvalService DB query failed, returning in-memory runs: ${err?.message || String(err)}`,
          undefined,
          'RagEvalService',
        );
      }
    }

    return this.ringBuffer.slice(0, safeLimit).map((r) => ({ ...r }));
  }

  private getConfiguredSampleRate(): number {
    const raw = process.env.PROD_EVAL_SAMPLE_RATE;
    if (raw === undefined || raw.trim() === '') {
      return DEFAULT_PROD_EVAL_SAMPLE_RATE;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      return DEFAULT_PROD_EVAL_SAMPLE_RATE;
    }
    return Math.max(0, Math.min(1, parsed));
  }

  async maybeSampleLiveTurn(
    input: LiveTurnSampleInput,
  ): Promise<{ sampled: boolean; queued?: boolean; jobId?: string }> {
    const rate =
      typeof input.sampleRate === 'number' && Number.isFinite(input.sampleRate)
        ? Math.max(0, Math.min(1, input.sampleRate))
        : this.getConfiguredSampleRate();

    if (!input.force) {
      if (rate <= 0 || Math.random() >= rate) {
        return { sampled: false };
      }
    }

    const payload: LiveEvalSamplePayload = {
      question: String(input.question || ''),
      answer: String(input.answer || ''),
      contextText: String(input.contextText || ''),
      tenantId: input.tenantId ?? null,
      courseId: input.courseId ?? null,
      sampledAt: new Date().toISOString(),
    };

    if (this.durableJobQueue) {
      try {
        const job = await this.durableJobQueue.enqueue({
          jobType: 'ai_eval',
          tenantId: payload.tenantId,
          payload,
        });
        return { sampled: true, queued: true, jobId: job.id };
      } catch (err: any) {
        this.logger?.warn(
          'Failed enqueuing ai_eval job; falling back to async in-process evaluation',
          { error: err?.message || String(err) },
          'RagEvalService',
        );
      }
    }

    void this.evaluateLiveSampleJob(payload).catch((err: any) => {
      this.logger?.warn(
        'Async fallback evaluateLiveSampleJob failed',
        { error: err?.message || String(err) },
        'RagEvalService',
      );
    });
    return { sampled: true, queued: false };
  }

  async evaluateLiveSampleJob(
    payload: LiveEvalSamplePayload,
  ): Promise<
    ProdEvalSampleRecord & { rollingAccuracyPct: number; totalSamples: number }
  > {
    const question = String(payload?.question || '');
    const answer = String(payload?.answer || '');
    const contextText = String(payload?.contextText || '');

    const hasApiKey = Boolean(
      process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim(),
    );

    let judgeMode: 'llm' | 'deterministic' = 'deterministic';
    let score: JudgeScoreResult | null = null;

    if (payload?.useLlmJudge !== false && hasApiKey && this.aiGateway) {
      score = await this.scoreLiveWithLlmJudge(question, answer, contextText, {
        tenantId: payload?.tenantId ?? undefined,
      });
      if (score) {
        judgeMode = 'llm';
      }
    }

    if (!score) {
      score = computeLiveDeterministicScores(question, answer, contextText);
      judgeMode = 'deterministic';
    }

    const passed =
      score.faithfulness >= CASE_PASS_SCORE_THRESHOLD &&
      score.relevance >= CASE_PASS_SCORE_THRESHOLD;

    const record: ProdEvalSampleRecord = {
      id: `rag-prod-${randomUUID()}`,
      tenantId: payload?.tenantId ?? null,
      courseId: payload?.courseId ?? null,
      question: question.slice(0, 1000),
      answer: answer.slice(0, 2000),
      faithfulness: score.faithfulness,
      relevance: score.relevance,
      passed,
      judgeMode,
      judgeReason: score.reason,
      createdAt: payload?.sampledAt || new Date().toISOString(),
    };

    await this.persistProdSample(record);

    const summary = await this.getProdEvalSummary();
    if (
      summary.totalSamples >= 5 &&
      summary.rollingAccuracyPct < GOLDEN_EVAL_PASS_THRESHOLD_PCT
    ) {
      try {
        await this.alerting?.emitAlert({
          severity: 'CRITICAL',
          code: 'PROD_RAG_ACCURACY_DROP',
          source: payload?.tenantId || 'rag-prod-eval',
          message: `Production RAG rolling accuracy dropped to ${summary.rollingAccuracyPct}% (${summary.passedSamples}/${summary.totalSamples} passed, threshold ${GOLDEN_EVAL_PASS_THRESHOLD_PCT}%).`,
          metadata: {
            tenantId: payload?.tenantId ?? null,
            courseId: payload?.courseId ?? null,
            rollingAccuracyPct: summary.rollingAccuracyPct,
            totalSamples: summary.totalSamples,
            passedSamples: summary.passedSamples,
            avgFaithfulness: summary.avgFaithfulness,
            avgRelevance: summary.avgRelevance,
          },
        });
      } catch (err: any) {
        this.logger?.warn(
          'Failed emitting PROD_RAG_ACCURACY_DROP alert',
          { error: err?.message || String(err) },
          'RagEvalService',
        );
      }
    }

    return {
      ...record,
      rollingAccuracyPct: summary.rollingAccuracyPct,
      totalSamples: summary.totalSamples,
    };
  }

  async getProdEvalSummary(recentLimit = 20): Promise<ProdEvalSummary> {
    const safeRecentLimit =
      Number.isFinite(recentLimit) && recentLimit > 0
        ? Math.min(MAX_PROD_EVAL_SAMPLES_RING, Math.floor(recentLimit))
        : 20;

    let samples: ProdEvalSampleRecord[] = this.prodSamplesRing.map((s) => ({
      ...s,
    }));

    if (await this.ensureProdSamplesTable()) {
      try {
        const client = this.getPrismaClient() as any;
        const rows: any[] = await client.$queryRawUnsafe(
          `SELECT id, tenant_id, course_id, question, answer,
                  faithfulness, relevance, passed, judge_mode, judge_reason, created_at
           FROM rag_prod_eval_samples
           ORDER BY created_at DESC
           LIMIT $1`,
          MAX_PROD_EVAL_SAMPLES_RING,
        );
        samples = (rows || []).map((row) => this.mapProdSampleRow(row));
      } catch (err: any) {
        this.logger?.warn(
          `RagEvalService prod sample DB query failed, using memory ring: ${err?.message || String(err)}`,
          undefined,
          'RagEvalService',
        );
      }
    }

    const totalSamples = samples.length;
    const passedSamples = samples.filter((s) => s.passed).length;
    const rollingAccuracyPct =
      totalSamples > 0
        ? Number(((passedSamples / totalSamples) * 100).toFixed(2))
        : 0;
    const avgFaithfulness =
      totalSamples > 0
        ? clamp01(
            samples.reduce((sum, s) => sum + s.faithfulness, 0) / totalSamples,
          )
        : 0;
    const avgRelevance =
      totalSamples > 0
        ? clamp01(
            samples.reduce((sum, s) => sum + s.relevance, 0) / totalSamples,
          )
        : 0;

    return {
      sampleRate: this.getConfiguredSampleRate(),
      rollingAccuracyPct,
      totalSamples,
      passedSamples,
      avgFaithfulness,
      avgRelevance,
      recentSamples: samples.slice(0, safeRecentLimit),
    };
  }

  private async scoreLiveWithLlmJudge(
    question: string,
    answer: string,
    contextText: string,
    options?: { tenantId?: string },
  ): Promise<JudgeScoreResult | null> {
    if (!this.aiGateway) return null;

    const systemInstruction = [
      'You are an impartial production RAG quality evaluator.',
      'Score the candidate answer on two metrics between 0.0 and 1.0:',
      '1) faithfulness: Are all claims supported by <retrieved_context> without hallucination?',
      '2) relevance: Does the answer directly and helpfully address <question>?',
      'Respond with ONLY strict JSON: {"faithfulness": <number>, "relevance": <number>, "reason": "<short string>"}.',
    ].join(' ');

    const prompt = [
      `<question>\n${question}\n</question>`,
      `<retrieved_context>\n${contextText || '(empty)'}\n</retrieved_context>`,
      `<candidate_answer>\n${answer || '(empty)'}\n</candidate_answer>`,
    ].join('\n\n');

    try {
      const llmRes = await this.aiGateway.generateText(prompt, systemInstruction, {
        tier: 'fast',
        temperature: 0,
        maxOutputTokens: 220,
        tenantId: options?.tenantId,
      });

      if (!llmRes || llmRes.provider === 'none' || !llmRes.text?.trim()) {
        return null;
      }

      return parseJudgeJsonResponse(llmRes.text);
    } catch (err: any) {
      this.logger?.warn(
        'Live LLM-as-a-Judge call failed; falling back to deterministic scoring',
        { error: err?.message || String(err) },
        'RagEvalService',
      );
      return null;
    }
  }

  private async scoreWithLlmJudge(
    evalCase: GoldenEvalCase,
    answer: string,
    retrievedContext: string,
    options?: { tenantId?: string; actorUserId?: string },
  ): Promise<JudgeScoreResult | null> {
    if (!this.aiGateway) return null;

    const systemInstruction = [
      'You are an impartial RAG quality evaluator.',
      'Score the candidate answer on two metrics between 0.0 and 1.0:',
      '1) faithfulness: Are all claims supported by <retrieved_context> without hallucination?',
      '2) relevance: Does the answer accurately address <question> and align with <ground_truth>?',
      'Respond with ONLY strict JSON: {"faithfulness": <number>, "relevance": <number>, "reason": "<short string>"}.',
    ].join(' ');

    const prompt = [
      `<question>\n${evalCase.question}\n</question>`,
      `<retrieved_context>\n${retrievedContext || '(empty)'}\n</retrieved_context>`,
      `<ground_truth>\n${evalCase.groundTruthAnswer}\n</ground_truth>`,
      `<candidate_answer>\n${answer || '(empty)'}\n</candidate_answer>`,
    ].join('\n\n');

    try {
      const llmRes = await this.aiGateway.generateText(prompt, systemInstruction, {
        tier: 'fast',
        temperature: 0,
        maxOutputTokens: 220,
        tenantId: options?.tenantId,
        userId: options?.actorUserId,
      });

      if (!llmRes || llmRes.provider === 'none' || !llmRes.text?.trim()) {
        return null;
      }

      return parseJudgeJsonResponse(llmRes.text);
    } catch (err: any) {
      this.logger?.warn(
        'LLM-as-a-Judge call failed; falling back to deterministic scoring',
        { caseId: evalCase.id, error: err?.message || String(err) },
        'RagEvalService',
      );
      return null;
    }
  }

  private getPrismaClient(): PrismaService | undefined {
    return this.prisma ?? (this.ragService as any)?.prisma;
  }

  private canUseDatabase(): boolean {
    const client = this.getPrismaClient();
    if (!client) return false;
    if (client instanceof PrismaService && !PrismaService.isConnected) {
      return false;
    }
    return (
      typeof (client as any).$executeRawUnsafe === 'function' &&
      typeof (client as any).$queryRawUnsafe === 'function'
    );
  }

  private async ensureTable(): Promise<boolean> {
    if (!this.canUseDatabase()) {
      return false;
    }
    if (this.tableReady) {
      return true;
    }
    if (!this.tableInitPromise) {
      this.tableInitPromise = (async () => {
        try {
          const client = this.getPrismaClient() as any;
          await client.$executeRawUnsafe(`
            CREATE TABLE IF NOT EXISTS rag_eval_runs (
              id TEXT PRIMARY KEY,
              tenant_id TEXT NOT NULL,
              actor_user_id TEXT,
              judge_mode TEXT NOT NULL,
              total_cases INT NOT NULL,
              passed_cases INT NOT NULL,
              accuracy_pct DOUBLE PRECISION NOT NULL,
              avg_faithfulness DOUBLE PRECISION NOT NULL,
              avg_relevance DOUBLE PRECISION NOT NULL,
              pass_threshold_met BOOLEAN NOT NULL,
              results JSONB NOT NULL,
              duration_ms INT NOT NULL,
              created_at TIMESTAMPTZ DEFAULT NOW()
            );
          `);
          this.tableReady = true;
          return true;
        } catch (err: any) {
          this.logger?.warn(
            `RagEvalService table DDL failed, using memory ring fallback: ${err?.message || String(err)}`,
            undefined,
            'RagEvalService',
          );
          return false;
        } finally {
          this.tableInitPromise = null;
        }
      })();
    }
    return this.tableInitPromise;
  }

  private async persistRun(report: RagEvalReport): Promise<void> {
    this.ringBuffer.unshift(report);
    if (this.ringBuffer.length > MAX_EVAL_RUNS_RING) {
      this.ringBuffer.length = MAX_EVAL_RUNS_RING;
    }

    if (await this.ensureTable()) {
      try {
        const client = this.getPrismaClient() as any;
        await client.$executeRawUnsafe(
          `INSERT INTO rag_eval_runs (
            id, tenant_id, actor_user_id, judge_mode, total_cases,
            passed_cases, accuracy_pct, avg_faithfulness, avg_relevance,
            pass_threshold_met, results, duration_ms, created_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            $6, $7, $8, $9,
            $10, $11::jsonb, $12, $13
          )`,
          report.id,
          report.tenantId,
          report.actorUserId,
          report.judgeMode,
          report.totalCases,
          report.passedCases,
          report.accuracyPct,
          report.avgFaithfulness,
          report.avgRelevance,
          report.passThresholdMet,
          JSON.stringify(report.results),
          report.durationMs,
          new Date(report.createdAt),
        );
      } catch (err: any) {
        this.logger?.warn(
          `RagEvalService DB insert failed, retained in memory ring: ${err?.message || String(err)}`,
          { evalId: report.id },
          'RagEvalService',
        );
      }
    }
  }

  private mapRow(row: any): RagEvalReport {
    let parsedResults: RagEvalCaseResult[] = [];
    if (typeof row.results === 'string') {
      try {
        parsedResults = JSON.parse(row.results);
      } catch {
        parsedResults = [];
      }
    } else if (Array.isArray(row.results)) {
      parsedResults = row.results;
    }

    let createdAtIso: string;
    if (row.created_at instanceof Date) {
      createdAtIso = row.created_at.toISOString();
    } else if (row.created_at) {
      const parsed = new Date(row.created_at);
      createdAtIso = Number.isNaN(parsed.getTime())
        ? String(row.created_at)
        : parsed.toISOString();
    } else {
      createdAtIso = new Date().toISOString();
    }

    const accuracyPct = Number(row.accuracy_pct ?? 0);

    return {
      id: String(row.id),
      tenantId: String(row.tenant_id ?? GOLDEN_EVAL_TENANT_ID),
      actorUserId: row.actor_user_id ?? null,
      judgeMode: row.judge_mode === 'llm' ? 'llm' : 'deterministic',
      totalCases: Number(row.total_cases ?? parsedResults.length),
      passedCases: Number(row.passed_cases ?? 0),
      accuracyPct,
      avgFaithfulness: Number(row.avg_faithfulness ?? 0),
      avgRelevance: Number(row.avg_relevance ?? 0),
      passThresholdMet:
        typeof row.pass_threshold_met === 'boolean'
          ? row.pass_threshold_met
          : accuracyPct >= GOLDEN_EVAL_PASS_THRESHOLD_PCT,
      targetAccuracyPct: GOLDEN_EVAL_PASS_THRESHOLD_PCT,
      durationMs: Number(row.duration_ms ?? 0),
      createdAt: createdAtIso,
      results: parsedResults,
    };
  }

  private async ensureProdSamplesTable(): Promise<boolean> {
    if (!this.canUseDatabase()) {
      return false;
    }
    if (this.prodSamplesTableReady) {
      return true;
    }
    if (!this.prodSamplesTableInitPromise) {
      this.prodSamplesTableInitPromise = (async () => {
        try {
          const client = this.getPrismaClient() as any;
          await client.$executeRawUnsafe(`
            CREATE TABLE IF NOT EXISTS rag_prod_eval_samples (
              id TEXT PRIMARY KEY,
              tenant_id TEXT,
              course_id TEXT,
              question TEXT NOT NULL,
              answer TEXT NOT NULL,
              faithfulness DOUBLE PRECISION NOT NULL,
              relevance DOUBLE PRECISION NOT NULL,
              passed BOOLEAN NOT NULL,
              judge_mode TEXT NOT NULL,
              judge_reason TEXT,
              created_at TIMESTAMPTZ DEFAULT NOW()
            );
          `);
          this.prodSamplesTableReady = true;
          return true;
        } catch (err: any) {
          this.logger?.warn(
            `RagEvalService prod samples table DDL failed, using memory ring fallback: ${err?.message || String(err)}`,
            undefined,
            'RagEvalService',
          );
          return false;
        } finally {
          this.prodSamplesTableInitPromise = null;
        }
      })();
    }
    return this.prodSamplesTableInitPromise;
  }

  private async persistProdSample(record: ProdEvalSampleRecord): Promise<void> {
    this.prodSamplesRing.unshift(record);
    if (this.prodSamplesRing.length > MAX_PROD_EVAL_SAMPLES_RING) {
      this.prodSamplesRing.length = MAX_PROD_EVAL_SAMPLES_RING;
    }

    if (await this.ensureProdSamplesTable()) {
      try {
        const client = this.getPrismaClient() as any;
        await client.$executeRawUnsafe(
          `INSERT INTO rag_prod_eval_samples (
            id, tenant_id, course_id, question, answer,
            faithfulness, relevance, passed, judge_mode, judge_reason, created_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            $6, $7, $8, $9, $10, $11
          )`,
          record.id,
          record.tenantId,
          record.courseId,
          record.question,
          record.answer,
          record.faithfulness,
          record.relevance,
          record.passed,
          record.judgeMode,
          record.judgeReason ?? null,
          new Date(record.createdAt),
        );
      } catch (err: any) {
        this.logger?.warn(
          `RagEvalService prod sample DB insert failed, retained in memory ring: ${err?.message || String(err)}`,
          { sampleId: record.id },
          'RagEvalService',
        );
      }
    }
  }

  private mapProdSampleRow(row: any): ProdEvalSampleRecord {
    let createdAtIso: string;
    if (row.created_at instanceof Date) {
      createdAtIso = row.created_at.toISOString();
    } else if (row.created_at) {
      const parsed = new Date(row.created_at);
      createdAtIso = Number.isNaN(parsed.getTime())
        ? String(row.created_at)
        : parsed.toISOString();
    } else {
      createdAtIso = new Date().toISOString();
    }

    return {
      id: String(row.id),
      tenantId: row.tenant_id ?? null,
      courseId: row.course_id ?? null,
      question: String(row.question ?? ''),
      answer: String(row.answer ?? ''),
      faithfulness: Number(row.faithfulness ?? 0),
      relevance: Number(row.relevance ?? 0),
      passed: Boolean(row.passed),
      judgeMode: row.judge_mode === 'llm' ? 'llm' : 'deterministic',
      judgeReason: row.judge_reason ?? undefined,
      createdAt: createdAtIso,
    };
  }
}
