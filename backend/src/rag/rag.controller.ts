import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AiQuotaGuard } from '../common/ai-quota.guard';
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

@UseGuards(JwtAuthGuard)
@Controller('api/portals/rag')
export class RagController {
  constructor(private readonly ragService: RagService) {}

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
  async ingest(@Req() req: any, @Body() payload: any) {
    const role = String(req?.user?.role || '').toUpperCase();
    if (!ALLOWED_INGEST_ROLES.includes(role)) {
      throw new ForbiddenException(
        'Insufficient permissions to ingest or sync syllabus documents.',
      );
    }

    const tenantId = this.resolveTenantId(req, payload?.tenantId);
    const courseId = payload?.courseId ? String(payload.courseId).trim() : undefined;
    const rawContent = String(payload?.content || '').trim();

    if (payload?.syncCurriculum === true || !rawContent) {
      const syncResult = await this.ragService.syncCurriculumSessions(
        tenantId,
        courseId,
      );
      return { status: 'success', data: syncResult };
    }

    const sourceId =
      String(payload?.sourceId || '').trim() || `manual:${Date.now()}`;

    const ingestResult = await this.ragService.ingestDocument({
      sourceId,
      title: payload?.title ? String(payload.title) : undefined,
      content: rawContent,
      tenantId: tenantId ?? null,
      courseId: courseId ?? null,
      sessionNumber: this.parseOptionalInt(payload?.sessionNumber) ?? null,
      skillType: payload?.skillType ? String(payload.skillType) : null,
      sourceType: payload?.sourceType ? String(payload.sourceType) : 'MANUAL',
      metadata:
        payload?.metadata && typeof payload.metadata === 'object'
          ? payload.metadata
          : undefined,
    });

    return { status: 'success', data: ingestResult };
  }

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

  @UseGuards(JwtAuthGuard, AiQuotaGuard)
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
}
