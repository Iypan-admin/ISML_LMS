import * as crypto from 'crypto';
import { forwardRef, Inject, Injectable, Optional } from '@nestjs/common';
import { AiFinOpsService } from '../ai/ai-finops.service';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { OutputGuardrailService } from '../ai/output-guardrail.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { RagEvalService } from './rag-eval.service';
import {
  cleanCurriculumText,
  estimateTokenCount,
  splitIntoTokenChunks,
} from './chunker';
import {
  EMBEDDING_DIMENSION,
  EmbeddingService,
  normalizeVector,
} from './embedding.service';
import {
  SemanticCacheService,
  cosineSimilarity,
  toPgVectorLiteral,
} from './semantic-cache.service';

const RRF_K = 60;
const RRF_VECTOR_WEIGHT = 0.7;
const RRF_LEXICAL_WEIGHT = 0.3;
const RRF_NORMALIZER = RRF_K + 1;

export interface IngestDocumentInput {
  sourceId: string;
  title?: string;
  content: string;
  tenantId?: string | null;
  courseId?: string | null;
  sessionNumber?: number | null;
  skillType?: string | null;
  sourceType?: string | null;
  metadata?: Record<string, any>;
  maxTokens?: number;
  overlapTokens?: number;
}

export interface IngestDocumentResult {
  sourceId: string;
  chunksIngested: number;
  totalTokens: number;
  pgvectorActive: boolean;
}

export interface SyncCurriculumResult {
  syncedSessions: number;
  totalChunks: number;
  totalTokens: number;
  pgvectorActive: boolean;
}

export interface RetrieveContextFilters {
  tenantId?: string | null;
  courseId?: string | null;
  sessionNumber?: number | null;
  skillType?: string | null;
  topK?: number;
  queryEmbedding?: number[];
}

export interface RetrievedChunk {
  id: string;
  sourceId: string;
  tenantId: string | null;
  courseId: string | null;
  sessionNumber: number | null;
  skillType: string | null;
  sourceType: string | null;
  title: string | null;
  chunkIndex: number;
  chunkText: string;
  tokenCount: number;
  metadata: Record<string, any>;
  vectorScore: number;
  lexicalScore: number;
  score: number;
}

export interface RetrieveContextResult {
  chunks: RetrievedChunk[];
  contextText: string;
  totalTokens: number;
  pgvectorActive: boolean;
}

export interface AskWithRagOptions {
  tenantId?: string;
  userId?: string;
  courseId?: string;
  sessionNumber?: number;
  level?: string;
  topK?: number;
}

export interface RagCitation {
  chunkId: string;
  sourceId: string;
  title: string | null;
  sessionNumber: number | null;
  courseId: string | null;
  score: number;
  excerpt: string;
}

export interface AskWithRagResult {
  answer: string;
  citations: RagCitation[];
  contextUsedTokens: number;
  pgvectorActive: boolean;
  provider?: string;
  model?: string;
  semanticCacheHit?: boolean;
  similarity?: number;
}

export interface RagStatsResult {
  pgvectorActive: boolean;
  totalDocuments: number;
  totalChunks: number;
  totalTokens: number;
}

interface StoredMemoryChunk {
  id: string;
  sourceId: string;
  tenantId: string | null;
  courseId: string | null;
  sessionNumber: number | null;
  skillType: string | null;
  sourceType: string | null;
  title: string | null;
  chunkIndex: number;
  chunkText: string;
  tokenCount: number;
  metadata: Record<string, any>;
  embedding: number[];
  updatedAt: Date;
}

function tokenizeForLexical(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) || [];
}

function computeLexicalScore(query: string, documentText: string): number {
  const queryTerms = Array.from(new Set(tokenizeForLexical(query)));
  if (queryTerms.length === 0) {
    return 0;
  }

  const docLower = (documentText || '').toLowerCase();
  const docTokens = tokenizeForLexical(documentText);
  if (docTokens.length === 0) {
    return 0;
  }

  const termCounts = new Map<string, number>();
  for (const tok of docTokens) {
    termCounts.set(tok, (termCounts.get(tok) || 0) + 1);
  }

  let matchedTerms = 0;
  let tfScore = 0;

  for (const qTerm of queryTerms) {
    const tf = termCounts.get(qTerm) || 0;
    if (tf > 0) {
      matchedTerms += 1;
      // Saturated TF weighting
      tfScore += tf / (tf + 1.5);
    } else if (qTerm.length >= 4 && docLower.includes(qTerm)) {
      matchedTerms += 0.6;
      tfScore += 0.35;
    }
  }

  if (matchedTerms === 0) {
    return 0;
  }

  const coverage = matchedTerms / queryTerms.length;
  const normalizedTf = tfScore / queryTerms.length;
  const normalizedQuery = queryTerms.join(' ');
  const exactPhraseBonus =
    queryTerms.length > 1 && docLower.includes(normalizedQuery) ? 0.25 : 0;

  return Number((coverage * 0.6 + normalizedTf * 0.4 + exactPhraseBonus).toFixed(6));
}

function formatChunksAsContext(chunks: RetrievedChunk[]): string {
  return chunks
    .map((chunk, idx) => {
      const sessionLabel =
        chunk.sessionNumber !== null && chunk.sessionNumber !== undefined
          ? `Session ${chunk.sessionNumber}`
          : 'Curriculum Reference';
      const titleLabel = chunk.title ? ` | ${chunk.title}` : '';
      return `[Source ${idx + 1}: ${sessionLabel}${titleLabel} | Score: ${chunk.score.toFixed(2)}]\n${chunk.chunkText}`;
    })
    .join('\n\n---\n\n');
}

@Injectable()
export class RagService {
  private readonly memoryStore = new Map<string, StoredMemoryChunk>();
  private pgvectorActive = false;
  private schemaInitPromise: Promise<boolean> | null = null;
  private readonly fallbackEmbeddingService = new EmbeddingService();

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly embeddingService?: EmbeddingService,
    @Optional() private readonly aiGateway?: AiGatewayService,
    @Optional() private readonly outputGuardrail?: OutputGuardrailService,
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly semanticCache?: SemanticCacheService,
    @Optional() private readonly finOps?: AiFinOpsService,
    @Optional()
    @Inject(forwardRef(() => RagEvalService))
    private readonly ragEval?: RagEvalService,
  ) {}

  private getEmbedder(): EmbeddingService {
    return this.embeddingService ?? this.fallbackEmbeddingService;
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

  async ensurePgVectorSchema(): Promise<boolean> {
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
            CREATE TABLE IF NOT EXISTS rag_document_chunks (
              id TEXT PRIMARY KEY,
              source_id TEXT NOT NULL,
              tenant_id TEXT,
              course_id TEXT,
              session_number INT,
              skill_type TEXT,
              source_type TEXT,
              title TEXT,
              chunk_index INT NOT NULL,
              chunk_text TEXT NOT NULL,
              token_count INT NOT NULL,
              metadata JSONB,
              embedding vector(${EMBEDDING_DIMENSION}),
              search_tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(title,'') || ' ' || chunk_text)) STORED,
              updated_at TIMESTAMPTZ DEFAULT NOW()
            );
          `);
          await exec(`
            CREATE INDEX IF NOT EXISTS idx_rag_document_chunks_embedding_hnsw
            ON rag_document_chunks USING hnsw (embedding vector_cosine_ops);
          `);
          await exec(`
            CREATE INDEX IF NOT EXISTS idx_rag_document_chunks_search_tsv_gin
            ON rag_document_chunks USING GIN (search_tsv);
          `);
          await exec(`
            CREATE INDEX IF NOT EXISTS idx_rag_document_chunks_source_id
            ON rag_document_chunks (source_id);
          `);
          await exec(`
            CREATE INDEX IF NOT EXISTS idx_rag_document_chunks_tenant_course
            ON rag_document_chunks (tenant_id, course_id, session_number);
          `);

          this.pgvectorActive = true;
          return true;
        } catch (err: any) {
          this.pgvectorActive = false;
          this.schemaInitPromise = null;
          this.logger?.warn(
            'pgvector schema initialization unavailable; using in-memory hybrid store',
            { error: err?.message || String(err) },
            'RagService',
          );
          return false;
        }
      })();
    }

    return this.schemaInitPromise;
  }

  async ingestDocument(
    input: IngestDocumentInput,
  ): Promise<IngestDocumentResult> {
    const sourceId = String(input?.sourceId || '').trim();
    if (!sourceId) {
      throw new Error('ingestDocument requires a non-empty sourceId');
    }

    const title = input.title ? cleanCurriculumText(input.title) : null;
    const rawContent = String(input.content || '').trim();
    const cleanedForCheck = cleanCurriculumText(rawContent);
    const effectiveContent = cleanedForCheck || title || '';

    // Clear prior chunks in memory mirror
    for (const [chunkId, stored] of this.memoryStore.entries()) {
      if (stored.sourceId === sourceId) {
        this.memoryStore.delete(chunkId);
      }
    }

    const pgReady = await this.ensurePgVectorSchema();
    if (pgReady) {
      try {
        await (this.prisma as any).$executeRawUnsafe(
          `DELETE FROM rag_document_chunks WHERE source_id = $1`,
          sourceId,
        );
      } catch (err: any) {
        this.logger?.warn(
          'Failed deleting prior pgvector chunks; falling back to memory mirror',
          { sourceId, error: err?.message || String(err) },
          'RagService',
        );
      }
    }

    if (this.semanticCache) {
      try {
        await this.semanticCache.invalidateByScope(
          input.tenantId ?? undefined,
          input.courseId ?? undefined,
        );
      } catch (err: any) {
        this.logger?.warn(
          'Failed invalidating semantic cache during document ingestion',
          { sourceId, error: err?.message || String(err) },
          'RagService',
        );
      }
    }

    if (!effectiveContent) {
      return {
        sourceId,
        chunksIngested: 0,
        totalTokens: 0,
        pgvectorActive: this.pgvectorActive,
      };
    }

    const chunks = splitIntoTokenChunks(effectiveContent, {
      maxTokens: input.maxTokens,
      overlapTokens: input.overlapTokens,
      metadata: {
        ...(input.metadata ?? {}),
        ...(title ? { title } : {}),
        ...(input.courseId ? { courseId: input.courseId } : {}),
        ...(input.sessionNumber !== undefined && input.sessionNumber !== null
          ? { sessionNumber: input.sessionNumber }
          : {}),
        ...(input.skillType ? { skillType: input.skillType } : {}),
        ...(input.sourceType ? { sourceType: input.sourceType } : {}),
      },
    });

    if (chunks.length === 0) {
      return {
        sourceId,
        chunksIngested: 0,
        totalTokens: 0,
        pgvectorActive: this.pgvectorActive,
      };
    }

    const embedder = this.getEmbedder();
    const embeddingInputs = chunks.map((chunk) =>
      title ? `${title}\n${chunk.chunkText}` : chunk.chunkText,
    );
    const embeddingResults = await embedder.embedBatch(embeddingInputs, {
      tenantId: input.tenantId ?? undefined,
    });

    let totalTokens = 0;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const vec = normalizeVector(embeddingResults[i].embedding);
      const id = `${sourceId}::chunk::${chunk.chunkIndex}`;
      const metadata = {
        ...chunk.metadata,
        embeddingModel: embeddingResults[i].model,
        embeddingFallback: embeddingResults[i].fallback,
      };

      totalTokens += chunk.tokenCount;

      const record: StoredMemoryChunk = {
        id,
        sourceId,
        tenantId: input.tenantId ?? null,
        courseId: input.courseId ?? null,
        sessionNumber:
          typeof input.sessionNumber === 'number' ? input.sessionNumber : null,
        skillType: input.skillType ?? null,
        sourceType: input.sourceType ?? null,
        title,
        chunkIndex: chunk.chunkIndex,
        chunkText: chunk.chunkText,
        tokenCount: chunk.tokenCount,
        metadata,
        embedding: vec,
        updatedAt: new Date(),
      };

      this.memoryStore.set(id, record);

      if (this.pgvectorActive && this.isPrismaSqlAvailable()) {
        try {
          await (this.prisma as any).$executeRawUnsafe(
            `
            INSERT INTO rag_document_chunks (
              id, source_id, tenant_id, course_id, session_number,
              skill_type, source_type, title, chunk_index, chunk_text,
              token_count, metadata, embedding, updated_at
            ) VALUES (
              $1, $2, $3, $4, $5,
              $6, $7, $8, $9, $10,
              $11, $12::jsonb, $13::vector, NOW()
            )
            ON CONFLICT (id) DO UPDATE SET
              source_id = EXCLUDED.source_id,
              tenant_id = EXCLUDED.tenant_id,
              course_id = EXCLUDED.course_id,
              session_number = EXCLUDED.session_number,
              skill_type = EXCLUDED.skill_type,
              source_type = EXCLUDED.source_type,
              title = EXCLUDED.title,
              chunk_index = EXCLUDED.chunk_index,
              chunk_text = EXCLUDED.chunk_text,
              token_count = EXCLUDED.token_count,
              metadata = EXCLUDED.metadata,
              embedding = EXCLUDED.embedding,
              updated_at = NOW();
            `,
            record.id,
            record.sourceId,
            record.tenantId,
            record.courseId,
            record.sessionNumber,
            record.skillType,
            record.sourceType,
            record.title,
            record.chunkIndex,
            record.chunkText,
            record.tokenCount,
            JSON.stringify(record.metadata),
            toPgVectorLiteral(record.embedding),
          );
        } catch (err: any) {
          this.logger?.warn(
            'Failed upserting chunk to pgvector; chunk retained in memory store',
            { chunkId: id, error: err?.message || String(err) },
            'RagService',
          );
        }
      }
    }

    return {
      sourceId,
      chunksIngested: chunks.length,
      totalTokens,
      pgvectorActive: this.pgvectorActive,
    };
  }

  async syncCurriculumSessions(
    tenantId?: string,
    courseId?: string,
  ): Promise<SyncCurriculumResult> {
    await this.ensurePgVectorSchema();

    const curriculumDelegate = (this.prisma as any)?.curriculumSessions;
    if (
      !curriculumDelegate ||
      typeof curriculumDelegate.findMany !== 'function' ||
      (this.prisma instanceof PrismaService && !PrismaService.isConnected)
    ) {
      return {
        syncedSessions: 0,
        totalChunks: 0,
        totalTokens: 0,
        pgvectorActive: this.pgvectorActive,
      };
    }

    const where: Record<string, any> = { isActive: true };
    if (courseId) {
      where.courseId = courseId;
    }
    if (tenantId) {
      where.OR = [{ tenantId }, { tenantId: null }];
    }

    let sessions: any[] = [];
    try {
      sessions = await curriculumDelegate.findMany({
        where,
        orderBy: [{ sessionNumber: 'asc' }, { createdAt: 'asc' }],
      });
    } catch (err: any) {
      this.logger?.warn(
        'Failed loading curriculumSessions for RAG sync',
        { tenantId, courseId, error: err?.message || String(err) },
        'RagService',
      );
      return {
        syncedSessions: 0,
        totalChunks: 0,
        totalTokens: 0,
        pgvectorActive: this.pgvectorActive,
      };
    }

    let syncedSessions = 0;
    let totalChunks = 0;
    let totalTokens = 0;

    for (const session of sessions || []) {
      const title =
        session.sessionTitle ||
        session.title ||
        `Session ${session.sessionNumber ?? ''}`.trim();
      const bodyParts = [
        session.contentHtml,
        session.content,
        session.speakingPrompt,
      ].filter((part) => typeof part === 'string' && part.trim().length > 0);
      const rawContent = bodyParts.join('\n\n') || title;

      const res = await this.ingestDocument({
        sourceId: `curriculum-session:${session.id}`,
        title,
        content: rawContent,
        tenantId: session.tenantId ?? tenantId ?? null,
        courseId: session.courseId ?? courseId ?? null,
        sessionNumber:
          typeof session.sessionNumber === 'number'
            ? session.sessionNumber
            : null,
        skillType: session.skillType ?? null,
        sourceType: 'CURRICULUM_SESSION',
        metadata: {
          cefrLevel: session.cefrLevel ?? null,
          curriculumSessionId: session.id,
        },
      });

      syncedSessions += 1;
      totalChunks += res.chunksIngested;
      totalTokens += res.totalTokens;
    }

    return {
      syncedSessions,
      totalChunks,
      totalTokens,
      pgvectorActive: this.pgvectorActive,
    };
  }

  async retrieveContext(
    query: string,
    filters?: RetrieveContextFilters,
  ): Promise<RetrieveContextResult> {
    const cleanQuery = cleanCurriculumText(String(query || ''));
    const pgReady = await this.ensurePgVectorSchema();

    if (!cleanQuery) {
      return {
        chunks: [],
        contextText: '',
        totalTokens: 0,
        pgvectorActive: pgReady,
      };
    }

    const topK = Math.max(1, Math.min(20, Math.floor(filters?.topK ?? 5)));
    const queryEmbedding =
      filters?.queryEmbedding && filters.queryEmbedding.length > 0
        ? filters.queryEmbedding
        : (
            await this.getEmbedder().embedText(cleanQuery, {
              tenantId: filters?.tenantId ?? undefined,
            })
          ).embedding;

    if (
      pgReady &&
      typeof (this.prisma as any)?.$queryRawUnsafe === 'function'
    ) {
      try {
        const chunks = await this.retrieveFromPgVector(
          cleanQuery,
          queryEmbedding,
          filters,
          topK,
        );
        const totalTokens = chunks.reduce((sum, c) => sum + c.tokenCount, 0);
        return {
          chunks,
          contextText: formatChunksAsContext(chunks),
          totalTokens,
          pgvectorActive: true,
        };
      } catch (err: any) {
        this.logger?.warn(
          'pgvector hybrid retrieval failed; falling back to in-memory hybrid store',
          { error: err?.message || String(err) },
          'RagService',
        );
      }
    }

    const chunks = this.retrieveFromMemory(
      cleanQuery,
      queryEmbedding,
      filters,
      topK,
    );
    const totalTokens = chunks.reduce((sum, c) => sum + c.tokenCount, 0);

    return {
      chunks,
      contextText: formatChunksAsContext(chunks),
      totalTokens,
      pgvectorActive: this.pgvectorActive,
    };
  }

  async askWithRag(
    question: string,
    options?: AskWithRagOptions,
  ): Promise<AskWithRagResult> {
    const startedAt = Date.now();
    const cleanQuestion = cleanCurriculumText(String(question || ''));
    const embedResult = cleanQuestion
      ? await this.getEmbedder().embedText(cleanQuestion, {
          tenantId: options?.tenantId,
          userId: options?.userId,
        })
      : null;

    if (embedResult && this.semanticCache) {
      try {
        const cacheHit = await this.semanticCache.lookup(embedResult.embedding, {
          tenantId: options?.tenantId,
          courseId: options?.courseId,
        });
        if (cacheHit) {
          this.finOps?.recordUsage({
            provider: 'cache',
            model: 'semantic-cache',
            operation: 'llm',
            tenantId: options?.tenantId,
            userId: options?.userId,
            latencyMs: Date.now() - startedAt,
            cacheHit: true,
            failoverUsed: false,
            status: 'success',
          });
          return {
            answer: cacheHit.answer,
            citations: Array.isArray(cacheHit.citations)
              ? cacheHit.citations
              : [],
            contextUsedTokens: 0,
            pgvectorActive: cacheHit.pgvectorActive || this.pgvectorActive,
            provider: 'cache',
            model: 'semantic-cache',
            semanticCacheHit: true,
            similarity: cacheHit.similarity,
          };
        }
      } catch (err: any) {
        this.logger?.warn(
          'Semantic cache lookup failed; falling through to Hybrid RAG',
          { error: err?.message || String(err) },
          'RagService',
        );
      }
    }

    const retrieval = await this.retrieveContext(cleanQuestion, {
      tenantId: options?.tenantId,
      courseId: options?.courseId,
      sessionNumber: options?.sessionNumber,
      topK: options?.topK ?? 5,
      queryEmbedding: embedResult?.embedding,
    });

    const citations: RagCitation[] = retrieval.chunks.map((chunk) => ({
      chunkId: chunk.id,
      sourceId: chunk.sourceId,
      title: chunk.title,
      sessionNumber: chunk.sessionNumber,
      courseId: chunk.courseId,
      score: Number(chunk.score.toFixed(4)),
      excerpt:
        chunk.chunkText.length > 220
          ? `${chunk.chunkText.slice(0, 217).trimEnd()}...`
          : chunk.chunkText,
    }));

    const hasContext = retrieval.chunks.length > 0;
    const systemInstruction = hasContext
      ? [
          'You are the ISML AI Syllabus Assistant.',
          'Answer the student strictly using the provided <syllabus_context>.',
          'Always cite the exact Session numbers (e.g., "Session 1", "Session 3") supporting your answer.',
          'Do NOT invent grammar rules, dates, policies, or facts not present in <syllabus_context>. If the syllabus context only partially answers the question, state clearly what is covered and what is not.',
        ].join(' ')
      : [
          'You are the ISML AI Syllabus Assistant.',
          'No matching syllabus chunks were found for the student question.',
          'Respond safely, state clearly that no matching syllabus chunk was found for this question, and avoid inventing syllabus-specific facts.',
        ].join(' ');

    const prompt = hasContext
      ? `<syllabus_context>\n${retrieval.contextText}\n</syllabus_context>\n\n<student_question>\n${cleanQuestion}\n</student_question>`
      : `<syllabus_context>\n(No matching syllabus chunks found)\n</syllabus_context>\n\n<student_question>\n${cleanQuestion}\n</student_question>`;

    let answer = '';
    let provider = 'none';
    let model = 'none';

    if (this.aiGateway) {
      const llmResult = await this.aiGateway.generateText(
        prompt,
        systemInstruction,
        {
          tenantId: options?.tenantId,
          userId: options?.userId,
          temperature: 0.2,
          maxOutputTokens: 600,
        },
      );
      answer = llmResult.text?.trim() || '';
      provider = llmResult.provider;
      model = llmResult.model;
    }

    if (!answer) {
      if (hasContext) {
        const top = retrieval.chunks[0];
        const sessionLabel =
          top.sessionNumber !== null && top.sessionNumber !== undefined
            ? `Session ${top.sessionNumber}`
            : top.title || 'the syllabus';
        const snippet =
          top.chunkText.length > 350
            ? `${top.chunkText.slice(0, 347).trimEnd()}...`
            : top.chunkText;
        answer = `Based on ${sessionLabel}${top.title ? ` (${top.title})` : ''}: ${snippet}`;
      } else {
        answer =
          'No matching chunk was found in your enrolled syllabus for this question. Try specifying a session number or reach out to your tutor for clarification.';
      }
    }

    if (this.outputGuardrail) {
      answer = this.outputGuardrail.sanitizeAndValidate(answer, {
        cefrLevel: options?.level,
        maxChars: 2000,
      }).safeText;
    }

    await this.logRagQuery(cleanQuestion, retrieval.chunks, options);

    if (this.semanticCache && embedResult && cleanQuestion && answer) {
      try {
        await this.semanticCache.store({
          queryText: cleanQuestion,
          embedding: embedResult.embedding,
          answer,
          citations,
          tenantId: options?.tenantId ?? null,
          courseId: options?.courseId ?? null,
        });
      } catch (err: any) {
        this.logger?.warn(
          'Failed storing semantic cache entry',
          { error: err?.message || String(err) },
          'RagService',
        );
      }
    }

    if (provider !== 'none' && options?.tenantId !== '__golden_eval__') {
      void this.ragEval
        ?.maybeSampleLiveTurn({
          question: cleanQuestion,
          answer,
          contextText: retrieval.contextText,
          tenantId: options?.tenantId ?? null,
          courseId: options?.courseId ?? null,
        })
        ?.catch(() => {});
    }

    return {
      answer,
      citations,
      contextUsedTokens: retrieval.totalTokens,
      pgvectorActive: retrieval.pgvectorActive,
      provider,
      model,
      semanticCacheHit: false,
    };
  }

  async getStats(tenantId?: string): Promise<RagStatsResult> {
    const pgReady = await this.ensurePgVectorSchema();

    if (
      pgReady &&
      typeof (this.prisma as any)?.$queryRawUnsafe === 'function'
    ) {
      try {
        const params: any[] = [];
        let whereClause = '';
        if (tenantId) {
          params.push(tenantId);
          whereClause = `WHERE (tenant_id IS NULL OR tenant_id = $1)`;
        }

        const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
          `
          SELECT
            COUNT(DISTINCT source_id)::int AS total_documents,
            COUNT(*)::int AS total_chunks,
            COALESCE(SUM(token_count), 0)::int AS total_tokens
          FROM rag_document_chunks
          ${whereClause};
          `,
          ...params,
        );

        const row = rows?.[0] || {};
        return {
          pgvectorActive: true,
          totalDocuments: Number(row.total_documents || 0),
          totalChunks: Number(row.total_chunks || 0),
          totalTokens: Number(row.total_tokens || 0),
        };
      } catch (err: any) {
        this.logger?.warn(
          'Failed reading pgvector stats; computing from memory store',
          { error: err?.message || String(err) },
          'RagService',
        );
      }
    }

    const docs = new Set<string>();
    let totalChunks = 0;
    let totalTokens = 0;

    for (const chunk of this.memoryStore.values()) {
      if (
        tenantId &&
        chunk.tenantId !== null &&
        chunk.tenantId !== undefined &&
        chunk.tenantId !== tenantId
      ) {
        continue;
      }
      docs.add(chunk.sourceId);
      totalChunks += 1;
      totalTokens += chunk.tokenCount;
    }

    return {
      pgvectorActive: this.pgvectorActive,
      totalDocuments: docs.size,
      totalChunks,
      totalTokens,
    };
  }

  private async retrieveFromPgVector(
    queryText: string,
    queryEmbedding: number[],
    filters: RetrieveContextFilters | undefined,
    topK: number,
  ): Promise<RetrievedChunk[]> {
    const candidateLimit = Math.max(topK * 4, 25);
    const params: any[] = [toPgVectorLiteral(queryEmbedding), queryText];
    const filterClauses: string[] = [];

    if (filters?.tenantId) {
      params.push(filters.tenantId);
      filterClauses.push(
        `(tenant_id IS NULL OR tenant_id = $${params.length})`,
      );
    }
    if (filters?.courseId) {
      params.push(filters.courseId);
      filterClauses.push(`course_id = $${params.length}`);
    }
    if (typeof filters?.sessionNumber === 'number') {
      params.push(Math.floor(filters.sessionNumber));
      filterClauses.push(`session_number = $${params.length}`);
    }
    if (filters?.skillType) {
      params.push(filters.skillType);
      filterClauses.push(`skill_type = $${params.length}`);
    }

    const sharedFilterSql =
      filterClauses.length > 0 ? `AND ${filterClauses.join(' AND ')}` : '';

    params.push(candidateLimit);
    const candidateParamIdx = params.length;
    params.push(topK);
    const topKParamIdx = params.length;

    const sql = `
      WITH vector_candidates AS (
        SELECT
          id, source_id, tenant_id, course_id, session_number,
          skill_type, source_type, title, chunk_index, chunk_text,
          token_count, metadata,
          (1 - (embedding <=> $1::vector)) AS vector_score,
          ROW_NUMBER() OVER (ORDER BY embedding <=> $1::vector ASC) AS vec_rank
        FROM rag_document_chunks
        WHERE embedding IS NOT NULL
          ${sharedFilterSql}
        ORDER BY embedding <=> $1::vector ASC
        LIMIT $${candidateParamIdx}
      ),
      lexical_candidates AS (
        SELECT
          id, source_id, tenant_id, course_id, session_number,
          skill_type, source_type, title, chunk_index, chunk_text,
          token_count, metadata,
          ts_rank(search_tsv, plainto_tsquery('simple', $2)) AS lexical_score,
          ROW_NUMBER() OVER (
            ORDER BY ts_rank(search_tsv, plainto_tsquery('simple', $2)) DESC
          ) AS lex_rank
        FROM rag_document_chunks
        WHERE search_tsv @@ plainto_tsquery('simple', $2)
          ${sharedFilterSql}
        ORDER BY lexical_score DESC
        LIMIT $${candidateParamIdx}
      )
      SELECT
        COALESCE(v.id, l.id) AS id,
        COALESCE(v.source_id, l.source_id) AS source_id,
        COALESCE(v.tenant_id, l.tenant_id) AS tenant_id,
        COALESCE(v.course_id, l.course_id) AS course_id,
        COALESCE(v.session_number, l.session_number) AS session_number,
        COALESCE(v.skill_type, l.skill_type) AS skill_type,
        COALESCE(v.source_type, l.source_type) AS source_type,
        COALESCE(v.title, l.title) AS title,
        COALESCE(v.chunk_index, l.chunk_index) AS chunk_index,
        COALESCE(v.chunk_text, l.chunk_text) AS chunk_text,
        COALESCE(v.token_count, l.token_count) AS token_count,
        COALESCE(v.metadata, l.metadata) AS metadata,
        COALESCE(v.vector_score, 0) AS vector_score,
        COALESCE(l.lexical_score, 0) AS lexical_score,
        (
          ${RRF_VECTOR_WEIGHT} * COALESCE(1.0 / (${RRF_K} + v.vec_rank), 0) +
          ${RRF_LEXICAL_WEIGHT} * COALESCE(1.0 / (${RRF_K} + l.lex_rank), 0)
        ) * ${RRF_NORMALIZER}.0 AS score
      FROM vector_candidates v
      FULL OUTER JOIN lexical_candidates l ON v.id = l.id
      ORDER BY score DESC
      LIMIT $${topKParamIdx};
    `;

    const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
      sql,
      ...params,
    );

    return (rows || [])
      .map((row) => ({
        id: String(row.id),
        sourceId: String(row.source_id),
        tenantId: row.tenant_id ?? null,
        courseId: row.course_id ?? null,
        sessionNumber:
          row.session_number !== null && row.session_number !== undefined
            ? Number(row.session_number)
            : null,
        skillType: row.skill_type ?? null,
        sourceType: row.source_type ?? null,
        title: row.title ?? null,
        chunkIndex: Number(row.chunk_index ?? 0),
        chunkText: String(row.chunk_text ?? ''),
        tokenCount: Number(
          row.token_count ?? estimateTokenCount(String(row.chunk_text ?? '')),
        ),
        metadata:
          typeof row.metadata === 'string'
            ? JSON.parse(row.metadata)
            : row.metadata || {},
        vectorScore: Number(row.vector_score ?? 0),
        lexicalScore: Number(row.lexical_score ?? 0),
        score: Number(row.score ?? 0),
      }))
      .filter((c) => c.vectorScore > 0.01 || c.lexicalScore > 0);
  }

  private retrieveFromMemory(
    queryText: string,
    queryEmbedding: number[],
    filters: RetrieveContextFilters | undefined,
    topK: number,
  ): RetrievedChunk[] {
    const candidates: Array<{
      chunk: StoredMemoryChunk;
      vectorScore: number;
      lexicalScore: number;
    }> = [];

    for (const chunk of this.memoryStore.values()) {
      if (
        filters?.tenantId &&
        chunk.tenantId !== null &&
        chunk.tenantId !== undefined &&
        chunk.tenantId !== filters.tenantId
      ) {
        continue;
      }
      if (filters?.courseId && chunk.courseId !== filters.courseId) {
        continue;
      }
      if (
        typeof filters?.sessionNumber === 'number' &&
        chunk.sessionNumber !== Math.floor(filters.sessionNumber)
      ) {
        continue;
      }
      if (filters?.skillType && chunk.skillType !== filters.skillType) {
        continue;
      }

      const vectorScore = cosineSimilarity(queryEmbedding, chunk.embedding);
      const lexicalScore = computeLexicalScore(
        queryText,
        `${chunk.title || ''} ${chunk.chunkText}`,
      );

      if (vectorScore <= 0.01 && lexicalScore <= 0) {
        continue;
      }

      candidates.push({ chunk, vectorScore, lexicalScore });
    }

    if (candidates.length === 0) {
      return [];
    }

    // Assign vector ranks
    const vectorSorted = [...candidates].sort(
      (a, b) => b.vectorScore - a.vectorScore,
    );
    const vecRankMap = new Map<string, number>();
    vectorSorted.forEach((item, idx) => {
      if (item.vectorScore > 0) {
        vecRankMap.set(item.chunk.id, idx + 1);
      }
    });

    // Assign lexical ranks (strictly for chunks with lexicalScore > 0)
    const lexicalSorted = candidates
      .filter((c) => c.lexicalScore > 0)
      .sort((a, b) => b.lexicalScore - a.lexicalScore);
    const lexRankMap = new Map<string, number>();
    lexicalSorted.forEach((item, idx) => {
      lexRankMap.set(item.chunk.id, idx + 1);
    });

    const scored: RetrievedChunk[] = candidates.map(
      ({ chunk, vectorScore, lexicalScore }) => {
        const vecRank = vecRankMap.get(chunk.id);
        const lexRank = lexRankMap.get(chunk.id);
        const vecRrf = vecRank ? 1 / (RRF_K + vecRank) : 0;
        const lexRrf = lexRank ? 1 / (RRF_K + lexRank) : 0;
        const score =
          (RRF_VECTOR_WEIGHT * vecRrf + RRF_LEXICAL_WEIGHT * lexRrf) *
          RRF_NORMALIZER;

        return {
          id: chunk.id,
          sourceId: chunk.sourceId,
          tenantId: chunk.tenantId,
          courseId: chunk.courseId,
          sessionNumber: chunk.sessionNumber,
          skillType: chunk.skillType,
          sourceType: chunk.sourceType,
          title: chunk.title,
          chunkIndex: chunk.chunkIndex,
          chunkText: chunk.chunkText,
          tokenCount: chunk.tokenCount,
          metadata: chunk.metadata,
          vectorScore: Number(vectorScore.toFixed(6)),
          lexicalScore: Number(lexicalScore.toFixed(6)),
          score: Number(score.toFixed(6)),
        };
      },
    );

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.vectorScore - a.vectorScore;
    });

    return scored.slice(0, topK);
  }

  private async logRagQuery(
    queryText: string,
    chunks: RetrievedChunk[],
    options?: AskWithRagOptions,
  ): Promise<void> {
    const ragQueriesDelegate =
      (this.prisma as any)?.rAGQueries || (this.prisma as any)?.ragQueries;
    if (
      !ragQueriesDelegate ||
      typeof ragQueriesDelegate.create !== 'function' ||
      (this.prisma instanceof PrismaService && !PrismaService.isConnected)
    ) {
      return;
    }

    try {
      await ragQueriesDelegate.create({
        data: {
          id: crypto.randomUUID(),
          tenantId: options?.tenantId || 'global',
          studentUserId: options?.userId || 'anonymous',
          queryText,
          retrievedChunkIds: chunks.map((c) => c.id),
          relevanceScores: chunks.map((c) => ({
            id: c.id,
            score: c.score,
            vectorScore: c.vectorScore,
            lexicalScore: c.lexicalScore,
          })),
        },
      });
    } catch (err: any) {
      this.logger?.warn(
        'Failed logging RAG query to RAGQueries table',
        { error: err?.message || String(err) },
        'RagService',
      );
    }
  }
}
