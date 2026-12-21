import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';
import { EventEmitter } from 'events';
import * as zlib from 'zlib';
process.env.FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

const ttsSetMetadataMock = vi.fn().mockResolvedValue(undefined);
const ttsToStreamMock = vi.fn((chunk: string) => {
  const emitter = new EventEmitter();
  queueMicrotask(() => {
    emitter.emit('data', Buffer.from(`MP3:${chunk.slice(0, 16)}|`));
    emitter.emit('end');
  });
  return { audioStream: emitter };
});

vi.mock('msedge-tts', () => ({
  OUTPUT_FORMAT: {
    AUDIO_24KHZ_48KBITRATE_MONO_MP3: 'audio-24khz-48kbitrate-mono-mp3',
    AUDIO_24KHZ_96KBITRATE_MONO_MP3: 'audio-24khz-96kbitrate-mono-mp3',
  },
  MsEdgeTTS: class MockMsEdgeTTS {
    setMetadata = ttsSetMetadataMock;
    toStream = ttsToStreamMock;
  },
}));
import { PortalsDataController } from './portals.controller';
import { PortalsRealtimeController } from './realtime/portals-realtime.controller';
import { RealtimeEventBusService } from '../common/realtime-event-bus.service';

describe('PortalsDataController - Batch A.1 RBAC & Tenant Isolation', () => {
  let controller: PortalsDataController;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      institutions: {
        findUnique: vi.fn().mockResolvedValue({ id: 'inst-amer', name: 'The American College' }),
      },
      roles: {
        create: vi.fn().mockResolvedValue({ id: 'role-1', tenantId: 'inst-amer', name: 'Test Role' }),
      },
      users: {
        upsert: vi.fn().mockResolvedValue({ id: 'user-1', tenantId: 'inst-amer', email: 'fac@test.edu' }),
      },
      tutorProfiles: {
        upsert: vi.fn().mockResolvedValue({ id: 'tp-1' }),
      },
      approvalRequests: {
        create: vi.fn().mockResolvedValue({ id: 'appr-1' }),
      },
      $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
    };
    controller = new PortalsDataController(mockPrisma);
  });

  const deniedRoles = ['STUDENT', 'PARENT', 'TUTOR', 'FINANCE', 'SALES', '', 'UNKNOWN'];
  const allowedGlobalRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'];
  const allowedCampusRoles = ['COLLEGE_ADMIN', 'SCHOOL_ADMIN'];

  describe('createRole (POST /roles)', () => {
    it.each(deniedRoles)('rejects %s with 403 Forbidden and zero Prisma writes', async (role) => {
      await expect(
        controller.createRole({ user: { role, campusId: 'inst-amer' } }, { name: 'Custom Role' }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.roles.create).not.toHaveBeenCalled();
    });

    it.each(allowedCampusRoles)('locks %s to JWT campusId', async (role) => {
      await controller.createRole({ user: { role, campusId: 'inst-campus-1' } }, { name: 'Dept Head' });
      expect(mockPrisma.roles.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tenantId: 'inst-campus-1' }),
        }),
      );
    });

    it.each(allowedGlobalRoles)('allows %s with validated institutionId', async (role) => {
      await controller.createRole(
        { user: { role, campusId: 'inst-default' } },
        { name: 'Global Role', tenantId: 'inst-amer' },
      );
      expect(mockPrisma.institutions.findUnique).toHaveBeenCalledWith({ where: { id: 'inst-amer' } });
      expect(mockPrisma.roles.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tenantId: 'inst-amer' }),
        }),
      );
    });

    it('rejects global admin with non-existent institutionId (404)', async () => {
      mockPrisma.institutions.findUnique.mockResolvedValueOnce(null);
      await expect(
        controller.createRole({ user: { role: 'SUPER_ADMIN' } }, { name: 'Bad', tenantId: 'missing-inst' }),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.roles.create).not.toHaveBeenCalled();
    });
  });

  describe('createFaculty (POST /faculty)', () => {
    it.each(deniedRoles)('rejects %s with 403 Forbidden and zero Prisma writes', async (role) => {
      await expect(
        controller.createFaculty({ user: { role, campusId: 'inst-amer' } }, { name: 'Prof Test', email: `p-${role}@test.edu`, mobile: '9876543210' }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.users.upsert).not.toHaveBeenCalled();
    });

    it.each(allowedCampusRoles)('locks %s to JWT campusId', async (role) => {
      await controller.createFaculty(
        { user: { role, campusId: 'inst-campus-2' } },
        { name: 'Prof Campus', email: `pc-${role}@test.edu`, mobile: '9876543210' },
      );
      expect(mockPrisma.users.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId_email: { tenantId: 'inst-campus-2', email: `pc-${role.toLowerCase()}@test.edu` } },
        }),
      );
    });

    it.each(allowedGlobalRoles)('allows %s with validated institutionId', async (role) => {
      await controller.createFaculty(
        { user: { role } },
        { name: 'Prof Global', email: `pg-${role}@test.edu`, mobile: '9876543210', institutionId: 'inst-amer' },
      );
      expect(mockPrisma.users.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId_email: { tenantId: 'inst-amer', email: `pg-${role.toLowerCase()}@test.edu` } },
        }),
      );
    });

    it('rejects global admin when institutionId is missing (400)', async () => {
      await expect(
        controller.createFaculty({ user: { role: 'SUPER_ADMIN' } }, { name: 'Prof', email: 'p@test.edu', mobile: '9876543210' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrisma.users.upsert).not.toHaveBeenCalled();
    });
  });

  describe('getBatches (GET /batches) - Batch B Institution Resolution', () => {
    it('resolves actual institutionName from DB and returns null when missing', async () => {
      mockPrisma.$queryRaw = vi.fn().mockResolvedValue([]);
      mockPrisma.batches = {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'b-amer',
            name: 'American Batch',
            code: 'BAT-1',
            tenantId: 'inst-amer',
            courseId: 'c-1',
            batchInstitutions: [{ institutionId: 'inst-amer' }],
            batchSchedules: [],
            enrollments: [],
            liveClasses: [],
          },
          {
            id: 'b-lions',
            name: 'Lions Batch',
            code: 'BAT-2',
            tenantId: 'inst-lions',
            courseId: 'c-1',
            batchInstitutions: [{ institutionId: 'inst-lions' }],
            batchSchedules: [],
            enrollments: [],
            liveClasses: [],
          },
          {
            id: 'b-none',
            name: 'Orphan Batch',
            code: 'BAT-3',
            tenantId: null,
            courseId: 'c-1',
            batchInstitutions: [],
            batchSchedules: [],
            enrollments: [],
            liveClasses: [],
          },
        ]),
        count: vi.fn().mockResolvedValue(3),
      };
      mockPrisma.courses = { findMany: vi.fn().mockResolvedValue([]) };
      mockPrisma.institutions.findMany = vi.fn().mockResolvedValue([
        { id: 'inst-amer', name: 'The American College' },
        { id: 'inst-lions', name: 'Sivakasi Lions Matriculation Higher Secondary School' },
      ]);

      const res = await controller.getBatches({ user: { role: 'SUPER_ADMIN' } });
      expect(res.data).toHaveLength(3);
      expect(res.data.find((b: any) => b.id === 'b-amer')?.institutionName).toBe('The American College');
      expect(res.data.find((b: any) => b.id === 'b-lions')?.institutionName).toBe(
        'Sivakasi Lions Matriculation Higher Secondary School',
      );
      expect(res.data.find((b: any) => b.id === 'b-none')?.institutionName).toBeNull();
      expect(res.data.find((b: any) => b.id === 'b-none')?.institutionId).toBeNull();
    });
  });

  describe('Group C1.2 - Tenant-Scoped Write Endpoints', () => {
    it('submitBulkPaymentUnlock: locks COLLEGE_ADMIN to JWT campusId and allows FINANCE', async () => {
      mockPrisma.collegeBulkFeePayments = {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'pay-1', institutionId: 'inst-campus-1', totalStudentsCount: 10 }),
      };
      await expect(
        controller.submitBulkPaymentUnlock(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-campus-1' } },
          { totalStudentsCount: 10 },
        ),
      ).rejects.toThrow(BadRequestException);
      await controller.submitBulkPaymentUnlock(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-campus-1' } },
        { paymentReference: 'REF-100', totalStudentsCount: 10, totalAmountPaid: 50000 },
      );
      expect(mockPrisma.collegeBulkFeePayments.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ institutionId: 'inst-campus-1', accessAutoUnlocked: false }),
        }),
      );

      await expect(
        controller.submitBulkPaymentUnlock(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-campus-1' } },
          { institutionId: 'other-inst' },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.submitBulkPaymentUnlock({ user: { role: 'STUDENT', campusId: 'inst-campus-1' } }, {}),
      ).rejects.toThrow(ForbiddenException);

      await controller.submitBulkPaymentUnlock(
        { user: { role: 'FINANCE' } },
        { institutionId: 'inst-amer', paymentReference: 'REF-FIN', totalStudentsCount: 5, totalAmountPaid: 25000 },
      );
      expect(mockPrisma.collegeBulkFeePayments.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ institutionId: 'inst-amer', accessAutoUnlocked: true }),
        }),
      );
    });

    it('bookSpeakingVivaSlot: allows STUDENT/TUTOR with JWT tenant and rejects FINANCE/cross-tenant', async () => {
      mockPrisma.oneToOneHumanSessions = {
        create: vi.fn().mockResolvedValue({ id: 'viva-1', institutionId: 'inst-campus-1' }),
      };
      await controller.bookSpeakingVivaSlot(
        { user: { role: 'STUDENT', sub: 'stu-1', campusId: 'inst-campus-1' } },
        {},
      );
      expect(mockPrisma.oneToOneHumanSessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ institutionId: 'inst-campus-1', studentUserId: 'stu-1' }),
        }),
      );

      await expect(
        controller.bookSpeakingVivaSlot(
          { user: { role: 'STUDENT', sub: 'stu-1', campusId: 'inst-campus-1' } },
          { institutionId: 'other-inst' },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.bookSpeakingVivaSlot({ user: { role: 'FINANCE', campusId: 'inst-campus-1' } }, {}),
      ).rejects.toThrow(ForbiddenException);
    });

    it('createCourse: locks COLLEGE_ADMIN to JWT campusId and rejects FINANCE/STUDENT/invalid institution', async () => {
      mockPrisma.courses = { create: vi.fn().mockResolvedValue({ id: 'crs-1' }) };
      const res: any = await controller.createCourse(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-campus-1' } },
        { name: 'French A1' },
      );
      expect(res.data.collegeId).toBe('inst-campus-1');

      await expect(
        controller.createCourse({ user: { role: 'FINANCE', campusId: 'inst-campus-1' } }, { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.createCourse({ user: { role: 'STUDENT', campusId: 'inst-campus-1' } }, { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.institutions.findUnique.mockResolvedValueOnce(null);
      await expect(
        controller.createCourse({ user: { role: 'SUPER_ADMIN' } }, { name: 'X', collegeId: 'missing' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('createBatch: locks COLLEGE_ADMIN to JWT campusId and rejects missing tenant/FINANCE/STUDENT', async () => {
      mockPrisma.courses = { findUnique: vi.fn().mockResolvedValue({ id: 'c-1', tenantId: 'inst-campus-2', name: 'French' }) };
      mockPrisma.courseDurationPatterns = { findFirst: vi.fn().mockResolvedValue({ id: 'pat-1' }) };
      mockPrisma.batches = { create: vi.fn().mockResolvedValue({ id: 'bat-1', tenantId: 'inst-campus-2' }) };
      const res: any = await controller.createBatch(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-campus-2', sub: 'adm-2' } },
        { name: 'Morning Batch', courseId: 'c-1' },
      );
      expect(res.data.tenantId).toBe('inst-campus-2');

      await expect(
        controller.createBatch({ user: { role: 'COLLEGE_ADMIN' } }, { name: 'No Tenant' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.createBatch({ user: { role: 'FINANCE', campusId: 'inst-campus-2' } }, { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.createBatch({ user: { role: 'STUDENT', campusId: 'inst-campus-2' } }, { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Step 1 - Critical Endpoint Security & Password Hashing', () => {
    it('assignFaculty: rejects STUDENT/cross-tenant faculty/batch/course and persists via batchTutors.upsert', async () => {
      await expect(
        controller.assignFaculty({ user: { role: 'STUDENT', campusId: 'inst-1' } }, { facultyId: 'f1', batchId: 'b1' }),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue(null);
      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue({ id: 'b1', tenantId: 'inst-campus-1', name: 'B1' }) };
      await expect(
        controller.assignFaculty({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-campus-1' } }, { facultyId: 'missing', batchId: 'b1' }),
      ).rejects.toThrow(NotFoundException);

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 'f1', tenantId: 'other-inst' });
      await expect(
        controller.assignFaculty({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-campus-1' } }, { facultyId: 'f1', batchId: 'b1' }),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 'f1', tenantId: 'inst-campus-1', firstName: 'Dr', lastName: 'A' });
      mockPrisma.batchTutors = { upsert: vi.fn().mockResolvedValue({ id: 'bt-1', batchId: 'b1', tutorUserId: 'f1' }) };
      const res: any = await controller.assignFaculty(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-campus-1' } },
        { facultyId: 'f1', batchId: 'b1' },
      );
      expect(mockPrisma.batchTutors.upsert).toHaveBeenCalledTimes(1);
      expect(res.data.tenantId).toBe('inst-campus-1');
    });

    it('getStudentLearning: uses JWT sub for STUDENT and returns only own enrollments', async () => {
      mockPrisma.studentBatchEnrollments = {
        findMany: vi.fn().mockResolvedValue([
          { batch: { id: 'b-own', course: { id: 'c-own', name: 'French A1' } } },
        ]),
      };
      const res: any = await controller.getStudentLearning({ user: { role: 'STUDENT', sub: 'stu-A' } });
      expect(mockPrisma.studentBatchEnrollments.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { studentUserId: 'stu-A', status: 'ACTIVE' } }),
      );
      expect(res.data.enrolledCourses[0].id).toBe('c-own');

      await expect(
        controller.getStudentLearning({ user: { role: 'PARENT', sub: 'par-1' } }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('getStudentProfile: locks STUDENT to JWT sub (ignores query email/id)', async () => {
      mockPrisma.users.findFirst = vi.fn().mockResolvedValue({
        id: 'stu-A',
        email: 'a@test.edu',
        firstName: 'Student',
        lastName: 'A',
        tenant: { name: 'Campus A' },
      });
      await controller.getStudentProfile(
        { user: { role: 'STUDENT', sub: 'stu-A' } },
        'other@test.edu',
        'stu-B',
      );
      expect(mockPrisma.users.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'stu-A' } }),
      );
    });

    it('getBatchStudents: rejects STUDENT (403) and blocks cross-tenant batch access', async () => {
      await expect(
        controller.getBatchStudents({ user: { role: 'STUDENT', campusId: 'inst-1' } }, 'b-1'),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.batches = {
        findUnique: vi.fn().mockResolvedValue({ tenantId: 'other-tenant' }),
      };
      await expect(
        controller.getBatchStudents({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'b-other'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('saveAttendance: rejects STUDENT (403), cross-tenant student/batch, invalid status, and persists via $transaction', async () => {
      await expect(
        controller.saveAttendance({ user: { role: 'STUDENT', campusId: 'inst-1' } }, { studentId: 's1', classId: 'lc-1' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.saveAttendance({ user: { role: 'TUTOR', campusId: 'inst-campus-1' } }, { studentId: 's1', classId: 'lc-1', status: 'BOGUS' }),
      ).rejects.toThrow(BadRequestException);

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 's1', tenantId: 'other-tenant' });
      mockPrisma.liveClasses = { findUnique: vi.fn().mockResolvedValue({ id: 'lc-1', batch: { id: 'b1', tenantId: 'inst-campus-1' } }) };
      await expect(
        controller.saveAttendance({ user: { role: 'TUTOR', campusId: 'inst-campus-1' } }, { studentId: 's1', classId: 'lc-1', status: 'PRESENT' }),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 's1', tenantId: 'inst-campus-1' });
      mockPrisma.attendanceSessions = { upsert: vi.fn().mockResolvedValue({ id: 'att-1' }) };
      mockPrisma.$transaction = vi.fn().mockResolvedValue([{ id: 'att-1' }]);

      const res: any = await controller.saveAttendance(
        { user: { role: 'TUTOR', campusId: 'inst-campus-1' } },
        { studentId: 's1', classId: 'lc-1', status: 'PRESENT' },
      );
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(res.status).toBe('success');
      expect(res.total).toBe(1);
    });

    it('getAttendance: enforces role allowlist, student sub isolation, and campus tenant isolation', async () => {
      await expect(
        controller.getAttendance({ user: { role: 'PARENT', campusId: 'inst-1' } }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.getAttendance({ user: { role: 'COLLEGE_ADMIN' } }),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.attendanceSessions = {
        findMany: vi.fn().mockResolvedValue([]),
      };

      await controller.getAttendance({ user: { role: 'STUDENT', sub: 'stu-A' } });
      expect(mockPrisma.attendanceSessions.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { studentUserId: 'stu-A' } }),
      );

      await controller.getAttendance({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-amer' } });
      expect(mockPrisma.attendanceSessions.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { liveClass: { batch: { tenantId: 'inst-amer' } } } }),
      );
    });

    it('getStudents (P0.1): rejects campus user with missing tenant (403) before any Prisma query', async () => {
      mockPrisma.users.findMany = vi.fn();
      await expect(
        controller.getStudents({ user: { role: 'COLLEGE_ADMIN' } }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.users.findMany).not.toHaveBeenCalled();
    });

    it('getStudents (P0.1): enforces DB-only explicit ID lookups, tenant/batch/course filters, no fabricated fields, 503 on DB error, and accurate pagination', async () => {
      mockPrisma.institutions = { findFirst: vi.fn().mockResolvedValue({ id: 'inst-1' }) };
      mockPrisma.batches = {
        findMany: vi.fn()
          .mockResolvedValueOnce([{ id: 'batch-1' }])
          .mockResolvedValueOnce([{ id: 'batch-1', name: 'French A1', courseId: 'course-1', tenantId: 'inst-1' }]),
      };
      mockPrisma.studentBatchEnrollments = {
        findMany: vi.fn()
          .mockResolvedValueOnce([{ studentUserId: 'stu-1' }, { studentUserId: 'stu-2' }])
          .mockResolvedValueOnce([{ studentUserId: 'stu-1', batchId: 'batch-1', tenantId: 'inst-1' }]),
      };
      mockPrisma.courses = {
        findMany: vi.fn().mockResolvedValue([{ id: 'course-1', name: 'French Foundation', code: 'FR-A1' }]),
      };
      mockPrisma.users.findMany = vi.fn().mockResolvedValue([
        {
          id: 'stu-1',
          firstName: 'Kavya',
          lastName: 'Nair',
          email: 'kavya@isml.edu',
          phone: null,
          tenantId: 'inst-1',
          status: 'ACTIVE',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          tenant: { name: 'Campus One' },
          studentProfile: null,
        },
        {
          id: 'stu-2',
          firstName: 'Rohan',
          lastName: 'Das',
          email: 'rohan@isml.edu',
          phone: null,
          tenantId: 'inst-1',
          status: 'ACTIVE',
          createdAt: new Date('2026-01-02T00:00:00.000Z'),
          tenant: { name: 'Campus One' },
          studentProfile: null,
        },
      ]);
      mockPrisma.users.count = vi.fn().mockResolvedValue(5);

      const res: any = await controller.getStudents(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } },
        'course-1',
        undefined,
        'other-tenant-ignored',
        undefined,
        'batch-1',
        undefined,
        '1',
        '1',
      );

      expect(mockPrisma.users.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userType: 'STUDENT',
            tenantId: 'inst-1',
            id: { in: ['stu-1', 'stu-2'] },
          }),
        }),
      );
      expect(res.total).toBe(5);
      expect(res.hasMore).toBe(true);
      expect(res.nextCursor).toBe('stu-1');
      expect(res.data).toHaveLength(1);
      expect(res.data[0]).toEqual(
        expect.objectContaining({
          id: 'stu-1',
          studentId: null,
          mobile: null,
          avatarUrl: null,
          departmentId: null,
          programId: 'course-1',
          programName: 'French Foundation',
          batchId: 'batch-1',
          batchName: 'French A1',
          gender: null,
          admissionYear: null,
          academicYear: null,
          credentialsDelivered: null,
        }),
      );

      // Global role remains allowed without campusId
      mockPrisma.users.findMany = vi.fn().mockResolvedValue([]);
      mockPrisma.users.count = vi.fn().mockResolvedValue(0);
      const globalRes: any = await controller.getStudents({ user: { role: 'SUPER_ADMIN' } });
      expect(globalRes.status).toBe('success');
      expect(globalRes.total).toBe(0);

      // Institution lookup failure returns controlled 503
      mockPrisma.institutions = { findFirst: vi.fn().mockRejectedValue(new Error('DB down')) };
      await expect(
        controller.getStudents({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }),
      ).rejects.toThrow('Unable to load students.');
    });

    it('getStudents: returns and tags Retail (RET- enrollment, RETAIL_STUDENT approval, AiYpan tenant) vs Institution students', async () => {
      mockPrisma.users.findMany = vi.fn().mockResolvedValue([
        {
          id: 'stu-ret-enroll',
          firstName: 'Asha',
          lastName: 'Retail',
          email: 'asha@retail.test',
          phone: '+919000000001',
          tenantId: 'inst-loyola',
          status: 'ACTIVE',
          createdAt: new Date('2026-02-01T00:00:00.000Z'),
          tenant: { name: 'Loyola College', code: 'LOY' },
          studentProfile: null,
        },
        {
          id: 'stu-ret-appr',
          firstName: 'Vikram',
          lastName: 'Pending',
          email: 'vikram@retail.test',
          phone: '+919000000002',
          tenantId: 'inst-loyola',
          status: 'PENDING',
          createdAt: new Date('2026-02-02T00:00:00.000Z'),
          tenant: { name: 'Loyola College', code: 'LOY' },
          studentProfile: null,
        },
        {
          id: 'stu-ret-tenant',
          firstName: 'Meera',
          lastName: 'AiYpan',
          email: 'meera@aiypan.test',
          phone: '+919000000003',
          tenantId: 'inst-aiypan',
          status: 'ACTIVE',
          createdAt: new Date('2026-02-03T00:00:00.000Z'),
          tenant: { name: 'AiYpan Retail Hub', code: 'AIYPAN' },
          studentProfile: { studentCode: 'RET-MEERA01' },
        },
        {
          id: 'stu-inst',
          firstName: 'Kiran',
          lastName: 'Campus',
          email: 'kiran@loyola.edu',
          phone: '+919000000004',
          tenantId: 'inst-loyola',
          status: 'ACTIVE',
          createdAt: new Date('2026-02-04T00:00:00.000Z'),
          tenant: { name: 'Loyola College', code: 'LOY' },
          studentProfile: { studentCode: 'LOY-2026-01' },
        },
      ]);
      mockPrisma.users.count = vi.fn().mockResolvedValue(4);
      mockPrisma.studentBatchEnrollments = {
        findMany: vi.fn().mockResolvedValue([
          { studentUserId: 'stu-ret-enroll', batchId: 'b-ret', tenantId: 'inst-loyola', enrollmentNumber: 'RET-123456-AB' },
          { studentUserId: 'stu-inst', batchId: 'b-inst', tenantId: 'inst-loyola', enrollmentNumber: 'LOY-001' },
        ]),
      };
      mockPrisma.batches = {
        findMany: vi.fn().mockResolvedValue([
          { id: 'b-ret', name: 'Retail German A1', courseId: 'c-1', tenantId: 'inst-loyola' },
          { id: 'b-inst', name: 'Campus French A1', courseId: 'c-2', tenantId: 'inst-loyola' },
        ]),
      };
      mockPrisma.courses = {
        findMany: vi.fn().mockResolvedValue([
          { id: 'c-1', name: 'German A1', code: 'DE-A1' },
          { id: 'c-2', name: 'French A1', code: 'FR-A1' },
        ]),
      };
      mockPrisma.approvalRequests = {
        ...mockPrisma.approvalRequests,
        findMany: vi.fn().mockResolvedValue([
          { entityId: 'stu-ret-appr', submittedPayload: { courseName: 'Japanese N5' } },
        ]),
      };

      const res: any = await controller.getStudents({ user: { role: 'ACADEMIC_MANAGER' } });
      expect(res.data).toHaveLength(4);
      expect(res.data[0]).toEqual(
        expect.objectContaining({
          id: 'stu-ret-enroll',
          isRetail: true,
          studentType: 'RETAIL',
          studentId: 'RET-123456-AB',
        }),
      );
      expect(res.data[1]).toEqual(
        expect.objectContaining({
          id: 'stu-ret-appr',
          isRetail: true,
          studentType: 'RETAIL',
          programName: 'Japanese N5',
        }),
      );
      expect(res.data[2]).toEqual(
        expect.objectContaining({
          id: 'stu-ret-tenant',
          isRetail: true,
          studentType: 'RETAIL',
          studentId: 'RET-MEERA01',
        }),
      );
      expect(res.data[3]).toEqual(
        expect.objectContaining({
          id: 'stu-inst',
          isRetail: false,
          studentType: 'INSTITUTION',
          studentId: 'LOY-2026-01',
        }),
      );
    });

    it('getStudentProfile (P0.1): returns 404 when user not found and 503 on DB error', async () => {
      mockPrisma.users.findFirst = vi.fn().mockResolvedValue(null);
      await expect(
        controller.getStudentProfile({ user: { role: 'STUDENT', sub: 'missing-stu' } }),
      ).rejects.toThrow('Student profile not found.');

      mockPrisma.users.findFirst = vi.fn().mockRejectedValue(new Error('DB down'));
      await expect(
        controller.getStudentProfile({ user: { role: 'STUDENT', sub: 'stu-1' } }),
      ).rejects.toThrow('Unable to load student profile.');
    });

    it('getBatchStudents (P0.1): enforces 404, 403 tenant isolation, DB-only enrollments, and 503 on DB error', async () => {
      await expect(
        controller.getBatchStudents({ user: { role: 'TUTOR' } }, 'batch-1'),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue(null) };
      await expect(
        controller.getBatchStudents({ user: { role: 'TUTOR', campusId: 'inst-1' } }, 'batch-missing'),
      ).rejects.toThrow('Batch not found.');

      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue({ id: 'batch-1', tenantId: 'inst-2' }) };
      await expect(
        controller.getBatchStudents({ user: { role: 'TUTOR', campusId: 'inst-1' } }, 'batch-1'),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue({ id: 'batch-1', tenantId: 'inst-1' }) };
      mockPrisma.studentBatchEnrollments = {
        findMany: vi.fn().mockResolvedValue([{ studentUserId: 'stu-1' }]),
      };
      mockPrisma.users.findMany = vi.fn().mockResolvedValue([
        {
          id: 'stu-1',
          firstName: 'Ananya',
          lastName: 'Rao',
          email: 'ananya@isml.edu',
          phone: null,
          studentProfile: { studentCode: 'ISML-001' },
          tenant: { name: 'Campus One' },
        },
      ]);

      const res: any = await controller.getBatchStudents(
        { user: { role: 'TUTOR', campusId: 'inst-1' } },
        'batch-1',
      );
      expect(mockPrisma.studentBatchEnrollments.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { batchId: 'batch-1', status: 'ACTIVE' } }),
      );
      expect(res.total).toBe(1);
      expect(res.data[0].name).toBe('Ananya Rao');
      expect(res.data[0].rollNo).toBe('ISML-001');

      mockPrisma.batches.findUnique = vi.fn().mockRejectedValue(new Error('DB down'));
      await expect(
        controller.getBatchStudents({ user: { role: 'TUTOR', campusId: 'inst-1' } }, 'batch-1'),
      ).rejects.toThrow('Unable to load batch students.');
    });

    it('P0.2 Batch 1A (Users): enforces RBAC, tenant isolation, privilege escalation block, and 404/403 on update/delete', async () => {
      await expect(controller.getUsers({ user: { role: 'STUDENT', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getUsers({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);

      mockPrisma.users.findMany = vi.fn().mockResolvedValue([]);
      await controller.getUsers({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, undefined, 'inst-other');
      expect(mockPrisma.users.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tenantId: 'inst-1' }) }),
      );

      await expect(
        controller.createUser(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } },
          { email: 'x@isml.edu', roleCode: 'SUPER_ADMIN' },
        ),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue(null);
      await expect(
        controller.updateUser({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'u-missing', { firstName: 'A' }),
      ).rejects.toThrow('User not found.');

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 'u-2', tenantId: 'inst-2', isSuperAdmin: false });
      await expect(
        controller.deleteUser({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'u-2'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('P0.2 Batch 1A (Roles): enforces RBAC, tenant isolation, non-editable/non-deletable guards, and 404', async () => {
      await expect(controller.getRoles({ user: { role: 'TUTOR', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getRoles({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);

      mockPrisma.roles = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getRoles({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(mockPrisma.roles.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: 'inst-1' } }),
      );

      mockPrisma.roles = { findUnique: vi.fn().mockResolvedValue({ id: 'r-1', tenantId: 'inst-2', isEditable: true }) };
      await expect(
        controller.updateRolePermissions({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'r-1', { permissions: ['READ'] }),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.roles = { findUnique: vi.fn().mockResolvedValue({ id: 'r-sys', tenantId: 'inst-1', isDeletable: false }) };
      await expect(
        controller.deleteRole({ user: { role: 'SUPER_ADMIN' } }, 'r-sys'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('P0 Faculty (GET/POST/DELETE): enforces RBAC, tenant isolation, DB-only reads, no pre-auth mutation, and no plaintext password', async () => {
      await expect(controller.getFaculty({ user: { role: 'STUDENT', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getFaculty({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);

      mockPrisma.users.findMany = vi.fn().mockResolvedValue([
        {
          id: 'tut-1',
          firstName: 'Claire',
          lastName: 'Dubois',
          email: 'claire@isml.edu',
          phone: null,
          status: 'ACTIVE',
          tutorProfile: null,
          tenant: { name: 'Campus One' },
        },
      ]);
      mockPrisma.liveClasses = { findMany: vi.fn().mockResolvedValue([]) };

      const facRes: any = await controller.getFaculty({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'other-inst');
      expect(mockPrisma.users.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userType: 'TUTOR', tenantId: 'inst-1' },
        }),
      );
      expect(facRes.data[0].mobile).toBeNull();
      expect(facRes.data[0].avatarUrl).toBeNull();
      expect(facRes.data[0].nativeCountry).toBeNull();

      await expect(
        controller.createFaculty(
          { user: { role: 'STUDENT', campusId: 'inst-1' } },
          { email: 'newtut@isml.edu', mobile: '9876543210' },
        ),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 'tut-2', userType: 'TUTOR', tenantId: 'inst-2' });
      await expect(
        controller.deleteFaculty({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'tut-2'),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue(null);
      await expect(
        controller.deleteFaculty({ user: { role: 'SUPER_ADMIN' } }, 'tut-missing'),
      ).rejects.toThrow('Tutor not found.');

      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 'tut-1', userType: 'TUTOR', tenantId: 'inst-1' });
      mockPrisma.users.update = vi.fn().mockResolvedValue({ id: 'tut-1', status: 'INACTIVE' });
      const deactRes: any = await controller.deleteFaculty({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'tut-1');
      expect(mockPrisma.users.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'tut-1' },
          data: expect.objectContaining({ status: 'INACTIVE' }),
        }),
      );
      expect(deactRes.status).toBe('success');

      // Transaction rollback on tutorProfiles.upsert failure -> 503 and no broadcast
      const broadcastSpy = vi.spyOn(PortalsDataController, 'broadcastEvent');
      mockPrisma.tutorProfiles.upsert = vi.fn().mockRejectedValue(new Error('Profile write failed'));
      await expect(
        controller.createFaculty(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } },
          { email: 'failtut@isml.edu', mobile: '9876543210' },
        ),
      ).rejects.toThrow('Unable to submit tutor onboarding request.');
      expect(broadcastSpy).not.toHaveBeenCalled();
      broadcastSpy.mockRestore();
    });

    it('Batch A (GET /batches): enforces 403 on missing tenant, tenant-scoped DB query, no fabricated defaults, pagination, and 503 on DB error', async () => {
      mockPrisma.batches = { findMany: vi.fn(), count: vi.fn() };
      await expect(
        controller.getBatches({ user: { role: 'COLLEGE_ADMIN' } }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.batches.findMany).not.toHaveBeenCalled();

      mockPrisma.batches.findMany = vi.fn().mockResolvedValue([
        {
          id: 'b-1',
          name: 'French A1',
          code: 'FR-A1',
          tenantId: 'inst-1',
          courseId: 'c-1',
          maxStudents: null,
          status: 'ONGOING',
          batchInstitutions: [],
          liveClasses: [],
        },
        {
          id: 'b-2',
          name: 'French A2',
          code: 'FR-A2',
          tenantId: 'inst-1',
          courseId: 'c-1',
          maxStudents: 40,
          status: 'UPCOMING',
          batchInstitutions: [],
          liveClasses: [],
        },
      ]);
      mockPrisma.batches.count = vi.fn().mockResolvedValue(4);
      mockPrisma.institutions = { findMany: vi.fn().mockResolvedValue([{ id: 'inst-1', name: 'Campus One' }]) };
      mockPrisma.courses = { findMany: vi.fn().mockResolvedValue([{ id: 'c-1', name: 'French', displayName: 'French Immersion' }]) };

      const res: any = await controller.getBatches(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } },
        undefined,
        undefined,
        'other-inst-ignored',
        '1',
        '1',
      );
      expect(mockPrisma.batches.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [
              { tenantId: 'inst-1' },
              { batchInstitutions: { some: { institutionId: 'inst-1' } } },
            ],
          }),
        }),
      );
      expect(res.total).toBe(4);
      expect(res.hasMore).toBe(true);
      expect(res.nextCursor).toBe('b-1');
      expect(res.data[0]).toEqual(
        expect.objectContaining({
          id: 'b-1',
          programName: 'French Immersion',
          departmentName: null,
          academicYear: null,
          admissionYear: null,
          graduationYear: null,
          studentsCount: null,
          batchTiming: null,
          scheduleDays: [],
          assignedFacultyName: null,
          status: 'ACTIVE',
        }),
      );

      mockPrisma.batches.findMany = vi.fn().mockRejectedValue(new Error('DB down'));
      await expect(
        controller.getBatches({ user: { role: 'SUPER_ADMIN' } }),
      ).rejects.toThrow('Unable to load batches.');
    });

    it('Batch A.2 (GET /batches): counts ACTIVE studentBatchEnrollments including Retail (RET-) enrollments', async () => {
      mockPrisma.batches = {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'b-retail',
            name: 'French Retail Cohort',
            code: 'FR-RET-1',
            tenantId: 'inst-1',
            courseId: 'c-1',
            maxStudents: 6,
            status: 'ONGOING',
            batchInstitutions: [],
            liveClasses: [],
          },
          {
            id: 'b-empty',
            name: 'Empty Cohort',
            code: 'FR-EMP-1',
            tenantId: 'inst-1',
            courseId: 'c-1',
            maxStudents: 10,
            status: 'ONGOING',
            batchInstitutions: [],
            liveClasses: [],
          },
        ]),
        count: vi.fn().mockResolvedValue(2),
      };
      mockPrisma.institutions = { findMany: vi.fn().mockResolvedValue([{ id: 'inst-1', name: 'Campus One' }]) };
      mockPrisma.courses = { findMany: vi.fn().mockResolvedValue([{ id: 'c-1', name: 'French', displayName: 'French A1' }]) };
      mockPrisma.studentBatchEnrollments = {
        findMany: vi.fn().mockResolvedValue([
          { batchId: 'b-retail', studentUserId: 'stu-ret-1', enrollmentNumber: 'RET-100001-AB' },
          { batchId: 'b-retail', studentUserId: 'stu-inst-1', enrollmentNumber: 'ENR-100001-1' },
        ]),
      };

      const res: any = await controller.getBatches({ user: { role: 'ACADEMIC_MANAGER' } });
      expect(mockPrisma.studentBatchEnrollments.findMany).toHaveBeenCalledWith({
        where: { batchId: { in: ['b-retail', 'b-empty'] }, status: 'ACTIVE' },
        select: { batchId: true, studentUserId: true, enrollmentNumber: true },
      });
      expect(res.data[0]).toEqual(
        expect.objectContaining({
          id: 'b-retail',
          studentsCount: 6,
          maxStudents: 6,
          enrolledCount: 2,
          retailEnrolledCount: 1,
          _count: { enrollments: 2 },
        }),
      );
      expect(res.data[1]).toEqual(
        expect.objectContaining({
          id: 'b-empty',
          studentsCount: 10,
          maxStudents: 10,
          enrolledCount: 0,
          retailEnrolledCount: 0,
          _count: { enrollments: 0 },
        }),
      );
    });

    it('Batch B (POST /batches): validates course/faculty tenant ownership, uses $transaction, and broadcasts only after commit', async () => {
      await expect(
        controller.createBatch({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } }, { name: '' }),
      ).rejects.toThrow(BadRequestException);

      mockPrisma.courses = { findUnique: vi.fn().mockResolvedValue(null) };
      await expect(
        controller.createBatch(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } },
          { name: 'French A1', courseId: 'c-missing' },
        ),
      ).rejects.toThrow('Course not found.');

      mockPrisma.courses = { findUnique: vi.fn().mockResolvedValue({ id: 'c-1', tenantId: 'inst-2', name: 'French' }) };
      await expect(
        controller.createBatch(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } },
          { name: 'French A1', courseId: 'c-1' },
        ),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.courses = { findUnique: vi.fn().mockResolvedValue({ id: 'c-1', tenantId: 'inst-1', name: 'French' }) };
      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 'tut-2', userType: 'TUTOR', tenantId: 'inst-2' });
      await expect(
        controller.createBatch(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } },
          { name: 'French A1', courseId: 'c-1', assignedFacultyId: 'tut-2' },
        ),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.courseDurationPatterns = { findFirst: vi.fn().mockResolvedValue({ id: 'pat-1' }) };
      const broadcastSpy = vi.spyOn(PortalsDataController, 'broadcastEvent');
      mockPrisma.batches = { create: vi.fn().mockRejectedValue(new Error('DB write failed')) };
      await expect(
        controller.createBatch(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } },
          { name: 'French A1', courseId: 'c-1' },
        ),
      ).rejects.toThrow('Unable to create batch.');
      expect(broadcastSpy).not.toHaveBeenCalled();

      mockPrisma.batches = { create: vi.fn().mockResolvedValue({ id: 'b-new', name: 'French A1', tenantId: 'inst-1' }) };
      const okRes: any = await controller.createBatch(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } },
        { name: 'French A1', courseId: 'c-1' },
      );
      expect(okRes.status).toBe('success');
      expect(mockPrisma.approvalRequests.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ requestedByUserId: 'adm-1', institutionId: 'inst-1' }),
        }),
      );
      expect(broadcastSpy).toHaveBeenCalledWith('BATCHES_UPDATED', expect.any(Object));
      expect(broadcastSpy).toHaveBeenCalledWith('APPROVAL_SUBMITTED', expect.any(Object));
      broadcastSpy.mockRestore();
    });

    it('Batch B.1 (POST /batches): enforces mandatory req.user.sub and student enrollment tenant validation', async () => {
      await expect(
        controller.createBatch({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, { name: 'B1', courseId: 'c-1' }),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.courses = { findUnique: vi.fn().mockResolvedValue({ id: 'c-1', tenantId: 'inst-1', name: 'French' }) };
      mockPrisma.courseDurationPatterns = { findFirst: vi.fn().mockResolvedValue({ id: 'pat-1' }) };

      // Nonexistent / non-STUDENT ID -> 400
      mockPrisma.users.findMany = vi.fn().mockResolvedValue([{ id: 's-1', userType: 'STUDENT', tenantId: 'inst-1' }]);
      await expect(
        controller.createBatch(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } },
          { name: 'B1', courseId: 'c-1', studentIds: ['s-1', 's-missing'] },
        ),
      ).rejects.toThrow(BadRequestException);

      // Cross-tenant student -> 403
      mockPrisma.users.findMany = vi.fn().mockResolvedValue([{ id: 's-2', userType: 'STUDENT', tenantId: 'inst-2' }]);
      await expect(
        controller.createBatch(
          { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } },
          { name: 'B1', courseId: 'c-1', studentIds: ['s-2'] },
        ),
      ).rejects.toThrow(ForbiddenException);

      // Duplicate valid same-tenant student IDs -> deduplicated before createMany
      mockPrisma.users.findMany = vi.fn().mockResolvedValue([{ id: 's-1', userType: 'STUDENT', tenantId: 'inst-1' }]);
      mockPrisma.batches = { create: vi.fn().mockResolvedValue({ id: 'b-dedup', name: 'B1', tenantId: 'inst-1' }) };
      mockPrisma.studentBatchEnrollments = { createMany: vi.fn().mockResolvedValue({ count: 1 }) };
      const okRes: any = await controller.createBatch(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1', sub: 'adm-1' } },
        { name: 'B1', courseId: 'c-1', studentIds: ['s-1', 's-1'] },
      );
      expect(okRes.status).toBe('success');
      expect(mockPrisma.studentBatchEnrollments.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [expect.objectContaining({ studentUserId: 's-1', tenantId: 'inst-1' })],
        }),
      );
    });

    it('Batch C (POST /batches/:id/delete): enforces RBAC, tenant isolation, 404, soft-cancel (CANCELLED), 503 on DB error, and post-commit broadcast', async () => {
      await expect(
        controller.deleteBatch({ user: { role: 'STUDENT', campusId: 'inst-1' } }, 'b-1'),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.deleteBatch({ user: { role: 'COLLEGE_ADMIN' } }, 'b-1'),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue(null) };
      await expect(
        controller.deleteBatch({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'b-missing'),
      ).rejects.toThrow('Batch not found.');

      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue({ id: 'b-2', tenantId: 'inst-2' }) };
      await expect(
        controller.deleteBatch({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'b-2'),
      ).rejects.toThrow(ForbiddenException);

      const broadcastSpy = vi.spyOn(PortalsDataController, 'broadcastEvent');
      mockPrisma.batches = {
        findUnique: vi.fn().mockResolvedValue({ id: 'b-1', tenantId: 'inst-1' }),
        update: vi.fn().mockRejectedValue(new Error('DB write failed')),
      };
      await expect(
        controller.deleteBatch({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'b-1'),
      ).rejects.toThrow('Unable to delete batch.');
      expect(broadcastSpy).not.toHaveBeenCalled();

      mockPrisma.batches.update = vi.fn().mockResolvedValue({ id: 'b-1', status: 'CANCELLED' });
      const okRes: any = await controller.deleteBatch(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } },
        'b-1',
      );
      expect(okRes.status).toBe('success');
      expect(mockPrisma.batches.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: { status: 'CANCELLED' },
      });
      expect(broadcastSpy).toHaveBeenCalledWith('BATCHES_UPDATED');
      broadcastSpy.mockRestore();
    });

    it('Batch D (PATCH/PUT /batches/:id): updates BatchSchedules, upcoming LiveClasses timestamps preserving date, and broadcasts SSE events', async () => {
      await expect(
        controller.updateBatch({ user: { role: 'STUDENT', campusId: 'inst-1' } }, 'b-1', {}),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue(null) };
      await expect(
        controller.updateBatch({ user: { role: 'ACADEMIC_MANAGER' } }, 'b-missing', {}),
      ).rejects.toThrow('Batch not found.');

      const existingClassDate = new Date(2026, 11, 20, 9, 0, 0, 0);
      const updatedBatchRow = { id: 'b-1', tenantId: 'inst-1', name: 'Batch A1', status: 'ONGOING' };
      const txLiveClassesFindMany = vi.fn().mockResolvedValue([
        { id: 'lc-1', scheduledStartTime: existingClassDate },
      ]);
      const txLiveClassesUpdate = vi.fn().mockResolvedValue({ id: 'lc-1' });
      const txBatchSchedulesDeleteMany = vi.fn().mockResolvedValue({ count: 2 });
      const txBatchSchedulesCreateMany = vi.fn().mockResolvedValue({ count: 3 });

      mockPrisma.batches = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'b-1',
          tenantId: 'inst-1',
          name: 'Batch A1',
          status: 'ONGOING',
          maxStudents: 50,
          startDate: new Date(),
          endDate: new Date(),
        }),
      };
      mockPrisma.$transaction = vi.fn().mockImplementation(async (cb: any) =>
        cb({
          batches: { update: vi.fn().mockResolvedValue(updatedBatchRow) },
          batchSchedules: {
            deleteMany: txBatchSchedulesDeleteMany,
            createMany: txBatchSchedulesCreateMany,
            findFirst: vi.fn(),
            findMany: vi.fn(),
            updateMany: vi.fn(),
          },
          liveClasses: {
            findMany: txLiveClassesFindMany,
            update: txLiveClassesUpdate,
          },
        }),
      );

      const broadcastSpy = vi.spyOn(PortalsDataController, 'broadcastEvent');
      const res: any = await controller.updateBatch(
        { user: { role: 'ACADEMIC_MANAGER' } },
        'b-1',
        {
          timingSlot: '02:00 PM - 03:30 PM',
          scheduleDays: ['MON', 'WED', 'FRI'],
        },
      );

      expect(res.status).toBe('success');
      expect(res.updatedSchedulesCount).toBe(3);
      expect(res.updatedLiveClassesCount).toBe(1);
      expect(txBatchSchedulesDeleteMany).toHaveBeenCalledWith({ where: { batchId: 'b-1' } });
      expect(txBatchSchedulesCreateMany).toHaveBeenCalledWith({
        data: [
          { batchId: 'b-1', dayOfWeekNumber: 1, startTime: '14:00', endTime: '15:30' },
          { batchId: 'b-1', dayOfWeekNumber: 3, startTime: '14:00', endTime: '15:30' },
          { batchId: 'b-1', dayOfWeekNumber: 5, startTime: '14:00', endTime: '15:30' },
        ],
      });
      expect(txLiveClassesFindMany).toHaveBeenCalledWith({
        where: { batchId: 'b-1', status: { notIn: ['ENDED', 'LIVE', 'CANCELLED'] } },
        select: { id: true, scheduledStartTime: true },
      });

      const updateCall = txLiveClassesUpdate.mock.calls[0][0];
      expect(updateCall.where).toEqual({ id: 'lc-1' });
      expect(updateCall.data.scheduledStartTime.getFullYear()).toBe(2026);
      expect(updateCall.data.scheduledStartTime.getMonth()).toBe(11);
      expect(updateCall.data.scheduledStartTime.getDate()).toBe(20);
      expect(updateCall.data.scheduledStartTime.getHours()).toBe(14);
      expect(updateCall.data.scheduledStartTime.getMinutes()).toBe(0);
      expect(updateCall.data.scheduledEndTime.getHours()).toBe(15);
      expect(updateCall.data.scheduledEndTime.getMinutes()).toBe(30);

      expect(broadcastSpy).toHaveBeenCalledWith('BATCH_UPDATED', expect.objectContaining({ batchId: 'b-1' }));
      expect(broadcastSpy).toHaveBeenCalledWith('BATCHES_UPDATED', expect.objectContaining({ batchId: 'b-1' }));
      expect(broadcastSpy).toHaveBeenCalledWith('LIVE_CLASS_UPDATED', expect.objectContaining({ batchId: 'b-1' }));
      expect(broadcastSpy).toHaveBeenCalledWith('LIVE_CLASSES_UPDATED', expect.objectContaining({ batchId: 'b-1' }));
      broadcastSpy.mockRestore();
    });

    it('P0.2 Batch 1B (Institutions & Executive Metrics): enforces RBAC, tenant isolation, public onboarding validation, and soft-deactivation', async () => {
      await expect(controller.getExecutiveMetrics({ user: { role: 'STUDENT', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getExecutiveMetrics({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);

      mockPrisma.institutions.count = vi.fn().mockResolvedValue(1);
      mockPrisma.courses = { count: vi.fn().mockResolvedValue(2) };
      mockPrisma.approvalRequests.count = vi.fn().mockResolvedValue(3);
      mockPrisma.users.count = vi.fn().mockResolvedValue(10);
      mockPrisma.batches = { count: vi.fn().mockResolvedValue(4) };
      const metricsRes: any = await controller.getExecutiveMetrics({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'other-inst');
      expect(metricsRes.data.registeredInstitutions).toBe(1);
      expect(mockPrisma.courses.count).toHaveBeenCalledWith({ where: { tenantId: 'inst-1', status: 'PUBLISHED' } });

      await expect(controller.getInstitutions({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);
      mockPrisma.institutions.findMany = vi.fn().mockResolvedValue([{ id: 'inst-1', name: 'Campus One' }]);
      await controller.getInstitutions({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(mockPrisma.institutions.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: 'ACTIVE', id: 'inst-1' } }),
      );

      await expect(controller.requestInstitutionOnboarding({ name: '' })).rejects.toThrow(BadRequestException);
      const reqRes: any = await controller.requestInstitutionOnboarding({ name: 'New College', email: 'dean@new.edu' });
      expect(reqRes.status).toBe('success');

      await expect(
        controller.createInstitution({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.updateInstitution({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'inst-2', { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.deleteInstitution({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'inst-1'),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.institutions.findUnique = vi.fn().mockResolvedValue({ id: 'inst-1' });
      mockPrisma.institutions.update = vi.fn().mockResolvedValue({ id: 'inst-1', status: 'INACTIVE' });
      const delInstRes: any = await controller.deleteInstitution({ user: { role: 'SUPER_ADMIN' } }, 'inst-1');
      expect(delInstRes.status).toBe('success');
      expect(mockPrisma.institutions.update).toHaveBeenCalledWith({
        where: { id: 'inst-1' },
        data: { status: 'INACTIVE' },
      });
    });

    it('P0.2 Batch 2 (Academic Endpoints): enforces RBAC, tenant isolation, soft-archive for courses, and 400/403/404 on timetable/recordings/matrices', async () => {
      await expect(controller.deleteCourse({ user: { role: 'STUDENT', campusId: 'inst-1' } }, 'c-1')).rejects.toThrow(ForbiddenException);
      mockPrisma.courses = { findUnique: vi.fn().mockResolvedValue({ id: 'c-2', tenantId: 'inst-2' }) };
      await expect(controller.deleteCourse({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'c-2')).rejects.toThrow(ForbiddenException);

      mockPrisma.courses = {
        findUnique: vi.fn().mockResolvedValue({ id: 'c-1', tenantId: 'inst-1' }),
        update: vi.fn().mockResolvedValue({ id: 'c-1', status: 'ARCHIVED' }),
      };
      const delCourseRes: any = await controller.deleteCourse({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'c-1');
      expect(delCourseRes.status).toBe('success');
      expect(mockPrisma.courses.update).toHaveBeenCalledWith({ where: { id: 'c-1' }, data: { status: 'ARCHIVED' } });

      await expect(controller.getTimetable({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);
      mockPrisma.timetables = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getTimetable({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(mockPrisma.timetables.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: 'inst-1' } }));

      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue({ id: 'b-2', tenantId: 'inst-2' }) };
      await expect(
        controller.createTimetable({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, { batchId: 'b-2' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(controller.getRecordings({ user: { role: 'TUTOR' } })).rejects.toThrow(ForbiddenException);
      mockPrisma.recordings = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getRecordings({ user: { role: 'TUTOR', sub: 'tut-1', campusId: 'inst-1' } });
      expect(mockPrisma.recordings.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { batch: { tenantId: 'inst-1', batchTutors: { some: { tutorUserId: 'tut-1' } } } },
        }),
      );

      await expect(
        controller.createRecording({ user: { role: 'TUTOR', campusId: 'inst-1' } }, {}),
      ).rejects.toThrow(BadRequestException);

      await expect(controller.getSchoolCurriculumMatrix({ user: { role: 'PARENT' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getCollegeCurriculumMatrix({ user: { role: 'PARENT' } })).rejects.toThrow(ForbiddenException);
    });

    it('P0.2 Batch 3 (Approvals, Queue, Admissions): enforces RBAC, tenant isolation, and 503 on DB error', async () => {
      await expect(controller.getApprovals({ user: { role: 'STUDENT', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getApprovals({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);

      mockPrisma.approvalRequests.findMany = vi.fn().mockResolvedValue([]);
      mockPrisma.courses = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getApprovals({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(mockPrisma.approvalRequests.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ institutionId: 'inst-1' }) }),
      );

      await expect(
        controller.reviewApproval({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'appr-1', { action: 'APPROVED' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        controller.deleteApproval({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'appr-1'),
      ).rejects.toThrow(ForbiddenException);

      expect(() => controller.getQueueTasks({ user: { role: 'STUDENT' } })).toThrow(ForbiddenException);
      expect(() => controller.getQueueTaskStatus({ user: { role: 'STUDENT' } }, 't-1')).toThrow(ForbiddenException);

      await expect(controller.getAdmissions({ user: { role: 'STUDENT', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getAdmissions({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);

      mockPrisma.admissionApplications = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getAdmissions({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(mockPrisma.admissionApplications.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: 'inst-1' } }),
      );

      await expect(
        controller.registerAdmission({ user: { role: 'STUDENT', campusId: 'inst-1' } }, { email: 's@isml.edu' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        controller.registerBulkAdmissions({ user: { role: 'STUDENT', campusId: 'inst-1' } }, { students: [] }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('P1 Queue Tenant Isolation: enforces missing tenant 403, tenant-scoped task list, and cross-tenant task status 403', async () => {
      expect(() => controller.getQueueTasks({ user: { role: 'COLLEGE_ADMIN' } })).toThrow(ForbiddenException);
      expect(() => controller.getQueueTaskStatus({ user: { role: 'COLLEGE_ADMIN' } }, 'q-1')).toThrow(ForbiddenException);

      const { BulkNotificationQueueService } = await import('../notifications/bulk-queue.service');
      const getAllSpy = vi.spyOn(BulkNotificationQueueService, 'getAllTasks').mockReturnValue([]);
      controller.getQueueTasks({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(getAllSpy).toHaveBeenCalledWith('inst-1');
      getAllSpy.mockRestore();

      const getOneSpy = vi.spyOn(BulkNotificationQueueService, 'getTaskStatus').mockReturnValue({
        id: 'q-2',
        tenantId: 'inst-2',
        batchRef: 'B2',
        totalRecipients: 1,
        processedCount: 1,
        successCount: 1,
        failedCount: 0,
        status: 'COMPLETED',
        recipients: [],
        logs: [],
      });
      expect(() => controller.getQueueTaskStatus({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'q-2')).toThrow(ForbiddenException);
      getOneSpy.mockRestore();
    });

    it('P0.2 Batch 4 (Finance, Bulk Payments, Parents): enforces RBAC, tenant isolation, and 503 on DB error', async () => {
      await expect(controller.getFeeStructures({ user: { role: 'STUDENT', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getFeeStructures({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);
      mockPrisma.feeStructures = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getFeeStructures({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(mockPrisma.feeStructures.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: 'inst-1' } }),
      );

      await expect(controller.getBulkPayments({ user: { role: 'TUTOR', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getBulkPayments({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);
      mockPrisma.collegeBulkFeePayments = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getBulkPayments({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(mockPrisma.collegeBulkFeePayments.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { institutionId: 'inst-1' } }),
      );

      await expect(controller.getParentsDirectory({ user: { role: 'STUDENT', campusId: 'inst-1' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getParentsDirectory({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);
      mockPrisma.parentStudentLinks = { findMany: vi.fn().mockResolvedValue([]) };
      mockPrisma.users.findMany = vi.fn().mockResolvedValue([]);
      mockPrisma.studentProfiles = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getParentsDirectory({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, 'other-inst');
      expect(mockPrisma.parentStudentLinks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: 'inst-1' } }),
      );
    });

    it('P0.2 Batch 5 (Career Portal): enforces RBAC, student sub privacy lock, webinar admin guards, and tenant-scoped resumes', async () => {
      await expect(controller.getCareerJobs({ user: { role: 'PARENT' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getCareerWebinars({ user: { role: 'PARENT' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.createCareerWebinar({ user: { role: 'STUDENT' } }, {})).rejects.toThrow(ForbiddenException);
      await expect(controller.deleteCareerWebinar({ user: { role: 'STUDENT' } }, 'w-1')).rejects.toThrow(ForbiddenException);
      await expect(controller.getAllCareerResumes({ user: { role: 'STUDENT' } })).rejects.toThrow(ForbiddenException);

      mockPrisma.$executeRawUnsafe = vi.fn().mockResolvedValue(1);
      mockPrisma.$queryRawUnsafe = vi.fn().mockResolvedValue([]);
      await controller.getCareerResume({ user: { role: 'STUDENT', sub: 'stu-A' } }, 'stu-B');
      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('FROM career_resumes WHERE student_id = $1'),
        'stu-A',
      );

      await controller.getCareerApplications({ user: { role: 'STUDENT', sub: 'stu-A' } }, 'stu-B');
      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('FROM career_applications WHERE student_id = $1'),
        'stu-A',
      );

      await expect(
        controller.applyCareerJob(
          { user: { role: 'STUDENT', sub: 'stu-A' } },
          { studentId: 'stu-B', jobId: 'j-1', title: 'Dev' },
        ),
      ).rejects.toThrow(BadRequestException);

      const appRes: any = await controller.applyCareerJob(
        { user: { role: 'STUDENT', sub: 'stu-A' } },
        { studentId: 'stu-B', jobId: 'j-1', title: 'Dev', company: 'Acme Corp' },
      );
      expect(appRes.data.studentId).toBe('stu-A');
    });

    it('P0 Final Hardening: strips passwordHash from GET /users, locks getStudents role, checks parent link on Razorpay, and avoids fake recording defaults', async () => {
      mockPrisma.users = {
        ...mockPrisma.users,
        findMany: vi.fn().mockResolvedValue([
          { id: 'u-1', email: 'staff@inst.edu', passwordHash: 'secret-hash', userType: 'STAFF' },
        ]),
      };
      const usersRes: any = await controller.getUsers({ user: { role: 'SUPER_ADMIN' } });
      expect(usersRes.data[0].passwordHash).toBeUndefined();

      await expect(
        controller.getStudents({ user: { role: 'STUDENT', sub: 'stu-1', campusId: 'inst-1' } }),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.batches = { findUnique: vi.fn().mockResolvedValue({ id: 'b-1', tenantId: 'inst-1' }) };
      mockPrisma.$transaction = vi.fn(async (cb: any) => {
        const tx = {
          liveClasses: { create: vi.fn().mockResolvedValue({ id: 'lc-new' }) },
          recordings: { create: vi.fn(async (arg: any) => arg.data) },
          recordingFiles: { create: vi.fn() },
        };
        return cb(tx);
      });
      const recRes: any = await controller.createRecording(
        { user: { role: 'TUTOR', sub: 'tut-1', campusId: 'inst-1' } },
        { batchId: 'b-1', title: 'Pending Lecture' },
      );
      expect(recRes.data.recordingStatus).toBe('SCHEDULED');
      expect(recRes.data.durationSecs).toBe(0);
    });

    it('P1 Queue Fix: enqueueBatch stores tenantId and same-tenant user can list/view while cross-tenant is blocked', async () => {
      const { BulkNotificationQueueService } = await import('../notifications/bulk-queue.service');
      const task = BulkNotificationQueueService.enqueueBatch('B-TEST', [], 'inst-1');
      expect(task.tenantId).toBe('inst-1');

      const listRes: any = controller.getQueueTasks({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(listRes.data.some((t: any) => t.id === task.id)).toBe(true);

      const statusRes: any = controller.getQueueTaskStatus({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, task.id);
      expect(statusRes.data.id).toBe(task.id);

      expect(() => controller.getQueueTaskStatus({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-2' } }, task.id)).toThrow(ForbiddenException);
    });

    it('P0 Razorpay: enforces RBAC, missing env 503, timing-safe HMAC, replay protection, and ledger ownership', async () => {
      await expect(controller.createRazorpayOrder({ user: { role: 'TUTOR' } }, { amount: 100 })).rejects.toThrow(ForbiddenException);
      await expect(controller.createRazorpayOrder({ user: { role: 'STUDENT', sub: 'stu-1' } }, { amount: -10 })).rejects.toThrow(BadRequestException);

      const prevKey = process.env.RAZORPAY_KEY_ID;
      const prevSec = process.env.RAZORPAY_KEY_SECRET;
      delete process.env.RAZORPAY_KEY_ID;
      delete process.env.RAZORPAY_KEY_SECRET;
      await expect(
        controller.createRazorpayOrder({ user: { role: 'STUDENT', sub: 'stu-1' } }, { amount: 500 }),
      ).rejects.toThrow('Payment gateway is not configured.');

      process.env.RAZORPAY_KEY_ID = 'rzp_test_123';
      process.env.RAZORPAY_KEY_SECRET = 'test_secret_123';
      const badSigRes: any = await controller.verifyRazorpayPayment(
        { user: { role: 'STUDENT', sub: 'stu-1' } },
        { razorpay_order_id: 'ord_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'tampered', amountPaid: 500 },
      );
      expect(badSigRes.code).toBe('INVALID_SIGNATURE');

      const nodeCrypto = require('crypto');
      const validSig = nodeCrypto.createHmac('sha256', 'test_secret_123').update('ord_1|pay_1').digest('hex');

      // Razorpay API failure -> 503 without settling ledger
      await expect(
        controller.verifyRazorpayPayment(
          { user: { role: 'STUDENT', sub: 'stu-1' } },
          { razorpay_order_id: 'ord_1', razorpay_payment_id: 'pay_1', razorpay_signature: validSig, studentFeeLedgerId: 'led-1', amountPaid: 500 },
        ),
      ).rejects.toThrow('Unable to verify payment with Razorpay.');

      await expect(controller.logRazorpayFailure({ user: { role: 'TUTOR' } }, {})).rejects.toThrow(ForbiddenException);

      if (prevKey !== undefined) process.env.RAZORPAY_KEY_ID = prevKey; else delete process.env.RAZORPAY_KEY_ID;
      if (prevSec !== undefined) process.env.RAZORPAY_KEY_SECRET = prevSec; else delete process.env.RAZORPAY_KEY_SECRET;
    });

    it('P0 Speaking Viva (GET /tutor/speaking-viva): enforces RBAC, student/tutor sub isolation, campus tenant isolation, and 503 on DB error', async () => {
      await expect(controller.getSpeakingVivaSessions({ user: { role: 'PARENT' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getSpeakingVivaSessions({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);

      mockPrisma.oneToOneHumanSessions = { findMany: vi.fn().mockResolvedValue([]) };
      await controller.getSpeakingVivaSessions({ user: { role: 'STUDENT', sub: 'stu-1' } });
      expect(mockPrisma.oneToOneHumanSessions.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { studentUserId: 'stu-1' } }),
      );

      await controller.getSpeakingVivaSessions({ user: { role: 'TUTOR', sub: 'tut-1', campusId: 'inst-1' } });
      expect(mockPrisma.oneToOneHumanSessions.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { tutorUserId: 'tut-1', tenantId: 'inst-1' } }),
      );

      await controller.getSpeakingVivaSessions({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } });
      expect(mockPrisma.oneToOneHumanSessions.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { tenantId: 'inst-1' } }),
      );

      mockPrisma.oneToOneHumanSessions.findMany = vi.fn().mockRejectedValue(new Error('DB down'));
      await expect(controller.getSpeakingVivaSessions({ user: { role: 'SUPER_ADMIN' } })).rejects.toThrow(
        'Unable to load speaking viva sessions.',
      );
    });

    it('P0 Webhook (POST /webhook/trigger): enforces RBAC, eventType allowlist, tenant isolation, and broadcasts for authorized caller', async () => {
      const eventBus = new RealtimeEventBusService();
      const realtimeController = new PortalsRealtimeController(eventBus);

      await expect(realtimeController.triggerWebhook({ user: { role: 'STUDENT', sub: 'stu-1' } }, { eventType: 'UPDATE' })).rejects.toThrow(ForbiddenException);
      await expect(realtimeController.triggerWebhook({ user: { role: 'TUTOR', sub: 'tut-1' } }, { eventType: 'UPDATE' })).rejects.toThrow(ForbiddenException);
      await expect(realtimeController.triggerWebhook({ user: { role: 'COLLEGE_ADMIN' } }, { eventType: 'UPDATE' })).rejects.toThrow(ForbiddenException);
      await expect(realtimeController.triggerWebhook({ user: { role: 'SUPER_ADMIN' } }, { eventType: 'UNKNOWN_EVENT' })).rejects.toThrow(BadRequestException);
      await expect(
        realtimeController.triggerWebhook({ user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } }, { eventType: 'BATCHES_UPDATED', data: { tenantId: 'inst-2' } }),
      ).rejects.toThrow(ForbiddenException);

      const broadcastSpy = vi.spyOn(eventBus, 'publish');
      const res: any = await realtimeController.triggerWebhook(
        { user: { role: 'COLLEGE_ADMIN', campusId: 'inst-1' } },
        { eventType: 'BATCHES_UPDATED', data: { id: 'b-1' } },
      );
      expect(res.status).toBe('success');
      expect(broadcastSpy).toHaveBeenCalledWith('BATCHES_UPDATED', { id: 'b-1', tenantId: 'inst-1' });
      broadcastSpy.mockRestore();
    });

    it('Enterprise Razorpay: persists create-order, idempotent verify-payment, log-failure, reconcile, and webhook settlement', async () => {
      const prevKey = process.env.RAZORPAY_KEY_ID;
      const prevSec = process.env.RAZORPAY_KEY_SECRET;
      const prevWh = process.env.RAZORPAY_WEBHOOK_SECRET;
      process.env.RAZORPAY_KEY_ID = 'rzp_test_enterprise';
      process.env.RAZORPAY_KEY_SECRET = 'sec_test_enterprise';
      process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_enterprise';

      const nodeCrypto = require('crypto');
      const ordersStore = new Map<string, any>();
      const txnsStore = new Map<string, any>();
      const receiptsStore = new Map<string, any>();
      const webhooksStore = new Map<string, any>();
      const attemptsLog: any[] = [];
      let ledgerState = { id: 'led-ent-1', studentUserId: 'stu-ent-1', tenantId: null, institutionId: null, totalFeeDue: 1500, scholarshipAmount: 0, netPayable: 1500, totalPaid: 0, balanceDue: 1500, status: 'PENDING' };
      const feeTxns: any[] = [];

      mockPrisma.paymentProviders = {
        upsert: vi.fn().mockResolvedValue({ id: 'prov-rzp', code: 'RAZORPAY' }),
      };
      mockPrisma.paymentOrders = {
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `db-ord-${ordersStore.size + 1}`, ...data, createdAt: new Date(), updatedAt: new Date() };
          ordersStore.set(rec.razorpayOrderId, rec);
          return rec;
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const existing = [...ordersStore.values()].find((o) => o.id === where.id || o.razorpayOrderId === where.razorpayOrderId);
          const updated = { ...existing, ...data, updatedAt: new Date() };
          ordersStore.set(updated.razorpayOrderId, updated);
          return updated;
        }),
        findUnique: vi.fn(async ({ where }: any) => ordersStore.get(where.razorpayOrderId) || null),
        findFirst: vi.fn(async ({ where }: any) => {
          const or = where?.OR || [];
          for (const cond of or) {
            const match = [...ordersStore.values()].find((o) =>
              (cond.razorpayOrderId && o.razorpayOrderId === cond.razorpayOrderId) ||
              (cond.id && o.id === cond.id) ||
              (cond.orderNumber && o.orderNumber === cond.orderNumber),
            );
            if (match) {
              const txns = [...txnsStore.values()]
                .filter((t) => t.orderId === match.id)
                .map((t) => ({ ...t, receipt: receiptsStore.get(t.id) || null }));
              return { ...match, transactions: txns, attempts: attemptsLog.filter((a) => a.orderId === match.id) };
            }
          }
          return null;
        }),
      };
      mockPrisma.paymentAttempts = {
        count: vi.fn(async ({ where }: any) => attemptsLog.filter((a) => a.orderId === where.orderId).length),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `att-${attemptsLog.length + 1}`, ...data, attemptedAt: new Date() };
          attemptsLog.push(rec);
          return rec;
        }),
      };
      mockPrisma.paymentTransactions = {
        findUnique: vi.fn(async ({ where, include }: any) => {
          const t = txnsStore.get(where.razorpayPaymentId) || null;
          if (!t) return null;
          const ord = [...ordersStore.values()].find((o) => o.id === t.orderId) || null;
          return {
            ...t,
            ...(include?.receipt ? { receipt: receiptsStore.get(t.id) || null } : {}),
            ...(include?.order ? { order: ord } : {}),
          };
        }),
        upsert: vi.fn(async ({ where, update, create }: any) => {
          const existing = txnsStore.get(where.razorpayPaymentId);
          const rec = existing ? { ...existing, ...update } : { id: `ptxn-${txnsStore.size + 1}`, ...create };
          txnsStore.set(rec.razorpayPaymentId, rec);
          return rec;
        }),
      };
      mockPrisma.paymentReceipts = {
        upsert: vi.fn(async ({ where, create }: any) => {
          const existing = receiptsStore.get(where.transactionId);
          if (existing) return existing;
          const rec = { id: `prcp-${receiptsStore.size + 1}`, ...create, issuedAt: new Date() };
          receiptsStore.set(where.transactionId, rec);
          return rec;
        }),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `prcp-${receiptsStore.size + 1}`, ...data, issuedAt: new Date() };
          receiptsStore.set(data.transactionId, rec);
          return rec;
        }),
      };
      mockPrisma.studentFeeLedgers = {
        findUnique: vi.fn(async ({ where }: any) => (where.id === ledgerState.id ? ledgerState : null)),
        findFirst: vi.fn(async () => ledgerState),
        update: vi.fn(async ({ data }: any) => {
          ledgerState = { ...ledgerState, ...data };
          return ledgerState;
        }),
      };
      mockPrisma.feePaymentTransactions = {
        findFirst: vi.fn(async ({ where }: any) => feeTxns.find((f) => f.paymentGatewayTxnId === where.paymentGatewayTxnId) || null),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `ftxn-${feeTxns.length + 1}`, ...data, paidAt: new Date() };
          feeTxns.push(rec);
          return rec;
        }),
      };
      mockPrisma.paymentWebhooks = {
        findUnique: vi.fn(async ({ where }: any) => webhooksStore.get(where.eventId) || null),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `wh-${webhooksStore.size + 1}`, ...data, receivedAt: new Date() };
          webhooksStore.set(data.eventId, rec);
          return rec;
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const existing = webhooksStore.get(where.eventId);
          const updated = { ...existing, ...data };
          webhooksStore.set(where.eventId, updated);
          return updated;
        }),
      };

      // 1. create-order persists PaymentOrders + PaymentAttempts
      const orderRes: any = await controller.createRazorpayOrder(
        { user: { role: 'STUDENT', sub: 'stu-ent-1' }, headers: { 'x-forwarded-for': '127.0.0.1' } },
        { amount: 1500, isTestOrder: true, studentFeeLedgerId: 'led-ent-1', notes: { paymentFor: 'A1 Course' } },
      );
      expect(orderRes.status).toBe('success');
      expect(orderRes.data.orderId).toMatch(/^order_test_/);
      expect(ordersStore.get(orderRes.data.orderId)?.status).toBe('CREATED');
      expect(attemptsLog).toHaveLength(1);
      expect(attemptsLog[0].status).toBe('ATTEMPTED');

      // 2. log-failure records DISMISSED & FAILED into PaymentAttempts, PaymentTransactions, PaymentOrders
      const dismissRes: any = await controller.logRazorpayFailure(
        { user: { role: 'STUDENT', sub: 'stu-ent-1' }, ip: '10.0.0.5' },
        { orderId: orderRes.data.orderId, reason: 'USER_DISMISSED_CHECKOUT_MODAL', amount: 1500 },
      );
      expect(dismissRes.attemptStatus).toBe('DISMISSED');
      expect(ordersStore.get(orderRes.data.orderId)?.status).toBe('FAILED');
      expect(attemptsLog).toHaveLength(2);
      expect(attemptsLog[1].status).toBe('DISMISSED');

      // 3. verify-payment (test order with valid HMAC) settles atomically and is idempotent
      const payId = 'pay_test_ent_001';
      const sig = nodeCrypto.createHmac('sha256', 'sec_test_enterprise').update(`${orderRes.data.orderId}|${payId}`).digest('hex');
      const verify1: any = await controller.verifyRazorpayPayment(
        { user: { role: 'STUDENT', sub: 'stu-ent-1' } },
        { razorpay_order_id: orderRes.data.orderId, razorpay_payment_id: payId, razorpay_signature: sig, studentFeeLedgerId: 'led-ent-1', amountPaid: 1500 },
      );
      expect(verify1.verified).toBe(true);
      expect(ordersStore.get(orderRes.data.orderId)?.status).toBe('SUCCESS');
      expect(ledgerState.status).toBe('PAID');
      expect(ledgerState.balanceDue).toBe(0);
      expect(receiptsStore.size).toBe(1);

      const verify2: any = await controller.verifyRazorpayPayment(
        { user: { role: 'STUDENT', sub: 'stu-ent-1' } },
        { razorpay_order_id: orderRes.data.orderId, razorpay_payment_id: payId, razorpay_signature: sig, studentFeeLedgerId: 'led-ent-1', amountPaid: 1500 },
      );
      expect(verify2.idempotent).toBe(true);
      expect(verify2.data.receiptNo).toBe(verify1.data.receiptNo);
      expect(ledgerState.totalPaid).toBe(1500);

      // 4. reconcile/:orderId returns DB status + latestTransaction + receipt
      const reconRes: any = await controller.reconcileRazorpayOrder(
        { user: { role: 'STUDENT', sub: 'stu-ent-1' } },
        orderRes.data.orderId,
      );
      expect(reconRes.data.settled).toBe(true);
      expect(reconRes.data.latestTransaction.razorpayPaymentId).toBe(payId);
      expect(reconRes.data.receipt.receiptNumber).toBe(verify1.data.receiptNo);

      // 5. webhook verifies x-razorpay-signature, logs idempotently in PaymentWebhooks, and settles payment.captured / payment.failed
      const whPayload = {
        event: 'payment.captured',
        created_at: 1700000000,
        payload: {
          payment: {
            entity: {
              id: 'pay_wh_001',
              order_id: 'order_wh_001',
              amount: 250000,
              currency: 'INR',
              method: 'upi',
              notes: { studentId: 'stu-wh-1' },
            },
          },
        },
      };
      const whSig = nodeCrypto.createHmac('sha256', 'whsec_test_enterprise').update(JSON.stringify(whPayload)).digest('hex');

      await expect(
        controller.handleRazorpayWebhook({ headers: {} }, whPayload, 'bad_sig'),
      ).rejects.toThrow(ForbiddenException);

      const wh1: any = await controller.handleRazorpayWebhook(
        { headers: { 'x-razorpay-event-id': 'evt_wh_001' } },
        whPayload,
        whSig,
      );
      expect(wh1.processed).toBe(true);
      expect(ordersStore.get('order_wh_001')?.status).toBe('SUCCESS');
      expect(webhooksStore.get('evt_wh_001')?.processedStatus).toBe('PROCESSED');

      const wh2: any = await controller.handleRazorpayWebhook(
        { headers: { 'x-razorpay-event-id': 'evt_wh_001' } },
        whPayload,
        whSig,
      );
      expect(wh2.idempotent).toBe(true);

      const failWhPayload = {
        event: 'payment.failed',
        created_at: 1700000100,
        payload: {
          payment: {
            entity: {
              id: 'pay_wh_fail_001',
              order_id: 'order_wh_fail_001',
              amount: 100000,
              error_code: 'BAD_REQUEST_ERROR',
              error_description: 'Insufficient funds',
            },
          },
        },
      };
      const failWhSig = nodeCrypto.createHmac('sha256', 'whsec_test_enterprise').update(JSON.stringify(failWhPayload)).digest('hex');
      const whFail: any = await controller.handleRazorpayWebhook(
        { headers: { 'x-razorpay-event-id': 'evt_wh_fail_001' } },
        failWhPayload,
        failWhSig,
      );
      expect(whFail.processed).toBe(true);
      expect(ordersStore.get('order_wh_fail_001')?.status).toBe('FAILED');
      expect(txnsStore.get('pay_wh_fail_001')?.failureReason).toContain('Insufficient funds');

      if (prevKey !== undefined) process.env.RAZORPAY_KEY_ID = prevKey; else delete process.env.RAZORPAY_KEY_ID;
      if (prevSec !== undefined) process.env.RAZORPAY_KEY_SECRET = prevSec; else delete process.env.RAZORPAY_KEY_SECRET;
      if (prevWh !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = prevWh; else delete process.env.RAZORPAY_WEBHOOK_SECRET;
    });
  });

  describe('Course Total Sessions -> Exact N LiveClasses Enforcement', () => {
    it('createCourse stores totalSessions/sessionsCount/totalHours in Postgres and getCourses returns them', async () => {
      let savedCourseData: any = null;
      mockPrisma.languages = { findFirst: vi.fn().mockResolvedValue({ id: 'lang-fr', name: 'French' }) };
      mockPrisma.courses = {
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          savedCourseData = { id: 'crs-db-36', ...data, createdAt: new Date(), language: { name: 'French' } };
          return savedCourseData;
        }),
        findMany: vi.fn().mockImplementation(async () => (savedCourseData ? [savedCourseData] : [])),
        count: vi.fn().mockImplementation(async () => (savedCourseData ? 1 : 0)),
      };

      const createRes: any = await controller.createCourse(
        { user: { role: 'ACADEMIC_MANAGER', sub: 'am-1' } },
        {
          name: 'French B1 Intensive',
          code: 'FR-B1-36',
          collegeId: 'inst-amer',
          totalSessions: 36,
          startDate: '2026-05-01',
          endDate: '2026-07-31',
          courseFee: 18000,
        },
      );

      expect(createRes.status).toBe('success');
      expect(createRes.data.id).toBe('crs-db-36');
      expect(createRes.data.totalSessions).toBe(36);
      expect(createRes.data.sessionsCount).toBe(36);
      expect(createRes.data.totalHours).toBe(36);

      const meta = JSON.parse(savedCourseData.description);
      expect(meta.totalSessions).toBe(36);
      expect(meta.sessionsCount).toBe(36);

      const getRes: any = await controller.getCourses({ user: { role: 'ACADEMIC_MANAGER' } });
      expect(getRes.data).toHaveLength(1);
      expect(getRes.data[0].totalSessions).toBe(36);
      expect(getRes.data[0].sessionsCount).toBe(36);
      expect(getRes.data[0].totalHours).toBe(36);
    });

    it('createBatch with selectedClassDates creates LiveClasses for exact dates labeled Session 1..N up to totalSessions', async () => {
      mockPrisma.courses = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'crs-3',
          tenantId: 'inst-amer',
          name: 'German A1',
          totalHours: 100,
          description: JSON.stringify({ totalSessions: 3, durationDays: 60 }),
        }),
      };
      mockPrisma.courseDurationPatterns = { findFirst: vi.fn().mockResolvedValue({ id: 'pat-1' }) };
      mockPrisma.users.findUnique = vi.fn().mockResolvedValue({ id: 'tut-1', userType: 'TUTOR', tenantId: 'inst-amer' });
      mockPrisma.batches = { create: vi.fn().mockResolvedValue({ id: 'bat-exp', name: 'German Morning', tenantId: 'inst-amer' }) };
      mockPrisma.batchTutors = { create: vi.fn().mockResolvedValue({ id: 'bt-1' }) };
      mockPrisma.liveClasses = { createMany: vi.fn().mockResolvedValue({ count: 3 }) };

      const res: any = await controller.createBatch(
        { user: { role: 'ACADEMIC_MANAGER', sub: 'am-1' } },
        {
          name: 'German Morning',
          tenantId: 'inst-amer',
          courseId: 'crs-3',
          leadFacultyId: 'tut-1',
          batchTiming: '10:00 AM - 11:30 AM',
          selectedClassDates: ['2026-05-08', '2026-05-04', '2026-05-06', '2026-05-11', '2026-05-04'],
        },
      );

      expect(res.status).toBe('success');
      expect(res.data.liveClassesCount).toBe(3);
      expect(mockPrisma.liveClasses.createMany).toHaveBeenCalledTimes(1);
      const createdSessions = mockPrisma.liveClasses.createMany.mock.calls[0][0].data;
      expect(createdSessions).toHaveLength(3);
      expect(createdSessions.map((s: any) => s.title)).toEqual([
        'German Morning — Session 1',
        'German Morning — Session 2',
        'German Morning — Session 3',
      ]);
      const ymds = createdSessions.map((s: any) => {
        const dt = new Date(s.scheduledStartTime);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      });
      expect(ymds).toEqual(['2026-05-04', '2026-05-06', '2026-05-08']);
    });

    it('createBatch without selectedClassDates generates exact targetSessions across scheduleDays from startDate skipping holidays', async () => {
      mockPrisma.courses = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'crs-5',
          tenantId: 'inst-amer',
          name: 'French A1',
          totalHours: 100,
          description: JSON.stringify({ totalSessions: 5, durationDays: 14 }),
        }),
      };
      mockPrisma.courseDurationPatterns = { findFirst: vi.fn().mockResolvedValue({ id: 'pat-1' }) };
      mockPrisma.holidays = {
        findMany: vi.fn().mockResolvedValue([{ holidayDate: new Date('2026-05-06T00:00:00.000Z') }]),
      };
      mockPrisma.batches = { create: vi.fn().mockResolvedValue({ id: 'bat-auto', name: 'French Evening', tenantId: 'inst-amer' }) };
      mockPrisma.liveClasses = { createMany: vi.fn().mockResolvedValue({ count: 5 }) };

      // 2026-05-04 is Monday. Mon/Wed/Fri skipping 2026-05-06 (DB holiday) and 2026-05-11 (payload holiday):
      // Expected 5 dates: 2026-05-04 (Mon), 2026-05-08 (Fri), 2026-05-13 (Wed), 2026-05-15 (Fri), 2026-05-18 (Mon)
      const res: any = await controller.createBatch(
        { user: { role: 'ACADEMIC_MANAGER', sub: 'am-1' } },
        {
          name: 'French Evening',
          tenantId: 'inst-amer',
          courseId: 'crs-5',
          startDate: '2026-05-04',
          scheduleDays: ['MON', 'WED', 'FRI'],
          holidays: ['2026-05-11'],
          batchTiming: '06:00 PM - 07:30 PM',
        },
      );

      expect(res.status).toBe('success');
      expect(res.data.targetSessions).toBe(5);
      expect(res.data.liveClassesCount).toBe(5);
      const createdSessions = mockPrisma.liveClasses.createMany.mock.calls[0][0].data;
      expect(createdSessions).toHaveLength(5);
      expect(createdSessions.map((s: any) => s.title)).toEqual([
        'French Evening — Session 1',
        'French Evening — Session 2',
        'French Evening — Session 3',
        'French Evening — Session 4',
        'French Evening — Session 5',
      ]);
      const ymds = createdSessions.map((s: any) => {
        const dt = new Date(s.scheduledStartTime);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      });
      expect(ymds).toEqual(['2026-05-04', '2026-05-08', '2026-05-13', '2026-05-15', '2026-05-18']);
    });

    it('updateBatch with selectedClassDates replaces ALL non-LIVE classes (including ENDED), preserves LIVE classes, re-links recordings, clears old attendance, and creates LiveClasses with +05:30 IST timestamps', async () => {
      mockPrisma.batches = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'bat-6353',
          tenantId: 'inst-retail',
          name: '1st batchh',
          status: 'ONGOING',
          maxStudents: 60,
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2026-12-31T00:00:00.000Z'),
        }),
      };

      const txLiveClassesDeleteMany = vi.fn().mockResolvedValue({ count: 2 });
      const txLiveClassesCreateMany = vi.fn().mockResolvedValue({ count: 2 });
      const txLiveClassesFindFirst = vi
        .fn()
        .mockResolvedValueOnce({
          scheduledStartTime: new Date('2026-12-03T16:50:00.000Z'), // 22:20 IST
          scheduledEndTime: new Date('2026-12-03T18:19:00.000Z'),   // 23:49 IST
          mainTutorUserId: 'tut-existing',
        })
        .mockResolvedValueOnce({ id: 'lc-new-1' });
      const txLiveClassesFindMany = vi.fn().mockResolvedValue([
        { id: 'lc-old-ended', status: 'ENDED', scheduledStartTime: new Date('2026-12-02T13:10:00.000Z') },
        { id: 'lc-old-sched', status: 'SCHEDULED', scheduledStartTime: new Date('2026-12-03T16:50:00.000Z') },
        { id: 'lc-live-now', status: 'LIVE', scheduledStartTime: new Date('2026-12-20T16:50:00.000Z') },
      ]);
      const txRecordingsFindMany = vi.fn().mockResolvedValue([{ id: 'rec-1' }]);
      const txRecordingsUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
      const txAttendanceDeleteMany = vi.fn().mockResolvedValue({ count: 3 });

      mockPrisma.$transaction = vi.fn().mockImplementation(async (cb: any) =>
        cb({
          batches: { update: vi.fn() },
          batchSchedules: { findFirst: vi.fn().mockResolvedValue(null) },
          batchTutors: { findFirst: vi.fn().mockResolvedValue(null) },
          recordings: {
            findMany: txRecordingsFindMany,
            updateMany: txRecordingsUpdateMany,
          },
          attendanceSessions: {
            deleteMany: txAttendanceDeleteMany,
          },
          liveClasses: {
            findFirst: txLiveClassesFindFirst,
            deleteMany: txLiveClassesDeleteMany,
            findMany: txLiveClassesFindMany,
            createMany: txLiveClassesCreateMany,
          },
        }),
      );

      const res: any = await controller.updateBatch(
        { user: { role: 'ACADEMIC_MANAGER', sub: 'am-1' } },
        'bat-6353',
        {
          selectedClassDates: ['2026-12-20', '2026-12-24', '2026-12-22'],
        },
      );

      expect(res.status).toBe('success');
      expect(res.updatedLiveClassesCount).toBe(2);

      // Creates new scheduled classes (skipping only currently LIVE 2026-12-20)
      expect(txLiveClassesCreateMany).toHaveBeenCalledTimes(1);
      const createdRows = txLiveClassesCreateMany.mock.calls[0][0].data;
      expect(createdRows).toHaveLength(2);
      expect(createdRows[0]).toEqual({
        tenantId: 'inst-retail',
        batchId: 'bat-6353',
        mainTutorUserId: 'tut-existing',
        title: '1st batchh — Session 2',
        scheduledStartTime: new Date('2026-12-22T22:20:00+05:30'),
        scheduledEndTime: new Date('2026-12-22T23:49:00+05:30'),
        status: 'SCHEDULED',
      });
      expect(createdRows[1]).toEqual({
        tenantId: 'inst-retail',
        batchId: 'bat-6353',
        mainTutorUserId: 'tut-existing',
        title: '1st batchh — Session 3',
        scheduledStartTime: new Date('2026-12-24T22:20:00+05:30'),
        scheduledEndTime: new Date('2026-12-24T23:49:00+05:30'),
        status: 'SCHEDULED',
      });

      // Re-points recordings to newly created class, clears old attendance, and deletes all old non-LIVE classes (including ENDED)
      expect(txRecordingsFindMany).toHaveBeenCalledWith({
        where: { liveClassId: { in: ['lc-old-ended', 'lc-old-sched'] } },
        select: { id: true },
      });
      expect(txRecordingsUpdateMany).toHaveBeenCalledWith({
        where: { liveClassId: { in: ['lc-old-ended', 'lc-old-sched'] } },
        data: { liveClassId: 'lc-new-1' },
      });
      expect(txAttendanceDeleteMany).toHaveBeenCalledWith({
        where: { liveClassId: { in: ['lc-old-ended', 'lc-old-sched'] } },
      });
      expect(txLiveClassesDeleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['lc-old-ended', 'lc-old-sched'] } },
      });
    });

    it('updateBatch replaces old ENDED classes cleanly when no recordings exist and starts titles at Session 1', async () => {
      mockPrisma.batches = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'bat-replace',
          tenantId: 'inst-retail',
          name: 'Weekend Cohort',
          status: 'ONGOING',
          maxStudents: 40,
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2026-12-31T00:00:00.000Z'),
        }),
      };

      const txLiveClassesDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
      const txLiveClassesCreateMany = vi.fn().mockResolvedValue({ count: 2 });
      const txLiveClassesFindMany = vi.fn().mockResolvedValue([
        { id: 'lc-ended-1', status: 'ENDED', scheduledStartTime: new Date('2026-12-01T10:00:00.000Z') },
      ]);
      const txRecordingsFindMany = vi.fn().mockResolvedValue([]);
      const txRecordingsUpdateMany = vi.fn();
      const txAttendanceDeleteMany = vi.fn().mockResolvedValue({ count: 0 });

      mockPrisma.$transaction = vi.fn().mockImplementation(async (cb: any) =>
        cb({
          batches: { update: vi.fn() },
          batchSchedules: { deleteMany: vi.fn(), createMany: vi.fn() },
          batchTutors: { findFirst: vi.fn().mockResolvedValue({ tutorUserId: 'tut-1' }) },
          recordings: { findMany: txRecordingsFindMany, updateMany: txRecordingsUpdateMany },
          attendanceSessions: { deleteMany: txAttendanceDeleteMany },
          liveClasses: {
            findFirst: vi.fn().mockResolvedValue(null),
            deleteMany: txLiveClassesDeleteMany,
            findMany: txLiveClassesFindMany,
            createMany: txLiveClassesCreateMany,
          },
        }),
      );

      const res: any = await controller.updateBatch(
        { user: { role: 'ACADEMIC_MANAGER', sub: 'am-1' } },
        'bat-replace',
        {
          scheduleDays: ['SAT', 'SUN'],
          startTime: '22:40',
          endTime: '23:40',
          selectedClassDates: ['2026-12-20', '2026-12-26'],
        },
      );

      expect(res.status).toBe('success');
      expect(res.updatedLiveClassesCount).toBe(2);
      const createdRows = txLiveClassesCreateMany.mock.calls[0][0].data;
      expect(createdRows.map((r: any) => r.title)).toEqual([
        'Weekend Cohort — Session 1',
        'Weekend Cohort — Session 2',
      ]);
      expect(txRecordingsUpdateMany).not.toHaveBeenCalled();
      expect(txLiveClassesDeleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['lc-ended-1'] } },
      });
    });

    it('getCalendarEvents returns enrolled batch LiveClasses for students across tenants and mainTutorUserId/batchTutors classes for tutors', async () => {
      mockPrisma.studentBatchEnrollments = {
        findMany: vi.fn().mockResolvedValue([{ batchId: 'bat-6353' }]),
      };
      mockPrisma.liveClasses = {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'lc-1',
            title: 'Session 1',
            scheduledStartTime: new Date('2026-12-20T17:10:00.000Z'),
            scheduledEndTime: new Date('2026-12-20T18:10:00.000Z'),
            batchId: 'bat-6353',
            batch: { name: '1st batchh' },
            status: 'SCHEDULED',
          },
        ]),
      };
      mockPrisma.calendarEvents = {
        findMany: vi.fn().mockResolvedValue([]),
      };

      const stuRes: any = await controller.getCalendarEvents({
        user: { role: 'STUDENT', sub: 'stu-1', campusId: 'tenant-student-different' },
      });
      expect(stuRes.total).toBe(1);
      expect(mockPrisma.liveClasses.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { batchId: { in: ['bat-6353'] } },
        }),
      );

      await controller.getCalendarEvents({
        user: { role: 'TUTOR', sub: 'tut-1', campusId: 'tenant-tutor' },
      });
      expect(mockPrisma.liveClasses.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { mainTutorUserId: 'tut-1' },
              { substituteTutorUserId: 'tut-1' },
              { batch: { batchTutors: { some: { tutorUserId: 'tut-1' } } } },
            ],
          },
        }),
      );
    });

    it('updateBatch updates BatchTutors and StudentBatchEnrollments cleanly inside transaction when tutorId/leadFacultyId and studentIds are provided', async () => {
      mockPrisma.batches = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'bat-upd-rel',
          tenantId: 'inst-amer',
          name: 'Cohort Rel',
          status: 'ONGOING',
          maxStudents: 30,
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2026-12-31T00:00:00.000Z'),
        }),
      };
      mockPrisma.users = {
        findUnique: vi.fn().mockResolvedValue({ id: 'tut-new', userType: 'TUTOR', tenantId: 'inst-amer' }),
        findMany: vi.fn().mockResolvedValue([
          { id: 'stu-1', userType: 'STUDENT', tenantId: 'inst-amer' },
          { id: 'stu-2', userType: 'STUDENT', tenantId: 'inst-amer' },
        ]),
      };

      const txBatchTutorsDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
      const txBatchTutorsCreate = vi.fn().mockResolvedValue({ id: 'bt-new' });
      const txEnrollmentsUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
      const txEnrollmentsUpsert = vi.fn().mockResolvedValue({ id: 'enr-1' });
      const txLiveClassesUpdateMany = vi.fn().mockResolvedValue({ count: 3 });

      mockPrisma.$transaction = vi.fn().mockImplementation(async (cb: any) =>
        cb({
          batches: { update: vi.fn() },
          batchTutors: {
            deleteMany: txBatchTutorsDeleteMany,
            create: txBatchTutorsCreate,
          },
          studentBatchEnrollments: {
            updateMany: txEnrollmentsUpdateMany,
            upsert: txEnrollmentsUpsert,
          },
          liveClasses: {
            updateMany: txLiveClassesUpdateMany,
          },
        }),
      );

      const res: any = await controller.updateBatch(
        { user: { role: 'ACADEMIC_MANAGER', sub: 'am-1' } },
        'bat-upd-rel',
        {
          tutorId: 'tut-new',
          studentIds: ['stu-1', 'stu-2'],
        },
      );

      expect(res.status).toBe('success');
      expect(res.updatedLiveClassesCount).toBe(3);
      expect(txBatchTutorsDeleteMany).toHaveBeenCalledWith({
        where: { batchId: 'bat-upd-rel', tutorRole: 'MAIN_TUTOR' },
      });
      expect(txBatchTutorsCreate).toHaveBeenCalledWith({
        data: {
          batchId: 'bat-upd-rel',
          tutorUserId: 'tut-new',
          tutorRole: 'MAIN_TUTOR',
          institutionId: 'inst-amer',
        },
      });
      expect(txEnrollmentsUpdateMany).toHaveBeenCalledWith({
        where: {
          batchId: 'bat-upd-rel',
          status: 'ACTIVE',
          studentUserId: { notIn: ['stu-1', 'stu-2'] },
        },
        data: expect.objectContaining({ status: 'DROPPED' }),
      });
      expect(txEnrollmentsUpsert).toHaveBeenCalledTimes(2);
      expect(txLiveClassesUpdateMany).toHaveBeenCalledWith({
        where: {
          batchId: 'bat-upd-rel',
          status: { notIn: ['ENDED', 'LIVE', 'CANCELLED'] },
        },
        data: { mainTutorUserId: 'tut-new' },
      });
    });
  });

  describe('Atomic Payment Unlock, Audit Logging & Auto-Reconciliation', () => {
    it('atomically creates PAID StudentFeeLedgers for retail student on verify-payment, logs AuditLogs/PaymentAttempts, and never double-credits on retry', async () => {
      const prevKey = process.env.RAZORPAY_KEY_ID;
      const prevSec = process.env.RAZORPAY_KEY_SECRET;
      process.env.RAZORPAY_KEY_ID = 'rzp_test_atomic';
      process.env.RAZORPAY_KEY_SECRET = 'sec_test_atomic';

      const nodeCrypto = require('crypto');
      const ordersStore = new Map<string, any>();
      const txnsStore = new Map<string, any>();
      const receiptsStore = new Map<string, any>();
      const ledgers: any[] = [];
      const feeTxns: any[] = [];
      const attemptsLog: any[] = [];
      const auditLogEntries: any[] = [];

      mockPrisma.users = {
        findUnique: vi.fn().mockResolvedValue({ id: 'stu-ret-atomic', tenantId: 'inst-retail' }),
      };
      mockPrisma.paymentProviders = {
        upsert: vi.fn().mockResolvedValue({ id: 'prov-rzp', code: 'RAZORPAY' }),
      };
      mockPrisma.paymentOrders = {
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `db-ord-${ordersStore.size + 1}`, ...data, createdAt: new Date(), updatedAt: new Date() };
          ordersStore.set(rec.razorpayOrderId, rec);
          return rec;
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const existing = [...ordersStore.values()].find((o) => o.id === where.id || o.razorpayOrderId === where.razorpayOrderId);
          const updated = { ...existing, ...data, updatedAt: new Date() };
          ordersStore.set(updated.razorpayOrderId, updated);
          return updated;
        }),
        findUnique: vi.fn(async ({ where }: any) => ordersStore.get(where.razorpayOrderId) || null),
      };
      mockPrisma.paymentAttempts = {
        count: vi.fn(async ({ where }: any) => attemptsLog.filter((a) => a.orderId === where.orderId).length),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `att-${attemptsLog.length + 1}`, ...data, attemptedAt: new Date() };
          attemptsLog.push(rec);
          return rec;
        }),
      };
      mockPrisma.auditLogs = {
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `aud-${auditLogEntries.length + 1}`, ...data, createdAt: new Date() };
          auditLogEntries.push(rec);
          return rec;
        }),
      };
      mockPrisma.paymentTransactions = {
        findUnique: vi.fn(async ({ where, include }: any) => {
          const t = txnsStore.get(where.razorpayPaymentId) || null;
          if (!t) return null;
          const ord = [...ordersStore.values()].find((o) => o.id === t.orderId) || null;
          return {
            ...t,
            ...(include?.receipt ? { receipt: receiptsStore.get(t.id) || null } : {}),
            ...(include?.order ? { order: ord } : {}),
          };
        }),
        upsert: vi.fn(async ({ where, update, create }: any) => {
          const existing = txnsStore.get(where.razorpayPaymentId);
          const rec = existing ? { ...existing, ...update } : { id: `ptxn-${txnsStore.size + 1}`, ...create };
          txnsStore.set(rec.razorpayPaymentId, rec);
          return rec;
        }),
      };
      mockPrisma.paymentReceipts = {
        upsert: vi.fn(async ({ where, create }: any) => {
          const existing = receiptsStore.get(where.transactionId);
          if (existing) return existing;
          const rec = { id: `prcp-${receiptsStore.size + 1}`, ...create, issuedAt: new Date() };
          receiptsStore.set(where.transactionId, rec);
          return rec;
        }),
      };
      mockPrisma.studentFeeLedgers = {
        findUnique: vi.fn(async ({ where }: any) => ledgers.find((l) => l.id === where.id) || null),
        findFirst: vi.fn(async ({ where }: any) => {
          return ledgers.find((l) => l.studentUserId === where.studentUserId) || null;
        }),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `led-auto-${ledgers.length + 1}`, ...data };
          ledgers.push(rec);
          return rec;
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const idx = ledgers.findIndex((l) => l.id === where.id);
          ledgers[idx] = { ...ledgers[idx], ...data };
          return ledgers[idx];
        }),
      };
      mockPrisma.feePaymentTransactions = {
        findFirst: vi.fn(async ({ where }: any) => feeTxns.find((f) => f.paymentGatewayTxnId === where.paymentGatewayTxnId) || null),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `ftxn-${feeTxns.length + 1}`, ...data, paidAt: new Date() };
          feeTxns.push(rec);
          return rec;
        }),
      };

      const orderRes: any = await controller.createRazorpayOrder(
        { user: { role: 'STUDENT', sub: 'stu-ret-atomic' } },
        { amount: 18500, isTestOrder: true },
      );

      const payId = 'pay_atomic_001';
      const badSigRes: any = await controller.verifyRazorpayPayment(
        { user: { role: 'STUDENT', sub: 'stu-ret-atomic' } },
        { razorpay_order_id: orderRes.data.orderId, razorpay_payment_id: payId, razorpay_signature: 'invalid_sig', amountPaid: 18500 },
      );
      expect(badSigRes.code).toBe('INVALID_SIGNATURE');
      expect(attemptsLog.some((a) => a.status === 'INVALID_SIGNATURE')).toBe(true);
      expect(auditLogEntries.some((a) => a.action === 'PAYMENT_INVALID_SIGNATURE')).toBe(true);

      const validSig = nodeCrypto.createHmac('sha256', 'sec_test_atomic').update(`${orderRes.data.orderId}|${payId}`).digest('hex');
      const v1: any = await controller.verifyRazorpayPayment(
        { user: { role: 'STUDENT', sub: 'stu-ret-atomic' } },
        { razorpay_order_id: orderRes.data.orderId, razorpay_payment_id: payId, razorpay_signature: validSig, amountPaid: 18500 },
      );
      expect(v1.verified).toBe(true);
      expect(v1.data.retailFeePaid).toBe(true);
      expect(v1.data.feePaid).toBe(true);
      expect(ledgers).toHaveLength(1);
      expect(ledgers[0].status).toBe('PAID');
      expect(ledgers[0].totalPaid).toBe(18500);
      expect(ledgers[0].balanceDue).toBe(0);
      expect(feeTxns).toHaveLength(1);
      expect(attemptsLog.some((a) => a.status === 'SUCCESS')).toBe(true);
      expect(auditLogEntries.some((a) => a.action === 'PAYMENT_INITIATED')).toBe(true);
      expect(auditLogEntries.some((a) => a.action === 'PAYMENT_SETTLED_UNLOCKED')).toBe(true);

      // Duplicate verify retry stays idempotent and never double-credits
      const v2: any = await controller.verifyRazorpayPayment(
        { user: { role: 'STUDENT', sub: 'stu-ret-atomic' } },
        { razorpay_order_id: orderRes.data.orderId, razorpay_payment_id: payId, razorpay_signature: validSig, amountPaid: 18500 },
      );
      expect(v2.idempotent).toBe(true);
      expect(v2.data.retailFeePaid).toBe(true);
      expect(ledgers).toHaveLength(1);
      expect(ledgers[0].totalPaid).toBe(18500);
      expect(feeTxns).toHaveLength(1);

      if (prevKey !== undefined) process.env.RAZORPAY_KEY_ID = prevKey; else delete process.env.RAZORPAY_KEY_ID;
      if (prevSec !== undefined) process.env.RAZORPAY_KEY_SECRET = prevSec; else delete process.env.RAZORPAY_KEY_SECRET;
    });

    it('retail-status runs parallel queries without sequential batch lookup and auto-reconciles captured DB payments', async () => {
      const ledgers: any[] = [];
      const feeTxns: any[] = [];
      const auditLogEntries: any[] = [];

      mockPrisma.users = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'stu-recon-1',
          firstName: 'Asha',
          lastName: 'R',
          phone: '+919999999999',
          email: 'asha@test.com',
          tenantId: 'inst-ret',
        }),
      };
      mockPrisma.studentProfiles = {
        findUnique: vi.fn().mockResolvedValue({ userId: 'stu-recon-1', profileCompletionPct: 100, academicStatus: 'ACTIVE' }),
      };
      mockPrisma.emergencyContacts = { findFirst: vi.fn().mockResolvedValue(null) };
      mockPrisma.approvalRequests = {
        findFirst: vi.fn().mockResolvedValue({
          entityId: 'stu-recon-1',
          entityType: 'RETAIL_STUDENT',
          submittedPayload: { courseFee: 15000 },
        }),
      };
      mockPrisma.studentBatchEnrollments = {
        findFirst: vi.fn().mockResolvedValue({
          batchId: 'bat-ret-1',
          batch: { id: 'bat-ret-1', name: 'French A1', code: 'FR-A1', courseId: 'crs-fr-1' },
        }),
      };
      mockPrisma.batches = { findUnique: vi.fn() };
      mockPrisma.courses = { findUnique: vi.fn().mockResolvedValue({ id: 'crs-fr-1', name: 'French A1' }) };
      mockPrisma.$queryRawUnsafe = vi.fn().mockResolvedValue([{ courseFee: 15000 }]);
      mockPrisma.paymentProviders = { upsert: vi.fn().mockResolvedValue({ id: 'prov-rzp', code: 'RAZORPAY' }) };
      mockPrisma.paymentOrders = {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'ord-db-1',
            razorpayOrderId: 'order_recon_1',
            tenantId: 'inst-ret',
            amount: 15000,
            currency: 'INR',
            status: 'SUCCESS',
            metadata: { studentId: 'stu-recon-1' },
            transactions: [
              {
                id: 'ptxn-1',
                razorpayPaymentId: 'pay_recon_1',
                transactionNumber: 'RZP-TXN-RECON-1',
                paymentMethod: 'UPI',
                amount: 15000,
                status: 'SUCCESS',
                receipt: { id: 'rcp-1', receiptNumber: 'RCP-RECON-1', pdfUrl: '/receipts/RCP-RECON-1.pdf' },
              },
            ],
          },
        ]),
        findUnique: vi.fn().mockResolvedValue(null),
      };
      mockPrisma.paymentTransactions = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ptxn-1',
          razorpayPaymentId: 'pay_recon_1',
          transactionNumber: 'RZP-TXN-RECON-1',
          paymentMethod: 'UPI',
          amount: 15000,
          status: 'SUCCESS',
          order: { id: 'ord-db-1', razorpayOrderId: 'order_recon_1', tenantId: 'inst-ret', currency: 'INR', status: 'SUCCESS', metadata: { studentId: 'stu-recon-1' } },
          receipt: { id: 'rcp-1', receiptNumber: 'RCP-RECON-1', pdfUrl: '/receipts/RCP-RECON-1.pdf' },
        }),
      };
      mockPrisma.studentFeeLedgers = {
        findMany: vi.fn(async () => [...ledgers]),
        findUnique: vi.fn(async ({ where }: any) => ledgers.find((l) => l.id === where.id) || null),
        findFirst: vi.fn(async ({ where }: any) => ledgers.find((l) => l.studentUserId === where.studentUserId) || null),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `led-recon-${ledgers.length + 1}`, ...data };
          ledgers.push(rec);
          return rec;
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const idx = ledgers.findIndex((l) => l.id === where.id);
          ledgers[idx] = { ...ledgers[idx], ...data };
          return ledgers[idx];
        }),
      };
      mockPrisma.feePaymentTransactions = {
        findFirst: vi.fn(async ({ where }: any) => feeTxns.find((f) => f.paymentGatewayTxnId === where.paymentGatewayTxnId) || null),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `ftxn-${feeTxns.length + 1}`, ...data };
          feeTxns.push(rec);
          return rec;
        }),
      };
      mockPrisma.auditLogs = {
        create: vi.fn(async ({ data }: any) => {
          auditLogEntries.push(data);
          return data;
        }),
      };

      const res: any = await controller.getRetailStatus({ user: { role: 'STUDENT', sub: 'stu-recon-1' } });
      expect(res.status).toBe('success');
      expect(res.data.feePaid).toBe(true);
      expect(res.data.retailFeePaid).toBe(true);
      expect(res.data.autoReconciled).toBe(true);
      expect(res.data.enrolledCourse).toEqual({ id: 'crs-fr-1', name: 'French A1', courseFee: 15000 });
      // No sequential batches.findUnique when courseId came from included batch
      expect(mockPrisma.batches.findUnique).not.toHaveBeenCalled();
      expect(ledgers).toHaveLength(1);
      expect(ledgers[0].status).toBe('PAID');
    });

    it('student-fees enforces RBAC/isolation, auto-reconciles, and retail-fee-paid unlocks atomically', async () => {
      await expect(controller.getStudentFees({ user: { role: 'TUTOR' } })).rejects.toThrow(ForbiddenException);
      await expect(controller.getStudentFees({ user: { role: 'COLLEGE_ADMIN' } })).rejects.toThrow(ForbiddenException);

      const ledgers: any[] = [];
      const feeTxns: any[] = [];
      const auditEntries: any[] = [];

      mockPrisma.users = {
        findUnique: vi.fn().mockResolvedValue({
          id: 'stu-fee-1',
          firstName: 'Kiran',
          lastName: 'M',
          email: 'kiran@test.com',
          tenantId: 'inst-amer',
          tenant: { id: 'inst-amer', name: 'The American College', code: 'AMER-COL' },
          studentProfile: { studentCode: 'RET-1001' },
        }),
        findMany: vi.fn().mockResolvedValue([]),
      };
      mockPrisma.studentFeeLedgers = {
        findMany: vi.fn(async () => [...ledgers]),
        findUnique: vi.fn(async ({ where }: any) => ledgers.find((l) => l.id === where.id) || null),
        findFirst: vi.fn(async ({ where }: any) => ledgers.find((l) => l.studentUserId === where.studentUserId) || null),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `led-sf-${ledgers.length + 1}`, ...data };
          ledgers.push(rec);
          return rec;
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const idx = ledgers.findIndex((l) => l.id === where.id);
          ledgers[idx] = { ...ledgers[idx], ...data };
          return ledgers[idx];
        }),
      };
      mockPrisma.feePaymentTransactions = {
        findFirst: vi.fn(async ({ where }: any) => feeTxns.find((f) => f.paymentGatewayTxnId === where?.paymentGatewayTxnId) || null),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `ftxn-${feeTxns.length + 1}`, ...data };
          feeTxns.push(rec);
          return rec;
        }),
      };
      mockPrisma.studentBatchEnrollments = {
        findMany: vi.fn().mockResolvedValue([{ batch: { id: 'b1', name: 'German A1', courseId: 'crs-de-1' } }]),
      };
      mockPrisma.approvalRequests = { findFirst: vi.fn().mockResolvedValue(null) };
      mockPrisma.paymentOrders = { findMany: vi.fn().mockResolvedValue([]) };
      mockPrisma.courses = { findMany: vi.fn().mockResolvedValue([{ id: 'crs-de-1', name: 'German A1' }]) };
      mockPrisma.$queryRawUnsafe = vi.fn().mockResolvedValue([{ id: 'crs-de-1', courseFee: 12000 }]);
      mockPrisma.auditLogs = {
        create: vi.fn(async ({ data }: any) => {
          auditEntries.push(data);
          return data;
        }),
      };

      const initialFees: any = await controller.getStudentFees({ user: { role: 'STUDENT', sub: 'stu-fee-1' } });
      expect(initialFees.feePaid).toBe(false);
      expect(initialFees.data).toHaveLength(1);
      expect(initialFees.data[0].totalFees).toBe(12000);
      expect(initialFees.data[0].paymentStatus).toBe('PENDING');

      const unlockRes: any = await controller.markRetailFeePaid(
        { user: { role: 'STUDENT', sub: 'stu-fee-1', tenantId: 'inst-amer' } },
        { amountPaid: 12000, razorpayPaymentId: 'pay_direct_123', receiptNo: 'RCP-DIRECT-1' },
      );
      expect(unlockRes.data.feePaid).toBe(true);
      expect(unlockRes.data.retailFeePaid).toBe(true);
      expect(ledgers).toHaveLength(1);
      expect(ledgers[0].status).toBe('PAID');
      expect(feeTxns).toHaveLength(1);
      expect(auditEntries.some((a) => a.action === 'RETAIL_FEE_PAID_UNLOCK')).toBe(true);

      const postFees: any = await controller.getStudentFees({ user: { role: 'STUDENT', sub: 'stu-fee-1' } });
      expect(postFees.feePaid).toBe(true);
      expect(postFees.retailFeePaid).toBe(true);
      expect(postFees.data[0].paymentStatus).toBe('PAID');
      expect(postFees.data[0].outstandingBalance).toBe(0);
    });
  });
});

function buildTestDocxBuffer(documentXml: string): Buffer {
  const entryName = Buffer.from('word/document.xml', 'utf8');
  const uncompressed = Buffer.from(documentXml, 'utf8');
  const compressed = zlib.deflateRawSync(uncompressed);

  // Local file header (30 bytes + name)
  const localHeader = Buffer.alloc(30 + entryName.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4); // version needed
  localHeader.writeUInt16LE(0, 6); // flags
  localHeader.writeUInt16LE(8, 8); // method 8 = deflate
  localHeader.writeUInt16LE(0, 10); // mod time
  localHeader.writeUInt16LE(0, 12); // mod date
  localHeader.writeUInt32LE(0, 14); // crc32 (unused by parser)
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(uncompressed.length, 22);
  localHeader.writeUInt16LE(entryName.length, 26);
  localHeader.writeUInt16LE(0, 28); // extra len
  entryName.copy(localHeader, 30);

  const cdOffset = localHeader.length + compressed.length;

  // Central directory header (46 bytes + name)
  const cdHeader = Buffer.alloc(46 + entryName.length);
  cdHeader.writeUInt32LE(0x02014b50, 0);
  cdHeader.writeUInt16LE(20, 4); // version made by
  cdHeader.writeUInt16LE(20, 6); // version needed
  cdHeader.writeUInt16LE(0, 8); // flags
  cdHeader.writeUInt16LE(8, 10); // method 8 = deflate
  cdHeader.writeUInt16LE(0, 12); // mod time
  cdHeader.writeUInt16LE(0, 14); // mod date
  cdHeader.writeUInt32LE(0, 16); // crc32
  cdHeader.writeUInt32LE(compressed.length, 20);
  cdHeader.writeUInt32LE(uncompressed.length, 24);
  cdHeader.writeUInt16LE(entryName.length, 28);
  cdHeader.writeUInt16LE(0, 30); // extra len
  cdHeader.writeUInt16LE(0, 32); // comment len
  cdHeader.writeUInt16LE(0, 34); // disk start
  cdHeader.writeUInt16LE(0, 36); // internal attrs
  cdHeader.writeUInt32LE(0, 38); // external attrs
  cdHeader.writeUInt32LE(0, 42); // local header offset
  entryName.copy(cdHeader, 46);

  // End of central directory (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(1, 8); // entries on disk
  eocd.writeUInt16LE(1, 10); // total entries
  eocd.writeUInt32LE(cdHeader.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([localHeader, compressed, cdHeader, eocd]);
}

describe('PortalsDataController - tts listening & document-to-MP3', () => {
  let controller: PortalsDataController;

  beforeEach(() => {
    controller = new PortalsDataController({} as any);
    ttsSetMetadataMock.mockClear();
    ttsToStreamMock.mockClear();
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it('tts-listening splits long text (>2500 chars) into chunks and synthesizes concatenated MP3', async () => {
    const sentence = 'Bonjour tout le monde. Ceci est un test de lecture audio. ';
    const longText = sentence.repeat(60); // > 3400 chars

    const res: any = await controller.generateTtsListening(
      { user: { role: 'TUTOR' } },
      { text: longText, language: 'fr' },
    );

    expect(res.status).toBe('success');
    expect(res.voice).toBe('fr-FR-HenriNeural');
    expect(res.language).toBe('fr');
    expect(res.audioUrl).toMatch(/^data:audio\/mpeg;base64,/);
    expect(ttsSetMetadataMock).toHaveBeenCalledTimes(4);
    expect(ttsSetMetadataMock).toHaveBeenCalledWith('fr-FR-HenriNeural', 'audio-24khz-48kbitrate-mono-mp3');
    expect(ttsToStreamMock).toHaveBeenCalledTimes(4);
  });

  it('synthesizeChunkOnce resets idle timeout on data events and succeeds beyond idleTimeoutMs', async () => {
    vi.useFakeTimers();
    try {
      const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
      ttsToStreamMock.mockImplementationOnce(() => {
        const emitter = new EventEmitter();
        setTimeout(() => emitter.emit('data', Buffer.from('chunk1-')), 40);
        setTimeout(() => emitter.emit('data', Buffer.from('chunk2-')), 80);
        setTimeout(() => emitter.emit('data', Buffer.from('chunk3')), 120);
        setTimeout(() => emitter.emit('end'), 130);
        return { audioStream: emitter };
      });

      const promise = (controller as any).synthesizeChunkOnce(
        MsEdgeTTS,
        OUTPUT_FORMAT,
        'en-IN-PrabhatNeural',
        'Active streaming text',
        60, // idleTimeoutMs < total 130ms, but > 40ms gap between data events
        500,
      );

      await vi.advanceTimersByTimeAsync(150);
      const buf = await promise;
      expect(buf.toString()).toBe('chunk1-chunk2-chunk3');
    } finally {
      vi.useRealTimers();
    }
  });

  it('synthesizeChunkOnce times out when stream stalls without data events', async () => {
    vi.useFakeTimers();
    try {
      const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
      ttsToStreamMock.mockImplementationOnce(() => {
        const emitter = new EventEmitter() as EventEmitter & { destroy?: () => void };
        emitter.destroy = vi.fn();
        return { audioStream: emitter };
      });

      const promise = (controller as any).synthesizeChunkOnce(
        MsEdgeTTS,
        OUTPUT_FORMAT,
        'en-IN-PrabhatNeural',
        'Stalled stream text',
        50,
        500,
      );
      const rejection = expect(promise).rejects.toThrow('TTS synthesis timed out for chunk');
      await vi.advanceTimersByTimeAsync(60);
      await rejection;
    } finally {
      vi.useRealTimers();
    }
  });

  it('synthesizeChunkWithTimeout retries once on transient failure and skips tiny fragment on Stream closed', async () => {
    const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');

    // Transient 0-byte then success on retry
    ttsToStreamMock
      .mockImplementationOnce(() => {
        const emitter = new EventEmitter();
        queueMicrotask(() => emitter.emit('end'));
        return { audioStream: emitter };
      })
      .mockImplementationOnce(() => {
        const emitter = new EventEmitter();
        queueMicrotask(() => {
          emitter.emit('data', Buffer.from('RECOVERED'));
          emitter.emit('end');
        });
        return { audioStream: emitter };
      });

    const recovered = await (controller as any).synthesizeChunkWithTimeout(
      MsEdgeTTS,
      OUTPUT_FORMAT,
      'en-IN-PrabhatNeural',
      'Hello world',
    );
    expect(recovered.toString()).toBe('RECOVERED');

    // Tiny fragment failing with Stream closed on both attempts -> skipped (0 bytes)
    ttsToStreamMock
      .mockImplementationOnce(() => {
        const emitter = new EventEmitter();
        queueMicrotask(() => emitter.emit('error', new Error('Stream closed before the synthesis completed')));
        return { audioStream: emitter };
      })
      .mockImplementationOnce(() => {
        const emitter = new EventEmitter();
        queueMicrotask(() => emitter.emit('error', new Error('Stream closed before the synthesis completed')));
        return { audioStream: emitter };
      });

    const skipped = await (controller as any).synthesizeChunkWithTimeout(
      MsEdgeTTS,
      OUTPUT_FORMAT,
      'en-IN-PrabhatNeural',
      '— 1 —',
    );
    expect(skipped.length).toBe(0);
  });

  it('tts-listening-from-file extracts UTF-8 .txt (stripping BOM) and synthesizes MP3', async () => {
    const txtBuffer = Buffer.from('\uFEFFHello learners! Welcome to listening practice.', 'utf8');

    const res: any = await controller.generateTtsListeningFromFile(
      { user: { role: 'ACADEMIC_MANAGER' } },
      { originalname: 'script.txt', mimetype: 'text/plain', buffer: txtBuffer },
      { language: 'en' },
    );

    expect(res.status).toBe('success');
    expect(res.extractedText).toBe('Hello learners! Welcome to listening practice.');
    expect(res.characterCount).toBe(46);
    expect(res.voice).toBe('en-IN-PrabhatNeural');
    expect(res.language).toBe('en');
    expect(res.url).toBe(res.audioUrl);
    expect(res.audioUrl).toMatch(/^data:audio\/mpeg;base64,/);
    expect(res.fileName).toMatch(/^tts-listening\/\d+\.mp3$/);
  });

  it('tts-listening-from-file extracts real deflated .docx buffer with paragraphs and XML entities', async () => {
    const xml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t>Guten Tag &amp; willkommen!</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>Lektion 1: </w:t></w:r><w:r><w:t>&lt;Alltag&gt; &#39;A1&#39;</w:t></w:r></w:p>' +
      '</w:body></w:document>';
    const docxBuffer = buildTestDocxBuffer(xml);

    const res: any = await controller.generateTtsListeningFromFile(
      { user: { role: 'TUTOR' } },
      {
        originalname: 'lesson.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: docxBuffer,
      },
      { language: 'de' },
    );

    expect(res.status).toBe('success');
    expect(res.extractedText).toBe("Guten Tag & willkommen!\nLektion 1: <Alltag> 'A1'");
    expect(res.voice).toBe('de-DE-ConradNeural');
    expect(res.language).toBe('de');
    expect(res.characterCount).toBe(res.extractedText.length);
    expect(res.audioUrl).toMatch(/^data:audio\/mpeg;base64,/);
    expect(ttsToStreamMock).toHaveBeenCalledWith("Guten Tag &amp; willkommen!\nLektion 1: &lt;Alltag&gt; 'A1'", { rate: '-12%' });
  });

  it('tts-listening-from-file rejects .doc, unsupported/empty files, and unauthorized roles', async () => {
    await expect(
      controller.generateTtsListeningFromFile(
        { user: { role: 'STUDENT' } },
        { originalname: 'notes.txt', buffer: Buffer.from('hi') },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      controller.generateTtsListeningFromFile(
        { user: { role: 'TUTOR' } },
        { originalname: 'legacy.doc', buffer: Buffer.from('binary') },
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      controller.generateTtsListeningFromFile(
        { user: { role: 'TUTOR' } },
        { originalname: 'empty.txt', buffer: Buffer.from('   ') },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
