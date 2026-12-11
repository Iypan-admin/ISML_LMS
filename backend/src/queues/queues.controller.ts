import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Optional,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuditLogService } from '../common/audit-log.service';
import { DurableJobQueueService } from './durable-job-queue.service';

const ALLOWED_QUEUE_ROLES = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'];

@UseGuards(JwtAuthGuard)
@Controller('api/portals/queues')
export class QueuesController {
  constructor(
    private readonly queue: DurableJobQueueService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  private assertAuthorized(req: any): string {
    const role = String(req?.user?.role || '').toUpperCase();
    if (!ALLOWED_QUEUE_ROLES.includes(role)) {
      throw new ForbiddenException('Insufficient permissions to manage durable job queues.');
    }
    return role;
  }

  @Get('stats')
  async getStats(@Req() req: any) {
    this.assertAuthorized(req);
    return this.queue.getStats();
  }

  @Get('dlq')
  async listDeadLetters(@Req() req: any, @Query('limit') limit?: string) {
    this.assertAuthorized(req);
    const parsedLimit = limit ? Number(limit) : 50;
    const safeLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 50;
    return this.queue.listDeadLetters(safeLimit);
  }

  @Post('dlq/:id/replay')
  async replayDeadLetter(@Req() req: any, @Param('id') id: string) {
    const userRole = this.assertAuthorized(req);
    const replayed = await this.queue.replayDeadLetter(id);
    if (!replayed) {
      throw new NotFoundException(`Dead-letter job "${id}" not found.`);
    }
    try {
      await this.auditLog?.record({
        action: 'DLQ_JOB_REPLAY',
        resourceType: 'durable_job_queue',
        resourceId: id,
        actorUserId: req?.user?.sub ?? req?.user?.id,
        actorRole: userRole,
        tenantId: req?.user?.tenantId ?? req?.user?.campusId,
        requestId: req?.requestId,
        metadata: {
          jobType: replayed.jobType,
          idempotencyKey: replayed.idempotencyKey,
        },
      });
    } catch {
      // Never fail DLQ replay if audit logging fails
    }
    return replayed;
  }
}
