import { Controller, Get, Post, Put, Patch, Delete, Body, Param, Query, Sse, MessageEvent, Res, BadRequestException, ForbiddenException, InternalServerErrorException, NotFoundException, ServiceUnavailableException, UseGuards, UseInterceptors, UploadedFile, Req, Optional, Headers } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as zlib from 'zlib';
import { randomUUID, randomBytes, createHmac, createHash, timingSafeEqual } from 'crypto';
import * as bcrypt from 'bcrypt';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { PrismaService } from '../prisma/prisma.service';
import { LiveClassesController } from '../live-classes/live-classes.controller';
import { BackendCacheService } from '../cache/backend-cache.service';
import { BulkNotificationQueueService, DispatchRecipient } from '../notifications/bulk-queue.service';
import { DurableEmailQueueService } from '../notifications/durable-email-queue.service';
import { EmailNotificationService } from '../notifications/email-notification.service';
import { Subject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Response } from 'express';
import { RealtimeEventBusService } from '../common/realtime-event-bus.service';
import { ResilienceService, fetchWithTimeout } from '../common/resilience.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { RedisService } from '../common/redis.service';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { AiFinOpsService } from '../ai/ai-finops.service';
import { RagService } from '../rag/rag.service';

@Controller('api/portals')
export class PortalsDataController {
  private static eventBus: RealtimeEventBusService | null = null;
  private static ttsAudioCache = new Map<
    string,
    { audioUrl: string; url: string; fileName: string; voice: string; language: string; characterCount: number }
  >();

  constructor(
    private prisma: PrismaService,
    @Optional() private readonly resilience?: ResilienceService,
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() eventBus?: RealtimeEventBusService,
    @Optional() redisService?: RedisService,
    @Optional() private readonly aiGateway?: AiGatewayService,
    @Optional() private readonly aiFinOps?: AiFinOpsService,
    @Optional() private readonly ragService?: RagService,
  ) {
    if (eventBus) {
      PortalsDataController.eventBus = eventBus;
    }
    if (redisService) {
      BackendCacheService.attachRedis(redisService);
    }
  }

  private getRequiredFrontendUrl(): string {
    const url = (process.env.FRONTEND_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
    if (!url) {
      throw new ServiceUnavailableException('FRONTEND_URL or NEXT_PUBLIC_APP_URL must be configured.');
    }
    return url;
  }

  private getLoginUrl(): string {
    const base = this.getRequiredFrontendUrl();
    return base.endsWith('/login') ? base : `${base}/login`;
  }



  public static broadcastEvent(type: string, payload?: any) {
    if (!PortalsDataController.eventBus) {
      PortalsDataController.eventBus = new RealtimeEventBusService();
    }
    PortalsDataController.eventBus.publish(type, payload);
  }

  // 1. Super Admin & Academic Approvals
  @UseGuards(JwtAuthGuard)
  @Get('approvals')
  async getApprovals(@Req() req: any, @Query('status') status?: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view approvals.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const where: any = {};
      if (status && status !== 'ALL') where.currentStatus = status;
      if (!isGlobalRole) where.institutionId = jwtTenantId;

      // 1. Get explicitly logged approvalRequests from DB
      const dbApprovals = await this.prisma.approvalRequests.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });

      const result: any[] = [...dbApprovals];

      return { status: 'success', total: result.length, data: result };
    } catch {
      throw new ServiceUnavailableException('Unable to load approvals.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('approvals/submit')
  async submitApproval(@Req() req: any, @Body() payload: any) {
    const tenantId = await this.resolveTenantForWrite(
      req,
      payload?.institutionId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'],
    );
    const requesterId = req.user?.sub || 'UNKNOWN';
    const nodeCrypto = require('crypto');
    const newApproval = {
      id: payload?.id || `appr-${nodeCrypto.randomUUID().slice(0, 8)}`,
      requestType: payload?.requestType || 'COURSE_CREATION',
      title: payload?.title || payload?.entityName || 'Master Approval Request',
      description: payload?.description || 'Submitted from Academic Management Desk',
      entityType: payload?.entityType || 'COURSE',
      entityId: payload?.entityId || `ent-${nodeCrypto.randomUUID().slice(0, 6)}`,
      requestedByUserId: requesterId,
      priority: payload?.priority || payload?.urgency || 'NORMAL',
      institutionId: tenantId,
      currentStatus: 'PENDING',
      createdAt: new Date().toISOString(),
      submittedPayload: payload,
    };

    try {
      await this.prisma.approvalRequests.create({
        data: {
          id: newApproval.id,
          requestType: newApproval.requestType,
          title: newApproval.title,
          description: newApproval.description,
          entityType: newApproval.entityType,
          entityId: newApproval.entityId,
          requestedByUserId: newApproval.requestedByUserId,
          priority: newApproval.priority,
          institutionId: newApproval.institutionId,
          currentStatus: 'PENDING',
          submittedPayload: payload,
        },
      });
    } catch {
      throw new ServiceUnavailableException('Unable to submit approval request.');
    }

    PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', newApproval);

    return { status: 'success', message: 'Approval request recorded and broadcasted to Super Admin Dashboard', data: newApproval };
  }

  @UseGuards(JwtAuthGuard)
  @Post('approvals/:id/approve')
  async approveRequest(@Req() req: any, @Param('id') id: string, @Body() body?: { remarks?: string }) {
    return this.reviewApproval(req, id, { action: 'APPROVED', remarks: body?.remarks });
  }

  @UseGuards(JwtAuthGuard)
  @Post('approvals/:id/action')
  async reviewApproval(@Req() req: any, @Param('id') id: string, @Body() body: { action: any; remarks?: string }) {
    const userRole = (req.user?.role || '').toUpperCase();
    if (!['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole)) {
      throw new ForbiddenException('Only super administrators or academic managers can review approval requests.');
    }
    let item: any = null;
    try {
      item = await this.prisma.approvalRequests.findUnique({ where: { id } });
    } catch {
      throw new ServiceUnavailableException('Unable to load approval request.');
    }
    if (!item) {
      throw new NotFoundException('Approval request not found.');
    }
    if (
      userRole === 'ACADEMIC_MANAGER' &&
      item.entityType !== 'RETAIL_STUDENT' &&
      (item.requestType as string) !== 'RETAIL_STUDENT'
    ) {
      throw new ForbiddenException('Academic managers can only review retail student approval requests.');
    }

    const rawAction = String(body?.action || '').toUpperCase();
    const normalizedStatus =
      rawAction.startsWith('APPROV')
        ? 'APPROVED'
        : rawAction.startsWith('REJECT')
          ? 'REJECTED'
          : rawAction;

    if (item.currentStatus === normalizedStatus && (normalizedStatus === 'APPROVED' || normalizedStatus === 'REJECTED')) {
      return { status: 'success', message: `Request already ${normalizedStatus.toLowerCase()}`, alreadyProcessed: true, data: item };
    }

    // Update approval status first / atomically before triggering side effects
    try {
      await this.prisma.approvalRequests.update({
        where: { id },
        data: {
          currentStatus: normalizedStatus as any,
          reviewerRemarks: body?.remarks,
          reviewedAt: new Date(),
        },
      });
    } catch {
      throw new ServiceUnavailableException('Unable to update approval status.');
    }

    if (item) {
      item.currentStatus = normalizedStatus;
      item.reviewerRemarks = body.remarks;
      item.reviewedAt = new Date().toISOString();

      // Dispatch queued welcome emails only after Super Admin approves
      if (normalizedStatus === 'APPROVED' && Array.isArray(item.submittedPayload?.pendingEmails)) {
        const loginUrl = this.getLoginUrl();
        item.submittedPayload.pendingEmails.forEach((em: any) => {
          PortalsDataController.enqueueAdmissionEmails({ ...em, loginUrl });
        });
      }

      // If this was a RETAIL_STUDENT approval, activate user, enroll in batch, and send credentials email
      if (normalizedStatus === 'APPROVED' && (item.entityType === 'RETAIL_STUDENT' || (item.requestType as string) === 'RETAIL_STUDENT')) {
        const payload: any = item.submittedPayload || {};
        const studentUserId = payload.userId || item.entityId;
        const tenantId = item.tenantId || item.institutionId || payload.tenantId;

        if (studentUserId) {
          await this.prisma.users.update({
            where: { id: studentUserId },
            data: { status: 'ACTIVE' },
          }).catch(() => null);

          if (payload.batchId && tenantId) {
            const existingEnrollment = await this.prisma.studentBatchEnrollments.findFirst({
              where: { studentUserId, batchId: payload.batchId },
            }).catch(() => null);

            if (!existingEnrollment) {
              await this.prisma.studentBatchEnrollments.create({
                data: {
                  tenantId,
                  studentUserId,
                  batchId: payload.batchId,
                  enrollmentNumber: `RET-${Date.now().toString().slice(-6)}-${randomBytes(2).toString('hex').toUpperCase()}`,
                  status: 'ACTIVE',
                  validityExpiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
                },
              }).catch(() => null);
            }
          }

          if (payload.email) {
            let loginUrl = process.env.FRONTEND_URL
              ? `${process.env.FRONTEND_URL.replace(/\/$/, '')}/login`
              : 'http://localhost:3000/login';
            try {
              loginUrl = this.getLoginUrl();
            } catch {
              // Fallback to default loginUrl when FRONTEND_URL is not set
            }
            PortalsDataController.enqueueAdmissionEmails({
              studentName: `${payload.firstName || ''} ${payload.lastName || ''}`.trim() || 'Student',
              studentEmail: payload.email,
              studentPassword: payload.plainPassword || 'Use your registered password',
              loginUrl,
            });
          }
        }
      }

      // If this was a COLLEGE_ONBOARDING / INSTITUTION_CREATION approval, activate or create institution
      if (item.requestType === 'INSTITUTION_CREATION' || item.entityType === 'INSTITUTION' || item.entityType === 'COLLEGE') {
        const payload = item.submittedPayload || {};
        if (body.action === 'APPROVED') {
          const code = (payload.code || `INST-${Date.now().toString().slice(-4)}`).toUpperCase();
          const slug = payload.slug || payload.name?.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `inst-${Date.now()}`;
          const isSchool = payload.type === 'SCHOOL' || code.includes('DPS') || code.includes('SCH');

          try {
            let existing = await this.prisma.institutions.findUnique({ where: { code } }).catch(() => null);
            if (!existing) {
              existing = await this.prisma.institutions.create({
                data: {
                  code,
                  slug,
                  name: payload.name || payload.institutionName,
                  displayName: payload.displayName || payload.name || payload.institutionName,
                  email: payload.email || payload.contactEmail || null,
                  phone: payload.phone || payload.contactPhone || null,
                  website: payload.website,
                  status: 'ACTIVE',
                },
              }).catch(() => null);
            } else {
              await this.prisma.institutions.update({
                where: { id: existing.id },
                data: { status: 'ACTIVE' },
              }).catch(() => null);
            }

            // Provision Administrator User if not present
            if (existing) {
              const adminEmail = (payload.adminEmail || payload.contactEmail || `admin@${code.toLowerCase()}.isml.edu`).toLowerCase();
              const adminName = payload.adminName || (isSchool ? `${existing.name} Principal` : `${existing.name} Admin`);
              const defaultPassword = payload.adminPassword || `${code.replace(/[^A-Z0-9]/g, '')}@2026!`;

              const userExists = await this.prisma.users.findFirst({
                where: { tenantId: existing.id, email: adminEmail },
              }).catch(() => null);

              if (!userExists) {
                const nameParts = adminName.trim().split(' ');
                await this.prisma.users.create({
                  data: {
                    tenantId: existing.id,
                    email: adminEmail,
                    phone: payload.adminMobile || payload.contactPhone || null,
                    firstName: nameParts[0] || 'Campus',
                    lastName: nameParts.slice(1).join(' ') || (isSchool ? 'School Admin' : 'College Admin'),
                    userType: 'STAFF',
                    status: 'ACTIVE',
                    isSuperAdmin: false,
                    passwordHash: await bcrypt.hash(defaultPassword, 10),
                  },
                }).catch(() => null);
              }

              // Dispatch official Institutional Credentials email via Resend
              try {
                const instEmailData = EmailNotificationService.generateInstitutionAdminCredentialsEmail({
                  adminName,
                  institutionName: existing.name || payload.name,
                  institutionType: isSchool ? 'SCHOOL' : 'COLLEGE',
                  username: adminEmail,
                  password: defaultPassword,
                  loginUrl: `${this.getLoginUrl()}`,
                });
                EmailNotificationService.sendEmail({
                  to: adminEmail,
                  subject: instEmailData.subject,
                  html: instEmailData.html,
                  text: instEmailData.text,
                }).then((mailRes) => {
                  if (mailRes.success) {
                    console.log(`[RESEND EMAIL SUCCESS] Institution Admin credentials dispatched to ${adminEmail}`);
                  }
                });
              } catch (e: any) {
                console.error('[INSTITUTION EMAIL ERROR]', e.message);
              }
            }
          } catch { }
        }
      }

      // If this was a STUDENT_ADMISSION / REGISTRATION approval, mark application and student user as ACTIVE / ENROLLED
      if (item.requestType === 'STUDENT_ADMISSION' || item.entityType === 'STUDENT' || item.entityType === 'ADMISSION') {
        const payload = item.submittedPayload || {};
        const appNo = payload.applicationNumber || item.entityId;
        const batchRef = payload.batchRef;
        try {
          if (appNo) {
            await this.prisma.admissionApplications.updateMany({
              where: { applicationNumber: appNo },
              data: {
                currentStatus: body.action === 'APPROVED' ? 'ENROLLED' : body.action === 'REJECTED' ? 'REJECTED' : 'SUBMITTED',
              },
            }).catch(() => null);

            if (body.action === 'APPROVED') {
              const adm = await this.prisma.admissionApplications.findFirst({ where: { applicationNumber: appNo } });
              if (adm?.createdStudentId) {
                // Activate Student User and rotate temporary activation secret on approval
                const { randomBytes } = require('crypto');
                const studentTempPass = randomBytes(9).toString('base64url');
                await this.prisma.users.update({
                  where: { id: adm.createdStudentId },
                  data: {
                    status: 'ACTIVE',
                    passwordHash: await bcrypt.hash(studentTempPass, 10),
                  },
                });

                // Find and activate linked Parent User
                const parentLink = await this.prisma.parentStudentLinks.findFirst({
                  where: { studentUserId: adm.createdStudentId },
                });

                const parentTempPass = randomBytes(9).toString('base64url');
                if (parentLink?.parentUserId) {
                  await this.prisma.users.update({
                    where: { id: parentLink.parentUserId },
                    data: {
                      status: 'ACTIVE',
                      passwordHash: await bcrypt.hash(parentTempPass, 10),
                    },
                  });
                }

                // Dispatch Realtime Credentials Delivery Notification & Event (without exposing passwords in SSE/logs)
                const stuCreds = {
                  username: payload.email,
                  password: studentTempPass,
                };
                const parCreds = {
                  username: payload.parentEmail || `parent.${payload.email}`,
                  password: parentTempPass,
                };

                const deliveryPayload = {
                  type: 'CREDENTIALS_DISPATCHED',
                  applicationNumber: appNo,
                  student: {
                    id: adm.createdStudentId,
                    name: payload.fullName || `${adm.firstName} ${adm.lastName}`,
                    email: stuCreds.username,
                    loginUrl: `${this.getLoginUrl()}`,
                    dispatchedVia: ['EMAIL'],
                    dispatchedAt: new Date().toISOString(),
                  },
                  parent: {
                    id: parentLink?.parentUserId,
                    name: payload.parentName || 'Parent / Guardian',
                    email: parCreds.username,
                    loginUrl: `${this.getLoginUrl()}`,
                    dispatchedVia: ['EMAIL'],
                    dispatchedAt: new Date().toISOString(),
                  },
                };

                item.credentialsDispatched = deliveryPayload;
                PortalsDataController.broadcastEvent('CREDENTIALS_DISPATCHED', deliveryPayload);
                console.log(`[CREDENTIALS DISPATCHED] Approved admission credentials dispatched for Student ${adm.createdStudentId}`);

                // Send live email via Resend API to Student
                try {
                  const studentMail = EmailNotificationService.generateStudentCredentialsEmail({
                    studentName: payload.fullName || `${adm.firstName} ${adm.lastName}`,
                    username: stuCreds.username,
                    password: stuCreds.password,
                    loginUrl: `${this.getLoginUrl()}`,
                    courseName: payload.courseName,
                    batchName: payload.batchName,
                    collegeName: payload.collegeName,
                  });
                  EmailNotificationService.sendEmail({
                    to: stuCreds.username,
                    subject: studentMail.subject,
                    html: studentMail.html,
                    text: studentMail.text,
                  }).then((res) => {
                    if (res.success) {
                      console.log(`[RESEND EMAIL SUCCESS] Student credentials sent to ${stuCreds.username} (ID: ${res.id})`);
                    } else {
                      console.warn(`[RESEND EMAIL NOTICE] ${res.error}`);
                    }
                  });
                } catch (emailErr: any) {
                  console.error('[EMAIL DISPATCH ERROR]', emailErr?.message);
                }

                // Send live email via Resend API to Parent
                try {
                  const parentMail = EmailNotificationService.generateParentCredentialsEmail({
                    parentName: payload.parentName || 'Parent / Guardian',
                    studentName: payload.fullName || `${adm.firstName} ${adm.lastName}`,
                    username: parCreds.username,
                    password: parCreds.password,
                    loginUrl: `${this.getLoginUrl()}`,
                  });
                  EmailNotificationService.sendEmail({
                    to: parCreds.username,
                    subject: parentMail.subject,
                    html: parentMail.html,
                    text: parentMail.text,
                  }).then((res) => {
                    if (res.success) {
                      console.log(`[RESEND EMAIL SUCCESS] Parent credentials sent to ${parCreds.username} (ID: ${res.id})`);
                    }
                  });
                } catch (pEmailErr: any) {
                  console.error('[PARENT EMAIL DISPATCH ERROR]', pEmailErr?.message);
                }
              }
            }
          }

          // If this was a batch approval, approve all students and linked parents in that batch
          if (batchRef && Array.isArray(payload.roster)) {
            const studentIds = payload.roster.map((r: any) => r.id).filter(Boolean);
            const parentIds = payload.roster.map((r: any) => r.parentId).filter(Boolean);

            if (studentIds.length > 0) {
              await this.prisma.users.updateMany({
                where: { id: { in: studentIds } },
                data: { status: body.action === 'APPROVED' ? 'ACTIVE' : 'INACTIVE' },
              }).catch(() => null);

              if (parentIds.length > 0) {
                await this.prisma.users.updateMany({
                  where: { id: { in: parentIds } },
                  data: { status: body.action === 'APPROVED' ? 'ACTIVE' : 'INACTIVE' },
                }).catch(() => null);
              }

              await this.prisma.admissionApplications.updateMany({
                where: { createdStudentId: { in: studentIds } },
                data: { currentStatus: body.action === 'APPROVED' ? 'ENROLLED' : 'REJECTED' },
              }).catch(() => null);

              if (body.action === 'APPROVED') {
                // Collect student & parent recipients for high-volume queue
                const recipientsList: DispatchRecipient[] = [];
                payload.roster.forEach((r: any) => {
                  if (r.studentCredentials?.username) {
                    recipientsList.push({
                      recipientType: 'STUDENT',
                      name: r.name,
                      email: r.studentCredentials.username,
                      username: r.studentCredentials.username,
                      password: r.studentCredentials.password,
                      loginUrl: `${this.getLoginUrl()}`,
                    });
                  }
                  if (r.parentCredentials?.username) {
                    recipientsList.push({
                      recipientType: 'PARENT',
                      name: r.parentCredentials.parentName || `Parent of ${r.name}`,
                      email: r.parentCredentials.username,
                      username: r.parentCredentials.username,
                      password: r.parentCredentials.password,
                      loginUrl: `${this.getLoginUrl()}`,
                    });
                  }
                });

                // Enqueue via BulkNotificationQueueService (rate-limited in chunks with ms delay)
                const queueTenantId = item?.institutionId || req.user?.campusId || req.user?.tenantId || undefined;
                const queueTask = BulkNotificationQueueService.enqueueBatch(batchRef, recipientsList, queueTenantId);

                const batchDelivery = {
                  type: 'BATCH_CREDENTIALS_DISPATCHED',
                  batchRef,
                  queueTaskId: queueTask.id,
                  totalDispatched: studentIds.length,
                  totalNotifications: recipientsList.length,
                  status: 'QUEUED_AND_PROCESSING',
                  dispatchedAt: new Date().toISOString(),
                  students: payload.roster.map((r: any) => ({
                    name: r.name,
                    email: r.email,
                    studentCredentials: r.studentCredentials,
                    parentCredentials: r.parentCredentials,
                  })),
                };
                item.credentialsDispatched = batchDelivery;
                PortalsDataController.broadcastEvent('BATCH_CREDENTIALS_DISPATCHED', batchDelivery);
                console.log(`[BATCH CREDENTIALS DISPATCHED] Auto credentials queued (${recipientsList.length} total messages) for Batch ${batchRef} with rate-limited chunking`);
              }
            }
          }
          BackendCacheService.invalidate('admissions');
        } catch { }
      }

      // Check Queue Task Status endpoint
      // Allows UI to poll or inspect high-volume dispatch status

      // If this was a COURSE_CREATION approval, activate the course
      if (item.requestType === 'COURSE_CREATION' || item.entityType === 'COURSE') {
        const targetCourseId = item.entityId || item.submittedPayload?.courseId;
        const targetCode = item.submittedPayload?.courseCode || (item.title?.match(/:\s*([A-Za-z0-9_-]+)/)?.[1]);

        const isApprove = String(body?.action || '').toUpperCase().startsWith('APPROV');
        const isReject = String(body?.action || '').toUpperCase().startsWith('REJECT');

        try {
          const nextStatus = isApprove ? 'PUBLISHED' : isReject ? 'ARCHIVED' : 'DRAFT';
          const whereClause: any[] = [];
          if (targetCourseId) whereClause.push({ id: targetCourseId });
          if (targetCode) whereClause.push({ code: targetCode });

          if (whereClause.length > 0) {
            await this.prisma.courses.updateMany({
              where: { OR: whereClause },
              data: { status: nextStatus, isActive: isApprove },
            });
          }
        } catch { }
      }

      // If this was a BATCH_CREATION approval, activate the batch
      if (item.requestType === 'BATCH_CREATION' || item.entityType === 'BATCH') {
        const targetBatchId = item.entityId || item.submittedPayload?.batchId;
        const targetBatchName = item.submittedPayload?.batchName || (item.title?.match(/:\s*(.+)$/)?.[1]?.trim());



        try {
          const nextBatchStatus: any = body.action === 'APPROVED' ? 'ONGOING' : body.action === 'REJECTED' ? 'CANCELLED' : 'UPCOMING';
          const whereClause: any[] = [];
          if (targetBatchId) whereClause.push({ id: targetBatchId });
          if (targetBatchName) whereClause.push({ name: targetBatchName });

          if (whereClause.length > 0) {
            await this.prisma.batches.updateMany({
              where: { OR: whereClause },
              data: { status: nextBatchStatus },
            });
          }
        } catch { }
      }
      // If this was a TUTOR_ONBOARDING / FACULTY approval, activate tutor and dispatch credentials
      if (item.requestType === 'TUTOR_ONBOARDING' || item.entityType === 'TUTOR' || item.entityType === 'FACULTY') {
        const payload = item.submittedPayload || {};
        const tutorId = item.entityId || payload.id;
        const tutorEmail = payload.email || item.title?.match(/<([^>]+)>/)?.[1];
        const rawPass = payload.temporaryPassword || payload.password || randomBytes(12).toString('base64url');

        try {
          if (tutorId || tutorEmail) {
            const whereClause: any[] = [];
            if (tutorId) whereClause.push({ id: tutorId });
            if (tutorEmail) whereClause.push({ email: tutorEmail.toLowerCase() });

            const nextStatus = normalizedStatus === 'APPROVED' ? 'ACTIVE' : normalizedStatus === 'REJECTED' ? 'INACTIVE' : 'PENDING';
            const updateData: any = { status: nextStatus };
            if (normalizedStatus === 'APPROVED') {
              updateData.passwordHash = await bcrypt.hash(rawPass, 10);
            }

            await this.prisma.users.updateMany({
              where: { OR: whereClause },
              data: updateData,
            });

            if (normalizedStatus === 'APPROVED') {
              const tutorCreds = {
                username: tutorEmail,
                password: rawPass,
                loginUrl: `${this.getLoginUrl()}`,
                portalRoute: '/tutor/dashboard',
                name: payload.name || 'Tutor Faculty',
              };

              const deliveryPayload = {
                type: 'TUTOR_CREDENTIALS_DISPATCHED',
                tutorId,
                name: tutorCreds.name,
                email: tutorCreds.username,
                loginUrl: tutorCreds.loginUrl,
                portalRoute: tutorCreds.portalRoute,
                dispatchedVia: ['EMAIL'],
                dispatchedAt: new Date().toISOString(),
              };

              item.credentialsDispatched = deliveryPayload;
              PortalsDataController.broadcastEvent('TUTOR_CREDENTIALS_DISPATCHED', deliveryPayload);
              console.log(`[TUTOR CREDENTIALS DISPATCHED] Approved tutor ${tutorId} notified.`);

              // Send live email via Resend API to Tutor
              try {
                const tutorMail = EmailNotificationService.generateTutorCredentialsEmail({
                  tutorName: tutorCreds.name,
                  username: tutorCreds.username,
                  password: tutorCreds.password,
                  loginUrl: `${this.getLoginUrl()}`,
                  department: payload.department,
                  designation: payload.designation,
                });
                EmailNotificationService.sendEmail({
                  to: tutorCreds.username,
                  subject: tutorMail.subject,
                  html: tutorMail.html,
                  text: tutorMail.text,
                }).then((res) => {
                  if (res.success) {
                    console.log(`[RESEND EMAIL SUCCESS] Tutor credentials sent to ${tutorCreds.username} (ID: ${res.id})`);
                  } else {
                    console.warn(`[RESEND EMAIL NOTICE] ${res.error}`);
                  }
                });
              } catch (emailErr: any) {
                console.error('[TUTOR EMAIL DISPATCH ERROR]', emailErr?.message);
              }
            }
          }
        } catch (tutorErr: any) {
          console.error('Error activating tutor user upon approval:', tutorErr?.message);
        }
      }
    }

    PortalsDataController.broadcastEvent('APPROVAL_REVIEWED', { id, action: body.action, item });
    PortalsDataController.broadcastEvent('COURSES_UPDATED');
    PortalsDataController.broadcastEvent('BATCHES_UPDATED');
    PortalsDataController.broadcastEvent('LIVE_CLASSES_UPDATED');

    return { status: 'success', message: `Request ${body.action} successfully`, data: item };
  }

  // Queue Progress Tracking Endpoint for Bulk Dispatches (10k to 100k+ students)
  @UseGuards(JwtAuthGuard)
  @Get('queue/tasks')
  getQueueTasks(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view queue tasks.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'SALES'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }
    return {
      status: 'success',
      data: BulkNotificationQueueService.getAllTasks(isGlobalRole ? undefined : jwtTenantId),
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get('queue/tasks/:id')
  getQueueTaskStatus(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view queue task status.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'SALES'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }
    const task = BulkNotificationQueueService.getTaskStatus(id);
    if (!task) throw new NotFoundException('Task not found.');
    if (!isGlobalRole && task.tenantId !== jwtTenantId) {
      throw new ForbiddenException('Cannot access queue task for another tenant.');
    }
    return { status: 'success', data: task };
  }

  @UseGuards(JwtAuthGuard)
  @Post('approvals/:id/delete')
  async deleteApproval(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    if (!['SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole)) {
      throw new ForbiddenException('Only super administrators can delete approval requests.');
    }
    const item = await this.prisma.approvalRequests.findUnique({ where: { id } }).catch((err) => {
      throw new ServiceUnavailableException('Unable to look up approval request.');
    });
    if (!item) {
      throw new NotFoundException('Approval request not found.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && item.institutionId && item.institutionId !== jwtTenantId) {
      throw new ForbiddenException('Cannot delete approval request for another tenant.');
    }

    const targetEntityId = item.entityId || undefined;
    try {
      await this.prisma.$transaction(async (tx: any) => {
        await tx.approvalRequests.deleteMany({ where: { id } });

        if (item.entityType === 'COURSE' && targetEntityId) {
          await tx.batches.deleteMany({ where: { courseId: targetEntityId } });
          await tx.courses.deleteMany({ where: { id: targetEntityId } });
        } else if (item.entityType === 'BATCH' && targetEntityId) {
          await tx.batches.deleteMany({ where: { id: targetEntityId } });
        } else if (item.entityType === 'LIVE_CLASS' && targetEntityId) {
          await tx.liveClasses.deleteMany({ where: { id: targetEntityId } });
        }
      });
    } catch {
      throw new ServiceUnavailableException('Unable to delete approval request and associated records.');
    }

    return { status: 'success', message: `Approval request ${id} and associated records removed permanently.` };
  }

  // 2. Executive Dashboard Metrics (Direct from Supabase PostgreSQL)
  @UseGuards(JwtAuthGuard)
  @Get('executive-metrics')
  async getExecutiveMetrics(@Req() req: any, @Query('institutionId') institutionId?: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view executive metrics.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    const effectiveTenantId = isGlobalRole
      ? (institutionId && institutionId !== 'ALL' ? institutionId : undefined)
      : jwtTenantId;

    try {
      const tenantFilter = effectiveTenantId ? { tenantId: effectiveTenantId } : {};
      const [
        instCount,
        courseCount,
        pendingApprovalsCount,
        realStudentsCount,
        realTutorsCount,
        batchesCount,
        parentsCount,
      ] = await Promise.all([
        this.prisma.institutions.count(effectiveTenantId ? { where: { id: effectiveTenantId } } : undefined),
        this.prisma.courses.count({ where: { ...(tenantFilter || {}), status: 'PUBLISHED' } }),
        this.prisma.approvalRequests.count({
          where: {
            currentStatus: 'PENDING',
            ...(effectiveTenantId ? { institutionId: effectiveTenantId } : {}),
          },
        }),
        this.prisma.users.count({
          where: {
            ...tenantFilter,
            OR: [
              { userType: 'STUDENT' },
              { userType: 'LEARNER' as any },
            ],
          },
        }),
        this.prisma.users.count({
          where: {
            ...tenantFilter,
            OR: [
              { userType: 'TUTOR' },
              { userType: 'FACULTY' as any },
            ],
          },
        }),
        this.prisma.batches.count({ where: tenantFilter }),
        this.prisma.users.count({
          where: {
            ...(tenantFilter || {}),
            userType: 'PARENT',
          },
        }),
      ]);

      return {
        status: 'success',
        data: {
          totalStudents: realStudentsCount,
          totalFaculty: realTutorsCount,
          totalParents: parentsCount,
          activeCourses: courseCount,
          activeBatches: batchesCount,
          pendingApprovals: pendingApprovalsCount,
          registeredInstitutions: instCount,
        },
      };
    } catch {
      throw new ServiceUnavailableException('Unable to load executive metrics.');
    }
  }

  // 3. Campuses / Institutions (Multi-Tenant) - Direct Supabase Database
  @UseGuards(JwtAuthGuard)
  @Get('institutions')
  async getInstitutions(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view institutions.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    const cacheKey = `institutions_list:${userRole}:${isGlobalRole ? 'global' : jwtTenantId || 'none'}`;
    try {
      return await BackendCacheService.getOrFetch(cacheKey, async () => {
        const dbInstitutions = await this.prisma.institutions.findMany({
          where: {
            status: 'ACTIVE',
            ...(!isGlobalRole ? { id: jwtTenantId } : {}),
          },
          orderBy: { name: 'asc' },
        });
        return { status: 'success', total: dbInstitutions.length, data: dbInstitutions };
      });
    } catch {
      throw new ServiceUnavailableException('Unable to load institutions.');
    }
  }

  private parsePagination(page?: string, limit?: string, cursor?: string) {
    const parsedLimit = limit !== undefined ? Number(limit) : 20;
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || !Number.isInteger(parsedLimit)) {
      throw new BadRequestException('Invalid limit parameter. Must be a positive integer.');
    }
    const safeLimit = Math.min(parsedLimit, 10000);

    const parsedPage = page !== undefined ? Number(page) : 1;
    if (!Number.isFinite(parsedPage) || parsedPage < 1 || !Number.isInteger(parsedPage)) {
      throw new BadRequestException('Invalid page parameter. Must be a positive integer.');
    }

    const safeCursor = cursor && cursor.trim().length > 0 ? cursor.trim() : undefined;
    if (safeCursor && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(safeCursor)) {
      throw new BadRequestException('Invalid cursor parameter. Must be a valid UUID.');
    }
    return {
      limit: safeLimit,
      page: parsedPage,
      cursor: safeCursor,
      skip: safeCursor ? 1 : (parsedPage - 1) * safeLimit,
    };
  }

  // 3. Courses Master (Curriculum Engine - Direct Supabase PostgreSQL with Fast SWR Cache)
  @UseGuards(JwtAuthGuard)
  @Get('courses')
  async getCourses(
    @Req() req: any,
    @Query('collegeId') collegeId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedCoursesRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedCoursesRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view courses.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }
    const effectiveTenantId = isGlobalRole
      ? (collegeId && collegeId !== 'ALL' ? collegeId : undefined)
      : jwtTenantId;

    const pg = this.parsePagination(page, limit, cursor);
    try {
      const where: any = {
        ...(effectiveTenantId ? { tenantId: effectiveTenantId } : {}),
        ...(userRole === 'STUDENT' ? { status: 'PUBLISHED' } : {}),
      };
      const [dbData, total] = await Promise.all([
        this.prisma.courses.findMany({
          where,
          include: { language: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: pg.limit + 1,
          skip: pg.skip,
          ...(pg.cursor ? { cursor: { id: pg.cursor } } : {}),
        }),
        this.prisma.courses.count({ where }),
      ]);

      const hasMore = dbData.length > pg.limit;
      const sliced = hasMore ? dbData.slice(0, pg.limit) : dbData;
      const nextCursor = hasMore && sliced.length > 0 ? sliced[sliced.length - 1].id : null;

      const mapped = sliced.map((c: any) => {
        let meta: any = {};
        try {
          if (c.description && c.description.startsWith('{')) {
            meta = JSON.parse(c.description);
          }
        } catch { }
        const dDays = meta.durationDays ? Number(meta.durationDays) : null;
        const rawMetaSessions = meta.totalSessions ?? meta.sessionsCount;
        const metaSessions =
          rawMetaSessions !== undefined &&
            rawMetaSessions !== null &&
            Number.isFinite(Number(rawMetaSessions)) &&
            Number(rawMetaSessions) > 0
            ? Math.floor(Number(rawMetaSessions))
            : null;
        const resolvedTotalSessions =
          metaSessions ??
          (Number.isFinite(Number(c.totalHours)) && Number(c.totalHours) > 0
            ? Math.floor(Number(c.totalHours))
            : null);
        return {
          id: c.id,
          code: c.code,
          name: c.name,
          language: meta.language || c.language?.name || null,
          proficiencyLevel: meta.proficiencyLevel || null,
          collegeId: c.tenantId || '',
          collegeName: meta.collegeName || '',
          department: meta.department || c.language?.name || null,
          program: c.teachingHours ? `${c.teachingHours}h Track` : null,
          duration: dDays ? `${dDays} Days` : (meta.duration || null),
          durationDays: dDays,
          durationType: meta.durationType || null,
          startDate: meta.startDate || null,
          endDate: meta.endDate || null,
          totalSessions: resolvedTotalSessions,
          sessionsCount: resolvedTotalSessions,
          totalHours: c.totalHours ?? null,
          teachingHours: c.teachingHours ?? null,
          academicYear: meta.academicYear || null,
          facultyName: meta.facultyName || null,
          substituteTutors: Array.isArray(meta.substituteTutors) ? meta.substituteTutors : [],
          doubtSupportTutor: meta.doubtSupportTutor || undefined,
          enrolledStudents: 0,
          completionRate: 0,
          courseFee: meta.courseFee ?? null,
          feeStatus: meta.feeStatus || (meta.courseFee !== undefined && meta.courseFee !== null ? 'ASSIGNED' : 'UNASSIGNED'),
          taxPercent: meta.taxPercent ?? null,
          discountCapPercent: meta.discountCapPercent ?? null,
          installmentAllowed: meta.installmentAllowed ?? false,
          installmentCount: meta.installmentCount ?? null,
          installmentAmount: meta.installmentAmount ?? null,
          feeNotes: meta.feeNotes || '',
          feeUpdatedAt: meta.feeUpdatedAt || null,
          status: c.status || 'PUBLISHED',
          createdAt: c.createdAt,
        };
      });

      return {
        status: 'success',
        total,
        page: pg.page,
        limit: pg.limit,
        hasMore,
        nextCursor,
        data: mapped,
      };
    } catch {
      throw new ServiceUnavailableException('Unable to load courses.');
    }
  }

  // 4. Sales Manager Admissions (Direct Live Fetch from Database)
  @UseGuards(JwtAuthGuard)
  @Get('admissions')
  async getAdmissions(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view admissions.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'SALES'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const rows = await this.prisma.admissionApplications.findMany({
        where: isGlobalRole ? undefined : { tenantId: jwtTenantId },
        orderBy: { createdAt: 'desc' },
      });
      return { status: 'success', total: rows.length, data: rows };
    } catch {
      throw new ServiceUnavailableException('Unable to load admissions.');
    }
  }

  private static enqueueEmail(to: string, subject: string, html: string, opts?: { tenantId?: string; emailType?: string; idempotencyKey?: string }) {
    if (!to || to.endsWith('@isml.edu')) return;
    void DurableEmailQueueService.enqueue({
      to,
      subject,
      html,
      tenantId: opts?.tenantId,
      emailType: opts?.emailType || 'TRANSACTIONAL',
      idempotencyKey: opts?.idempotencyKey,
    }).catch((err: any) => {
      console.error('[DURABLE EMAIL ENQUEUE ERROR]', err?.message || err);
    });
  }

  private static enqueueAdmissionEmails(opts: {
    studentName: string;
    studentEmail: string;
    studentPassword: string;
    parentName?: string;
    parentEmail?: string;
    parentPassword?: string;
    institutionName?: string;
    loginUrl?: string;
  }) {
    const campus = opts.institutionName || 'ISML Campus';
    const loginHref = opts.loginUrl || (process.env.FRONTEND_URL || process.env.NEXT_PUBLIC_APP_URL || '');
    const loginLink = loginHref ? `<p>Login at: <a href="${loginHref}">${loginHref}</a></p>` : '';
    PortalsDataController.enqueueEmail(
      opts.studentEmail,
      `Welcome to ${campus} — Your ISML LMS Student Credentials`,
      `<p>Hi <strong>${opts.studentName}</strong>,</p><p>Your student account at <strong>${campus}</strong> is ready.</p><p><strong>Login ID:</strong> ${opts.studentEmail}<br/><strong>Password:</strong> ${opts.studentPassword}</p>${loginLink}`,
    );
    if (opts.parentEmail && opts.parentPassword) {
      PortalsDataController.enqueueEmail(
        opts.parentEmail,
        `Parent Portal Access — ${opts.studentName} (${campus})`,
        `<p>Dear <strong>${opts.parentName || 'Parent/Guardian'}</strong>,</p><p>Your ward <strong>${opts.studentName}</strong> has been enrolled at <strong>${campus}</strong>.</p><p><strong>Parent Login ID:</strong> ${opts.parentEmail}<br/><strong>Password:</strong> ${opts.parentPassword}</p>${loginLink}`,
      );
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('admissions/register')
  async registerAdmission(@Req() req: any, @Body() payload: any) {
    await this.resolveTenantForWrite(
      req,
      payload?.institutionId || payload?.tenantId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'],
    );
    try {
      const prefix = (payload.institutionCode || payload.collegeCode || payload.tenantCode || 'AIYPAN').toUpperCase().replace(/[^A-Z0-9-]/g, '');
      const appNumber = payload.applicationNumber || `${prefix}-ADM-${Date.now().toString().slice(-6)}`;
      const fullName = payload.fullName || `${payload.firstName || ''} ${payload.lastName || ''}`.trim() || 'Student Applicant';
      const nameParts = fullName.split(' ');
      const firstName = payload.firstName || nameParts[0] || 'Applicant';
      const lastName = payload.lastName || nameParts.slice(1).join(' ') || 'Student';
      const admissionType = payload.admissionType || (payload.category === 'SCHOOL' ? 'SCHOOL_STUDENT' : 'COLLEGE_STUDENT');
      const institutionName = payload.institutionName || payload.collegeName || payload.schoolName || 'Partner Institution';
      const targetInstitutionId = payload.institutionId && payload.institutionId !== 'ALL' && payload.institutionId !== 'ind-college'
        ? payload.institutionId
        : null;

      // 1. Resolve institution
      let matchedInst: any = null;
      if (targetInstitutionId) {
        matchedInst = await this.prisma.institutions.findFirst({
          where: {
            OR: [
              { id: targetInstitutionId },
              { code: targetInstitutionId },
              { name: { contains: institutionName, mode: 'insensitive' } },
            ],
          },
        }).catch(() => null);
      }
      if (!matchedInst?.id) {
        throw new BadRequestException('Valid institution / tenant is required for admission registration.');
      }
      const tenantId = matchedInst.id;

      // 2. Compute Auto-Credentials:
      // Student password: Stud@(last 4 digits of student mobile or random 4 digits)
      // Parent password: Par@(last 4 digits of parent mobile or random 4 digits)
      const cleanStudentPhone = (payload.mobileNumber || payload.phone || '').replace(/\D/g, '');
      const studentLast4 = cleanStudentPhone.length >= 4 ? cleanStudentPhone.slice(-4) : Math.floor(1000 + Math.random() * 9000).toString();
      const studentPassword = `Stud@${studentLast4}`;

      const parentMobileRaw = payload.parentPhone || payload.fatherPhone || payload.motherPhone || payload.emergencyPhone || payload.parentEmergencyPhone || '';
      const cleanParentPhone = parentMobileRaw.replace(/\D/g, '');
      const parentLast4 = cleanParentPhone.length >= 4 ? cleanParentPhone.slice(-4) : (cleanStudentPhone.length >= 4 ? cleanStudentPhone.slice(-4) : Math.floor(1000 + Math.random() * 9000).toString());
      const parentPassword = `Par@${parentLast4}`;

      const studentEmail = (payload.email || `${appNumber.toLowerCase()}@applicant.isml.edu`).toLowerCase();
      const parentEmail = (payload.parentEmail || `parent.${appNumber.toLowerCase()}@isml.edu`).toLowerCase();
      const parentName = payload.parentFatherName || payload.parentMotherName || payload.parentOrGuardianName || payload.parentName || `Parent of ${firstName}`;

      let createdUser: any = null;
      let createdParentUser: any = null;

      try {
        // Create/Update Student User (STATUS: PENDING until Super Admin approves)
        createdUser = await this.prisma.users.upsert({
          where: { tenantId_email: { tenantId, email: studentEmail } },
          update: {
            firstName,
            lastName,
            phone: payload.mobileNumber || payload.phone || null,
            userType: 'STUDENT',
            passwordHash: await bcrypt.hash(studentPassword, 10), // pre-provisioned, activated upon approval
          },
          create: {
            email: studentEmail,
            firstName,
            lastName,
            phone: payload.mobileNumber || payload.phone || null,
            userType: 'STUDENT',
            status: 'PENDING',
            passwordHash: await bcrypt.hash(studentPassword, 10),
            tenantId,
          },
        });

        if (createdUser) {
          await this.prisma.studentProfiles.upsert({
            where: { userId: createdUser.id },
            update: {
              studentCode: payload.rollNo || payload.currentRollNumber || appNumber,
            },
            create: {
              userId: createdUser.id,
              tenantId,
              studentCode: payload.rollNo || payload.currentRollNumber || appNumber,
              gender: payload.gender || null,
              dateOfBirth: payload.dob ? new Date(payload.dob) : null,
            },
          }).catch(() => null);

          // Create/Update Parent User (STATUS: PENDING until Super Admin approves)
          const parentNameParts = parentName.split(' ');
          try {
            createdParentUser = await this.prisma.users.upsert({
              where: { tenantId_email: { tenantId, email: parentEmail } },
              update: {
                firstName: parentNameParts[0] || 'Parent',
                lastName: parentNameParts.slice(1).join(' ') || 'Guardian',
                phone: parentMobileRaw || payload.phone || null,
                userType: 'PARENT',
                passwordHash: await bcrypt.hash(parentPassword, 10),
              },
              create: {
                email: parentEmail,
                firstName: parentNameParts[0] || 'Parent',
                lastName: parentNameParts.slice(1).join(' ') || 'Guardian',
                phone: parentMobileRaw || payload.phone || null,
                userType: 'PARENT',
                status: 'PENDING',
                passwordHash: await bcrypt.hash(parentPassword, 10),
                tenantId,
              },
            }).catch(() => null);

            if (createdParentUser) {
              await this.prisma.parentStudentLinks.upsert({
                where: {
                  parentUserId_studentUserId: {
                    parentUserId: createdParentUser.id,
                    studentUserId: createdUser.id,
                  },
                },
                update: {
                  emergencyContactNum: payload.parentEmergencyPhone || payload.emergencyPhone || parentMobileRaw,
                },
                create: {
                  tenantId,
                  parentUserId: createdParentUser.id,
                  studentUserId: createdUser.id,
                  relationship: payload.parentFatherName ? 'FATHER' : payload.parentMotherName ? 'MOTHER' : 'LEGAL_GUARDIAN',
                  isPrimaryContact: true,
                  emergencyContactNum: payload.parentEmergencyPhone || payload.emergencyPhone || parentMobileRaw,
                },
              }).catch(() => null);
            }
          } catch (parentErr: any) {
            console.error('Error creating parent user:', parentErr?.message);
          }
        }
      } catch (err: any) {
        console.error('Error creating user for student admission:', err?.message);
      }

      // 3. Persist into AdmissionApplications table as SUBMITTED (Awaiting Super Admin Approval)
      const created = await this.prisma.admissionApplications.create({
        data: {
          applicationNumber: appNumber,
          firstName,
          lastName,
          email: studentEmail,
          mobileNumber: payload.mobileNumber || payload.phone || null,
          targetLanguage: (payload.targetLanguage || 'FRENCH').toUpperCase() as any,
          targetLevel: 'A1_1',
          admissionType,
          currentStatus: 'SUBMITTED',
          institutionId: tenantId,
          createdStudentId: createdUser?.id || null,
        },
      }).catch(() => null);

      // 4. Auto-dispatch Approval Request to Super Admin Approval Center
      const studentApprovalRequest = {
        id: `REQ-STU-${Date.now().toString().slice(-6)}`,
        requestType: 'STUDENT_ADMISSION',
        module: 'Admissions',
        title: `Student Enrolment Authorization: ${fullName}`,
        description: `Direct registration received for ${fullName} (${admissionType}) at ${institutionName}. Track: ${payload.course || payload.languageSelected || 'Language Certification'}. Requires Super Admin review & approval.`,
        entityType: 'STUDENT',
        entityId: appNumber,
        requestedByUserId: fullName,
        priority: 'NORMAL',
        institutionId: tenantId,
        currentStatus: 'PENDING',
        createdAt: new Date().toISOString(),
        studentCredentials: {
          username: studentEmail,
          role: 'STUDENT',
          status: 'PENDING_APPROVAL',
        },
        parentCredentials: {
          username: parentEmail,
          role: 'PARENT',
          parentName,
          status: 'PENDING_APPROVAL',
        },
        submittedPayload: {
          applicationNumber: appNumber,
          fullName,
          email: studentEmail,
          parentEmail,
          parentName,
          institutionName,
          category: payload.category || (admissionType === 'SCHOOL_STUDENT' ? 'SCHOOL' : 'COLLEGE'),
          submittedBy: {
            name: fullName,
            email: studentEmail,
            role: 'Applicant (Online Registration)',
          },
        },
      };


      PortalsDataController.broadcastEvent('STUDENT_ENROLLED', createdUser);
      PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', studentApprovalRequest);

      try {
        await this.prisma.approvalRequests.create({
          data: {
            id: studentApprovalRequest.id,
            requestType: 'SUBJECT_VERIFICATION', // mapped to enum
            title: studentApprovalRequest.title,
            description: studentApprovalRequest.description,
            entityType: 'STUDENT',
            entityId: appNumber,
            requestedByUserId: fullName,
            priority: 'NORMAL',
            institutionId: studentApprovalRequest.institutionId,
            currentStatus: 'PENDING',
            submittedPayload: studentApprovalRequest.submittedPayload,
          },
        }).catch(() => null);
      } catch { }

      PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', studentApprovalRequest);
      BackendCacheService.invalidate('admissions');

      return {
        status: 'success',
        message: 'Student registered and submitted to Super Admin Approval Center',
        data: created || studentApprovalRequest,
        approvalId: studentApprovalRequest.id,
      };
    } catch (e: any) {
      return { status: 'error', message: e.message };
    }
  }

  // Bulk Admissions Registration (Excel / CSV Roster Upload)
  @UseGuards(JwtAuthGuard)
  @Post('admissions/bulk-register')
  async registerBulkAdmissions(@Req() req: any, @Body() payload: any) {
    await this.resolveTenantForWrite(
      req,
      payload?.institutionId || payload?.tenantId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'],
    );
    try {
      const roster: any[] = Array.isArray(payload.roster) ? payload.roster : [];
      const institutionId = payload.institutionId;
      const institutionName = payload.institutionName || 'Partner Institution';
      const category = payload.category || 'COLLEGE';
      const admissionType = category === 'SCHOOL' ? 'SCHOOL_STUDENT' : 'COLLEGE_STUDENT';

      // 1. Resolve institution
      let matchedInst: any = null;
      if (institutionId && institutionId !== 'ALL') {
        matchedInst = await this.prisma.institutions.findFirst({
          where: {
            OR: [
              { id: institutionId },
              { code: institutionId },
              { name: { contains: institutionName, mode: 'insensitive' } },
            ],
          },
        }).catch(() => null);
      }
      if (!matchedInst?.id) {
        throw new BadRequestException('Valid institution / tenant is required for bulk admission.');
      }
      const tenantId = matchedInst.id;

      const results = [];
      for (let idx = 0; idx < roster.length; idx++) {
        const item = roster[idx];
        const appNumber = `ISML-BULK-${Date.now().toString().slice(-4)}-${idx + 1}`;
        const fullName = (item.name || '').trim();
        if (!fullName) {
          throw new BadRequestException(`Row ${idx + 1}: student name is required.`);
        }
        const nameParts = fullName.split(' ');
        const firstName = nameParts[0];
        const lastName = nameParts.slice(1).join(' ') || '';
        const studentEmail = (item.email || '').trim().toLowerCase();
        if (!studentEmail) {
          throw new BadRequestException(`Row ${idx + 1}: student email is required.`);
        }

        // Compute credentials
        const cleanStudentPhone = (item.phone || '').replace(/\D/g, '');
        const studentLast4 = cleanStudentPhone.length >= 4 ? cleanStudentPhone.slice(-4) : Math.floor(1000 + Math.random() * 9000).toString();
        const studentPassword = `Stud@${studentLast4}`;

        const cleanParentPhone = (item.parentPhone || item.phone || '').replace(/\D/g, '');
        const parentLast4 = cleanParentPhone.length >= 4 ? cleanParentPhone.slice(-4) : studentLast4;
        const parentPassword = `Par@${parentLast4}`;
        const parentEmail = (item.parentEmail || `parent.${appNumber.toLowerCase()}@isml.edu`).toLowerCase();
        const parentName = item.parentName || `Parent of ${fullName}`;

        try {
          const user = await this.prisma.users.upsert({
            where: { tenantId_email: { tenantId, email: studentEmail } },
            update: {
              firstName,
              lastName,
              phone: item.phone || null,
              userType: 'STUDENT',
              passwordHash: await bcrypt.hash(studentPassword, 10),
            },
            create: {
              email: studentEmail,
              firstName,
              lastName,
              phone: item.phone || null,
              userType: 'STUDENT',
              status: 'PENDING',
              passwordHash: await bcrypt.hash(studentPassword, 10),
              tenantId,
            },
          });

          await this.prisma.studentProfiles.upsert({
            where: { userId: user.id },
            update: {
              studentCode: item.rollNo || appNumber,
            },
            create: {
              userId: user.id,
              tenantId,
              studentCode: item.rollNo || appNumber,
              gender: item.gender || null,
              dateOfBirth: item.dob ? new Date(item.dob) : null,
            },
          }).catch(() => null);

          // Create/link Parent user for roster item
          let parentUser: any = null;
          try {
            const pNameParts = parentName.split(' ');
            parentUser = await this.prisma.users.upsert({
              where: { tenantId_email: { tenantId, email: parentEmail } },
              update: {
                firstName: pNameParts[0] || 'Parent',
                lastName: pNameParts.slice(1).join(' ') || 'Guardian',
                phone: item.parentPhone || item.phone || null,
                userType: 'PARENT',
                passwordHash: await bcrypt.hash(parentPassword, 10),
              },
              create: {
                email: parentEmail,
                firstName: pNameParts[0] || 'Parent',
                lastName: pNameParts.slice(1).join(' ') || 'Guardian',
                phone: item.parentPhone || item.phone || null,
                userType: 'PARENT',
                status: 'PENDING',
                passwordHash: await bcrypt.hash(parentPassword, 10),
                tenantId,
              },
            }).catch(() => null);

            if (parentUser) {
              await this.prisma.parentStudentLinks.upsert({
                where: {
                  parentUserId_studentUserId: {
                    parentUserId: parentUser.id,
                    studentUserId: user.id,
                  },
                },
                update: {},
                create: {
                  tenantId,
                  parentUserId: parentUser.id,
                  studentUserId: user.id,
                  relationship: 'LEGAL_GUARDIAN',
                  isPrimaryContact: true,
                  emergencyContactNum: item.parentPhone || item.phone || null,
                },
              }).catch(() => null);
            }
          } catch { }

          await this.prisma.admissionApplications.create({
            data: {
              applicationNumber: appNumber,
              firstName,
              lastName,
              email: studentEmail,
              mobileNumber: item.phone || null,
              targetLanguage: (item.languageSelected || 'FRENCH').toUpperCase() as any,
              targetLevel: 'A1_1',
              admissionType,
              currentStatus: 'SUBMITTED',
              institutionId: tenantId,
              createdStudentId: user.id,
            },
          }).catch(() => null);

          results.push({
            id: user.id,
            parentId: parentUser?.id,
            name: fullName,
            rollNo: item.rollNo || appNumber,
            email: studentEmail,
            studentCredentials: { username: studentEmail, status: 'PENDING_APPROVAL' },
            parentCredentials: { username: parentEmail, parentName, status: 'PENDING_APPROVAL' },
          });
        } catch (e: any) {
          console.error('Failed to enroll roster student:', e?.message);
        }
      }

      // Automatically dispatch Batch Authorization Request to Super Admin Approval Center
      const batchApprovalId = `REQ-BATCH-${Date.now().toString().slice(-6)}`;
      const batchRef = payload.batchRef || `BATCH-${Date.now().toString().slice(-4)}`;
      const batchApprovalRequest = {
        id: batchApprovalId,
        requestType: 'STUDENT_ADMISSION',
        module: 'Admissions',
        title: `Batch Enrolment Authorization: ${results.length} Students (${institutionName})`,
        description: `Bulk student roster containing ${results.length} students submitted for ${institutionName}. Batch Ref: ${batchRef}. Requires Super Admin review & activation.`,
        entityType: 'STUDENT',
        entityId: batchRef,
        requestedByUserId: payload.signatory || 'Admissions Desk',
        priority: 'HIGH',
        institutionId: tenantId,
        currentStatus: 'PENDING',
        createdAt: new Date().toISOString(),
        submittedPayload: {
          ...payload,
          batchRef,
          institutionName,
          studentsCount: results.length,
          roster: results,
          pendingEmails: results.map((r) => ({
            studentName: r.name,
            studentEmail: r.email,
            parentName: r.parentCredentials?.parentName,
            parentEmail: r.parentCredentials?.username,
            institutionName,
          })),
          submittedBy: {
            name: payload.signatory || 'Admissions Desk Officer',
            role: `${category === 'SCHOOL' ? 'School' : 'College'} Admissions Desk`,
          },
        },
      };


      PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', batchApprovalRequest);

      try {
        await this.prisma.approvalRequests.create({
          data: {
            id: batchApprovalId,
            requestType: 'SUBJECT_VERIFICATION',
            title: batchApprovalRequest.title,
            description: batchApprovalRequest.description,
            entityType: 'STUDENT',
            entityId: batchRef,
            requestedByUserId: payload.signatory || 'Admissions Desk',
            priority: 'HIGH',
            institutionId: tenantId,
            currentStatus: 'PENDING',
            submittedPayload: batchApprovalRequest.submittedPayload,
          },
        }).catch(() => null);
      } catch { }

      PortalsDataController.broadcastEvent('STUDENT_ENROLLED', { count: results.length });
      BackendCacheService.invalidate('admissions');

      return {
        status: 'success',
        message: `Successfully registered ${results.length} students awaiting Super Admin approval`,
        data: results,
        approvalId: batchApprovalId,
      };
    } catch (e: any) {
      return { status: 'error', message: e.message };
    }
  }

  // Institution / College Self-Registration & MoU Request endpoint (Public by design)
  @Post('institutions/request')
  async requestInstitutionOnboarding(@Body() payload: any) {
    const rawName = String(payload?.name || payload?.institutionName || '').trim();
    const rawEmail = String(payload?.adminEmail || payload?.email || payload?.contactEmail || '').trim().toLowerCase();
    if (!rawName || !rawEmail || !rawEmail.includes('@')) {
      throw new BadRequestException('Valid institution name and contact email are required.');
    }

    const nodeCrypto = require('crypto');
    const code = (payload?.code || `INST-${nodeCrypto.randomUUID().slice(0, 6)}`).toUpperCase();
    const isSchool = payload?.type === 'SCHOOL' || payload?.category === 'SCHOOL' || code.includes('DPS') || code.includes('SCH');
    const instType = isSchool ? 'SCHOOL' : 'COLLEGE';
    const adminName = String(payload?.adminName || payload?.contactPerson || payload?.signatoryName || rawName).trim();
    const approvalId = `REQ-INST-${nodeCrypto.randomUUID().slice(0, 8)}`;

    const instApprovalRequest = {
      id: approvalId,
      requestType: 'INSTITUTION_CREATION',
      module: 'Institutions',
      title: `${isSchool ? 'School' : 'College'} Onboarding Authorization: ${rawName} (${code})`,
      description: `Institutional affiliation request submitted for ${rawName} (${code}) by ${adminName} (${rawEmail}).`,
      entityType: 'INSTITUTION',
      entityId: code,
      requestedByUserId: adminName,
      priority: 'HIGH',
      institutionId: null,
      currentStatus: 'PENDING',
      createdAt: new Date().toISOString(),
      submittedPayload: {
        code,
        name: rawName,
        type: instType,
        category: instType,
        adminName,
        adminEmail: rawEmail,
        phone: payload?.phone || payload?.contactPhone || null,
        website: payload?.website || null,
      },
    };

    try {
      await this.prisma.approvalRequests.create({
        data: {
          id: approvalId,
          requestType: 'ROLE_PERMISSION_CHANGE',
          title: instApprovalRequest.title,
          description: instApprovalRequest.description,
          entityType: 'INSTITUTION',
          entityId: code,
          requestedByUserId: adminName,
          priority: 'HIGH',
          institutionId: null,
          currentStatus: 'PENDING',
          submittedPayload: instApprovalRequest.submittedPayload,
        },
      });
    } catch {
      throw new ServiceUnavailableException('Unable to submit institution onboarding request.');
    }

    PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', instApprovalRequest);

    return {
      status: 'success',
      message: 'Institution onboarding request submitted to Super Admin Approval Center',
      data: instApprovalRequest,
      approvalId,
    };
  }

  // 5. Finance Manager Fee Structures & Policies
  @UseGuards(JwtAuthGuard)
  @Get('finance/fee-structures')
  async getFeeStructures(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view fee structures.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const data = await this.prisma.feeStructures.findMany({
        where: isGlobalRole ? undefined : { tenantId: jwtTenantId },
        orderBy: { createdAt: 'desc' },
      });
      const safeData = data.map(({ passwordHash, ...rest }: any) => rest);
      return { status: 'success', total: safeData.length, data: safeData };
    } catch {
      throw new ServiceUnavailableException('Unable to load fee structures.');
    }
  }

  // ─── RAZORPAY ENTERPRISE PAYMENT GATEWAY INTEGRATION ───
  private extractClientIp(req: any): string {
    const forwarded = req?.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req?.ip || req?.socket?.remoteAddress || '0.0.0.0';
  }

  private async ensureRazorpayProvider(txOrPrisma: any, keyId?: string) {
    const isTestMode = typeof keyId === 'string' ? keyId.startsWith('rzp_test_') : true;
    return txOrPrisma.paymentProviders.upsert({
      where: { code: 'RAZORPAY' },
      update: {
        isActive: true,
        ...(typeof keyId === 'string' ? { isTestMode } : {}),
      },
      create: {
        code: 'RAZORPAY',
        name: 'Razorpay Payment Gateway',
        isActive: true,
        isTestMode,
      },
    });
  }

  private isSimulatedTestOrder(orderId: string, keyId: string, isTestOrderFlag?: boolean, dbOrderMeta?: any): boolean {
    if (!keyId.startsWith('rzp_test_')) return false;
    return (
      Boolean(isTestOrderFlag) ||
      Boolean(dbOrderMeta?.isSimulatedTestOrder) ||
      orderId.startsWith('order_test_') ||
      orderId.startsWith('test_ord_')
    );
  }

  private async recordPaymentAuditLog(
    txOrPrisma: any,
    params: {
      tenantId?: string | null;
      userId?: string | null;
      action: string;
      entityName: string;
      entityId: string;
      oldData?: any;
      newData?: any;
      ipAddress?: string;
    },
  ) {
    try {
      if (typeof txOrPrisma?.auditLogs?.create === 'function') {
        await txOrPrisma.auditLogs.create({
          data: {
            tenantId: params.tenantId || null,
            userId: params.userId || null,
            action: params.action,
            entityName: params.entityName,
            entityId: params.entityId,
            oldData: params.oldData ?? undefined,
            newData: params.newData ?? undefined,
            ipAddress: params.ipAddress || '0.0.0.0',
          },
        });
      }
    } catch {
      // Never block primary payment flow on audit log write failures
    }
  }

  private async recordOrderAttempt(
    txOrPrisma: any,
    params: {
      orderId?: string | null;
      status: string;
      ipAddress?: string;
    },
  ) {
    if (!params.orderId) return null;
    try {
      if (
        typeof txOrPrisma?.paymentAttempts?.count === 'function' &&
        typeof txOrPrisma?.paymentAttempts?.create === 'function'
      ) {
        const attemptCount = await txOrPrisma.paymentAttempts.count({
          where: { orderId: params.orderId },
        });
        return await txOrPrisma.paymentAttempts.create({
          data: {
            orderId: params.orderId,
            attemptNumber: attemptCount + 1,
            ipAddress: params.ipAddress || '0.0.0.0',
            status: params.status,
          },
        });
      }
    } catch {
      // Best-effort attempt telemetry
    }
    return null;
  }

  private async ensureStudentLedgerUnlocked(
    tx: any,
    params: {
      studentId?: string | null;
      studentFeeLedgerId?: string | null;
      tenantId?: string | null;
      verifiedAmount: number;
      currency?: string;
      razorpayPaymentId?: string | null;
      transactionNumber?: string | null;
      receiptNumber?: string | null;
      receiptUrl?: string | null;
      paymentFor?: string | null;
      paymentMethod?: string | null;
    },
  ) {
    const resolvedStudentId =
      params.studentId && params.studentId !== 'UNKNOWN' ? params.studentId : null;

    let targetLedger =
      params.studentFeeLedgerId && typeof tx?.studentFeeLedgers?.findUnique === 'function'
        ? await tx.studentFeeLedgers.findUnique({ where: { id: params.studentFeeLedgerId } })
        : null;

    if (!targetLedger && resolvedStudentId && typeof tx?.studentFeeLedgers?.findFirst === 'function') {
      targetLedger = await tx.studentFeeLedgers.findFirst({
        where: { studentUserId: resolvedStudentId, status: { not: 'PAID' } },
        orderBy: { createdAt: 'desc' },
      });
      if (!targetLedger) {
        targetLedger = await tx.studentFeeLedgers.findFirst({
          where: { studentUserId: resolvedStudentId },
          orderBy: { updatedAt: 'desc' },
        });
      }
    }

    let createdNewPaidLedger = false;
    if (!targetLedger && resolvedStudentId && typeof tx?.studentFeeLedgers?.create === 'function') {
      let resolvedTenantId = params.tenantId || null;
      if (!resolvedTenantId && typeof tx?.users?.findUnique === 'function') {
        const stuUser = await tx.users
          .findUnique({ where: { id: resolvedStudentId }, select: { tenantId: true } })
          .catch(() => null);
        resolvedTenantId = stuUser?.tenantId || null;
      }
      const settledAmount = Number.isFinite(Number(params.verifiedAmount)) && Number(params.verifiedAmount) > 0
        ? Number(params.verifiedAmount)
        : 0;
      targetLedger = await tx.studentFeeLedgers.create({
        data: {
          tenantId: resolvedTenantId,
          institutionId: resolvedTenantId,
          studentUserId: resolvedStudentId,
          totalFeeDue: settledAmount,
          scholarshipAmount: 0,
          netPayable: settledAmount,
          totalPaid: settledAmount,
          balanceDue: 0,
          status: 'PAID',
        },
      });
      createdNewPaidLedger = true;
    }

    if (!targetLedger) {
      return null;
    }

    const gatewayTxnId = params.razorpayPaymentId?.trim() || null;
    const existingFeeTxn =
      gatewayTxnId && typeof tx?.feePaymentTransactions?.findFirst === 'function'
        ? await tx.feePaymentTransactions.findFirst({
          where: { paymentGatewayTxnId: gatewayTxnId },
        })
        : null;

    if (!existingFeeTxn && gatewayTxnId && typeof tx?.feePaymentTransactions?.create === 'function') {
      await tx.feePaymentTransactions.create({
        data: {
          tenantId: targetLedger.tenantId || params.tenantId || null,
          studentFeeLedgerId: targetLedger.id,
          studentUserId: targetLedger.studentUserId,
          institutionId: targetLedger.institutionId || null,
          transactionReference:
            params.transactionNumber ||
            `RZP-TXN-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`,
          paymentGatewayTxnId: gatewayTxnId,
          amount: params.verifiedAmount,
          currency: params.currency || 'INR',
          paymentMethod: params.paymentMethod || 'RAZORPAY_GATEWAY',
          paymentStatus: 'SUCCESS',
          receiptNumber: params.receiptNumber || null,
          receiptUrl: params.receiptUrl || null,
          notes: params.paymentFor || 'Online Fee Clearance via Razorpay',
        },
      });

      if (!createdNewPaidLedger && targetLedger.status !== 'PAID' && typeof tx?.studentFeeLedgers?.update === 'function') {
        const newTotalPaid = Number(targetLedger.totalPaid || 0) + params.verifiedAmount;
        const netPayable = Number(targetLedger.netPayable || targetLedger.totalFeeDue || params.verifiedAmount || 0);
        const settledPaid = Math.max(netPayable, newTotalPaid);

        targetLedger = await tx.studentFeeLedgers.update({
          where: { id: targetLedger.id },
          data: {
            totalPaid: settledPaid,
            balanceDue: 0,
            status: 'PAID',
          },
        });
      }
    } else if (
      !createdNewPaidLedger &&
      targetLedger.status !== 'PAID' &&
      !gatewayTxnId &&
      typeof tx?.studentFeeLedgers?.update === 'function'
    ) {
      const due = Number(targetLedger.netPayable || targetLedger.totalFeeDue || params.verifiedAmount || 0);
      targetLedger = await tx.studentFeeLedgers.update({
        where: { id: targetLedger.id },
        data: {
          totalPaid: due > 0 ? due : Number(params.verifiedAmount || 0),
          balanceDue: 0,
          status: 'PAID',
        },
      });
    }

    return targetLedger;
  }

  private async settleRazorpayPayment(
    tx: any,
    params: {
      razorpayOrderId: string;
      razorpayPaymentId: string;
      verifiedAmount: number;
      currency: string;
      paymentMethod: string;
      fee?: number;
      tax?: number;
      studentId: string;
      studentFeeLedgerId?: string;
      tenantId?: string | null;
      paymentFor?: string;
      keyId?: string;
      ipAddress?: string;
      source: 'verify-payment' | 'reconcile' | 'webhook' | 'auto-reconcile';
    },
  ) {
    const existingTxn = await tx.paymentTransactions.findUnique({
      where: { razorpayPaymentId: params.razorpayPaymentId },
      include: { receipt: true, order: true },
    });

    if (existingTxn && existingTxn.status === 'SUCCESS') {
      let receipt = existingTxn.receipt;
      if (!receipt) {
        const fallbackReceiptNo = `RCP-${Date.now().toString().slice(-6)}-${randomBytes(2).toString('hex').toUpperCase()}`;
        receipt = await tx.paymentReceipts.create({
          data: {
            transactionId: existingTxn.id,
            receiptNumber: fallbackReceiptNo,
            pdfUrl: `/receipts/${fallbackReceiptNo}.pdf`,
          },
        });
      }
      if (existingTxn.order && existingTxn.order.status !== 'SUCCESS') {
        await tx.paymentOrders.update({
          where: { id: existingTxn.order.id },
          data: { status: 'SUCCESS' },
        });
      }
      const orderMeta = (existingTxn.order?.metadata as Record<string, any>) || {};
      const unlockedLedger = await this.ensureStudentLedgerUnlocked(tx, {
        studentId: params.studentId !== 'UNKNOWN' ? params.studentId : orderMeta.studentId || 'UNKNOWN',
        studentFeeLedgerId: params.studentFeeLedgerId || orderMeta.studentFeeLedgerId || undefined,
        tenantId: params.tenantId || existingTxn.order?.tenantId || null,
        verifiedAmount: Number(existingTxn.amount || params.verifiedAmount || 0),
        currency: existingTxn.order?.currency || params.currency || 'INR',
        razorpayPaymentId: existingTxn.razorpayPaymentId,
        transactionNumber: existingTxn.transactionNumber,
        receiptNumber: receipt.receiptNumber,
        receiptUrl: receipt.pdfUrl,
        paymentFor: params.paymentFor || orderMeta.paymentFor || 'Online Fee Clearance via Razorpay',
        paymentMethod: existingTxn.paymentMethod || params.paymentMethod || 'RAZORPAY_GATEWAY',
      });

      return {
        alreadySettled: true,
        order: existingTxn.order,
        transaction: existingTxn,
        receipt,
        ledger: unlockedLedger,
      };
    }

    const provider = await this.ensureRazorpayProvider(tx, params.keyId);
    const existingOrder = await tx.paymentOrders.findUnique({
      where: { razorpayOrderId: params.razorpayOrderId },
    });

    const mergedMeta = {
      ...((existingOrder?.metadata as Record<string, any>) || {}),
      studentId: params.studentId !== 'UNKNOWN' ? params.studentId : (existingOrder?.metadata as any)?.studentId || null,
      studentFeeLedgerId: params.studentFeeLedgerId || (existingOrder?.metadata as any)?.studentFeeLedgerId || null,
      paymentFor: params.paymentFor || (existingOrder?.metadata as any)?.paymentFor || 'Online Fee Clearance via Razorpay',
      lastPaymentId: params.razorpayPaymentId,
      settledVia: params.source,
      settledAt: new Date().toISOString(),
    };

    const dbOrder = existingOrder
      ? await tx.paymentOrders.update({
        where: { id: existingOrder.id },
        data: {
          status: 'SUCCESS',
          metadata: mergedMeta,
        },
      })
      : await tx.paymentOrders.create({
        data: {
          tenantId: params.tenantId || null,
          providerId: provider.id,
          orderNumber: `ORD-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`,
          amount: params.verifiedAmount,
          currency: params.currency,
          status: 'SUCCESS',
          razorpayOrderId: params.razorpayOrderId,
          metadata: mergedMeta,
        },
      });

    const txnRef = `RZP-TXN-${Date.now()}-${params.razorpayPaymentId.slice(-6)}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const receiptNo = `RCP-${Date.now().toString().slice(-6)}-${randomBytes(2).toString('hex').toUpperCase()}`;

    const dbTxn = await tx.paymentTransactions.upsert({
      where: { razorpayPaymentId: params.razorpayPaymentId },
      update: {
        orderId: dbOrder.id,
        paymentMethod: params.paymentMethod || 'RAZORPAY_GATEWAY',
        amount: params.verifiedAmount,
        fee: params.fee ?? 0,
        tax: params.tax ?? 0,
        status: 'SUCCESS',
        failureReason: null,
        paidAt: new Date(),
      },
      create: {
        orderId: dbOrder.id,
        transactionNumber: txnRef,
        razorpayPaymentId: params.razorpayPaymentId,
        paymentMethod: params.paymentMethod || 'RAZORPAY_GATEWAY',
        amount: params.verifiedAmount,
        fee: params.fee ?? 0,
        tax: params.tax ?? 0,
        status: 'SUCCESS',
        failureReason: null,
        paidAt: new Date(),
      },
    });

    const dbReceipt = await tx.paymentReceipts.upsert({
      where: { transactionId: dbTxn.id },
      update: {},
      create: {
        transactionId: dbTxn.id,
        receiptNumber: receiptNo,
        pdfUrl: `/receipts/${receiptNo}.pdf`,
      },
    });

    const resolvedStudentId =
      params.studentId !== 'UNKNOWN' ? params.studentId : (dbOrder.metadata as any)?.studentId || 'UNKNOWN';
    const resolvedLedgerId = params.studentFeeLedgerId || (dbOrder.metadata as any)?.studentFeeLedgerId;

    const targetLedger = await this.ensureStudentLedgerUnlocked(tx, {
      studentId: resolvedStudentId,
      studentFeeLedgerId: resolvedLedgerId,
      tenantId: params.tenantId || dbOrder.tenantId || null,
      verifiedAmount: params.verifiedAmount,
      currency: params.currency,
      razorpayPaymentId: params.razorpayPaymentId,
      transactionNumber: dbTxn.transactionNumber,
      receiptNumber: dbReceipt.receiptNumber,
      receiptUrl: dbReceipt.pdfUrl,
      paymentFor: params.paymentFor || (dbOrder.metadata as any)?.paymentFor || 'Online Fee Clearance via Razorpay',
      paymentMethod: params.paymentMethod || 'RAZORPAY_GATEWAY',
    });

    await this.recordOrderAttempt(tx, {
      orderId: dbOrder.id,
      status: 'SUCCESS',
      ipAddress: params.ipAddress,
    });

    await this.recordPaymentAuditLog(tx, {
      tenantId: params.tenantId || dbOrder.tenantId || null,
      userId: resolvedStudentId !== 'UNKNOWN' ? resolvedStudentId : null,
      action: 'PAYMENT_SETTLED_UNLOCKED',
      entityName: 'PaymentTransactions',
      entityId: dbTxn.id,
      newData: {
        razorpayOrderId: params.razorpayOrderId,
        razorpayPaymentId: params.razorpayPaymentId,
        amount: params.verifiedAmount,
        currency: params.currency,
        ledgerId: targetLedger?.id || null,
        ledgerStatus: targetLedger?.status || null,
        source: params.source,
      },
      ipAddress: params.ipAddress,
    });

    return {
      alreadySettled: false,
      order: dbOrder,
      transaction: dbTxn,
      receipt: dbReceipt,
      ledger: targetLedger,
    };
  }

  private async recordRazorpayFailure(
    tx: any,
    params: {
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      studentId?: string;
      tenantId?: string | null;
      amount?: number;
      ipAddress: string;
      attemptStatus: 'FAILED' | 'DISMISSED';
      failureReason: string;
      metadata?: Record<string, any>;
    },
  ) {
    const provider = await this.ensureRazorpayProvider(tx, process.env.RAZORPAY_KEY_ID);
    const effectiveOrderKey =
      params.razorpayOrderId?.trim() ||
      `ord_fail_${Date.now()}_${randomBytes(3).toString('hex')}`;

    const existingOrder = await tx.paymentOrders.findUnique({
      where: { razorpayOrderId: effectiveOrderKey },
    });

    const amountVal = Number.isFinite(Number(params.amount)) && Number(params.amount) > 0
      ? Number(params.amount)
      : Number(existingOrder?.amount || 0);

    const updatedMeta = {
      ...((existingOrder?.metadata as Record<string, any>) || {}),
      ...(params.metadata || {}),
      studentId: params.studentId || (existingOrder?.metadata as any)?.studentId || null,
      lastFailureReason: params.failureReason,
      lastFailedAt: new Date().toISOString(),
    };

    let dbOrder;
    if (existingOrder) {
      dbOrder = existingOrder.status === 'SUCCESS'
        ? existingOrder
        : await tx.paymentOrders.update({
          where: { id: existingOrder.id },
          data: {
            status: 'FAILED',
            metadata: updatedMeta,
          },
        });
    } else {
      dbOrder = await tx.paymentOrders.create({
        data: {
          tenantId: params.tenantId || null,
          providerId: provider.id,
          orderNumber: `ORD-FAIL-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`,
          amount: amountVal,
          currency: 'INR',
          status: 'FAILED',
          razorpayOrderId: effectiveOrderKey,
          metadata: updatedMeta,
        },
      });
    }

    const attemptCount = await tx.paymentAttempts.count({
      where: { orderId: dbOrder.id },
    });

    const attempt = await tx.paymentAttempts.create({
      data: {
        orderId: dbOrder.id,
        attemptNumber: attemptCount + 1,
        ipAddress: params.ipAddress,
        status: params.attemptStatus,
      },
    });

    let failedTxn = null;
    if (dbOrder.status !== 'SUCCESS') {
      const candidatePaymentId = params.razorpayPaymentId?.trim();
      const existingPayment = candidatePaymentId
        ? await tx.paymentTransactions.findUnique({ where: { razorpayPaymentId: candidatePaymentId } })
        : null;

      if (existingPayment && existingPayment.status === 'SUCCESS') {
        failedTxn = existingPayment;
      } else {
        const finalPaymentId =
          candidatePaymentId ||
          `fail_${effectiveOrderKey}_${Date.now()}_${randomBytes(3).toString('hex')}`;
        const txnNumber = `RZP-FAIL-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`;

        failedTxn = await tx.paymentTransactions.upsert({
          where: { razorpayPaymentId: finalPaymentId },
          update: {
            status: 'FAILED',
            failureReason: params.failureReason,
            paidAt: new Date(),
          },
          create: {
            orderId: dbOrder.id,
            transactionNumber: txnNumber,
            razorpayPaymentId: finalPaymentId,
            paymentMethod: 'RAZORPAY_GATEWAY',
            amount: amountVal,
            fee: 0,
            tax: 0,
            status: 'FAILED',
            failureReason: params.failureReason,
            paidAt: new Date(),
          },
        });
      }
    }

    await this.recordPaymentAuditLog(tx, {
      tenantId: params.tenantId || dbOrder.tenantId || null,
      userId: params.studentId || (dbOrder.metadata as any)?.studentId || null,
      action: params.attemptStatus === 'DISMISSED' ? 'PAYMENT_DISMISSED' : 'PAYMENT_FAILED',
      entityName: 'PaymentOrders',
      entityId: dbOrder.id,
      newData: {
        razorpayOrderId: effectiveOrderKey,
        razorpayPaymentId: failedTxn?.razorpayPaymentId || params.razorpayPaymentId || null,
        attemptId: attempt.id,
        attemptStatus: params.attemptStatus,
        failureReason: params.failureReason,
      },
      ipAddress: params.ipAddress,
    });

    return { dbOrder, attempt, failedTxn };
  }

  // Creates verified Razorpay Order ID for students & institutions and persists PaymentOrders + PaymentAttempts
  @UseGuards(JwtAuthGuard)
  @Post('finance/razorpay/create-order')
  async createRazorpayOrder(
    @Req() req: any,
    @Body() body: { amount: number; currency?: string; receipt?: string; notes?: any; studentFeeLedgerId?: string; isTestOrder?: boolean },
  ) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'FINANCE', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to create payment order.');
    }
    const isCampusRole = ['COLLEGE_ADMIN', 'SCHOOL_ADMIN'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (isCampusRole && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    const amountNum = Number(body?.amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      throw new BadRequestException('A positive payment amount is required.');
    }

    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key_id || !key_secret) {
      throw new ServiceUnavailableException('Payment gateway is not configured.');
    }

    const currency = String(body?.currency || 'INR').toUpperCase();
    const amountInPaise = Math.round(amountNum * 100);
    const receipt = body?.receipt || `rcpt_${Date.now().toString().slice(-8)}`;
    const isSimulated = Boolean(body?.isTestOrder && key_id.startsWith('rzp_test_'));

    let order: any;
    try {
      if (isSimulated) {
        order = {
          id: `order_test_${Date.now()}_${randomBytes(3).toString('hex')}`,
          amount: amountInPaise,
          currency,
          receipt,
        };
      } else {
        const Razorpay = require('razorpay');
        const instance = new Razorpay({ key_id, key_secret });
        order = await instance.orders.create({
          amount: amountInPaise,
          currency,
          receipt,
          notes: body?.notes || { platform: 'ISML Enterprise LMS' },
        });
      }
    } catch {
      throw new ServiceUnavailableException('Failed to initialize Razorpay order.');
    }

    const effectiveStudentId = userRole === 'STUDENT' ? req.user?.sub : (body?.notes?.studentId || req.user?.sub || null);
    const clientIp = this.extractClientIp(req);

    try {
      const persisted = await this.prisma.$transaction(async (tx: any) => {
        const provider = await this.ensureRazorpayProvider(tx, key_id);
        const dbOrder = await tx.paymentOrders.create({
          data: {
            tenantId: jwtTenantId || (body?.notes?.tenantId ? String(body.notes.tenantId) : null),
            providerId: provider.id,
            orderNumber: `ORD-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`,
            amount: amountNum,
            currency,
            status: 'CREATED',
            razorpayOrderId: order.id,
            metadata: {
              receipt: order.receipt,
              studentId: effectiveStudentId,
              createdByUserId: req.user?.sub || null,
              userRole,
              studentFeeLedgerId: body?.studentFeeLedgerId || body?.notes?.studentFeeLedgerId || null,
              paymentFor: body?.notes?.paymentFor || null,
              notes: body?.notes || { platform: 'ISML Enterprise LMS' },
              isTestMode: key_id.startsWith('rzp_test_'),
              isSimulatedTestOrder: isSimulated,
            },
          },
        });

        await tx.paymentAttempts.create({
          data: {
            orderId: dbOrder.id,
            attemptNumber: 1,
            ipAddress: clientIp,
            status: 'ATTEMPTED',
          },
        });

        await this.recordPaymentAuditLog(tx, {
          tenantId: dbOrder.tenantId,
          userId: effectiveStudentId,
          action: 'PAYMENT_INITIATED',
          entityName: 'PaymentOrders',
          entityId: dbOrder.id,
          newData: {
            razorpayOrderId: order.id,
            orderNumber: dbOrder.orderNumber,
            amount: amountNum,
            currency,
            studentFeeLedgerId: body?.studentFeeLedgerId || body?.notes?.studentFeeLedgerId || null,
          },
          ipAddress: clientIp,
        });

        return dbOrder;
      });

      return {
        status: 'success',
        data: {
          orderId: order.id,
          dbOrderId: persisted.id,
          orderNumber: persisted.orderNumber,
          amount: order.amount,
          currency: order.currency,
          receipt: order.receipt,
          keyId: key_id,
        },
      };
    } catch {
      throw new ServiceUnavailableException('Failed to persist payment order.');
    }
  }

  // Cryptographic Signature Verification & Atomic DB Ledger Settlement (Idempotent)
  @UseGuards(JwtAuthGuard)
  @Post('finance/razorpay/verify-payment')
  async verifyRazorpayPayment(@Req() req: any, @Body() body: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature?: string;
    studentId?: string;
    studentFeeLedgerId?: string;
    amountPaid?: number;
    paymentFor?: string;
    isTestOrder?: boolean;
  }) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'FINANCE', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to verify payment.');
    }
    if (userRole === 'STUDENT' && !req.user?.sub) {
      throw new ForbiddenException('Missing student identity.');
    }
    const isCampusRole = ['COLLEGE_ADMIN', 'SCHOOL_ADMIN'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (isCampusRole && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    if (!body?.razorpay_order_id || !body?.razorpay_payment_id) {
      throw new BadRequestException('Missing required Razorpay verification fields.');
    }

    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key_id || !key_secret) {
      throw new ServiceUnavailableException('Payment gateway is not configured.');
    }

    const hasSignature = typeof body.razorpay_signature === 'string' && body.razorpay_signature.length > 0;
    const preliminaryTestOrder = this.isSimulatedTestOrder(body.razorpay_order_id, key_id, body.isTestOrder);

    if (!hasSignature && !preliminaryTestOrder) {
      throw new BadRequestException('Missing required Razorpay verification fields.');
    }

    if (hasSignature) {
      const generatedSignature = createHmac('sha256', key_secret)
        .update(`${body.razorpay_order_id}|${body.razorpay_payment_id}`)
        .digest('hex');

      const sigBuf = Buffer.from(String(body.razorpay_signature), 'utf8');
      const genBuf = Buffer.from(generatedSignature, 'utf8');
      const isSignatureValid = sigBuf.length === genBuf.length && timingSafeEqual(sigBuf, genBuf);

      if (!isSignatureValid) {
        const clientIp = this.extractClientIp(req);
        const badSigOrder =
          typeof this.prisma.paymentOrders?.findUnique === 'function'
            ? await this.prisma.paymentOrders
              .findUnique({ where: { razorpayOrderId: body.razorpay_order_id } })
              .catch(() => null)
            : null;
        await this.recordOrderAttempt(this.prisma, {
          orderId: badSigOrder?.id,
          status: 'INVALID_SIGNATURE',
          ipAddress: clientIp,
        });
        await this.recordPaymentAuditLog(this.prisma, {
          tenantId: jwtTenantId || badSigOrder?.tenantId || null,
          userId: req.user?.sub || null,
          action: 'PAYMENT_INVALID_SIGNATURE',
          entityName: 'PaymentOrders',
          entityId: badSigOrder?.id || body.razorpay_order_id,
          newData: {
            razorpayOrderId: body.razorpay_order_id,
            razorpayPaymentId: body.razorpay_payment_id,
          },
          ipAddress: clientIp,
        });
        return {
          status: 'error',
          code: 'INVALID_SIGNATURE',
          message: 'Cryptographic HMAC signature verification failed. Potential payment tampering detected.',
        };
      }
    }

    // Idempotency check: if already verified with SUCCESS, ensure ledger is unlocked and return existing receipt cleanly
    if (this.prisma.paymentTransactions?.findUnique) {
      const existingTxn = await this.prisma.paymentTransactions.findUnique({
        where: { razorpayPaymentId: body.razorpay_payment_id },
        include: { receipt: true, order: true },
      });
      if (existingTxn && existingTxn.status === 'SUCCESS') {
        const orderMeta = (existingTxn.order?.metadata as Record<string, any>) || {};
        if (userRole === 'STUDENT' && orderMeta.studentId && orderMeta.studentId !== req.user.sub) {
          throw new ForbiddenException('Cannot verify payment for another student.');
        }
        if (isCampusRole && existingTxn.order?.tenantId && existingTxn.order.tenantId !== jwtTenantId) {
          throw new ForbiddenException('Cannot verify payment for another tenant.');
        }
        const resolvedStuId = userRole === 'STUDENT' ? req.user.sub : (body.studentId || orderMeta.studentId || null);
        const resolvedLedId = body.studentFeeLedgerId || orderMeta.studentFeeLedgerId || null;
        let ensuredLedger: any = null;
        if (resolvedStuId && typeof this.prisma.$transaction === 'function' && this.prisma.studentFeeLedgers) {
          ensuredLedger = await this.prisma
            .$transaction((tx: any) =>
              this.ensureStudentLedgerUnlocked(tx, {
                studentId: resolvedStuId,
                studentFeeLedgerId: resolvedLedId,
                tenantId: jwtTenantId || existingTxn.order?.tenantId || null,
                verifiedAmount: Number(existingTxn.amount || 0),
                currency: existingTxn.order?.currency || 'INR',
                razorpayPaymentId: existingTxn.razorpayPaymentId,
                transactionNumber: existingTxn.transactionNumber,
                receiptNumber: existingTxn.receipt?.receiptNumber || null,
                receiptUrl: existingTxn.receipt?.pdfUrl || null,
                paymentFor: body.paymentFor || orderMeta.paymentFor || 'Online Fee Clearance via Razorpay',
                paymentMethod: existingTxn.paymentMethod || 'RAZORPAY_GATEWAY',
              }),
            )
            .catch(() => null);
        }
        return {
          status: 'success',
          verified: true,
          idempotent: true,
          data: {
            receiptNo: existingTxn.receipt?.receiptNumber || `RCP-${existingTxn.id.slice(0, 8).toUpperCase()}`,
            transactionRef: existingTxn.transactionNumber,
            paymentId: existingTxn.razorpayPaymentId,
            orderId: existingTxn.order?.razorpayOrderId || body.razorpay_order_id,
            amountPaid: Number(existingTxn.amount),
            status: 'SUCCESS',
            retailFeePaid: true,
            feePaid: true,
            ledgerId: ensuredLedger?.id || resolvedLedId || null,
            pdfUrl: existingTxn.receipt?.pdfUrl || null,
            clearedAt: existingTxn.paidAt.toISOString(),
          },
        };
      }
    }

    const existingDbOrder = this.prisma.paymentOrders?.findUnique
      ? await this.prisma.paymentOrders.findUnique({ where: { razorpayOrderId: body.razorpay_order_id } })
      : null;
    const clientIp = this.extractClientIp(req);

    const isTestOrder = this.isSimulatedTestOrder(
      body.razorpay_order_id,
      key_id,
      body.isTestOrder,
      existingDbOrder?.metadata,
    );

    let rzpOrder: any = null;
    let rzpPayment: any = null;
    let verifiedAmount = 0;
    let verifiedCurrency = 'INR';
    let paymentMethod = 'RAZORPAY_GATEWAY';
    let fee = 0;
    let tax = 0;

    if (isTestOrder) {
      verifiedAmount = Number(body.amountPaid ?? existingDbOrder?.amount ?? 0);
      if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0) {
        throw new BadRequestException('Invalid verified payment amount.');
      }
      verifiedCurrency = String(existingDbOrder?.currency || 'INR').toUpperCase();
      paymentMethod = 'RAZORPAY_TEST';
    } else {
      try {
        const Razorpay = require('razorpay');
        const instance = new Razorpay({ key_id, key_secret });
        [rzpOrder, rzpPayment] = await Promise.all([
          instance.orders.fetch(body.razorpay_order_id),
          instance.payments.fetch(body.razorpay_payment_id),
        ]);
      } catch {
        await this.recordOrderAttempt(this.prisma, {
          orderId: existingDbOrder?.id,
          status: 'VERIFY_RETRY_FAILED',
          ipAddress: clientIp,
        });
        await this.recordPaymentAuditLog(this.prisma, {
          tenantId: jwtTenantId || existingDbOrder?.tenantId || null,
          userId: req.user?.sub || null,
          action: 'PAYMENT_VERIFY_NETWORK_DROP',
          entityName: 'PaymentOrders',
          entityId: existingDbOrder?.id || body.razorpay_order_id,
          newData: {
            razorpayOrderId: body.razorpay_order_id,
            razorpayPaymentId: body.razorpay_payment_id,
            reason: 'RAZORPAY_GATEWAY_UNREACHABLE',
          },
          ipAddress: clientIp,
        });
        throw new ServiceUnavailableException('Unable to verify payment with Razorpay.');
      }

      if (!rzpOrder || !rzpPayment || rzpPayment.order_id !== body.razorpay_order_id) {
        await this.recordOrderAttempt(this.prisma, {
          orderId: existingDbOrder?.id,
          status: 'VERIFY_REJECTED',
          ipAddress: clientIp,
        });
        throw new BadRequestException('Payment does not belong to the specified order.');
      }
      if (!['captured', 'authorized'].includes(String(rzpPayment.status || '').toLowerCase())) {
        await this.recordOrderAttempt(this.prisma, {
          orderId: existingDbOrder?.id,
          status: 'VERIFY_REJECTED',
          ipAddress: clientIp,
        });
        throw new BadRequestException('Payment is not in a settleable state.');
      }
      verifiedCurrency = String(rzpPayment.currency || rzpOrder.currency || '').toUpperCase();
      if (verifiedCurrency !== 'INR') {
        throw new BadRequestException('Unsupported payment currency.');
      }
      if (rzpOrder.amount !== undefined && Number(rzpPayment.amount) !== Number(rzpOrder.amount)) {
        throw new BadRequestException('Payment amount does not match order amount.');
      }
      verifiedAmount = Number(rzpPayment.amount) / 100;
      if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0) {
        throw new BadRequestException('Invalid verified payment amount.');
      }
      paymentMethod = String(rzpPayment.method || 'RAZORPAY_GATEWAY').toUpperCase();
      fee = rzpPayment.fee ? Number(rzpPayment.fee) / 100 : 0;
      tax = rzpPayment.tax ? Number(rzpPayment.tax) / 100 : 0;
    }

    const effectiveStudentId = userRole === 'STUDENT' ? req.user.sub : (body.studentId || (existingDbOrder?.metadata as any)?.studentId || req.user?.sub || 'UNKNOWN');
    const requestedLedgerId = body.studentFeeLedgerId || (existingDbOrder?.metadata as any)?.studentFeeLedgerId;

    if (requestedLedgerId) {
      const existingFeeTxn = this.prisma.feePaymentTransactions?.findFirst
        ? await this.prisma.feePaymentTransactions.findFirst({
          where: { paymentGatewayTxnId: body.razorpay_payment_id },
        })
        : null;

      if (existingFeeTxn && existingFeeTxn.paymentStatus === 'SUCCESS') {
        if (userRole === 'STUDENT' && existingFeeTxn.studentUserId !== req.user.sub) {
          throw new ForbiddenException('Cannot verify payment for another student.');
        }
        if (isCampusRole && existingFeeTxn.tenantId && existingFeeTxn.tenantId !== jwtTenantId) {
          throw new ForbiddenException('Cannot verify payment for another tenant.');
        }
        return {
          status: 'success',
          verified: true,
          idempotent: true,
          data: {
            receiptNo: existingFeeTxn.receiptNumber || `RCP-${existingFeeTxn.id.slice(0, 8).toUpperCase()}`,
            transactionRef: existingFeeTxn.transactionReference,
            paymentId: body.razorpay_payment_id,
            orderId: body.razorpay_order_id,
            amountPaid: Number(existingFeeTxn.amount),
            status: 'SUCCESS',
            pdfUrl: existingFeeTxn.receiptUrl || null,
            clearedAt: existingFeeTxn.paidAt.toISOString(),
          },
        };
      }

      const ledger = await this.prisma.studentFeeLedgers.findUnique({
        where: { id: requestedLedgerId },
      });
      if (!ledger) {
        throw new NotFoundException('Student fee ledger not found.');
      }
      if (userRole === 'STUDENT' && ledger.studentUserId !== req.user.sub) {
        throw new ForbiddenException('Cannot verify payment for another student.');
      }
      if (userRole === 'PARENT') {
        const link = await this.prisma.parentStudentLinks.findFirst({
          where: { parentUserId: req.user.sub, studentUserId: ledger.studentUserId },
        });
        if (!link) {
          throw new ForbiddenException('Parent is not linked to this student fee ledger.');
        }
      }
      if (isCampusRole && ledger.tenantId !== jwtTenantId) {
        throw new ForbiddenException('Cannot verify payment for another tenant.');
      }
    }

    let settled: any;
    try {
      settled = await this.prisma.$transaction((tx: any) =>
        this.settleRazorpayPayment(tx, {
          razorpayOrderId: body.razorpay_order_id,
          razorpayPaymentId: body.razorpay_payment_id,
          verifiedAmount,
          currency: verifiedCurrency,
          paymentMethod,
          fee,
          tax,
          studentId: effectiveStudentId,
          studentFeeLedgerId: requestedLedgerId,
          tenantId: jwtTenantId || existingDbOrder?.tenantId || null,
          paymentFor: body.paymentFor,
          keyId: key_id,
          ipAddress: clientIp,
          source: 'verify-payment',
        }),
      );
    } catch {
      await this.recordOrderAttempt(this.prisma, {
        orderId: existingDbOrder?.id,
        status: 'SETTLE_ERROR',
        ipAddress: clientIp,
      });
      throw new ServiceUnavailableException('Unable to settle payment ledger.');
    }

    if (!settled.alreadySettled) {
      PortalsDataController.broadcastEvent('STUDENT_FEE_PAYMENT_SUCCESS', {
        studentId: effectiveStudentId,
        paymentId: body.razorpay_payment_id,
        receiptNo: settled.receipt.receiptNumber,
        amount: Number(settled.transaction.amount),
        retailFeePaid: true,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      status: 'success',
      verified: true,
      ...(settled.alreadySettled ? { idempotent: true } : {}),
      data: {
        receiptNo: settled.receipt.receiptNumber,
        transactionRef: settled.transaction.transactionNumber,
        paymentId: settled.transaction.razorpayPaymentId,
        orderId: body.razorpay_order_id,
        amountPaid: Number(settled.transaction.amount),
        status: 'SUCCESS',
        retailFeePaid: true,
        feePaid: true,
        ledgerId: settled.ledger?.id || requestedLedgerId || null,
        pdfUrl: settled.receipt.pdfUrl,
        clearedAt: settled.transaction.paidAt.toISOString(),
      },
    };
  }

  // Failure & Abandonment Tracking (Ensures zero dropped payments or silent failures in DB)
  @UseGuards(JwtAuthGuard)
  @Post('finance/razorpay/log-failure')
  async logRazorpayFailure(@Req() req: any, @Body() body: {
    orderId?: string;
    razorpayOrderId?: string;
    paymentId?: string;
    razorpayPaymentId?: string;
    studentId?: string;
    reason?: string;
    errorCode?: string;
    errorDescription?: string;
    step?: string;
    amount?: number;
    status?: string;
  }) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'FINANCE', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to log payment failure.');
    }
    const loggedStudentId = userRole === 'STUDENT' ? req.user?.sub : (body?.studentId || req.user?.sub);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId || null;

    const reasonText = String(body?.reason || body?.errorDescription || body?.errorCode || 'PAYMENT_FAILED');
    const isDismissed = /dismiss|abandon|cancel|closed/i.test(reasonText) || String(body?.status || '').toUpperCase() === 'DISMISSED';
    const attemptStatus: 'FAILED' | 'DISMISSED' = isDismissed ? 'DISMISSED' : 'FAILED';
    const failureReason = [body?.errorCode, body?.reason, body?.errorDescription, body?.step]
      .filter(Boolean)
      .join(' | ') || 'Client checkout failure or dismissal';

    console.error('⚠️ [RAZORPAY PAYMENT FAILED / ABANDONED]:', {
      orderId: body?.orderId || body?.razorpayOrderId,
      paymentId: body?.paymentId || body?.razorpayPaymentId,
      studentId: loggedStudentId,
      code: body?.errorCode,
      description: body?.errorDescription || body?.reason,
      attemptStatus,
      timestamp: new Date().toISOString(),
    });

    let persisted: any = null;
    try {
      persisted = await this.prisma.$transaction((tx: any) =>
        this.recordRazorpayFailure(tx, {
          razorpayOrderId: body?.orderId || body?.razorpayOrderId,
          razorpayPaymentId: body?.paymentId || body?.razorpayPaymentId,
          studentId: loggedStudentId,
          tenantId: jwtTenantId,
          amount: body?.amount,
          ipAddress: this.extractClientIp(req),
          attemptStatus,
          failureReason,
          metadata: {
            errorCode: body?.errorCode || null,
            errorDescription: body?.errorDescription || null,
            step: body?.step || null,
            reportedByRole: userRole,
          },
        }),
      );
    } catch {
      throw new ServiceUnavailableException('Unable to persist payment failure audit log.');
    }

    return {
      status: 'logged',
      attemptStatus,
      orderId: persisted.dbOrder.razorpayOrderId,
      attemptId: persisted.attempt.id,
      transactionId: persisted.failedTxn?.id || null,
      message: 'Payment failure safely tracked in database audit logs for financial reconciliation.',
    };
  }

  // Slow-network Recovery & Order Status Reconciliation
  @UseGuards(JwtAuthGuard)
  @Get('finance/razorpay/reconcile/:orderId')
  async reconcileRazorpayOrder(@Req() req: any, @Param('orderId') orderId: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'FINANCE', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to reconcile payment order.');
    }
    const isCampusRole = ['COLLEGE_ADMIN', 'SCHOOL_ADMIN'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (isCampusRole && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }
    if (!orderId?.trim()) {
      throw new BadRequestException('Order ID is required.');
    }

    let dbOrder = await this.prisma.paymentOrders.findFirst({
      where: {
        OR: [
          { razorpayOrderId: orderId },
          { id: orderId },
          { orderNumber: orderId },
        ],
      },
      include: {
        transactions: {
          orderBy: { paidAt: 'desc' },
          take: 5,
          include: { receipt: true },
        },
        attempts: {
          orderBy: { attemptedAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!dbOrder) {
      throw new NotFoundException('Payment order not found.');
    }

    const orderMeta = (dbOrder.metadata as Record<string, any>) || {};
    if (isCampusRole && dbOrder.tenantId && dbOrder.tenantId !== jwtTenantId) {
      throw new ForbiddenException('Cannot reconcile payment order for another tenant.');
    }
    if (userRole === 'STUDENT' && orderMeta.studentId && orderMeta.studentId !== req.user?.sub) {
      throw new ForbiddenException('Cannot reconcile payment order for another student.');
    }
    if (userRole === 'PARENT' && orderMeta.studentId) {
      const link = await this.prisma.parentStudentLinks.findFirst({
        where: { parentUserId: req.user.sub, studentUserId: orderMeta.studentId },
      });
      if (!link) {
        throw new ForbiddenException('Parent is not linked to this student payment order.');
      }
    }

    let recovered = false;
    let latestTxn = dbOrder.transactions?.find((t: any) => t.status === 'SUCCESS') || dbOrder.transactions?.[0] || null;
    let receipt = latestTxn?.receipt || null;
    let unlockedLedgerId: string | null = orderMeta.studentFeeLedgerId || null;

    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    const alreadySettledInDb = dbOrder.status === 'SUCCESS' || latestTxn?.status === 'SUCCESS';
    const clientIp = this.extractClientIp(req);

    if (alreadySettledInDb) {
      // Ensure retail/student fee ledger is unlocked even if prior settlement had no ledger
      const resolvedStuId = orderMeta.studentId || (userRole === 'STUDENT' ? req.user?.sub : null);
      if (resolvedStuId && typeof this.prisma.$transaction === 'function' && this.prisma.studentFeeLedgers) {
        const ensured = await this.prisma
          .$transaction((tx: any) =>
            this.ensureStudentLedgerUnlocked(tx, {
              studentId: String(resolvedStuId),
              studentFeeLedgerId: orderMeta.studentFeeLedgerId || undefined,
              tenantId: dbOrder!.tenantId || jwtTenantId || null,
              verifiedAmount: Number(latestTxn?.amount || dbOrder!.amount || 0),
              currency: dbOrder!.currency || 'INR',
              razorpayPaymentId: latestTxn?.razorpayPaymentId || null,
              transactionNumber: latestTxn?.transactionNumber || null,
              receiptNumber: receipt?.receiptNumber || null,
              receiptUrl: receipt?.pdfUrl || null,
              paymentFor: orderMeta.paymentFor || 'Online Fee Clearance via Razorpay',
              paymentMethod: latestTxn?.paymentMethod || 'RAZORPAY_GATEWAY',
            }),
          )
          .catch(() => null);
        if (ensured?.id) unlockedLedgerId = ensured.id;
      }
    } else if (key_id && key_secret && !this.isSimulatedTestOrder(dbOrder.razorpayOrderId, key_id, false, orderMeta)) {
      try {
        const Razorpay = require('razorpay');
        const instance = new Razorpay({ key_id, key_secret });
        const [rzpOrder, rzpPayments] = await Promise.all([
          instance.orders.fetch(dbOrder.razorpayOrderId),
          instance.orders.fetchPayments(dbOrder.razorpayOrderId),
        ]);
        const items = Array.isArray(rzpPayments?.items) ? rzpPayments.items : [];
        const paidPayment = items.find((p: any) =>
          ['captured', 'authorized'].includes(String(p.status || '').toLowerCase()),
        );

        if (paidPayment && (String(rzpOrder?.status || '').toLowerCase() === 'paid' || String(paidPayment.status).toLowerCase() === 'captured' || String(paidPayment.status).toLowerCase() === 'authorized')) {
          const verifiedAmount = Number(paidPayment.amount) / 100;
          const settled = await this.prisma.$transaction((tx: any) =>
            this.settleRazorpayPayment(tx, {
              razorpayOrderId: dbOrder!.razorpayOrderId,
              razorpayPaymentId: paidPayment.id,
              verifiedAmount: Number.isFinite(verifiedAmount) && verifiedAmount > 0 ? verifiedAmount : Number(dbOrder!.amount),
              currency: String(paidPayment.currency || dbOrder!.currency || 'INR').toUpperCase(),
              paymentMethod: String(paidPayment.method || 'RAZORPAY_GATEWAY').toUpperCase(),
              fee: paidPayment.fee ? Number(paidPayment.fee) / 100 : 0,
              tax: paidPayment.tax ? Number(paidPayment.tax) / 100 : 0,
              studentId: String(orderMeta.studentId || req.user?.sub || 'UNKNOWN'),
              studentFeeLedgerId: orderMeta.studentFeeLedgerId || undefined,
              tenantId: dbOrder!.tenantId || jwtTenantId || null,
              paymentFor: orderMeta.paymentFor || undefined,
              keyId: key_id,
              ipAddress: clientIp,
              source: 'reconcile',
            }),
          );
          dbOrder = { ...dbOrder, status: 'SUCCESS' };
          latestTxn = settled.transaction;
          receipt = settled.receipt;
          unlockedLedgerId = settled.ledger?.id || unlockedLedgerId;
          recovered = !settled.alreadySettled;

          if (recovered) {
            PortalsDataController.broadcastEvent('STUDENT_FEE_PAYMENT_SUCCESS', {
              studentId: orderMeta.studentId || req.user?.sub,
              paymentId: paidPayment.id,
              receiptNo: receipt.receiptNumber,
              amount: Number(latestTxn.amount),
              retailFeePaid: true,
              timestamp: new Date().toISOString(),
            });
          }
        }
      } catch {
        // Gateway unreachable: fall back gracefully to current DB status
      }
    }

    const isSettled = dbOrder.status === 'SUCCESS' || latestTxn?.status === 'SUCCESS';

    return {
      status: 'success',
      data: {
        orderId: dbOrder.razorpayOrderId,
        dbOrderId: dbOrder.id,
        orderNumber: dbOrder.orderNumber,
        orderStatus: dbOrder.status,
        amount: Number(dbOrder.amount),
        currency: dbOrder.currency,
        settled: isSettled,
        retailFeePaid: isSettled,
        feePaid: isSettled,
        ledgerId: unlockedLedgerId,
        recovered,
        latestTransaction: latestTxn
          ? {
            id: latestTxn.id,
            transactionNumber: latestTxn.transactionNumber,
            razorpayPaymentId: latestTxn.razorpayPaymentId,
            paymentMethod: latestTxn.paymentMethod,
            amount: Number(latestTxn.amount),
            status: latestTxn.status,
            failureReason: latestTxn.failureReason,
            paidAt: latestTxn.paidAt,
          }
          : null,
        receipt: receipt
          ? {
            id: receipt.id,
            receiptNumber: receipt.receiptNumber,
            pdfUrl: receipt.pdfUrl,
            issuedAt: receipt.issuedAt,
          }
          : null,
      },
    };
  }

  // Server-to-Server Razorpay Webhook Receiver (HMAC Verified + Idempotent PaymentWebhooks Audit)
  @Post('finance/razorpay/webhook')
  async handleRazorpayWebhook(
    @Req() req: any,
    @Body() body: any,
    @Headers('x-razorpay-signature') signatureHeader?: string,
  ) {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      throw new ServiceUnavailableException('Razorpay webhook secret is not configured.');
    }

    const signature = signatureHeader || req?.headers?.['x-razorpay-signature'];
    if (!signature || typeof signature !== 'string') {
      throw new ForbiddenException('Missing x-razorpay-signature header.');
    }

    const rawBuffer = Buffer.isBuffer(req?.rawBody)
      ? req.rawBody
      : Buffer.from(typeof req?.rawBody === 'string' ? req.rawBody : JSON.stringify(body ?? {}), 'utf8');

    const expectedSignature = createHmac('sha256', webhookSecret).update(rawBuffer).digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSignature, 'utf8');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      throw new ForbiddenException('Invalid Razorpay webhook signature.');
    }

    const event = String(body?.event || 'unknown');
    const paymentEntity = body?.payload?.payment?.entity;
    const orderEntity = body?.payload?.order?.entity;

    const headerEventId = req?.headers?.['x-razorpay-event-id'];
    const fallbackFingerprint = createHash('sha256')
      .update(`${event}|${paymentEntity?.id || ''}|${orderEntity?.id || ''}|${body?.created_at || ''}`)
      .digest('hex')
      .slice(0, 24);
    const eventId = String(headerEventId || body?.id || body?.event_id || `evt_${fallbackFingerprint}`);
    const webhookId = String(req?.headers?.['x-razorpay-webhook-id'] || `wh_${eventId}`);

    const existingWebhook = await this.prisma.paymentWebhooks.findUnique({
      where: { eventId },
    });
    if (existingWebhook && existingWebhook.processedStatus === 'PROCESSED') {
      return {
        status: 'ok',
        idempotent: true,
        eventId,
        event,
      };
    }

    if (!existingWebhook) {
      try {
        await this.prisma.paymentWebhooks.create({
          data: {
            webhookId,
            eventId,
            event,
            payload: body ?? {},
            processedStatus: 'PENDING',
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          const raced = await this.prisma.paymentWebhooks.findUnique({ where: { eventId } });
          if (raced?.processedStatus === 'PROCESSED') {
            return { status: 'ok', idempotent: true, eventId, event };
          }
        } else {
          throw new ServiceUnavailableException('Unable to record webhook event.');
        }
      }
    }

    const rzpOrderId = paymentEntity?.order_id || orderEntity?.id;
    const rzpPaymentId = paymentEntity?.id;
    const notes = paymentEntity?.notes || orderEntity?.notes || {};

    try {
      if (event === 'payment.captured' || event === 'order.paid') {
        if (rzpOrderId && rzpPaymentId) {
          const existingDbOrder = await this.prisma.paymentOrders.findUnique({
            where: { razorpayOrderId: rzpOrderId },
          });
          const orderMeta = (existingDbOrder?.metadata as Record<string, any>) || {};
          const verifiedAmount = paymentEntity?.amount
            ? Number(paymentEntity.amount) / 100
            : Number(existingDbOrder?.amount || 0);
          const studentId = String(notes?.studentId || orderMeta?.studentId || 'UNKNOWN');

          const settled = await this.prisma.$transaction(async (tx: any) => {
            const res = await this.settleRazorpayPayment(tx, {
              razorpayOrderId: rzpOrderId,
              razorpayPaymentId: rzpPaymentId,
              verifiedAmount,
              currency: String(paymentEntity?.currency || existingDbOrder?.currency || 'INR').toUpperCase(),
              paymentMethod: String(paymentEntity?.method || 'RAZORPAY_GATEWAY').toUpperCase(),
              fee: paymentEntity?.fee ? Number(paymentEntity.fee) / 100 : 0,
              tax: paymentEntity?.tax ? Number(paymentEntity.tax) / 100 : 0,
              studentId,
              studentFeeLedgerId: notes?.studentFeeLedgerId || orderMeta?.studentFeeLedgerId || undefined,
              tenantId: existingDbOrder?.tenantId || notes?.tenantId || null,
              paymentFor: notes?.paymentFor || orderMeta?.paymentFor || undefined,
              keyId: process.env.RAZORPAY_KEY_ID,
              ipAddress: this.extractClientIp(req),
              source: 'webhook',
            });

            await tx.paymentWebhooks.update({
              where: { eventId },
              data: {
                processedStatus: 'PROCESSED',
                processedAt: new Date(),
              },
            });

            return res;
          });

          if (!settled.alreadySettled) {
            PortalsDataController.broadcastEvent('STUDENT_FEE_PAYMENT_SUCCESS', {
              studentId,
              paymentId: rzpPaymentId,
              receiptNo: settled.receipt.receiptNumber,
              amount: Number(settled.transaction.amount),
              timestamp: new Date().toISOString(),
            });
          }
        } else {
          await this.prisma.paymentWebhooks.update({
            where: { eventId },
            data: { processedStatus: 'IGNORED', processedAt: new Date() },
          });
        }
      } else if (event === 'payment.failed') {
        const failureReason = [
          paymentEntity?.error_code,
          paymentEntity?.error_reason,
          paymentEntity?.error_description,
          paymentEntity?.error_step,
        ]
          .filter(Boolean)
          .join(' | ') || 'Razorpay payment.failed webhook';

        await this.prisma.$transaction(async (tx: any) => {
          await this.recordRazorpayFailure(tx, {
            razorpayOrderId: rzpOrderId,
            razorpayPaymentId: rzpPaymentId,
            studentId: notes?.studentId || undefined,
            tenantId: notes?.tenantId || null,
            amount: paymentEntity?.amount ? Number(paymentEntity.amount) / 100 : undefined,
            ipAddress: this.extractClientIp(req),
            attemptStatus: 'FAILED',
            failureReason,
            metadata: {
              webhookEventId: eventId,
              errorCode: paymentEntity?.error_code || null,
              errorReason: paymentEntity?.error_reason || null,
              errorDescription: paymentEntity?.error_description || null,
            },
          });

          await tx.paymentWebhooks.update({
            where: { eventId },
            data: {
              processedStatus: 'PROCESSED',
              processedAt: new Date(),
            },
          });
        });
      } else {
        await this.prisma.paymentWebhooks.update({
          where: { eventId },
          data: {
            processedStatus: 'PROCESSED',
            processedAt: new Date(),
          },
        });
      }
    } catch {
      await this.prisma.paymentWebhooks
        .update({
          where: { eventId },
          data: { processedStatus: 'FAILED', processedAt: new Date() },
        })
        .catch(() => { });
      throw new ServiceUnavailableException('Failed to process Razorpay webhook.');
    }

    return {
      status: 'ok',
      eventId,
      event,
      processed: true,
    };
  }

  // 6. College Admin Bulk Fees Pay & Access Unlock
  @UseGuards(JwtAuthGuard)
  @Get('college/bulk-payments')
  async getBulkPayments(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'FINANCE', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view bulk payments.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'FINANCE'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const data = await this.prisma.collegeBulkFeePayments.findMany({
        where: isGlobalRole ? undefined : { institutionId: jwtTenantId },
        orderBy: { clearedAt: 'desc' },
      });
      const safeData = data.map(({ passwordHash, ...rest }: any) => rest);
      return { status: 'success', total: safeData.length, data: safeData };
    } catch {
      throw new ServiceUnavailableException('Unable to load bulk payments.');
    }
  }

  private async resolveTenantForWrite(
    req: any,
    requestedTenantId: string | undefined,
    allowedRoles: string[],
  ): Promise<string> {
    const userRole = (req.user?.role || '').toUpperCase();
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions for this operation.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;

    if (!isGlobalRole) {
      if (!jwtTenantId) {
        throw new ForbiddenException('Missing tenant context in authenticated token.');
      }
      if (requestedTenantId && requestedTenantId !== jwtTenantId) {
        throw new ForbiddenException('Cannot access or mutate another tenant.');
      }
      return jwtTenantId;
    }

    const tenantId = requestedTenantId || jwtTenantId;
    if (!tenantId) {
      throw new BadRequestException('institutionId is required.');
    }
    const inst = await this.prisma.institutions.findUnique({ where: { id: tenantId } });
    if (!inst) {
      throw new NotFoundException('Referenced institution does not exist.');
    }
    return tenantId;
  }

  @UseGuards(JwtAuthGuard)
  @Post('college/bulk-pay-unlock')
  async submitBulkPaymentUnlock(@Req() req: any, @Body() payload: any) {
    const tenantId = await this.resolveTenantForWrite(
      req,
      payload?.institutionId || payload?.tenantId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'FINANCE', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'],
    );
    const totalStudents = Number(payload?.totalStudentsCount);
    const totalAmount = Number(payload?.totalAmountPaid);
    const paymentRef = typeof payload?.paymentReference === 'string' ? payload.paymentReference.trim() : '';
    if (!paymentRef) {
      throw new BadRequestException('paymentReference is required for bulk payment unlock.');
    }
    if (!Number.isFinite(totalStudents) || totalStudents <= 0) {
      throw new BadRequestException('totalStudentsCount must be a positive number.');
    }
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      throw new BadRequestException('totalAmountPaid must be a positive verified amount.');
    }

    const userRole = (req.user?.role || '').toUpperCase();
    const isFinanceAuthorized = ['SUPER_ADMIN', 'ADMIN_HEAD', 'FINANCE'].includes(userRole);
    try {
      const existing = await this.prisma.collegeBulkFeePayments.findFirst({
        where: { paymentReference: paymentRef },
      });
      if (existing) {
        throw new BadRequestException('Duplicate paymentReference has already been processed.');
      }
      const created = await this.prisma.collegeBulkFeePayments.create({
        data: {
          paymentReference: paymentRef,
          institutionId: tenantId,
          totalStudentsCount: Math.floor(totalStudents),
          totalAmountPaid: totalAmount,
          paymentMethod: payload.paymentMethod || 'NEFT_RTGS',
          accessAutoUnlocked: isFinanceAuthorized,
          clearedAt: isFinanceAuthorized ? new Date() : null,
        },
      });
      return {
        status: 'success',
        message: isFinanceAuthorized
          ? `Verified and recorded! LMS access unlocked for ${created.totalStudentsCount} students.`
          : `Bulk payment reference ${paymentRef} recorded awaiting Finance verification.`,
        data: created,
      };
    } catch (e: any) {
      if (e instanceof BadRequestException || e instanceof ForbiddenException) throw e;
      throw new ServiceUnavailableException('Unable to process bulk payment unlock.');
    }
  }

  // 6b. Parents & Student Linkage Directory
  @UseGuards(JwtAuthGuard)
  @Get('parents')
  async getParentsDirectory(@Req() req: any, @Query('collegeId') collegeId?: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view parents directory.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      let tenantId: string | undefined = isGlobalRole ? undefined : jwtTenantId;

      if (isGlobalRole && collegeId && collegeId !== 'ALL') {
        const matched = await this.prisma.institutions.findFirst({
          where: {
            OR: [
              { id: collegeId },
              { code: { equals: collegeId, mode: 'insensitive' } },
              { name: { contains: collegeId, mode: 'insensitive' } },
            ],
          },
        });
        if (matched) {
          tenantId = matched.id;
        }
      }

      const whereLink: any = {};
      if (tenantId) {
        whereLink.tenantId = tenantId;
      }

      // Fetch links
      const links = await this.prisma.parentStudentLinks.findMany({
        where: whereLink,
        orderBy: { createdAt: 'desc' },
      });

      // Gather IDs
      const parentUserIds = Array.from(new Set(links.map((l: any) => l.parentUserId).filter(Boolean)));
      const studentUserIds = Array.from(new Set(links.map((l: any) => l.studentUserId).filter(Boolean)));

      const [parents, students, studentProfiles] = await Promise.all([
        this.prisma.users.findMany({
          where: { id: { in: parentUserIds } },
        }),
        this.prisma.users.findMany({
          where: { id: { in: studentUserIds } },
        }),
        this.prisma.studentProfiles.findMany({
          where: { userId: { in: studentUserIds } },
        }),
      ]);

      const parentMap = new Map(parents.map((p: any) => [p.id, p]));
      const studentMap = new Map(students.map((s: any) => [s.id, s]));
      const profileMap = new Map(studentProfiles.map((sp: any) => [sp.userId, sp]));

      const formatted = links.map((link: any) => {
        const p = parentMap.get(link.parentUserId);
        const s = studentMap.get(link.studentUserId);
        const sp = profileMap.get(link.studentUserId);

        return {
          id: link.id,
          relationship: link.relationship || 'GUARDIAN',
          isPrimaryContact: link.isPrimaryContact,
          emergencyContactNum: link.emergencyContactNum || p?.phone || '',
          parent: {
            id: p?.id || link.parentUserId,
            fullName: `${p?.firstName || ''} ${p?.lastName || ''}`.trim() || 'Parent / Guardian',
            email: p?.email || '',
            phone: p?.phone || '',
            status: p?.status || 'ACTIVE',
            userType: p?.userType,
          },
          student: {
            id: s?.id || link.studentUserId,
            fullName: `${s?.firstName || ''} ${s?.lastName || ''}`.trim() || 'Student',
            email: s?.email || '',
            phone: s?.phone || '',
            status: s?.status || 'ACTIVE',
            rollNo: sp?.studentCode || 'N/A',
          },
          linkedAt: link.createdAt,
        };
      });

      return {
        status: 'success',
        total: formatted.length,
        data: formatted,
      };
    } catch (err: any) {
      console.error('[PARENTS DIRECTORY ERROR]', err);
      return { status: 'error', message: err.message, total: 0, data: [] };
    }
  }

  // 7. 1:1 Human Tutor Speaking Viva Slots (Strictly Online)
  @UseGuards(JwtAuthGuard)
  @Get('tutor/speaking-viva')
  async getSpeakingVivaSessions(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view speaking viva sessions.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;

    const where: any = {};
    if (userRole === 'STUDENT') {
      if (!req.user?.sub) throw new ForbiddenException('Missing student identity.');
      where.studentUserId = req.user.sub;
    } else if (userRole === 'TUTOR') {
      if (!req.user?.sub) throw new ForbiddenException('Missing tutor identity.');
      where.tutorUserId = req.user.sub;
      if (jwtTenantId) where.tenantId = jwtTenantId;
    } else if (!isGlobalRole) {
      if (!jwtTenantId) throw new ForbiddenException('Missing tenant context.');
      where.tenantId = jwtTenantId;
    }

    try {
      const data = await this.prisma.oneToOneHumanSessions.findMany({
        where,
        orderBy: { scheduledStartTime: 'asc' },
      });
      const safeData = data.map(({ passwordHash, ...rest }: any) => rest);
      return { status: 'success', total: safeData.length, data: safeData };
    } catch {
      throw new ServiceUnavailableException('Unable to load speaking viva sessions.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('tutor/speaking-viva/book')
  async bookSpeakingVivaSlot(@Req() req: any, @Body() payload: any) {
    const tenantId = await this.resolveTenantForWrite(
      req,
      payload?.institutionId || payload?.tenantId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'],
    );
    try {
      const created = await this.prisma.oneToOneHumanSessions.create({
        data: {
          studentUserId: payload.studentUserId || req.user?.sub || 'user-student',
          tutorUserId: payload.tutorUserId || 'user-tutor',
          institutionId: tenantId,
          sessionType: 'SPEAKING_VIVA',
          scheduledStartTime: new Date(payload.scheduledStartTime || Date.now() + 3600000),
          scheduledEndTime: new Date(payload.scheduledEndTime || Date.now() + 4200000),
          durationMinutes: Number(payload.durationMinutes) || 10,
          meetingPlatform: 'LIVEKIT_ROOM',
          meetingRoomUrl: payload.meetingRoomUrl || `https://meet.isml.edu/viva-${Date.now()}`,
          status: 'SCHEDULED',
        },
      });
      return { status: 'success', message: '1:1 Speaking Viva slot booked in Supabase!', data: created };
    } catch (e: any) {
      return { status: 'error', message: e.message };
    }
  }

  // 8. Super Admin Institutions CRUD (Auto-provisions College/School Admin)
  @UseGuards(JwtAuthGuard)
  @Post('institutions')
  async createInstitution(@Req() req: any, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    if (!['SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole)) {
      throw new ForbiddenException('Only super administrators can create institutions.');
    }
    const instName = String(payload?.name || '').trim();
    if (!instName) {
      throw new BadRequestException('Institution name is required.');
    }

    const nodeCrypto = require('crypto');
    const code = (payload?.code || `INST-${nodeCrypto.randomUUID().slice(0, 6)}`).toUpperCase();
    const slug = payload?.slug || instName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `inst-${nodeCrypto.randomUUID().slice(0, 6)}`;
    const instType = payload?.type || (code.includes('DPS') || code.includes('SCH') ? 'SCHOOL' : 'COLLEGE');
    const isSchool = instType === 'SCHOOL';
    const adminEmail = (payload?.adminEmail || payload?.contactEmail || `admin@${code.toLowerCase()}.isml.edu`).toLowerCase();
    const adminName = payload?.adminName || (isSchool ? `${instName} Principal` : `${instName} Admin`);
    const tempSecret = payload?.adminPassword || nodeCrypto.randomBytes(16).toString('hex');
    const passwordHash = await bcrypt.hash(tempSecret, 10);

    try {
      const created = await this.prisma.$transaction(async (tx: any) => {
        const inst = await tx.institutions.create({
          data: {
            code,
            slug,
            name: instName,
            displayName: payload?.displayName || instName,
            email: payload?.email || payload?.contactEmail || `contact@${code.toLowerCase()}.edu`,
            phone: payload?.phone || payload?.contactPhone || null,
            website: payload?.website || null,
            status: payload?.status || 'ACTIVE',
          },
        });

        const existingAdmin = await tx.users.findFirst({
          where: { tenantId: inst.id, email: adminEmail },
        });
        if (!existingAdmin) {
          const nameParts = adminName.trim().split(' ');
          await tx.users.create({
            data: {
              tenantId: inst.id,
              email: adminEmail,
              phone: payload?.adminMobile || payload?.contactPhone || null,
              firstName: nameParts[0] || 'Campus',
              lastName: nameParts.slice(1).join(' ') || (isSchool ? 'School Admin' : 'College Admin'),
              userType: 'STAFF',
              status: 'ACTIVE',
              isSuperAdmin: false,
              passwordHash,
            },
          });
        }

        return inst;
      });

      const portalRoute = isSchool ? '/school-admin/dashboard' : '/college-admin/dashboard';
      const roleDisplayName = isSchool ? 'School Principal / Administrator' : 'College Campus Administrator';

      return {
        status: 'success',
        message: 'Institution & Administrator account provisioned in Supabase',
        data: {
          ...created,
          adminCredentials: {
            name: adminName,
            email: adminEmail,
            portalRoute,
            role: isSchool ? 'SCHOOL_ADMIN' : 'COLLEGE_ADMIN',
            roleDisplayName,
          },
        },
      };
    } catch {
      throw new ServiceUnavailableException('Unable to create institution.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('institutions/:id/update')
  async updateInstitution(@Req() req: any, @Param('id') id: string, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to update institution.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole) {
      if (!jwtTenantId) throw new ForbiddenException('Missing tenant context.');
      if (id !== jwtTenantId) throw new ForbiddenException('Cannot update another institution.');
    }

    try {
      const existing = await this.prisma.institutions.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException('Institution not found.');
      }
      const updated = await this.prisma.institutions.update({
        where: { id },
        data: {
          name: payload?.name,
          displayName: payload?.displayName,
          email: payload?.email || payload?.contactEmail,
          phone: payload?.phone || payload?.contactPhone,
          website: payload?.website,
          status: payload?.status,
        },
      });
      return { status: 'success', message: 'Institution updated in Supabase', data: updated };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('Unable to update institution.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('institutions/:id/delete')
  async deleteInstitution(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    if (!['SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole)) {
      throw new ForbiddenException('Only super administrators can delete institutions.');
    }

    try {
      const existing = await this.prisma.institutions.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException('Institution not found.');
      }
      await this.prisma.institutions.update({
        where: { id },
        data: { status: 'INACTIVE' },
      });
      return { status: 'success', message: 'Institution deactivated in Supabase' };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('Unable to delete institution.');
    }
  }

  // 9. Super Admin Users Management & Identity CRUD
  @UseGuards(JwtAuthGuard)
  @Get('users')
  async getUsers(@Req() req: any, @Query('userType') userType?: any, @Query('institutionId') institutionId?: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view users.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const where: any = {};
      if (userType) {
        where.userType = userType;
      } else {
        // By default, for Administrators & Staff directory, return only institutional staff and faculty/tutors
        where.userType = { in: ['STAFF', 'TUTOR'] };
      }
      if (!isGlobalRole) {
        where.tenantId = jwtTenantId;
      } else if (institutionId && institutionId !== 'ALL') {
        where.tenantId = institutionId;
      }
      const data = await this.prisma.users.findMany({
        where,
        include: {
          tenant: true,
          userRoles: {
            include: { role: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      const safeData = data.map(({ passwordHash, ...rest }: any) => rest);
      return { status: 'success', total: safeData.length, data: safeData };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('Unable to load users.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('users')
  async createUser(@Req() req: any, @Body() payload: any) {
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    const tenantId = await this.resolveTenantForWrite(
      req,
      payload?.tenantId || payload?.collegeId,
      allowedRoles,
    );
    const userRole = (req.user?.role || '').toUpperCase();
    const canAssignSuperAdmin = ['SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole);
    if ((payload?.roleCode === 'SUPER_ADMIN' || payload?.isSuperAdmin || payload?.userType === 'SUPER_ADMIN') && !canAssignSuperAdmin) {
      throw new ForbiddenException('Only super administrators can create super admin accounts.');
    }

    try {
      const firstName = payload.firstName || payload.name?.split(' ')[0] || 'User';
      const lastName = payload.lastName || payload.name?.split(' ').slice(1).join(' ') || 'Admin';
      const nodeCrypto = require('crypto');
      const rawPassword = payload.password || payload.plainPassword || nodeCrypto.randomBytes(12).toString('base64url');
      const passwordHash = await bcrypt.hash(rawPassword, 10);

      const createdUser = await this.prisma.users.create({
        data: {
          tenantId,
          email: payload.email,
          phone: payload.phone || payload.mobile,
          firstName,
          lastName,
          userType: payload.userType || (payload.roleCode === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'STAFF'),
          status: payload.status || 'ACTIVE',
          isSuperAdmin: Boolean(payload.roleCode === 'SUPER_ADMIN' || payload.isSuperAdmin),
          passwordHash,
        },
      });

      // Role assignment if provided
      if (payload.roleId) {
        await this.prisma.userRoles.create({
          data: {
            tenantId,
            userId: createdUser.id,
            roleId: payload.roleId,
          },
        }).catch(() => null);
      }

      // Automatically dispatch credentials email to the user
      if (payload.email) {
        const roleNameToEmail = payload.roleName || (payload.roleCode === 'SUPER_ADMIN' ? 'Super Administrator' : 'Staff Member');
        const loginUrl = this.getLoginUrl();
        const fullNameToEmail = `${firstName} ${lastName}`.trim();

        EmailNotificationService.sendEmail({
          to: payload.email,
          subject: `Your ${roleNameToEmail} Login Credentials: ISML Education Portal`,
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
              <div style="background: #0B2447; padding: 20px; border-radius: 8px; color: #ffffff; text-align: center;">
                <h2 style="margin: 0; font-size: 20px;">ISML Staff Portal Provisioned</h2>
                <p style="margin: 4px 0 0 0; color: #38bdf8; font-size: 13px;">Official Credentials & SSO Access Pass</p>
              </div>
              <div style="padding: 20px 0;">
                <p>Dear <strong>${fullNameToEmail}</strong>,</p>
                <p>Your official management account has been created on the <strong>ISML Higher Education & Language Systems Platform</strong> with role: <strong>${roleNameToEmail}</strong>.</p>
                <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin: 16px 0;">
                  <table style="width: 100%; font-size: 14px;">
                    <tr><td style="padding: 6px 0; color: #64748b;">Portal URL:</td><td><a href="${loginUrl}" style="color: #0052cc; font-weight: 600;">${loginUrl}</a></td></tr>
                    <tr><td style="padding: 6px 0; color: #64748b;">Login Email:</td><td style="font-weight: 700;">${payload.email}</td></tr>
                    <tr><td style="padding: 6px 0; color: #64748b;">Auto Password:</td><td><code style="background: #eff6ff; color: #0052cc; padding: 3px 6px; border-radius: 4px; font-weight: bold;">${rawPassword}</code></td></tr>
                  </table>
                </div>
                <div style="text-align: center; margin: 24px 0;">
                  <a href="${loginUrl}" style="background: #0052cc; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Sign In to Portal &rarr;</a>
                </div>
              </div>
            </div>
          `,
          text: `Dear ${fullNameToEmail},\n\nYour ${roleNameToEmail} account has been created.\nLogin Email: ${payload.email}\nPassword: ${rawPassword}\nPortal: ${loginUrl}\n\nISML Governance Board`,
        }).catch((err) => {
          console.warn('Backend failed to send credentials email:', err);
        });
      }

      const { passwordHash: _omitted, ...safeUser } = createdUser as any;
      return { status: 'success', message: 'User created and credentials dispatched', data: safeUser };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to create user.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('users/:id/update')
  async updateUser(@Req() req: any, @Param('id') id: string, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to update users.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const target = await this.prisma.users.findUnique({ where: { id } });
      if (!target) {
        throw new NotFoundException('User not found.');
      }
      if (!isGlobalRole && target.tenantId !== jwtTenantId) {
        throw new ForbiddenException('Cannot update user for another tenant.');
      }
      if (target.isSuperAdmin && !['SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole)) {
        throw new ForbiddenException('Insufficient permissions to modify super admin user.');
      }

      const updateData: any = {};
      if (payload.email) updateData.email = payload.email;
      if (payload.phone) updateData.phone = payload.phone;
      if (payload.firstName) updateData.firstName = payload.firstName;
      if (payload.lastName) updateData.lastName = payload.lastName;
      if (payload.status) updateData.status = payload.status;
      if (payload.name) {
        updateData.firstName = payload.name.split(' ')[0];
        updateData.lastName = payload.name.split(' ').slice(1).join(' ') || '';
      }

      const updated = await this.prisma.users.update({
        where: { id },
        data: updateData,
      });

      if (payload.roleId) {
        await this.prisma.userRoles.deleteMany({ where: { userId: id } });
        await this.prisma.userRoles.create({
          data: {
            tenantId: updated.tenantId,
            userId: id,
            roleId: payload.roleId,
          },
        });
      }

      const { passwordHash: _omitted, ...safeUser } = updated as any;
      return { status: 'success', message: 'User updated in Supabase', data: safeUser };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to update user.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('users/:id/delete')
  async deleteUser(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to delete users.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const target = await this.prisma.users.findUnique({ where: { id } });
      if (!target) {
        throw new NotFoundException('User not found.');
      }
      if (!isGlobalRole && target.tenantId !== jwtTenantId) {
        throw new ForbiddenException('Cannot delete user for another tenant.');
      }
      if (target.isSuperAdmin && !['SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole)) {
        throw new ForbiddenException('Insufficient permissions to delete super admin user.');
      }

      await this.prisma.users.delete({ where: { id } });
      return { status: 'success', message: 'User removed from Supabase' };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to delete user.');
    }
  }

  // 10. Super Admin Roles & Fine-Grained RBAC Permissions (C-U-R-D)
  @UseGuards(JwtAuthGuard)
  @Get('roles')
  async getRoles(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view roles.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const where: any = isGlobalRole ? {} : { tenantId: jwtTenantId };
      const data = await this.prisma.roles.findMany({
        where,
        include: {
          rolePermissions: {
            include: { permission: true },
          },
          _count: {
            select: { userRoles: true },
          },
        },
        orderBy: { priority: 'asc' },
      });
      const safeData = data.map(({ passwordHash, ...rest }: any) => rest);
      return { status: 'success', total: safeData.length, data: safeData };
    } catch {
      throw new ServiceUnavailableException('Unable to load roles.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('roles')
  async createRole(@Req() req: any, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to create roles.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;

    let tenantId: string;
    if (!isGlobalRole) {
      if (!jwtTenantId) {
        throw new ForbiddenException('Missing tenant context in authenticated token.');
      }
      if (payload?.tenantId && payload.tenantId !== jwtTenantId) {
        throw new ForbiddenException('Cannot create role for another tenant.');
      }
      tenantId = jwtTenantId;
    } else {
      tenantId = payload?.tenantId || jwtTenantId;
      if (!tenantId) {
        throw new BadRequestException('tenantId is required.');
      }
      const inst = await this.prisma.institutions.findUnique({ where: { id: tenantId } });
      if (!inst) {
        throw new NotFoundException('Referenced institution does not exist.');
      }
    }

    try {

      const code = payload.code || payload.name?.toUpperCase().replace(/[^A-Z0-9]+/g, '_') || `ROLE_${Date.now()}`;
      const createdRole = await this.prisma.roles.create({
        data: {
          tenantId,
          code,
          name: payload.name,
          roleType: payload.roleType || 'CUSTOM',
          priority: payload.priority || 2,
          isDefault: payload.isDefault || false,
          isEditable: true,
          isDeletable: true,
        },
      });

      // Assign initial permissions if array passed
      if (Array.isArray(payload.permissions) && payload.permissions.length > 0) {
        for (const pKey of payload.permissions) {
          const perm = await this.prisma.permissions.upsert({
            where: { permissionKey: pKey },
            update: {},
            create: {
              permissionKey: pKey,
              resource: pKey.split('_')[0] || 'GENERAL',
              action: 'MANAGE',
              description: `Permission for ${pKey}`,
            },
          });
          await this.prisma.rolePermissions.create({
            data: {
              tenantId,
              roleId: createdRole.id,
              permissionId: perm.id,
            },
          }).catch(() => null);
        }
      }

      return { status: 'success', message: 'Role and entitlements recorded in Supabase', data: createdRole };
    } catch (e: any) {
      return { status: 'error', message: e.message };
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('roles/:id/permissions')
  async updateRolePermissions(@Req() req: any, @Param('id') roleId: string, @Body() body: { permissions: string[] }) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to update role permissions.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const role = await this.prisma.roles.findUnique({ where: { id: roleId } });
      if (!role) throw new NotFoundException('Role not found.');
      if (!isGlobalRole && role.tenantId !== jwtTenantId) {
        throw new ForbiddenException('Cannot update role permissions for another tenant.');
      }
      if (role.isEditable === false) {
        throw new ForbiddenException('This role is not editable.');
      }

      const permissionsList = Array.isArray(body?.permissions) ? body.permissions : [];

      // Clear existing permissions
      await this.prisma.rolePermissions.deleteMany({ where: { roleId } });

      // Upsert permissions and link
      for (const pKey of permissionsList) {
        const perm = await this.prisma.permissions.upsert({
          where: { permissionKey: pKey },
          update: {},
          create: {
            permissionKey: pKey,
            resource: pKey.split('_')[0] || 'GENERAL',
            action: 'MANAGE',
            description: `Permission for ${pKey}`,
          },
        });

        await this.prisma.rolePermissions.create({
          data: {
            tenantId: role.tenantId,
            roleId,
            permissionId: perm.id,
          },
        });
      }

      return { status: 'success', message: `Updated ${permissionsList.length} RBAC entitlements in Supabase` };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to update role permissions.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('roles/:id/delete')
  async deleteRole(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to delete roles.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const role = await this.prisma.roles.findUnique({ where: { id } });
      if (!role) {
        throw new NotFoundException('Role not found.');
      }
      if (!isGlobalRole && role.tenantId !== jwtTenantId) {
        throw new ForbiddenException('Cannot delete role for another tenant.');
      }
      if (role.isDeletable === false) {
        throw new ForbiddenException('This role cannot be deleted.');
      }

      await this.prisma.roles.delete({ where: { id } });
      return { status: 'success', message: 'Role deleted from Supabase' };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to delete role.');
    }
  }

  // 11. Super Admin Courses & Curriculum Tree CRUD
  @UseGuards(JwtAuthGuard)
  @Patch('courses')
  async updateCourse(@Req() req: any, @Body() payload: any) {
    const id = String(payload?.id || '').trim();
    if (!id) {
      throw new BadRequestException('Course id is required for update.');
    }
    const existing = await this.prisma.courses.findUnique({ where: { id } }).catch(() => null);
    if (!existing) {
      throw new NotFoundException(`Course ${id} not found.`);
    }

    let existingMeta: Record<string, any> = {};
    if (existing.description) {
      try {
        const parsed = JSON.parse(existing.description);
        if (parsed && typeof parsed === 'object') existingMeta = parsed;
      } catch {
        existingMeta = { summary: existing.description };
      }
    }

    const rawSessions = payload?.totalSessions ?? payload?.sessionsCount;
    const parsedTotalSessions =
      rawSessions !== undefined && rawSessions !== null && Number.isFinite(Number(rawSessions)) && Number(rawSessions) > 0
        ? Math.floor(Number(rawSessions))
        : existingMeta.totalSessions ?? existingMeta.sessionsCount ?? existing.totalHours;

    const updatedMeta = {
      ...existingMeta,
      ...(payload?.totalSessions !== undefined ? { totalSessions: parsedTotalSessions, sessionsCount: parsedTotalSessions } : {}),
      ...(payload?.language !== undefined ? { language: payload.language } : {}),
      ...(payload?.proficiencyLevel !== undefined ? { proficiencyLevel: payload.proficiencyLevel } : {}),
      ...(payload?.startDate !== undefined ? { startDate: payload.startDate } : {}),
      ...(payload?.endDate !== undefined ? { endDate: payload.endDate } : {}),
      ...(payload?.durationDays !== undefined ? { durationDays: payload.durationDays } : {}),
      ...(payload?.durationType !== undefined ? { durationType: payload.durationType } : {}),
      ...(payload?.courseFee !== undefined ? { courseFee: Number(payload.courseFee) || 0 } : {}),
      ...(payload?.collegeName !== undefined ? { collegeName: payload.collegeName } : {}),
      ...(payload?.facultyId !== undefined ? { facultyId: payload.facultyId } : {}),
      ...(payload?.facultyName !== undefined ? { facultyName: payload.facultyName } : {}),
      ...(payload?.substituteTutors !== undefined ? { substituteTutors: payload.substituteTutors } : {}),
      ...(payload?.doubtSupportTutor !== undefined ? { doubtSupportTutor: payload.doubtSupportTutor } : {}),
    };

    const updated = await this.prisma.courses.update({
      where: { id },
      data: {
        ...(payload?.name ? { name: String(payload.name), displayName: String(payload.name) } : {}),
        ...(payload?.code ? { code: String(payload.code).toUpperCase() } : {}),
        ...(payload?.totalHours !== undefined && Number(payload.totalHours) > 0
          ? { totalHours: Math.floor(Number(payload.totalHours)) }
          : parsedTotalSessions
            ? { totalHours: parsedTotalSessions }
            : {}),
        ...(payload?.teachingHours !== undefined && Number(payload.teachingHours) > 0
          ? { teachingHours: Math.floor(Number(payload.teachingHours)) }
          : {}),
        description: JSON.stringify(updatedMeta),
      },
    });

    return {
      status: 'success',
      data: {
        ...updated,
        ...updatedMeta,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Patch('courses/:id/fee')
  async assignCourseFee(
    @Req() req: any,
    @Param('id') id: string,
    @Body()
    payload: {
      courseFee: number;
      taxPercent?: number;
      discountCapPercent?: number;
      installmentAllowed?: boolean;
      installmentCount?: number;
      installmentAmount?: number;
      feeNotes?: string;
    },
  ) {
    const userRole = (req.user?.role || '').toUpperCase();
    if (!['FINANCE', 'SUPER_ADMIN', 'ADMIN_HEAD'].includes(userRole)) {
      throw new ForbiddenException('Only Finance, Admin Head, or Super Admin can assign course fees.');
    }

    const courseId = String(id || '').trim();
    if (!courseId) {
      throw new BadRequestException('Course id is required.');
    }

    const rawFee = payload?.courseFee;
    if (rawFee === undefined || rawFee === null || rawFee === ('' as any) || !Number.isFinite(Number(rawFee)) || Number(rawFee) < 0) {
      throw new BadRequestException('courseFee must be a valid number >= 0.');
    }
    const courseFee = Number(rawFee);

    const existing = await this.prisma.courses.findUnique({ where: { id: courseId } }).catch(() => null);
    if (!existing) {
      throw new NotFoundException(`Course ${courseId} not found.`);
    }

    let existingMeta: Record<string, any> = {};
    if (existing.description) {
      try {
        const parsed = JSON.parse(existing.description);
        if (parsed && typeof parsed === 'object') existingMeta = parsed;
      } catch {
        existingMeta = { summary: existing.description };
      }
    }

    const feeUpdatedAt = new Date().toISOString();
    const updatedMeta: Record<string, any> = {
      ...existingMeta,
      courseFee,
      feeStatus: 'ASSIGNED',
      taxPercent:
        payload?.taxPercent !== undefined && payload?.taxPercent !== null && Number.isFinite(Number(payload.taxPercent))
          ? Number(payload.taxPercent)
          : existingMeta.taxPercent ?? 0,
      discountCapPercent:
        payload?.discountCapPercent !== undefined &&
        payload?.discountCapPercent !== null &&
        Number.isFinite(Number(payload.discountCapPercent))
          ? Number(payload.discountCapPercent)
          : existingMeta.discountCapPercent ?? 0,
      installmentAllowed:
        payload?.installmentAllowed !== undefined
          ? Boolean(payload.installmentAllowed)
          : Boolean(existingMeta.installmentAllowed ?? false),
      installmentCount:
        payload?.installmentCount !== undefined && payload?.installmentCount !== null && Number.isFinite(Number(payload.installmentCount))
          ? Math.max(1, Math.round(Number(payload.installmentCount)))
          : existingMeta.installmentCount ?? null,
      installmentAmount:
        payload?.installmentAmount !== undefined && payload?.installmentAmount !== null && Number.isFinite(Number(payload.installmentAmount))
          ? Number(payload.installmentAmount)
          : existingMeta.installmentAmount ?? null,
      feeNotes: payload?.feeNotes !== undefined ? String(payload.feeNotes) : existingMeta.feeNotes ?? '',
      feeUpdatedAt,
    };

    const updated = await this.prisma.courses.update({
      where: { id: courseId },
      data: {
        status: 'PUBLISHED',
        description: JSON.stringify(updatedMeta),
      },
    });

    await this.prisma
      .$executeRawUnsafe(
        `UPDATE "Courses" SET "courseFee" = $1 WHERE id = $2`,
        courseFee,
        courseId,
      )
      .catch(() => null);

    PortalsDataController.broadcastEvent('COURSES_UPDATED');

    return {
      status: 'success',
      data: {
        ...updated,
        ...updatedMeta,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('courses')
  async createCourse(@Req() req: any, @Body() payload: any) {
    const tenantId = await this.resolveTenantForWrite(
      req,
      payload?.collegeId || payload?.institutionId || payload?.tenantId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'],
    );
    const rawSessions = payload?.totalSessions ?? payload?.sessionsCount;
    const parsedTotalSessions =
      rawSessions !== undefined &&
        rawSessions !== null &&
        Number.isFinite(Number(rawSessions)) &&
        Number(rawSessions) > 0
        ? Math.floor(Number(rawSessions))
        : null;
    const rawTotalHours = payload?.totalHours;
    const parsedTotalHours =
      rawTotalHours !== undefined &&
        rawTotalHours !== null &&
        Number.isFinite(Number(rawTotalHours)) &&
        Number(rawTotalHours) > 0
        ? Math.floor(Number(rawTotalHours))
        : (parsedTotalSessions ?? 100);

    const memoryCourse = {
      id: payload.id || `crs-${Date.now()}`,
      code: (payload.code || `CRS-${Date.now().toString().slice(-4)}`).toUpperCase(),
      name: payload.name || 'Language Course',
      collegeId: tenantId,
      collegeName: payload.collegeName || null,
      department: payload.department || null,
      program: payload.program || null,
      semester: payload.semester ? Number(payload.semester) : null,
      academicYear: payload.academicYear || null,
      duration: payload.duration || (payload.durationDays ? `${payload.durationDays} Days` : null),
      durationDays: payload.durationDays ? Number(payload.durationDays) : null,
      durationType: payload.durationType || null,
      totalSessions: parsedTotalSessions ?? parsedTotalHours,
      sessionsCount: parsedTotalSessions ?? parsedTotalHours,
      totalHours: parsedTotalHours,
      teachingHours: Number(payload.teachingHours) || 80,
      startDate: payload.startDate || null,
      endDate: payload.endDate || null,
      facultyName: payload.facultyName || null,
      substituteTutors: Array.isArray(payload.substituteTutors) ? payload.substituteTutors : [],
      doubtSupportTutor: payload.doubtSupportTutor || null,
      assignedCollegeTutor: payload.assignedCollegeTutor || null,
      campusTutors: payload.campusTutors || {},
      enrolledStudents: payload.enrolledStudents || 0,
      completionRate: 0,
      courseFee: Number(payload.courseFee) || 0,
      status: payload.status || 'DRAFT', // Default to DRAFT until Super Admin authorizes
      createdAt: new Date().toISOString(),
    };



    // Automatically trigger Approval Request for Super Admin Approval Center
    const courseApprovalRequest = {
      id: `appr-crs-${Date.now().toString().slice(-6)}`,
      requestType: 'COURSE_CREATION',
      title: `Course Authorization: ${memoryCourse.code} — ${memoryCourse.name}`,
      description: `Course curriculum, syllabus, and ${memoryCourse.durationDays || 90}-day track submitted from Academic Manager Desk awaiting executive sign-off.`,
      entityType: 'COURSE',
      entityId: memoryCourse.id,
      requestedByUserId: 'Academic Manager',
      priority: 'HIGH',
      institutionId: memoryCourse.collegeId,
      currentStatus: 'PENDING',
      createdAt: new Date().toISOString(),
      submittedPayload: {
        courseId: memoryCourse.id,
        courseCode: memoryCourse.code,
        courseName: memoryCourse.name,
        batchName: 'All Initial Cohorts',
        category: 'EXAM_ASSESSMENT',
        urgency: 'HIGH',
        institutionId: memoryCourse.collegeId,
        institutionName: memoryCourse.collegeName,
        submittedBy: {
          name: 'Academic Coordinator',
          role: 'Academic Manager',
          email: 'academics@isml.edu',
        },
      },
    };



    try {
      // Find or link Language in DB
      let languageId = payload.languageId;
      if (!languageId) {
        const lang = await this.prisma.languages.findFirst();
        languageId = lang?.id;
      }
      if (!languageId) {
        const newLang = await this.prisma.languages.create({
          data: {
            code: 'FR',
            name: 'French',
            nativeName: 'Français',
            sttLanguageCode: 'fr-FR',
          },
        });
        languageId = newLang.id;
      }

      const startMs = payload?.startDate ? new Date(payload.startDate).getTime() : NaN;
      const endMs = payload?.endDate ? new Date(payload.endDate).getTime() : NaN;
      const computedDurationDays = payload?.durationDays
        ? Number(payload.durationDays)
        : (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs)
          ? Math.max(1, Math.round((endMs - startMs) / 86400000))
          : null;
      const courseMeta = JSON.stringify({
        text: typeof payload?.description === 'string' ? payload.description : '',
        language: payload?.language || null,
        proficiencyLevel: payload?.proficiencyLevel || null,
        startDate: payload?.startDate || null,
        endDate: payload?.endDate || null,
        durationDays: computedDurationDays,
        durationType: payload?.durationType || null,
        duration: memoryCourse.duration,
        totalSessions: parsedTotalSessions ?? parsedTotalHours,
        sessionsCount: parsedTotalSessions ?? parsedTotalHours,
        collegeName: payload?.collegeName || null,
        academicYear: payload?.academicYear || null,
        department: payload?.department || null,
        facultyName: payload?.facultyName || null,
        courseFee: payload?.courseFee !== undefined ? Number(payload.courseFee) || 0 : null,
        substituteTutors: Array.isArray(payload?.substituteTutors) ? payload.substituteTutors : [],
        doubtSupportTutor: payload?.doubtSupportTutor || null,
      });

      const createdCourse = await this.prisma.courses.create({
        data: {
          tenantId,
          code: memoryCourse.code,
          name: memoryCourse.name,
          displayName: memoryCourse.name,
          description: courseMeta,
          totalHours: parsedTotalHours,
          teachingHours: Number(payload.teachingHours) || 80,
          assessmentsCount: Number(payload.assessmentsCount) || 4,
          humanSpeakingMinutes: Number(payload.humanSpeakingMinutes) || 10,
          aiSpeakingPracticeDaily: Number(payload.aiSpeakingPracticeDaily) || 3,
          languageId,
          status: 'DRAFT',
          isActive: true,
        },
      });
      if (createdCourse?.id) {
        memoryCourse.id = createdCourse.id;
        courseApprovalRequest.entityId = createdCourse.id;
        courseApprovalRequest.submittedPayload.courseId = createdCourse.id;
      }

      await this.prisma.approvalRequests.create({
        data: {
          id: courseApprovalRequest.id,
          requestType: 'COURSE_CREATION',
          title: courseApprovalRequest.title,
          description: courseApprovalRequest.description,
          entityType: 'COURSE',
          entityId: memoryCourse.id,
          requestedByUserId: 'Academic Manager',
          priority: 'HIGH',
          institutionId: memoryCourse.collegeId,
          currentStatus: 'PENDING',
          submittedPayload: courseApprovalRequest.submittedPayload,
        },
      }).catch(() => null);
    } catch {
      // DB optional in dev mode
    }

    PortalsDataController.broadcastEvent('COURSES_UPDATED', memoryCourse);
    PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', courseApprovalRequest);

    return {
      status: 'success',
      message: 'Course created in DRAFT status and submitted for Super Admin authorization',
      data: memoryCourse,
      approvalId: courseApprovalRequest.id,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('courses/:id/delete')
  async deleteCourse(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to delete courses.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const course = await this.prisma.courses.findUnique({
        where: { id },
        select: { id: true, tenantId: true },
      });
      if (!course) {
        throw new NotFoundException('Course not found.');
      }
      if (!isGlobalRole && (!course.tenantId || course.tenantId !== jwtTenantId)) {
        throw new ForbiddenException('Cannot delete course for another tenant.');
      }

      await this.prisma.courses.update({
        where: { id },
        data: { status: 'ARCHIVED' as any },
      });
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to delete course.');
    }

    PortalsDataController.broadcastEvent('COURSES_UPDATED');
    return { status: 'success', message: 'Course archived' };
  }

  // ==========================================================================
  // 12. Academic Manager: Batches CRUD (Supabase Batches & BatchInstitutions)
  // ==========================================================================
  @UseGuards(JwtAuthGuard)
  @Get('batches')
  async getBatches(
    @Req() req: any,
    @Query('tutor') tutor?: string,
    @Query('courseId') courseId?: string,
    @Query('collegeId') collegeId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const isStudent = this.isStudentUser(req.user);
    const userRole = isStudent ? 'STUDENT' : (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view batches.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES'].includes(userRole);
    const trustedTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !isStudent && !trustedTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    const effectiveTenantId = isGlobalRole
      ? (collegeId && collegeId !== 'ALL' ? collegeId : undefined)
      : (userRole === 'TUTOR' || isStudent ? undefined : trustedTenantId);
    const pg = this.parsePagination(page, limit, cursor);

    try {
      const andClauses: any[] = [];
      if (isStudent) {
        const enrolledBatchIds = await this.getStudentEnrolledBatchIds(req.user);
        if (enrolledBatchIds.length === 0) {
          return {
            status: 'success',
            total: 0,
            page: 1,
            limit: pg.limit,
            hasMore: false,
            nextCursor: null,
            data: [],
          };
        }
        andClauses.push({ id: { in: enrolledBatchIds }, course: { status: 'PUBLISHED' } });
      }
      if (effectiveTenantId) {
        andClauses.push({
          OR: [
            { tenantId: effectiveTenantId },
            { batchInstitutions: { some: { institutionId: effectiveTenantId } } },
          ],
        });
      }
      if (courseId) {
        andClauses.push({ courseId });
      }
      const targetTutorId = userRole === 'TUTOR' ? req.user?.id : tutor;
      if (targetTutorId) {
        andClauses.push({
          OR: [
            { batchTutors: { some: { tutorUserId: targetTutorId } } },
            {
              liveClasses: {
                some: {
                  OR: [
                    { mainTutorUserId: targetTutorId },
                    { substituteTutorUserId: targetTutorId },
                  ],
                },
              },
            },
          ],
        });
      }
      const where: any = andClauses.length > 0 ? { AND: andClauses } : {};

      const [rawBatches, total] = await Promise.all([
        this.prisma.batches.findMany({
          where,
          include: {
            batchInstitutions: true,
            liveClasses: { take: 1 },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: pg.limit + 1,
          skip: pg.skip,
          ...(pg.cursor ? { cursor: { id: pg.cursor } } : {}),
        }),
        this.prisma.batches.count({ where }),
      ]);

      const hasMore = rawBatches.length > pg.limit;
      const dbBatches = hasMore ? rawBatches.slice(0, pg.limit) : rawBatches;
      const nextCursor = hasMore && dbBatches.length > 0 ? dbBatches[dbBatches.length - 1].id : null;

      if (!dbBatches || dbBatches.length === 0) {
        return {
          status: 'success',
          total,
          page: pg.page,
          limit: pg.limit,
          hasMore: false,
          nextCursor: null,
          data: [],
        };
      }

      const batchIds = Array.from(
        new Set(dbBatches.map((b: any) => b.id).filter(Boolean)),
      ) as string[];
      const tutorIds = Array.from(
        new Set(dbBatches.map((b: any) => b.liveClasses?.[0]?.mainTutorUserId).filter(Boolean)),
      ) as string[];
      const instIds = Array.from(
        new Set(dbBatches.map((b: any) => b.batchInstitutions?.[0]?.institutionId || b.tenantId).filter(Boolean)),
      ) as string[];
      const courseIds = Array.from(
        new Set(dbBatches.map((b: any) => b.courseId).filter(Boolean)),
      ) as string[];

      const [tutors, instRows, courseRows, enrollmentRows, scheduleRows, batchTutorRows] = await Promise.all([
        tutorIds.length > 0
          ? this.prisma.users.findMany({
            where: { id: { in: tutorIds } },
            select: { id: true, firstName: true, lastName: true },
          })
          : Promise.resolve([]),
        instIds.length > 0
          ? this.prisma.institutions.findMany({
            where: { id: { in: instIds } },
            select: { id: true, name: true },
          })
          : Promise.resolve([]),
        courseIds.length > 0
          ? this.prisma.courses.findMany({
            where: { id: { in: courseIds } },
            select: { id: true, name: true, displayName: true },
          })
          : Promise.resolve([]),
        batchIds.length > 0 && typeof this.prisma.studentBatchEnrollments?.findMany === 'function'
          ? this.prisma.studentBatchEnrollments
            .findMany({
              where: {
                batchId: { in: batchIds },
                status: 'ACTIVE',
              },
              select: {
                batchId: true,
                studentUserId: true,
                enrollmentNumber: true,
              },
            })
            .catch(() => [])
          : Promise.resolve([]),
        batchIds.length > 0 && typeof this.prisma.batchSchedules?.findMany === 'function'
          ? this.prisma.batchSchedules
            .findMany({
              where: { batchId: { in: batchIds } },
              select: {
                batchId: true,
                dayOfWeekNumber: true,
                startTime: true,
                endTime: true,
              },
              orderBy: { dayOfWeekNumber: 'asc' },
            })
            .catch(() => [])
          : Promise.resolve([]),
        batchIds.length > 0 && typeof this.prisma.batchTutors?.findMany === 'function'
          ? this.prisma.batchTutors
            .findMany({
              where: { batchId: { in: batchIds } },
              select: {
                batchId: true,
                tutorUserId: true,
                tutorRole: true,
              },
            })
            .catch(() => [])
          : Promise.resolve([]),
      ]);

      const extraTutorIds = Array.from(
        new Set(
          (Array.isArray(batchTutorRows) ? batchTutorRows : [])
            .map((bt: any) => bt?.tutorUserId)
            .filter((tid: any) => tid && !tutorIds.includes(tid)),
        ),
      ) as string[];
      const extraTutors =
        extraTutorIds.length > 0
          ? await this.prisma.users
            .findMany({
              where: { id: { in: extraTutorIds } },
              select: { id: true, firstName: true, lastName: true },
            })
            .catch(() => [])
          : [];
      const allTutorRows = [...(Array.isArray(tutors) ? tutors : []), ...(Array.isArray(extraTutors) ? extraTutors : [])];

      const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
      const schedulesByBatch = new Map<string, any[]>();
      (Array.isArray(scheduleRows) ? scheduleRows : []).forEach((s: any) => {
        if (!s?.batchId) return;
        if (!schedulesByBatch.has(s.batchId)) schedulesByBatch.set(s.batchId, []);
        schedulesByBatch.get(s.batchId)!.push(s);
      });
      const tutorsByBatch = new Map<string, { main?: string; moderators: string[] }>();
      (Array.isArray(batchTutorRows) ? batchTutorRows : []).forEach((bt: any) => {
        if (!bt?.batchId || !bt?.tutorUserId) return;
        if (!tutorsByBatch.has(bt.batchId)) tutorsByBatch.set(bt.batchId, { moderators: [] });
        const entry = tutorsByBatch.get(bt.batchId)!;
        if (bt.tutorRole === 'MAIN_TUTOR' && !entry.main) {
          entry.main = bt.tutorUserId;
        } else if (bt.tutorRole !== 'MAIN_TUTOR') {
          entry.moderators.push(bt.tutorUserId);
        }
      });

      const tutorMap = new Map<string, string>(
        allTutorRows.map((t: any) => [t.id, `${t.firstName || ''} ${t.lastName || ''}`.trim()]),
      );
      const instMap = new Map<string, string>(
        instRows.filter((i: any) => i?.id && i?.name).map((i: any) => [i.id, i.name]),
      );
      const courseMap = new Map<string, string>(
        courseRows.filter((c: any) => c?.id).map((c: any) => [c.id, c.displayName || c.name]),
      );
      const enrolledUserIds = Array.from(
        new Set(
          (Array.isArray(enrollmentRows) ? enrollmentRows : [])
            .map((e: any) => e?.studentUserId)
            .filter(Boolean),
        ),
      );
      const enrolledUserRows =
        enrolledUserIds.length > 0 && typeof this.prisma.users?.findMany === 'function'
          ? await this.prisma.users
              .findMany({
                where: { id: { in: enrolledUserIds } },
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true,
                  phone: true,
                  tenantId: true,
                  tenant: { select: { name: true } },
                },
              })
              .catch(() => [])
          : [];
      const enrolledUserMap = new Map<string, any>(
        (Array.isArray(enrolledUserRows) ? enrolledUserRows : [])
          .filter((u: any) => u?.id)
          .map((u: any) => [u.id, u]),
      );
      const enrollmentNumByBatchUser = new Map<string, string>();
      (Array.isArray(enrollmentRows) ? enrollmentRows : []).forEach((e: any) => {
        if (e?.batchId && e?.studentUserId && e?.enrollmentNumber) {
          enrollmentNumByBatchUser.set(`${e.batchId}:${e.studentUserId}`, e.enrollmentNumber);
        }
      });

      const enrolledStudentsByBatch = new Map<string, Set<string>>();
      const retailStudentsByBatch = new Map<string, Set<string>>();
      (Array.isArray(enrollmentRows) ? enrollmentRows : []).forEach((e: any) => {
        if (!e?.batchId) return;
        const stuKey = e.studentUserId || e.id || `${e.batchId}-${e.enrollmentNumber || ''}`;
        if (!enrolledStudentsByBatch.has(e.batchId)) {
          enrolledStudentsByBatch.set(e.batchId, new Set());
        }
        enrolledStudentsByBatch.get(e.batchId)!.add(stuKey);
        if (String(e.enrollmentNumber || '').toUpperCase().startsWith('RET-')) {
          if (!retailStudentsByBatch.has(e.batchId)) {
            retailStudentsByBatch.set(e.batchId, new Set());
          }
          retailStudentsByBatch.get(e.batchId)!.add(stuKey);
        }
      });

      const mapped = dbBatches.map((db: any) => {
        const resolvedInstId = db.batchInstitutions?.[0]?.institutionId || db.tenantId || null;
        const courseName = db.courseId ? courseMap.get(db.courseId) || null : null;
        const tutorId = db.liveClasses?.[0]?.mainTutorUserId;
        const activeEnrolledSet = enrolledStudentsByBatch.get(db.id);
        const enrolledCount = activeEnrolledSet
          ? activeEnrolledSet.size
          : typeof db._count?.enrollments === 'number'
            ? db._count.enrollments
            : Array.isArray(db.enrollments)
              ? db.enrollments.filter((e: any) => !e?.status || e.status === 'ACTIVE').length
              : 0;
        const retailEnrolledCount = retailStudentsByBatch.get(db.id)?.size ?? 0;

        const batchScheds = schedulesByBatch.get(db.id) || [];
        const scheduleDays = Array.from(
          new Set(
            batchScheds
              .map((s: any) => DAY_NAMES[Number(s.dayOfWeekNumber)])
              .filter(Boolean),
          ),
        );
        const isWeekendOnly =
          scheduleDays.length > 0 && scheduleDays.every((d) => d === 'SAT' || d === 'SUN');
        const schedStart24 = batchScheds[0]?.startTime || null;
        const schedEnd24 = batchScheds[0]?.endTime || null;
        const fmt12 = (t24: string | null) => {
          if (!t24) return null;
          const p = this.parseBatchTimeString(t24);
          if (!p) return t24;
          const h12 = p.hours % 12 || 12;
          const ampm = p.hours >= 12 ? 'PM' : 'AM';
          return `${String(h12).padStart(2, '0')}:${String(p.minutes).padStart(2, '0')} ${ampm}`;
        };
        const schedTimingFormatted =
          schedStart24 && schedEnd24 ? `${fmt12(schedStart24)} – ${fmt12(schedEnd24)}` : null;
        const liveClassTimingFormatted =
          db.liveClasses?.[0]?.scheduledStartTime && db.liveClasses?.[0]?.scheduledEndTime
            ? `${new Date(db.liveClasses[0].scheduledStartTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} – ${new Date(db.liveClasses[0].scheduledEndTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`
            : null;
        const batchTutorInfo = tutorsByBatch.get(db.id);
        const resolvedTutorId = batchTutorInfo?.main || tutorId;
        const resolvedModerators = (batchTutorInfo?.moderators || [])
          .map((tid) => tutorMap.get(tid))
          .filter(Boolean) as string[];

        return {
          id: db.id,
          name: db.name,
          code: db.code,
          institutionId: resolvedInstId,
          institutionName: resolvedInstId ? instMap.get(resolvedInstId) || null : null,
          programId: db.courseId || null,
          programName: courseName,
          departmentName: null,
          academicYear: null,
          admissionYear: null,
          graduationYear: null,
          currentSemesterNumber: null,
          sectionsCount: null,
          studentsCount: db.maxStudents ?? null,
          maxStudents: db.maxStudents ?? null,
          enrolledCount,
          retailEnrolledCount,
          studentIds: activeEnrolledSet ? Array.from(activeEnrolledSet) : [],
          enrolledStudentsList: activeEnrolledSet
            ? Array.from(activeEnrolledSet)
                .map((uid) => {
                  const u = enrolledUserMap.get(uid);
                  if (!u) return null;
                  const fullName = [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email || 'Student';
                  return {
                    id: u.id,
                    name: fullName,
                    rollNo: enrollmentNumByBatchUser.get(`${db.id}:${u.id}`) || '—',
                    email: u.email || '—',
                    mobile: u.phone || '—',
                    collegeName: u.tenant?.name || 'Retail Learner',
                    cefrLevel: 'A1',
                  };
                })
                .filter(Boolean)
            : [],
          _count: {
            enrollments: enrolledCount,
          },
          courseIds: db.courseId ? [db.courseId] : [],
          courseNames: courseName ? [courseName] : [],
          startTime: schedStart24,
          endTime: schedEnd24,
          batchTiming: schedTimingFormatted || liveClassTimingFormatted,
          scheduleDays,
          scheduleType: isWeekendOnly ? 'Weekend' : 'Weekday',
          startDate: db.startDate ? this.formatIstYmd(new Date(db.startDate)) : null,
          endDate: db.endDate ? this.formatIstYmd(new Date(db.endDate)) : null,
          assignedFacultyName: resolvedTutorId ? tutorMap.get(resolvedTutorId) || null : null,
          assignedStaffNames: resolvedModerators,
          status: db.status === 'ONGOING' ? 'ACTIVE' : db.status || null,
        };
      });

      return {
        status: 'success',
        total,
        page: pg.page,
        limit: pg.limit,
        hasMore,
        nextCursor,
        data: mapped,
      };
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to load batches.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('batches')
  async createBatch(@Req() req: any, @Body() payload: any) {
    const tenantId = await this.resolveTenantForWrite(
      req,
      payload?.tenantId || payload?.collegeId || payload?.institutionId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'],
    );

    const requesterId = typeof req.user?.sub === 'string' ? req.user.sub.trim() : '';
    if (!requesterId) {
      throw new ForbiddenException('Missing authenticated user identity.');
    }

    const batchName = String(payload?.name || '').trim();
    if (!batchName) {
      throw new BadRequestException('Batch name is required.');
    }

    const courseId = payload?.courseId || payload?.courseIds?.[0];
    if (!courseId) {
      throw new BadRequestException('courseId is required.');
    }

    const courseRow = await this.prisma.courses.findUnique({ where: { id: courseId } });
    if (!courseRow) {
      throw new NotFoundException('Course not found.');
    }
    const userRole = (req.user?.role || '').toUpperCase();
    const isGlobalAcademicRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    if (!isGlobalAcademicRole && courseRow.tenantId && courseRow.tenantId !== tenantId) {
      throw new ForbiddenException('Course does not belong to the target tenant.');
    }

    let validatedTutorId: string | null = null;
    const rawTutorId = payload?.leadFacultyId || payload?.mainTutorUserId || payload?.assignedFacultyId;
    if (rawTutorId) {
      const facultyUser = await this.prisma.users.findUnique({ where: { id: rawTutorId } });
      if (!facultyUser || facultyUser.userType !== 'TUTOR') {
        throw new NotFoundException('Assigned faculty tutor not found.');
      }
      if (!isGlobalAcademicRole && facultyUser.tenantId !== tenantId) {
        throw new ForbiddenException('Assigned faculty does not belong to the target tenant.');
      }
      validatedTutorId = facultyUser.id;
    }

    const nodeCrypto = require('crypto');
    const batchId = payload?.id || `batch-${nodeCrypto.randomUUID().slice(0, 8)}`;
    const approvalId = `appr-bat-${nodeCrypto.randomUUID().slice(0, 8)}`;

    let durationDays = 30;
    let courseTotalSessions: number | null = null;
    try {
      const parsedDesc = courseRow.description ? JSON.parse(courseRow.description) : null;
      if (parsedDesc?.durationDays && Number(parsedDesc.durationDays) > 0) {
        durationDays = Number(parsedDesc.durationDays);
      }
      const rawCourseSessions = parsedDesc?.totalSessions ?? parsedDesc?.sessionsCount;
      if (
        rawCourseSessions !== undefined &&
        rawCourseSessions !== null &&
        Number.isFinite(Number(rawCourseSessions)) &&
        Number(rawCourseSessions) > 0
      ) {
        courseTotalSessions = Math.floor(Number(rawCourseSessions));
      }
    } catch { }

    const rawBodySessions = payload?.totalSessions ?? payload?.sessionsCount;
    const bodyTotalSessions =
      rawBodySessions !== undefined &&
        rawBodySessions !== null &&
        Number.isFinite(Number(rawBodySessions)) &&
        Number(rawBodySessions) > 0
        ? Math.floor(Number(rawBodySessions))
        : null;
    const targetSessions =
      courseTotalSessions ??
      bodyTotalSessions ??
      (Number.isFinite(Number(courseRow.totalHours)) && Number(courseRow.totalHours) > 0
        ? Math.floor(Number(courseRow.totalHours))
        : null);

    const extractYmd = (raw: any): string | null => {
      const str = String(raw || '').trim();
      const m = str.match(/^(\d{4}-\d{2}-\d{2})/);
      if (!m) return null;
      const [y, mo, d] = m[1].split('-').map((n) => parseInt(n, 10));
      const check = new Date(y, mo - 1, d);
      if (check.getFullYear() !== y || check.getMonth() !== mo - 1 || check.getDate() !== d) {
        return null;
      }
      return m[1];
    };
    const toDateStr = (dt: Date): string => {
      const yy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      return `${yy}-${mm}-${dd}`;
    };

    let parsedStart = payload?.startTime !== undefined ? this.parseBatchTimeString(payload.startTime) : null;
    let parsedEnd = payload?.endTime !== undefined ? this.parseBatchTimeString(payload.endTime) : null;
    const rawSlot = payload?.batchTiming ?? payload?.timingSlot;
    if ((!parsedStart || !parsedEnd) && rawSlot) {
      const parts = String(rawSlot).split(/\s*[-–]\s*/);
      if (parts.length === 2) {
        parsedStart = parsedStart || this.parseBatchTimeString(parts[0]);
        parsedEnd = parsedEnd || this.parseBatchTimeString(parts[1]);
      }
    }
    const sH = parsedStart ? parsedStart.hours : 9;
    const sM = parsedStart ? parsedStart.minutes : 0;
    const eH = parsedEnd ? parsedEnd.hours : 10;
    const eM = parsedEnd ? parsedEnd.minutes : 30;
    const durationMins = Math.max(30, (eH * 60 + eM) - (sH * 60 + sM));

    const hasExplicitDates = Array.isArray(payload?.selectedClassDates) && payload.selectedClassDates.length > 0;
    let sessionDates: string[] = [];
    if (hasExplicitDates) {
      const normalizedDates = Array.from(
        new Set<string>(
          payload.selectedClassDates
            .map((d: any) => extractYmd(d))
            .filter((d: string | null): d is string => Boolean(d)),
        ),
      ).sort((a, b) => a.localeCompare(b));
      if (normalizedDates.length === 0) {
        throw new BadRequestException('Invalid selectedClassDates provided. Expected YYYY-MM-DD dates.');
      }
      const explicitCap = courseTotalSessions ?? bodyTotalSessions;
      sessionDates = explicitCap && explicitCap > 0 ? normalizedDates.slice(0, explicitCap) : normalizedDates;
    } else {
      const rawDays = Array.isArray(payload?.scheduleDays) && payload.scheduleDays.length > 0
        ? this.parseBatchDayNumbers(payload.scheduleDays)
        : [1, 2, 3, 4, 5, 6];
      const allowedDayNums = new Set<number>(rawDays.length > 0 ? rawDays : [1, 2, 3, 4, 5, 6]);

      const holidaySet = new Set<string>();
      const addHolidayEntry = (raw: any) => {
        const ymd = extractYmd(typeof raw === 'string' ? raw : (raw?.date || raw?.holidayDate || raw?.startDate));
        if (ymd) holidaySet.add(ymd);
      };
      if (Array.isArray(payload?.holidays)) {
        payload.holidays.forEach(addHolidayEntry);
      } else if (payload?.holidays && typeof payload.holidays === 'object') {
        Object.keys(payload.holidays).forEach(addHolidayEntry);
      }
      if (Array.isArray(payload?.excludedDates)) {
        payload.excludedDates.forEach(addHolidayEntry);
      }
      if (typeof this.prisma.holidays?.findMany === 'function') {
        try {
          const dbHolidays = await this.prisma.holidays.findMany({
            where: { tenantId },
            select: { holidayDate: true },
          });
          for (const h of dbHolidays) {
            if (h?.holidayDate) {
              const hd = new Date(h.holidayDate);
              const ymd = `${hd.getUTCFullYear()}-${String(hd.getUTCMonth() + 1).padStart(2, '0')}-${String(hd.getUTCDate()).padStart(2, '0')}`;
              holidaySet.add(ymd);
            }
          }
        } catch { }
      }

      const startYmd = extractYmd(payload?.startDate) || toDateStr(new Date());
      const [sy, sm, sd] = startYmd.split('-').map((n) => parseInt(n, 10));
      if (targetSessions && targetSessions > 0) {
        const maxScanDays = Math.max(365 * 5, targetSessions * 30);
        for (let offset = 0; offset < maxScanDays && sessionDates.length < targetSessions; offset++) {
          const cursor = new Date(sy, sm - 1, sd + offset);
          if (!allowedDayNums.has(cursor.getDay())) continue;
          const ymd = toDateStr(cursor);
          if (holidaySet.has(ymd)) continue;
          sessionDates.push(ymd);
        }
      } else {
        for (let offset = 0; offset < durationDays; offset++) {
          const cursor = new Date(sy, sm - 1, sd + offset);
          if (!allowedDayNums.has(cursor.getDay())) continue;
          const ymd = toDateStr(cursor);
          if (holidaySet.has(ymd)) continue;
          sessionDates.push(ymd);
        }
      }
    }

    const resolvedStartYmd = extractYmd(payload?.startDate) || sessionDates[0] || toDateStr(new Date());
    const [bsY, bsM, bsD] = resolvedStartYmd.split('-').map((n) => parseInt(n, 10));
    const batchStartDate = new Date(bsY, bsM - 1, bsD, 0, 0, 0, 0);
    const resolvedEndYmd = extractYmd(payload?.endDate) || (sessionDates.length > 0 ? sessionDates[sessionDates.length - 1] : null);
    const batchEndDate = resolvedEndYmd
      ? (() => {
        const [beY, beM, beD] = resolvedEndYmd.split('-').map((n) => parseInt(n, 10));
        return new Date(beY, beM - 1, beD, 23, 59, 59, 999);
      })()
      : new Date(batchStartDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

    const pattern = await this.prisma.courseDurationPatterns.findFirst({ where: { courseId } });

    const rawStuIds = Array.isArray(payload?.studentIds)
      ? payload.studentIds
      : Array.isArray(payload?.selectedStudentIds)
        ? payload.selectedStudentIds
        : [];
    const stuIds: string[] = Array.from(
      new Set(rawStuIds.map((id: any) => String(id || '').trim()).filter(Boolean)),
    );
    if (stuIds.length > 0) {
      const foundStudents = await this.prisma.users.findMany({
        where: { id: { in: stuIds } },
        select: { id: true, userType: true, tenantId: true },
      });
      const studentMap = new Map<string, any>(foundStudents.map((s: any) => [s.id, s]));
      for (const sid of stuIds) {
        const stu = studentMap.get(sid);
        if (!stu || stu.userType !== 'STUDENT') {
          throw new BadRequestException(`Invalid or nonexistent student ID: ${sid}`);
        }
        if (stu.tenantId !== tenantId) {
          throw new ForbiddenException(`Student ${sid} does not belong to the target tenant.`);
        }
      }
    }

    const batchApprovalRequest = {
      id: approvalId,
      requestType: 'BATCH_CREATION',
      title: `Batch Authorization: ${batchName}`,
      description: `Batch ${batchName} submitted for authorization.`,
      entityType: 'BATCH',
      entityId: batchId,
      requestedByUserId: requesterId,
      priority: 'MEDIUM',
      institutionId: tenantId,
      currentStatus: 'PENDING',
      createdAt: new Date().toISOString(),
      submittedPayload: {
        batchId,
        batchName,
        courseId,
        courseName: courseRow.name,
        studentsCount: payload?.studentsCount ? Number(payload.studentsCount) : null,
        batchTiming: payload?.batchTiming || null,
        scheduleDays: Array.isArray(payload?.scheduleDays) ? payload.scheduleDays : [],
        selectedClassDates: sessionDates,
        targetSessions: targetSessions ?? sessionDates.length,
        liveClassesCount: sessionDates.length,
        assignedFacultyId: validatedTutorId,
        category: 'ACADEMIC_BATCH',
        urgency: 'MEDIUM',
        institutionId: tenantId,
      },
    };

    let createdBatch: any;
    try {
      createdBatch = await this.prisma.$transaction(async (tx: any) => {
        const dbBatch = await tx.batches.create({
          data: {
            id: batchId,
            code: (payload?.code || `BAT-${nodeCrypto.randomUUID().slice(0, 6)}`).toUpperCase(),
            name: batchName,
            courseId,
            tenantId,
            durationPatternId: pattern?.id || 'STANDARD',
            maxStudents: (payload?.maxStudents ?? payload?.studentsCount) ? Number(payload.maxStudents ?? payload.studentsCount) : 60,
            startDate: batchStartDate,
            endDate: batchEndDate,
            status: 'ONGOING',
          } as any,
        });

        if (stuIds.length > 0) {
          await tx.studentBatchEnrollments.createMany({
            data: stuIds.map((sid: string, idx: number) => ({
              batchId: dbBatch.id,
              studentUserId: sid,
              tenantId,
              enrollmentNumber: `ENR-${Date.now().toString().slice(-6)}-${idx + 1}`,
              validityExpiresAt: new Date(Date.now() + 365 * 86400000),
              status: 'ACTIVE',
            })),
            skipDuplicates: true,
          });
        }

        if (validatedTutorId) {
          await tx.batchTutors.create({
            data: {
              batchId: dbBatch.id,
              tutorUserId: validatedTutorId,
              tutorRole: 'MAIN_TUTOR',
              institutionId: tenantId,
            },
          });
        }

        if (sessionDates.length > 0 && typeof tx.liveClasses?.createMany === 'function') {
          const tutorForLiveClasses = validatedTutorId || 'UNASSIGNED';
          const sessions = sessionDates.map((dateStr, idx) => {
            const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
            const start = new Date(y, m - 1, d, sH, sM, 0, 0);
            const end = new Date(start.getTime() + durationMins * 60000);
            return {
              tenantId,
              batchId: dbBatch.id,
              mainTutorUserId: tutorForLiveClasses,
              title: `${batchName} — Session ${idx + 1}`,
              scheduledStartTime: start,
              scheduledEndTime: end,
              status: 'SCHEDULED',
            };
          });
          await tx.liveClasses.createMany({ data: sessions, skipDuplicates: true });
        }

        await tx.approvalRequests.create({
          data: {
            id: batchApprovalRequest.id,
            requestType: 'TUTOR_ASSIGNMENT' as any,
            title: batchApprovalRequest.title,
            description: batchApprovalRequest.description,
            entityType: 'BATCH',
            entityId: dbBatch.id,
            requestedByUserId: requesterId,
            priority: 'MEDIUM',
            institutionId: tenantId,
            currentStatus: 'PENDING',
            submittedPayload: batchApprovalRequest.submittedPayload,
          },
        });

        return dbBatch;
      });
    } catch (error) {
      console.error('[createBatch] transaction failed:', error);
      throw new ServiceUnavailableException('Unable to create batch.');
    }

    BackendCacheService.invalidate('batches_master');
    BackendCacheService.invalidate('live_classes_list');
    BackendCacheService.invalidate('students_master_list');

    PortalsDataController.broadcastEvent('BATCHES_UPDATED', createdBatch);
    PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', batchApprovalRequest);

    return {
      status: 'success',
      message: 'Batch created and submitted for Super Admin authorization',
      data: {
        ...createdBatch,
        targetSessions: targetSessions ?? sessionDates.length,
        liveClassesCount: sessionDates.length,
      },
      approvalId: batchApprovalRequest.id,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('batches/:id/delete')
  async deleteBatch(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to delete batches.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const batch = await this.prisma.batches.findUnique({
        where: { id },
        select: { id: true, tenantId: true },
      });
      if (!batch) {
        throw new NotFoundException('Batch not found.');
      }
      if (!isGlobalRole && (!batch.tenantId || batch.tenantId !== jwtTenantId)) {
        throw new ForbiddenException('Cannot delete batch for another tenant.');
      }

      await this.prisma.batches.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to delete batch.');
    }

    PortalsDataController.broadcastEvent('BATCHES_UPDATED');
    return { status: 'success', message: 'Batch cancelled' };
  }

  private parseBatchTimeString(raw: any): { hours: number; minutes: number; formatted24: string } | null {
    const str = String(raw || '').trim();
    if (!str) return null;

    const m12 = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (m12) {
      let hours = parseInt(m12[1], 10);
      const minutes = parseInt(m12[2], 10);
      const meridiem = m12[3].toUpperCase();
      if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
      if (meridiem === 'PM' && hours < 12) hours += 12;
      if (meridiem === 'AM' && hours === 12) hours = 0;
      return {
        hours,
        minutes,
        formatted24: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
      };
    }

    const m24 = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (m24) {
      const hours = parseInt(m24[1], 10);
      const minutes = parseInt(m24[2], 10);
      if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
      return {
        hours,
        minutes,
        formatted24: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
      };
    }

    return null;
  }

  private parseBatchDayNumbers(scheduleDays: any[]): number[] {
    const dayMap: Record<string, number> = {
      sun: 0,
      mon: 1,
      tue: 2,
      wed: 3,
      thu: 4,
      fri: 5,
      sat: 6,
    };
    const result = new Set<number>();
    for (const item of scheduleDays) {
      if (typeof item === 'number' && Number.isInteger(item) && item >= 0 && item <= 6) {
        result.add(item);
        continue;
      }
      const key = String(item || '').trim().toLowerCase().slice(0, 3);
      if (key in dayMap) {
        result.add(dayMap[key]);
      }
    }
    return Array.from(result).sort((a, b) => a - b);
  }

  private formatIstYmd(dt: Date): string {
    const ist = new Date(dt.getTime() + 330 * 60000);
    const y = ist.getUTCFullYear();
    const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
    const d = String(ist.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private buildIstDate(ymd: string, hours: number, minutes: number): Date {
    const hh = String(hours).padStart(2, '0');
    const mm = String(minutes).padStart(2, '0');
    return new Date(`${ymd}T${hh}:${mm}:00+05:30`);
  }

  private parseIstTimeFromDate(dt: Date): { hours: number; minutes: number; formatted24: string } | null {
    if (!(dt instanceof Date) || Number.isNaN(dt.getTime())) return null;
    const ist = new Date(dt.getTime() + 330 * 60000);
    const hours = ist.getUTCHours();
    const minutes = ist.getUTCMinutes();
    return {
      hours,
      minutes,
      formatted24: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Patch('batches/:id')
  @Put('batches/:id')
  async updateBatch(@Req() req: any, @Param('id') id: string, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to update batches.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    const existingBatch = await this.prisma.batches.findUnique({
      where: { id },
      select: {
        id: true,
        tenantId: true,
        name: true,
        status: true,
        maxStudents: true,
        startDate: true,
        endDate: true,
      },
    });
    if (!existingBatch) {
      throw new NotFoundException('Batch not found.');
    }
    if (!isGlobalRole && (!existingBatch.tenantId || existingBatch.tenantId !== jwtTenantId)) {
      throw new ForbiddenException('Cannot update batch for another tenant.');
    }

    // Resolve timing updates from startTime/endTime or timingSlot/batchTiming
    let parsedStart = payload?.startTime !== undefined ? this.parseBatchTimeString(payload.startTime) : null;
    let parsedEnd = payload?.endTime !== undefined ? this.parseBatchTimeString(payload.endTime) : null;
    const rawSlot = payload?.timingSlot ?? payload?.batchTiming;
    if ((!parsedStart || !parsedEnd) && rawSlot) {
      const parts = String(rawSlot).split(/\s*[-–]\s*/);
      if (parts.length === 2) {
        parsedStart = parsedStart || this.parseBatchTimeString(parts[0]);
        parsedEnd = parsedEnd || this.parseBatchTimeString(parts[1]);
      }
    }

    const hasTimingFields =
      payload?.startTime !== undefined ||
      payload?.endTime !== undefined ||
      payload?.timingSlot !== undefined ||
      payload?.batchTiming !== undefined;
    if (hasTimingFields && (!parsedStart || !parsedEnd)) {
      throw new BadRequestException('Invalid batch timing format. Provide valid startTime and endTime.');
    }

    const hasScheduleDays = Array.isArray(payload?.scheduleDays);
    const dayNumbers = hasScheduleDays ? this.parseBatchDayNumbers(payload.scheduleDays) : [];
    if (hasScheduleDays && payload.scheduleDays.length > 0 && dayNumbers.length === 0) {
      throw new BadRequestException('Invalid scheduleDays provided.');
    }

    const hasSelectedDatesArray = Array.isArray(payload?.selectedClassDates);
    const rawSelectedDates: string[] = hasSelectedDatesArray
      ? payload.selectedClassDates
        .map((d: any) => {
          const m = String(d || '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
          if (!m) return null;
          const [y, mo, day] = m[1].split('-').map((n) => parseInt(n, 10));
          const check = new Date(y, mo - 1, day);
          if (check.getFullYear() !== y || check.getMonth() !== mo - 1 || check.getDate() !== day) {
            return null;
          }
          return m[1];
        })
        .filter((d: string | null): d is string => Boolean(d))
      : [];
    if (hasSelectedDatesArray && payload.selectedClassDates.length > 0 && rawSelectedDates.length === 0) {
      throw new BadRequestException('Invalid selectedClassDates provided. Expected YYYY-MM-DD dates.');
    }

    const rawTutorId = payload?.leadFacultyId ?? payload?.tutorId ?? payload?.mainTutorUserId ?? payload?.assignedFacultyId;
    let validatedTutorId: string | null = null;
    if (rawTutorId !== undefined && rawTutorId !== null && String(rawTutorId).trim() !== '') {
      const candidateTutorId = String(rawTutorId).trim();
      const facultyUser = await this.prisma.users.findUnique({ where: { id: candidateTutorId } });
      if (!facultyUser || facultyUser.userType !== 'TUTOR') {
        throw new NotFoundException('Assigned faculty tutor not found.');
      }
      if (!isGlobalRole && existingBatch.tenantId && facultyUser.tenantId !== existingBatch.tenantId) {
        throw new ForbiddenException('Assigned faculty does not belong to the target tenant.');
      }
      validatedTutorId = facultyUser.id;
    }

    const hasStudentIds = Array.isArray(payload?.studentIds) || Array.isArray(payload?.selectedStudentIds);
    const rawStuIds = Array.isArray(payload?.studentIds)
      ? payload.studentIds
      : Array.isArray(payload?.selectedStudentIds)
        ? payload.selectedStudentIds
        : [];
    const stuIds: string[] = Array.from(
      new Set(rawStuIds.map((sid: any) => String(sid || '').trim()).filter(Boolean)),
    );
    const studentTenantMap = new Map<string, string | null>();
    if (hasStudentIds && stuIds.length > 0) {
      const foundStudents = await this.prisma.users.findMany({
        where: { id: { in: stuIds } },
        select: { id: true, userType: true, tenantId: true },
      });
      const studentMap = new Map<string, any>(foundStudents.map((s: any) => [s.id, s]));
      for (const sid of stuIds) {
        const stu = studentMap.get(sid);
        if (!stu || stu.userType !== 'STUDENT') {
          throw new BadRequestException(`Invalid or nonexistent student ID: ${sid}`);
        }
        if (!isGlobalRole && existingBatch.tenantId && stu.tenantId !== existingBatch.tenantId) {
          throw new ForbiddenException(`Student ${sid} does not belong to the target tenant.`);
        }
        studentTenantMap.set(sid, stu.tenantId ?? null);
      }
    }

    const batchUpdateData: any = {};
    if (payload?.name !== undefined && String(payload.name).trim()) {
      batchUpdateData.name = String(payload.name).trim();
    }
    if (payload?.studentsCount !== undefined || payload?.maxStudents !== undefined) {
      const maxStudents = Number(payload.maxStudents ?? payload.studentsCount);
      if (!Number.isFinite(maxStudents) || maxStudents <= 0) {
        throw new BadRequestException('maxStudents must be a positive number.');
      }
      batchUpdateData.maxStudents = maxStudents;
    }
    if (payload?.status !== undefined) {
      const normalizedStatus = String(payload.status).trim().toUpperCase();
      batchUpdateData.status = normalizedStatus === 'ACTIVE' ? 'ONGOING' : normalizedStatus;
    }
    if (payload?.startDate) {
      batchUpdateData.startDate = new Date(payload.startDate);
    }
    if (payload?.endDate) {
      batchUpdateData.endDate = new Date(payload.endDate);
    }

    let result: {
      batch: any;
      updatedLiveClassesCount: number;
      updatedSchedulesCount: number;
      effectiveStart: { hours: number; minutes: number; formatted24: string } | null;
      effectiveEnd: { hours: number; minutes: number; formatted24: string } | null;
    };
    try {
      result = await this.prisma.$transaction(async (tx: any) => {
        const updatedBatch = Object.keys(batchUpdateData).length > 0
          ? await tx.batches.update({ where: { id }, data: batchUpdateData })
          : existingBatch;

        if (validatedTutorId && tx.batchTutors) {
          if (typeof tx.batchTutors.deleteMany === 'function') {
            await tx.batchTutors.deleteMany({
              where: { batchId: id, tutorRole: 'MAIN_TUTOR' },
            });
          }
          if (typeof tx.batchTutors.create === 'function') {
            await tx.batchTutors.create({
              data: {
                batchId: id,
                tutorUserId: validatedTutorId,
                tutorRole: 'MAIN_TUTOR',
                institutionId: existingBatch.tenantId ?? null,
              },
            });
          }
        }

        if (hasStudentIds && tx.studentBatchEnrollments) {
          if (typeof tx.studentBatchEnrollments.updateMany === 'function') {
            await tx.studentBatchEnrollments.updateMany({
              where: {
                batchId: id,
                status: 'ACTIVE',
                ...(stuIds.length > 0 ? { studentUserId: { notIn: stuIds } } : {}),
              },
              data: {
                status: 'DROPPED',
                leftAt: new Date(),
              },
            });
          }
          const nodeCrypto = require('crypto');
          for (let idx = 0; idx < stuIds.length; idx++) {
            const sid = stuIds[idx];
            const enrollTenantId = existingBatch.tenantId || studentTenantMap.get(sid) || jwtTenantId || 'DEFAULT';
            if (typeof tx.studentBatchEnrollments.upsert === 'function') {
              await tx.studentBatchEnrollments.upsert({
                where: { studentUserId_batchId: { studentUserId: sid, batchId: id } },
                update: {
                  status: 'ACTIVE',
                  leftAt: null,
                },
                create: {
                  batchId: id,
                  studentUserId: sid,
                  tenantId: enrollTenantId,
                  enrollmentNumber: `ENR-${Date.now().toString().slice(-6)}-${nodeCrypto.randomUUID().slice(0, 4)}-${idx + 1}`,
                  validityExpiresAt: new Date(Date.now() + 365 * 86400000),
                  status: 'ACTIVE',
                },
              });
            }
          }
        }

        let updatedSchedulesCount = 0;
        let effectiveStart = parsedStart;
        let effectiveEnd = parsedEnd;

        if ((!effectiveStart || !effectiveEnd) && (hasScheduleDays || rawSelectedDates.length > 0)) {
          const existingSchedule = typeof tx.batchSchedules?.findFirst === 'function'
            ? await tx.batchSchedules.findFirst({
              where: { batchId: id },
              select: { startTime: true, endTime: true },
            })
            : null;
          if (existingSchedule) {
            effectiveStart = effectiveStart || this.parseBatchTimeString(existingSchedule.startTime);
            effectiveEnd = effectiveEnd || this.parseBatchTimeString(existingSchedule.endTime);
          }
        }

        const existingLiveClass =
          ((!effectiveStart || !effectiveEnd) && (hasScheduleDays || rawSelectedDates.length > 0)) ||
            (!validatedTutorId && rawSelectedDates.length > 0)
            ? (typeof tx.liveClasses?.findFirst === 'function'
              ? await tx.liveClasses.findFirst({
                where: { batchId: id },
                orderBy: { scheduledStartTime: 'asc' },
                select: {
                  scheduledStartTime: true,
                  scheduledEndTime: true,
                  mainTutorUserId: true,
                },
              })
              : null)
            : null;

        if ((!effectiveStart || !effectiveEnd) && existingLiveClass) {
          if (!effectiveStart && existingLiveClass.scheduledStartTime) {
            effectiveStart = this.parseIstTimeFromDate(new Date(existingLiveClass.scheduledStartTime));
          }
          if (!effectiveEnd && existingLiveClass.scheduledEndTime) {
            effectiveEnd = this.parseIstTimeFromDate(new Date(existingLiveClass.scheduledEndTime));
          }
        }

        if (hasScheduleDays && dayNumbers.length > 0) {
          await tx.batchSchedules.deleteMany({ where: { batchId: id } });
          const start24 = effectiveStart ? effectiveStart.formatted24 : '09:00';
          const end24 = effectiveEnd ? effectiveEnd.formatted24 : '10:30';
          await tx.batchSchedules.createMany({
            data: dayNumbers.map((dayOfWeekNumber) => ({
              batchId: id,
              dayOfWeekNumber,
              startTime: start24,
              endTime: end24,
            })),
          });
          updatedSchedulesCount = dayNumbers.length;
        } else if (parsedStart && parsedEnd) {
          const existingSchedules = await tx.batchSchedules.findMany({
            where: { batchId: id },
            select: { id: true },
          });
          if (existingSchedules.length > 0) {
            const res = await tx.batchSchedules.updateMany({
              where: { batchId: id },
              data: {
                startTime: parsedStart.formatted24,
                endTime: parsedEnd.formatted24,
              },
            });
            updatedSchedulesCount = res?.count ?? existingSchedules.length;
          } else {
            const defaultDays = [1, 2, 3, 4, 5, 6];
            await tx.batchSchedules.createMany({
              data: defaultDays.map((dayOfWeekNumber) => ({
                batchId: id,
                dayOfWeekNumber,
                startTime: parsedStart!.formatted24,
                endTime: parsedEnd!.formatted24,
              })),
            });
            updatedSchedulesCount = defaultDays.length;
          }
        }

        let updatedLiveClassesCount = 0;
        if (rawSelectedDates.length > 0) {
          const resolvedStart = effectiveStart || { hours: 9, minutes: 0, formatted24: '09:00' };
          const resolvedEnd = effectiveEnd || { hours: 10, minutes: 30, formatted24: '10:30' };
          effectiveStart = resolvedStart;
          effectiveEnd = resolvedEnd;
          const durationMins = Math.max(
            30,
            (resolvedEnd.hours * 60 + resolvedEnd.minutes) - (resolvedStart.hours * 60 + resolvedStart.minutes),
          );

          const batchTutor = !validatedTutorId && typeof tx.batchTutors?.findFirst === 'function'
            ? await tx.batchTutors.findFirst({
              where: { batchId: id },
              select: { tutorUserId: true },
            })
            : null;
          const mainTutorUserId =
            validatedTutorId ||
            batchTutor?.tutorUserId ||
            existingLiveClass?.mainTutorUserId ||
            req.user?.sub ||
            req.user?.id ||
            req.user?.userId ||
            'UNASSIGNED';

          const existingBatchClasses =
            typeof tx.liveClasses?.findMany === 'function'
              ? (await tx.liveClasses.findMany({
                where: { batchId: id },
                select: { id: true, status: true, scheduledStartTime: true },
              })) || []
              : [];

          const oldIds = existingBatchClasses
            .filter((lc: any) => lc?.id && lc.status !== 'LIVE')
            .map((lc: any) => lc.id);
          const activeLiveClasses = existingBatchClasses.filter((lc: any) => lc?.status === 'LIVE');
          const preservedDateSet = new Set<string>(
            activeLiveClasses
              .filter((pc: any) => pc?.scheduledStartTime)
              .map((pc: any) => this.formatIstYmd(new Date(pc.scheduledStartTime))),
          );

          const sortedDates = Array.from(new Set<string>(rawSelectedDates))
            .filter((d) => !preservedDateSet.has(d))
            .sort();

          const hasOldRecordings =
            oldIds.length > 0 && typeof tx.recordings?.findMany === 'function'
              ? (
                (await tx.recordings.findMany({
                  where: { liveClassId: { in: oldIds } },
                  select: { id: true },
                })) || []
              ).length > 0
              : false;

          if (sortedDates.length > 0) {
            const newClassesData = sortedDates.map((dateStr, idx) => {
              const start = this.buildIstDate(dateStr, resolvedStart.hours, resolvedStart.minutes);
              const end = new Date(start.getTime() + durationMins * 60000);
              return {
                tenantId: existingBatch.tenantId ?? null,
                batchId: id,
                mainTutorUserId,
                title: `${updatedBatch.name} — Session ${activeLiveClasses.length + idx + 1}`,
                scheduledStartTime: start,
                scheduledEndTime: end,
                status: 'SCHEDULED' as const,
              };
            });
            await tx.liveClasses.createMany({ data: newClassesData });
            updatedLiveClassesCount = newClassesData.length;
          }

          if (oldIds.length > 0) {
            if (hasOldRecordings && typeof tx.recordings?.updateMany === 'function') {
              const targetNewClass =
                (sortedDates.length > 0 && typeof tx.liveClasses?.findFirst === 'function'
                  ? await tx.liveClasses.findFirst({
                    where: { batchId: id, id: { notIn: oldIds } },
                    orderBy: { scheduledStartTime: 'asc' },
                    select: { id: true },
                  })
                  : null) || (activeLiveClasses[0]?.id ? { id: activeLiveClasses[0].id } : null);

              if (targetNewClass?.id) {
                await tx.recordings.updateMany({
                  where: { liveClassId: { in: oldIds } },
                  data: { liveClassId: targetNewClass.id },
                });
              }
            }

            if (typeof tx.attendanceSessions?.deleteMany === 'function') {
              await tx.attendanceSessions.deleteMany({
                where: { liveClassId: { in: oldIds } },
              });
            }

            await tx.liveClasses.deleteMany({
              where: { id: { in: oldIds } },
            });
          } else if (existingBatchClasses.length === 0 && typeof tx.liveClasses?.deleteMany === 'function') {
            // No pre-existing rows found (no-op safety)
          }
        } else if (parsedStart && parsedEnd && effectiveStart && effectiveEnd) {
          const durationMins = Math.max(
            30,
            (effectiveEnd.hours * 60 + effectiveEnd.minutes) - (effectiveStart.hours * 60 + effectiveStart.minutes),
          );
          const upcomingClasses = await tx.liveClasses.findMany({
            where: {
              batchId: id,
              status: { notIn: ['ENDED', 'LIVE', 'CANCELLED'] },
            },
            select: { id: true, scheduledStartTime: true },
          });

          if (upcomingClasses.length > 0) {
            await Promise.all(
              upcomingClasses.map((lc: any) => {
                const ymd = this.formatIstYmd(new Date(lc.scheduledStartTime));
                const start = this.buildIstDate(ymd, effectiveStart!.hours, effectiveStart!.minutes);
                const end = new Date(start.getTime() + durationMins * 60000);
                return tx.liveClasses.update({
                  where: { id: lc.id },
                  data: {
                    scheduledStartTime: start,
                    scheduledEndTime: end,
                    ...(validatedTutorId ? { mainTutorUserId: validatedTutorId } : {}),
                  },
                });
              }),
            );
            updatedLiveClassesCount = upcomingClasses.length;
          }
        } else if (validatedTutorId && typeof tx.liveClasses?.updateMany === 'function') {
          const tutorRes = await tx.liveClasses.updateMany({
            where: {
              batchId: id,
              status: { notIn: ['ENDED', 'LIVE', 'CANCELLED'] },
            },
            data: {
              mainTutorUserId: validatedTutorId,
            },
          });
          updatedLiveClassesCount = tutorRes?.count ?? 0;
        }

        return {
          batch: updatedBatch,
          updatedLiveClassesCount,
          updatedSchedulesCount,
          effectiveStart,
          effectiveEnd,
        };
      }, { timeout: 30000, maxWait: 10000 });
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new ServiceUnavailableException(error?.message || 'Unable to update batch.');
    }

    LiveClassesController.liveClassRoster = LiveClassesController.liveClassRoster.filter(
      (c) => c.batchId !== id || c.status === 'LIVE',
    );
    BackendCacheService.invalidate('batches_master');
    BackendCacheService.invalidate('live_classes_list');
    BackendCacheService.invalidate('students_master_list');

    const eventPayload = {
      batchId: id,
      batch: result.batch,
      startTime: result.effectiveStart?.formatted24 || null,
      endTime: result.effectiveEnd?.formatted24 || null,
      scheduleDays: hasScheduleDays ? dayNumbers : undefined,
      updatedLiveClassesCount: result.updatedLiveClassesCount,
      updatedSchedulesCount: result.updatedSchedulesCount,
    };

    PortalsDataController.broadcastEvent('BATCH_UPDATED', eventPayload);
    PortalsDataController.broadcastEvent('BATCHES_UPDATED', eventPayload);
    if (result.updatedLiveClassesCount > 0 || (parsedStart && parsedEnd)) {
      PortalsDataController.broadcastEvent('LIVE_CLASS_UPDATED', eventPayload);
      PortalsDataController.broadcastEvent('LIVE_CLASSES_UPDATED', eventPayload);
    }

    return {
      status: 'success',
      message: 'Batch updated successfully',
      data: result.batch,
      updatedLiveClassesCount: result.updatedLiveClassesCount,
      updatedSchedulesCount: result.updatedSchedulesCount,
    };
  }

  // ==========================================================================
  private isStudentUser(user: any): boolean {
    if (!user) return false;
    const role = String(user.role || '').toUpperCase();
    const userType = String(user.userType || '').toUpperCase();
    const roles = Array.isArray(user.roles) ? user.roles.map((r: any) => String(r).toUpperCase()) : [];
    return role === 'STUDENT' || userType === 'STUDENT' || roles.includes('STUDENT');
  }

  private async getStudentEnrolledBatchIds(user: any): Promise<string[]> {
    const userId = user?.sub || user?.id || user?.userId;
    if (!userId) return [];
    const enrollments = await this.prisma.studentBatchEnrollments.findMany({
      where: { studentUserId: userId, status: 'ACTIVE' },
      select: { batchId: true },
    });
    return Array.from(new Set(enrollments.map((e: any) => e.batchId).filter(Boolean))) as string[];
  }

  // 13. Academic Manager: Timetable & Schedules (Supabase Timetables)
  // ==========================================================================
  @UseGuards(JwtAuthGuard)
  @Get('timetable')
  async getTimetable(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view timetable.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const timetables = await this.prisma.timetables.findMany({
        where: isGlobalRole ? undefined : { tenantId: jwtTenantId },
        include: { scheduleEntries: true },
        orderBy: { createdAt: 'desc' },
      });
      return { status: 'success', data: timetables };
    } catch {
      throw new ServiceUnavailableException('Unable to load timetables.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('timetable')
  async createTimetable(@Req() req: any, @Body() payload: any) {
    const tenantId = await this.resolveTenantForWrite(
      req,
      payload?.tenantId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'],
    );

    if (payload?.batchId) {
      const batch = await this.prisma.batches.findUnique({
        where: { id: payload.batchId },
        select: { id: true, tenantId: true },
      });
      if (!batch) {
        throw new NotFoundException('Referenced batch not found.');
      }
      if (!batch.tenantId || batch.tenantId !== tenantId) {
        throw new ForbiddenException('Referenced batch does not belong to the target tenant.');
      }
    }

    try {
      const code = (payload?.code || `TT-${Date.now().toString().slice(-4)}`).toUpperCase();
      const created = await this.prisma.$transaction(async (tx: any) => {
        const tt = await tx.timetables.create({
          data: {
            tenantId,
            code,
            name: payload?.name || `Timetable ${code}`,
            startDate: payload?.startDate ? new Date(payload.startDate) : new Date(),
            endDate: payload?.endDate ? new Date(payload.endDate) : new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
            isActive: true,
          },
        });

        if (payload?.batchId && payload?.dayOfWeekNumber) {
          await tx.scheduleEntries.create({
            data: {
              tenantId,
              timetableId: tt.id,
              batchId: payload.batchId,
              dayOfWeekNumber: Number(payload.dayOfWeekNumber) || 1,
              startTime: payload.startTime || '09:00',
              endTime: payload.endTime || '10:30',
            },
          });
        }

        return tt;
      });

      return { status: 'success', message: 'Timetable schedule saved in Supabase', data: created };
    } catch {
      throw new ServiceUnavailableException('Unable to create timetable.');
    }
  }

  // ==========================================================================
  @UseGuards(JwtAuthGuard)
  @Get('calendar')
  async getCalendarEvents(@Req() req: any) {
    const isStudent = this.isStudentUser(req?.user);
    const userRole = isStudent ? 'STUDENT' : (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view calendar.');
    }
    const userId = req.user?.sub || req.user?.id || req.user?.userId;
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;

    if (isStudent) {
      const enrolledBatchIds = await this.getStudentEnrolledBatchIds(req.user);
      if (enrolledBatchIds.length === 0) {
        return { status: 'success', total: 0, data: [] };
      }
      try {
        const [classes, personalEvents] = await Promise.all([
          this.prisma.liveClasses.findMany({
            where: { batchId: { in: enrolledBatchIds } },
            include: { batch: true },
            orderBy: { scheduledStartTime: 'asc' },
          }).catch(() => []),
          userId
            ? this.prisma.calendarEvents.findMany({
              where: { userId },
              orderBy: { eventDate: 'asc' },
            }).catch(() => [])
            : Promise.resolve([]),
        ]);
        const classItems = (classes || []).map((lc: any) => ({
          id: lc.id,
          title: lc.title || 'Live Class',
          type: 'CLASS',
          category: 'LIVE_CLASS',
          date: lc.scheduledStartTime,
          startDate: lc.scheduledStartTime,
          scheduledStartTime: lc.scheduledStartTime,
          scheduledEndTime: lc.scheduledEndTime,
          batchId: lc.batchId,
          batchName: lc.batch?.name || null,
          status: lc.status || 'SCHEDULED',
        }));
        const eventItems = (personalEvents || [])
          .filter((ev: any) => !ev.referenceId || enrolledBatchIds.includes(ev.referenceId))
          .map((ev: any) => ({
            id: ev.id,
            title: ev.eventTitle,
            type: ev.eventType || 'ACADEMIC',
            category: ev.eventType || 'ACADEMIC',
            date: ev.eventDate,
            startDate: ev.eventDate,
            timeSlot: ev.startTime && ev.endTime ? `${ev.startTime} - ${ev.endTime}` : ev.startTime || '',
            batchId: ev.referenceId || null,
            status: 'SCHEDULED',
          }));
        const combined = [...classItems, ...eventItems];
        return { status: 'success', total: combined.length, data: combined };
      } catch {
        throw new ServiceUnavailableException('Unable to load calendar.');
      }
    }

    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      const liveWhere: any = isGlobalRole
        ? undefined
        : userRole === 'TUTOR'
          ? {
            OR: [
              { mainTutorUserId: userId },
              { substituteTutorUserId: userId },
              { batch: { batchTutors: { some: { tutorUserId: userId } } } },
            ],
          }
          : { tenantId: jwtTenantId };
      const [classes, personalEvents] = await Promise.all([
        this.prisma.liveClasses.findMany({
          where: liveWhere,
          include: { batch: true },
          orderBy: { scheduledStartTime: 'asc' },
        }).catch(() => []),
        userId
          ? this.prisma.calendarEvents.findMany({
            where: { userId },
            orderBy: { eventDate: 'asc' },
          }).catch(() => [])
          : Promise.resolve([]),
      ]);
      const classItems = (classes || []).map((lc: any) => ({
        id: lc.id,
        title: lc.title || 'Live Class',
        type: 'CLASS',
        category: 'LIVE_CLASS',
        date: lc.scheduledStartTime,
        startDate: lc.scheduledStartTime,
        scheduledStartTime: lc.scheduledStartTime,
        scheduledEndTime: lc.scheduledEndTime,
        batchId: lc.batchId,
        batchName: lc.batch?.name || null,
        status: lc.status || 'SCHEDULED',
      }));
      const eventItems = (personalEvents || []).map((ev: any) => ({
        id: ev.id,
        title: ev.eventTitle,
        type: ev.eventType || 'ACADEMIC',
        category: ev.eventType || 'ACADEMIC',
        date: ev.eventDate,
        startDate: ev.eventDate,
        timeSlot: ev.startTime && ev.endTime ? `${ev.startTime} - ${ev.endTime}` : ev.startTime || '',
        batchId: ev.referenceId || null,
        status: 'SCHEDULED',
      }));
      const combined = [...classItems, ...eventItems];
      return { status: 'success', total: combined.length, data: combined };
    } catch {
      throw new ServiceUnavailableException('Unable to load calendar.');
    }
  }

  // 14. Academic Manager: Recorded Sessions (Supabase Recordings & Files)
  // ==========================================================================
  @UseGuards(JwtAuthGuard)
  @Get('recordings')
  async getRecordings(@Req() req: any) {
    const isStudent = this.isStudentUser(req?.user);
    const userRole = isStudent ? 'STUDENT' : (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view recordings.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !isStudent && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    try {
      let recordingWhere: any;
      if (isGlobalRole) {
        recordingWhere = undefined;
      } else if (isStudent) {
        const enrolledBatchIds = await this.getStudentEnrolledBatchIds(req.user);
        if (enrolledBatchIds.length === 0) {
          return { status: 'success', total: 0, data: [] };
        }
        recordingWhere = { batchId: { in: enrolledBatchIds } };
      } else if (userRole === 'TUTOR') {
        recordingWhere = {
          OR: [
            { batch: { batchTutors: { some: { tutorUserId: req.user.sub } } } },
            { liveClass: { mainTutorUserId: req.user.sub } },
            { liveClass: { substituteTutorUserId: req.user.sub } },
          ],
        };
      } else {
        recordingWhere = { batch: { tenantId: jwtTenantId } };
      }
      const recordings = await this.prisma.recordings.findMany({
        where: recordingWhere,
        include: {
          batch: true,
          liveClass: true,
          recordingFiles: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      const safeRecordings = recordings.map((rec: any) => {
        const dt = rec.liveClass?.scheduledStartTime || rec.createdAt;
        return {
          ...rec,
          tutorName: 'Assigned Tutor',
          recordedAt: dt,
          recordingFiles: Array.isArray(rec.recordingFiles)
            ? rec.recordingFiles.map((f: any) => ({
              ...f,
              fileSizeBytes: f.fileSizeBytes !== null && f.fileSizeBytes !== undefined ? Number(f.fileSizeBytes) : null,
            }))
            : [],
        };
      });
      return { status: 'success', total: safeRecordings.length, data: safeRecordings };
    } catch {
      throw new ServiceUnavailableException('Unable to load recordings.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('recordings')
  async createRecording(@Req() req: any, @Body() payload: any) {
    const tenantId = await this.resolveTenantForWrite(
      req,
      payload?.tenantId,
      ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR'],
    );

    const batchId = payload?.batchId;
    if (!batchId) {
      throw new BadRequestException('batchId is required.');
    }
    const batch = await this.prisma.batches.findUnique({
      where: { id: batchId },
      select: { id: true, tenantId: true },
    });
    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }
    if (!batch.tenantId || batch.tenantId !== tenantId) {
      throw new ForbiddenException('Cannot create recording for another tenant batch.');
    }

    let liveClassId = payload?.liveClassId;
    if (liveClassId) {
      const lc = await this.prisma.liveClasses.findUnique({
        where: { id: liveClassId },
        select: { id: true, batchId: true },
      });
      if (!lc) {
        throw new NotFoundException('Live class not found.');
      }
      if (lc.batchId !== batchId) {
        throw new ForbiddenException('Live class does not belong to the specified batch.');
      }
    }

    try {
      const createdRec = await this.prisma.$transaction(async (tx: any) => {
        if (!liveClassId) {
          const lc = await tx.liveClasses.create({
            data: {
              tenantId,
              batchId,
              title: payload?.title || 'Recorded Classroom Lecture',
              scheduledStartTime: new Date(),
              scheduledEndTime: new Date(Date.now() + 60 * 60 * 1000),
              mainTutorUserId: req.user?.sub || 'SYSTEM',
              status: 'ENDED',
            },
          });
          liveClassId = lc.id;
        }

        const signedUrl = payload?.videoUrl || payload?.url;
        const rec = await tx.recordings.create({
          data: {
            batchId,
            liveClassId,
            title: payload?.title || 'Recorded Lecture Session',
            recordingStatus: signedUrl ? 'READY' : 'SCHEDULED',
            durationSecs: payload?.durationSecs ? Number(payload.durationSecs) : 0,
            uploadSlaDeadline: new Date(Date.now() + 24 * 60 * 60 * 1000),
            validityExpiresAt: new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000),
          },
        });

        if (signedUrl) {
          await tx.recordingFiles.create({
            data: {
              recordingId: rec.id,
              r2StorageKey: payload?.r2StorageKey || `recordings/${rec.id}.mp4`,
              fileType: payload?.fileType || 'MP4_VIDEO',
              fileSizeBytes: BigInt(payload?.fileSizeBytes ? Number(payload.fileSizeBytes) : 0),
              signedUrl,
              resolution: payload?.resolution || null,
            },
          });
        }

        return rec;
      });

      return { status: 'success', message: 'Recorded session stored in Supabase', data: createdRec };
    } catch {
      throw new ServiceUnavailableException('Unable to save recording.');
    }
  }

  // 12. Curriculum Pacing Matrices (Schools & Colleges)
  @UseGuards(JwtAuthGuard)
  @Get('curriculum-matrices/schools')
  async getSchoolCurriculumMatrix(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view school curriculum matrix.');
    }
    try {
      const rows = await (this.prisma as any).schoolCurriculumMatrix.findMany({
        orderBy: { levelCode: 'asc' },
      });
      return { status: 'success', data: rows };
    } catch {
      throw new ServiceUnavailableException('Unable to load school curriculum matrix.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get('curriculum-matrices/colleges')
  async getCollegeCurriculumMatrix(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view college curriculum matrix.');
    }
    try {
      const rows = await (this.prisma as any).collegePacingMatrix.findMany({
        orderBy: { levelCode: 'asc' },
      });
      return { status: 'success', data: rows };
    } catch {
      throw new ServiceUnavailableException('Unable to load college curriculum matrix.');
    }
  }

  // 12B. Session-Based LSRW Curriculum Items CRUD
  @UseGuards(JwtAuthGuard)
  @Get('curriculum-sessions')
  async getCurriculumSessions(
    @Req() req: any,
    @Query('courseId') courseId?: string,
    @Query('cefrLevel') cefrLevel?: string,
    @Query('skillType') skillType?: string,
    @Query('sessionNumber') sessionNumber?: string,
  ) {
    const isStudent = this.isStudentUser(req?.user);
    const userRole = isStudent ? 'STUDENT' : (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view curriculum sessions.');
    }
    const where: any = { isActive: true };
    if (courseId) where.courseId = courseId;
    if (cefrLevel) where.cefrLevel = cefrLevel.toUpperCase();
    if (skillType) where.skillType = skillType.toUpperCase();
    if (sessionNumber !== undefined && sessionNumber !== '') {
      const parsed = Number(sessionNumber);
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new BadRequestException('sessionNumber must be a positive integer.');
      }
      where.sessionNumber = Math.floor(parsed);
    }
    const userId = req.user?.sub || req.user?.userId || req.user?.id || 'anon';
    const cacheKey = `curriculum_sessions:${userRole}:${userId}:${courseId || ''}:${cefrLevel?.toUpperCase() || ''}:${skillType?.toUpperCase() || ''}:${where.sessionNumber ?? ''}`;

    return BackendCacheService.getOrFetch(
      cacheKey,
      async () => {
        let unlockedSessionNumber = 999;
        let studentTrack: 'WEEKDAY' | 'WEEKEND' | null = null;
        let studentCourseMeta: Record<string, any> = {};

        if (isStudent) {
          const enrolledBatchIds = await this.getStudentEnrolledBatchIds(req.user);
          if (enrolledBatchIds.length === 0) {
            return { status: 'success', unlockedSessionNumber: 0, data: [] };
          }
          const now = new Date();
          const [enrolledBatches, batchSchedules, unlockedCount] = await Promise.all([
            this.prisma.batches.findMany({
              where: { id: { in: enrolledBatchIds } },
              select: { id: true, courseId: true, name: true },
            }),
            this.prisma.batchSchedules.findMany({
              where: { batchId: { in: enrolledBatchIds } },
              select: { batchId: true, dayOfWeekNumber: true },
            }),
            this.prisma.liveClasses.count({
              where: {
                batchId: { in: enrolledBatchIds },
                OR: [
                  { status: { in: ['LIVE', 'ENDED'] as any } },
                  { scheduledStartTime: { lte: now } },
                ],
              },
            }),
          ]);
          const schedulesByBatchId = new Map<string, number[]>();
          for (const sched of batchSchedules) {
            const list = schedulesByBatchId.get(sched.batchId) || [];
            list.push(Number(sched.dayOfWeekNumber));
            schedulesByBatchId.set(sched.batchId, list);
          }
          const tracks = new Set<'WEEKDAY' | 'WEEKEND'>();
          for (const b of enrolledBatches) {
            const days = schedulesByBatchId.get(b.id) || [];
            const isWeekendOnly =
              days.length > 0
                ? days.every((d) => d === 0 || d === 6 || d === 7)
                : String(b.name || '').toLowerCase().includes('weekend');
            tracks.add(isWeekendOnly ? 'WEEKEND' : 'WEEKDAY');
          }
          if (tracks.size === 1) {
            studentTrack = tracks.has('WEEKEND') ? 'WEEKEND' : 'WEEKDAY';
          }
          const rawEnrolledCourseIds = Array.from(
            new Set(enrolledBatches.map((b) => b.courseId).filter(Boolean)),
          );
          if (rawEnrolledCourseIds.length === 0) {
            return { status: 'success', unlockedSessionNumber: 0, data: [] };
          }
          const enrolledCourses = await this.prisma.courses.findMany({
            where: { id: { in: rawEnrolledCourseIds } },
            select: { id: true, description: true, language: { select: { name: true } } },
          });
          const langLevelKeys: string[] = [];
          for (const ec of enrolledCourses) {
            let ecMeta: Record<string, any> = {};
            try {
              ecMeta = ec.description ? JSON.parse(ec.description) : {};
            } catch { }
            if (ecMeta.syllabusPdfUrl && !studentCourseMeta.syllabusPdfUrl) {
              studentCourseMeta.syllabusPdfUrl = ecMeta.syllabusPdfUrl;
              studentCourseMeta.syllabusPdfName = ecMeta.syllabusPdfName || 'Course Syllabus';
            }
            if (ecMeta.syllabusOverview && !studentCourseMeta.syllabusOverview) {
              studentCourseMeta.syllabusOverview = ecMeta.syllabusOverview;
            }
            if (ecMeta.masterPlannerUrl && !studentCourseMeta.masterPlannerUrl) {
              studentCourseMeta.masterPlannerUrl = ecMeta.masterPlannerUrl;
              studentCourseMeta.masterPlannerName = ecMeta.masterPlannerName || 'Master Session Planner';
            }
            const langName = String(ecMeta.language || ec.language?.name || '').trim().toLowerCase();
            const rawLvl = String(ecMeta.proficiencyLevel || 'a1').trim().toLowerCase();
            const shortLvl = rawLvl.split('(')[0].trim();
            if (langName) {
              if (shortLvl) langLevelKeys.push(`${langName}-${shortLvl}`);
              if (rawLvl && rawLvl !== shortLvl) langLevelKeys.push(`${langName}-${rawLvl}`);
            }
          }
          const enrolledCourseIds = Array.from(new Set([...rawEnrolledCourseIds, ...langLevelKeys]));
          if (courseId && !enrolledCourseIds.includes(courseId)) {
            return { status: 'success', unlockedSessionNumber: 0, data: [] };
          }
          where.courseId = { in: enrolledCourseIds };
          unlockedSessionNumber = Math.max(1, unlockedCount);
        } else if (userRole === 'TUTOR') {
          const tutorUserId = req.user?.sub || req.user?.userId || req.user?.id;
          if (!tutorUserId) {
            return { status: 'success', unlockedSessionNumber: 999, data: [] };
          }
          const [tutorBatches, tutorLiveClasses] = await Promise.all([
            this.prisma.batchTutors.findMany({
              where: { tutorUserId },
              select: { batchId: true },
            }),
            this.prisma.liveClasses.findMany({
              where: {
                OR: [
                  { mainTutorUserId: tutorUserId },
                  { substituteTutorUserId: tutorUserId },
                ],
              },
              select: { batchId: true },
            }),
          ]);
          const tutorBatchIds = Array.from(
            new Set([
              ...tutorBatches.map((bt) => bt.batchId),
              ...tutorLiveClasses.map((lc) => lc.batchId),
            ].filter(Boolean)),
          );
          const assignedBatches = tutorBatchIds.length > 0
            ? await this.prisma.batches.findMany({
              where: { id: { in: tutorBatchIds } },
              select: { courseId: true },
            })
            : [];
          const assignedCourseIds = Array.from(
            new Set(assignedBatches.map((b) => b.courseId).filter(Boolean)),
          );
          if (assignedCourseIds.length === 0) {
            return { status: 'success', unlockedSessionNumber: 999, data: [] };
          }
          if (courseId && !assignedCourseIds.includes(courseId)) {
            return { status: 'success', unlockedSessionNumber: 999, data: [] };
          }
          if (!courseId) {
            where.courseId = { in: assignedCourseIds };
          }
        }

        try {
          const rows = await (this.prisma as any).curriculumSessions.findMany({
            where,
            orderBy: [{ cefrLevel: 'asc' }, { sessionNumber: 'asc' }, { createdAt: 'asc' }],
          });
          let filteredRows = rows;
          if (isStudent && studentTrack) {
            if (studentTrack === 'WEEKEND') {
              filteredRows = rows
                .filter(
                  (r: any) =>
                    String(r.batchScheduleType || 'WEEKDAY').toUpperCase() === 'WEEKEND' ||
                    Boolean(r.weekendStudentResourceUrl),
                )
                .map((r: any) => ({
                  ...r,
                  fileUrl: r.weekendStudentResourceUrl || r.fileUrl || null,
                }));
            } else {
              filteredRows = rows
                .filter(
                  (r: any) =>
                    String(r.batchScheduleType || 'WEEKDAY').toUpperCase() !== 'WEEKEND',
                )
                .map((r: any) => ({
                  ...r,
                  weekendStudentResourceUrl: null,
                  weekendStudentResourceName: null,
                }));
            }
          }
          const rowsWithUnlock = filteredRows.map((r: any) => ({
            ...r,
            isUnlocked: (Number(r.sessionNumber) || 1) <= unlockedSessionNumber,
          }));
          if (isStudent && (!studentCourseMeta.masterPlannerUrl || !studentCourseMeta.syllabusPdfUrl)) {
            for (const r of rowsWithUnlock) {
              const rawContent = typeof r.content === 'string' ? r.content : '';
              const jsonStr = rawContent.replace(/^<!--ISML_BLOCKS_V\d+-->\s*/i, '').trim();
              if (jsonStr.startsWith('[')) {
                try {
                  const blocks = JSON.parse(jsonStr);
                  for (const b of blocks) {
                    if (!studentCourseMeta.masterPlannerUrl && /master session planner/i.test(String(b?.title || '')) && b?.fileUrl) {
                      studentCourseMeta.masterPlannerUrl = b.fileUrl;
                      studentCourseMeta.masterPlannerName = b.fileName || b.title;
                    }
                    if (!studentCourseMeta.syllabusPdfUrl && /syllabus/i.test(String(b?.title || '')) && b?.fileUrl) {
                      studentCourseMeta.syllabusPdfUrl = b.fileUrl;
                      studentCourseMeta.syllabusPdfName = b.fileName || b.title;
                    }
                  }
                } catch { }
              }
            }
          }
          return {
            status: 'success',
            unlockedSessionNumber,
            ...(isStudent
              ? {
                  meta: {
                    ...(studentTrack ? { batchScheduleType: studentTrack } : {}),
                    ...studentCourseMeta,
                  },
                }
              : {}),
            data: rowsWithUnlock,
          };
        } catch {
          throw new ServiceUnavailableException('Unable to load curriculum sessions.');
        }
      },
      undefined,
      60_000,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post('curriculum-sessions')
  async createCurriculumSession(@Req() req: any, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to create curriculum sessions.');
    }
    const validCefr = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'N5', 'N4', 'N3', 'N2', 'N1', 'TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6'];
    const validSkills = ['CONCEPT', 'LISTENING', 'READING', 'WRITING', 'SPEAKING'];
    const cefrLevel = String(payload?.cefrLevel || '').trim().toUpperCase();
    const skillType = String(payload?.skillType || '').trim().toUpperCase();
    const sessionNumber = Number(payload?.sessionNumber);
    const sessionTitle = String(payload?.sessionTitle || '').trim();

    if (!validCefr.includes(cefrLevel)) {
      throw new BadRequestException('cefrLevel must be one of A1, A2, B1, B2.');
    }
    if (!validSkills.includes(skillType)) {
      throw new BadRequestException('skillType must be one of LISTENING, READING, WRITING, SPEAKING.');
    }
    if (!Number.isFinite(sessionNumber) || sessionNumber < 1) {
      throw new BadRequestException('sessionNumber must be a positive integer.');
    }
    if (!sessionTitle) {
      throw new BadRequestException('sessionTitle is required.');
    }

    const sessionDate = payload?.sessionDate ? new Date(payload.sessionDate) : null;
    const unlockDate = payload?.unlockDate ? new Date(payload.unlockDate) : null;
    if (sessionDate && Number.isNaN(sessionDate.getTime())) {
      throw new BadRequestException('Invalid sessionDate.');
    }
    if (unlockDate && Number.isNaN(unlockDate.getTime())) {
      throw new BadRequestException('Invalid unlockDate.');
    }

    const rawScheduleType = String(payload?.batchScheduleType || 'WEEKDAY').trim().toUpperCase();
    const batchScheduleType = rawScheduleType === 'WEEKEND' ? 'WEEKEND' : 'WEEKDAY';

    try {
      const created = await (this.prisma as any).curriculumSessions.create({
        data: {
          courseId: payload?.courseId || null,
          tenantId: payload?.tenantId || req.user?.campusId || req.user?.tenantId || null,
          cefrLevel,
          sessionNumber: Math.floor(sessionNumber),
          sessionTitle,
          sessionDate,
          unlockDate,
          skillType,
          content: payload?.content ?? null,
          fileUrl: payload?.fileUrl ?? null,
          assignmentLink: payload?.assignmentLink ?? null,
          speakingPrompt: payload?.speakingPrompt ?? null,
          batchScheduleType,
          weekendStudentResourceUrl: payload?.weekendStudentResourceUrl ?? null,
          weekendStudentResourceName: payload?.weekendStudentResourceName ?? null,
          createdByUserId: req.user?.userId || req.user?.id || null,
          isActive: true,
        },
      });
      void this.ragService
        ?.ingestDocument({
          sourceId: `curriculum-session:${created.id}`,
          title: created.sessionTitle || `Session ${created.sessionNumber}`,
          content:
            [created.content, created.speakingPrompt]
              .filter((p) => typeof p === 'string' && p.trim().length > 0)
              .join('\n\n') || created.sessionTitle,
          tenantId: created.tenantId ?? null,
          courseId: created.courseId ?? null,
          sessionNumber:
            typeof created.sessionNumber === 'number'
              ? created.sessionNumber
              : null,
          skillType: created.skillType ?? null,
          sourceType: 'CURRICULUM_SESSION',
          metadata: {
            cefrLevel: created.cefrLevel ?? null,
            curriculumSessionId: created.id,
          },
        })
        .catch(() => { });
      BackendCacheService.invalidate('curriculum_sessions');
      return { status: 'success', data: created };
    } catch (err) {
      console.error('[createCurriculumSession] error:', err);
      throw new ServiceUnavailableException('Unable to create curriculum session.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Patch('curriculum-sessions/:id')
  async updateCurriculumSession(@Req() req: any, @Param('id') id: string, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to update curriculum sessions.');
    }
    const validCefr = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'N5', 'N4', 'N3', 'N2', 'N1', 'TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6'];
    const validSkills = ['CONCEPT', 'LISTENING', 'READING', 'WRITING', 'SPEAKING'];
    const data: any = {};

    if (payload?.cefrLevel !== undefined) {
      const cefrLevel = String(payload.cefrLevel).trim().toUpperCase();
      if (!validCefr.includes(cefrLevel)) {
        throw new BadRequestException('cefrLevel must be one of A1, A2, B1, B2.');
      }
      data.cefrLevel = cefrLevel;
    }
    if (payload?.skillType !== undefined) {
      const skillType = String(payload.skillType).trim().toUpperCase();
      if (!validSkills.includes(skillType)) {
        throw new BadRequestException('skillType must be one of LISTENING, READING, WRITING, SPEAKING.');
      }
      data.skillType = skillType;
    }
    if (payload?.sessionNumber !== undefined) {
      const sessionNumber = Number(payload.sessionNumber);
      if (!Number.isFinite(sessionNumber) || sessionNumber < 1) {
        throw new BadRequestException('sessionNumber must be a positive integer.');
      }
      data.sessionNumber = Math.floor(sessionNumber);
    }
    if (payload?.sessionTitle !== undefined) {
      const sessionTitle = String(payload.sessionTitle).trim();
      if (!sessionTitle) {
        throw new BadRequestException('sessionTitle cannot be empty.');
      }
      data.sessionTitle = sessionTitle;
    }
    if (payload?.sessionDate !== undefined) {
      const d = payload.sessionDate ? new Date(payload.sessionDate) : null;
      if (d && Number.isNaN(d.getTime())) throw new BadRequestException('Invalid sessionDate.');
      data.sessionDate = d;
    }
    if (payload?.unlockDate !== undefined) {
      const d = payload.unlockDate ? new Date(payload.unlockDate) : null;
      if (d && Number.isNaN(d.getTime())) throw new BadRequestException('Invalid unlockDate.');
      data.unlockDate = d;
    }
    if (payload?.courseId !== undefined) data.courseId = payload.courseId || null;
    if (payload?.content !== undefined) data.content = payload.content;
    if (payload?.fileUrl !== undefined) data.fileUrl = payload.fileUrl;
    if (payload?.assignmentLink !== undefined) data.assignmentLink = payload.assignmentLink;
    if (payload?.speakingPrompt !== undefined) data.speakingPrompt = payload.speakingPrompt;
    if (payload?.batchScheduleType !== undefined) {
      const rawScheduleType = String(payload.batchScheduleType || 'WEEKDAY').trim().toUpperCase();
      data.batchScheduleType = rawScheduleType === 'WEEKEND' ? 'WEEKEND' : 'WEEKDAY';
    }
    if (payload?.weekendStudentResourceUrl !== undefined) {
      data.weekendStudentResourceUrl = payload.weekendStudentResourceUrl ?? null;
    }
    if (payload?.weekendStudentResourceName !== undefined) {
      data.weekendStudentResourceName = payload.weekendStudentResourceName ?? null;
    }
    if (payload?.isActive !== undefined) data.isActive = Boolean(payload.isActive);

    try {
      const updated = await (this.prisma as any).curriculumSessions.update({
        where: { id },
        data,
      });
      if (updated && updated.isActive !== false) {
        void this.ragService
          ?.ingestDocument({
            sourceId: `curriculum-session:${updated.id}`,
            title: updated.sessionTitle || `Session ${updated.sessionNumber}`,
            content:
              [updated.content, updated.speakingPrompt]
                .filter((p) => typeof p === 'string' && p.trim().length > 0)
                .join('\n\n') || updated.sessionTitle,
            tenantId: updated.tenantId ?? null,
            courseId: updated.courseId ?? null,
            sessionNumber:
              typeof updated.sessionNumber === 'number'
                ? updated.sessionNumber
                : null,
            skillType: updated.skillType ?? null,
            sourceType: 'CURRICULUM_SESSION',
            metadata: {
              cefrLevel: updated.cefrLevel ?? null,
              curriculumSessionId: updated.id,
            },
          })
          .catch(() => { });
      }
      BackendCacheService.invalidate('curriculum_sessions');
      return { status: 'success', data: updated };
    } catch {
      throw new NotFoundException('Curriculum session not found or unable to update.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Put('curriculum-sessions/:id')
  async replaceCurriculumSession(@Req() req: any, @Param('id') id: string, @Body() payload: any) {
    return this.updateCurriculumSession(req, id, payload);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('curriculum-sessions/:id')
  async deleteCurriculumSession(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to delete curriculum sessions.');
    }
    try {
      await (this.prisma as any).curriculumSessions.update({
        where: { id },
        data: { isActive: false },
      });
      BackendCacheService.invalidate('curriculum_sessions');
      return { status: 'success', id };
    } catch {
      throw new NotFoundException('Curriculum session not found.');
    }
  }

  @UseGuards(JwtAuthGuard, AiQuotaGuard)
  @Post('speaking-match')
  async analyzeSpeakingMatch(@Body() payload: any, @Req() req?: any) {
    const deepgramKey = process.env.DEEPGRAM_API_KEY;
    let referenceText = String(payload?.referenceText || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const referenceAudioUrl = String(payload?.referenceAudioUrl || '').trim();
    let spokenTranscript = String(payload?.spokenTranscript || '').trim();
    const audioBase64 = String(payload?.audioBase64 || '').trim();
    const mimeType = String(payload?.mimeType || 'audio/webm').trim();
    const aiContext = req?.user
      ? {
        tenantId: req.user?.campusId || req.user?.tenantId,
        userId: req.user?.sub || req.user?.id,
      }
      : undefined;

    const deepgramUrl = 'https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&detect_language=true';
    const deepgramOptions = {
      timeoutMs: 8000,
      maxRetries: 1,
      failureThreshold: 5,
      cooldownMs: 30000,
      maxConcurrent: 15,
    };

    const callDeepgram = (init: RequestInit) =>
      this.resilience
        ? this.resilience.executeFetch('deepgram', deepgramUrl, init, deepgramOptions)
        : fetchWithTimeout(deepgramUrl, init, 8000);

    let referenceCacheHit = false;
    let provider: string = 'none';
    let failoverUsed = false;

    if (!referenceText && referenceAudioUrl) {
      if (this.aiGateway) {
        try {
          const refResult = await this.aiGateway.transcribeUrl(referenceAudioUrl, aiContext);
          if (refResult.transcript) {
            referenceText = refResult.transcript.trim();
          }
          if (refResult.cacheHit) {
            referenceCacheHit = true;
          }
          if (refResult.failoverUsed) {
            failoverUsed = true;
          }
          if (refResult.provider && refResult.provider !== 'none') {
            provider = refResult.provider;
          }
        } catch (err: any) {
          this.logger?.warn(
            'AiGateway reference transcription failed',
            { error: err?.message || String(err), name: err?.name },
            'PortalsDataController',
          );
        }
      } else {
        const refCacheKey = BackendCacheService.hashKey('stt:ref', referenceAudioUrl);
        try {
          const cachedRef = await BackendCacheService.getDistributed<string>(refCacheKey, 300_000);
          if (cachedRef?.value && cachedRef.value.trim()) {
            referenceText = cachedRef.value.trim();
            referenceCacheHit = true;
            provider = 'cache';
          }
        } catch {
          // Fall through to Deepgram if cache lookup errors unexpectedly
        }

        if (!referenceText && deepgramKey) {
          try {
            const refRes = await callDeepgram({
              method: 'POST',
              headers: {
                Authorization: `Token ${deepgramKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ url: referenceAudioUrl }),
            });
            if (refRes.ok) {
              const refJson: any = await refRes.json();
              referenceText = refJson?.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() || '';
              if (referenceText) {
                provider = 'deepgram';
                await BackendCacheService.setDistributed(refCacheKey, referenceText, 86400).catch(() => { });
              }
            } else {
              this.logger?.warn(
                'Deepgram reference transcription returned non-OK status',
                { status: refRes.status },
                'PortalsDataController',
              );
            }
          } catch (err: any) {
            this.logger?.warn(
              'Deepgram reference transcription failed',
              { error: err?.message || String(err), name: err?.name },
              'PortalsDataController',
            );
          }
        }
      }
    }

    if (!spokenTranscript && audioBase64) {
      if (this.aiGateway) {
        try {
          const cleanB64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
          const audioBuf = Buffer.from(cleanB64, 'base64');
          const sttResult = await this.aiGateway.transcribeBuffer(audioBuf, mimeType, aiContext);
          spokenTranscript = sttResult.transcript?.trim() || '';
          if (sttResult.provider && sttResult.provider !== 'none') {
            provider = sttResult.provider;
          }
          if (sttResult.failoverUsed) {
            failoverUsed = true;
          }
        } catch (err: any) {
          this.logger?.warn(
            'AiGateway spoken transcription failed',
            { error: err?.message || String(err), name: err?.name },
            'PortalsDataController',
          );
        }
      } else if (deepgramKey) {
        try {
          const cleanB64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
          const audioBuf = Buffer.from(cleanB64, 'base64');
          const sttRes = await callDeepgram({
            method: 'POST',
            headers: {
              Authorization: `Token ${deepgramKey}`,
              'Content-Type': mimeType,
            },
            body: audioBuf,
          });
          if (sttRes.ok) {
            const sttJson: any = await sttRes.json();
            spokenTranscript = sttJson?.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() || '';
            if (spokenTranscript) {
              provider = 'deepgram';
            }
          } else {
            this.logger?.warn(
              'Deepgram spoken transcription returned non-OK status',
              { status: sttRes.status },
              'PortalsDataController',
            );
          }
        } catch (err: any) {
          this.logger?.warn(
            'Deepgram spoken transcription failed',
            { error: err?.message || String(err), name: err?.name },
            'PortalsDataController',
          );
        }
      }
    }

    if (!referenceText) {
      throw new BadRequestException('Reference text or audio is required for pronunciation matching.');
    }

    const normalizeWord = (w: string) =>
      w
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, '');

    const levenshtein = (a: string, b: string) => {
      const m = a.length;
      const n = b.length;
      if (m === 0) return n;
      if (n === 0) return m;
      const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
      for (let i = 0; i <= m; i++) dp[i][0] = i;
      for (let j = 0; j <= n; j++) dp[0][j] = j;
      for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
          dp[i][j] = Math.min(
            dp[i - 1][j] + 1,
            dp[i][j - 1] + 1,
            dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
          );
        }
      }
      return dp[m][n];
    };

    const rawRefWords = referenceText.split(/\s+/).filter(Boolean);
    const spokenWords = spokenTranscript.split(/\s+/).map(normalizeWord).filter(Boolean);

    let matchedScore = 0;
    const usedIndices = new Set<number>();
    const wordAnalysis = rawRefWords.map((rawWord) => {
      const target = normalizeWord(rawWord);
      if (!target) return { word: rawWord, status: 'matched' as const };

      let bestIdx = -1;
      let bestSim = 0;
      for (let i = 0; i < spokenWords.length; i++) {
        if (usedIndices.has(i)) continue;
        const cand = spokenWords[i];
        if (cand === target) {
          bestIdx = i;
          bestSim = 1;
          break;
        }
        const maxLen = Math.max(target.length, cand.length);
        const sim = maxLen > 0 ? 1 - levenshtein(target, cand) / maxLen : 0;
        if (sim > bestSim) {
          bestSim = sim;
          bestIdx = i;
        }
      }

      if (bestIdx !== -1 && bestSim === 1) {
        usedIndices.add(bestIdx);
        matchedScore += 1;
        return { word: rawWord, status: 'matched' as const };
      }
      if (bestIdx !== -1 && bestSim >= 0.72) {
        usedIndices.add(bestIdx);
        matchedScore += 0.75;
        return { word: rawWord, status: 'close' as const };
      }
      return { word: rawWord, status: 'missed' as const };
    });

    const total = rawRefWords.length || 1;
    const matchPercent = Math.min(100, Math.round((matchedScore / total) * 100));

    let ragTips: Array<{
      title: string | null;
      sessionNumber: number | null;
      excerpt: string;
      score: number;
    }> = [];
    if (this.ragService && (referenceText || spokenTranscript)) {
      let ragTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        const ragRes = await Promise.race([
          this.ragService.retrieveContext(referenceText || spokenTranscript, {
            tenantId: aiContext?.tenantId,
            courseId: payload?.courseId ? String(payload.courseId) : undefined,
            topK: 2,
          }),
          new Promise<null>((resolve) => {
            ragTimer = setTimeout(() => resolve(null), 1000);
          }),
        ]);
        if (ragRes?.chunks?.length) {
          ragTips = ragRes.chunks.map((c) => ({
            title: c.title ?? null,
            sessionNumber: c.sessionNumber ?? null,
            excerpt:
              c.chunkText.length > 220
                ? `${c.chunkText.slice(0, 217).trimEnd()}...`
                : c.chunkText,
            score: Number(c.score.toFixed(4)),
          }));
        }
      } catch {
        // Non-blocking: pronunciation analysis succeeds even if RAG retrieval fails
      } finally {
        if (ragTimer) clearTimeout(ragTimer);
      }
    }

    return {
      status: 'success',
      data: {
        matchPercent,
        spokenTranscript,
        referenceText,
        referenceCacheHit,
        provider,
        failoverUsed,
        wordAnalysis,
        ragTips,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get('ai/telemetry')
  async getAiTelemetry(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view AI telemetry.');
    }

    return {
      status: 'success',
      readiness: this.aiFinOps?.getProviderReadiness(),
      circuits: this.resilience?.getCircuitSnapshots() || [],
      usage: await this.aiFinOps?.getSummary(),
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get('assignments')
  async getLsrwAssignments(@Req() req: any) {
    const isStudent = this.isStudentUser(req?.user);
    const userRole = isStudent ? 'STUDENT' : (req.user?.role || '').toUpperCase();
    const userId = req.user?.sub || req.user?.id || req.user?.userId;
    const tenantId = req.user?.tenantId;

    const cacheKey = `assignments_list:${userRole}:${userId || 'anon'}:${tenantId || 'global'}`;
    return BackendCacheService.getOrFetch(cacheKey, async () => {
        const where: any = {};
        if (isStudent) {
          const enrolledBatchIds = await this.getStudentEnrolledBatchIds(req.user);
          if (enrolledBatchIds.length === 0) {
            return { status: 'success', total: 0, data: [] };
          }
          where.studentUserId = userId;
          where.assignment = { batchId: { in: enrolledBatchIds } };
        } else if (userRole === 'TUTOR') {
          const [tutorBatches, liveTutorClasses] = await Promise.all([
            this.prisma.batchTutors.findMany({ where: { tutorUserId: userId }, select: { batchId: true } }),
            this.prisma.liveClasses.findMany({ where: { mainTutorUserId: userId }, select: { batchId: true } }),
          ]);
          const batchIds = Array.from(
            new Set([...tutorBatches.map((b) => b.batchId), ...liveTutorClasses.map((l) => l.batchId)].filter(Boolean)),
          );
          if (batchIds.length > 0) {
            where.assignment = { batchId: { in: batchIds } };
          } else if (tenantId) {
            where.tenantId = tenantId;
          } else {
            return { status: 'success', data: [] };
          }
        } else if (tenantId && userRole !== 'SUPER_ADMIN') {
          where.tenantId = tenantId;
        }

        const submissions = await this.prisma.assignmentSubmissions.findMany({
          where,
          include: {
            assignment: { select: { id: true, title: true, description: true, batchId: true, totalMarks: true } },
            files: { orderBy: { createdAt: 'desc' } },
          },
          orderBy: { createdAt: 'desc' },
        });

        const studentIds = Array.from(new Set(submissions.map((s) => s.studentUserId).filter(Boolean)));
        const students = studentIds.length > 0
          ? await this.prisma.users.findMany({
            where: { id: { in: studentIds } },
            select: { id: true, firstName: true, lastName: true, email: true },
          })
          : [];
        const studentMap = new Map(
          students.map((u) => [u.id, { name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email, email: u.email }]),
        );

        const data = submissions.map((s) => {
          const stu = studentMap.get(s.studentUserId);
          const titleParts = (s.assignment?.title || '').split('::');
          const sessionNumMatch = (s.assignment?.title || '').match(/Session\s+(\d+)/i);
          const skillMatch = (s.assignment?.title || '').match(/(LISTENING|READING|WRITING|SPEAKING)/i);
          return {
            id: s.id,
            assignmentId: s.assignmentId,
            batchId: s.assignment?.batchId || null,
            studentId: s.studentUserId,
            studentName: stu?.name || 'Student',
            studentEmail: stu?.email || '',
            title: titleParts[0] || s.assignment?.title || 'LSRW Lab',
            sessionNumber: sessionNumMatch ? Number(sessionNumMatch[1]) : 1,
            skillType: skillMatch ? skillMatch[1].toUpperCase() : 'WRITING',
            answerText: s.submittedText || '',
            submittedText: s.submittedText || '',
            fileUrl: s.files?.[0]?.r2Key || null,
            files: (s.files || []).map((f) => ({ id: f.id, fileName: f.fileName, url: f.r2Key, mimeType: f.mimeType })),
            status: s.submissionStatus,
            score: Number(s.obtainedMarks || 0),
            obtainedMarks: Number(s.obtainedMarks || 0),
            maxScore: Number(s.assignment?.totalMarks || 100),
            totalMarks: Number(s.assignment?.totalMarks || 100),
            feedback: s.tutorFeedback || '',
            createdAt: s.createdAt,
            submittedAt: s.createdAt,
          };
        });

        return { status: 'success', total: data.length, data };
      });
    }

  @UseGuards(JwtAuthGuard)
      @Post('assignments')
      async submitLsrwAssignment(@Req() req: any, @Body() payload: any) {
        const userId = req.user?.sub;
        const tenantId = req.user?.tenantId;
        const sessionId = payload?.sessionId ? String(payload.sessionId).trim() : null;
        const sessionNumber = Number(payload?.sessionNumber) || 1;
        const skillType = String(payload?.skillType || 'WRITING').toUpperCase();
        const answerText = String(payload?.answerText || payload?.submittedText || payload?.responseText || '').trim();
        const fileUrl = payload?.fileUrl ? String(payload.fileUrl).trim() : null;
        const mcqAnswers = payload?.mcqAnswers && typeof payload.mcqAnswers === 'object' ? payload.mcqAnswers : null;
        const hasMcqAnswers = Boolean(
          mcqAnswers && (Array.isArray(mcqAnswers) ? mcqAnswers.length > 0 : Object.keys(mcqAnswers).length > 0),
        );
        const maxScore = payload?.maxScore !== undefined && payload?.maxScore !== null && !Number.isNaN(Number(payload.maxScore))
          ? Number(payload.maxScore)
          : undefined;

        if(!answerText && !fileUrl && !hasMcqAnswers) {
      throw new BadRequestException('Please provide an answer, MCQ responses, or upload a file.');
    }

    const enrollment = await this.prisma.studentBatchEnrollments.findFirst({
      where: { studentUserId: userId },
      select: { batchId: true },
    });
    const batch = enrollment?.batchId
      ? await this.prisma.batches.findUnique({ where: { id: enrollment.batchId }, select: { id: true, tenantId: true } })
      : await this.prisma.batches.findFirst({ where: tenantId ? { tenantId } : undefined, select: { id: true, tenantId: true } });

    if (!batch) {
      throw new BadRequestException('No active batch found for assignment submission.');
    }

    const effectiveTenantId = tenantId || batch.tenantId || 'default';
    const assignmentTitle = `Session ${sessionNumber} — ${skillType} Lab`;

    let assignment = await this.prisma.assignments.findFirst({
      where: { batchId: batch.id, title: assignmentTitle },
    });
    if (!assignment) {
      assignment = await this.prisma.assignments.create({
        data: {
          tenantId: effectiveTenantId,
          batchId: batch.id,
          title: assignmentTitle,
          description: `${skillType} practice submission for Session ${sessionNumber}`,
          dueDate: new Date(Date.now() + 30 * 86400000),
          totalMarks: maxScore,
          status: 'PUBLISHED' as any,
        },
      });
    }

    const existing = await this.prisma.assignmentSubmissions.findFirst({
      where: { assignmentId: assignment.id, studentUserId: userId },
    });

    if (existing) {
      throw new BadRequestException('You have already submitted this lab. Re-submission is not allowed.');
    }

    let submissionStatus: any = 'SUBMITTED';
    let obtainedMarks: number | undefined = undefined;
    let gradedAt: Date | undefined = undefined;
    let tutorFeedback: string | undefined = undefined;
    let evaluation: {
      mode: 'AUTO_MCQ' | 'AUTO_WRITING' | 'AUTO_SPEAKING';
      score: number;
      maxScore: number;
      percentage: number;
      summary: string;
    } | null = null;

    if (hasMcqAnswers) {
      let jsonCandidate = '';
        const pickQuestionsJson = (raw?: string | null) => {
          const rawContent = (raw || '').trim();
          if (!rawContent) return '';
          const marker = '<!--ISML_LSRW_V2-->';
          const markerIdx = rawContent.indexOf(marker);
          return markerIdx !== -1
            ? rawContent.slice(markerIdx + marker.length).trim()
            : rawContent.startsWith('{') && rawContent.includes('"questions"')
              ? rawContent
              : '';
        };

        if (sessionId) {
          const session = await this.prisma.curriculumSessions
            .findUnique({ where: { id: sessionId }, select: { content: true } })
            .catch(() => null);
          jsonCandidate = pickQuestionsJson(session?.content);
        }

        if (!jsonCandidate) {
          const batchCourse = await this.prisma.batches
            .findUnique({ where: { id: batch.id }, select: { courseId: true } })
            .catch(() => null);
          const candidates = await this.prisma.curriculumSessions
            .findMany({
              where: {
                ...(batchCourse?.courseId ? { courseId: batchCourse.courseId } : {}),
                sessionNumber,
                skillType: skillType as any,
                isActive: true,
              },
              select: { content: true },
            })
            .catch(() => []);
          for (const row of candidates) {
            const found = pickQuestionsJson(row.content);
            if (found) {
              jsonCandidate = found;
              break;
            }
          }
        }

        if (jsonCandidate) {
          try {
            const parsed = JSON.parse(jsonCandidate);
            const questions: any[] = Array.isArray(parsed?.questions) ? parsed.questions : [];
            let autoScore = 0;
            let mcqMax = 0;
            let hasWritten = false;

            questions.forEach((q: any, idx: number) => {
              const qType = String(q?.type || 'MCQ').toUpperCase();
              if (qType === 'WRITTEN') {
                hasWritten = true;
                return;
              }
              if (qType === 'MCQ' && q?.correctIndex !== undefined && q?.correctIndex !== null) {
                const pts = Number(q?.points ?? q?.marks ?? 1);
                mcqMax += pts;
                const selected = Array.isArray(mcqAnswers)
                  ? mcqAnswers[idx]
                  : (mcqAnswers[q.id] ?? mcqAnswers[String(idx)]);
                if (selected !== undefined && selected !== null && Number(selected) === Number(q.correctIndex)) {
                  autoScore += pts;
                }
              }
            });

            if (mcqMax > 0) {
              const pct = Math.round((autoScore / mcqMax) * 100);
              obtainedMarks = pct;
              tutorFeedback =
                pct === 100
                  ? `Auto-Evaluated (MCQ): ${autoScore}/${mcqMax} (${pct}%) — Excellent! All answers correct.`
                  : `Auto-Evaluated (MCQ): ${autoScore}/${mcqMax} (${pct}%) — Review the highlighted answers.`;
              evaluation = {
                mode: 'AUTO_MCQ',
                score: pct,
                maxScore: 100,
                percentage: pct,
                summary: tutorFeedback,
              };
            }

            if (!hasWritten) {
              submissionStatus = 'GRADED';
              gradedAt = new Date();
            } else {
              submissionStatus = 'SUBMITTED';
            }
          } catch {
            // Ignore malformed LSRW JSON and fall back to standard SUBMITTED status
          }
        }
      }

        // Zero-cost Expected Answer / Paragraph comparison for Writing and Speaking when no MCQ evaluation ran
        if (!evaluation && (skillType === 'WRITING' || skillType === 'SPEAKING') && answerText) {
          const isSpeaking = skillType === 'SPEAKING';
          const evalMode: 'AUTO_WRITING' | 'AUTO_SPEAKING' = isSpeaking ? 'AUTO_SPEAKING' : 'AUTO_WRITING';
          const evalLabel = isSpeaking ? 'Speaking' : 'Writing';
          let expectedAnswer = '';
          const extractExpected = (raw?: string | null) => {
            const rawContent = (raw || '').trim();
            if (!rawContent) return '';
            const marker = '<!--ISML_LSRW_V2-->';
            const markerIdx = rawContent.indexOf(marker);
            const jsonCandidate =
              markerIdx !== -1
                ? rawContent.slice(markerIdx + marker.length).trim()
                : rawContent.startsWith('{')
                  ? rawContent
                  : '';
            if (!jsonCandidate) return '';
            try {
              const parsed = JSON.parse(jsonCandidate);
              const questions: any[] = Array.isArray(parsed?.questions) ? parsed.questions : [];
              const writtenExpected = questions
                .filter((q: any) => String(q?.type || '').toUpperCase() === 'WRITTEN' && typeof q?.expectedAnswer === 'string' && q.expectedAnswer.trim())
                .map((q: any) => q.expectedAnswer.trim());
              return writtenExpected.join(' ') || (typeof parsed?.expectedAnswer === 'string' ? parsed.expectedAnswer.trim() : '');
            } catch {
              return '';
            }
          };

          if (sessionId) {
            const session = await this.prisma.curriculumSessions
              .findUnique({ where: { id: sessionId }, select: { content: true } })
              .catch(() => null);
            expectedAnswer = extractExpected(session?.content);
          }

          // Fallback: look up ALL CurriculumSessions rows for this batch's course + sessionNumber + skillType
          if (!expectedAnswer) {
            const batchCourse = await this.prisma.batches
              .findUnique({ where: { id: batch.id }, select: { courseId: true } })
              .catch(() => null);
            const candidates = await this.prisma.curriculumSessions
              .findMany({
                where: {
                  ...(batchCourse?.courseId ? { courseId: batchCourse.courseId } : {}),
                  sessionNumber,
                  skillType: skillType as any,
                  isActive: true,
                },
                select: { content: true },
              })
              .catch(() => []);
            for (const row of candidates) {
              const found = extractExpected(row.content);
              if (found) {
                expectedAnswer = found;
                break;
              }
            }
          }

          const normalize = (s: string) =>
            s
              .toLowerCase()
              .replace(/[^\p{L}\p{N}\s]/gu, ' ')
              .replace(/\s+/g, ' ')
              .trim();

          if (expectedAnswer) {
            const normStudent = normalize(answerText);
            const normExpected = normalize(expectedAnswer);
            if (normStudent === normExpected) {
              obtainedMarks = 100;
              tutorFeedback = `Auto-Evaluated (${evalLabel}): 100/100 — Exact match with the expected answer!`;
              evaluation = {
                mode: evalMode,
                score: 100,
                maxScore: 100,
                percentage: 100,
                summary: tutorFeedback,
              };
            } else {
              const expectedTokens = Array.from(new Set(normExpected.split(' ').filter(Boolean)));
              const studentTokenSet = new Set(normStudent.split(' ').filter(Boolean));
              let matchScore = 0;
              let detailMsg = '';

              if (expectedTokens.length === 1) {
                // Single-word / alphabet string: use character-level overlap similarity
                const s = normStudent.replace(/\s+/g, '');
                const e = normExpected.replace(/\s+/g, '');
                let matchedChars = 0;
                const maxLen = Math.max(s.length, e.length, 1);
                for (let i = 0; i < Math.min(s.length, e.length); i++) {
                  if (s[i] === e[i]) matchedChars += 1;
                }
                matchScore = Math.round((matchedChars / maxLen) * 100);
                detailMsg = `Matched ${matchedChars}/${e.length} characters with the expected answer.`;
              } else {
                const matchedTokens = expectedTokens.filter((t) => studentTokenSet.has(t));
                const missingTokens = expectedTokens.filter((t) => !studentTokenSet.has(t));
                matchScore =
                  expectedTokens.length > 0 ? Math.round((matchedTokens.length / expectedTokens.length) * 100) : 0;
                const missingPreview = missingTokens.slice(0, 6).join(', ');
                detailMsg = `Matched ${matchedTokens.length}/${expectedTokens.length} key words with expected answer.${missingPreview ? ` Missing: ${missingPreview}${missingTokens.length > 6 ? '...' : ''}.` : ''}`;
              }

              obtainedMarks = matchScore;
              tutorFeedback = `Auto-Evaluated (${evalLabel}): ${matchScore}/100 — ${detailMsg}`;
              evaluation = {
                mode: evalMode,
                score: matchScore,
                maxScore: 100,
                percentage: matchScore,
                summary: tutorFeedback,
              };
            }
          } else {
            const words = answerText.trim().split(/\s+/).filter(Boolean);
            const wordCount = words.length;
            const sentenceCount = answerText.split(/[.!?。！？]+/).map((s) => s.trim()).filter(Boolean).length;
            obtainedMarks = undefined;
            tutorFeedback = `Submitted (${wordCount} word${wordCount === 1 ? '' : 's'}, ${sentenceCount} sentence${sentenceCount === 1 ? '' : 's'}) — No expected answer configured; pending tutor review.`;
            evaluation = {
              mode: evalMode,
              score: 0,
              maxScore: 100,
              percentage: 0,
              summary: tutorFeedback,
            };
          }
          // Keep SUBMITTED so tutor can review/override anytime
          submissionStatus = 'SUBMITTED';
        }

        const storedText = hasMcqAnswers
          ? answerText
            ? `${answerText}\n\n[MCQ_ANSWERS]: ${JSON.stringify(mcqAnswers)}`
            : JSON.stringify(mcqAnswers)
          : answerText || null;

        const submission = await this.prisma.assignmentSubmissions.create({
          data: {
            tenantId: effectiveTenantId,
            assignmentId: assignment.id,
            studentUserId: userId,
            submittedText: storedText,
            submissionStatus,
            obtainedMarks,
            tutorFeedback,
            gradedAt,
          },
        });
        if (fileUrl) {
          await this.prisma.submissionFiles.deleteMany({
            where: { r2Key: fileUrl },
          });
          await this.prisma.submissionFiles.create({
            data: {
              submissionId: submission.id,
              fileName: fileUrl.split('/').pop()?.split('?')[0] || 'submission-file',
              r2Key: fileUrl,
              fileSizeBytes: BigInt(0),
              mimeType: /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(fileUrl)
                ? 'image/jpeg'
                : /\.(mp3|wav|ogg|m4a|webm)$/i.test(fileUrl)
                  ? 'audio/webm'
                  : /\.pdf$/i.test(fileUrl)
                    ? 'application/pdf'
                    : 'application/octet-stream',
            },
          });
        }

        BackendCacheService.invalidate('assignments_list');
        PortalsDataController.broadcastEvent('ASSIGNMENTS_UPDATED', { submissionId: submission.id, sessionNumber, skillType });
        return { status: 'success', data: submission, evaluation };
      }

      @UseGuards(JwtAuthGuard)
      @Patch('assignments')
      async gradeLsrwAssignment(@Req() req: any, @Body() payload: any) {
        const userRole = (req.user?.role || '').toUpperCase();
        if (!['TUTOR', 'SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'].includes(userRole)) {
          throw new ForbiddenException('Insufficient permissions to grade assignments.');
        }
        const id = String(payload?.id || payload?.submissionId || '').trim();
        if (!id) throw new BadRequestException('Submission ID is required.');

        const rawScore = payload?.score ?? payload?.obtainedMarks ?? payload?.grade;
        const numericScore =
          rawScore !== undefined && rawScore !== null && String(rawScore).trim() !== ''
            ? parseFloat(String(rawScore))
            : NaN;

        const updated = await this.prisma.assignmentSubmissions.update({
          where: { id },
          data: {
            obtainedMarks: !Number.isNaN(numericScore) ? numericScore : undefined,
            tutorFeedback: payload?.feedback !== undefined ? String(payload.feedback) : undefined,
            submissionStatus: 'GRADED' as any,
            gradedByUserId: req.user?.sub,
            gradedAt: new Date(),
          },
        });
        BackendCacheService.invalidate('assignments_list');
        PortalsDataController.broadcastEvent('ASSIGNMENTS_UPDATED', { submissionId: updated.id });
        return { status: 'success', data: updated };
      }

      // 13. Dynamic Courses Engine (Academic Manager, Super Admin, Tutors, Students)

      // ==========================================================================
      // FACULTY & TUTORS CONTROLLERS (Academic Manager Master Hub)
      // ==========================================================================
      @UseGuards(JwtAuthGuard)
      @Get('faculty')
      async getFaculty(@Req() req: any, @Query('collegeId') collegeId ?: string) {
        const userRole = (req.user?.role || '').toUpperCase();
        const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR'];
        if (!allowedRoles.includes(userRole)) {
          throw new ForbiddenException('Insufficient permissions to view faculty.');
        }
        const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
        const jwtTenantId = req.user?.campusId || req.user?.tenantId;
        if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
          throw new ForbiddenException('Missing tenant context.');
        }

        const effectiveTenantId = isGlobalRole ? (collegeId && collegeId !== 'ALL' ? collegeId : undefined) : jwtTenantId;

        try {
          const dbUsers = await this.prisma.users.findMany({
            where: {
              userType: 'TUTOR',
              ...(effectiveTenantId ? { tenantId: effectiveTenantId } : {}),
            },
            include: {
              tutorProfile: true,
              tenant: true,
            },
            orderBy: { createdAt: 'desc' },
          });

          const faculty = dbUsers.map((u: any) => ({
            id: u.id,
            name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email,
            designation: u.tutorProfile?.qualification || null,
            email: u.email,
            mobile: u.phone || null,
            avatarUrl: null,
            primaryLanguage: (u.tutorProfile?.specialization as any) || null,
            qualification: u.tutorProfile?.qualification || null,
            experienceYears: null,
            nativeCountry: null,
            status: u.status || null,
            activeBatchesCount: 0,
            assignedRoles: [],
            weeklyHoursLimit: null,
            allocatedHours: 0,
            assignedCourses: [],
          }));

          const [dbLiveClasses, dbBatchTutors] = await Promise.all([
            this.prisma.liveClasses.findMany({
              where: userRole === 'TUTOR'
                ? { OR: [{ mainTutorUserId: req.user?.id }, { substituteTutorUserId: req.user?.id }] }
                : effectiveTenantId
                  ? { batch: { tenantId: effectiveTenantId } }
                  : undefined,
              include: { batch: true },
            }),
            this.prisma.batchTutors.findMany({
              where: userRole === 'TUTOR'
                ? { tutorUserId: req.user?.id }
                : effectiveTenantId
                  ? { batch: { tenantId: effectiveTenantId } }
                  : undefined,
              include: { batch: true },
            }),
          ]);

          const courseIds = Array.from(
            new Set([
              ...(dbLiveClasses || []).map((lc: any) => lc.batch?.courseId),
              ...(dbBatchTutors || []).map((bt: any) => bt.batch?.courseId),
            ].filter(Boolean)),
          );
          const dbCourses = courseIds.length > 0
            ? await this.prisma.courses.findMany({
              where: { id: { in: courseIds } },
              select: { id: true, name: true, displayName: true },
            })
            : [];
          const courseMap = new Map<string, string>(dbCourses.map((c: any) => [c.id, c.displayName || c.name]));
          const facMap = new Map<string, any>(faculty.map((f: any) => [f.id, f]));

          const allocations: any[] = [];
          const pushAllocation = (batch: any, facultyId: string, tutorRole: string, createdAt?: any) => {
            if (!batch || !facultyId) return;
            const matchedFac = facMap.get(facultyId);
            if (!matchedFac) return;
            const cName = courseMap.get(batch.courseId) || batch.name;
            const exists = allocations.some(
              (a) => a.batchId === batch.id && a.facultyId === facultyId,
            );
            if (!exists) {
              allocations.push({
                id: `alloc-db-${batch.id}-${facultyId}`,
                facultyId,
                facultyName: matchedFac.name,
                avatarUrl: null,
                tutorRole,
                courseId: batch.courseId,
                courseName: cName,
                batchId: batch.id,
                batchName: batch.name,
                batchCode: batch.code,
                status: 'ACTIVE',
                assignedAt: createdAt?.toISOString?.() || null,
              });
            }
          };

          (dbBatchTutors || []).forEach((bt: any) => {
            const roleMap: Record<string, string> = {
              MAIN_TUTOR: 'LEAD_TRAINER',
              SUBSTITUTE_TUTOR: 'SUBSTITUTE_TUTOR',
              DOUBT_SOLVING_TUTOR: 'DOUBT_SOLVING_TUTOR',
              ASSISTANT_TUTOR: 'ASSISTANT_TUTOR',
            };
            pushAllocation(bt.batch, bt.tutorUserId, roleMap[bt.tutorRole] || 'LEAD_TRAINER', bt.createdAt);
          });

          (dbLiveClasses || []).forEach((lc: any) => {
            if (lc.mainTutorUserId) {
              pushAllocation(lc.batch, lc.mainTutorUserId, 'LEAD_TRAINER', lc.createdAt);
            }
            if (lc.substituteTutorUserId) {
              pushAllocation(lc.batch, lc.substituteTutorUserId, 'SUBSTITUTE_TUTOR', lc.createdAt);
            }
          });

          return {
            status: 'success',
            data: faculty,
            allocations,
          };
        } catch (error) {
          if (error instanceof ForbiddenException || error instanceof NotFoundException) {
            throw error;
          }
          throw new ServiceUnavailableException('Unable to load faculty.');
        }
      }

      @UseGuards(JwtAuthGuard)
      @Post('faculty/:id/delete')
      async deleteFaculty(@Req() req: any, @Param('id') id: string) {
        const userRole = (req.user?.role || '').toUpperCase();
        const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
        if (!allowedRoles.includes(userRole)) {
          throw new ForbiddenException('Insufficient permissions to delete faculty.');
        }
        const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
        const jwtTenantId = req.user?.campusId || req.user?.tenantId;
        if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
          throw new ForbiddenException('Missing tenant context.');
        }

        try {
          const target = await this.prisma.users.findUnique({ where: { id } });
          if (!target || target.userType !== 'TUTOR') {
            throw new NotFoundException('Tutor not found.');
          }
          if (!isGlobalRole && target.tenantId !== jwtTenantId) {
            throw new ForbiddenException('Cannot delete tutor for another tenant.');
          }

          await this.prisma.users.update({
            where: { id },
            data: {
              status: 'INACTIVE',
              deletedAt: new Date(),
            },
          });
          return { status: 'success', message: 'Tutor deactivated successfully' };
        } catch (error) {
          if (error instanceof ForbiddenException || error instanceof NotFoundException) {
            throw error;
          }
          throw new ServiceUnavailableException('Unable to delete tutor.');
        }
      }

      @UseGuards(JwtAuthGuard)
      @Post('faculty')
      async createFaculty(@Req() req: any, @Body() payload: any) {
        const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
        const tenantId = await this.resolveTenantForWrite(
          req,
          payload?.institutionId || payload?.tenantId,
          allowedRoles,
        );

        const email = (payload.email || '').trim().toLowerCase();
        if (!email) {
          throw new BadRequestException('Email address is required.');
        }

        const existingTutorDb = await this.prisma.users.findFirst?.({
          where: {
            email: { equals: email, mode: 'insensitive' },
            userType: 'TUTOR',
          },
        });
        if (existingTutorDb) {
          throw new BadRequestException(`Tutor with email "${email}" already exists.`);
        }

        const rawDigits = (payload.mobile || '').replace(/\D/g, '');
        if (rawDigits.length < 10) {
          throw new BadRequestException('Please provide a valid 10-digit mobile number.');
        }

        const nodeCrypto = require('crypto');
        const tutorId = payload.id || `fac-${nodeCrypto.randomUUID().slice(0, 8)}`;
        const name = payload.name || email;
        const nameParts = name.split(' ');
        const firstName = nameParts[0] || 'Tutor';
        const lastName = nameParts.slice(1).join(' ') || '';

        const newFaculty = {
          id: tutorId,
          name,
          designation: payload.designation || null,
          email,
          mobile: payload.mobile,
          avatarUrl: null,
          primaryLanguage: payload.primaryLanguage || null,
          qualification: payload.qualification || null,
          experienceYears: payload.experienceYears ? Number(payload.experienceYears) : null,
          nativeCountry: payload.nativeCountry || null,
          status: 'PENDING_APPROVAL',
          approvalStatus: 'SUBMITTED',
          activeBatchesCount: 0,
          assignedRoles: payload.assignedRoles || ['LEAD_TRAINER'],
          weeklyHoursLimit: payload.weeklyHoursLimit ? Number(payload.weeklyHoursLimit) : null,
          allocatedHours: 0,
          assignedCourses: payload.assignedCourses || (payload.courseName ? [payload.courseName] : []),
          credentialsSent: false,
          createdAt: new Date().toISOString(),
        };

        const tutorApprovalRequest = {
          id: `appr-tut-${nodeCrypto.randomUUID().slice(0, 8)}`,
          requestType: 'TUTOR_ONBOARDING',
          title: `Tutor Onboarding: ${name} <${email}>`,
          description: `New faculty profile (${name}) submitted for authorization.`,
          entityType: 'TUTOR',
          entityId: tutorId,
          requestedByUserId: req.user?.sub || 'UNKNOWN',
          priority: 'HIGH',
          institutionId: tenantId,
          currentStatus: 'PENDING',
          createdAt: new Date().toISOString(),
          submittedPayload: {
            id: tutorId,
            name,
            email,
            mobile: payload.mobile,
            primaryLanguage: payload.primaryLanguage || null,
            designation: payload.designation || null,
            qualification: payload.qualification || null,
            experienceYears: payload.experienceYears ? Number(payload.experienceYears) : null,
            nativeCountry: payload.nativeCountry || null,
            assignedRoles: payload.assignedRoles || ['LEAD_TRAINER'],
            assignedCourse: payload.courseName || '',
            assignedBatch: payload.batchName || '',
            category: 'ACADEMIC_FACULTY',
            urgency: 'HIGH',
          },
        };

        try {
          const tempSecretHash = await bcrypt.hash(nodeCrypto.randomBytes(16).toString('hex'), 10);
          await this.prisma.$transaction(async (tx: any) => {
            await tx.approvalRequests.create({
              data: {
                id: tutorApprovalRequest.id,
                requestType: 'TUTOR_ASSIGNMENT' as any,
                title: tutorApprovalRequest.title,
                description: tutorApprovalRequest.description,
                entityType: 'TUTOR',
                entityId: tutorId,
                requestedByUserId: req.user?.sub || 'UNKNOWN',
                priority: 'HIGH',
                institutionId: tenantId,
                currentStatus: 'PENDING',
                submittedPayload: tutorApprovalRequest.submittedPayload,
              },
            });

            await tx.users.upsert({
              where: {
                tenantId_email: {
                  tenantId,
                  email,
                },
              },
              update: {
                firstName,
                lastName,
                userType: 'TUTOR',
                passwordHash: tempSecretHash,
                phone: payload.mobile,
                status: 'PENDING',
              },
              create: {
                id: tutorId,
                tenantId,
                email,
                firstName,
                lastName,
                userType: 'TUTOR',
                passwordHash: tempSecretHash,
                phone: payload.mobile,
                status: 'PENDING',
              },
            });

            await tx.tutorProfiles.upsert({
              where: { userId: tutorId },
              update: {
                qualification: newFaculty.qualification,
                specialization: newFaculty.primaryLanguage,
                isMainTutor: true,
              },
              create: {
                userId: tutorId,
                tenantId,
                tutorCode: `TUT-${Date.now().toString().slice(-4)}`,
                qualification: newFaculty.qualification,
                specialization: newFaculty.primaryLanguage,
                isMainTutor: true,
              },
            });
          });
        } catch {
          throw new ServiceUnavailableException('Unable to submit tutor onboarding request.');
        }

        // Broadcast APPROVAL_SUBMITTED only after transaction commits
        PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', tutorApprovalRequest);

        return {
          status: 'success',
          message: 'Tutor onboarded and submitted to Super Admin for Approval! Credentials will be dispatched upon executive approval.',
          data: newFaculty,
          approvalId: tutorApprovalRequest.id,
          credentialsStatus: 'AWAITING_SUPER_ADMIN_APPROVAL',
          credentials: {
            email,
            portalRoute: '/tutor/dashboard',
            loginUrl: `${this.getLoginUrl()}`,
            name,
            role: 'TUTOR',
          },
        };
      }

      @UseGuards(JwtAuthGuard)
      @Post('faculty/assign')
      async assignFaculty(@Req() req: any, @Body() payload: any) {
        const tenantId = await this.resolveTenantForWrite(
          req,
          payload?.tenantId || payload?.collegeId || payload?.institutionId,
          ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'],
        );
        const { facultyId, courseId, batchId, tutorRole } = payload || {};
        if (!facultyId || !batchId) {
          throw new BadRequestException('facultyId and batchId are required.');
        }

        const [faculty, batch, course] = await Promise.all([
          this.prisma.users.findUnique({ where: { id: facultyId }, select: { id: true, tenantId: true, firstName: true, lastName: true } }),
          this.prisma.batches.findUnique({ where: { id: batchId }, select: { id: true, tenantId: true, name: true, courseId: true } }),
          courseId
            ? this.prisma.courses.findUnique({ where: { id: courseId }, select: { id: true, tenantId: true, name: true } })
            : Promise.resolve(null),
        ]);

        if (!faculty) throw new NotFoundException('Faculty member not found.');
        if (faculty.tenantId && faculty.tenantId !== tenantId) {
          throw new ForbiddenException('Cannot assign faculty from another tenant.');
        }
        if (!batch) throw new NotFoundException('Batch not found.');
        if (batch.tenantId && batch.tenantId !== tenantId) {
          throw new ForbiddenException('Cannot assign faculty to a batch from another tenant.');
        }
        if (courseId) {
          if (!course) throw new NotFoundException('Course not found.');
          if (course.tenantId && course.tenantId !== tenantId) {
            throw new ForbiddenException('Cannot assign faculty to a course from another tenant.');
          }
          if (batch.courseId && batch.courseId !== courseId) {
            throw new BadRequestException('Selected course does not belong to the requested batch.');
          }
        }

        const mappedRole = (tutorRole === 'SUBSTITUTE' || tutorRole === 'DOUBT_SUPPORT' || tutorRole === 'MAIN_TUTOR')
          ? tutorRole
          : 'MAIN_TUTOR';

        const saved = await this.prisma.batchTutors.upsert({
          where: {
            batchId_tutorUserId_tutorRole: {
              batchId: batch.id,
              tutorUserId: faculty.id,
              tutorRole: mappedRole as any,
            },
          },
          update: { institutionId: tenantId },
          create: {
            batchId: batch.id,
            tutorUserId: faculty.id,
            tutorRole: mappedRole as any,
            institutionId: tenantId,
          },
        });

        PortalsDataController.broadcastEvent('FACULTY_ASSIGNED', { id: saved.id, batchId: batch.id });
        PortalsDataController.broadcastEvent('COURSES_UPDATED');
        PortalsDataController.broadcastEvent('BATCHES_UPDATED');

        return {
          status: 'success',
          message: 'Faculty assigned and persisted to PostgreSQL.',
          data: {
            ...saved,
            tenantId,
            facultyName: `${faculty.firstName || ''} ${faculty.lastName || ''}`.trim(),
            batchName: batch.name,
          },
        };
      }

      // 15. Student Active Learning & Enrolled Courses
      @UseGuards(JwtAuthGuard)
      @Get('student/learning')
      async getStudentLearning(@Req() req: any) {
        const userRole = (req.user?.role || '').toUpperCase();
        const allowedRoles = ['STUDENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
        if (!allowedRoles.includes(userRole)) {
          throw new ForbiddenException('Insufficient permissions.');
        }

        let activeBatches: any[] = [];
        let activeCourses: any[] = [];

        if (userRole === 'STUDENT') {
          if (!req.user?.sub) {
            throw new ForbiddenException('Missing student identity.');
          }
          const enrollments = await this.prisma.studentBatchEnrollments.findMany({
            where: { studentUserId: req.user.sub, status: 'ACTIVE' },
            include: { batch: { include: { batchInstitutions: true } } },
          });
          activeBatches = enrollments.map((e: any) => e.batch).filter(Boolean);
          const courseMap = new Map<string, any>();
          activeBatches.forEach((b: any) => {
            const c = b.courses || b.course;
            if (c) courseMap.set(c.id, c);
          });
          activeCourses = Array.from(courseMap.values());
          return {
            status: 'success',
            data: {
              enrolledCourses: activeCourses,
              assignedBatches: activeBatches,
              currentCourse: activeCourses[0] || null,
              currentBatch: activeBatches[0] || null,
            },
          };
        }

        const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
        const trustedTenantId = req.user?.campusId || req.user?.tenantId;
        if (!isGlobalRole && !trustedTenantId) {
          throw new ForbiddenException('Missing tenant context.');
        }

        try {
          const dbBatches = await this.prisma.batches.findMany({
            where: {
              ...(isGlobalRole ? {} : { tenantId: trustedTenantId }),
              OR: [
                { status: 'ONGOING' },
                { status: 'UPCOMING' },
                { status: 'ACTIVE' as any }
              ]
            },
            include: { batchInstitutions: true },
          });
          if (dbBatches && dbBatches.length > 0) activeBatches = dbBatches;
        } catch { }

        try {
          const dbCourses = await this.prisma.courses.findMany({
            where: {
              ...(isGlobalRole ? {} : { tenantId: trustedTenantId }),
              OR: [
                { status: 'PUBLISHED' },
                { status: 'DRAFT' }
              ]
            },
          });
          if (dbCourses && dbCourses.length > 0) activeCourses = dbCourses;
        } catch { }

        return {
          status: 'success',
          data: {
            enrolledCourses: activeCourses,
            assignedBatches: activeBatches,
            currentCourse: activeCourses[0] || null,
            currentBatch: activeBatches[0] || null,
          },
        };
      }

      // 15B. Student Profile (Real PostgreSQL Users & StudentProfiles)
      @UseGuards(JwtAuthGuard)
      @Get('student/profile')
      async getStudentProfile(@Req() req: any, @Query('email') email ?: string, @Query('id') id ?: string) {
        const userRole = (req.user?.role || '').toUpperCase();
        const allowedRoles = ['STUDENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
        if (!allowedRoles.includes(userRole)) {
          throw new ForbiddenException('Insufficient permissions.');
        }

        try {
          const where: any = {};
          if (userRole === 'STUDENT') {
            if (!req.user?.sub) throw new ForbiddenException('Missing student identity.');
            where.id = req.user.sub;
          } else {
            const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
            const trustedTenantId = req.user?.campusId || req.user?.tenantId;
            if (!isGlobalRole) {
              if (!trustedTenantId) throw new ForbiddenException('Missing tenant context.');
              where.tenantId = trustedTenantId;
            }
            if (email) where.email = email.toLowerCase().trim();
            else if (id) where.id = id;
            else where.userType = 'STUDENT';
          }

          const user = await this.prisma.users.findFirst({
            where,
            include: {
              tenant: true,
              studentProfile: true,
            },
          });

          if (user) {
            const [enrollments, emergencyContact] = await Promise.all([
              typeof this.prisma.studentBatchEnrollments?.findMany === 'function'
                ? this.prisma.studentBatchEnrollments
                  .findMany({
                    where: { studentUserId: user.id, status: 'ACTIVE' },
                    include: {
                      batch: {
                        select: {
                          id: true,
                          name: true,
                          code: true,
                          courseId: true,
                        },
                      },
                    },
                    orderBy: { joinedAt: 'desc' },
                  })
                  .catch(() => [])
                : Promise.resolve([]),
              this.prisma.emergencyContacts
                .findFirst({ where: { userId: user.id } })
                .catch(() => null),
            ]);

            const enrolledBatchesMap = new Map<string, any>();
            for (const enr of Array.isArray(enrollments) ? enrollments : []) {
              const b = (enr as any)?.batch;
              if (b?.id && !enrolledBatchesMap.has(b.id)) {
                enrolledBatchesMap.set(b.id, b);
              }
            }
            const enrolledBatches = Array.from(enrolledBatchesMap.values());
            const primaryBatch = enrolledBatches[0] || null;

            const [course, mainBatchTutor] = await Promise.all([
              primaryBatch?.courseId
                ? this.prisma.courses
                  .findUnique({
                    where: { id: primaryBatch.courseId },
                    select: { id: true, name: true, displayName: true, code: true },
                  })
                  .catch(() => null)
                : Promise.resolve(null),
              primaryBatch?.id && typeof this.prisma.batchTutors?.findFirst === 'function'
                ? this.prisma.batchTutors
                  .findFirst({
                    where: { batchId: primaryBatch.id, tutorRole: 'MAIN_TUTOR' as any },
                  })
                  .catch(() => null)
                : Promise.resolve(null),
            ]);

            let mainTutorName: string | null = null;
            if (mainBatchTutor?.tutorUserId) {
              const tutorUser = await this.prisma.users
                .findUnique({
                  where: { id: mainBatchTutor.tutorUserId },
                  select: { firstName: true, lastName: true },
                })
                .catch(() => null);
              if (tutorUser) {
                mainTutorName = `${tutorUser.firstName || ''} ${tutorUser.lastName || ''}`.trim() || null;
              }
            }

            const sp = user.studentProfile;
            const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email;
            const dobDate = sp?.dateOfBirth ? new Date(sp.dateOfBirth) : null;
            const dobStr = dobDate && !isNaN(dobDate.getTime()) ? dobDate.toISOString().split('T')[0] : '';
            const cityVal = sp?.city || sp?.address || '';
            const schoolVal = sp?.educationLevel || '';
            const parentNameVal = emergencyContact?.name || '';
            const parentPhoneVal = emergencyContact?.phone || '';
            const parentEmailVal = (emergencyContact as any)?.email || '';

            const completion = sp
              ? this.computeStudentProfileCompletion({
                  name: fullName,
                  phone: user.phone || '',
                  email: user.email || '',
                  city: cityVal,
                  dateOfBirth: dobStr,
                  schoolOrCollege: schoolVal,
                  parentName: parentNameVal,
                  parentPhone: parentPhoneVal,
                  parentEmail: parentEmailVal,
                })
              : { profileCompletionPercent: 0, profileCompleted: false, isAdult: true };

            return {
              status: 'success',
              data: {
                id: user.id,
                name: fullName,
                email: user.email,
                mobile: user.phone || null,
                phone: user.phone || null,
                rollNo: sp?.studentCode || null,
                avatarUrl: sp?.avatarUrl || null,
                collegeName: user.tenant?.name || null,
                academicYear: null,
                enrolledCourse: course?.displayName || course?.name || null,
                enrolledCourseId: course?.id || null,
                batchId: primaryBatch?.id || null,
                batchName: primaryBatch?.name || null,
                enrolledBatch: primaryBatch,
                enrolledBatches,
                subLevel: null,
                mainTutor: mainTutorName,
                city: cityVal,
                address: sp?.address || '',
                state: sp?.state || '',
                pincode: sp?.pincode || '',
                dateOfBirth: dobStr,
                gender: sp?.gender || null,
                bloodGroup: sp?.bloodGroup || null,
                nationality: sp?.nationality || null,
                educationLevel: schoolVal,
                schoolOrCollege: schoolVal,
                learningGoal: sp?.learningGoal || '',
                parentName: parentNameVal,
                parentPhone: parentPhoneVal,
                parentEmail: parentEmailVal,
                isAdult: completion.isAdult,
                profileCompleted: completion.profileCompleted,
                profileCompletionPct: completion.profileCompletionPercent,
                profileCompletionPercent: completion.profileCompletionPercent,
              },
            };
          }
          throw new NotFoundException('Student profile not found.');
        } catch (error) {
          if (error instanceof NotFoundException) throw error;
          throw new ServiceUnavailableException('Unable to load student profile.');
        }
      }

      // 16. Batch Enrolled Students (Roster)
      @UseGuards(JwtAuthGuard)
      @Get('batch-students')
      async getBatchStudents(@Req() req: any, @Query('batchId') batchId ?: string) {
        const userRole = (req.user?.role || '').toUpperCase();
        const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR'];
        if (!allowedRoles.includes(userRole)) {
          throw new ForbiddenException('Insufficient permissions to view batch roster.');
        }
        if (!batchId) {
          return { status: 'success', total: 0, data: [] };
        }

        const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
        const trustedTenantId = req.user?.campusId || req.user?.tenantId;
        if (!isGlobalRole && !trustedTenantId) {
          throw new ForbiddenException('Missing tenant context.');
        }

        try {
          const batch = await this.prisma.batches.findUnique({
            where: { id: batchId },
            select: { id: true, tenantId: true },
          });
          if (!batch) {
            throw new NotFoundException('Batch not found.');
          }
          if (!isGlobalRole && (!batch.tenantId || batch.tenantId !== trustedTenantId)) {
            throw new ForbiddenException('Cannot access batch roster for another tenant.');
          }

          const enrollments = await this.prisma.studentBatchEnrollments.findMany({
            where: {
              batchId,
              status: 'ACTIVE',
            },
            include: {
              batch: true,
            },
          });

          const list: any[] = [];
          if (enrollments && enrollments.length > 0) {
            const userIds = enrollments.map((e) => e.studentUserId);
            const users = await this.prisma.users.findMany({
              where: { id: { in: userIds } },
              include: { studentProfile: true, tenant: true },
            });

            users.forEach((u: any) => {
              if (!list.some((s) => s.id === u.id)) {
                list.push({
                  id: u.id,
                  name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email,
                  rollNo: u.studentProfile?.studentCode || null,
                  email: u.email,
                  mobile: u.phone || null,
                  avatarUrl: null,
                  collegeName: u.tenant?.name || null,
                });
              }
            });
          }

          return {
            status: 'success',
            batchId,
            total: list.length,
            data: list,
          };
        } catch (error) {
          if (error instanceof ForbiddenException || error instanceof NotFoundException) {
            throw error;
          }
          throw new ServiceUnavailableException('Unable to load batch students.');
        }
      }

      // 17. College-Wise Real Database Students (Filtered by Course/Batch, College or Institution)
      @UseGuards(JwtAuthGuard)
      @Get('students')
      async getStudents(
        @Req() req: any,
        @Query('courseId') courseId ?: string,
        @Query('courseCode') courseCode ?: string,
        @Query('collegeId') collegeId ?: string,
        @Query('collegeName') collegeName ?: string,
        @Query('batchId') batchId ?: string,
        @Query('search') search ?: string,
        @Query('page') page ?: string,
        @Query('limit') limit ?: string,
        @Query('cursor') cursor ?: string,
        @Query('studentType') studentType ?: string,
      ) {
        const userRole = (req.user?.role || '').toUpperCase();
        const allowedStudentsRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR'];
        if (!allowedStudentsRoles.includes(userRole)) {
          throw new ForbiddenException('Insufficient permissions to view students.');
        }
        const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'FINANCE', 'SALES', 'TUTOR'].includes(userRole);
        const trustedTenantId = req.user?.campusId || req.user?.tenantId;
        if (!isGlobalRole) {
          if (!trustedTenantId) {
            throw new ForbiddenException('Missing tenant context.');
          }
          collegeId = trustedTenantId;
        }
        const pg = this.parsePagination(page, limit, cursor);
        try {
          const where: any = {
            userType: 'STUDENT',
          };

          const conditions: any[] = [];
          const normalizedTypeQuery = (studentType || '').trim().toUpperCase();
          const effectiveStudentType =
            normalizedTypeQuery === 'RETAIL' || normalizedTypeQuery === 'INSTITUTION'
              ? normalizedTypeQuery
              : isGlobalRole && (collegeId || '').trim().toUpperCase() === 'RETAIL'
                ? 'RETAIL'
                : null;

          // Valid tenant ID / Code / Name filter
          if (collegeId && collegeId !== 'ALL' && collegeId.toUpperCase() !== 'RETAIL') {
            const matched = await this.prisma.institutions.findFirst({
              where: {
                OR: [
                  { id: collegeId },
                  { code: { equals: collegeId, mode: 'insensitive' } },
                  { name: { contains: collegeId, mode: 'insensitive' } },
                ],
              },
            });

            if (matched) {
              where.tenantId = matched.id;
            } else {
              where.tenantId = collegeId;
            }
          } else if (collegeName && collegeName !== 'ALL' && collegeName !== 'Affiliated Institution' && collegeName !== 'Affiliated Campus' && collegeName !== 'Campus') {
            const cleanWords = collegeName.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).filter((w) => w.length > 2);
            for (const word of cleanWords) {
              conditions.push({
                tenant: {
                  name: {
                    contains: word,
                    mode: 'insensitive',
                  },
                },
              });
            }
            if (conditions.length > 0) {
              where.OR = conditions;
            }
          }

          if (effectiveStudentType) {
            const [retailApprovalRows, retEnrollmentRows] = await Promise.all([
              typeof this.prisma.approvalRequests?.findMany === 'function'
                ? this.prisma.approvalRequests
                  .findMany({
                    where: { entityType: 'RETAIL_STUDENT', entityId: { not: null } },
                    select: { entityId: true },
                  })
                  .catch(() => [])
                : Promise.resolve([]),
              typeof this.prisma.studentBatchEnrollments?.findMany === 'function'
                ? this.prisma.studentBatchEnrollments
                  .findMany({
                    where: { enrollmentNumber: { startsWith: 'RET-' } },
                    select: { studentUserId: true },
                  })
                  .catch(() => [])
                : Promise.resolve([]),
            ]);

            const retailKnownIds = Array.from(
              new Set([
                ...retailApprovalRows.map((r: any) => r.entityId).filter(Boolean),
                ...retEnrollmentRows.map((e: any) => e.studentUserId).filter(Boolean),
              ]),
            );

            const retailFilterCondition = {
              OR: [
                ...(retailKnownIds.length > 0 ? [{ id: { in: retailKnownIds } }] : []),
                { studentProfile: { is: { studentCode: { startsWith: 'RET-' } } } },
                {
                  tenant: {
                    OR: [
                      { name: { contains: 'AiYpan', mode: 'insensitive' } },
                      { name: { contains: 'Retail', mode: 'insensitive' } },
                      { name: { contains: 'Individual', mode: 'insensitive' } },
                      { code: { contains: 'AIYPAN', mode: 'insensitive' } },
                      { code: { contains: 'RETAIL', mode: 'insensitive' } },
                    ],
                  },
                },
              ],
            };

            where.AND = [
              ...(where.AND || []),
              effectiveStudentType === 'RETAIL' ? retailFilterCondition : { NOT: retailFilterCondition },
            ];
          }

          if (batchId || courseId || courseCode) {
            let matchedCourseIds: string[] | undefined;
            if (courseCode) {
              const matchingCourses = await this.prisma.courses.findMany({
                where: { code: courseCode },
                select: { id: true },
              });
              matchedCourseIds = matchingCourses.map((c: any) => c.id);
              if (matchedCourseIds.length === 0) {
                return {
                  status: 'success',
                  total: 0,
                  page: pg.page,
                  limit: pg.limit,
                  hasMore: false,
                  nextCursor: null,
                  data: [],
                };
              }
            }

            const matchingBatches = await this.prisma.batches.findMany({
              where: {
                ...(batchId ? { id: batchId } : {}),
                ...(courseId ? { courseId } : {}),
                ...(matchedCourseIds ? { courseId: { in: matchedCourseIds } } : {}),
                ...(where.tenantId ? { tenantId: where.tenantId } : {}),
              },
              select: { id: true },
            });
            const verifiedBatchIds = matchingBatches.map((b: any) => b.id);
            if (verifiedBatchIds.length === 0) {
              return {
                status: 'success',
                total: 0,
                page: pg.page,
                limit: pg.limit,
                hasMore: false,
                nextCursor: null,
                data: [],
              };
            }

            const matchingEnrollments = await this.prisma.studentBatchEnrollments.findMany({
              where: {
                batchId: { in: verifiedBatchIds },
                status: 'ACTIVE',
                ...(where.tenantId ? { tenantId: where.tenantId } : {}),
              },
              select: { studentUserId: true },
            });
            const enrolledStudentIds = Array.from(new Set(matchingEnrollments.map((e: any) => e.studentUserId)));
            if (enrolledStudentIds.length === 0) {
              return {
                status: 'success',
                total: 0,
                page: pg.page,
                limit: pg.limit,
                hasMore: false,
                nextCursor: null,
                data: [],
              };
            }
            where.id = { in: enrolledStudentIds };
          }

          if (search && search.trim()) {
            const term = search.trim();
            where.AND = [
              ...(where.AND || []),
              {
                OR: [
                  { firstName: { contains: term, mode: 'insensitive' } },
                  { lastName: { contains: term, mode: 'insensitive' } },
                  { email: { contains: term, mode: 'insensitive' } },
                ],
              },
            ];
          }

          const [rawUsers, totalUsers] = await Promise.all([
            this.prisma.users.findMany({
              where,
              include: {
                tenant: true,
                studentProfile: true,
              },
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
              take: pg.limit + 1,
              skip: pg.skip,
              ...(pg.cursor ? { cursor: { id: pg.cursor } } : {}),
            }),
            this.prisma.users.count({ where }),
          ]);

          const hasMore = rawUsers.length > pg.limit;
          const users = hasMore ? rawUsers.slice(0, pg.limit) : rawUsers;
          const nextCursor = hasMore && users.length > 0 ? users[users.length - 1].id : null;

          if (!users || users.length === 0) {
            return {
              status: 'success',
              total: totalUsers,
              page: pg.page,
              limit: pg.limit,
              hasMore: false,
              nextCursor: null,
              data: [],
            };
          }

          const userIds = users.map((u: any) => u.id);
          const [enrollments, retailApprovals] = await Promise.all([
            this.prisma.studentBatchEnrollments.findMany({
              where: {
                studentUserId: { in: userIds },
                status: 'ACTIVE',
                ...(where.tenantId ? { tenantId: where.tenantId } : {}),
              },
              select: { studentUserId: true, batchId: true, tenantId: true, enrollmentNumber: true },
            }),
            typeof this.prisma.approvalRequests?.findMany === 'function'
              ? this.prisma.approvalRequests
                .findMany({
                  where: {
                    entityId: { in: userIds },
                    entityType: 'RETAIL_STUDENT',
                  },
                  select: { entityId: true, submittedPayload: true },
                })
                .catch(() => [])
              : Promise.resolve([]),
          ]);

          const retailApprovalMap = new Map<string, any>();
          retailApprovals.forEach((a: any) => {
            if (a?.entityId) {
              retailApprovalMap.set(a.entityId, a.submittedPayload || {});
            }
          });

          const batchIds = Array.from(new Set(enrollments.map((e: any) => e.batchId)));
          const batches = batchIds.length > 0
            ? await this.prisma.batches.findMany({
              where: {
                id: { in: batchIds },
                ...(where.tenantId ? { tenantId: where.tenantId } : {}),
              },
              select: { id: true, name: true, courseId: true, tenantId: true },
            })
            : [];

          const courseIds = Array.from(new Set(batches.map((b: any) => b.courseId).filter(Boolean)));
          const courses = courseIds.length > 0
            ? await this.prisma.courses.findMany({
              where: { id: { in: courseIds } },
              select: { id: true, name: true, code: true },
            })
            : [];

          const batchMap = new Map<string, any>(batches.map((b: any) => [b.id, b]));
          const courseMap = new Map<string, any>(courses.map((c: any) => [c.id, c]));
          const enrollmentsByUser = new Map<string, any[]>();
          enrollments.forEach((e: any) => {
            if (!batchMap.has(e.batchId)) return;
            const list = enrollmentsByUser.get(e.studentUserId) || [];
            list.push(e);
            enrollmentsByUser.set(e.studentUserId, list);
          });

          const mapped = users.map((u: any) => {
            const activeEnrollments = enrollmentsByUser.get(u.id) || [];
            const primaryEnrollment = activeEnrollments[0] || null;
            const matchedBatch = primaryEnrollment ? batchMap.get(primaryEnrollment.batchId) || null : null;
            const matchedCourse = matchedBatch?.courseId ? courseMap.get(matchedBatch.courseId) || null : null;

            const hasRetEnrollment = activeEnrollments.some((e: any) =>
              String(e?.enrollmentNumber || '').toUpperCase().startsWith('RET-'),
            );
            const hasRetStudentCode = String(u.studentProfile?.studentCode || '')
              .toUpperCase()
              .startsWith('RET-');
            const retailApprovalPayload = retailApprovalMap.get(u.id) || null;
            const hasRetailApproval = Boolean(retailApprovalPayload);
            const tenantNameLower = String(u.tenant?.name || '').toLowerCase();
            const tenantCodeLower = String(u.tenant?.code || '').toLowerCase();
            const isRetailTenant =
              !u.tenantId ||
              tenantNameLower.includes('aiypan') ||
              tenantNameLower.includes('retail') ||
              tenantNameLower.includes('individual') ||
              tenantCodeLower.includes('aiypan') ||
              tenantCodeLower.includes('retail') ||
              tenantCodeLower === 'ind' ||
              tenantCodeLower === 'individual';

            const isRetail = hasRetEnrollment || hasRetStudentCode || hasRetailApproval || isRetailTenant;
            const resolvedStudentType: 'RETAIL' | 'INSTITUTION' = isRetail ? 'RETAIL' : 'INSTITUTION';

            return {
              id: u.id,
              studentId: u.studentProfile?.studentCode || primaryEnrollment?.enrollmentNumber || null,
              enrollmentNumber: primaryEnrollment?.enrollmentNumber || null,
              isRetail,
              studentType: resolvedStudentType,
              name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email,
              firstName: u.firstName || '',
              lastName: u.lastName || '',
              email: u.email,
              mobile: u.phone || null,
              avatarUrl: null,
              collegeId: u.tenantId || null,
              collegeName: u.tenant?.name || null,
              departmentId: null,
              departmentName: null,
              programId: matchedCourse?.id || retailApprovalPayload?.courseId || null,
              programName: matchedCourse?.name || retailApprovalPayload?.courseName || retailApprovalPayload?.language || null,
              batchId: matchedBatch?.id || retailApprovalPayload?.batchId || null,
              batchName: matchedBatch?.name || retailApprovalPayload?.batchName || null,
              semesterNumber: null,
              gender: null,
              admissionYear: null,
              academicYear: null,
              status: u.status || null,
              attendancePercentage: null,
              enrolledCoursesCount: activeEnrollments.length,
              completedAssessmentsCount: null,
              activeDoubtsCount: null,
              createdDate: u.createdAt?.toISOString() || null,
              credentialsDelivered: null,
            };
          });

          return {
            status: 'success',
            total: totalUsers,
            page: pg.page,
            limit: pg.limit,
            hasMore,
            nextCursor,
            data: mapped,
          };
        } catch (error) {
          if (error instanceof ForbiddenException || error instanceof NotFoundException) {
            throw error;
          }
          throw new ServiceUnavailableException('Unable to load students.');
        }
      }



      @UseGuards(JwtAuthGuard)
      @Get('attendance')
      async getAttendance(@Req() req: any) {
        const userRole = (req.user?.role || '').toUpperCase();
        const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
        if (!allowedRoles.includes(userRole)) {
          throw new ForbiddenException('Insufficient permissions to view attendance.');
        }
        const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
        const trustedTenantId = req.user?.campusId || req.user?.tenantId;
        const isStudent = userRole === 'STUDENT';
        if (!isGlobalRole && !isStudent && !trustedTenantId) {
          throw new ForbiddenException('Missing tenant context.');
        }
        if (isStudent && !req.user?.sub) {
          throw new ForbiddenException('Missing student identity.');
        }
        const records: any[] = [];





        const dbWhere: any = isStudent
          ? { studentUserId: req.user.sub }
          : isGlobalRole
            ? {}
            : { liveClass: { batch: { tenantId: trustedTenantId } } };

        try {
          const dbAtt: any[] = await (this.prisma as any).attendanceSessions.findMany({
            where: dbWhere,
            include: { liveClass: { include: { batch: true } } },
            orderBy: { createdAt: 'desc' },
          });
          const studentIds = dbAtt.map((a) => a.studentUserId).filter(Boolean);
          const users = studentIds.length > 0
            ? await this.prisma.users.findMany({ where: { id: { in: studentIds } }, select: { id: true, firstName: true, lastName: true, email: true } })
            : [];
          const userMap = new Map<string, any>(users.map((u: any) => [u.id, u]));
          dbAtt.forEach((a: any) => {
            if (!records.some((r) => r.classId === a.liveClassId && r.studentId === a.studentUserId)) {
              const u = userMap.get(a.studentUserId);
              records.push({
                id: a.id,
                classId: a.liveClassId,
                studentId: a.studentUserId,
                studentName: u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : 'Student',
                studentRollNo: u?.email || a.studentUserId,
                batchName: a.liveClass?.batch?.name || '',
                status: a.attendanceStatus || 'PRESENT',
                stayMins: a.watchDurationMins || 1,
                durationMins: a.watchDurationMins || 1,
                date: a.createdAt?.toISOString?.() || new Date().toISOString(),
              });
            }
          });
        } catch { }
        return { status: 'success', total: records.length, data: records };
      }

      @UseGuards(JwtAuthGuard)
      @Post('attendance')
      async saveAttendance(@Req() req: any, @Body() payload: any) {
        const tenantId = await this.resolveTenantForWrite(
          req,
          payload?.institutionId || payload?.tenantId,
          ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR'],
        );
        const entries = Array.isArray(payload?.records) ? payload.records : [payload];
        if (entries.length === 0) {
          throw new BadRequestException('At least one attendance record is required.');
        }

        const validStatuses = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'];
        const prepared: Array<{
          liveClassId: string;
          studentUserId: string;
          batchId: string;
          attendanceStatus: any;
          watchDurationMins: number;
        }> = [];

        for (const rec of entries) {
          const studentUserId = rec?.studentUserId || rec?.studentId;
          const liveClassId = rec?.liveClassId || rec?.classId;
          const status = String(rec?.status || 'PRESENT').toUpperCase();

          if (!studentUserId || !liveClassId) {
            throw new BadRequestException('studentId and classId (liveClassId) are required.');
          }
          if (!validStatuses.includes(status)) {
            throw new BadRequestException(`Invalid attendance status: ${status}`);
          }

          const [student, liveClass] = await Promise.all([
            this.prisma.users.findUnique({ where: { id: studentUserId }, select: { id: true, tenantId: true } }),
            this.prisma.liveClasses.findUnique({
              where: { id: liveClassId },
              include: { batch: { select: { id: true, tenantId: true } } },
            }),
          ]);

          if (!student) {
            throw new NotFoundException(`Student ${studentUserId} not found.`);
          }
          if (student.tenantId && student.tenantId !== tenantId) {
            throw new ForbiddenException('Cannot record attendance for a student from another tenant.');
          }
          if (!liveClass || !liveClass.batch) {
            throw new NotFoundException(`Live class ${liveClassId} not found.`);
          }
          if (liveClass.batch.tenantId && liveClass.batch.tenantId !== tenantId) {
            throw new ForbiddenException('Cannot record attendance for a batch from another tenant.');
          }

          prepared.push({
            liveClassId,
            studentUserId,
            batchId: liveClass.batch.id,
            attendanceStatus: status,
            watchDurationMins: Number(rec?.stayMins || rec?.durationMins || 0),
          });
        }

        const saved = await this.prisma.$transaction(
          prepared.map((item) =>
            (this.prisma as any).attendanceSessions.upsert({
              where: {
                liveClassId_studentUserId: {
                  liveClassId: item.liveClassId,
                  studentUserId: item.studentUserId,
                },
              },
              update: {
                attendanceStatus: item.attendanceStatus,
                watchDurationMins: item.watchDurationMins,
              },
              create: {
                tenantId,
                liveClassId: item.liveClassId,
                studentUserId: item.studentUserId,
                batchId: item.batchId,
                attendanceStatus: item.attendanceStatus,
                watchDurationMins: item.watchDurationMins,
              },
            }),
          ),
        );

        return { status: 'success', message: 'Attendance saved', total: saved.length, data: saved };
      }

  // ── CAREER PORTAL ENDPOINTS (PostgreSQL Persisted) ──
  private static careerTablesReady = false;
  private async ensureCareerTables() {
    if (PortalsDataController.careerTablesReady) return;
    try {
      await this.prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS career_webinars (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          speaker TEXT,
          course_name TEXT,
          date TEXT,
          duration TEXT,
          mode TEXT,
          status TEXT,
          meeting_url TEXT,
          video_data_url TEXT,
          video_file_name TEXT,
          tags JSONB DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await this.prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS career_resumes (
          id TEXT PRIMARY KEY,
          student_id TEXT UNIQUE NOT NULL,
          student_name TEXT,
          file_name TEXT,
          file_size INT,
          file_data_url TEXT,
          target_role TEXT,
          ai_review TEXT,
          uploaded_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await this.prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS career_applications (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          job_id TEXT,
          title TEXT,
          company TEXT,
          source TEXT,
          url TEXT,
          status TEXT DEFAULT 'APPLIED',
          applied_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      PortalsDataController.careerTablesReady = true;
    } catch { }
  }

  @UseGuards(JwtAuthGuard)
  @Get('career/jobs')
  async getCareerJobs(@Req() req: any, @Query('q') q?: string, @Query('category') category?: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view career jobs.');
    }
    const jobs: any[] = [];
    try {
      const remotiveRes = await fetch('https://remotive.com/api/remote-jobs?limit=20');
      if (remotiveRes.ok) {
        const remJson: any = await remotiveRes.json();
        (remJson?.jobs || []).forEach((j: any) => {
          jobs.push({
            id: `rem-${j.id}`,
            title: j.title,
            company: j.company_name,
            location: j.candidate_required_location || 'Remote',
            type: j.job_type || 'Full-time',
            salary: j.salary || 'Competitive',
            category: j.category || 'Global Remote',
            url: j.url,
            source: 'Remotive',
            postedAt: j.publication_date,
            tags: j.tags || [],
          });
        });
      }
    } catch { }

    try {
      const arbeitRes = await fetch('https://www.arbeitnow.com/api/job-board-api');
      if (arbeitRes.ok) {
        const arbJson: any = await arbeitRes.json();
        (arbJson?.data || []).slice(0, 15).forEach((j: any, idx: number) => {
          jobs.push({
            id: `arb-${j.slug || idx}`,
            title: j.title,
            company: j.company_name,
            location: j.location || (j.remote ? 'Remote (Europe/Global)' : 'On-site'),
            type: j.remote ? 'Remote' : 'Full-time',
            salary: 'Competitive',
            category: (j.tags && j.tags[0]) || 'International',
            url: j.url,
            source: 'Arbeitnow',
            postedAt: j.created_at ? new Date(j.created_at * 1000).toISOString() : new Date().toISOString(),
            tags: j.tags || [],
          });
        });
      }
    } catch { }

    // Optional Adzuna API integration if ADZUNA_APP_ID & ADZUNA_API_KEY are configured
    const adzunaId = process.env.ADZUNA_APP_ID;
    const adzunaKey = process.env.ADZUNA_API_KEY;
    if (adzunaId && adzunaKey) {
      try {
        const query = encodeURIComponent(q || 'language translator');
        const adzRes = await fetch(
          `https://api.adzuna.com/v1/api/jobs/in/search/1?app_id=${adzunaId}&app_key=${adzunaKey}&results_per_page=15&what=${query}`,
        );
        if (adzRes.ok) {
          const adzJson: any = await adzRes.json();
          (adzJson?.results || []).forEach((j: any) => {
            jobs.unshift({
              id: `adz-${j.id}`,
              title: j.title,
              company: j.company?.display_name || 'Partner Company',
              location: j.location?.display_name || 'India',
              type: j.contract_time || 'Full-time',
              salary: j.salary_min ? `₹${Math.round(j.salary_min).toLocaleString()}+` : 'Competitive',
              category: j.category?.label || 'India Jobs',
              url: j.redirect_url,
              source: 'Adzuna',
              postedAt: j.created,
              tags: ['India', 'Verified'],
            });
          });
        }
      } catch { }
    }

    let filtered = jobs;
    if (q && q.trim()) {
      const needle = q.trim().toLowerCase();
      filtered = filtered.filter(
        (j) =>
          j.title?.toLowerCase().includes(needle) ||
          j.company?.toLowerCase().includes(needle) ||
          j.location?.toLowerCase().includes(needle) ||
          (j.tags || []).some((t: string) => t.toLowerCase().includes(needle)),
      );
    }
    if (category && category !== 'ALL') {
      const cat = category.toLowerCase();
      filtered = filtered.filter(
        (j) => j.category?.toLowerCase().includes(cat) || j.type?.toLowerCase().includes(cat),
      );
    }

    return { status: 'success', total: filtered.length, data: filtered };
  }

  @UseGuards(JwtAuthGuard)
  @Get('career/webinars')
  async getCareerWebinars(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN', 'TUTOR', 'STUDENT'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view career webinars.');
    }
    await this.ensureCareerTables();
    try {
      const rows: any[] = await this.prisma.$queryRawUnsafe(
        `SELECT id, title, speaker, course_name AS "courseName", date, duration, mode, status, meeting_url AS "meetingUrl", video_data_url AS "videoDataUrl", video_file_name AS "videoFileName", tags FROM career_webinars ORDER BY created_at DESC`,
      );
      return { status: 'success', total: rows.length, data: rows };
    } catch {
      throw new ServiceUnavailableException('Unable to load career webinars.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('career/webinars')
  async createCareerWebinar(@Req() req: any, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to create career webinars.');
    }
    const title = String(payload?.title || '').trim();
    const speaker = String(payload?.speaker || '').trim();
    if (!title || !speaker) {
      throw new BadRequestException('Webinar title and speaker are required.');
    }
    await this.ensureCareerTables();
    const mode = payload?.mode === 'RECORDED_FREE' ? 'RECORDED_FREE' : 'LIVE_FREE';
    const webinar = {
      id: `web-${Date.now()}`,
      title,
      speaker,
      courseName: payload?.courseName ? String(payload.courseName).trim() : 'All Courses',
      date: payload?.date || new Date().toISOString(),
      duration: payload?.duration ? String(payload.duration).trim() : null,
      mode,
      status: mode === 'RECORDED_FREE' ? 'RECORDED' : 'UPCOMING',
      meetingUrl: payload?.meetingUrl || '',
      videoDataUrl: payload?.videoDataUrl || '',
      videoFileName: payload?.videoFileName || '',
      tags: Array.isArray(payload?.tags) && payload.tags.length > 0 ? payload.tags : ['Free Upskill', payload?.courseName || 'Career'],
    };
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO career_webinars (id, title, speaker, course_name, date, duration, mode, status, meeting_url, video_data_url, video_file_name, tags)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
      webinar.id,
      webinar.title,
      webinar.speaker,
      webinar.courseName,
      webinar.date,
      webinar.duration,
      webinar.mode,
      webinar.status,
      webinar.meetingUrl,
      webinar.videoDataUrl,
      webinar.videoFileName,
      JSON.stringify(webinar.tags),
    );
    return { status: 'success', data: webinar };
  }

  @UseGuards(JwtAuthGuard)
  @Post('career/webinars/:id/delete')
  async deleteCareerWebinar(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to delete career webinars.');
    }
    await this.ensureCareerTables();
    await this.prisma.$executeRawUnsafe(`DELETE FROM career_webinars WHERE id = $1`, id);
    return { status: 'success', message: 'Webinar deleted' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('career/resumes')
  async getAllCareerResumes(@Req() req: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view all career resumes.');
    }
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'TUTOR' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    await this.ensureCareerTables();
    try {
      const rows: any[] = await this.prisma.$queryRawUnsafe(
        `SELECT id, student_id AS "studentId", student_name AS "studentName", file_name AS "fileName", file_size AS "fileSize", file_data_url AS "fileDataUrl", target_role AS "targetRole", ai_review AS "aiReview", uploaded_at AS "uploadedAt" FROM career_resumes ORDER BY uploaded_at DESC`,
      );
      if (!isGlobalRole) {
        const tenantStudents = await this.prisma.users.findMany({
          where: { tenantId: jwtTenantId, userType: 'STUDENT' },
          select: { id: true },
        });
        const allowedIds = new Set(tenantStudents.map((s: any) => s.id));
        const filtered = rows.filter((r: any) => allowedIds.has(r.studentId));
        return { status: 'success', total: filtered.length, data: filtered };
      }
      return { status: 'success', total: rows.length, data: rows };
    } catch {
      throw new ServiceUnavailableException('Unable to load career resumes.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get('career/resume')
  async getCareerResume(@Req() req: any, @Query('studentId') studentId?: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['STUDENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view career resume.');
    }
    if (userRole === 'STUDENT' && !req.user?.sub) {
      throw new ForbiddenException('Missing student identity.');
    }
    const key = userRole === 'STUDENT' ? req.user.sub : (studentId || req.user?.sub);
    if (!key) {
      throw new BadRequestException('studentId is required.');
    }

    await this.ensureCareerTables();
    try {
      const rows: any[] = await this.prisma.$queryRawUnsafe(
        `SELECT id, student_id AS "studentId", student_name AS "studentName", file_name AS "fileName", file_size AS "fileSize", file_data_url AS "fileDataUrl", target_role AS "targetRole", ai_review AS "aiReview", uploaded_at AS "uploadedAt" FROM career_resumes WHERE student_id = $1 LIMIT 1`,
        key,
      );
      return { status: 'success', data: rows[0] || null };
    } catch {
      throw new ServiceUnavailableException('Unable to load career resume.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('career/resume')
  async uploadCareerResume(@Req() req: any, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['STUDENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to upload career resume.');
    }
    if (userRole === 'STUDENT') {
      if (!req.user?.sub) throw new ForbiddenException('Missing student identity.');
      payload = { ...payload, studentId: req.user.sub };
    }
    const key = userRole === 'STUDENT' ? req.user.sub : (payload?.studentId || req.user?.sub);
    if (!key) {
      throw new BadRequestException('studentId is required.');
    }
    let aiReview = 'Resume uploaded successfully! Add quantifiable achievements and language proficiency levels (e.g., DELF A2 / JLPT N5) to boost ATS match.';
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey && payload?.summaryText) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${geminiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `Give a brief 2-sentence ATS resume tip for a student with this profile: ${String(payload.summaryText).slice(0, 500)}` }] }],
            }),
          },
        );
        if (res.ok) {
          const j: any = await res.json();
          const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt) aiReview = txt.trim();
        }
      } catch { }
    }

    const fileName = String(payload?.fileName || '').trim();
    const fileDataUrl = String(payload?.fileDataUrl || '').trim();
    if (!fileName || !fileDataUrl) {
      throw new BadRequestException('fileName and fileDataUrl are required.');
    }
    const record = {
      id: `res-${Date.now()}`,
      studentId: key,
      studentName: payload?.studentName ? String(payload.studentName).trim() : null,
      fileName,
      fileSize: Number(payload?.fileSize) || 0,
      fileDataUrl,
      targetRole: payload?.targetRole ? String(payload.targetRole).trim() : null,
      uploadedAt: new Date().toISOString(),
      aiReview,
    };
    await this.ensureCareerTables();
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO career_resumes (id, student_id, student_name, file_name, file_size, file_data_url, target_role, ai_review, uploaded_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (student_id) DO UPDATE SET
         file_name = EXCLUDED.file_name,
         file_size = EXCLUDED.file_size,
         file_data_url = EXCLUDED.file_data_url,
         target_role = EXCLUDED.target_role,
         ai_review = EXCLUDED.ai_review,
         uploaded_at = NOW()`,
      record.id,
      record.studentId,
      record.studentName,
      record.fileName,
      Number(record.fileSize || 0),
      record.fileDataUrl,
      record.targetRole,
      record.aiReview,
    );
    return { status: 'success', data: record };
  }

  @UseGuards(JwtAuthGuard)
  @Get('career/applications')
  async getCareerApplications(@Req() req: any, @Query('studentId') studentId?: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['STUDENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to view career applications.');
    }
    if (userRole === 'STUDENT' && !req.user?.sub) {
      throw new ForbiddenException('Missing student identity.');
    }
    const effectiveStudentId = userRole === 'STUDENT' ? req.user.sub : studentId;

    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && userRole !== 'STUDENT' && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    await this.ensureCareerTables();
    try {
      if (effectiveStudentId && !isGlobalRole && userRole !== 'STUDENT') {
        const stu = await this.prisma.users.findUnique({
          where: { id: effectiveStudentId },
          select: { id: true, tenantId: true },
        });
        if (stu && stu.tenantId !== jwtTenantId) {
          throw new ForbiddenException('Cannot view career applications for another tenant.');
        }
      }
      const rows: any[] = effectiveStudentId
        ? await this.prisma.$queryRawUnsafe(
          `SELECT id, student_id AS "studentId", job_id AS "jobId", title, company, source, url, status, applied_at AS "appliedAt" FROM career_applications WHERE student_id = $1 ORDER BY applied_at DESC`,
          effectiveStudentId,
        )
        : await this.prisma.$queryRawUnsafe(
          `SELECT id, student_id AS "studentId", job_id AS "jobId", title, company, source, url, status, applied_at AS "appliedAt" FROM career_applications ORDER BY applied_at DESC`,
        );
      if (!effectiveStudentId && !isGlobalRole) {
        const tenantStudents = await this.prisma.users.findMany({
          where: { tenantId: jwtTenantId, userType: 'STUDENT' },
          select: { id: true },
        });
        const allowedIds = new Set(tenantStudents.map((s: any) => s.id));
        const filtered = rows.filter((r: any) => allowedIds.has(r.studentId));
        return { status: 'success', total: filtered.length, data: filtered };
      }
      return { status: 'success', total: rows.length, data: rows };
    } catch (e: any) {
      if (e instanceof ForbiddenException) throw e;
      throw new ServiceUnavailableException('Unable to load career applications.');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('career/apply')
  async applyCareerJob(@Req() req: any, @Body() payload: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['STUDENT', 'SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to apply for career jobs.');
    }
    if (userRole === 'STUDENT' && !req.user?.sub) {
      throw new ForbiddenException('Missing student identity.');
    }
    const effectiveStudentId = userRole === 'STUDENT' ? req.user.sub : (payload?.studentId || req.user?.sub);
    if (!effectiveStudentId) {
      throw new BadRequestException('studentId is required.');
    }

    const title = String(payload?.title || '').trim();
    const company = String(payload?.company || '').trim();
    if (!title || !company) {
      throw new BadRequestException('Job title and company are required.');
    }
    await this.ensureCareerTables();
    const app = {
      id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      studentId: effectiveStudentId,
      jobId: payload?.jobId || '',
      title,
      company,
      source: payload?.source || 'DIRECT',
      url: payload?.url || '',
      status: 'APPLIED',
      appliedAt: new Date().toISOString(),
    };
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO career_applications (id, student_id, job_id, title, company, source, url, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      app.id,
      app.studentId,
      app.jobId,
      app.title,
      app.company,
      app.source,
      app.url,
      app.status,
    );
    return { status: 'success', data: app };
  }

  // 16. Secure Curriculum Material Signed Upload & Download (Supabase Storage + Resources/ResourceFiles)
  @UseGuards(JwtAuthGuard)
  @Post('materials/signed-upload')
  async createMaterialSignedUpload(@Req() req: any, @Body() body: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to upload materials.');
    }

    const { courseId, fileName, mimeType, fileSizeBytes, title, resourceType } = body || {};
    if (!courseId || !fileName || !mimeType || !fileSizeBytes) {
      throw new BadRequestException('courseId, fileName, mimeType, and fileSizeBytes are required.');
    }

    const cleanMime = String(mimeType).toLowerCase().trim();
    if (cleanMime.includes('svg')) {
      throw new BadRequestException('SVG uploads are not permitted.');
    }

    const allowedMimes = [
      'application/pdf',
      'video/mp4',
      'video/webm',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'image/png',
      'image/jpeg',
    ];
    if (!allowedMimes.includes(cleanMime)) {
      throw new BadRequestException(`Unsupported MIME type: ${cleanMime}`);
    }

    const isVideo = cleanMime.startsWith('video/');
    const maxBytes = isVideo ? 100 * 1024 * 1024 : 25 * 1024 * 1024;
    const sizeNum = Number(fileSizeBytes);
    if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > maxBytes) {
      throw new BadRequestException(`fileSizeBytes must be between 1 byte and ${isVideo ? '100MB' : '25MB'}.`);
    }

    const course = await this.prisma.courses.findUnique({ where: { id: courseId } });
    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const trustedTenantId = req.user?.campusId || req.user?.tenantId || course.tenantId || 'global';
    if (!isGlobalRole && course.tenantId && course.tenantId !== trustedTenantId) {
      throw new ForbiddenException('Cannot upload materials for another tenant course.');
    }

    const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      throw new ServiceUnavailableException('Supabase Storage is not configured on the server.');
    }

    const bucket = process.env.SUPABASE_MATERIALS_BUCKET || 'recordings';
    const safeName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${trustedTenantId}/${courseId}/${randomUUID()}-${safeName}`;

    const signRes = await fetch(`${supabaseUrl}/storage/v1/object/upload/sign/${bucket}/${storagePath}`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    if (!signRes.ok) {
      throw new ServiceUnavailableException('Failed to generate Supabase signed upload URL.');
    }

    const signData: any = await signRes.json();
    const resourceCode = `RES-${randomUUID().slice(0, 8).toUpperCase()}`;
    const created = await this.prisma.resources.create({
      data: {
        tenantId: trustedTenantId,
        languageId: course.languageId,
        courseId: course.id,
        code: resourceCode,
        title: title || fileName,
        resourceType: resourceType || 'PDF',
        isPublic: false,
        status: 'PENDING',
        files: {
          create: {
            r2Key: storagePath,
            fileName: safeName,
            fileSizeBytes: BigInt(Math.floor(sizeNum)),
            mimeType: cleanMime,
          },
        },
      },
      include: { files: true },
    });

    return {
      status: 'success',
      resourceId: created.id,
      storagePath,
      signedUploadUrl: signData?.url ? `${supabaseUrl}/storage/v1${signData.url}` : null,
      expiresIn: 900,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('materials/:id/confirm-upload')
  async confirmMaterialUpload(@Req() req: any, @Param('id') id: string) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'COLLEGE_ADMIN', 'SCHOOL_ADMIN'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to confirm material upload.');
    }

    const resource = await this.prisma.resources.findUnique({
      where: { id },
      include: { files: true },
    });
    if (!resource || !resource.files || resource.files.length === 0) {
      throw new NotFoundException('Material not found.');
    }

    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const trustedTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && !trustedTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }
    if (!isGlobalRole && resource.tenantId && resource.tenantId !== trustedTenantId) {
      throw new ForbiddenException('Cannot confirm material for another tenant.');
    }

    if (resource.status === 'UPLOADED') {
      return { status: 'success', resourceId: resource.id, uploadStatus: 'UPLOADED', alreadyConfirmed: true };
    }

    const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      throw new ServiceUnavailableException('Supabase Storage is not configured on the server.');
    }

    const bucket = process.env.SUPABASE_MATERIALS_BUCKET || 'recordings';
    const fileMeta = resource.files[0];
    const objRes = await fetch(`${supabaseUrl}/storage/v1/object/${bucket}/${fileMeta.r2Key}`, {
      method: 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Range: 'bytes=0-15',
      },
    });

    if (!objRes.ok && objRes.status !== 206) {
      await this.prisma.resources.update({ where: { id: resource.id }, data: { status: 'FAILED' } });
      throw new BadRequestException('Uploaded object not found in storage.');
    }

    const bytes = new Uint8Array(await objRes.arrayBuffer());
    const mime = fileMeta.mimeType.toLowerCase();
    const matchesMagic = (() => {
      if (bytes.length < 4) return false;
      if (mime === 'application/pdf') return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
      if (mime === 'image/png') return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      if (mime === 'audio/wav') return bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
      if (mime === 'audio/mpeg' || mime === 'audio/mp3') {
        return (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
      }
      if (mime === 'video/mp4') return bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
      if (mime === 'video/webm') return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
      return false;
    })();

    if (!matchesMagic) {
      await this.prisma.resources.update({ where: { id: resource.id }, data: { status: 'FAILED' } });
      throw new BadRequestException('File signature does not match declared MIME type.');
    }

    await this.prisma.resources.update({ where: { id: resource.id }, data: { status: 'UPLOADED' } });
    return { status: 'success', resourceId: resource.id, uploadStatus: 'UPLOADED' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('materials/:id/signed-url')
  async getMaterialSignedUrl(@Req() req: any, @Param('id') id: string) {
    const resource = await this.prisma.resources.findUnique({
      where: { id },
      include: { files: true },
    });

    if (!resource || !resource.files || resource.files.length === 0) {
      throw new NotFoundException('Material not found.');
    }

    const userRole = (req.user?.role || '').toUpperCase();
    const isGlobalRole = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER'].includes(userRole);
    const isCampusAdmin = ['COLLEGE_ADMIN', 'SCHOOL_ADMIN'].includes(userRole);
    const trustedTenantId = req.user?.campusId || req.user?.tenantId;

    if (!isGlobalRole && !isCampusAdmin && userRole !== 'STUDENT') {
      throw new ForbiddenException('Access denied for this role.');
    }
    if (!isGlobalRole && !trustedTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }
    if (!isGlobalRole && resource.tenantId && resource.tenantId !== trustedTenantId) {
      throw new ForbiddenException('Access denied for this tenant resource.');
    }

    if (userRole === 'STUDENT') {
      if (resource.status !== 'UPLOADED' && resource.status !== 'PUBLISHED') {
        throw new ForbiddenException('Material is not yet published for student access.');
      }
      if (!resource.courseId || !req.user?.sub) {
        throw new ForbiddenException('Student enrollment cannot be verified for this resource.');
      }
      const enrollment = await this.prisma.studentBatchEnrollments.findFirst({
        where: {
          studentUserId: req.user.sub,
          status: 'ACTIVE',
          validityExpiresAt: { gte: new Date() },
          batch: { courseId: resource.courseId },
        },
      });
      if (!enrollment) {
        throw new ForbiddenException('You are not actively enrolled in this course.');
      }
    }

    const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      throw new ServiceUnavailableException('Supabase Storage is not configured on the server.');
    }

    const bucket = process.env.SUPABASE_MATERIALS_BUCKET || 'recordings';
    const objectPath = resource.files[0].r2Key;
    const signRes = await fetch(`${supabaseUrl}/storage/v1/object/sign/${bucket}/${objectPath}`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: 900 }),
    });

    if (!signRes.ok) {
      throw new ServiceUnavailableException('Failed to generate Supabase signed download URL.');
    }

    const signData: any = await signRes.json();
    return {
      status: 'success',
      resourceId: resource.id,
      signedUrl: signData?.signedURL ? `${supabaseUrl}/storage/v1${signData.signedURL}` : null,
      expiresIn: 900,
    };
  }

  private resolveTtsVoiceAndLanguage(language?: string, voice?: string): { voice: string; language: string } {
    const languageVoiceMap: Record<string, string> = {
      english: 'en-IN-PrabhatNeural',
      en: 'en-IN-PrabhatNeural',
      french: 'fr-FR-HenriNeural',
      fr: 'fr-FR-HenriNeural',
      german: 'de-DE-ConradNeural',
      de: 'de-DE-ConradNeural',
      spanish: 'es-ES-AlvaroNeural',
      es: 'es-ES-AlvaroNeural',
      japanese: 'ja-JP-KeitaNeural',
      ja: 'ja-JP-KeitaNeural',
      korean: 'ko-KR-InJoonNeural',
      ko: 'ko-KR-InJoonNeural',
    };
    const langKey = String(language || '').trim().toLowerCase();
    const selectedVoice = String(voice || '').trim() || languageVoiceMap[langKey] || 'en-IN-PrabhatNeural';
    return {
      voice: selectedVoice,
      language: langKey || 'en',
    };
  }

  private splitTtsTextIntoChunks(text: string, maxChunkLength = 2500): string[] {
    const normalized = String(text || '').trim();
    if (!normalized) return [];
    if (normalized.length <= maxChunkLength) return [normalized];

    const chunks: string[] = [];
    let remaining = normalized;

    while (remaining.length > 0) {
      if (remaining.length <= maxChunkLength) {
        chunks.push(remaining);
        break;
      }

      const candidate = remaining.slice(0, maxChunkLength);
      let splitIdx = -1;

      // Prefer sentence boundaries
      const sentenceMatches = [...candidate.matchAll(/[.!?。！？]+(?:\s|$)/g)];
      if (sentenceMatches.length > 0) {
        const last = sentenceMatches[sentenceMatches.length - 1];
        if (last.index !== undefined && last.index + last[0].length > 0) {
          splitIdx = last.index + last[0].length;
        }
      }

      // Fall back to newline boundary
      if (splitIdx <= 0) {
        const nlIdx = candidate.lastIndexOf('\n');
        if (nlIdx > 0) splitIdx = nlIdx + 1;
      }

      // Fall back to word boundary
      if (splitIdx <= 0) {
        const spaceIdx = candidate.lastIndexOf(' ');
        if (spaceIdx > 0) splitIdx = spaceIdx + 1;
      }

      // Hard split if no boundary exists
      if (splitIdx <= 0) {
        splitIdx = maxChunkLength;
      }

      const chunk = remaining.slice(0, splitIdx).trim();
      if (chunk) chunks.push(chunk);
      remaining = remaining.slice(splitIdx).trim();
    }

    return chunks;
  }

  private sanitizeTextForSsml(chunk: string): string {
    return chunk
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .trim();
  }

  private async synthesizeChunkOnce(
    MsEdgeTTS: any,
    OUTPUT_FORMAT: any,
    selectedVoice: string,
    safeChunk: string,
    idleTimeoutMs = 15000,
    maxTotalMs = 45000,
  ): Promise<Buffer> {
    const tts = new MsEdgeTTS();
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;
    let activeStream: any = null;

    try {
      return await new Promise<Buffer>((resolve, reject) => {
        const parts: Buffer[] = [];
        let settled = false;

        const clearTimers = () => {
          if (idleTimer) {
            clearTimeout(idleTimer);
            idleTimer = null;
          }
          if (hardTimer) {
            clearTimeout(hardTimer);
            hardTimer = null;
          }
        };

        const finish = (err?: Error) => {
          if (settled) return;
          settled = true;
          clearTimers();
          if (err) {
            try {
              if (activeStream && typeof activeStream.destroy === 'function') {
                activeStream.destroy();
              }
            } catch {
              // ignore stream destroy errors
            }
            reject(err);
          } else {
            resolve(Buffer.concat(parts));
          }
        };

        const resetIdleTimer = () => {
          if (settled) return;
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(
            () => finish(new Error('TTS synthesis timed out for chunk')),
            idleTimeoutMs,
          );
        };

        hardTimer = setTimeout(
          () => finish(new Error('TTS synthesis timed out for chunk (max duration exceeded)')),
          maxTotalMs,
        );
        resetIdleTimer();

        (async () => {
          await tts.setMetadata(selectedVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
          if (settled) return;
          resetIdleTimer();

          const { audioStream } = tts.toStream(safeChunk, { rate: '-12%' });
          activeStream = audioStream;
          if (settled) {
            if (typeof audioStream?.destroy === 'function') audioStream.destroy();
            return;
          }

          audioStream.on('data', (part: Buffer) => {
            resetIdleTimer();
            parts.push(Buffer.isBuffer(part) ? part : Buffer.from(part));
          });
          audioStream.on('end', () => finish());
          audioStream.on('close', () => {
            if (parts.length > 0) finish();
            else finish(new Error('Stream closed before receiving audio data'));
          });
          audioStream.on('error', (err: Error) => finish(err));
        })().catch((err: unknown) => {
          finish(err instanceof Error ? err : new Error(String(err)));
        });
      });
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      if (hardTimer) clearTimeout(hardTimer);
      try {
        if (typeof tts.close === 'function') tts.close();
      } catch {
        // ignore close errors
      }
    }
  }

  private async synthesizeChunkWithTimeout(
    MsEdgeTTS: any,
    OUTPUT_FORMAT: any,
    selectedVoice: string,
    rawChunk: string,
    idleTimeoutMs = 15000,
    maxTotalMs = 45000,
  ): Promise<Buffer> {
    // Skip chunks that have no speakable letters or digits (Edge TTS can close stream on symbol-only input)
    if (!/\p{L}|\p{N}/u.test(rawChunk)) {
      return Buffer.alloc(0);
    }

    const safeChunk = this.sanitizeTextForSsml(rawChunk);
    if (!safeChunk || !/\p{L}|\p{N}/u.test(safeChunk)) return Buffer.alloc(0);

    const alnumCount = rawChunk.replace(/[^\p{L}\p{N}]/gu, '').length;
    const isTinyFragment = alnumCount <= 3 && rawChunk.trim().length <= 16;

    const attempt = async (): Promise<Buffer> => {
      const buf = await this.synthesizeChunkOnce(
        MsEdgeTTS,
        OUTPUT_FORMAT,
        selectedVoice,
        safeChunk,
        idleTimeoutMs,
        maxTotalMs,
      );
      if (buf.length === 0) {
        throw new Error('Stream closed with 0 bytes of audio');
      }
      return buf;
    };

    try {
      return await attempt();
    } catch (firstErr) {
      // Retry once on transient Edge TTS WebSocket close/timeout or 0-byte response
      try {
        return await attempt();
      } catch (retryErr) {
        const msg = retryErr instanceof Error ? retryErr.message : String(firstErr);
        if (isTinyFragment && /stream closed|0 bytes|empty/i.test(msg)) {
          return Buffer.alloc(0);
        }
        throw new ServiceUnavailableException(`Audio synthesis failed: ${msg}`);
      }
    }
  }

  private async synthesizeTextToMp3AndUpload(
    text: string,
    options?: { language?: string; voice?: string },
  ): Promise<{ audioUrl: string; url: string; fileName: string; voice: string; language: string; characterCount: number }> {
    const { voice: selectedVoice, language: resolvedLanguage } = this.resolveTtsVoiceAndLanguage(
      options?.language,
      options?.voice,
    );
    const trimmedText = String(text || '').trim();
    const chunks = this.splitTtsTextIntoChunks(trimmedText, 900);
    if (chunks.length === 0) {
      throw new BadRequestException('text is required.');
    }

    const cacheKey = createHash('sha256').update(`${selectedVoice}::${trimmedText}`).digest('hex');
    const cached = PortalsDataController.ttsAudioCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
    const audioBuffers: Buffer[] = new Array(chunks.length);
    const CONCURRENCY = 3;

    for (let i = 0; i < chunks.length; i += CONCURRENCY) {
      const batch = chunks.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        batch.map((chunk) =>
          this.synthesizeChunkWithTimeout(MsEdgeTTS, OUTPUT_FORMAT, selectedVoice, chunk, 15000, 45000),
        ),
      );
      for (let j = 0; j < results.length; j++) {
        audioBuffers[i + j] = results[j];
      }
    }

    const audioBuffer = Buffer.concat(audioBuffers.filter((b) => b && b.length > 0));
    if (audioBuffer.length === 0) {
      throw new ServiceUnavailableException('Generated MP3 audio was empty.');
    }

    const fileName = `tts-listening/${Date.now()}.mp3`;
    const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    const saveToCache = (resObj: { audioUrl: string; url: string; fileName: string; voice: string; language: string; characterCount: number }) => {
      if (PortalsDataController.ttsAudioCache.size >= 50) {
        const firstKey = PortalsDataController.ttsAudioCache.keys().next().value;
        if (firstKey) PortalsDataController.ttsAudioCache.delete(firstKey);
      }
      PortalsDataController.ttsAudioCache.set(cacheKey, resObj);
      return resObj;
    };

    if (!supabaseUrl || !serviceKey) {
      const dataUrl = `data:audio/mpeg;base64,${audioBuffer.toString('base64')}`;
      return saveToCache({
        audioUrl: dataUrl,
        url: dataUrl,
        fileName,
        voice: selectedVoice,
        language: resolvedLanguage,
        characterCount: trimmedText.length,
      });
    }

    const bucket = process.env.SUPABASE_MATERIALS_BUCKET || 'recordings';

    const uploadRes = await fetchWithTimeout(
      `${supabaseUrl}/storage/v1/object/${bucket}/${fileName}`,
      {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'audio/mpeg',
        },
        body: new Uint8Array(audioBuffer),
      },
      15000,
    ).catch(() => null);

    if (!uploadRes || !uploadRes.ok) {
      const dataUrl = `data:audio/mpeg;base64,${audioBuffer.toString('base64')}`;
      return saveToCache({
        audioUrl: dataUrl,
        url: dataUrl,
        fileName,
        voice: selectedVoice,
        language: resolvedLanguage,
        characterCount: trimmedText.length,
      });
    }

    const signRes = await fetchWithTimeout(
      `${supabaseUrl}/storage/v1/object/sign/${bucket}/${fileName}`,
      {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ expiresIn: 86400 }),
      },
      8000,
    ).catch(() => null);

    let audioUrl = `${supabaseUrl}/storage/v1/object/public/${bucket}/${fileName}`;
    if (signRes && signRes.ok) {
      const signData: any = await signRes.json();
      if (signData?.signedURL) {
        audioUrl = `${supabaseUrl}/storage/v1${signData.signedURL}`;
      }
    }

    return saveToCache({
      audioUrl,
      url: audioUrl,
      fileName,
      voice: selectedVoice,
      language: resolvedLanguage,
      characterCount: trimmedText.length,
    });
  }

  private decodeXmlEntities(xml: string): string {
    return xml.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_match, entity: string) => {
      switch (entity) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
        default: {
          const codePoint = entity.startsWith('#x')
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);
          return Number.isFinite(codePoint) && codePoint > 0 ? String.fromCodePoint(codePoint) : '';
        }
      }
    });
  }

  private extractTextFromDocxBuffer(buffer: Buffer): string {
    if (!buffer || buffer.length < 22) {
      throw new BadRequestException('Invalid .docx file. Please upload a valid .docx, .txt, .md, or an audio file (.mp3/.wav).');
    }

    // Locate End of Central Directory (PK\x05\x06)
    let eocdOffset = -1;
    const minOffset = Math.max(0, buffer.length - 65557);
    for (let i = buffer.length - 22; i >= minOffset; i--) {
      if (buffer.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }

    if (eocdOffset === -1) {
      throw new BadRequestException('Invalid .docx archive (missing ZIP central directory). Please upload a valid .docx, .txt, .md, or an audio file (.mp3/.wav).');
    }

    const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    let pos = cdOffset;
    let documentXmlBuffer: Buffer | null = null;

    for (let entry = 0; entry < totalEntries && pos + 46 <= buffer.length; entry++) {
      if (buffer.readUInt32LE(pos) !== 0x02014b50) {
        break;
      }
      const compressionMethod = buffer.readUInt16LE(pos + 10);
      const compressedSize = buffer.readUInt32LE(pos + 20);
      const fileNameLength = buffer.readUInt16LE(pos + 28);
      const extraFieldLength = buffer.readUInt16LE(pos + 30);
      const commentLength = buffer.readUInt16LE(pos + 32);
      const localHeaderOffset = buffer.readUInt32LE(pos + 42);
      const entryName = buffer.toString('utf8', pos + 46, pos + 46 + fileNameLength);

      if (entryName === 'word/document.xml') {
        if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
          throw new BadRequestException('Corrupt .docx local file header for word/document.xml.');
        }
        const lfNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
        const lfExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + lfNameLen + lfExtraLen;
        const compressedData = buffer.subarray(dataStart, dataStart + compressedSize);

        if (compressionMethod === 0) {
          documentXmlBuffer = compressedData;
        } else if (compressionMethod === 8) {
          documentXmlBuffer = zlib.inflateRawSync(compressedData);
        } else {
          throw new BadRequestException(`Unsupported .docx compression method (${compressionMethod}).`);
        }
        break;
      }

      pos += 46 + fileNameLength + extraFieldLength + commentLength;
    }

    if (!documentXmlBuffer) {
      throw new BadRequestException('Could not find word/document.xml inside the uploaded .docx file.');
    }

    const xml = documentXmlBuffer.toString('utf8');
    const paragraphs: string[] = [];
    const pMatches = xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g);

    for (const pMatch of pMatches) {
      const pContent = pMatch[1]
        .replace(/<w:br\b[^>]*\/>/g, '\n')
        .replace(/<w:tab\b[^>]*\/>/g, ' ');
      let pText = '';
      const tMatches = pContent.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g);
      for (const tMatch of tMatches) {
        pText += this.decodeXmlEntities(tMatch[1]);
      }
      const trimmed = pText.trim();
      if (trimmed) {
        paragraphs.push(trimmed);
      }
    }

    return paragraphs.join('\n').trim();
  }

  private extractTextFromDocumentFile(file: { originalname?: string; mimetype?: string; buffer?: Buffer }): string {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty. Please upload a .docx, .txt, .md, or an audio file (.mp3/.wav).');
    }

    const fileName = String(file.originalname || '').trim().toLowerCase();
    const ext = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.')) : '';

    if (ext === '.doc') {
      throw new BadRequestException('Legacy binary .doc files are not supported. Please save as .docx, .txt, .md, or upload an audio file (.mp3/.wav).');
    }

    if (ext === '.txt' || ext === '.md' || ext === '.csv') {
      const decoded = file.buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
      if (!decoded) {
        throw new BadRequestException('The uploaded text file is empty.');
      }
      return decoded;
    }

    if (ext === '.docx') {
      const extracted = this.extractTextFromDocxBuffer(file.buffer);
      if (!extracted) {
        throw new BadRequestException('No readable text found in the uploaded .docx file.');
      }
      return extracted;
    }

    throw new BadRequestException('Unsupported file type. Please upload a .docx, .txt, .md, .csv, or an audio file (.mp3/.wav).');
  }

  @UseGuards(JwtAuthGuard)
  @Post('tts-listening')
  async generateTtsListening(@Req() req: any, @Body() body: { text?: string; voice?: string; language?: string }) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'TUTOR'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to generate TTS audio.');
    }

    const text = String(body?.text || '').trim();
    if (!text) {
      throw new BadRequestException('text is required.');
    }

    const result = await this.synthesizeTextToMp3AndUpload(text, {
      language: body?.language,
      voice: body?.voice,
    });

    return {
      status: 'success',
      audioUrl: result.audioUrl,
      url: result.url,
      fileName: result.fileName,
      voice: result.voice,
      language: result.language,
    };
  }

  private extractNativeTranscriptForTts(rawText: string, language?: string): string {
    const lang = String(language || '').trim().toLowerCase();
    if (!rawText || !lang || lang === 'en' || lang === 'english') {
      return rawText;
    }

    // 1. Try extracting explicit transcript/dialogue section
    const sectionMatch = rawText.match(
      /(?:exact\s+(?:french|german|spanish|japanese|korean)\s+transcript|main\s+audio\s+transcript|audio\s+transcript|dialogue|script)\s*[:\n]+([\s\S]{15,3500}?)(?=\n\s*(?:\d+\.\d*\s*)?(?:english\s+meaning|translation|audio\s+recording|main\s+listening\s+comprehension|question\s+bank|separate\s+word|lms\s+configuration|quality-control|$))/i
    );
    if (sectionMatch?.[1]?.trim()) {
      return sectionMatch[1].trim();
    }

    // 2. Otherwise filter out English instructional/rubric lines & keep target-language lines
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const englishBoilerplate = /^(?:session\s+duration|purpose\s+and\s+syllabus|learning\s+outcomes|audio\s+recording|instructions\s+shown|correct\s+answer|feedback:|options:|q\d+\.|clip\s+\d+:|setting\s+recommended|quality-control|academic\s+notes|resource\s+code|property\s+of)/i;
    const targetLines = lines.filter((line) => {
      if (englishBoilerplate.test(line)) return false;
      if (lang.includes('japanese') || lang === 'ja') return /[\u3040-\u30ff\u4e00-\u9faf]/.test(line);
      if (lang.includes('korean') || lang === 'ko') return /[\uac00-\ud7af\u1100-\u11ff]/.test(line);
      if (lang.includes('french') || lang === 'fr') return /[àâäçéèêëîïôöùûüÿœæ]|bonjour|merci|oui|non|au revoir|français|france/i.test(line);
      if (lang.includes('german') || lang === 'de') return /[äöüß]|guten|danke|ja|nein|tschüss|deutsch|hallo/i.test(line);
      if (lang.includes('spanish') || lang === 'es') return /[áéíóúñü¿¡]|hola|gracias|buenos|español/i.test(line);
      return true;
    });

    return targetLines.length > 0 ? targetLines.join('\n') : rawText;
  }

  @UseGuards(JwtAuthGuard)
  @Post('tts-listening-from-file')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }))
  async generateTtsListeningFromFile(
    @Req() req: any,
    @UploadedFile() file: { originalname?: string; mimetype?: string; buffer?: Buffer; size?: number },
    @Body() body: { language?: string; voice?: string },
  ) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN_HEAD', 'ACADEMIC_MANAGER', 'TUTOR'];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to generate TTS audio.');
    }

    const rawExtracted = this.extractTextFromDocumentFile(file);
    const extractedText = this.extractNativeTranscriptForTts(rawExtracted, body?.language);
    const result = await this.synthesizeTextToMp3AndUpload(extractedText, {
      language: body?.language,
      voice: body?.voice,
    });

    return {
      status: 'success',
      url: result.url,
      audioUrl: result.audioUrl,
      extractedText,
      characterCount: result.characterCount,
      fileName: result.fileName,
      voice: result.voice,
      language: result.language,
    };
  }

  // ===========================================================================
  // RETAIL STUDENT REGISTRATION, PROFILE & FEE STATUS
  // ===========================================================================

  @Get('public/retail-catalog')
  async getPublicRetailCatalog() {
    const [courses, batches] = await Promise.all([
      this.prisma.courses
        .findMany({
          where: { status: 'PUBLISHED' },
          select: { id: true, name: true, language: true },
          orderBy: { name: 'asc' },
          take: 200,
        })
        .catch(() => []),
      this.prisma.batches
        .findMany({
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
            courseId: true,
            startDate: true,
            endDate: true,
            maxStudents: true,
            _count: { select: { enrollments: true } },
          },
          orderBy: { name: 'asc' },
          take: 300,
        })
        .catch(() => []),
    ]);

    const publishedCourseMap = new Map<string, any>(
      courses.map((c: any): [string, any] => [String(c.id), c]),
    );

    const scheduleRows = await this.prisma.batchSchedules
      .findMany({
        where: { batchId: { in: batches.map((b: any) => b.id) } },
        select: { batchId: true, startTime: true, endTime: true },
      })
      .catch(() => [] as any[]);
    const scheduleMap = new Map<string, any>(
      scheduleRows.map((s: any): [string, any] => [String(s.batchId), s]),
    );

    const liveRows = await this.prisma.liveClasses
      .findMany({
        where: { batchId: { in: batches.map((b: any) => b.id) } },
      })
      .catch(() => [] as any[]);
    const allocTimingMap = new Map<string, string>();
    for (const lc of liveRows as any[]) {
      const fmtTime = (d: any) =>
        d
          ? new Date(d).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
              timeZone: 'Asia/Kolkata',
            })
          : '';
      const slot =
        lc?.startTime && lc?.endTime
          ? `${lc.startTime} – ${lc.endTime}`
          : lc?.scheduledStartTime && lc?.scheduledEndTime
          ? `${fmtTime(lc.scheduledStartTime)} – ${fmtTime(lc.scheduledEndTime)}`
          : lc?.scheduledStart && lc?.scheduledEnd
          ? `${fmtTime(lc.scheduledStart)} – ${fmtTime(lc.scheduledEnd)}`
          : lc?.timeSlot || lc?.schedule || '';
      if (lc?.batchId && slot && !allocTimingMap.has(String(lc.batchId))) {
        allocTimingMap.set(String(lc.batchId), slot);
      }
    }

    const feeRows = await this.prisma
      .$queryRawUnsafe<any[]>('SELECT id, "courseFee" FROM "Courses"')
      .catch(() => [] as any[]);
    const feeMap = new Map<string, number>(
      feeRows.map((r: any) => [String(r.id), Number(r.courseFee || 0)]),
    );

    return {
      courses: courses.map((c: any) => ({
        ...c,
        courseFee: feeMap.get(String(c.id)) ?? 0,
      })),
      batches: batches
        .filter((b: any) => publishedCourseMap.has(String(b.courseId)))
        .map((b: any) => {
          const maxStudents = Number(b.maxStudents ?? 0);
          const enrolledCount = Number(b._count?.enrollments ?? 0);
          const courseObj = publishedCourseMap.get(String(b.courseId));
          const sched = scheduleMap.get(String(b.id));
          const batchTiming =
            sched?.startTime && sched?.endTime
              ? `${sched.startTime} – ${sched.endTime}`
              : allocTimingMap.get(String(b.id)) || null;
          const inferredTrack = String(b.name || '').toUpperCase().includes('WEEKEND')
            ? 'WEEKEND'
            : 'WEEKDAY';
          return {
            id: b.id,
            name: b.name,
            code: b.code,
            status: b.status,
            courseId: b.courseId,
            courseName: courseObj?.name ?? null,
            languageName: courseObj?.language?.name ?? null,
            startDate: b.startDate ?? null,
            endDate: b.endDate ?? null,
            batchTiming,
            daysOfWeek: sched?.daysOfWeek ?? null,
            track: inferredTrack,
            maxStudents,
            enrolledCount,
            isFull: maxStudents > 0 && enrolledCount >= maxStudents,
        };
      }),
    };
  }

  @Post('retail-register')
  async retailRegister(
    @Body()
    body: {
      name?: string;
      firstName?: string;
      lastName?: string;
      email: string;
      phone?: string;
      password?: string;
      courseId?: string;
      batchId?: string;
      language?: string;
      isAdult?: boolean;
      tenantId?: string;
    },
  ) {
    const email = (body?.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please provide a valid email address.');
    }

    if (body?.batchId) {
      const targetBatch = await this.prisma.batches
        .findUnique({
          where: { id: body.batchId },
          select: {
            id: true,
            name: true,
            maxStudents: true,
            _count: { select: { enrollments: true } },
          },
        })
        .catch(() => null);
      if (
        targetBatch &&
        Number(targetBatch.maxStudents ?? 0) > 0 &&
        Number(targetBatch._count?.enrollments ?? 0) >= Number(targetBatch.maxStudents)
      ) {
        throw new BadRequestException(
          `Batch "${targetBatch.name}" is full (${targetBatch._count.enrollments}/${targetBatch.maxStudents} seats). Please choose another batch.`,
        );
      }
    }

    const rawPhone = (body?.phone || '').trim();
    const phoneDigits = rawPhone.replace(/[^\d]/g, '');
    if (!rawPhone.startsWith('+') || phoneDigits.length < 8 || phoneDigits.length > 15) {
      throw new BadRequestException('Please provide a valid mobile number with country code (e.g. +91 9876543210).');
    }
    const normalizedPhone = `+${phoneDigits}`;

    let tenantId = body?.tenantId;
    if (!tenantId) {
      const defaultInst = await this.prisma.institutions
        .findFirst({ where: { status: 'ACTIVE' } })
        .catch(() => null);
      const fallbackInst = defaultInst || (await this.prisma.institutions.findFirst().catch(() => null));
      if (!fallbackInst) {
        throw new ServiceUnavailableException('No institution available for registration.');
      }
      tenantId = fallbackInst.id;
    }

    const existingEmail = await this.prisma.users
      .findFirst({ where: { email } })
      .catch(() => null);
    if (existingEmail) {
      throw new BadRequestException('An account with this email address already exists.');
    }

    const existingPhone = await this.prisma.users
      .findFirst({ where: { phone: normalizedPhone } })
      .catch(() => null);
    if (existingPhone) {
      throw new BadRequestException('An account with this mobile number already exists.');
    }

    const nameParts = (body?.name || '').trim().split(/\s+/).filter(Boolean);
    const firstName = (body?.firstName || nameParts[0] || 'Retail').trim();
    const lastName = (body?.lastName || nameParts.slice(1).join(' ') || 'Student').trim();
    const plainPassword = body?.password || randomBytes(6).toString('hex');
    const passwordHash = await bcrypt.hash(plainPassword, 10);

    const user = await this.prisma.users.create({
      data: {
        tenantId,
        email,
        phone: normalizedPhone,
        firstName,
        lastName,
        userType: 'STUDENT',
        status: 'ACTIVE',
        isSuperAdmin: false,
        forcePasswordChange: !body?.password,
        passwordHash,
      },
    });

    const fullName = (body?.name || `${firstName} ${lastName}`).trim();
    const welcomeHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Welcome to ISML LMS, ${fullName}!</h2>
        <p>Your student account has been created and is now active.</p>
        <p>Here are your login credentials:</p>
        <div style="background: #f4f4f5; padding: 16px; border-radius: 8px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Login ID (Email):</strong> ${email}</p>
          <p style="margin: 4px 0;"><strong>Temporary Password:</strong> ${plainPassword}</p>
        </div>
        <p>Please log in and change your password when prompted.</p>
      </div>
    `;

    try {
      await DurableEmailQueueService.enqueue({
        to: email,
        subject: 'Welcome to ISML LMS - Your Login Credentials',
        html: welcomeHtml,
        tenantId,
        emailType: 'RETAIL_WELCOME',
        idempotencyKey: `retail-welcome-${user.id}`,
      });
    } catch (err: any) {
      this.logger.warn(`Failed to enqueue retail welcome email for ${email}: ${err?.message || err}`);
    }

    return {
      status: 'success',
      data: {
        email,
        temporaryPassword: plainPassword,
        name: fullName,
        language: body?.language || null,
        isAdult: body?.isAdult ?? null,
      },
    };
  }

  private async autoReconcileStudentPayments(params: {
    userId: string;
    tenantId?: string | null;
    feeLedgers: any[];
    paidFeeTxn?: any;
    studentOrders?: any[];
    ipAddress?: string;
  }): Promise<{ feePaid: boolean; autoReconciled: boolean; ledgers: any[] }> {
    const existingLedgers = Array.isArray(params.feeLedgers) ? params.feeLedgers : [];
    const alreadyPaidLedger = existingLedgers.find((l: any) => String(l?.status || '').toUpperCase() === 'PAID');
    if (alreadyPaidLedger) {
      return { feePaid: true, autoReconciled: false, ledgers: existingLedgers };
    }

    const orders = Array.isArray(params.studentOrders) ? params.studentOrders : [];

    // 1. Check DB-settled PaymentOrders / PaymentTransactions that haven't unlocked StudentFeeLedgers yet
    const settledOrder = orders.find(
      (o: any) =>
        String(o?.status || '').toUpperCase() === 'SUCCESS' ||
        (Array.isArray(o?.transactions) && o.transactions.some((t: any) => String(t?.status || '').toUpperCase() === 'SUCCESS')),
    );

    if (settledOrder && typeof this.prisma.$transaction === 'function') {
      const successTxn = (settledOrder.transactions || []).find(
        (t: any) => String(t?.status || '').toUpperCase() === 'SUCCESS',
      );
      const orderMeta = (settledOrder.metadata as Record<string, any>) || {};
      const verifiedAmount = Number(successTxn?.amount || settledOrder.amount || 0);
      const paymentId =
        successTxn?.razorpayPaymentId ||
        orderMeta?.lastPaymentId ||
        `recon_${settledOrder.razorpayOrderId}`;

      try {
        const reconciled = await this.prisma.$transaction(async (tx: any) => {
          if (successTxn) {
            return this.settleRazorpayPayment(tx, {
              razorpayOrderId: settledOrder.razorpayOrderId,
              razorpayPaymentId: paymentId,
              verifiedAmount,
              currency: String(settledOrder.currency || 'INR').toUpperCase(),
              paymentMethod: String(successTxn.paymentMethod || 'RAZORPAY_GATEWAY').toUpperCase(),
              studentId: params.userId,
              studentFeeLedgerId: orderMeta.studentFeeLedgerId || undefined,
              tenantId: params.tenantId || settledOrder.tenantId || null,
              paymentFor: orderMeta.paymentFor || 'Online Fee Clearance via Razorpay',
              keyId: process.env.RAZORPAY_KEY_ID,
              ipAddress: params.ipAddress,
              source: 'auto-reconcile',
            });
          }
          const ledger = await this.ensureStudentLedgerUnlocked(tx, {
            studentId: params.userId,
            studentFeeLedgerId: orderMeta.studentFeeLedgerId || undefined,
            tenantId: params.tenantId || settledOrder.tenantId || null,
            verifiedAmount,
            currency: String(settledOrder.currency || 'INR').toUpperCase(),
            razorpayPaymentId: paymentId,
            paymentFor: orderMeta.paymentFor || 'Auto-reconciled Order Unlock',
          });
          await this.recordPaymentAuditLog(tx, {
            tenantId: params.tenantId || settledOrder.tenantId || null,
            userId: params.userId,
            action: 'AUTO_RECONCILED_UNLOCK',
            entityName: 'StudentFeeLedgers',
            entityId: ledger?.id || params.userId,
            newData: { razorpayOrderId: settledOrder.razorpayOrderId, paymentId, status: 'PAID' },
            ipAddress: params.ipAddress,
          });
          return { ledger };
        });

        const updatedLedgers = reconciled?.ledger
          ? [reconciled.ledger, ...existingLedgers.filter((l: any) => l.id !== reconciled.ledger.id)]
          : existingLedgers;
        return { feePaid: true, autoReconciled: true, ledgers: updatedLedgers };
      } catch {
        // Fall through safely
      }
    }

    // 2. Check FeePaymentTransactions with SUCCESS status missing a PAID ledger update
    if (params.paidFeeTxn && typeof this.prisma.$transaction === 'function') {
      try {
        const ledger = await this.prisma.$transaction(async (tx: any) => {
          const unlocked = await this.ensureStudentLedgerUnlocked(tx, {
            studentId: params.userId,
            studentFeeLedgerId: params.paidFeeTxn.studentFeeLedgerId || undefined,
            tenantId: params.tenantId || params.paidFeeTxn.tenantId || null,
            verifiedAmount: Number(params.paidFeeTxn.amount || 0),
            currency: params.paidFeeTxn.currency || 'INR',
            razorpayPaymentId: params.paidFeeTxn.paymentGatewayTxnId || null,
            transactionNumber: params.paidFeeTxn.transactionReference || null,
            receiptNumber: params.paidFeeTxn.receiptNumber || null,
            receiptUrl: params.paidFeeTxn.receiptUrl || null,
            paymentFor: params.paidFeeTxn.notes || 'Auto-reconciled Fee Transaction Unlock',
            paymentMethod: params.paidFeeTxn.paymentMethod || 'RAZORPAY_GATEWAY',
          });
          await this.recordPaymentAuditLog(tx, {
            tenantId: params.tenantId || params.paidFeeTxn.tenantId || null,
            userId: params.userId,
            action: 'AUTO_RECONCILED_FROM_FEE_TXN',
            entityName: 'StudentFeeLedgers',
            entityId: unlocked?.id || params.userId,
            newData: { feePaymentTxnId: params.paidFeeTxn.id, status: 'PAID' },
            ipAddress: params.ipAddress,
          });
          return unlocked;
        });
        const updatedLedgers = ledger
          ? [ledger, ...existingLedgers.filter((l: any) => l.id !== ledger.id)]
          : existingLedgers;
        return { feePaid: true, autoReconciled: true, ledgers: updatedLedgers };
      } catch {
        // Fall through safely
      }
    }

    // 3. Check Razorpay API for recent unsettled real orders (e.g. network drop before /verify-payment)
    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    if (key_id && key_secret && orders.length > 0 && typeof this.prisma.$transaction === 'function') {
      const cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const candidateOrders = orders
        .filter((o: any) => {
          const st = String(o?.status || '').toUpperCase();
          const createdTs = o?.createdAt ? new Date(o.createdAt).getTime() : Date.now();
          const meta = (o?.metadata as Record<string, any>) || {};
          return (
            ['CREATED', 'ATTEMPTED', 'FAILED'].includes(st) &&
            createdTs >= cutoffMs &&
            o?.razorpayOrderId &&
            !this.isSimulatedTestOrder(o.razorpayOrderId, key_id, false, meta)
          );
        })
        .slice(0, 2);

      if (candidateOrders.length > 0) {
        try {
          const Razorpay = require('razorpay');
          const instance = new Razorpay({ key_id, key_secret });
          const gatewayChecks = await Promise.all(
            candidateOrders.map(async (ord: any) => {
              try {
                const rzpPayments = await Promise.race([
                  instance.orders.fetchPayments(ord.razorpayOrderId),
                  new Promise((_, reject) => setTimeout(() => reject(new Error('RZP_TIMEOUT')), 2500)),
                ]);
                const items = Array.isArray((rzpPayments as any)?.items) ? (rzpPayments as any).items : [];
                const paidPayment = items.find((p: any) =>
                  ['captured', 'authorized'].includes(String(p.status || '').toLowerCase()),
                );
                return paidPayment ? { ord, paidPayment } : null;
              } catch {
                return null;
              }
            }),
          );

          const matched = gatewayChecks.find(Boolean);
          if (matched) {
            const { ord, paidPayment } = matched;
            const orderMeta = (ord.metadata as Record<string, any>) || {};
            const verifiedAmount = Number(paidPayment.amount) / 100;
            const settled = await this.prisma.$transaction((tx: any) =>
              this.settleRazorpayPayment(tx, {
                razorpayOrderId: ord.razorpayOrderId,
                razorpayPaymentId: paidPayment.id,
                verifiedAmount: Number.isFinite(verifiedAmount) && verifiedAmount > 0 ? verifiedAmount : Number(ord.amount),
                currency: String(paidPayment.currency || ord.currency || 'INR').toUpperCase(),
                paymentMethod: String(paidPayment.method || 'RAZORPAY_GATEWAY').toUpperCase(),
                fee: paidPayment.fee ? Number(paidPayment.fee) / 100 : 0,
                tax: paidPayment.tax ? Number(paidPayment.tax) / 100 : 0,
                studentId: params.userId,
                studentFeeLedgerId: orderMeta.studentFeeLedgerId || undefined,
                tenantId: params.tenantId || ord.tenantId || null,
                paymentFor: orderMeta.paymentFor || undefined,
                keyId: key_id,
                ipAddress: params.ipAddress,
                source: 'auto-reconcile',
              }),
            );

            if (!settled.alreadySettled) {
              PortalsDataController.broadcastEvent('STUDENT_FEE_PAYMENT_SUCCESS', {
                studentId: params.userId,
                paymentId: paidPayment.id,
                receiptNo: settled.receipt?.receiptNumber,
                amount: Number(settled.transaction?.amount || verifiedAmount),
                retailFeePaid: true,
                timestamp: new Date().toISOString(),
              });
            }

            const updatedLedgers = settled.ledger
              ? [settled.ledger, ...existingLedgers.filter((l: any) => l.id !== settled.ledger.id)]
              : existingLedgers;
            return { feePaid: true, autoReconciled: true, ledgers: updatedLedgers };
          }
        } catch {
          // Gateway unreachable: fall back gracefully
        }
      }
    }

    return { feePaid: false, autoReconciled: false, ledgers: existingLedgers };
  }

  @UseGuards(JwtAuthGuard)
  @Post('student/enroll-batch')
  async enrollStudentBatch(
    @Req() req: any,
    @Body() body: { batchId?: string },
  ) {
    const userId = req.user?.userId || req.user?.id || req.user?.sub;
    if (!userId) {
      throw new ForbiddenException('Authentication required.');
    }

    const batchId = typeof body?.batchId === 'string' ? body.batchId.trim() : '';
    if (!batchId) {
      throw new BadRequestException('batchId is required.');
    }

    const batch = await this.prisma.batches.findUnique({
      where: { id: batchId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }

    const batchCourse = await this.prisma.courses.findUnique({
      where: { id: batch.courseId },
      select: { id: true, status: true },
    });

    if (batchCourse?.status !== 'PUBLISHED') {
      throw new BadRequestException('Batch course is not published.');
    }

    const existingEnrollment = await this.prisma.studentBatchEnrollments.findFirst({
      where: { studentUserId: userId, status: 'ACTIVE' },
    });

    if (existingEnrollment) {
      throw new BadRequestException(
        'You are already enrolled in a batch. Only one batch enrollment is allowed.',
      );
    }

    await this.prisma.studentBatchEnrollments.create({
      data: {
        status: 'ACTIVE',
        tenantId: batch.tenantId,
        studentUserId: userId,
        batchId: batch.id,
        enrollmentNumber: `RET-${Math.floor(100000 + Math.random() * 900000)}`,
      } as any,
    });

    PortalsDataController.broadcastEvent('STUDENTS_UPDATED');
    PortalsDataController.broadcastEvent('BATCHES_UPDATED');

    return {
      status: 'success',
      data: {
        batchId: batch.id,
        batchName: batch.name,
        track: (batch as any).track || 'WEEKDAY',
      },
    };
  }

  private computeStudentProfileCompletion(input: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    city?: string | null;
    dateOfBirth?: string | null;
    schoolOrCollege?: string | null;
    parentName?: string | null;
    parentPhone?: string | null;
    parentEmail?: string | null;
  }): { profileCompletionPercent: number; profileCompleted: boolean; isAdult: boolean } {
    const dobDate = input.dateOfBirth ? new Date(input.dateOfBirth) : null;
    const isAdult =
      dobDate && !isNaN(dobDate.getTime())
        ? (Date.now() - dobDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25) >= 18
        : true;

    const requiredFields = [
      input.name,
      input.phone,
      input.email,
      input.city,
      input.dateOfBirth,
      input.schoolOrCollege,
    ];
    if (!isAdult) {
      requiredFields.push(input.parentName, input.parentPhone, input.parentEmail);
    }
    const filledCount = requiredFields.filter((f) => Boolean(f && String(f).trim())).length;
    const profileCompletionPercent = Math.round((filledCount / requiredFields.length) * 100);
    return {
      profileCompletionPercent,
      profileCompleted: profileCompletionPercent === 100,
      isAdult,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get('retail-status')
  async getRetailStatus(@Req() req: any) {
    const userId = req.user?.userId || req.user?.id || req.user?.sub;
    if (!userId) {
      throw new ForbiddenException('Authentication required.');
    }

    const clientIp = this.extractClientIp(req);
    const cacheKey = `retail_status:${userId}`;
    return BackendCacheService.getOrFetch(cacheKey, async () => {

        const usedEnrollmentFallback = typeof this.prisma.studentBatchEnrollments?.findMany !== 'function';
        const [
          user,
          profile,
          emergencyContact,
          feeLedgers,
          retailApproval,
          activeEnrollments,
          paidFeeTxn,
          studentOrders,
        ] = await Promise.all([
          this.prisma.users
            .findUnique({
              where: { id: userId },
              select: { firstName: true, lastName: true, phone: true, email: true, tenantId: true },
            })
            .catch(() => null),
          this.prisma.studentProfiles.findUnique({ where: { userId } }).catch(() => null),
          this.prisma.emergencyContacts.findFirst({ where: { userId } }).catch(() => null),
          typeof this.prisma.studentFeeLedgers?.findMany === 'function'
            ? this.prisma.studentFeeLedgers
              .findMany({ where: { studentUserId: userId }, orderBy: { updatedAt: 'desc' }, take: 5 })
              .catch(() => [])
            : typeof this.prisma.studentFeeLedgers?.findFirst === 'function'
              ? this.prisma.studentFeeLedgers
                .findFirst({ where: { studentUserId: userId, status: 'PAID' as any } })
                .then((r: any) => (r ? [r] : []))
                .catch(() => [])
              : Promise.resolve([]),
          this.prisma.approvalRequests
            .findFirst({ where: { entityId: userId, entityType: 'RETAIL_STUDENT' } })
            .catch(() => null),
          !usedEnrollmentFallback
            ? this.prisma.studentBatchEnrollments
              .findMany({
                where: { studentUserId: userId, status: 'ACTIVE' },
                include: { batch: { select: { id: true, name: true, code: true, courseId: true } } },
                orderBy: { joinedAt: 'desc' },
              })
              .catch(() => [])
            : typeof this.prisma.studentBatchEnrollments?.findFirst === 'function'
              ? this.prisma.studentBatchEnrollments
                .findFirst({
                  where: { studentUserId: userId, enrollmentNumber: { startsWith: 'RET-' } },
                  include: { batch: { select: { id: true, name: true, code: true, courseId: true } } },
                })
                .then((r: any) => (r ? [r] : []))
                .catch(() => [])
              : Promise.resolve([]),
          typeof this.prisma.feePaymentTransactions?.findFirst === 'function'
            ? this.prisma.feePaymentTransactions
              .findFirst({ where: { studentUserId: userId, paymentStatus: 'SUCCESS' }, orderBy: { paidAt: 'desc' } })
              .catch(() => null)
            : Promise.resolve(null),
          typeof this.prisma.paymentOrders?.findMany === 'function'
            ? this.prisma.paymentOrders
              .findMany({
                where: { metadata: { path: ['studentId'], equals: userId } },
                orderBy: { createdAt: 'desc' },
                take: 5,
                include: {
                  transactions: { orderBy: { paidAt: 'desc' }, take: 3, include: { receipt: true } },
                },
              })
              .catch(() => [])
            : Promise.resolve([]),
        ]);

        const enrollmentList = Array.isArray(activeEnrollments) ? activeEnrollments : [];
        const retEnrollment = usedEnrollmentFallback
          ? enrollmentList[0] || null
          : enrollmentList.find((e: any) => String(e?.enrollmentNumber || '').toUpperCase().startsWith('RET-')) || null;
        const isRetail = Boolean(retailApproval || retEnrollment);
        const retailEnrollment = retEnrollment || (isRetail ? enrollmentList[0] || null : null);
        const enrolledBatchesMap = new Map<string, any>();
        for (const enr of enrollmentList) {
          const b = (enr as any)?.batch;
          if (b?.id && !enrolledBatchesMap.has(b.id)) {
            enrolledBatchesMap.set(b.id, b);
          }
        }
        const enrolledBatches = Array.from(enrolledBatchesMap.values());
        const enrolledBatch = (retailEnrollment as any)?.batch || enrolledBatches[0] || null;
        const approvalPayload: any = retailApproval?.submittedPayload || {};
        let targetCourseId = approvalPayload.courseId || (enrolledBatch as any)?.courseId || null;

        if (!targetCourseId && enrolledBatch?.id && typeof this.prisma.batches?.findUnique === 'function') {
          const batch = await this.prisma.batches
            .findUnique({ where: { id: enrolledBatch.id }, select: { courseId: true } })
            .catch(() => null);
          targetCourseId = batch?.courseId || null;
        }

        const [courseMeta, reconResult] = await Promise.all([
          targetCourseId
            ? Promise.all([
              this.prisma.courses
                .findUnique({ where: { id: targetCourseId }, select: { id: true, name: true, displayName: true } })
                .catch(() => null),
              this.prisma
                .$queryRawUnsafe<any[]>('SELECT "courseFee" FROM "Courses" WHERE id = $1 LIMIT 1', targetCourseId)
                .catch(() => [] as any[]),
            ])
            : Promise.resolve([null, [] as any[]] as const),
          this.autoReconcileStudentPayments({
            userId,
            tenantId: user?.tenantId || req.user?.tenantId || req.user?.campusId || null,
            feeLedgers,
            paidFeeTxn,
            studentOrders,
            ipAddress: clientIp,
          }),
        ]);

        let enrolledCourse: { id: string; name: string; courseFee: number } | null = null;
        const [course, feeRows] = courseMeta;
        if (course) {
          const dbFee = Number(feeRows?.[0]?.courseFee || 0);
          const fee = dbFee || Number(approvalPayload.courseFee || 0);
          enrolledCourse = {
            id: course.id,
            name: course.displayName || course.name,
            courseFee: fee,
          };
        } else if (isRetail && targetCourseId && (approvalPayload.courseName || approvalPayload.courseFee)) {
          enrolledCourse = {
            id: targetCourseId,
            name: approvalPayload.courseName || 'Enrolled Course',
            courseFee: Number(approvalPayload.courseFee || 0),
          };
        } else if (isRetail && (approvalPayload.courseName || approvalPayload.courseFee)) {
          enrolledCourse = {
            id: 'retail-course',
            name: approvalPayload.courseName || 'Enrolled Course',
            courseFee: Number(approvalPayload.courseFee || 0),
          };
        }

        const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
        const dobDate = profile?.dateOfBirth ? new Date(profile.dateOfBirth) : null;
        const dobStr = dobDate && !isNaN(dobDate.getTime()) ? dobDate.toISOString().split('T')[0] : '';
        const cityVal = profile?.city || profile?.address || '';
        const schoolVal = profile?.educationLevel || '';
        const parentNameVal = emergencyContact?.name || '';
        const parentPhoneVal = emergencyContact?.phone || '';
        const parentEmailVal = (emergencyContact as any)?.email || '';

        const completion = profile
          ? this.computeStudentProfileCompletion({
              name: fullName,
              phone: user?.phone || '',
              email: user?.email || '',
              city: cityVal,
              dateOfBirth: dobStr,
              schoolOrCollege: schoolVal,
              parentName: parentNameVal,
              parentPhone: parentPhoneVal,
              parentEmail: parentEmailVal,
            })
          : { profileCompletionPercent: 0, profileCompleted: false, isAdult: true };

        const profileCompletionPct = completion.profileCompletionPercent;
        const completedFreeClass = Boolean((profile as any)?.academicStatus === 'ACTIVE' && profileCompletionPct >= 50);
        const feePaid = reconResult.feePaid;

        return {
          status: 'success',
          data: {
            isRetail,
            enrolledCourse,
            enrolledBatch,
            enrolledBatches,
            profileCompletionPct,
            profileCompletionPercent: profileCompletionPct,
            profileCompleted: completion.profileCompleted,
            isAdult: completion.isAdult,
            city: cityVal,
            dateOfBirth: dobStr,
            schoolOrCollege: schoolVal,
            parentName: parentNameVal,
            parentPhone: parentPhoneVal,
            parentEmail: parentEmailVal,
            completedFreeClass,
            feePaid,
            retailFeePaid: feePaid,
            paymentStatus: feePaid ? 'PAID' : 'UNPAID',
            autoReconciled: reconResult.autoReconciled,
            profile: profile
              ? {
                ...profile,
                profileCompletionPct,
                firstName: user?.firstName || '',
                lastName: user?.lastName || '',
                phone: user?.phone || '',
                email: user?.email || '',
              }
              : null,
            user: user || null,
            emergencyContact: emergencyContact || null,
          },
        };
      });
    }

  @UseGuards(JwtAuthGuard)
  @Patch('student/profile')
  async updateStudentProfile(
    @Req() req: any,
    @Body()
    body: {
      name?: string;
      fullName?: string;
      phone?: string;
      city?: string;
      address?: string;
      addressLine?: string;
      dateOfBirth?: string;
      schoolOrCollege?: string;
      schoolName?: string;
      educationLevel?: string;
      parentName?: string;
      parentPhone?: string;
      parentEmail?: string;
    },
  ) {
    const userId = req.user?.userId || req.user?.id || req.user?.sub;
    if (!userId) {
      throw new ForbiddenException('Authentication required.');
    }

    const existingUser = await this.prisma.users
      .findUnique({
        where: { id: userId },
        select: { firstName: true, lastName: true, phone: true, email: true, tenantId: true },
      })
      .catch(() => null);

    const tenantId = req.user?.tenantId || existingUser?.tenantId;
    const incomingName = body?.name !== undefined ? body.name : body?.fullName;
    const userUpdateData: { firstName?: string; lastName?: string; phone?: string } = {};
    if (incomingName !== undefined && String(incomingName).trim()) {
      const parts = String(incomingName).trim().split(/\s+/);
      userUpdateData.firstName = parts[0] || '';
      userUpdateData.lastName = parts.slice(1).join(' ');
    }
    if (body?.phone !== undefined && String(body.phone).trim()) {
      userUpdateData.phone = String(body.phone).trim();
    }
    if (Object.keys(userUpdateData).length > 0) {
      await this.prisma.users
        .update({ where: { id: userId }, data: userUpdateData })
        .catch(() => null);
    }

    const [existingProfile, existingContact] = await Promise.all([
      this.prisma.studentProfiles.findUnique({ where: { userId } }).catch(() => null),
      this.prisma.emergencyContacts.findFirst({ where: { userId } }).catch(() => null),
    ]);

    const finalName = incomingName !== undefined
      ? String(incomingName).trim()
      : `${existingUser?.firstName || ''} ${existingUser?.lastName || ''}`.trim();
    const finalPhone = body?.phone !== undefined ? String(body.phone).trim() : (existingUser?.phone || '');
    const finalEmail = existingUser?.email || '';
    const finalCity = body?.city !== undefined
      ? String(body.city).trim()
      : (existingProfile?.city || existingProfile?.address || '');
    const incomingAddress = body?.addressLine !== undefined ? body.addressLine : body?.address;
    const finalDobStr = body?.dateOfBirth !== undefined
      ? String(body.dateOfBirth).trim()
      : existingProfile?.dateOfBirth
        ? new Date(existingProfile.dateOfBirth).toISOString().split('T')[0]
        : '';
    const incomingSchool =
      body?.schoolOrCollege !== undefined
        ? body.schoolOrCollege
        : body?.schoolName !== undefined
          ? body.schoolName
          : body?.educationLevel;
    const finalSchool = incomingSchool !== undefined
      ? String(incomingSchool).trim()
      : (existingProfile?.educationLevel || '');
    const finalParentName = body?.parentName !== undefined ? String(body.parentName).trim() : (existingContact?.name || '');
    const finalParentPhone = body?.parentPhone !== undefined ? String(body.parentPhone).trim() : (existingContact?.phone || '');
    const finalParentEmail = body?.parentEmail !== undefined ? String(body.parentEmail).trim() : ((existingContact as any)?.email || '');

    const { profileCompletionPercent, profileCompleted, isAdult } =
      this.computeStudentProfileCompletion({
        name: finalName,
        phone: finalPhone,
        email: finalEmail,
        city: finalCity,
        dateOfBirth: finalDobStr,
        schoolOrCollege: finalSchool,
        parentName: finalParentName,
        parentPhone: finalParentPhone,
        parentEmail: finalParentEmail,
      });

    const dobDate = finalDobStr ? new Date(finalDobStr) : null;
    const dobForDb = dobDate && !isNaN(dobDate.getTime()) ? dobDate : (existingProfile?.dateOfBirth || new Date('2000-01-01'));
    try {
      await this.prisma.studentProfiles.upsert({
        where: { userId },
        update: {
          ...(body?.city !== undefined ? { city: finalCity } : {}),
          ...(incomingAddress !== undefined ? { address: String(incomingAddress).trim() } : {}),
          ...(body?.dateOfBirth !== undefined ? { dateOfBirth: dobForDb } : {}),
          ...(incomingSchool !== undefined ? { educationLevel: finalSchool } : {}),
          profileCompletionPct: profileCompletionPercent,
        },
        create: {
          userId,
          tenantId,
          studentCode: `RET-${userId.slice(0, 8).toUpperCase()}`,
          dateOfBirth: dobForDb,
          gender: 'OTHER' as any,
          city: finalCity,
          ...(incomingAddress !== undefined ? { address: String(incomingAddress).trim() } : {}),
          educationLevel: finalSchool,
          profileCompletionPct: profileCompletionPercent,
        },
      });
    } catch (err: any) {
      console.error('[updateStudentProfile] studentProfiles.upsert failed:', err?.message || err);
      throw new InternalServerErrorException(err?.message || 'Failed to save student profile');
    }

    if (finalParentName || finalParentPhone || finalParentEmail) {
      if (existingContact) {
        await this.prisma.emergencyContacts
          .update({
            where: { id: existingContact.id },
            data: {
              ...(finalParentName ? { name: finalParentName } : {}),
              ...(finalParentPhone ? { phone: finalParentPhone } : {}),
              ...(finalParentEmail ? { email: finalParentEmail } : {}),
            },
          })
          .catch(() => null);
      } else if (finalParentName && finalParentPhone && tenantId) {
        await this.prisma.emergencyContacts
          .create({
            data: {
              tenantId,
              userId,
              name: finalParentName,
              phone: finalParentPhone,
              ...(finalParentEmail ? { email: finalParentEmail } : {}),
              relationship: 'Parent',
            },
          })
          .catch(() => null);
      }
    }

    if (finalParentEmail) {
      const normalizedParentEmail = finalParentEmail.toLowerCase().trim();
      const existingParent = await this.prisma.users
        .findFirst({ where: { email: normalizedParentEmail } })
        .catch(() => null);
      if (!existingParent && tenantId) {
        const parentParts = (finalParentName || 'Parent').split(/\s+/);
        const passwordHash = await bcrypt.hash(randomBytes(12).toString('hex'), 10);
        await this.prisma.users
          .create({
            data: {
              email: normalizedParentEmail,
              firstName: parentParts[0] || 'Parent',
              lastName: parentParts.slice(1).join(' ') || 'Guardian',
              phone: finalParentPhone || undefined,
              userType: 'PARENT' as any,
              status: 'ACTIVE' as any,
              tenantId,
              passwordHash,
            },
          })
          .catch(() => null);
      }
    }

    await (BackendCacheService as any).invalidate?.(`retail_status:${userId}`)?.catch?.(() => null);

    return {
      status: 'success',
      data: {
        profileCompleted,
        profileCompletionPercent,
        profileCompletionPct: profileCompletionPercent,
        isAdult,
        city: finalCity,
        dateOfBirth: finalDobStr,
        schoolOrCollege: finalSchool,
        parentName: finalParentName,
        parentPhone: finalParentPhone,
        parentEmail: finalParentEmail,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
      @Post('retail-profile')
      async saveRetailProfile(
        @Req() req: any,
        @Body()
    body: {
        fullName?: string;
        firstName?: string;
        lastName?: string;
        dateOfBirth?: string;
        gender?: string;
        bloodGroup?: string;
        nationality?: string;
        educationLevel?: string;
        schoolOrCollege?: string;
        schoolName?: string;
        learningGoal?: string;
        phone?: string;
        address?: string;
        addressLine?: string;
        city?: string;
        state?: string;
        pincode?: string;
        parentName?: string;
        parentPhone?: string;
        parentEmail?: string;
        parentRelation?: string;
        emergencyContact?: string;
        avatarUrl?: string;
      },
      ) {
      const userId = req.user?.userId || req.user?.id || req.user?.sub;
      if(!userId) {
        throw new ForbiddenException('Authentication required.');
      }

    const [existingUser, existingProfile, existingContact] = await Promise.all([
      this.prisma.users
        .findUnique({
          where: { id: userId },
          select: { firstName: true, lastName: true, phone: true, email: true, tenantId: true },
        })
        .catch(() => null),
      this.prisma.studentProfiles.findUnique({ where: { userId } }).catch(() => null),
      this.prisma.emergencyContacts.findFirst({ where: { userId } }).catch(() => null),
    ]);

    const tenantId = req.user?.tenantId || existingUser?.tenantId;

    const userUpdateData: { phone?: string; firstName?: string; lastName?: string } = {};
    if (body?.phone !== undefined && String(body.phone).trim()) {
      userUpdateData.phone = String(body.phone).trim();
    }
    if (body?.firstName !== undefined && String(body.firstName).trim()) {
      userUpdateData.firstName = String(body.firstName).trim();
    }
    if (body?.lastName !== undefined && String(body.lastName).trim()) {
      userUpdateData.lastName = String(body.lastName).trim();
    }
    if (
      userUpdateData.firstName === undefined &&
      userUpdateData.lastName === undefined &&
      body?.fullName !== undefined &&
      String(body.fullName).trim()
    ) {
      const parts = String(body.fullName).trim().split(/\s+/);
      userUpdateData.firstName = parts[0] || '';
      userUpdateData.lastName = parts.slice(1).join(' ');
    }
    if (Object.keys(userUpdateData).length > 0) {
      await this.prisma.users
        .update({ where: { id: userId }, data: userUpdateData })
        .catch(() => null);
    }

    const finalFirstName = userUpdateData.firstName ?? existingUser?.firstName ?? '';
    const finalLastName = userUpdateData.lastName ?? existingUser?.lastName ?? '';
    const finalName = body?.fullName !== undefined
      ? String(body.fullName).trim()
      : `${finalFirstName} ${finalLastName}`.trim();
    const finalPhone = userUpdateData.phone ?? existingUser?.phone ?? '';
    const finalEmail = existingUser?.email || '';
    const finalCity = body?.city !== undefined
      ? String(body.city).trim()
      : (existingProfile?.city || existingProfile?.address || '');
    const finalDobStr = body?.dateOfBirth !== undefined
      ? String(body.dateOfBirth).trim()
      : existingProfile?.dateOfBirth
        ? new Date(existingProfile.dateOfBirth).toISOString().split('T')[0]
        : '';
    const incomingSchool =
      body?.educationLevel !== undefined
        ? body.educationLevel
        : body?.schoolOrCollege !== undefined
          ? body.schoolOrCollege
          : body?.schoolName;
    const finalSchool = incomingSchool !== undefined
      ? String(incomingSchool).trim()
      : (existingProfile?.educationLevel || '');
    const finalParentName = body?.parentName !== undefined ? String(body.parentName).trim() : (existingContact?.name || '');
    const finalParentPhone = body?.parentPhone !== undefined ? String(body.parentPhone).trim() : (existingContact?.phone || '');
    const finalParentEmail = body?.parentEmail !== undefined ? String(body.parentEmail).trim() : ((existingContact as any)?.email || '');

    const { profileCompletionPercent, profileCompleted, isAdult } =
      this.computeStudentProfileCompletion({
        name: finalName,
        phone: finalPhone,
        email: finalEmail,
        city: finalCity,
        dateOfBirth: finalDobStr,
        schoolOrCollege: finalSchool,
        parentName: finalParentName,
        parentPhone: finalParentPhone,
        parentEmail: finalParentEmail,
      });
    const profileCompletionPct = profileCompletionPercent;

    const dobDate = finalDobStr ? new Date(finalDobStr) : null;
    const dob = dobDate && !isNaN(dobDate.getTime()) ? dobDate : (existingProfile?.dateOfBirth || new Date('2000-01-01'));
    const rawGender = String(body?.gender || existingProfile?.gender || 'OTHER').toUpperCase().trim();
    const gender = (['MALE', 'FEMALE', 'OTHER'].includes(rawGender) ? rawGender : 'OTHER') as any;

    const optionalProfileFields = {
      ...(body?.bloodGroup ? { bloodGroup: body.bloodGroup.toUpperCase() as any } : {}),
      ...(body?.nationality !== undefined ? { nationality: body.nationality } : {}),
      ...(incomingSchool !== undefined ? { educationLevel: finalSchool } : {}),
      ...(body?.learningGoal !== undefined ? { learningGoal: body.learningGoal } : {}),
      ...((body?.addressLine ?? body?.address) !== undefined ? { address: body?.addressLine ?? body?.address } : {}),
      ...(body?.city !== undefined ? { city: finalCity } : {}),
      ...(body?.state !== undefined ? { state: body.state } : {}),
      ...(body?.pincode !== undefined ? { pincode: body.pincode } : {}),
      ...(body?.avatarUrl !== undefined ? { avatarUrl: body.avatarUrl } : {}),
      ...(body?.emergencyContact !== undefined ? { emergencyContact: body.emergencyContact } : {}),
    };

    try {
      await this.prisma.studentProfiles.upsert({
        where: { userId },
        update: {
          dateOfBirth: dob,
          gender,
          ...optionalProfileFields,
          profileCompletionPct,
        },
        create: {
          userId,
          tenantId,
          studentCode: `RET-${userId.slice(0, 8).toUpperCase()}`,
          dateOfBirth: dob,
          gender,
          ...optionalProfileFields,
          profileCompletionPct,
        },
      });
    } catch (err: any) {
      throw new InternalServerErrorException(err?.message || 'Failed to save student profile');
    }

    if (finalParentName || finalParentPhone || finalParentEmail) {
      if (existingContact) {
        await this.prisma.emergencyContacts
          .update({
            where: { id: existingContact.id },
            data: {
              ...(finalParentName ? { name: finalParentName } : {}),
              ...(finalParentPhone ? { phone: finalParentPhone } : {}),
              relationship: body?.parentRelation || existingContact.relationship || 'Parent',
              ...(finalParentEmail ? { email: finalParentEmail } : {}),
            },
          })
          .catch(() => null);
      } else if (finalParentName && finalParentPhone && tenantId) {
        await this.prisma.emergencyContacts
          .create({
            data: {
              tenantId,
              userId,
              name: finalParentName,
              phone: finalParentPhone,
              relationship: body?.parentRelation || 'Parent',
              ...(finalParentEmail ? { email: finalParentEmail } : {}),
            },
          })
          .catch(() => null);
      }
    }

    await (BackendCacheService as any).invalidate?.(`retail_status:${userId}`)?.catch?.(() => null);

    return {
      status: 'success',
      data: {
        profileCompletionPct,
        profileCompletionPercent,
        profileCompleted,
        isAdult,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get('student-fees')
  async getStudentFees(
    @Req() req: any,
    @Query('collegeId') collegeId?: string,
    @Query('studentId') queryStudentId?: string,
  ) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = [
      'STUDENT',
      'PARENT',
      'SUPER_ADMIN',
      'ADMIN_HEAD',
      'ACADEMIC_MANAGER',
      'FINANCE',
      'COLLEGE_ADMIN',
      'SCHOOL_ADMIN',
      'SALES',
    ];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to access student fees.');
    }

    const clientIp = this.extractClientIp(req);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId || null;

    if (userRole === 'STUDENT') {
      const studentId = req.user?.userId || req.user?.id || req.user?.sub;
      if (!studentId) {
        throw new ForbiddenException('Missing student identity.');
      }

      const [user, feeLedgers, enrollments, retailApproval, paidFeeTxn, studentOrders] = await Promise.all([
        this.prisma.users
          .findUnique({
            where: { id: studentId },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              tenantId: true,
              tenant: { select: { id: true, name: true, code: true } },
              studentProfile: { select: { studentCode: true } },
            },
          })
          .catch(() => null),
        this.prisma.studentFeeLedgers
          .findMany({
            where: { studentUserId: studentId },
            include: {
              feeStructure: { select: { id: true, structureName: true, courseId: true } },
              ...(typeof this.prisma.feePaymentTransactions?.findMany === 'function'
                ? { payments: { orderBy: { paidAt: 'desc' }, take: 5 } }
                : {}),
            },
            orderBy: { updatedAt: 'desc' },
          })
          .catch(() => []),
        typeof this.prisma.studentBatchEnrollments?.findMany === 'function'
          ? this.prisma.studentBatchEnrollments
            .findMany({
              where: { studentUserId: studentId, status: 'ACTIVE' },
              include: { batch: { select: { id: true, name: true, courseId: true } } },
              take: 10,
            })
            .catch(() => [])
          : Promise.resolve([]),
        typeof this.prisma.approvalRequests?.findFirst === 'function'
          ? this.prisma.approvalRequests
            .findFirst({ where: { entityId: studentId, entityType: 'RETAIL_STUDENT' } })
            .catch(() => null)
          : Promise.resolve(null),
        typeof this.prisma.feePaymentTransactions?.findFirst === 'function'
          ? this.prisma.feePaymentTransactions
            .findFirst({ where: { studentUserId: studentId, paymentStatus: 'SUCCESS' }, orderBy: { paidAt: 'desc' } })
            .catch(() => null)
          : Promise.resolve(null),
        typeof this.prisma.paymentOrders?.findMany === 'function'
          ? this.prisma.paymentOrders
            .findMany({
              where: { metadata: { path: ['studentId'], equals: studentId } },
              orderBy: { createdAt: 'desc' },
              take: 5,
              include: { transactions: { orderBy: { paidAt: 'desc' }, take: 3, include: { receipt: true } } },
            })
            .catch(() => [])
          : Promise.resolve([]),
      ]);

      const approvalPayload: any = retailApproval?.submittedPayload || {};
      const courseIds = Array.from(
        new Set(
          [
            approvalPayload?.courseId,
            ...(enrollments || []).map((e: any) => e?.batch?.courseId),
            ...(feeLedgers || []).map((l: any) => l?.feeStructure?.courseId),
          ].filter(Boolean),
        ),
      ) as string[];

      const [reconResult, coursesMeta] = await Promise.all([
        this.autoReconcileStudentPayments({
          userId: studentId,
          tenantId: user?.tenantId || jwtTenantId,
          feeLedgers,
          paidFeeTxn,
          studentOrders,
          ipAddress: clientIp,
        }),
        courseIds.length > 0
          ? Promise.all([
            typeof this.prisma.courses?.findMany === 'function'
              ? this.prisma.courses
                .findMany({ where: { id: { in: courseIds } }, select: { id: true, name: true } })
                .catch(() => [])
              : Promise.resolve([]),
            typeof this.prisma.$queryRawUnsafe === 'function'
              ? this.prisma
                .$queryRawUnsafe<any[]>('SELECT id, "courseFee" FROM "Courses" WHERE id = ANY($1)', courseIds)
                .catch(() => [])
              : Promise.resolve([]),
          ])
          : Promise.resolve([[], []] as const),
      ]);

      const [coursesList, feeRows] = coursesMeta;
      const courseMap = new Map<string, { name: string; courseFee: number }>();
      for (const c of coursesList || []) {
        courseMap.set(String(c.id), { name: c.name, courseFee: 0 });
      }
      for (const r of feeRows || []) {
        const prev = courseMap.get(String(r.id)) || { name: 'Enrolled Course', courseFee: 0 };
        courseMap.set(String(r.id), { ...prev, courseFee: Number(r.courseFee || 0) });
      }

      const studentName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email || 'Student';
      const rollNo = user?.studentProfile?.studentCode || '';
      const primaryEnrollment: any = (enrollments || [])[0] || null;
      const primaryCourseId =
        primaryEnrollment?.batch?.courseId || approvalPayload?.courseId || courseIds[0] || null;
      const primaryCourse = primaryCourseId ? courseMap.get(String(primaryCourseId)) : null;

      const records = (reconResult.ledgers || []).map((l: any) => {
        const cId = l?.feeStructure?.courseId || primaryCourseId;
        const cInfo = cId ? courseMap.get(String(cId)) : null;
        const totalFees = Number(l.netPayable || l.totalFeeDue || cInfo?.courseFee || approvalPayload?.courseFee || 0);
        const paidAmount = Number(l.totalPaid || 0);
        const outstandingBalance = Math.max(0, Number(l.balanceDue ?? totalFees - paidAmount));
        const isPaid = String(l.status || '').toUpperCase() === 'PAID' || (totalFees > 0 && outstandingBalance === 0);
        return {
          id: l.id,
          studentId,
          rollNo,
          name: studentName,
          email: user?.email || '',
          collegeId: l.tenantId || l.institutionId || user?.tenantId || null,
          institutionId: l.institutionId || l.tenantId || user?.tenantId || null,
          collegeName: user?.tenant?.name || (retailApproval ? 'AiYpan Retail' : ''),
          program: l?.feeStructure?.structureName || l?.feeStructure?.name || cInfo?.name || approvalPayload?.courseName || 'Enrolled Course',
          courseId: cId,
          batch: primaryEnrollment?.batch?.name || '',
          totalFees,
          netPayable: totalFees,
          paidAmount,
          outstandingBalance,
          paymentStatus: isPaid || paidAmount > 0 ? 'PAID' : 'PENDING',
          retailFeePaid: reconResult.feePaid || isPaid,
          feePaid: reconResult.feePaid || isPaid,
          payments: l.payments || [],
        };
      });

      if (records.length === 0 && (primaryCourse || approvalPayload?.courseName || approvalPayload?.courseFee)) {
        const fee = Number(primaryCourse?.courseFee || approvalPayload?.courseFee || 0);
        records.push({
          id: `virtual-${studentId}`,
          studentId,
          rollNo,
          name: studentName,
          email: user?.email || '',
          collegeId: user?.tenantId || null,
          institutionId: user?.tenantId || null,
          collegeName: user?.tenant?.name || (retailApproval ? 'AiYpan Retail' : ''),
          program: primaryCourse?.name || approvalPayload?.courseName || 'Enrolled Course',
          courseId: primaryCourseId,
          batch: primaryEnrollment?.batch?.name || '',
          totalFees: fee,
          netPayable: fee,
          paidAmount: reconResult.feePaid ? fee : 0,
          outstandingBalance: reconResult.feePaid ? 0 : fee,
          paymentStatus: reconResult.feePaid ? 'PAID' : 'PENDING',
          retailFeePaid: reconResult.feePaid,
          feePaid: reconResult.feePaid,
          payments: [],
        });
      }

      return {
        status: 'success',
        autoReconciled: reconResult.autoReconciled,
        feePaid: reconResult.feePaid,
        retailFeePaid: reconResult.feePaid,
        data: records,
      };
    }

    // Parent, Campus Admin, Global Admin, Finance, Sales
    const isCampusRole = ['COLLEGE_ADMIN', 'SCHOOL_ADMIN'].includes(userRole);
    if (isCampusRole && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    let filterStudentIds: string[] | undefined;
    if (userRole === 'PARENT') {
      const links = await this.prisma.parentStudentLinks
        .findMany({
          where: { parentUserId: req.user?.sub },
          select: { studentUserId: true },
        })
        .catch(() => []);
      filterStudentIds = links.map((l: any) => l.studentUserId).filter(Boolean);
      if (queryStudentId) {
        if (!filterStudentIds.includes(queryStudentId)) {
          throw new ForbiddenException('Parent is not linked to this student.');
        }
        filterStudentIds = [queryStudentId];
      }
      if (filterStudentIds.length === 0) {
        return { status: 'success', data: [] };
      }
    } else if (queryStudentId) {
      filterStudentIds = [queryStudentId];
    }

    const institutions = typeof this.prisma.institutions?.findMany === 'function'
      ? await this.prisma.institutions.findMany({ select: { id: true, name: true, code: true } }).catch(() => [])
      : [];

    let resolvedTenantFilter: string | undefined = isCampusRole ? jwtTenantId : undefined;
    if (!isCampusRole && collegeId) {
      const matchedInst = institutions.find(
        (i: any) => i.id === collegeId || i.code === collegeId || i.name?.toLowerCase() === collegeId.toLowerCase(),
      );
      resolvedTenantFilter = matchedInst ? matchedInst.id : collegeId;
    }

    const ledgerWhere: any = {
      ...(resolvedTenantFilter ? { OR: [{ tenantId: resolvedTenantFilter }, { institutionId: resolvedTenantFilter }] } : {}),
      ...(filterStudentIds ? { studentUserId: { in: filterStudentIds } } : {}),
    };

    const ledgers = await this.prisma.studentFeeLedgers
      .findMany({
        where: ledgerWhere,
        include: {
          feeStructure: { select: { id: true, structureName: true, courseId: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 500,
      })
      .catch(() => []);

    const studentIds = Array.from(new Set(ledgers.map((l: any) => l.studentUserId).filter(Boolean)));
    const [usersList, enrollmentsList] = await Promise.all([
      studentIds.length > 0 && typeof this.prisma.users?.findMany === 'function'
        ? this.prisma.users
          .findMany({
            where: { id: { in: studentIds } },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              tenantId: true,
              studentProfile: { select: { studentCode: true } },
            },
          })
          .catch(() => [])
        : Promise.resolve([]),
      studentIds.length > 0 && typeof this.prisma.studentBatchEnrollments?.findMany === 'function'
        ? this.prisma.studentBatchEnrollments
          .findMany({
            where: { studentUserId: { in: studentIds }, status: 'ACTIVE' },
            include: { batch: { select: { id: true, name: true, courseId: true } } },
          })
          .catch(() => [])
        : Promise.resolve([]),
    ]);

    const userMap = new Map<string, any>(usersList.map((u: any) => [u.id, u]));
    const instMap = new Map<string, any>(institutions.map((i: any) => [i.id, i]));
    const enrollMap = new Map<string, any>();
    for (const e of enrollmentsList) {
      if (!enrollMap.has(e.studentUserId)) enrollMap.set(e.studentUserId, e);
    }

    const data = ledgers.map((l: any) => {
      const stu = userMap.get(l.studentUserId);
      const inst = instMap.get(l.tenantId || l.institutionId || stu?.tenantId);
      const enroll = enrollMap.get(l.studentUserId);
      const totalFees = Number(l.netPayable || l.totalFeeDue || 0);
      const paidAmount = Number(l.totalPaid || 0);
      const outstandingBalance = Math.max(0, Number(l.balanceDue ?? totalFees - paidAmount));
      const isPaid = String(l.status || '').toUpperCase() === 'PAID' || (totalFees > 0 && outstandingBalance === 0);
      return {
        id: l.id,
        studentId: l.studentUserId,
        rollNo: stu?.studentProfile?.studentCode || '',
        name: stu ? `${stu.firstName || ''} ${stu.lastName || ''}`.trim() || stu.email : 'Student',
        email: stu?.email || '',
        collegeId: l.tenantId || l.institutionId || stu?.tenantId || null,
        institutionId: l.institutionId || l.tenantId || stu?.tenantId || null,
        collegeName: inst?.name || '',
        program: l?.feeStructure?.structureName || l?.feeStructure?.name || 'Course Tuition',
        courseId: l?.feeStructure?.courseId || enroll?.batch?.courseId || null,
        batch: enroll?.batch?.name || '',
        totalFees,
        netPayable: totalFees,
        paidAmount,
        outstandingBalance,
        paymentStatus: isPaid || paidAmount > 0 ? 'PAID' : 'PENDING',
        retailFeePaid: isPaid,
        feePaid: isPaid,
      };
    });

    return { status: 'success', total: data.length, data };
  }

  @UseGuards(JwtAuthGuard)
  @Post('student-fees')
  async upsertStudentFee(@Req() req: any, @Body() body: any) {
    const userRole = (req.user?.role || '').toUpperCase();
    const allowedRoles = [
      'STUDENT',
      'PARENT',
      'SUPER_ADMIN',
      'ADMIN_HEAD',
      'FINANCE',
      'COLLEGE_ADMIN',
      'SCHOOL_ADMIN',
      'SALES',
    ];
    if (!allowedRoles.includes(userRole)) {
      throw new ForbiddenException('Insufficient permissions to update student fees.');
    }

    const clientIp = this.extractClientIp(req);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId || null;
    const isCampusRole = ['COLLEGE_ADMIN', 'SCHOOL_ADMIN'].includes(userRole);
    if (isCampusRole && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    const action = String(body?.action || '').toUpperCase();
    if (action === 'PAY_FEE') {
      const targetStudentId =
        userRole === 'STUDENT'
          ? req.user?.userId || req.user?.id || req.user?.sub
          : body?.studentId || req.user?.sub;
      if (!targetStudentId) {
        throw new BadRequestException('Student identifier is required.');
      }
      if (userRole === 'PARENT') {
        const link = await this.prisma.parentStudentLinks
          .findFirst({ where: { parentUserId: req.user?.sub, studentUserId: targetStudentId } })
          .catch(() => null);
        if (!link) {
          throw new ForbiddenException('Parent is not linked to this student.');
        }
      }

      const amountPaid = Number(body?.amountPaid ?? body?.amount ?? 0);
      const paymentRefId = String(body?.razorpayPaymentId || body?.paymentRefId || '').trim() || null;

      const settled = await this.prisma.$transaction(async (tx: any) => {
        const ledger = await this.ensureStudentLedgerUnlocked(tx, {
          studentId: targetStudentId,
          studentFeeLedgerId: body?.studentFeeLedgerId || undefined,
          tenantId: jwtTenantId,
          verifiedAmount: Number.isFinite(amountPaid) && amountPaid > 0 ? amountPaid : 0,
          currency: 'INR',
          razorpayPaymentId: paymentRefId,
          transactionNumber: paymentRefId ? `TXN-${paymentRefId.slice(-8)}` : undefined,
          receiptNumber: body?.receiptNo || null,
          paymentFor: body?.program || 'Student Fee Payment',
        });

        await this.recordPaymentAuditLog(tx, {
          tenantId: ledger?.tenantId || jwtTenantId,
          userId: targetStudentId,
          action: 'STUDENT_FEE_PAID_UNLOCKED',
          entityName: 'StudentFeeLedgers',
          entityId: ledger?.id || targetStudentId,
          newData: {
            amountPaid,
            paymentRefId,
            receiptNo: body?.receiptNo || null,
            status: ledger?.status || 'PAID',
          },
          ipAddress: clientIp,
        });

        return ledger;
      });

      const isPaid = String(settled?.status || '').toUpperCase() === 'PAID';
      return {
        status: 'success',
        data: {
          feePaid: isPaid,
          retailFeePaid: isPaid,
          ledgerId: settled?.id || null,
          ledger: settled,
        },
      };
    }

    // Create/register unpaid/initial student fee ledger (Admin / Finance / Sales only)
    if (['STUDENT', 'PARENT'].includes(userRole)) {
      throw new ForbiddenException('Students and parents cannot create custom fee ledgers.');
    }

    let resolvedStudentId = body?.studentId || body?.studentUserId || null;
    if (!resolvedStudentId && body?.email && typeof this.prisma.users?.findFirst === 'function') {
      const u = await this.prisma.users
        .findFirst({ where: { email: String(body.email).toLowerCase().trim() }, select: { id: true, tenantId: true } })
        .catch(() => null);
      resolvedStudentId = u?.id || null;
    }
    if (!resolvedStudentId) {
      throw new BadRequestException('Target studentId or valid email is required.');
    }

    const totalDue = Number(body?.courseFee ?? body?.totalFeeDue ?? body?.netPayable ?? 0);
    const amountPaid = Number(body?.amountPaid ?? 0);
    const balanceDue = amountPaid > 0 ? 0 : Math.max(0, totalDue);
    const status = amountPaid > 0 ? 'PAID' : 'PENDING';
    const tenantId = isCampusRole ? jwtTenantId : body?.collegeId || jwtTenantId || null;

    const ledger = await this.prisma.$transaction(async (tx: any) => {
      const existing = await tx.studentFeeLedgers.findFirst({
        where: { studentUserId: resolvedStudentId },
        orderBy: { createdAt: 'desc' },
      });
      const rec = existing
        ? await tx.studentFeeLedgers.update({
          where: { id: existing.id },
          data: {
            totalFeeDue: totalDue > 0 ? totalDue : existing.totalFeeDue,
            netPayable: totalDue > 0 ? totalDue : existing.netPayable,
            totalPaid: amountPaid > 0 ? amountPaid : existing.totalPaid,
            balanceDue: totalDue > 0 ? balanceDue : existing.balanceDue,
            status: existing.status === 'PAID' ? 'PAID' : status,
          },
        })
        : await tx.studentFeeLedgers.create({
          data: {
            tenantId,
            institutionId: tenantId,
            studentUserId: resolvedStudentId,
            totalFeeDue: totalDue,
            scholarshipAmount: 0,
            netPayable: totalDue,
            totalPaid: amountPaid,
            balanceDue,
            status,
          },
        });

      await this.recordPaymentAuditLog(tx, {
        tenantId,
        userId: req.user?.sub || resolvedStudentId,
        action: 'STUDENT_FEE_LEDGER_UPSERT',
        entityName: 'StudentFeeLedgers',
        entityId: rec.id,
        newData: { studentUserId: resolvedStudentId, totalDue, amountPaid, status: rec.status },
        ipAddress: clientIp,
      });

      return rec;
    });

    return {
      status: 'success',
      data: {
        ledgerId: ledger.id,
        feePaid: ledger.status === 'PAID',
        retailFeePaid: ledger.status === 'PAID',
        ledger,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('retail-fee-paid')
  async markRetailFeePaid(
    @Req() req: any,
    @Body() body: { amountPaid?: number; amount?: number; receiptNo?: string; paymentRefId?: string; razorpayPaymentId?: string; courseId?: string },
  ) {
    const userId = req.user?.userId || req.user?.id || req.user?.sub;
    if (!userId) {
      throw new ForbiddenException('Authentication required.');
    }

    const clientIp = this.extractClientIp(req);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId || null;
    let amount = Number(body?.amountPaid ?? body?.amount ?? 0);

    // Parallel lookup for courseFee fallback and user tenant if needed
    const [feeRows, userRow] = await Promise.all([
      amount <= 0 && body?.courseId && typeof this.prisma.$queryRawUnsafe === 'function'
        ? this.prisma
          .$queryRawUnsafe<any[]>('SELECT "courseFee" FROM "Courses" WHERE id = $1 LIMIT 1', body.courseId)
          .catch(() => [] as any[])
        : Promise.resolve([] as any[]),
      !jwtTenantId && typeof this.prisma.users?.findUnique === 'function'
        ? this.prisma.users.findUnique({ where: { id: userId }, select: { tenantId: true } }).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (amount <= 0 && feeRows?.[0]?.courseFee) {
      amount = Number(feeRows[0].courseFee || 0);
    }
    const resolvedTenantId = jwtTenantId || userRow?.tenantId || null;
    const gatewayTxnId = (body?.razorpayPaymentId || body?.paymentRefId || '').trim() || null;

    const settled = await this.prisma.$transaction(async (tx: any) => {
      const existing = await tx.studentFeeLedgers
        .findFirst({ where: { studentUserId: userId }, orderBy: { updatedAt: 'desc' } })
        .catch(() => null);

      const wasAlreadyPaid = existing?.status === 'PAID' && Number(existing?.balanceDue ?? 0) === 0;
      let ledger = existing;

      if (existing) {
        if (!wasAlreadyPaid) {
          const due = Number(existing.netPayable || existing.totalFeeDue || amount);
          const settledPaid = Math.max(due, Number(existing.totalPaid || 0), amount);
          ledger = await tx.studentFeeLedgers.update({
            where: { id: existing.id },
            data: {
              totalPaid: settledPaid,
              balanceDue: 0,
              status: 'PAID',
            },
          });
        }
      } else {
        ledger = await tx.studentFeeLedgers.create({
          data: {
            tenantId: resolvedTenantId,
            institutionId: resolvedTenantId,
            studentUserId: userId,
            totalFeeDue: amount,
            scholarshipAmount: 0,
            netPayable: amount,
            totalPaid: amount,
            balanceDue: 0,
            status: 'PAID',
          },
        });
      }

      if (gatewayTxnId && typeof tx.feePaymentTransactions?.findFirst === 'function') {
        const existingFeeTxn = await tx.feePaymentTransactions
          .findFirst({ where: { paymentGatewayTxnId: gatewayTxnId } })
          .catch(() => null);
        if (!existingFeeTxn && typeof tx.feePaymentTransactions?.create === 'function') {
          await tx.feePaymentTransactions.create({
            data: {
              tenantId: ledger.tenantId || resolvedTenantId,
              studentFeeLedgerId: ledger.id,
              studentUserId: userId,
              institutionId: ledger.institutionId || resolvedTenantId,
              transactionReference:
                body?.paymentRefId ||
                `RET-TXN-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`,
              paymentGatewayTxnId: gatewayTxnId,
              amount: Number(ledger.totalPaid || amount),
              currency: 'INR',
              paymentMethod: 'RAZORPAY_GATEWAY',
              paymentStatus: 'SUCCESS',
              receiptNumber: body?.receiptNo || null,
              notes: 'Retail Course Fee Unlock',
            },
          });
        }
      }

      await this.recordPaymentAuditLog(tx, {
        tenantId: ledger.tenantId || resolvedTenantId,
        userId,
        action: wasAlreadyPaid ? 'RETAIL_FEE_PAID_IDEMPOTENT' : 'RETAIL_FEE_PAID_UNLOCK',
        entityName: 'StudentFeeLedgers',
        entityId: ledger.id,
        newData: {
          razorpayPaymentId: gatewayTxnId,
          receiptNo: body?.receiptNo || null,
          courseId: body?.courseId || null,
          amount: Number(ledger.totalPaid || amount),
          status: 'PAID',
        },
        ipAddress: clientIp,
      });

      return { ledger, wasAlreadyPaid };
    });

    if (!settled.wasAlreadyPaid) {
      PortalsDataController.broadcastEvent('STUDENT_FEE_PAYMENT_SUCCESS', {
        studentId: userId,
        paymentId: gatewayTxnId,
        receiptNo: body?.receiptNo || null,
        amount: Number(settled.ledger.totalPaid || amount),
        retailFeePaid: true,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      status: 'success',
      ...(settled.wasAlreadyPaid ? { idempotent: true } : {}),
      data: {
        feePaid: true,
        retailFeePaid: true,
        ledgerId: settled.ledger.id,
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  async changePassword(
    @Req() req: any,
    @Body()
    body: {
      email?: string;
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    },
  ) {
    const email = String(body?.email || req.user?.email || '').trim().toLowerCase();
    const currentPassword = String(body?.currentPassword || '');
    const newPassword = String(body?.newPassword || '');
    const confirmPassword = String(body?.confirmPassword || '');

    if (!email || !currentPassword || !newPassword) {
      throw new BadRequestException('Email, current password, and new password are required.');
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      throw new BadRequestException('New password and confirmation password do not match.');
    }
    if (newPassword.length < 6) {
      throw new BadRequestException('New password must be at least 6 characters long.');
    }

    const user = await this.prisma.users.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, email: true, passwordHash: true },
    });
    if (!user) {
      throw new NotFoundException('Account not found for the given email.');
    }

    const matches = user.passwordHash ? await bcrypt.compare(currentPassword, user.passwordHash) : false;
    if (!matches) {
      throw new BadRequestException('Old password does not match our records.');
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.users.update({
      where: { id: user.id },
      data: { passwordHash: nextHash },
    });

    return {
      status: 'success',
      message: 'Password updated successfully.',
    };
  }
}




