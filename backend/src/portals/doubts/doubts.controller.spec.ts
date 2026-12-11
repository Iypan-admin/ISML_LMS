import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DoubtsController } from './doubts.controller';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PromptInjectionGuard } from '../../common/prompt-injection.guard';

describe('DoubtsController', () => {
  let mockPrisma: any;
  let mockEventBus: { publish: ReturnType<typeof vi.fn> };
  let mockRedis: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn> };
  let controller: DoubtsController;

  const baseConv = {
    id: 'conv-1',
    tenantId: 'inst-1',
    batchId: 'batch-1',
    courseId: 'course-1',
    studentUserId: 'stu-1',
    title: 'French Subjunctive',
    status: 'OPEN',
    createdAt: new Date('2026-01-01T10:00:00Z'),
    updatedAt: new Date('2026-01-01T10:05:00Z'),
    messages: [
      {
        id: 'msg-1',
        conversationId: 'conv-1',
        senderUserId: 'stu-1',
        messageType: 'STUDENT',
        messageText: 'When do we use subjunctive?',
        createdAt: new Date('2026-01-01T10:00:00Z'),
      },
      {
        id: 'msg-2',
        conversationId: 'conv-1',
        senderUserId: 'tut-1',
        messageType: 'TUTOR',
        messageText: 'After expressions of doubt or emotion.',
        createdAt: new Date('2026-01-01T10:05:00Z'),
      },
    ],
  };

  beforeEach(() => {
    mockPrisma = {
      batchTutors: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      liveClasses: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      academicConversations: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: 'conv-1' }),
      },
      academicChatMessages: {
        create: vi.fn(),
      },
      studentBatchEnrollments: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      batches: {
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      users: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    mockEventBus = {
      publish: vi.fn(),
    };
    mockRedis = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
    };
    controller = new DoubtsController(mockPrisma, mockEventBus as any, mockRedis as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Controller & Guard Metadata', () => {
    it('binds to api/portals/doubts and applies JwtAuthGuard + PromptInjectionGuard on POST', () => {
      const path = Reflect.getMetadata(PATH_METADATA, DoubtsController);
      expect(path).toBe('api/portals/doubts');

      const classGuards = Reflect.getMetadata(GUARDS_METADATA, DoubtsController) || [];
      expect(classGuards).toContain(JwtAuthGuard);

      const postGuards = Reflect.getMetadata(GUARDS_METADATA, DoubtsController.prototype.postDoubt) || [];
      expect(postGuards).toEqual(expect.arrayContaining([JwtAuthGuard, PromptInjectionGuard]));
    });
  });

  describe('GET /api/portals/doubts isolation & shape', () => {
    it('isolates STUDENT queries to studentUserId and preserves full response shape', async () => {
      mockPrisma.academicConversations.findMany.mockResolvedValue([baseConv]);
      mockPrisma.users.findMany
        .mockResolvedValueOnce([
          { id: 'stu-1', firstName: 'Asha', lastName: 'Rao', email: 'asha@test.edu', userType: 'STUDENT' },
          { id: 'tut-1', firstName: 'Marc', lastName: 'Dupont', email: 'marc@test.edu', userType: 'TUTOR' },
        ])
        .mockResolvedValueOnce([
          { id: 'tut-1', firstName: 'Marc', lastName: 'Dupont', email: 'marc@test.edu' },
        ]);
      mockPrisma.batchTutors.findMany.mockResolvedValue([{ batchId: 'batch-1', tutorUserId: 'tut-1' }]);

      const res = await controller.getDoubts({
        user: { role: 'STUDENT', sub: 'stu-1', tenantId: 'inst-1' },
      });

      expect(mockPrisma.academicConversations.findMany).toHaveBeenCalledWith({
        where: { studentUserId: 'stu-1' },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
        orderBy: { updatedAt: 'desc' },
      });
      expect(res.status).toBe('success');
      expect(res.data).toHaveLength(1);
      expect(res.data[0]).toEqual({
        id: 'conv-1',
        subject: 'French Subjunctive',
        question: 'When do we use subjunctive?',
        status: 'OPEN',
        studentId: 'stu-1',
        studentName: 'Asha Rao',
        studentEmail: 'asha@test.edu',
        tutorName: 'Marc Dupont',
        createdAt: baseConv.createdAt,
        updatedAt: baseConv.updatedAt,
        isOtherTyping: false,
        messages: [
          {
            id: 'msg-1',
            senderRole: 'STUDENT',
            senderName: 'Asha Rao',
            text: 'When do we use subjunctive?',
            createdAt: baseConv.messages[0].createdAt,
          },
          {
            id: 'msg-2',
            senderRole: 'TUTOR',
            senderName: 'Marc Dupont',
            text: 'After expressions of doubt or emotion.',
            createdAt: baseConv.messages[1].createdAt,
          },
        ],
        responses: [
          {
            id: 'msg-2',
            message: 'After expressions of doubt or emotion.',
            responderName: 'Marc Dupont',
            responderRole: 'TUTOR',
            createdAt: baseConv.messages[1].createdAt,
          },
        ],
      });
    });

    it('isolates TUTOR queries by assigned batchTutors + liveClasses + tenantId', async () => {
      mockPrisma.batchTutors.findMany.mockResolvedValueOnce([{ batchId: 'batch-1' }]);
      mockPrisma.liveClasses.findMany.mockResolvedValueOnce([{ batchId: 'batch-2' }, { batchId: 'batch-1' }]);
      mockPrisma.academicConversations.findMany.mockResolvedValueOnce([]);

      await controller.getDoubts({
        user: { role: 'TUTOR', sub: 'tut-1', tenantId: 'inst-1' },
      });

      expect(mockPrisma.academicConversations.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { OR: [{ batchId: { in: ['batch-1', 'batch-2'] } }, { tenantId: 'inst-1' }] },
        }),
      );
    });

    it('returns empty array for TUTOR with no batches and no tenantId', async () => {
      const res = await controller.getDoubts({
        user: { role: 'TUTOR', sub: 'tut-orphan' },
      });

      expect(res).toEqual({ status: 'success', data: [] });
      expect(mockPrisma.academicConversations.findMany).not.toHaveBeenCalled();
    });

    it('allows SUPER_ADMIN unrestricted read and scopes non-admin tenant roles by tenantId', async () => {
      await controller.getDoubts({ user: { role: 'SUPER_ADMIN', sub: 'sa-1', tenantId: 'inst-1' } });
      expect(mockPrisma.academicConversations.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: {} }),
      );

      await controller.getDoubts({ user: { role: 'COLLEGE_ADMIN', sub: 'ca-1', tenantId: 'inst-2' } });
      expect(mockPrisma.academicConversations.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { tenantId: 'inst-2' } }),
      );
    });
  });

  describe('Typing indicator (Redis + in-memory fallback)', () => {
    it('stores typing state in Redis with 6s TTL and publishes DOUBTS_UPDATED', async () => {
      const res = await controller.postDoubt(
        { user: { role: 'TUTOR', sub: 'tut-1' } },
        { typing: true, conversationId: 'conv-1' },
      );

      expect(res).toEqual({ status: 'success', typing: true });
      expect(mockRedis.set).toHaveBeenCalledWith('doubt:typing:conv-1:TUTOR', '1', 6);
      expect(mockEventBus.publish).toHaveBeenCalledWith('DOUBTS_UPDATED', {
        conversationId: 'conv-1',
        typing: true,
      });
    });

    it('reads cross-pod typing state from Redis for the opposite role', async () => {
      const podBController = new DoubtsController(mockPrisma, mockEventBus as any, mockRedis as any);
      mockPrisma.academicConversations.findMany.mockResolvedValue([baseConv]);
      mockRedis.get.mockImplementation(async (key: string) =>
        key === 'doubt:typing:conv-1:TUTOR' ? '1' : null,
      );

      const res = await podBController.getDoubts({
        user: { role: 'STUDENT', sub: 'stu-1', tenantId: 'inst-1' },
      });

      expect(mockRedis.get).toHaveBeenCalledWith('doubt:typing:conv-1:TUTOR');
      expect(res.data[0].isOtherTyping).toBe(true);
    });

    it('falls back to in-memory Map when Redis is unavailable or throws, and expires after 6s', async () => {
      const noRedisController = new DoubtsController(mockPrisma, mockEventBus as any);
      let now = 1_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => now);

      await noRedisController.postDoubt(
        { user: { role: 'STUDENT', sub: 'stu-1' } },
        { typing: true, conversationId: 'conv-1' },
      );

      mockPrisma.academicConversations.findMany.mockResolvedValue([baseConv]);
      const activeRes = await noRedisController.getDoubts({
        user: { role: 'TUTOR', sub: 'tut-1', tenantId: 'inst-1' },
      });
      expect(activeRes.data[0].isOtherTyping).toBe(true);

      // Advance past 6000ms TTL
      now += 6001;
      const expiredRes = await noRedisController.getDoubts({
        user: { role: 'TUTOR', sub: 'tut-1', tenantId: 'inst-1' },
      });
      expect(expiredRes.data[0].isOtherTyping).toBe(false);

      // Also verify graceful fallback when Redis throws
      mockRedis.set.mockRejectedValueOnce(new Error('Redis down'));
      mockRedis.get.mockRejectedValueOnce(new Error('Redis down'));
      await controller.postDoubt(
        { user: { role: 'TUTOR', sub: 'tut-1' } },
        { typing: true, conversationId: 'conv-1' },
      );
      const fallbackRes = await controller.getDoubts({
        user: { role: 'STUDENT', sub: 'stu-1', tenantId: 'inst-1' },
      });
      expect(fallbackRes.data[0].isOtherTyping).toBe(true);
    });
  });

  describe('POST /api/portals/doubts validation, student chat & tutor reply', () => {
    it('throws 400 BadRequestException for empty or whitespace-only text', async () => {
      await expect(
        controller.postDoubt({ user: { role: 'STUDENT', sub: 'stu-1' } }, { message: '   ' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        controller.postDoubt({ user: { role: 'TUTOR', sub: 'tut-1' } }, {}),
      ).rejects.toThrow('Message cannot be empty.');
    });

    it('creates a new conversation from student enrolled batch when none exists and publishes event', async () => {
      mockPrisma.academicConversations.findFirst.mockResolvedValueOnce(null);
      mockPrisma.studentBatchEnrollments.findFirst.mockResolvedValueOnce({ batchId: 'batch-9' });
      mockPrisma.batches.findUnique.mockResolvedValueOnce({
        id: 'batch-9',
        courseId: 'course-9',
        tenantId: 'inst-9',
      });
      mockPrisma.academicConversations.create.mockResolvedValueOnce({ id: 'conv-new' });
      mockPrisma.academicChatMessages.create.mockResolvedValueOnce({
        id: 'msg-new',
        conversationId: 'conv-new',
        messageText: 'Need help with grammar',
      });

      const res = await controller.postDoubt(
        { user: { role: 'STUDENT', sub: 'stu-1', tenantId: 'inst-1' } },
        { subject: 'Grammar Help', question: 'Need help with grammar' },
      );

      expect(mockPrisma.academicConversations.create).toHaveBeenCalledWith({
        data: {
          tenantId: 'inst-1',
          batchId: 'batch-9',
          courseId: 'course-9',
          studentUserId: 'stu-1',
          title: 'Grammar Help',
          status: 'OPEN',
        },
      });
      expect(mockPrisma.academicChatMessages.create).toHaveBeenCalledWith({
        data: {
          conversationId: 'conv-new',
          senderUserId: 'stu-1',
          messageType: 'STUDENT',
          messageText: 'Need help with grammar',
        },
      });
      expect(mockEventBus.publish).toHaveBeenCalledWith('DOUBTS_UPDATED', {
        conversationId: 'conv-new',
      });
      expect(res).toEqual({
        status: 'success',
        data: {
          id: 'msg-new',
          conversationId: 'conv-new',
          messageText: 'Need help with grammar',
        },
      });
    });

    it('reuses existing student conversation, re-opens it, and publishes event', async () => {
      mockPrisma.academicConversations.findFirst.mockResolvedValueOnce({ id: 'conv-existing' });
      mockPrisma.academicChatMessages.create.mockResolvedValueOnce({
        id: 'msg-follow',
        conversationId: 'conv-existing',
        messageText: 'Follow up question',
      });

      const res = await controller.postDoubt(
        { user: { role: 'STUDENT', sub: 'stu-1' } },
        { message: 'Follow up question' },
      );

      expect(mockPrisma.academicConversations.create).not.toHaveBeenCalled();
      expect(mockPrisma.academicConversations.update).toHaveBeenCalledWith({
        where: { id: 'conv-existing' },
        data: { status: 'OPEN' },
      });
      expect(mockEventBus.publish).toHaveBeenCalledWith('DOUBTS_UPDATED', {
        conversationId: 'conv-existing',
      });
      expect(res).toEqual({
        status: 'success',
        data: {
          id: 'msg-follow',
          conversationId: 'conv-existing',
          messageText: 'Follow up question',
        },
      });
    });

    it('throws 400 when student has no existing conversation and no active batch', async () => {
      await expect(
        controller.postDoubt(
          { user: { role: 'STUDENT', sub: 'stu-nobatch' } },
          { message: 'Hello?' },
        ),
      ).rejects.toThrow('No active batch found for student chat.');
    });

    it('handles tutor reply: marks conversation ANSWERED, creates TUTOR message, and throws 404 if missing', async () => {
      await expect(
        controller.postDoubt(
          { user: { role: 'TUTOR', sub: 'tut-1' } },
          { ticketId: 'missing-conv', answer: 'Here is the answer' },
        ),
      ).rejects.toThrow(NotFoundException);

      mockPrisma.academicConversations.findUnique.mockResolvedValueOnce({ id: 'conv-1' });
      const createdMsg = {
        id: 'msg-tut',
        conversationId: 'conv-1',
        senderUserId: 'tut-1',
        messageType: 'TUTOR',
        messageText: 'Here is the answer',
      };
      mockPrisma.academicChatMessages.create.mockResolvedValueOnce(createdMsg);

      const res = await controller.postDoubt(
        { user: { role: 'TUTOR', sub: 'tut-1' } },
        { ticketId: 'conv-1', answer: 'Here is the answer' },
      );

      expect(mockPrisma.academicConversations.update).toHaveBeenCalledWith({
        where: { id: 'conv-1' },
        data: { status: 'ANSWERED' },
      });
      expect(mockEventBus.publish).toHaveBeenCalledWith('DOUBTS_UPDATED', {
        conversationId: 'conv-1',
      });
      expect(res).toEqual({ status: 'success', data: createdMsg });
    });
  });
});
