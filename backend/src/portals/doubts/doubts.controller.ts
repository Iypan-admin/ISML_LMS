import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Optional,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PromptInjectionGuard } from '../../common/prompt-injection.guard';
import { RealtimeEventBusService } from '../../common/realtime-event-bus.service';
import { RedisService } from '../../common/redis.service';
import { PrismaService } from '../../prisma/prisma.service';

const TYPING_TTL_SECONDS = 6;
const TYPING_TTL_MS = TYPING_TTL_SECONDS * 1000;

@UseGuards(JwtAuthGuard)
@Controller('api/portals/doubts')
export class DoubtsController {
  private readonly doubtTypingMap = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly eventBus?: RealtimeEventBusService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private async markTyping(conversationId: string, role: 'STUDENT' | 'TUTOR'): Promise<void> {
    const typingKey = `doubt:typing:${conversationId}:${role}`;
    this.doubtTypingMap.set(`${conversationId}:${role}`, Date.now());
    if (this.redisService) {
      try {
        await this.redisService.set(typingKey, '1', TYPING_TTL_SECONDS);
      } catch {
        // In-memory map already recorded timestamp as fallback
      }
    }
  }

  private async isTypingActive(conversationId: string, role: 'STUDENT' | 'TUTOR'): Promise<boolean> {
    const typingKey = `doubt:typing:${conversationId}:${role}`;
    if (this.redisService) {
      try {
        const val = await this.redisService.get(typingKey);
        if (val === '1' || Boolean(val && val !== '0')) {
          return true;
        }
      } catch {
        // Fall back to in-memory map below
      }
    }
    const ts = this.doubtTypingMap.get(`${conversationId}:${role}`);
    return Boolean(ts && Date.now() - ts < TYPING_TTL_MS);
  }

  @Get()
  async getDoubts(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const userId = req.user?.sub;
    const tenantId = req.user?.tenantId;

    const where: any = {};
    if (userRole === 'STUDENT') {
      where.studentUserId = userId;
    } else if (userRole === 'TUTOR') {
      const [tutorBatches, liveTutorClasses] = await Promise.all([
        this.prisma.batchTutors.findMany({
          where: { tutorUserId: userId },
          select: { batchId: true },
        }),
        this.prisma.liveClasses.findMany({
          where: { mainTutorUserId: userId },
          select: { batchId: true },
        }),
      ]);
      const batchIds = Array.from(
        new Set(
          [
            ...tutorBatches.map((bt) => bt.batchId),
            ...liveTutorClasses.map((lc) => lc.batchId),
          ].filter(Boolean),
        ),
      );
      if (batchIds.length > 0 && tenantId) {
        where.OR = [{ batchId: { in: batchIds } }, { tenantId }];
      } else if (batchIds.length > 0) {
        where.batchId = { in: batchIds };
      } else if (tenantId) {
        where.tenantId = tenantId;
      } else {
        return { status: 'success', data: [] };
      }
    } else if (tenantId && userRole !== 'SUPER_ADMIN') {
      where.tenantId = tenantId;
    }

    const conversations = await this.prisma.academicConversations.findMany({
      where,
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const userIds = Array.from(
      new Set(
        [
          ...conversations.map((c) => c.studentUserId),
          ...conversations.flatMap((c) => c.messages.map((m) => m.senderUserId)),
        ].filter(Boolean),
      ),
    );
    const usersList =
      userIds.length > 0
        ? await this.prisma.users.findMany({
            where: { id: { in: userIds } },
            select: { id: true, firstName: true, lastName: true, email: true, userType: true },
          })
        : [];
    const userMap = new Map(
      usersList.map((u) => [
        u.id,
        {
          id: u.id,
          name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email,
          email: u.email,
          userType: u.userType,
        },
      ]),
    );

    const batchIds = Array.from(new Set(conversations.map((c) => c.batchId).filter(Boolean)));
    const [batchTutors, liveClassesForBatches] =
      batchIds.length > 0
        ? await Promise.all([
            this.prisma.batchTutors.findMany({
              where: { batchId: { in: batchIds } },
              select: { batchId: true, tutorUserId: true },
            }),
            this.prisma.liveClasses.findMany({
              where: { batchId: { in: batchIds } },
              select: { batchId: true, mainTutorUserId: true },
            }),
          ])
        : [[], []];
    const tutorUserIds = Array.from(
      new Set(
        [
          ...batchTutors.map((bt) => bt.tutorUserId),
          ...liveClassesForBatches.map((lc) => lc.mainTutorUserId),
        ].filter(Boolean),
      ),
    );
    const tutorUsers =
      tutorUserIds.length > 0
        ? await this.prisma.users.findMany({
            where: { id: { in: tutorUserIds } },
            select: { id: true, firstName: true, lastName: true, email: true },
          })
        : [];
    const tutorNameById = new Map(
      tutorUsers.map((u) => [u.id, `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email]),
    );
    const tutorByBatch = new Map<string, string>();
    batchTutors.forEach((bt) => {
      if (!tutorByBatch.has(bt.batchId) && tutorNameById.has(bt.tutorUserId)) {
        tutorByBatch.set(bt.batchId, tutorNameById.get(bt.tutorUserId)!);
      }
    });
    liveClassesForBatches.forEach((lc) => {
      if (!tutorByBatch.has(lc.batchId) && tutorNameById.has(lc.mainTutorUserId)) {
        tutorByBatch.set(lc.batchId, tutorNameById.get(lc.mainTutorUserId)!);
      }
    });

    const otherRole: 'STUDENT' | 'TUTOR' = userRole === 'STUDENT' ? 'TUTOR' : 'STUDENT';
    const data = await Promise.all(
      conversations.map(async (c) => {
        const stu = userMap.get(c.studentUserId);
        const msgs = c.messages || [];
        const firstMsg = msgs[0];
        const tutorReplies = msgs.filter((m) => m.senderUserId !== c.studentUserId);
        const isOtherTyping = await this.isTypingActive(c.id, otherRole);
        return {
          id: c.id,
          subject: c.title,
          question: firstMsg?.messageText || c.title,
          status: c.status,
          studentId: c.studentUserId,
          studentName: stu?.name || 'Student',
          studentEmail: stu?.email || '',
          tutorName: tutorByBatch.get(c.batchId) || 'Assigned Tutor',
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          isOtherTyping,
          messages: msgs.map((m) => {
            const sender = userMap.get(m.senderUserId);
            const resolvedRole =
              m.messageType === 'TUTOR'
                ? 'TUTOR'
                : m.messageType === 'STUDENT'
                  ? 'STUDENT'
                  : m.senderUserId === c.studentUserId
                    ? 'STUDENT'
                    : 'TUTOR';
            return {
              id: m.id,
              senderRole: resolvedRole,
              senderName: sender?.name || (resolvedRole === 'STUDENT' ? 'Student' : 'Tutor'),
              text: m.messageText,
              createdAt: m.createdAt,
            };
          }),
          responses: tutorReplies.map((r) => ({
            id: r.id,
            message: r.messageText,
            responderName: userMap.get(r.senderUserId)?.name || 'Tutor',
            responderRole: 'TUTOR',
            createdAt: r.createdAt,
          })),
        };
      }),
    );

    return { status: 'success', data };
  }

  @UseGuards(JwtAuthGuard, PromptInjectionGuard)
  @Post()
  async postDoubt(@Req() req: any, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const userId = req.user?.sub;
    const tenantId = req.user?.tenantId;

    if (payload?.typing === true && payload?.conversationId) {
      const typingRole: 'STUDENT' | 'TUTOR' = userRole === 'TUTOR' ? 'TUTOR' : 'STUDENT';
      await this.markTyping(payload.conversationId, typingRole);
      this.eventBus?.publish('DOUBTS_UPDATED', {
        conversationId: payload.conversationId,
        typing: true,
      });
      return { status: 'success', typing: true };
    }

    const text = String(payload?.answer || payload?.question || payload?.message || '').trim();
    if (!text) throw new BadRequestException('Message cannot be empty.');

    if (userRole === 'TUTOR' && payload?.ticketId) {
      const conv = await this.prisma.academicConversations.findUnique({
        where: { id: payload.ticketId },
      });
      if (!conv) throw new NotFoundException('Conversation not found.');
      const msg = await this.prisma.academicChatMessages.create({
        data: {
          conversationId: conv.id,
          senderUserId: userId,
          messageType: 'TUTOR',
          messageText: text,
        },
      });
      await this.prisma.academicConversations.update({
        where: { id: conv.id },
        data: { status: 'ANSWERED' },
      });
      this.eventBus?.publish('DOUBTS_UPDATED', { conversationId: conv.id });
      return { status: 'success', data: msg };
    }

    // Student sending a message: reuse existing open conversation or create one for their enrolled batch
    let conv = await this.prisma.academicConversations.findFirst({
      where: { studentUserId: userId },
      orderBy: { updatedAt: 'desc' },
    });

    if (!conv) {
      const enrollment = await this.prisma.studentBatchEnrollments.findFirst({
        where: { studentUserId: userId },
        select: { batchId: true },
      });
      const batch = enrollment?.batchId
        ? await this.prisma.batches.findUnique({
            where: { id: enrollment.batchId },
            select: { id: true, courseId: true, tenantId: true },
          })
        : await this.prisma.batches.findFirst({
            where: tenantId ? { tenantId } : undefined,
            select: { id: true, courseId: true, tenantId: true },
          });

      if (!batch) {
        throw new BadRequestException('No active batch found for student chat.');
      }

      conv = await this.prisma.academicConversations.create({
        data: {
          tenantId: tenantId || batch.tenantId || null,
          batchId: batch.id,
          courseId: batch.courseId,
          studentUserId: userId,
          title: String(payload?.subject || 'Direct Doubt Chat').trim(),
          status: 'OPEN',
        },
      });
    } else {
      await this.prisma.academicConversations.update({
        where: { id: conv.id },
        data: { status: 'OPEN' },
      });
    }

    const msg = await this.prisma.academicChatMessages.create({
      data: {
        conversationId: conv.id,
        senderUserId: userId,
        messageType: 'STUDENT',
        messageText: text,
      },
    });

    this.eventBus?.publish('DOUBTS_UPDATED', { conversationId: conv.id });
    return { status: 'success', data: { id: msg.id, conversationId: conv.id, messageText: msg.messageText } };
  }
}
