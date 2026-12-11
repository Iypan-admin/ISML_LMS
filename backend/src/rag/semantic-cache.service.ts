import * as crypto from 'crypto';
import { Injectable, Optional } from '@nestjs/common';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { EMBEDDING_DIMENSION, normalizeVector } from './embedding.service';

export const DEFAULT_SEMANTIC_CACHE_MIN_SIMILARITY = 0.92;
export const DEFAULT_SEMANTIC_CACHE_TTL_SECONDS = 21_600; // 6 hours
const MAX_MEMORY_CACHE_ENTRIES = 2_000;

export interface SemanticCacheLookupOptions {
  tenantId?: string | null;
  courseId?: string | null;
  minSimilarity?: number;
}

export interface SemanticCacheStoreInput {
  queryText: string;
  embedding: number[];
  answer: string;
  citations?: any[];
  tenantId?: string | null;
  courseId?: string | null;
  ttlSeconds?: number;
}

export interface SemanticCacheHit {
  id: string;
  queryText: string;
  answer: string;
  citations: any[];
  similarity: number;
  tenantId: string | null;
  courseId: string | null;
  createdAt: Date;
  expiresAt: Date;
  pgvectorActive: boolean;
}

export interface SemanticCacheStoreResult {
  id: string;
  expiresAt: Date;
  pgvectorActive: boolean;
}

interface StoredSemanticCacheEntry {
  id: string;
  tenantId: string | null;
  courseId: string | null;
  queryText: string;
  answerText: string;
  citations: any[];
  embedding: number[];
  expiresAt: Date;
  createdAt: Date;
}

export function toPgVectorLiteral(vec: number[]): string {
  const safe = new Array<number>(EMBEDDING_DIMENSION).fill(0);
  for (let i = 0; i < Math.min(EMBEDDING_DIMENSION, vec.length); i++) {
    safe[i] = Number.isFinite(vec[i]) ? Number(vec[i].toFixed(8)) : 0;
  }
  return `[${safe.join(',')}]`;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i] || 0;
    const vb = b[i] || 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA <= 0 || normB <= 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

@Injectable()
export class SemanticCacheService {
  private readonly memoryStore = new Map<string, StoredSemanticCacheEntry>();
  private pgvectorActive = false;
  private schemaInitPromise: Promise<boolean> | null = null;

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  isPgVectorActive(): boolean {
    return this.pgvectorActive;
  }

  private isPrismaSqlAvailable(): boolean {
    if (
      !this.prisma ||
      typeof (this.prisma as any).$executeRawUnsafe !== 'function'
    ) {
      return false;
    }
    if (this.prisma instanceof PrismaService && !PrismaService.isConnected) {
      return false;
    }
    return true;
  }

  async ensureSchema(): Promise<boolean> {
    if (this.pgvectorActive) {
      return true;
    }
    if (!this.isPrismaSqlAvailable()) {
      this.pgvectorActive = false;
      return false;
    }

    if (!this.schemaInitPromise) {
      this.schemaInitPromise = (async () => {
        try {
          const exec = (this.prisma as any).$executeRawUnsafe.bind(this.prisma);
          await exec(`CREATE EXTENSION IF NOT EXISTS vector;`);
          await exec(`
            CREATE TABLE IF NOT EXISTS rag_semantic_cache (
              id TEXT PRIMARY KEY,
              tenant_id TEXT,
              course_id TEXT,
              query_text TEXT NOT NULL,
              answer_text TEXT NOT NULL,
              citations JSONB,
              embedding vector(${EMBEDDING_DIMENSION}),
              expires_at TIMESTAMPTZ NOT NULL,
              created_at TIMESTAMPTZ DEFAULT NOW()
            );
          `);
          await exec(`
            CREATE INDEX IF NOT EXISTS idx_rag_semantic_cache_embedding_hnsw
            ON rag_semantic_cache USING hnsw (embedding vector_cosine_ops);
          `);
          await exec(`
            CREATE INDEX IF NOT EXISTS idx_rag_semantic_cache_scope_expires
            ON rag_semantic_cache (tenant_id, course_id, expires_at);
          `);

          this.pgvectorActive = true;
          return true;
        } catch (err: any) {
          this.pgvectorActive = false;
          this.schemaInitPromise = null;
          this.logger?.warn(
            'pgvector semantic cache schema unavailable; using in-memory cosine fallback',
            { error: err?.message || String(err) },
            'SemanticCacheService',
          );
          return false;
        }
      })();
    }

    return this.schemaInitPromise;
  }

  async lookup(
    embedding: number[],
    options?: SemanticCacheLookupOptions,
  ): Promise<SemanticCacheHit | null> {
    if (!Array.isArray(embedding) || embedding.length === 0) {
      return null;
    }

    const minSimilarity =
      typeof options?.minSimilarity === 'number' &&
      Number.isFinite(options.minSimilarity)
        ? options.minSimilarity
        : DEFAULT_SEMANTIC_CACHE_MIN_SIMILARITY;
    const tenantScope = options?.tenantId ?? null;
    const courseScope = options?.courseId ?? null;
    const normalizedQuery = normalizeVector(embedding);

    const pgReady = await this.ensureSchema();
    if (
      pgReady &&
      typeof (this.prisma as any)?.$queryRawUnsafe === 'function'
    ) {
      try {
        const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
          `
          SELECT
            id,
            tenant_id,
            course_id,
            query_text,
            answer_text,
            citations,
            expires_at,
            created_at,
            (1 - (embedding <=> $1::vector)) AS similarity
          FROM rag_semantic_cache
          WHERE embedding IS NOT NULL
            AND expires_at > NOW()
            AND tenant_id IS NOT DISTINCT FROM $2
            AND course_id IS NOT DISTINCT FROM $3
            AND (1 - (embedding <=> $1::vector)) >= $4
          ORDER BY embedding <=> $1::vector ASC
          LIMIT 1;
          `,
          toPgVectorLiteral(normalizedQuery),
          tenantScope,
          courseScope,
          minSimilarity,
        );

        const row = rows?.[0];
        if (!row) {
          return null;
        }

        const similarity = Number(row.similarity ?? 0);
        if (similarity < minSimilarity) {
          return null;
        }
        if (
          row.tenant_id !== undefined &&
          (row.tenant_id ?? null) !== tenantScope
        ) {
          return null;
        }
        if (
          row.course_id !== undefined &&
          (row.course_id ?? null) !== courseScope
        ) {
          return null;
        }
        if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
          return null;
        }

        let citations: any[] = [];
        if (typeof row.citations === 'string') {
          try {
            const parsed = JSON.parse(row.citations);
            citations = Array.isArray(parsed) ? parsed : [];
          } catch {
            citations = [];
          }
        } else if (Array.isArray(row.citations)) {
          citations = row.citations;
        }

        return {
          id: String(row.id),
          queryText: String(row.query_text ?? ''),
          answer: String(row.answer_text ?? ''),
          citations,
          similarity: Number(similarity.toFixed(6)),
          tenantId: row.tenant_id ?? null,
          courseId: row.course_id ?? null,
          createdAt: row.created_at ? new Date(row.created_at) : new Date(),
          expiresAt: row.expires_at
            ? new Date(row.expires_at)
            : new Date(Date.now() + DEFAULT_SEMANTIC_CACHE_TTL_SECONDS * 1000),
          pgvectorActive: true,
        };
      } catch (err: any) {
        this.logger?.warn(
          'pgvector semantic cache lookup failed; falling back to in-memory cosine store',
          { error: err?.message || String(err) },
          'SemanticCacheService',
        );
      }
    }

    return this.lookupFromMemory(
      normalizedQuery,
      tenantScope,
      courseScope,
      minSimilarity,
    );
  }

  async store(
    input: SemanticCacheStoreInput,
  ): Promise<SemanticCacheStoreResult> {
    const now = Date.now();
    const ttlSeconds =
      typeof input.ttlSeconds === 'number' && Number.isFinite(input.ttlSeconds)
        ? input.ttlSeconds
        : DEFAULT_SEMANTIC_CACHE_TTL_SECONDS;
    const expiresAt = new Date(now + ttlSeconds * 1000);

    if (!Array.isArray(input.embedding) || input.embedding.length === 0) {
      return {
        id: '',
        expiresAt,
        pgvectorActive: this.pgvectorActive,
      };
    }

    const id = crypto.randomUUID();
    const tenantId = input.tenantId ?? null;
    const courseId = input.courseId ?? null;
    const normalizedEmbedding = normalizeVector(input.embedding);
    const citations = Array.isArray(input.citations) ? input.citations : [];

    this.evictExpiredOrOldestMemoryEntries(now);

    const record: StoredSemanticCacheEntry = {
      id,
      tenantId,
      courseId,
      queryText: String(input.queryText || ''),
      answerText: String(input.answer || ''),
      citations,
      embedding: normalizedEmbedding,
      expiresAt,
      createdAt: new Date(now),
    };
    this.memoryStore.set(id, record);

    const pgReady = await this.ensureSchema();
    if (pgReady && this.isPrismaSqlAvailable()) {
      try {
        await (this.prisma as any).$executeRawUnsafe(
          `
          INSERT INTO rag_semantic_cache (
            id, tenant_id, course_id, query_text, answer_text,
            citations, embedding, expires_at, created_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            $6::jsonb, $7::vector, $8, NOW()
          );
          `,
          record.id,
          record.tenantId,
          record.courseId,
          record.queryText,
          record.answerText,
          JSON.stringify(record.citations),
          toPgVectorLiteral(record.embedding),
          record.expiresAt,
        );
      } catch (err: any) {
        this.logger?.warn(
          'Failed persisting semantic cache entry to pgvector; retained in memory store',
          { id: record.id, error: err?.message || String(err) },
          'SemanticCacheService',
        );
      }
    }

    return {
      id,
      expiresAt,
      pgvectorActive: this.pgvectorActive,
    };
  }

  async invalidateByScope(
    tenantId?: string | null,
    courseId?: string | null,
  ): Promise<number> {
    const hasTenant = Boolean(tenantId);
    const hasCourse = Boolean(courseId);
    let deletedMemory = 0;

    for (const [id, entry] of this.memoryStore.entries()) {
      const match = this.matchesInvalidationScope(
        entry.tenantId,
        entry.courseId,
        tenantId ?? null,
        courseId ?? null,
        hasTenant,
        hasCourse,
      );
      if (match) {
        this.memoryStore.delete(id);
        deletedMemory += 1;
      }
    }

    const pgReady = await this.ensureSchema();
    if (pgReady && this.isPrismaSqlAvailable()) {
      try {
        if (hasTenant && hasCourse) {
          await (this.prisma as any).$executeRawUnsafe(
            `DELETE FROM rag_semantic_cache WHERE tenant_id = $1 AND (course_id = $2 OR course_id IS NULL);`,
            tenantId,
            courseId,
          );
        } else if (hasTenant) {
          await (this.prisma as any).$executeRawUnsafe(
            `DELETE FROM rag_semantic_cache WHERE tenant_id = $1;`,
            tenantId,
          );
        } else if (hasCourse) {
          await (this.prisma as any).$executeRawUnsafe(
            `DELETE FROM rag_semantic_cache WHERE course_id = $1 OR (tenant_id IS NULL AND course_id IS NULL);`,
            courseId,
          );
        } else {
          await (this.prisma as any).$executeRawUnsafe(
            `DELETE FROM rag_semantic_cache;`,
          );
        }
      } catch (err: any) {
        this.logger?.warn(
          'Failed invalidating pgvector semantic cache entries',
          { tenantId, courseId, error: err?.message || String(err) },
          'SemanticCacheService',
        );
      }
    }

    return deletedMemory;
  }

  private matchesInvalidationScope(
    entryTenantId: string | null,
    entryCourseId: string | null,
    targetTenantId: string | null,
    targetCourseId: string | null,
    hasTenant: boolean,
    hasCourse: boolean,
  ): boolean {
    if (hasTenant && hasCourse) {
      return (
        entryTenantId === targetTenantId &&
        (entryCourseId === targetCourseId || entryCourseId === null)
      );
    }
    if (hasTenant) {
      return entryTenantId === targetTenantId;
    }
    if (hasCourse) {
      return (
        entryCourseId === targetCourseId ||
        (entryTenantId === null && entryCourseId === null)
      );
    }
    return true;
  }

  private lookupFromMemory(
    queryEmbedding: number[],
    tenantScope: string | null,
    courseScope: string | null,
    minSimilarity: number,
  ): SemanticCacheHit | null {
    const now = Date.now();
    let bestEntry: StoredSemanticCacheEntry | null = null;
    let bestSimilarity = -1;

    for (const [id, entry] of this.memoryStore.entries()) {
      if (entry.expiresAt.getTime() <= now) {
        this.memoryStore.delete(id);
        continue;
      }
      if ((entry.tenantId ?? null) !== tenantScope) {
        continue;
      }
      if ((entry.courseId ?? null) !== courseScope) {
        continue;
      }

      const similarity = cosineSimilarity(queryEmbedding, entry.embedding);
      if (similarity >= minSimilarity && similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestEntry = entry;
      }
    }

    if (!bestEntry) {
      return null;
    }

    return {
      id: bestEntry.id,
      queryText: bestEntry.queryText,
      answer: bestEntry.answerText,
      citations: bestEntry.citations,
      similarity: Number(bestSimilarity.toFixed(6)),
      tenantId: bestEntry.tenantId,
      courseId: bestEntry.courseId,
      createdAt: bestEntry.createdAt,
      expiresAt: bestEntry.expiresAt,
      pgvectorActive: this.pgvectorActive,
    };
  }

  private evictExpiredOrOldestMemoryEntries(now: number): void {
    for (const [id, entry] of this.memoryStore.entries()) {
      if (entry.expiresAt.getTime() <= now) {
        this.memoryStore.delete(id);
      }
    }

    while (this.memoryStore.size >= MAX_MEMORY_CACHE_ENTRIES) {
      const oldestKey = this.memoryStore.keys().next().value;
      if (!oldestKey) break;
      this.memoryStore.delete(oldestKey);
    }
  }
}
