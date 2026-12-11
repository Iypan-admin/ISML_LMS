import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpStatus,
  OnModuleInit,
  Optional,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { PromptInjectionGuard } from '../common/prompt-injection.guard';
import { DurableJobQueueService } from '../queues/durable-job-queue.service';
import { RagEvalService } from './rag-eval.service';
import { RagService } from './rag.service';

const ALLOWED_INGEST_ROLES = [
  'SUPER_ADMIN',
  'ADMIN_HEAD',
  'ACADEMIC_MANAGER',
  'TUTOR',
  'COLLEGE_ADMIN',
  'SCHOOL_ADMIN',
];

const GLOBAL_RAG_ROLES = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'];

const ALLOWED_EVAL_READ_ROLES = [
  'SUPER_ADMIN',
  'ADMIN_HEAD',
  'ACADEMIC_MANAGER',
  'TUTOR',
  'COLLEGE_ADMIN',
  'SCHOOL_ADMIN',
];

const ALLOWED_EVAL_RUN_ROLES = [
  'SUPER_ADMIN',
  'ADMIN_HEAD',
  'ACADEMIC_MANAGER',
  'COLLEGE_ADMIN',
  'SCHOOL_ADMIN',
];

@UseGuards(JwtAuthGuard)
@Controller('api/portals/rag')
export class RagController implements OnModuleInit {
  constructor(
    private readonly ragService: RagService,
    @Optional() private readonly durableJobQueue?: DurableJobQueueService,
    @Optional() private readonly ragEval?: RagEvalService,
  ) {}

  private buildIngestDocumentInput(
    payload: any,
    sourceId: string,
    tenantId?: string | null,
    courseId?: string | null,
  ) {
    return {
      sourceId,
      title: payload?.title ? String(payload.title) : undefined,
      content: String(payload?.content || '').trim(),
      tenantId: tenantId ?? null,
      courseId: courseId ?? null,
      sessionNumber: this.parseOptionalInt(payload?.sessionNumber) ?? null,
      skillType: payload?.skillType ? String(payload.skillType) : null,
      sourceType: payload?.sourceType ? String(payload.sourceType) : 'MANUAL',
      metadata:
        payload?.metadata && typeof payload.metadata === 'object'
          ? payload.metadata
          : undefined,
    };
  }

  onModuleInit(): void {
    if (!this.durableJobQueue) return;
    this.durableJobQueue.registerHandler('rag_ingest', async (job) => {
      const p = job.payload || {};
      const tenantId = p.tenantId ?? job.tenantId ?? undefined;
      const courseId = p.courseId ? String(p.courseId).trim() : undefined;

      if (p.syncCurriculum === true || !String(p.content || '').trim()) {
        await this.ragService.syncCurriculumSessions(tenantId, courseId);
        return;
      }

      await this.ragService.ingestDocument(
        this.buildIngestDocumentInput(
          p,
          String(p.sourceId || `manual:${job.id}`),
          tenantId ?? null,
          courseId ?? null,
        ),
      );
    });

    this.durableJobQueue.registerHandler('ai_eval', async (job) => {
      if (!this.ragEval) return;
      await this.ragEval.evaluateLiveSampleJob(job.payload as any);
    });
  }

  private resolveTenantId(req: any, requestedTenantId?: string): string | undefined {
    const role = String(req?.user?.role || '').toUpperCase();
    const jwtTenantId = req?.user?.campusId || req?.user?.tenantId || undefined;
    if (GLOBAL_RAG_ROLES.includes(role)) {
      return requestedTenantId || jwtTenantId;
    }
    return jwtTenantId || requestedTenantId;
  }

  private parseOptionalInt(value: unknown): number | undefined {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    const num = Number(value);
    return Number.isFinite(num) ? Math.floor(num) : undefined;
  }

  @Post('ingest')
  async ingest(
    @Req() req: any,
    @Body() payload: any,
    @Res({ passthrough: true }) res?: any,
  ) {
    const role = String(req?.user?.role || '').toUpperCase();
    if (!ALLOWED_INGEST_ROLES.includes(role)) {
      throw new ForbiddenException(
        'Insufficient permissions to ingest or sync syllabus documents.',
      );
    }

    const tenantId = this.resolveTenantId(req, payload?.tenantId);
    const courseId = payload?.courseId ? String(payload.courseId).trim() : undefined;
    const rawContent = String(payload?.content || '').trim();
    const isSyncCurriculum = payload?.syncCurriculum === true || !rawContent;
    const sourceId =
      String(payload?.sourceId || '').trim() || `manual:${Date.now()}`;

    const documentInput = isSyncCurriculum
      ? null
      : this.buildIngestDocumentInput(
          { ...payload, content: rawContent },
          sourceId,
          tenantId ?? null,
          courseId ?? null,
        );

    if (payload?.async === true && this.durableJobQueue) {
      const jobPayload = isSyncCurriculum
        ? {
            syncCurriculum: true,
            tenantId: tenantId ?? null,
            courseId: courseId ?? null,
          }
        : {
            syncCurriculum: false,
            ...documentInput,
          };

      const job = await this.durableJobQueue.enqueue({
        jobType: 'rag_ingest',
        tenantId: tenantId ?? null,
        idempotencyKey: payload?.idempotencyKey
          ? String(payload.idempotencyKey)
          : null,
        payload: jobPayload,
      });
      res?.status?.(HttpStatus.ACCEPTED);
      return { status: 'accepted', queued: true, jobId: job.id };
    }

    if (isSyncCurriculum) {
      const syncResult = await this.ragService.syncCurriculumSessions(
        tenantId,
        courseId,
      );
      return { status: 'success', data: syncResult };
    }

    const ingestResult = await this.ragService.ingestDocument(documentInput!);

    return { status: 'success', data: ingestResult };
  }

  @UseGuards(JwtAuthGuard, PromptInjectionGuard)
  @Post('query')
  async query(@Req() req: any, @Body() payload: any) {
    const queryText = String(payload?.query || '').trim();
    if (!queryText) {
      throw new BadRequestException('query is required.');
    }

    const tenantId = this.resolveTenantId(req, payload?.tenantId);
    const result = await this.ragService.retrieveContext(queryText, {
      tenantId,
      courseId: payload?.courseId ? String(payload.courseId).trim() : undefined,
      sessionNumber: this.parseOptionalInt(payload?.sessionNumber),
      skillType: payload?.skillType ? String(payload.skillType) : undefined,
      topK: this.parseOptionalInt(payload?.topK),
    });

    return { status: 'success', data: result };
  }

  @UseGuards(JwtAuthGuard, PromptInjectionGuard, AiQuotaGuard)
  @Post('ask')
  async ask(@Req() req: any, @Body() payload: any) {
    const question = String(payload?.question || '').trim();
    if (!question) {
      throw new BadRequestException('question is required.');
    }

    const tenantId = this.resolveTenantId(req, payload?.tenantId);
    const userId = req?.user?.sub || req?.user?.userId || req?.user?.id;

    const result = await this.ragService.askWithRag(question, {
      tenantId,
      userId: userId ? String(userId) : undefined,
      courseId: payload?.courseId ? String(payload.courseId).trim() : undefined,
      sessionNumber: this.parseOptionalInt(payload?.sessionNumber),
      level: payload?.level ? String(payload.level) : undefined,
      topK: this.parseOptionalInt(payload?.topK),
    });

    return { status: 'success', data: result };
  }

  @Get('stats')
  async getStats(@Req() req: any, @Query('tenantId') requestedTenantId?: string) {
    const tenantId = this.resolveTenantId(req, requestedTenantId);
    const stats = await this.ragService.getStats(tenantId);
    return { status: 'success', data: stats };
  }

  @Get('eval')
  async getEvalRuns(@Req() req: any, @Query('limit') limit?: string) {
    const role = String(req?.user?.role || '').toUpperCase();
    if (!ALLOWED_EVAL_READ_ROLES.includes(role)) {
      throw new ForbiddenException(
        'Insufficient permissions to view RAG evaluation runs.',
      );
    }

    const parsedLimit = this.parseOptionalInt(limit);
    const runs = this.ragEval
      ? await this.ragEval.getRecentRuns(parsedLimit ?? 10)
      : [];
    const prodEval = this.ragEval
      ? await this.ragEval.getProdEvalSummary()
      : null;
    return {
      status: 'success',
      data: {
        runs,
        prodEval,
      },
    };
  }

  @Post('eval')
  async runEval(@Req() req: any, @Body() payload?: any) {
    const role = String(req?.user?.role || '').toUpperCase();
    if (!ALLOWED_EVAL_RUN_ROLES.includes(role)) {
      throw new ForbiddenException(
        'Insufficient permissions to run RAG golden evaluation.',
      );
    }

    const actorUserId = req?.user?.sub || req?.user?.userId || req?.user?.id;
    const report = this.ragEval
      ? await this.ragEval.runGoldenEvaluation({
          useLlmJudge: payload?.useLlmJudge === true,
          actorUserId: actorUserId ? String(actorUserId) : undefined,
          tenantId:
            typeof payload?.tenantId === 'string' && payload.tenantId.trim()
              ? payload.tenantId.trim()
              : undefined,
        })
      : null;

    return { status: 'success', data: report };
  }
}
