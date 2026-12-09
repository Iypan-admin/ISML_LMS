import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';

const RUN_LIVE_E2E = process.env.RUN_LIVE_E2E === 'true';

(RUN_LIVE_E2E ? describe : describe.skip)('Portals Live PostgreSQL E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const suffix = Date.now().toString(36);
  const tenantAId = `e2e-tenant-a-${suffix}`;
  const tenantBId = `e2e-tenant-b-${suffix}`;
  const superAdminTokenPayload = {
    sub: `e2e-sa-${suffix}`,
    email: `e2e-sa-${suffix}@test.local`,
    role: 'SUPER_ADMIN',
  };
  const campusAdminATokenPayload = {
    sub: `e2e-ca-${suffix}`,
    email: `e2e-ca-${suffix}@test.local`,
    role: 'COLLEGE_ADMIN',
    tenantId: tenantAId,
    campusId: tenantAId,
  };

  let superAdminToken = '';
  let campusAdminAToken = '';
  let createdCourseId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    superAdminToken = jwtService.sign(superAdminTokenPayload);
    campusAdminAToken = jwtService.sign(campusAdminATokenPayload);

    await prisma.institutions.createMany({
      data: [
        { id: tenantAId, name: `[E2E-TEST] Campus A ${suffix}`, displayName: `[E2E-TEST] Campus A ${suffix}`, code: `E2EA-${suffix}`, slug: `e2ea-${suffix}`, email: `e2ea-${suffix}@test.local`, phone: '9000000001' },
        { id: tenantBId, name: `[E2E-TEST] Campus B ${suffix}`, displayName: `[E2E-TEST] Campus B ${suffix}`, code: `E2EB-${suffix}`, slug: `e2eb-${suffix}`, email: `e2eb-${suffix}@test.local`, phone: '9000000002' },
      ],
      skipDuplicates: true,
    });
  });

  afterAll(async () => {
    if (prisma) {
      if (createdCourseId) {
        await prisma.approvalRequests.deleteMany({ where: { entityId: createdCourseId } }).catch(() => {});
        await prisma.courses.deleteMany({ where: { id: createdCourseId } }).catch(() => {});
      }
      await prisma.institutions.deleteMany({ where: { id: { in: [tenantAId, tenantBId] } } }).catch(() => {});
    }
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated GET /api/portals/batches with 401', async () => {
    await request(app.getHttpServer()).get('/api/portals/batches').expect(401);
  });

  it('enforces tenant isolation on GET /api/portals/courses for campus admin', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/portals/courses?collegeId=${tenantBId}`)
      .set('Authorization', `Bearer ${campusAdminAToken}`)
      .expect(200);

    const rows = Array.isArray(res.body?.data) ? res.body.data : [];
    const leaked = rows.some((c: any) => c.collegeId === tenantBId);
    expect(leaked).toBe(false);
  });

  it('persists course and approval in PostgreSQL and allows Super Admin rejection', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/portals/courses')
      .set('Authorization', `Bearer ${campusAdminAToken}`)
      .send({
        name: `[E2E-TEST] Course ${suffix}`,
        code: `E2E-CRS-${suffix}`,
        collegeId: tenantAId,
        durationDays: 45,
      })
      .expect(201);

    createdCourseId = createRes.body?.data?.id;
    expect(createdCourseId).toBeTruthy();

    const approvalsRes = await request(app.getHttpServer())
      .get('/api/portals/approvals?status=PENDING')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    const approval = (approvalsRes.body?.data || []).find((a: any) => a.entityId === createdCourseId);
    expect(approval).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/api/portals/approvals/${approval.id}/action`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ action: 'REJECT', reason: 'E2E verification' })
      .expect(201);

    const rejectedRes = await request(app.getHttpServer())
      .get('/api/portals/approvals?status=REJECTED')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const rejectedApproval = (rejectedRes.body?.data || []).find((a: any) => a.id === approval.id);
    expect(rejectedApproval?.currentStatus).toBe('REJECTED');
  }, 20000);
});
