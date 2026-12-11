import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiFinOpsService } from '../ai/ai-finops.service';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { OutputGuardrailService } from '../ai/output-guardrail.service';
import { BackendCacheService } from '../cache/backend-cache.service';
import { RedisService } from '../common/redis.service';
import { ResilienceService } from '../common/resilience.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  cleanCurriculumText,
  estimateTokenCount,
  splitIntoTokenChunks,
} from './chunker';
import {
  EMBEDDING_CACHE_TTL_SECONDS,
  EMBEDDING_DIMENSION,
  EmbeddingService,
} from './embedding.service';
import { RagService } from './rag.service';
import {
  DEFAULT_SEMANTIC_CACHE_TTL_SECONDS,
  SemanticCacheService,
} from './semantic-cache.service';

function l2Norm(vec: number[]): number {
  return Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
  }
  return dot / (l2Norm(a) * l2Norm(b));
}

describe('RAG Pipeline (Chunker + EmbeddingService + RagService)', () => {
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

  describe('chunker.ts', () => {
    it('cleans HTML curriculum tags, strips scripts, decodes entities, and preserves paragraph/sentence boundaries', () => {
      const rawHtml = `
        <script>alert("xss")</script>
        <h1>Session 1: Caf&eacute; &amp; Greetings</h1>
        <p><strong>Bonjour!</strong> Comment allez-vous aujourd&#39;hui?<br/>Je vais tr&egrave;s bien, merci.</p>
        <p>Use <em>&laquo;Excusez-moi&raquo;</em> before asking a question&nbsp;&mdash;&nbsp;always be polite.</p>
      `;

      const cleaned = cleanCurriculumText(rawHtml);

      expect(cleaned).not.toContain('<script>');
      expect(cleaned).not.toContain('alert(');
      expect(cleaned).not.toContain('<strong>');
      expect(cleaned).not.toContain('<br');
      expect(cleaned).toContain('Session 1: Café & Greetings');
      expect(cleaned).toContain(
        "Bonjour! Comment allez-vous aujourd'hui?\nJe vais très bien, merci.",
      );
      expect(cleaned).toContain(
        'Use «Excusez-moi» before asking a question — always be polite.',
      );
      expect(cleaned.split('\n\n').length).toBeGreaterThanOrEqual(3);
    });

    it('estimates tokens accurately across Latin, CJK, Japanese, and Korean scripts without undercounting', () => {
      expect(estimateTokenCount('')).toBe(0);
      expect(estimateTokenCount('   ')).toBe(0);

      // English / Latin (~1.3x words)
      const enText = 'French greetings include bonjour and bonsoir for polite conversation.';
      const enWords = enText.split(/\s+/).length; // 10
      const enTokens = estimateTokenCount(enText);
      expect(enTokens).toBeGreaterThanOrEqual(Math.ceil(enWords * 1.3));

      // Japanese + Chinese + Korean (~1 token per CJK char)
      const cjkText = 'こんにちは世界한국어테스트'; // 13 CJK/JP/KR chars
      const cjkTokens = estimateTokenCount(cjkText);
      expect(cjkTokens).toBeGreaterThanOrEqual(13);

      // Mixed multilingual
      const mixed = 'Session 2: 日本語の挨拶 (Japanese greetings)';
      expect(estimateTokenCount(mixed)).toBeGreaterThanOrEqual(11);
    });

    it('splits hierarchically and preserves sliding-window token overlap across consecutive chunks', () => {
      const sentences = Array.from({ length: 18 }, (_, idx) => {
        return `Sentence_${idx + 1} explains passé composé auxiliary verb être with agreement rules for level A2.`;
      });
      const rawDoc = `<p>${sentences.slice(0, 9).join(' ')}</p><p>${sentences.slice(9).join(' ')}</p>`;

      const chunks = splitIntoTokenChunks(rawDoc, {
        maxTokens: 90,
        overlapTokens: 25,
        metadata: { courseId: 'fr-a2', sessionNumber: 4 },
      });

      expect(chunks.length).toBeGreaterThan(2);

      for (let i = 0; i < chunks.length; i++) {
        expect(chunks[i].chunkIndex).toBe(i);
        expect(chunks[i].tokenCount).toBeLessThanOrEqual(90);
        expect(chunks[i].metadata.courseId).toBe('fr-a2');
        expect(chunks[i].metadata.sessionNumber).toBe(4);
      }

      // Verify sliding-window overlap: tail words of chunk[i] appear at head of chunk[i+1]
      for (let i = 0; i < chunks.length - 1; i++) {
        const wordsA = chunks[i].chunkText.split(/\s+/);
        const tailPhrase = wordsA.slice(-4).join(' ');
        expect(chunks[i + 1].chunkText).toContain(tailPhrase);
      }
    });

    it('handles spaceless CJK sentences ending in 。 without exceeding maxTokens', () => {
      const cjkDoc = '今日は東京へ行きます。'.repeat(20);
      const chunks = splitIntoTokenChunks(cjkDoc, {
        maxTokens: 40,
        overlapTokens: 10,
      });

      expect(chunks.length).toBeGreaterThan(3);
      for (const chunk of chunks) {
        expect(chunk.tokenCount).toBeLessThanOrEqual(40);
      }
    });
  });

  describe('EmbeddingService', () => {
    it('falls back to a deterministic normalized 768-d hash+trigram unit vector when GEMINI_API_KEY is absent', async () => {
      const service = new EmbeddingService(
        undefined,
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );

      const res1 = await service.embedText('French greetings bonjour');
      const res2 = await service.embedText('French greetings bonjour');
      const resSimilar = await service.embedText('greetings in French bonjour');
      const resUnrelated = await service.embedText(
        'quantum electrodynamics renormalization',
      );

      expect(res1.fallback).toBe(true);
      expect(res1.cached).toBe(false);
      expect(res1.dimensions).toBe(EMBEDDING_DIMENSION);
      expect(res1.embedding).toHaveLength(EMBEDDING_DIMENSION);
      expect(l2Norm(res1.embedding)).toBeCloseTo(1, 5);
      expect(res1.embedding).toEqual(res2.embedding);

      expect(cosine(res1.embedding, resSimilar.embedding)).toBeGreaterThan(
        cosine(res1.embedding, resUnrelated.embedding),
      );
    });

    it('uses SHA-256 distributed L1/L2 cache (emb:v1:..., 7-day TTL) and tracks FinOps at 0 cost on re-index', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';

      const redisStore = new Map<string, string>();
      const redisMock = {
        get: vi.fn(async (k: string) => redisStore.get(k) ?? null),
        set: vi.fn(async (k: string, v: string) => {
          redisStore.set(k, v);
        }),
        del: vi.fn(),
        deleteByPattern: vi.fn(),
      };
      BackendCacheService.attachRedis(redisMock as unknown as RedisService);

      const finOps = new AiFinOpsService(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );
      const resilience = new ResilienceService(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );

      const upstreamVector = Array.from({ length: EMBEDDING_DIMENSION }, (_, i) =>
        i === 0 ? 3 : i === 1 ? 4 : 0,
      );
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => ({ embedding: { values: upstreamVector } }),
        } as unknown as Response);

      const service = new EmbeddingService(
        resilience,
        finOps,
        loggerMock as unknown as StructuredLoggerService,
      );

      // 1st call -> hits Gemini Embeddings API & populates L1 + L2 Redis
      const first = await service.embedText('Le subjonctif présent', {
        tenantId: 'tenant-1',
      });
      expect(first.fallback).toBe(false);
      expect(first.cached).toBe(false);
      expect(first.embedding).toHaveLength(EMBEDDING_DIMENSION);
      expect(l2Norm(first.embedding)).toBeCloseTo(1, 5);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
      expect(String(calledUrl)).toContain(
        'models/gemini-embedding-001:embedContent',
      );
      const parsedBody = JSON.parse(String(calledInit?.body));
      expect(parsedBody.outputDimensionality).toBe(EMBEDDING_DIMENSION);

      expect(redisMock.set).toHaveBeenCalledWith(
        expect.stringMatching(/^l2:emb:v1:[a-f0-9]{64}$/),
        expect.any(String),
        EMBEDDING_CACHE_TTL_SECONDS,
      );

      // 2nd call (L1 hit) -> 0 API calls
      const second = await service.embedText('Le subjonctif présent', {
        tenantId: 'tenant-1',
      });
      expect(second.cached).toBe(true);
      expect(second.embedding).toEqual(first.embedding);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Clear L1 memory only to force L2 Redis hit -> still 0 API calls
      BackendCacheService.invalidate();
      const third = await service.embedText('Le subjonctif présent', {
        tenantId: 'tenant-1',
      });
      expect(third.cached).toBe(true);
      expect(third.embedding).toEqual(first.embedding);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const summary = await finOps.getSummary('tenant-1');
      expect(summary.totalCalls).toBe(3);
      expect(summary.cacheHits).toBe(2);
      expect(summary.byProvider.cache.costUsd).toBe(0);
    });

    it('falls back gracefully when Gemini Embeddings upstream fails', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      const finOps = new AiFinOpsService();
      const resilience = new ResilienceService();

      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: false,
        status: 503,
        headers: new Headers(),
      } as unknown as Response);

      const service = new EmbeddingService(
        resilience,
        finOps,
        loggerMock as unknown as StructuredLoggerService,
      );

      const res = await service.embedText('German accusative case');
      expect(res.fallback).toBe(true);
      expect(res.embedding).toHaveLength(EMBEDDING_DIMENSION);
      expect(l2Norm(res.embedding)).toBeCloseTo(1, 5);

      const summary = await finOps.getSummary();
      expect(summary.errorCalls).toBe(1);
    });
  });

  describe('RagService (Hybrid RRF + Tenant Isolation + pgvector + Grounded QA)', () => {
    it('initializes pgvector extension, table, HNSW cosine index, and GIN tsvector index when Prisma SQL is available', async () => {
      const executedSql: string[] = [];
      const prismaMock = {
        $executeRawUnsafe: vi.fn(async (sql: string) => {
          executedSql.push(sql);
          return 1;
        }),
        $queryRawUnsafe: vi.fn(async () => [
          { total_documents: 1, total_chunks: 1, total_tokens: 12 },
        ]),
      };

      const rag = new RagService(
        prismaMock as unknown as PrismaService,
        new EmbeddingService(),
        undefined,
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );

      const active = await rag.ensurePgVectorSchema();
      expect(active).toBe(true);

      const joined = executedSql.join('\n');
      expect(joined).toContain('CREATE EXTENSION IF NOT EXISTS vector');
      expect(joined).toContain('CREATE TABLE IF NOT EXISTS rag_document_chunks');
      expect(joined).toContain('USING hnsw (embedding vector_cosine_ops)');
      expect(joined).toContain('USING GIN (search_tsv)');

      const stats = await rag.getStats('tenant-a');
      expect(stats.pgvectorActive).toBe(true);
      expect(stats.totalChunks).toBe(1);
    });

    it('executes Hybrid RRF SQL query over pgvector and ts_rank when pgvector is active', async () => {
      const prismaMock = {
        $executeRawUnsafe: vi.fn().mockResolvedValue(1),
        $queryRawUnsafe: vi.fn(async (sql: string) => {
          if (sql.includes('FULL OUTER JOIN lexical_candidates')) {
            return [
              {
                id: 'doc-1::chunk::0',
                source_id: 'doc-1',
                tenant_id: 'tenant-a',
                course_id: 'fr-a1',
                session_number: 2,
                skill_type: 'SPEAKING',
                source_type: 'CURRICULUM_SESSION',
                title: 'Session 2: Polite Ordering',
                chunk_index: 0,
                chunk_text: 'Use "Je voudrais un café" at the bakery.',
                token_count: 11,
                metadata: { cefrLevel: 'A1' },
                vector_score: 0.89,
                lexical_score: 0.42,
                score: 0.98,
              },
            ];
          }
          return [{ total_documents: 1, total_chunks: 1, total_tokens: 11 }];
        }),
      };

      const rag = new RagService(
        prismaMock as unknown as PrismaService,
        new EmbeddingService(),
      );

      const res = await rag.retrieveContext('Je voudrais un café', {
        tenantId: 'tenant-a',
        courseId: 'fr-a1',
        topK: 3,
      });

      expect(res.pgvectorActive).toBe(true);
      expect(res.chunks).toHaveLength(1);
      expect(res.chunks[0].sessionNumber).toBe(2);
      expect(res.contextText).toContain('Session 2');

      const queryCall = prismaMock.$queryRawUnsafe.mock.calls.find((c) =>
        String(c[0]).includes('FULL OUTER JOIN lexical_candidates'),
      );
      expect(queryCall).toBeDefined();
      expect(String(queryCall![0])).toContain('1 - (embedding <=> $1::vector)');
      expect(String(queryCall![0])).toContain('ts_rank(search_tsv');
      expect(String(queryCall![0])).toContain(
        '(tenant_id IS NULL OR tenant_id = $3)',
      );
    });

    it('ranks chunks using Hybrid RRF (0.7 vector + 0.3 lexical) in offline memory fallback', async () => {
      // Craft an embedder where chunk-semantic and chunk-hybrid have equal vector similarity,
      // so the exact lexical keyword match breaks the tie and lifts chunk-hybrid to #1 via RRF.
      const customEmbedder = {
        embedText: vi.fn(async (text: string) => {
          const vec = new Array<number>(EMBEDDING_DIMENSION).fill(0);
          if (text.includes('SUBJUNCTIVE_HYBRID') || text.includes('subjonctif')) {
            vec[0] = 0.9;
            vec[1] = 0.43589;
          } else if (text.includes('SEMANTIC_ONLY')) {
            vec[0] = 0.9;
            vec[1] = 0.43589;
          } else {
            vec[2] = 1;
          }
          return {
            embedding: vec,
            model: 'mock',
            cached: false,
            fallback: false,
            dimensions: EMBEDDING_DIMENSION,
          };
        }),
        embedBatch: vi.fn(async (texts: string[]) =>
          Promise.all(texts.map((t) => customEmbedder.embedText(t))),
        ),
      };

      const rag = new RagService(
        undefined,
        customEmbedder as unknown as EmbeddingService,
      );

      await rag.ingestDocument({
        sourceId: 'sess-sem',
        title: 'Session 5: Grammar Overview',
        content: 'SEMANTIC_ONLY expressing wishes and emotions in complex clauses.',
        courseId: 'fr-b1',
        sessionNumber: 5,
      });

      await rag.ingestDocument({
        sourceId: 'sess-hyb',
        title: 'Session 6: Le Subjonctif',
        content:
          'SUBJUNCTIVE_HYBRID Il faut que tu fasses tes devoirs using subjonctif.',
        courseId: 'fr-b1',
        sessionNumber: 6,
      });

      const result = await rag.retrieveContext('How do I use subjonctif?', {
        courseId: 'fr-b1',
        topK: 2,
      });

      expect(result.pgvectorActive).toBe(false);
      expect(result.chunks).toHaveLength(2);
      expect(result.chunks[0].sourceId).toBe('sess-hyb');
      expect(result.chunks[0].lexicalScore).toBeGreaterThan(0);
      expect(result.chunks[1].lexicalScore).toBe(0);
      expect(result.chunks[0].score).toBeGreaterThan(result.chunks[1].score);
    });

    it('enforces strict tenant isolation (global null + matching tenantId allowed, other tenant blocked)', async () => {
      const rag = new RagService(undefined, new EmbeddingService());

      await rag.ingestDocument({
        sourceId: 'global-doc',
        title: 'Session 1: Global Alphabet',
        content: 'Pronunciation guide for French vowels a e i o u.',
        tenantId: null,
        courseId: 'fr-a1',
        sessionNumber: 1,
      });

      await rag.ingestDocument({
        sourceId: 'tenant-a-doc',
        title: 'Session 2: Campus A Vocabulary',
        content: 'Exclusive campus A French vowels and café vocabulary.',
        tenantId: 'tenant-a',
        courseId: 'fr-a1',
        sessionNumber: 2,
      });

      await rag.ingestDocument({
        sourceId: 'tenant-b-doc',
        title: 'Session 2: Campus B Secret Policy',
        content: 'Confidential tenant-b French vowels grading rubric.',
        tenantId: 'tenant-b',
        courseId: 'fr-a1',
        sessionNumber: 2,
      });

      const resA = await rag.retrieveContext('French vowels vocabulary', {
        tenantId: 'tenant-a',
        topK: 10,
      });

      const sourceIdsA = resA.chunks.map((c) => c.sourceId);
      expect(sourceIdsA).toContain('global-doc');
      expect(sourceIdsA).toContain('tenant-a-doc');
      expect(sourceIdsA).not.toContain('tenant-b-doc');

      const statsA = await rag.getStats('tenant-a');
      expect(statsA.totalDocuments).toBe(2);
    });

    it('syncs CurriculumSessions from Prisma and replaces prior chunks on re-ingest', async () => {
      const prismaMock = {
        $executeRawUnsafe: vi.fn().mockRejectedValue(new Error('no pgvector')),
        curriculumSessions: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'cs-1',
              courseId: 'de-a1',
              tenantId: 'tenant-1',
              cefrLevel: 'A1',
              sessionNumber: 1,
              sessionTitle: 'Begrüßungen',
              skillType: 'SPEAKING',
              content: '<p>Guten Morgen and Guten Tag are formal greetings.</p>',
              speakingPrompt: 'Greet your instructor politely.',
            },
          ]),
        },
      };

      const rag = new RagService(
        prismaMock as unknown as PrismaService,
        new EmbeddingService(),
      );

      const syncRes = await rag.syncCurriculumSessions('tenant-1', 'de-a1');
      expect(syncRes.syncedSessions).toBe(1);
      expect(syncRes.totalChunks).toBe(1);

      // Re-ingest updated content for the same sourceId -> deletes old chunk
      await rag.ingestDocument({
        sourceId: 'curriculum-session:cs-1',
        title: 'Begrüßungen Updated',
        content: 'Hallo and Tschüss are informal German greetings.',
        tenantId: 'tenant-1',
        courseId: 'de-a1',
        sessionNumber: 1,
      });

      const stats = await rag.getStats('tenant-1');
      expect(stats.totalDocuments).toBe(1);
      expect(stats.totalChunks).toBe(1);

      const retrieved = await rag.retrieveContext('informal Tschüss', {
        tenantId: 'tenant-1',
      });
      expect(retrieved.chunks[0].chunkText).toContain('Tschüss');
      expect(retrieved.chunks[0].chunkText).not.toContain('Guten Morgen');
    });

    it('askWithRag grounds answers in syllabus citations, applies OutputGuardrailService, and logs to RAGQueries', async () => {
      const ragQueriesCreate = vi.fn().mockResolvedValue({ id: 'q-1' });
      const prismaMock = {
        $executeRawUnsafe: vi.fn().mockRejectedValue(new Error('offline')),
        rAGQueries: { create: ragQueriesCreate },
      };

      const aiGatewayMock = {
        generateText: vi.fn().mockResolvedValue({
          text: 'Per Session 3, use "Je voudrais" to order politely. <system>leaked</system>',
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          cacheHit: false,
          failoverUsed: false,
          inputTokens: 120,
          outputTokens: 20,
        }),
      };

      const guardrail = new OutputGuardrailService();
      const rag = new RagService(
        prismaMock as unknown as PrismaService,
        new EmbeddingService(),
        aiGatewayMock as unknown as AiGatewayService,
        guardrail,
      );

      await rag.ingestDocument({
        sourceId: 'fr-s3',
        title: 'At the Bakery',
        content:
          'In Session 3, students practice ordering croissants using "Je voudrais".',
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
        sessionNumber: 3,
      });

      const result = await rag.askWithRag(
        'How do I order croissants politely?',
        {
          tenantId: 'tenant-1',
          userId: 'student-9',
          courseId: 'fr-a1',
          level: 'A1',
        },
      );

      expect(aiGatewayMock.generateText).toHaveBeenCalledTimes(1);
      const [promptArg, systemArg] = aiGatewayMock.generateText.mock.calls[0];
      expect(promptArg).toContain('<syllabus_context>');
      expect(promptArg).toContain('Session 3');
      expect(systemArg).toContain('cite the exact Session numbers');

      expect(result.answer).toContain('Session 3');
      expect(result.answer).not.toContain('<system>');
      expect(result.citations).toHaveLength(1);
      expect(result.citations[0].sessionNumber).toBe(3);
      expect(result.contextUsedTokens).toBeGreaterThan(0);

      expect(ragQueriesCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'tenant-1',
            studentUserId: 'student-9',
            queryText: 'How do I order croissants politely?',
          }),
        }),
      );
    });

    it('askWithRag handles empty/non-matching syllabus safely without inventing facts', async () => {
      const aiGatewayMock = {
        generateText: vi.fn().mockResolvedValue({
          text: 'No matching syllabus chunk was found for this topic.',
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          cacheHit: false,
          failoverUsed: false,
          inputTokens: 40,
          outputTokens: 12,
        }),
      };

      const rag = new RagService(
        undefined,
        new EmbeddingService(),
        aiGatewayMock as unknown as AiGatewayService,
        new OutputGuardrailService(),
      );

      const result = await rag.askWithRag('What is the astrophysics syllabus?', {
        courseId: 'fr-a1',
      });

      expect(result.citations).toEqual([]);
      expect(result.contextUsedTokens).toBe(0);
      expect(result.answer.toLowerCase()).toContain('no matching');
    });
  });

  describe('SemanticCacheService & RagService Semantic Cache', () => {
    function makeBasisVector(cosWithAxis0: number): number[] {
      const vec = new Array<number>(EMBEDDING_DIMENSION).fill(0);
      vec[0] = cosWithAxis0;
      vec[1] = Math.sqrt(Math.max(0, 1 - cosWithAxis0 * cosWithAxis0));
      return vec;
    }

    it('initializes rag_semantic_cache DDL + HNSW cosine index and queries with strict tenant isolation & TTL', async () => {
      const executedSql: string[] = [];
      const queryCalls: Array<{ sql: string; params: any[] }> = [];
      const prismaMock = {
        $executeRawUnsafe: vi.fn(async (sql: string) => {
          executedSql.push(sql);
          return 1;
        }),
        $queryRawUnsafe: vi.fn(async (sql: string, ...params: any[]) => {
          queryCalls.push({ sql, params });
          return [
            {
              id: 'sc-1',
              tenant_id: 'tenant-a',
              course_id: 'fr-a1',
              query_text: 'How to say hello?',
              answer_text: 'Per Session 1, say Bonjour.',
              citations: [{ chunkId: 'c1', sourceId: 'doc-1', sessionNumber: 1 }],
              similarity: 0.96,
              expires_at: new Date(Date.now() + 60_000).toISOString(),
              created_at: new Date().toISOString(),
            },
          ];
        }),
      };

      const cache = new SemanticCacheService(
        prismaMock as unknown as PrismaService,
        loggerMock as unknown as StructuredLoggerService,
      );

      const hit = await cache.lookup(makeBasisVector(1), {
        tenantId: 'tenant-a',
        courseId: 'fr-a1',
      });

      expect(hit).not.toBeNull();
      expect(hit!.pgvectorActive).toBe(true);
      expect(hit!.answer).toBe('Per Session 1, say Bonjour.');
      expect(hit!.similarity).toBeCloseTo(0.96, 4);

      const ddlSql = executedSql.join('\n');
      expect(ddlSql).toContain('CREATE TABLE IF NOT EXISTS rag_semantic_cache');
      expect(ddlSql).toContain('embedding vector(768)');
      expect(ddlSql).toContain('USING hnsw (embedding vector_cosine_ops)');

      expect(queryCalls).toHaveLength(1);
      expect(queryCalls[0].sql).toContain('expires_at > NOW()');
      expect(queryCalls[0].sql).toContain('tenant_id IS NOT DISTINCT FROM $2');
      expect(queryCalls[0].sql).toContain('course_id IS NOT DISTINCT FROM $3');
      expect(queryCalls[0].params[1]).toBe('tenant-a');
      expect(queryCalls[0].params[2]).toBe('fr-a1');
      expect(queryCalls[0].params[3]).toBe(0.92);
    });

    it('hits semantic cache when similarity >= 0.92, skips LLM call, and records $0 FinOps cost', async () => {
      const embedderMock = {
        embedText: vi.fn(async (text: string) => {
          const vec = text.includes('croissant')
            ? makeBasisVector(0.96) // cosine similarity with axis0 = 0.96 >= 0.92
            : makeBasisVector(1);
          return {
            embedding: vec,
            model: 'mock',
            cached: false,
            fallback: false,
            dimensions: EMBEDDING_DIMENSION,
          };
        }),
        embedBatch: vi.fn(async (texts: string[]) =>
          texts.map(() => ({
            embedding: makeBasisVector(1),
            model: 'mock',
            cached: false,
            fallback: false,
            dimensions: EMBEDDING_DIMENSION,
          })),
        ),
      };

      const aiGatewayMock = {
        generateText: vi.fn().mockResolvedValue({
          text: 'Per Session 3, say "Je voudrais un croissant".',
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          cacheHit: false,
          failoverUsed: false,
          inputTokens: 100,
          outputTokens: 18,
        }),
      };

      const semanticCache = new SemanticCacheService(undefined);
      const finOps = new AiFinOpsService(
        undefined,
        loggerMock as unknown as StructuredLoggerService,
      );

      const rag = new RagService(
        undefined,
        embedderMock as unknown as EmbeddingService,
        aiGatewayMock as unknown as AiGatewayService,
        new OutputGuardrailService(),
        loggerMock as unknown as StructuredLoggerService,
        semanticCache,
        finOps,
      );

      await rag.ingestDocument({
        sourceId: 'fr-s3',
        title: 'Bakery Ordering',
        content: 'Session 3 covers polite bakery ordering with Je voudrais.',
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
        sessionNumber: 3,
      });

      // 1st query -> cache miss -> embeds once -> runs Hybrid RAG + LLM
      const first = await rag.askWithRag('How do I order at a bakery?', {
        tenantId: 'tenant-1',
        userId: 'stu-1',
        courseId: 'fr-a1',
      });
      expect(first.semanticCacheHit).toBe(false);
      expect(first.contextUsedTokens).toBeGreaterThan(0);
      expect(aiGatewayMock.generateText).toHaveBeenCalledTimes(1);
      expect(embedderMock.embedText).toHaveBeenCalledTimes(1);

      // 2nd semantically similar query (cos = 0.96 >= 0.92) -> cache hit -> LLM skipped!
      const second = await rag.askWithRag('How do I order a croissant politely?', {
        tenantId: 'tenant-1',
        userId: 'stu-1',
        courseId: 'fr-a1',
      });
      expect(second.semanticCacheHit).toBe(true);
      expect(second.similarity).toBeGreaterThanOrEqual(0.92);
      expect(second.contextUsedTokens).toBe(0);
      expect(second.answer).toBe(first.answer);
      expect(second.citations).toEqual(first.citations);
      expect(aiGatewayMock.generateText).toHaveBeenCalledTimes(1);
      expect(embedderMock.embedText).toHaveBeenCalledTimes(2);

      const summary = await finOps.getSummary('tenant-1');
      expect(summary.totalCalls).toBe(1);
      expect(summary.cacheHits).toBe(1);
      expect(summary.totalCostUsd).toBe(0);
      expect(summary.byProvider.cache.costUsd).toBe(0);
    });

    it('misses semantic cache when similarity < 0.92 and invokes LLM', async () => {
      const embedderMock = {
        embedText: vi.fn(async (text: string) => {
          const vec = text.includes('dissimilar')
            ? makeBasisVector(0.85) // < 0.92 threshold
            : makeBasisVector(1);
          return {
            embedding: vec,
            model: 'mock',
            cached: false,
            fallback: false,
            dimensions: EMBEDDING_DIMENSION,
          };
        }),
        embedBatch: vi.fn(async (texts: string[]) =>
          texts.map(() => ({
            embedding: makeBasisVector(1),
            model: 'mock',
            cached: false,
            fallback: false,
            dimensions: EMBEDDING_DIMENSION,
          })),
        ),
      };

      const aiGatewayMock = {
        generateText: vi
          .fn()
          .mockResolvedValueOnce({
            text: 'Answer for bakery question (Session 1).',
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            cacheHit: false,
            failoverUsed: false,
            inputTokens: 90,
            outputTokens: 15,
          })
          .mockResolvedValueOnce({
            text: 'Answer for dissimilar grammar question (Session 2).',
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            cacheHit: false,
            failoverUsed: false,
            inputTokens: 95,
            outputTokens: 16,
          }),
      };

      const rag = new RagService(
        undefined,
        embedderMock as unknown as EmbeddingService,
        aiGatewayMock as unknown as AiGatewayService,
        new OutputGuardrailService(),
        undefined,
        new SemanticCacheService(undefined),
      );

      const first = await rag.askWithRag('Bakery ordering phrases', {
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
      });
      expect(first.semanticCacheHit).toBe(false);

      const second = await rag.askWithRag('dissimilar grammar topic', {
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
      });
      expect(second.semanticCacheHit).toBe(false);
      expect(second.answer).toContain('dissimilar grammar');
      expect(aiGatewayMock.generateText).toHaveBeenCalledTimes(2);
    });

    it('respects TTL expiry (default 21600s = 6h and custom TTL)', async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
        const cache = new SemanticCacheService(undefined);
        const vec = makeBasisVector(1);

        await cache.store({
          queryText: 'What is Session 1?',
          embedding: vec,
          answer: 'Greetings',
          citations: [],
          tenantId: 'tenant-1',
          courseId: 'fr-a1',
        });

        // Just before 6h -> still valid
        vi.advanceTimersByTime((DEFAULT_SEMANTIC_CACHE_TTL_SECONDS - 5) * 1000);
        const beforeExpiry = await cache.lookup(vec, {
          tenantId: 'tenant-1',
          courseId: 'fr-a1',
        });
        expect(beforeExpiry).not.toBeNull();

        // Past 6h -> expired
        vi.advanceTimersByTime(10 * 1000);
        const afterExpiry = await cache.lookup(vec, {
          tenantId: 'tenant-1',
          courseId: 'fr-a1',
        });
        expect(afterExpiry).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('enforces strict tenant isolation across semantic cache lookups', async () => {
      const cache = new SemanticCacheService(undefined);
      const vec = makeBasisVector(1);

      await cache.store({
        queryText: 'Campus grading policy',
        embedding: vec,
        answer: 'Tenant A confidential policy',
        citations: [],
        tenantId: 'tenant-a',
        courseId: 'fr-a1',
      });

      const hitA = await cache.lookup(vec, {
        tenantId: 'tenant-a',
        courseId: 'fr-a1',
      });
      const hitB = await cache.lookup(vec, {
        tenantId: 'tenant-b',
        courseId: 'fr-a1',
      });
      const hitGlobal = await cache.lookup(vec, {
        tenantId: undefined,
        courseId: 'fr-a1',
      });

      expect(hitA?.answer).toBe('Tenant A confidential policy');
      expect(hitB).toBeNull();
      expect(hitGlobal).toBeNull();
    });

    it('invalidates scoped semantic cache entries when ingestDocument updates curriculum', async () => {
      const embedderMock = {
        embedText: vi.fn(async () => ({
          embedding: makeBasisVector(1),
          model: 'mock',
          cached: false,
          fallback: false,
          dimensions: EMBEDDING_DIMENSION,
        })),
        embedBatch: vi.fn(async (texts: string[]) =>
          texts.map(() => ({
            embedding: makeBasisVector(1),
            model: 'mock',
            cached: false,
            fallback: false,
            dimensions: EMBEDDING_DIMENSION,
          })),
        ),
      };

      const aiGatewayMock = {
        generateText: vi
          .fn()
          .mockResolvedValueOnce({
            text: 'Old answer for tenant-1 (Session 1).',
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            cacheHit: false,
            failoverUsed: false,
            inputTokens: 80,
            outputTokens: 12,
          })
          .mockResolvedValueOnce({
            text: 'Answer for tenant-2 (Session 1).',
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            cacheHit: false,
            failoverUsed: false,
            inputTokens: 80,
            outputTokens: 12,
          })
          .mockResolvedValueOnce({
            text: 'Updated answer for tenant-1 (Session 1).',
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            cacheHit: false,
            failoverUsed: false,
            inputTokens: 85,
            outputTokens: 14,
          }),
      };

      const semanticCache = new SemanticCacheService(undefined);
      const rag = new RagService(
        undefined,
        embedderMock as unknown as EmbeddingService,
        aiGatewayMock as unknown as AiGatewayService,
        new OutputGuardrailService(),
        undefined,
        semanticCache,
      );

      await rag.ingestDocument({
        sourceId: 'fr-s1',
        title: 'Session 1',
        content: 'Bonjour means hello.',
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
        sessionNumber: 1,
      });

      // Populate cache for tenant-1 and tenant-2
      const t1First = await rag.askWithRag('What does Bonjour mean?', {
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
      });
      expect(t1First.semanticCacheHit).toBe(false);

      const t2First = await rag.askWithRag('What does Bonjour mean?', {
        tenantId: 'tenant-2',
        courseId: 'fr-a1',
      });
      expect(t2First.semanticCacheHit).toBe(false);

      // Confirm cache hit for tenant-1 before re-ingest
      const t1Cached = await rag.askWithRag('What does Bonjour mean?', {
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
      });
      expect(t1Cached.semanticCacheHit).toBe(true);
      expect(aiGatewayMock.generateText).toHaveBeenCalledTimes(2);

      // Update tenant-1 curriculum -> invalidates tenant-1 fr-a1 cache ONLY
      await rag.ingestDocument({
        sourceId: 'fr-s1',
        title: 'Session 1 Updated',
        content: 'Bonjour means good morning or hello in formal contexts.',
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
        sessionNumber: 1,
      });

      const t1AfterIngest = await rag.askWithRag('What does Bonjour mean?', {
        tenantId: 'tenant-1',
        courseId: 'fr-a1',
      });
      expect(t1AfterIngest.semanticCacheHit).toBe(false);
      expect(t1AfterIngest.answer).toContain('Updated answer for tenant-1');
      expect(aiGatewayMock.generateText).toHaveBeenCalledTimes(3);

      // tenant-2 cache remains intact
      const t2StillCached = await rag.askWithRag('What does Bonjour mean?', {
        tenantId: 'tenant-2',
        courseId: 'fr-a1',
      });
      expect(t2StillCached.semanticCacheHit).toBe(true);
      expect(t2StillCached.answer).toContain('Answer for tenant-2');
      expect(aiGatewayMock.generateText).toHaveBeenCalledTimes(3);
    });
  });
});
