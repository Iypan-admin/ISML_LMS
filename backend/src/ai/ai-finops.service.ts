import * as crypto from 'crypto';
import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StructuredLoggerService } from '../common/structured-logger.service';

export type AiOperation = 'stt' | 'llm';
export type AiUsageStatus = 'success' | 'error';

export interface AiUnitPrice {
  perAudioMinuteUsd?: number;
  inputPer1MTokensUsd?: number;
  outputPer1MTokensUsd?: number;
}

export const AI_UNIT_PRICING: Record<string, AiUnitPrice> = {
  'deepgram:nova-2': {
    perAudioMinuteUsd: 0.0043,
  },
  'openai:whisper-1': {
    perAudioMinuteUsd: 0.006,
  },
  'gemini:flash': {
    inputPer1MTokensUsd: 0.075,
    outputPer1MTokensUsd: 0.3,
  },
  'gemini:gemini-2.5-flash': {
    inputPer1MTokensUsd: 0.075,
    outputPer1MTokensUsd: 0.3,
  },
  'openai:gpt-4o-mini': {
    inputPer1MTokensUsd: 0.15,
    outputPer1MTokensUsd: 0.6,
  },
};

export interface AiUsageEntryInput {
  provider: string;
  model: string;
  operation: AiOperation;
  tenantId?: string;
  userId?: string;
  durationSeconds?: number;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
  cacheHit?: boolean;
  failoverUsed?: boolean;
  status: AiUsageStatus;
}

export interface AiUsageRecord {
  id: string;
  provider: string;
  model: string;
  operation: AiOperation;
  tenantId?: string;
  userId?: string;
  durationSeconds: number;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
  cacheHit: boolean;
  failoverUsed: boolean;
  status: AiUsageStatus;
  createdAt: string;
}

export interface ProviderFallbackStatus {
  provider: string;
  configured: boolean;
}

export interface ProviderChainReadiness {
  primary: string;
  configured: boolean;
  fallbacks: ProviderFallbackStatus[];
}

export interface ProviderReadinessReport {
  stt: ProviderChainReadiness;
  llm: ProviderChainReadiness;
  failoverReady: boolean;
}

export interface ProviderUsageAggregate {
  calls: number;
  cacheHits: number;
  failoverCalls: number;
  errorCalls: number;
  costUsd: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  durationSeconds: number;
}

export interface AiFinOpsSummary {
  totalCalls: number;
  cacheHits: number;
  failoverCalls: number;
  errorCalls: number;
  totalCostUsd: number;
  byProvider: Record<string, ProviderUsageAggregate>;
}

const MAX_RING_BUFFER_SIZE = 500;

@Injectable()
export class AiFinOpsService {
  private readonly ringBuffer: AiUsageRecord[] = [];
  private tableEnsured = false;
  private ensureTablePromise: Promise<void> | null = null;

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  getProviderReadiness(): ProviderReadinessReport {
    const deepgramConfigured = Boolean(process.env.DEEPGRAM_API_KEY?.trim());
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const openaiConfigured = Boolean(process.env.OPENAI_API_KEY?.trim());

    const sttFallbacks: ProviderFallbackStatus[] = [
      { provider: 'openai', configured: openaiConfigured },
      { provider: 'gemini', configured: geminiConfigured },
    ];
    const llmFallbacks: ProviderFallbackStatus[] = [
      { provider: 'openai', configured: openaiConfigured },
    ];

    const sttHasFallback = sttFallbacks.some((f) => f.configured);
    const llmHasFallback = llmFallbacks.some((f) => f.configured);

    return {
      stt: {
        primary: 'deepgram',
        configured: deepgramConfigured,
        fallbacks: sttFallbacks,
      },
      llm: {
        primary: 'gemini',
        configured: geminiConfigured,
        fallbacks: llmFallbacks,
      },
      failoverReady: sttHasFallback && llmHasFallback,
    };
  }

  estimateCostUsd(entry: AiUsageEntryInput): number {
    if (entry.cacheHit || entry.provider === 'cache') {
      return 0;
    }

    const pricing = this.resolveUnitPricing(
      entry.provider,
      entry.model,
      entry.operation,
    );
    if (!pricing) {
      return 0;
    }

    let cost = 0;
    if (
      entry.durationSeconds &&
      entry.durationSeconds > 0 &&
      pricing.perAudioMinuteUsd !== undefined
    ) {
      cost += (entry.durationSeconds / 60) * pricing.perAudioMinuteUsd;
    }

    if (
      entry.inputTokens &&
      entry.inputTokens > 0 &&
      pricing.inputPer1MTokensUsd !== undefined
    ) {
      cost += (entry.inputTokens / 1_000_000) * pricing.inputPer1MTokensUsd;
    }

    if (
      entry.outputTokens &&
      entry.outputTokens > 0 &&
      pricing.outputPer1MTokensUsd !== undefined
    ) {
      cost += (entry.outputTokens / 1_000_000) * pricing.outputPer1MTokensUsd;
    }

    return Number(cost.toFixed(8));
  }

  recordUsage(entry: AiUsageEntryInput): AiUsageRecord {
    const estimatedCostUsd = this.estimateCostUsd(entry);
    const record: AiUsageRecord = {
      id: crypto.randomUUID(),
      provider: entry.provider,
      model: entry.model,
      operation: entry.operation,
      tenantId: entry.tenantId,
      userId: entry.userId,
      durationSeconds: entry.durationSeconds ?? 0,
      inputTokens: entry.inputTokens ?? 0,
      outputTokens: entry.outputTokens ?? 0,
      latencyMs: Math.max(0, Math.round(entry.latencyMs)),
      estimatedCostUsd,
      cacheHit: Boolean(entry.cacheHit),
      failoverUsed: Boolean(entry.failoverUsed),
      status: entry.status,
      createdAt: new Date().toISOString(),
    };

    if (this.ringBuffer.length >= MAX_RING_BUFFER_SIZE) {
      this.ringBuffer.shift();
    }
    this.ringBuffer.push(record);

    this.logger?.log(
      'AI usage recorded',
      {
        provider: record.provider,
        model: record.model,
        operation: record.operation,
        tenantId: record.tenantId,
        userId: record.userId,
        durationSeconds: record.durationSeconds,
        inputTokens: record.inputTokens,
        outputTokens: record.outputTokens,
        latencyMs: record.latencyMs,
        estimatedCostUsd: record.estimatedCostUsd,
        cacheHit: record.cacheHit,
        failoverUsed: record.failoverUsed,
        status: record.status,
      },
      'AiFinOpsService',
    );

    void this.persistLedgerRecord(record);
    return record;
  }

  async getSummary(tenantId?: string): Promise<AiFinOpsSummary> {
    const filtered = tenantId
      ? this.ringBuffer.filter((r) => r.tenantId === tenantId)
      : this.ringBuffer;

    const byProvider: Record<string, ProviderUsageAggregate> = {};
    let totalCalls = 0;
    let cacheHits = 0;
    let failoverCalls = 0;
    let errorCalls = 0;
    let totalCostUsd = 0;

    for (const r of filtered) {
      totalCalls += 1;
      if (r.cacheHit) cacheHits += 1;
      if (r.failoverUsed) failoverCalls += 1;
      if (r.status === 'error') errorCalls += 1;
      totalCostUsd += r.estimatedCostUsd;

      if (!byProvider[r.provider]) {
        byProvider[r.provider] = {
          calls: 0,
          cacheHits: 0,
          failoverCalls: 0,
          errorCalls: 0,
          costUsd: 0,
          totalLatencyMs: 0,
          avgLatencyMs: 0,
          inputTokens: 0,
          outputTokens: 0,
          durationSeconds: 0,
        };
      }

      const agg = byProvider[r.provider];
      agg.calls += 1;
      if (r.cacheHit) agg.cacheHits += 1;
      if (r.failoverUsed) agg.failoverCalls += 1;
      if (r.status === 'error') agg.errorCalls += 1;
      agg.costUsd = Number((agg.costUsd + r.estimatedCostUsd).toFixed(8));
      agg.totalLatencyMs += r.latencyMs;
      agg.avgLatencyMs = Math.round(agg.totalLatencyMs / agg.calls);
      agg.inputTokens += r.inputTokens;
      agg.outputTokens += r.outputTokens;
      agg.durationSeconds = Number(
        (agg.durationSeconds + r.durationSeconds).toFixed(3),
      );
    }

    return {
      totalCalls,
      cacheHits,
      failoverCalls,
      errorCalls,
      totalCostUsd: Number(totalCostUsd.toFixed(8)),
      byProvider,
    };
  }

  getRecentEntries(limit = 50): AiUsageRecord[] {
    return this.ringBuffer.slice(-Math.max(1, limit));
  }

  async getMonthlySpendUsd(tenantId: string): Promise<number> {
    const cleanTenantId = String(tenantId || '').trim();
    if (!cleanTenantId) {
      return 0;
    }

    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
    );
    const nextMonthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0),
    );

    if (
      this.canUseDatabase() &&
      typeof (this.prisma as any).$queryRawUnsafe === 'function'
    ) {
      try {
        const ready = await this.ensureLedgerTable();
        if (ready) {
          const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
            `SELECT COALESCE(SUM(estimated_cost_usd), 0) AS total_usd
             FROM ai_usage_ledger
             WHERE tenant_id = $1
               AND created_at >= $2
               AND created_at < $3`,
            cleanTenantId,
            monthStart,
            nextMonthStart,
          );
          const rawTotal =
            Array.isArray(rows) && rows[0]
              ? (rows[0].total_usd ?? rows[0].total ?? rows[0].sum ?? 0)
              : 0;
          const parsed = Number(rawTotal);
          if (Number.isFinite(parsed)) {
            return Number(parsed.toFixed(8));
          }
        }
      } catch (err: any) {
        this.logger?.warn(
          'Failed to query monthly AI spend from ledger, falling back to memory buffer',
          { error: err?.message || String(err), tenantId: cleanTenantId },
          'AiFinOpsService',
        );
      }
    }

    const startMs = monthStart.getTime();
    const endMs = nextMonthStart.getTime();
    let total = 0;
    for (const r of this.ringBuffer) {
      if (r.tenantId !== cleanTenantId) continue;
      const ts = Date.parse(r.createdAt);
      if (Number.isFinite(ts) && ts >= startMs && ts < endMs) {
        total += r.estimatedCostUsd;
      }
    }
    return Number(total.toFixed(8));
  }

  private canUseDatabase(): boolean {
    if (!this.prisma) {
      return false;
    }
    if (this.prisma instanceof PrismaService && !PrismaService.isConnected) {
      return false;
    }
    return typeof (this.prisma as any).$executeRawUnsafe === 'function';
  }

  private resolveUnitPricing(
    provider: string,
    model: string,
    operation: AiOperation,
  ): AiUnitPrice | undefined {
    const exactKey = `${provider}:${model}`;
    if (AI_UNIT_PRICING[exactKey]) {
      return AI_UNIT_PRICING[exactKey];
    }
    if (provider === 'gemini' && model.toLowerCase().includes('flash')) {
      return AI_UNIT_PRICING['gemini:flash'];
    }
    if (provider === 'deepgram') {
      return AI_UNIT_PRICING['deepgram:nova-2'];
    }
    if (provider === 'openai') {
      return operation === 'stt'
        ? AI_UNIT_PRICING['openai:whisper-1']
        : AI_UNIT_PRICING['openai:gpt-4o-mini'];
    }
    if (provider === 'gemini') {
      return AI_UNIT_PRICING['gemini:flash'];
    }
    return undefined;
  }

  private async ensureLedgerTable(): Promise<boolean> {
    if (this.tableEnsured) {
      return true;
    }
    if (
      !this.prisma ||
      typeof (this.prisma as any).$executeRawUnsafe !== 'function'
    ) {
      return false;
    }

    if (!this.ensureTablePromise) {
      this.ensureTablePromise = (async () => {
        await (this.prisma as any).$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS ai_usage_ledger (
            id TEXT PRIMARY KEY,
            provider TEXT NOT NULL,
            model TEXT NOT NULL,
            operation TEXT NOT NULL,
            tenant_id TEXT,
            user_id TEXT,
            duration_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
            input_tokens INTEGER NOT NULL DEFAULT 0,
            output_tokens INTEGER NOT NULL DEFAULT 0,
            latency_ms INTEGER NOT NULL DEFAULT 0,
            estimated_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
            cache_hit BOOLEAN NOT NULL DEFAULT FALSE,
            failover_used BOOLEAN NOT NULL DEFAULT FALSE,
            status TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `);
        this.tableEnsured = true;
      })().catch((err) => {
        this.ensureTablePromise = null;
        throw err;
      });
    }

    await this.ensureTablePromise;
    return this.tableEnsured;
  }

  private async persistLedgerRecord(record: AiUsageRecord): Promise<void> {
    if (
      !this.prisma ||
      typeof (this.prisma as any).$executeRawUnsafe !== 'function'
    ) {
      return;
    }

    try {
      const ready = await this.ensureLedgerTable();
      if (!ready) {
        return;
      }

      await (this.prisma as any).$executeRawUnsafe(
        `INSERT INTO ai_usage_ledger (
          id, provider, model, operation, tenant_id, user_id,
          duration_seconds, input_tokens, output_tokens, latency_ms,
          estimated_cost_usd, cache_hit, failover_used, status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        record.id,
        record.provider,
        record.model,
        record.operation,
        record.tenantId ?? null,
        record.userId ?? null,
        record.durationSeconds,
        record.inputTokens,
        record.outputTokens,
        record.latencyMs,
        record.estimatedCostUsd,
        record.cacheHit,
        record.failoverUsed,
        record.status,
        new Date(record.createdAt),
      );
    } catch (err: any) {
      this.logger?.warn(
        'Failed to persist AI usage entry to ledger',
        { error: err?.message || String(err), provider: record.provider },
        'AiFinOpsService',
      );
    }
  }
}
