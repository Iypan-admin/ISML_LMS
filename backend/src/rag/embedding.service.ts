import { Injectable, Optional } from '@nestjs/common';
import { BackendCacheService } from '../cache/backend-cache.service';
import {
  ResilienceExecuteOptions,
  ResilienceService,
  UpstreamHttpError,
  fetchWithTimeout,
} from '../common/resilience.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { AiFinOpsService } from '../ai/ai-finops.service';
import { estimateTokenCount } from './chunker';

export const EMBEDDING_DIMENSION = 768;
export const EMBEDDING_MODEL = 'gemini-embedding-001';
export const EMBEDDING_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const EMBEDDING_CACHE_L1_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const GEMINI_EMBEDDING_URL = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`;

const EMBEDDING_RESILIENCE_OPTIONS: ResilienceExecuteOptions = {
  timeoutMs: 8_000,
  maxRetries: 1,
  failureThreshold: 5,
  cooldownMs: 30_000,
  maxConcurrent: 15,
};

export interface EmbeddingContext {
  tenantId?: string;
  userId?: string;
}

export interface EmbeddingResult {
  embedding: number[];
  model: string;
  cached: boolean;
  fallback: boolean;
  dimensions: number;
}

function fnv1aHash(str: string, seed = 2166136261): number {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

export function normalizeVector(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const val = Number.isFinite(vec[i]) ? vec[i] : 0;
    sumSq += val * val;
  }
  if (sumSq <= 0) {
    const unit = new Array<number>(vec.length).fill(0);
    if (unit.length > 0) unit[0] = 1;
    return unit;
  }
  const invNorm = 1 / Math.sqrt(sumSq);
  return vec.map((v) => (Number.isFinite(v) ? v * invNorm : 0));
}

/**
 * Generates a deterministic normalized 768-d hash + character-trigram unit vector
 * so lexical/stem similarity still produces meaningful cosine scores offline.
 */
export function buildDeterministicFallbackEmbedding(
  text: string,
  dimension: number = EMBEDDING_DIMENSION,
): number[] {
  const vec = new Array<number>(dimension).fill(0);
  const normalized = (text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) {
    vec[0] = 1;
    return vec;
  }

  const projectFeature = (feature: string, weight: number) => {
    const h1 = fnv1aHash(feature, 0x811c9dc5);
    const h2 = fnv1aHash(feature, 0x9e3779b1);
    const idx = h1 % dimension;
    const sign = (h2 & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  // Word unigrams & bigrams
  const words = normalized.match(/[\p{L}\p{N}]+/gu) || [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    projectFeature(`w:${w}`, 2.0);

    // Character trigrams per word
    const padded = `^${w}$`;
    for (let j = 0; j <= padded.length - 3; j++) {
      projectFeature(`t:${padded.slice(j, j + 3)}`, 1.0);
    }

    if (i + 1 < words.length) {
      projectFeature(`b:${w}_${words[i + 1]}`, 1.5);
    }
  }

  // Sliding character trigrams across normalized string (captures CJK & punctuation boundaries)
  const chars = Array.from(normalized);
  for (let i = 0; i <= chars.length - 3; i++) {
    projectFeature(`c3:${chars[i]}${chars[i + 1]}${chars[i + 2]}`, 0.75);
  }
  if (chars.length < 3) {
    projectFeature(`raw:${normalized}`, 1.0);
  }

  return normalizeVector(vec);
}

@Injectable()
export class EmbeddingService {
  constructor(
    @Optional() private readonly resilience?: ResilienceService,
    @Optional() private readonly finOps?: AiFinOpsService,
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  async embedText(
    text: string,
    context?: EmbeddingContext,
  ): Promise<EmbeddingResult> {
    const normalizedText = String(text || '').trim();
    if (!normalizedText) {
      return {
        embedding: buildDeterministicFallbackEmbedding(''),
        model: 'deterministic-fallback-v1',
        cached: false,
        fallback: true,
        dimensions: EMBEDDING_DIMENSION,
      };
    }

    const cacheKey = BackendCacheService.hashKey('emb:v1', normalizedText);
    const cacheStartedAt = Date.now();
    try {
      const cached = await BackendCacheService.getDistributed<number[]>(
        cacheKey,
        EMBEDDING_CACHE_L1_TTL_MS,
      );
      if (
        cached?.value &&
        Array.isArray(cached.value) &&
        cached.value.length === EMBEDDING_DIMENSION
      ) {
        this.finOps?.recordUsage({
          provider: 'cache',
          model: cached.tier,
          operation: 'llm',
          tenantId: context?.tenantId,
          userId: context?.userId,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: Date.now() - cacheStartedAt,
          cacheHit: true,
          failoverUsed: false,
          status: 'success',
        });

        return {
          embedding: cached.value,
          model: EMBEDDING_MODEL,
          cached: true,
          fallback: false,
          dimensions: EMBEDDING_DIMENSION,
        };
      }
    } catch {
      // Proceed to live embedding provider on cache read error
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiKey) {
      return {
        embedding: buildDeterministicFallbackEmbedding(normalizedText),
        model: 'deterministic-fallback-v1',
        cached: false,
        fallback: true,
        dimensions: EMBEDDING_DIMENSION,
      };
    }

    const startedAt = Date.now();
    const inputTokens = estimateTokenCount(normalizedText);

    try {
      const url = `${GEMINI_EMBEDDING_URL}?key=${encodeURIComponent(geminiKey)}`;
      const init: RequestInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: { parts: [{ text: normalizedText }] },
          outputDimensionality: EMBEDDING_DIMENSION,
        }),
      };

      const res = await this.executeEmbeddingFetch(url, init);
      const json: any = await res.json();
      const rawValues: unknown = json?.embedding?.values;

      if (!Array.isArray(rawValues) || rawValues.length === 0) {
        throw new Error('Gemini embedding response missing embedding.values');
      }

      const sized = new Array<number>(EMBEDDING_DIMENSION).fill(0);
      for (let i = 0; i < Math.min(EMBEDDING_DIMENSION, rawValues.length); i++) {
        const num = Number(rawValues[i]);
        sized[i] = Number.isFinite(num) ? num : 0;
      }
      const normalizedVector = normalizeVector(sized);

      this.finOps?.recordUsage({
        provider: 'gemini',
        model: EMBEDDING_MODEL,
        operation: 'llm',
        tenantId: context?.tenantId,
        userId: context?.userId,
        inputTokens,
        outputTokens: 0,
        latencyMs: Date.now() - startedAt,
        cacheHit: false,
        failoverUsed: false,
        status: 'success',
      });

      await BackendCacheService.setDistributed(
        cacheKey,
        normalizedVector,
        EMBEDDING_CACHE_TTL_SECONDS,
      ).catch(() => {});

      return {
        embedding: normalizedVector,
        model: EMBEDDING_MODEL,
        cached: false,
        fallback: false,
        dimensions: EMBEDDING_DIMENSION,
      };
    } catch (err: any) {
      this.finOps?.recordUsage({
        provider: 'gemini',
        model: EMBEDDING_MODEL,
        operation: 'llm',
        tenantId: context?.tenantId,
        userId: context?.userId,
        inputTokens,
        outputTokens: 0,
        latencyMs: Date.now() - startedAt,
        cacheHit: false,
        failoverUsed: true,
        status: 'error',
      });

      this.logger?.warn(
        'Gemini embedding failed; using deterministic hash+trigram fallback',
        {
          model: EMBEDDING_MODEL,
          error: err?.message || String(err),
        },
        'EmbeddingService',
      );

      return {
        embedding: buildDeterministicFallbackEmbedding(normalizedText),
        model: 'deterministic-fallback-v1',
        cached: false,
        fallback: true,
        dimensions: EMBEDDING_DIMENSION,
      };
    }
  }

  async embedBatch(
    texts: string[],
    context?: EmbeddingContext,
    concurrency = 5,
  ): Promise<EmbeddingResult[]> {
    const results = new Array<EmbeddingResult>(texts.length);
    const batchSize = Math.max(1, concurrency);

    for (let i = 0; i < texts.length; i += batchSize) {
      const slice = texts.slice(i, i + batchSize);
      const batchRes = await Promise.all(
        slice.map((t) => this.embedText(t, context)),
      );
      for (let j = 0; j < batchRes.length; j++) {
        results[i + j] = batchRes[j];
      }
    }

    return results;
  }

  private async executeEmbeddingFetch(
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    const res = this.resilience
      ? await this.resilience.executeFetch(
          'gemini-embeddings',
          url,
          init,
          EMBEDDING_RESILIENCE_OPTIONS,
        )
      : await fetchWithTimeout(
          url,
          init,
          EMBEDDING_RESILIENCE_OPTIONS.timeoutMs,
        );

    if (!res.ok) {
      throw new UpstreamHttpError(
        'gemini-embeddings',
        res.status,
        `Upstream "gemini-embeddings" responded with HTTP ${res.status}`,
        res,
      );
    }

    return res;
  }
}
