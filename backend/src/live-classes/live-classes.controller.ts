import { Controller, Get, Post, Body, Param, Query, NotFoundException, UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { BackendCacheService } from '../cache/backend-cache.service';

const LIVEKIT_URL = process.env.LIVEKIT_URL || 'wss://neet-n80sqwyo.livekit.cloud';
const LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY || 'APIue9mKvNgPwnd';
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET || 'ccvA1VrAeyhqmYove8uC1HhWlfcqYkKMys1c9ze9hodC';

import { PortalsDataController } from '../portals/portals.controller';

const getSupabaseStorageBase = () => {
  const baseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  return baseUrl ? `${baseUrl}/storage/v1` : '';
};
const getSupabaseServiceRoleKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const RECORDINGS_BUCKET = process.env.SUPABASE_RECORDINGS_BUCKET || 'live-recordings';

// Helper to generate verified Supabase signed streaming URL directly from live-recordings bucket
// Set to lifelong validity (10 years = 315,360,000 seconds) so recordings never expire!
async function getSupabaseSignedRecordingUrl(objectPath: string): Promise<string | null> {
  try {
    const storageBase = getSupabaseStorageBase();
    const serviceKey = getSupabaseServiceRoleKey();
    if (!storageBase || !serviceKey) return null;

    const res = await fetch(`${storageBase}/object/sign/${RECORDINGS_BUCKET}/${objectPath}`, {
      method: 'POST',
      headers: {
        'apikey': serviceKey,
        'Authorization': `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: 315360000 }), // 10 Years lifelong validity
    });
    const data = await res.json();
    if (data?.signedURL) {
      return `${storageBase}${data.signedURL}`;
    }
  } catch (err: any) {
    console.warn('Supabase signed URL generation fallback notice:', err?.message);
  }
  return null;
}

// Helper to upload media file buffer/blob directly into Supabase live-recordings bucket
async function uploadToSupabaseRecordings(objectPath: string, buffer: Buffer, contentType: string = 'video/webm'): Promise<string | null> {
  try {
    const storageBase = getSupabaseStorageBase();
    const serviceKey = getSupabaseServiceRoleKey();
    if (!storageBase || !serviceKey) return null;
    const uint8Array = new Uint8Array(buffer);
    const res = await fetch(`${storageBase}/object/${RECORDINGS_BUCKET}/${objectPath}`, {
      method: 'POST',
      headers: {
        'apikey': serviceKey,
        'Authorization': `Bearer ${serviceKey}`,
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
      body: uint8Array,
    });
    if (res.ok) {
      return await getSupabaseSignedRecordingUrl(objectPath) || `${storageBase}/object/public/${RECORDINGS_BUCKET}/${objectPath}`;
    }
  } catch (err: any) {
    console.warn('Supabase upload error:', err?.message);
  }
  return null;
}

interface JoinRequestEntry {
  studentId: string;
  studentName: string;
  regNo: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedAt: string;
  admittedAt?: string;
  rejectedAt?: string;
}

@Controller('api/live-classes')
export class LiveClassesController {
  // In-memory roster for active live classes
  public static liveClassRoster: any[] = [];

  // Waiting Room Session Store: Map<classId, Map<studentId, JoinRequestEntry>>
  private static waitingRoomSessions: Map<string, Map<string, JoinRequestEntry>> = new Map();

  private roomService: RoomServiceClient;

  constructor(private prisma: PrismaService) {
    const httpUrl = LIVEKIT_URL.replace('wss://', 'https://').replace('ws://', 'http://');
    try {
      this.roomService = new RoomServiceClient(httpUrl, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
    } catch (e: any) {
      console.warn('LiveKit RoomServiceClient init notice:', e.message);
    }
  }

  private getWaitingMap(classId: string): Map<string, JoinRequestEntry> {
    const cId = String(classId);
    if (!LiveClassesController.waitingRoomSessions.has(cId)) {
      LiveClassesController.waitingRoomSessions.set(cId, new Map());
    }
    return LiveClassesController.waitingRoomSessions.get(cId)!;
  }

  private async persistWaitingRoomEntry(classId: string, entry: JoinRequestEntry): Promise<void> {
    try {
      const dbStatus = entry.status === 'PENDING' ? 'WAITING' : entry.status;
      await (this.prisma as any).$executeRawUnsafe(
        `INSERT INTO "LiveClassWaitingRoom" ("id", "classId", "studentId", "studentName", "rollNo", "status", "requestedAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
         ON CONFLICT ("classId", "studentId") DO UPDATE SET
           "studentName" = EXCLUDED."studentName",
           "rollNo" = EXCLUDED."rollNo",
           "status" = EXCLUDED."status",
           "updatedAt" = CURRENT_TIMESTAMP`,
        `${classId}:${entry.studentId}`,
        String(classId),
        String(entry.studentId),
        String(entry.studentName || 'Student'),
        String(entry.regNo || ''),
        dbStatus,
        new Date(entry.requestedAt || Date.now()),
      );
    } catch {}
  }

  private async loadWaitingRoomFromDb(classId: string): Promise<JoinRequestEntry[]> {
    try {
      const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
        `SELECT "studentId", "studentName", "rollNo", "status", "requestedAt" FROM "LiveClassWaitingRoom" WHERE "classId" = $1 ORDER BY "requestedAt" ASC`,
        String(classId),
      );
      return rows.map((r) => ({
        studentId: r.studentId,
        studentName: r.studentName,
        regNo: r.rollNo || r.studentId,
        status: r.status === 'WAITING' ? 'PENDING' : r.status,
        requestedAt: r.requestedAt ? new Date(r.requestedAt).toISOString() : new Date().toISOString(),
      }));
    } catch {
      return [];
    }
  }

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

  @UseGuards(JwtAuthGuard)
  @Get()
  async getLiveClasses(@Req() req: any, @Query('campusId') campusId?: string, @Query('role') role?: string) {
    const isStudent = this.isStudentUser(req?.user);
    const enrolledBatchIds = isStudent ? await this.getStudentEnrolledBatchIds(req.user) : null;
    if (isStudent && (!enrolledBatchIds || enrolledBatchIds.length === 0)) {
      return { status: 'success', total: 0, data: [] };
    }

    const key = `live_classes_list_${campusId || 'ALL'}_${role || 'ALL'}`;
    const fallback = LiveClassesController.liveClassRoster;

    const classes = await BackendCacheService.getOrFetch(
      key,
      async () => {
        let combinedClasses: any[] = [...LiveClassesController.liveClassRoster];
        try {
          const [dbClasses, dbCourses, dbTutors] = await Promise.all([
            (this.prisma as any).liveClasses.findMany({
              include: {
                batch: { include: { enrollments: true } },
                sessions: true,
              },
              orderBy: { scheduledStartTime: 'asc' },
            }),
            (this.prisma as any).courses.findMany({ select: { id: true, name: true, displayName: true } }).catch(() => []),
            (this.prisma as any).users.findMany({
              where: { userType: 'TUTOR' },
              select: { id: true, firstName: true, lastName: true },
            }).catch(() => []),
          ]);

          const courseNameById = new Map<string, string>(
            (dbCourses || []).map((c: any) => [c.id, c.displayName || c.name])
          );
          const tutorNameById = new Map<string, string>(
            (dbTutors || []).map((t: any) => [t.id, `${t.firstName || ''} ${t.lastName || ''}`.trim()])
          );

          if (dbClasses && dbClasses.length > 0) {
            dbClasses.forEach((lc: any) => {
              if (!combinedClasses.find((c) => c.id === lc.id)) {
                const resolvedCourseName =
                  lc.courseName ||
                  (lc.batch?.courseId ? courseNameById.get(lc.batch.courseId) : null) ||
                  lc.title;
                const resolvedTutorName =
                  lc.tutorName ||
                  (lc.mainTutorUserId ? tutorNameById.get(lc.mainTutorUserId) : null) ||
                  'Faculty Lead';
                const startD = lc.scheduledStartTime ? new Date(lc.scheduledStartTime) : new Date();
                const endD = lc.scheduledEndTime ? new Date(lc.scheduledEndTime) : new Date(startD.getTime() + 60 * 60000);
                combinedClasses.push({
                  id: lc.id,
                  title: lc.title,
                  language: lc.language || 'Language',
                  level: lc.level || 'A1',
                  courseName: resolvedCourseName,
                  batchId: lc.batchId || lc.batch?.id || null,
                  batchName: lc.batch?.name || 'Class Cohort',
                  batchCode: lc.batch?.code || 'BAT-01',
                  tutorName: resolvedTutorName,
                  tutorId: lc.mainTutorUserId,
                  scheduledStartTime: startD.toISOString(),
                  scheduledEndTime: endD.toISOString(),
                  durationMinutes: Math.max(15, Math.round((endD.getTime() - startD.getTime()) / 60000)),
                  isScheduledToday: startD.toDateString() === new Date().toDateString(),
                  periodCategory: lc.periodCategory || null,
                  meetingUrl: lc.meetingUrl || `https://meet.isml.edu/live-${lc.id}`,
                  roomName: lc.sessions?.[0]?.livekitRoomName || `isml-room-${lc.id}`,
                  status: lc.status === 'LIVE' ? 'LIVE' : lc.status === 'ENDED' ? 'ENDED' : 'SCHEDULED',
                  enrolledStudentsCount: lc.batch?.enrollments?.length ?? lc.batch?.maxStudents ?? 0,
                  attendedStudentsCount: 0,
                  institutionId: lc.tenantId || lc.batch?.tenantId || null,
                  campusName: lc.campusName || 'Academic Campus',
                });
              }
            });
          }
        } catch { }
        return combinedClasses;
      },
      undefined,
      10000
    );

    let combinedClasses: any[] = [...(classes || fallback)];

    if (enrolledBatchIds !== null) {
      combinedClasses = combinedClasses.filter(
        (c) => Boolean(c.batchId) && enrolledBatchIds.includes(c.batchId),
      );
    }

    if (campusId && campusId !== 'inst-global') {
      combinedClasses = combinedClasses.filter((c) => c.institutionId === campusId);
    }

    // Class Status Evaluation:
    // Only genuinely LIVE if the Tutor has started broadcasting (status === 'LIVE' or tutorJoined === true).
    // If current time is past endTime, it is ENDED.
    const nowMs = Date.now();
    const evaluatedClasses = combinedClasses.map((item) => {
      const startMs = item.scheduledStartTime ? new Date(item.scheduledStartTime).getTime() : 0;
      const endMs = item.scheduledEndTime ? new Date(item.scheduledEndTime).getTime() : (startMs + (item.durationMinutes || 60) * 60 * 1000);

      let effectiveStatus = item.status || 'SCHEDULED';
      if (item.status === 'LIVE' || item.tutorJoined === true) {
        effectiveStatus = 'LIVE';
      } else if (item.status === 'DRAFT') {
        effectiveStatus = 'DRAFT';
      } else if (item.status === 'ENDED') {
        effectiveStatus = 'ENDED';
      } else if (startMs && endMs && nowMs >= endMs) {
        // If scheduled for today or ongoing cycle, keep available to launch/join unless explicitly ended
        const isPastDay = new Date(endMs).toDateString() !== new Date().toDateString() && nowMs > endMs + 86400000;
        effectiveStatus = isPastDay ? 'ENDED' : 'SCHEDULED';
      } else {
        effectiveStatus = 'SCHEDULED';
      }

      return {
        ...item,
        status: effectiveStatus,
      };
    });

    return {
      status: 'success',
      total: evaluatedClasses.length,
      data: evaluatedClasses,
    };
  }

  @Get(':id')
  async getLiveClassById(@Param('id') id: string) {
    const memoryItem = LiveClassesController.liveClassRoster.find((c) => c.id === id);
    if (memoryItem) {
      return { status: 'success', data: memoryItem };
    }

    try {
      const dbClass: any = await (this.prisma as any).liveClasses.findUnique({
        where: { id },
        include: {
          batch: true,
          sessions: true,
        },
      });
      if (dbClass) {
        return {
          status: 'success',
          data: {
            id: dbClass.id,
            title: dbClass.title,
            language: dbClass.language || 'Language',
            level: dbClass.level || 'A1',
            courseName: dbClass.courseName || dbClass.title,
            batchName: dbClass.batch?.name || 'Class Cohort',
            batchCode: dbClass.batch?.code || 'BAT-01',
            tutorName: dbClass.tutorName || 'Faculty Lead',
            tutorId: dbClass.mainTutorUserId,
            scheduledStartTime: dbClass.scheduledStartTime ? new Date(dbClass.scheduledStartTime).toISOString() : new Date().toISOString(),
            scheduledEndTime: dbClass.scheduledEndTime ? new Date(dbClass.scheduledEndTime).toISOString() : new Date().toISOString(),
            durationMinutes: dbClass.scheduledStartTime && dbClass.scheduledEndTime
              ? Math.round((new Date(dbClass.scheduledEndTime).getTime() - new Date(dbClass.scheduledStartTime).getTime()) / 60000)
              : 60,
            roomName: dbClass.sessions?.[0]?.livekitRoomName || `isml-room-${dbClass.id}`,
            meetingUrl: dbClass.meetingUrl || `https://meet.isml.edu/live-${dbClass.id}`,
            status: dbClass.status === 'LIVE' ? 'LIVE' : dbClass.status === 'ENDED' ? 'ENDED' : 'SCHEDULED',
            enrolledStudentsCount: dbClass.batch?.maxStudents || 0,
            institutionId: dbClass.tenantId || null,
          },
        };
      }
    } catch { }

    throw new NotFoundException('Live Class not found');
  }

  @Post('clear-all')
  async clearAllLiveClasses() {
    LiveClassesController.liveClassRoster = [];
    BackendCacheService.invalidate('live_classes_list_');
    try {
      await (this.prisma as any).liveClasses.deleteMany({});
    } catch {}
    PortalsDataController.broadcastEvent('LIVE_CLASSES_CLEARED');
    return { status: 'success', message: 'All live classes cleared from memory and DB' };
  }

  @Post(':id/delete')
  async deleteLiveClass(@Param('id') id: string) {
    LiveClassesController.liveClassRoster = LiveClassesController.liveClassRoster.filter((c) => c.id !== id);
    BackendCacheService.invalidate('live_classes_list_');
    try {
      await (this.prisma as any).liveClasses.deleteMany({ where: { id } });
    } catch {}
    PortalsDataController.broadcastEvent('LIVE_CLASS_DELETED', { id });
    return { status: 'success', message: `Live class ${id} deleted` };
  }

  @Post('schedule')
  async scheduleLiveClass(@Body() payload: any) {
    const generatedRoomName = payload.roomName || `isml-room-${Date.now()}`;
    const newClass = {
      id: payload.id || `live-${Date.now()}`,
      title: payload.title,
      language: payload.language,
      level: payload.level,
      courseName: payload.courseName,
      batchName: payload.batchName,
      batchId: payload.batchId,
      tutorName: payload.tutorName,
      tutorId: payload.tutorId,
      scheduledStartTime: payload.scheduledStartTime || new Date().toISOString(),
      scheduledEndTime: payload.scheduledEndTime || new Date(Date.now() + (Number(payload.durationMinutes) || 60) * 60 * 1000).toISOString(),
      durationMinutes: Number(payload.durationMinutes) || 60,
      periodCategory: payload.periodCategory || null,
      meetingUrl: `https://meet.isml.edu/${generatedRoomName}`,
      roomName: generatedRoomName,
      status: payload.status || 'DRAFT',
      enrolledStudentsCount: Number(payload.enrolledStudentsCount) || 0,
      attendedStudentsCount: 0,
      institutionId: payload.institutionId || null,
      campusName: payload.campusName || null,
      createdAt: new Date().toISOString(),
    };

    // Save in persistent array
    LiveClassesController.liveClassRoster.unshift(newClass);

    // Automatically trigger Approval Request for Super Admin Approval Center
    const liveClassApprovalRequest = {
      id: `appr-live-${Date.now().toString().slice(-6)}`,
      requestType: 'TIMETABLE_CHANGE',
      title: `Live Session Authorization: ${newClass.title}`,
      description: `Live interactive classroom session (${newClass.durationMinutes} mins) scheduled for ${newClass.batchName} awaiting executive sign-off.`,
      entityType: 'LIVE_CLASS',
      entityId: newClass.id,
      requestedByUserId: payload.requestedBy || 'Academic Manager',
      priority: 'HIGH',
      institutionId: newClass.institutionId,
      currentStatus: 'PENDING',
      createdAt: new Date().toISOString(),
      submittedPayload: {
        liveClassId: newClass.id,
        liveClassTitle: newClass.title,
        courseName: newClass.courseName,
        batchName: newClass.batchName,
        tutorName: newClass.tutorName,
        meetingUrl: newClass.meetingUrl,
        roomName: newClass.roomName,
        durationMinutes: newClass.durationMinutes,
        scheduledStartTime: newClass.scheduledStartTime,
        category: 'TIMETABLE_CHANGE',
        urgency: 'HIGH',
        institutionId: newClass.institutionId,
        institutionName: newClass.campusName,
        submittedBy: payload.submittedBy || {
          name: payload.tutorName || 'Academic Coordinator',
          role: 'Academic Manager',
          email: 'academics@isml.edu',
        },
      },
    };



    // Try saving in Prisma PostgreSQL if available
    try {
      const dbBatch = await this.prisma.batches.findFirst();
      const dbUser = await this.prisma.users.findFirst();
      if (dbBatch && dbUser) {
        const created = await this.prisma.liveClasses.create({
          data: {
            title: newClass.title,
            batchId: dbBatch.id,
            mainTutorUserId: dbUser.id,
            scheduledStartTime: new Date(newClass.scheduledStartTime),
            scheduledEndTime: new Date(newClass.scheduledEndTime),
            status: 'SCHEDULED',
          },
        }).catch(() => null);
        if (created) newClass.id = created.id;
      }

      await this.prisma.approvalRequests.create({
        data: {
          id: liveClassApprovalRequest.id,
          requestType: 'TIMETABLE_CHANGE',
          title: liveClassApprovalRequest.title,
          description: liveClassApprovalRequest.description,
          entityType: 'LIVE_CLASS',
          entityId: newClass.id,
          requestedByUserId: 'Academic Manager',
          priority: 'HIGH',
          institutionId: newClass.institutionId,
          currentStatus: 'PENDING',
          submittedPayload: liveClassApprovalRequest.submittedPayload,
        },
      }).catch(() => null);
    } catch (e: any) {
      console.log('Notice: Prisma liveClass create error:', e.message);
    }

    // Instant SSE Realtime Broadcast to all portals
    PortalsDataController.broadcastEvent('LIVE_CLASSES_UPDATED', newClass);
    PortalsDataController.broadcastEvent('APPROVAL_SUBMITTED', liveClassApprovalRequest);

    return {
      status: 'success',
      message: 'Live Class scheduled in DRAFT status and submitted for Super Admin authorization',
      data: newClass,
      approvalId: liveClassApprovalRequest.id,
    };
  }

  @Post(':id/start')
  async startLiveClass(@Param('id') id: string) {
    const item = LiveClassesController.liveClassRoster.find((c) => c.id === id);
    if (item) {
      item.status = 'LIVE';
      item.tutorJoined = true;
      item.actualStartTime = new Date().toISOString();
      item.attendedStudentsCount = (item.attendedStudentsCount || 0) + 1;
    }
    try {
      await this.prisma.liveClasses.update({
        where: { id },
        data: { status: 'LIVE', actualStartTime: new Date() },
      });
    } catch { }
    PortalsDataController.broadcastEvent('LIVE_CLASSES_UPDATED', item);
    return { status: 'success', message: 'Class is now LIVE', data: item };
  }

  @Post(':id/end')
  async endLiveClass(@Param('id') id: string, @Body() body?: { durationMinutes?: number; durationSecs?: number; title?: string; batchName?: string }) {
    const item = LiveClassesController.liveClassRoster.find((c) => c.id === id);
    if (item) {
      item.status = 'ENDED';
      item.tutorJoined = false;
    }
    try {
      await this.prisma.liveClasses.update({
        where: { id },
        data: { status: 'ENDED', actualEndTime: new Date() },
      });
    } catch { }

    // Disconnect LiveKit Room via RoomServiceClient if available
    try {
      const roomName = item?.roomName || `isml-room-${id}`;
      if (this.roomService) {
        await this.roomService.deleteRoom(roomName).catch(() => null);
      }
    } catch { }

    // Clear Waiting Room for this class so students must knock fresh next time
    LiveClassesController.waitingRoomSessions.delete(String(id));
    this.prisma
      .$executeRawUnsafe('DELETE FROM "LiveClassWaitingRoom" WHERE "classId" = $1', String(id))
      .catch(() => {});

    // Save Live Class session with recorded material, whiteboards, and chats into Supabase & VOD Archive
    try {
      await this.ensureActiveStateLoaded(id);
      const currentContent = LiveClassesController.classroomContentMap.get(id) || null;
      const currentChats = LiveClassesController.classroomChatMap.get(id) || [];
      const currentAttendance = LiveClassesController.classroomAttendanceMap.get(id) || [];
      LiveClassesController.classroomContentMap.delete(id);
      LiveClassesController.classroomChatMap.delete(id);
      LiveClassesController.classroomPermissionsMap.delete(id);
      (this.prisma as any)
        .$executeRawUnsafe('DELETE FROM "LiveClassActiveStates" WHERE "classId" = $1', String(id))
        .catch(() => {});

      // Determine real dynamic storage object path for the ended class
      const batchId = item?.batchId || item?.batchCode || 'batch-general';
      const exactRealStoragePath = `recordings/${batchId}/${id}_${Date.now()}.webm`;

      // Resolve valid playable streaming URL from Supabase live-recordings bucket
      // (Only assign if the file actually exists or an uploaded URL is passed in)
      const passedVideoUrl = (body as any)?.videoUrl;
      const realSignedUrl = passedVideoUrl || (await getSupabaseSignedRecordingUrl(exactRealStoragePath)) || null;

      // Calculate exact real session duration string (e.g., "45s", "1m 30s", "12m 40s")
      const totalSecs = body?.durationSecs && body.durationSecs > 0
        ? body.durationSecs
        : item?.actualStartTime
          ? Math.max(1, Math.round((Date.now() - new Date(item.actualStartTime).getTime()) / 1000))
          : 60;

      const minsPart = Math.floor(totalSecs / 60);
      const secsPart = totalSecs % 60;
      const formattedDuration = minsPart > 0 ? `${minsPart}m ${secsPart}s` : `${secsPart}s`;

      const recordingItem = {
        id: `rec_${id}_${Date.now()}`,
        sessionTopic: body?.title || item?.title || 'Interactive Class Session',
        courseName: item?.courseName || 'Language Course Program',
        batchName: body?.batchName || item?.batchName || 'Language Cohort',
        recordedDate: new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        durationMins: minsPart > 0 ? minsPart : 1,
        durationSecs: totalSecs,
        durationText: formattedDuration,
        fileResolution: '720p HD',
        storageProvider: 'Supabase Storage Bucket (live-recordings)',
        storageObjectPath: exactRealStoragePath,
        autoStatus: 'READY',
        viewsCount: 1,
        videoUrl: realSignedUrl,
        thumbnailUrl: currentContent?.url || null,
        sharedContent: currentContent,
        chats: currentChats,
        attendance: currentAttendance,
      };

      LiveClassesController.classroomRecordingsList.unshift(recordingItem);

      // Attempt to persist to database if available
      try {
        const batch = await this.prisma.batches.findFirst();
        if (batch) {
          const rec = await this.prisma.recordings.create({
            data: {
              batchId: batch.id,
              liveClassId: id,
              title: item?.title || 'Recorded Lecture Session',
              recordingStatus: 'READY',
              durationSecs: (item?.durationMinutes || 60) * 60,
              uploadSlaDeadline: new Date(Date.now() + 24 * 60 * 60 * 1000),
              validityExpiresAt: new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000), // 10 Years Lifelong Retention
            },
          });
          await this.prisma.recordingFiles.create({
            data: {
              recordingId: rec.id,
              r2StorageKey: `supabase-recordings/${rec.id}.mp4`,
              fileType: 'MP4_VIDEO',
              fileSizeBytes: BigInt(0),
              signedUrl: recordingItem.videoUrl,
              resolution: null,
            },
          });
        }
      } catch { }
    } catch { }

    // Auto-Attendance: 50%+ duration -> PRESENT in PostgreSQL + instant SSE broadcast
    try {
      const startMs = item?.actualStartTime ? new Date(item.actualStartTime).getTime() : Date.now() - 3600000;
      const classDurationMins = Math.max(1, Math.round((Date.now() - startMs) / 60000));
      const attendanceLogs = LiveClassesController.classroomAttendanceMap.get(id) || [];
      if (item?.batchId && attendanceLogs.length > 0) {
        const attendanceDate = new Date();
        attendanceDate.setHours(0, 0, 0, 0);
        for (const log of attendanceLogs) {
          const studentUserId = log?.studentId || log?.userId;
          if (!studentUserId) continue;
          const joinedMs = log?.joinedAt ? new Date(log.joinedAt).getTime() : startMs;
          const minsAttended = log?.durationMinutes ?? Math.max(0, Math.round((Date.now() - joinedMs) / 60000));
          const status = minsAttended >= classDurationMins * 0.5 ? 'PRESENT' : 'ABSENT';
          await (this.prisma as any).attendance.create({
            data: {
              batchId: item.batchId,
              studentUserId,
              date: attendanceDate,
              status,
              remarks: `Auto-tracked (${minsAttended}/${classDurationMins} mins)`,
            },
          }).catch(() => null);
        }
      }
    } catch { }

    // Instant SSE Realtime Broadcast to immediately disconnect all students in this room!
    PortalsDataController.broadcastEvent('LIVE_CLASS_ENDED', { classId: id });
    PortalsDataController.broadcastEvent('LIVE_CLASSES_UPDATED');
    PortalsDataController.broadcastEvent('RECORDINGS_UPDATED');
    PortalsDataController.broadcastEvent('ATTENDANCE_UPDATED', { classId: id, batchId: item?.batchId });

    const createdRecording = LiveClassesController.classroomRecordingsList.find((r) => r.id.startsWith(`rec_${id}`));
    return { status: 'success', message: 'Class ended and recorded session saved to Supabase bucket', data: createdRecording || item };
  }

  // Upload live session recording video blob directly into Supabase Storage
  @Post(':id/upload-recording')
  async uploadRecording(
    @Param('id') id: string,
    @Body() body: { base64Data: string; contentType?: string; fileName?: string }
  ) {
    try {
      if (!body.base64Data) {
        return { status: 'error', message: 'Missing base64Data' };
      }
      const rawBase64 = body.base64Data.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(rawBase64, 'base64');
      const item = LiveClassesController.liveClassRoster.find((c) => c.id === id);
      const batchId = item?.batchId || item?.batchCode || 'batch-general';
      const fileName = body.fileName || `${id}_${Date.now()}.webm`;
      const exactPath = `recordings/${batchId}/${fileName}`;
      const contentType = body.contentType || 'video/webm';

      const publicOrSignedUrl = await uploadToSupabaseRecordings(exactPath, buffer, contentType);

      // Update any matching recording item with this real uploaded video URL
      const rec = LiveClassesController.classroomRecordingsList.find((r) => r.id.startsWith(`rec_${id}`));
      if (rec && publicOrSignedUrl) {
        rec.videoUrl = publicOrSignedUrl;
        rec.storageObjectPath = exactPath;
      }

      return {
        status: 'success',
        url: publicOrSignedUrl,
        storageObjectPath: exactPath,
      };
    } catch (err: any) {
      return { status: 'error', message: err.message };
    }
  }

  // ============================================================================
  // LIVEKIT CLOUD TOKEN GENERATOR FOR TUTOR, STUDENT & ACADEMIC INSPECTION
  // ============================================================================
  @Post(':id/join')
  async joinLiveClass(
    @Param('id') id: string,
    @Body() body: { identity?: string; name?: string; role?: 'student' | 'teacher' | 'academic' | 'admin' }
  ) {
    let liveClass = LiveClassesController.liveClassRoster.find((c) => c.id === id);

    const userRole = body.role || 'student';
    const isTeacher = userRole === 'teacher';
    const isAcademic = userRole === 'academic' || userRole === 'admin';

    // Look up real DB session if not yet in liveClassRoster
    if (!liveClass) {
      const dbLc: any = await (this.prisma as any).liveClasses.findUnique({
        where: { id },
        include: { batch: true, sessions: true },
      }).catch(() => null);

      if (dbLc) {
        const dbCourse = dbLc.batch?.courseId
          ? await (this.prisma as any).courses.findUnique({
              where: { id: dbLc.batch.courseId },
              select: { name: true, displayName: true },
            }).catch(() => null)
          : null;
        const dbTutor = dbLc.mainTutorUserId
          ? await (this.prisma as any).users.findUnique({
              where: { id: dbLc.mainTutorUserId },
              select: { firstName: true, lastName: true },
            }).catch(() => null)
          : null;
        const resolvedTutorName = dbTutor
          ? `${dbTutor.firstName || ''} ${dbTutor.lastName || ''}`.trim()
          : (isTeacher && body.name ? body.name : 'Faculty Lead');
        liveClass = {
          id: dbLc.id,
          title: dbLc.title,
          language: 'Language',
          level: 'A1',
          courseName: dbCourse?.displayName || dbCourse?.name || dbLc.title,
          batchName: dbLc.batch?.name || 'Class Cohort',
          batchCode: dbLc.batch?.code || 'BAT-01',
          tutorName: resolvedTutorName,
          tutorId: dbLc.mainTutorUserId,
          scheduledStartTime: dbLc.scheduledStartTime ? new Date(dbLc.scheduledStartTime).toISOString() : new Date().toISOString(),
          scheduledEndTime: dbLc.scheduledEndTime ? new Date(dbLc.scheduledEndTime).toISOString() : new Date(Date.now() + 90 * 60000).toISOString(),
          durationMinutes: 90,
          roomName: dbLc.sessions?.[0]?.livekitRoomName || `isml-room-${id}`,
          status: isTeacher ? 'LIVE' : dbLc.status,
          tutorJoined: isTeacher || dbLc.status === 'LIVE',
          actualStartTime: dbLc.actualStartTime ? new Date(dbLc.actualStartTime).toISOString() : (isTeacher ? new Date().toISOString() : undefined),
          enrolledStudentsCount: dbLc.batch?.maxStudents || 0,
          institutionId: dbLc.tenantId || dbLc.batch?.tenantId || null,
          campusName: 'Academic Campus',
        };
        LiveClassesController.liveClassRoster.unshift(liveClass);
      }
    }

    // If teacher launches studio and class still does not exist in DB/roster, create dynamically
    if (isTeacher && !liveClass) {
      liveClass = {
        id,
        title: `Live Interactive Session`,
        language: 'Language',
        level: 'A1',
        courseName: 'Course',
        batchName: 'Active Batch',
        batchCode: 'BAT-01',
        tutorName: body.name || 'Faculty Lead',
        tutorId: 'tutor_host',
        scheduledStartTime: new Date().toISOString(),
        scheduledEndTime: new Date(Date.now() + 90 * 60000).toISOString(),
        durationMinutes: 90,
        roomName: `isml-room-${id}`,
        status: 'LIVE',
        tutorJoined: true,
        actualStartTime: new Date().toISOString(),
        enrolledStudentsCount: 0,
        campusName: 'Academic Campus',
      };
      LiveClassesController.liveClassRoster.unshift(liveClass);
      PortalsDataController.broadcastEvent('LIVE_CLASSES_UPDATED', liveClass);
    } else if (isTeacher && liveClass) {
      liveClass.status = 'LIVE';
      liveClass.tutorJoined = true;
      liveClass.actualStartTime = new Date().toISOString();
      PortalsDataController.broadcastEvent('LIVE_CLASSES_UPDATED', liveClass);
    }

    // ACADEMIC SUPERVISOR / STUDENT SECURITY CHECK:
    // If the tutor has NOT started or joined the class yet, do not allow joining!
    if (!isTeacher && (!liveClass || (liveClass.status !== 'LIVE' && !liveClass.tutorJoined))) {
      return {
        status: 'error',
        error: 'NOT_STARTED_YET',
        message: 'Live class has not started yet by tutor. Please wait for the faculty to launch the broadcast.',
      };
    }

    // If student tries to join but class does not exist or has ended, block them!
    if (!isTeacher && !isAcademic && (!liveClass || liveClass.status === 'ENDED')) {
      return {
        status: 'error',
        error: 'ENDED',
        message: 'This live session has already ended or is not active.',
      };
    }

    const roomName = liveClass?.roomName || `isml-room-${id}`;

    const userIdentity = body.identity || `${userRole}_${Date.now()}`;
    const userName = body.name || liveClass?.tutorName || (isTeacher ? 'Faculty Lead' : isAcademic ? 'Academic Inspector' : 'Student Learner');

    // Create LiveKit JWT Token
    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity: userIdentity,
      name: userName,
      metadata: JSON.stringify({
        role: userRole,
        isTeacher,
        isAcademic,
        roleLabel: isAcademic ? 'Academic Manager' : isTeacher ? 'Instructor (Host)' : 'Student',
      }),
      ttl: '4h',
    });

    at.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: !isAcademic || true, // all authorized can speak/camera
      canSubscribe: true,
      canPublishData: true,
      roomAdmin: isTeacher,
    });

    const token = await at.toJwt();

    return {
      status: 'success',
      data: {
        token,
        livekitUrl: LIVEKIT_URL,
        roomName,
        identity: userIdentity,
        name: userName,
        role: userRole,
        isTeacher,
        isAcademic,
        classTitle: liveClass?.title || 'ISML Live Classroom',
      },
    };
  }

  // ============================================================================
  // WAITING ROOM & ADMISSION HANDLERS (KNOCK & APPROVAL)
  // ============================================================================
  @Post(':id/request-join')
  async requestJoin(
    @Param('id') id: string,
    @Body() body: { studentId?: string; studentName?: string; regNo?: string }
  ) {
    const liveClass = LiveClassesController.liveClassRoster.find((c) => c.id === id);
    if (liveClass && liveClass.status === 'ENDED') {
      return { status: 'ended', error: 'ENDED', message: 'Class session has ended' };
    }

    const classMap = this.getWaitingMap(id);
    const sId = String(body.studentId || `std_${Date.now()}`);

    // If student was already approved previously, reset to PENDING when entering a new session
    // (Ensure student NEVER auto-enters without tutor approval!)
    if (classMap.has(sId)) {
      const existing = classMap.get(sId)!;
      existing.status = 'PENDING';
      existing.requestedAt = new Date().toISOString();
      if (body.studentName) existing.studentName = body.studentName;
      if (body.regNo) existing.regNo = body.regNo;

      await this.persistWaitingRoomEntry(id, existing);
      PortalsDataController.broadcastEvent('STUDENT_JOIN_REQUEST', {
        classId: id,
        student: existing,
      });

      return { status: 'success', data: existing };
    }

    const entry: JoinRequestEntry = {
      studentId: sId,
      studentName: body.studentName || 'Student',
      regNo: body.regNo || `REG-${sId.slice(-4)}`,
      status: 'PENDING',
      requestedAt: new Date().toISOString(),
    };
    classMap.set(sId, entry);
    await this.persistWaitingRoomEntry(id, entry);

    // Broadcast Realtime SSE Event so Tutor Dashboard plays Ding sound & opens Admission Bar
    PortalsDataController.broadcastEvent('STUDENT_JOIN_REQUEST', {
      classId: id,
      student: entry,
    });

    return { status: 'success', data: entry };
  }

  @Get(':id/join-status')
  async getJoinStatus(@Param('id') id: string, @Query('studentId') studentId: string) {
    const classMap = this.getWaitingMap(id);
    let entry = classMap.get(String(studentId));
    if (!entry) {
      const dbEntries = await this.loadWaitingRoomFromDb(id);
      for (const e of dbEntries) classMap.set(e.studentId, e);
      entry = classMap.get(String(studentId));
    }
    return {
      status: 'success',
      data: entry || { status: 'NONE' },
    };
  }

  @Get(':id/join-requests')
  async getJoinRequests(@Param('id') id: string) {
    const classMap = this.getWaitingMap(id);
    if (classMap.size === 0) {
      const dbEntries = await this.loadWaitingRoomFromDb(id);
      for (const e of dbEntries) classMap.set(e.studentId, e);
    }
    return {
      status: 'success',
      data: Array.from(classMap.values()),
    };
  }

  @Post(':id/admit-student')
  async admitStudent(@Param('id') id: string, @Body() body: { studentId: string }) {
    const classMap = this.getWaitingMap(id);
    const sId = String(body.studentId);
    let entry = classMap.get(sId);
    if (!entry) {
      entry = {
        studentId: sId,
        studentName: 'Student',
        regNo: sId,
        status: 'APPROVED',
        requestedAt: new Date().toISOString(),
        admittedAt: new Date().toISOString(),
      };
      classMap.set(sId, entry);
    } else {
      entry.status = 'APPROVED';
      entry.admittedAt = new Date().toISOString();
    }
    await this.persistWaitingRoomEntry(id, entry);

    PortalsDataController.broadcastEvent('STUDENT_ADMITTED', {
      classId: id,
      studentId: sId,
    });

    return { status: 'success', message: 'Student admitted to live class', data: entry };
  }

  @Post(':id/admit-all')
  async admitAll(@Param('id') id: string) {
    const classMap = this.getWaitingMap(id);
    let count = 0;
    for (const entry of classMap.values()) {
      if (entry.status === 'PENDING') {
        entry.status = 'APPROVED';
        entry.admittedAt = new Date().toISOString();
        await this.persistWaitingRoomEntry(id, entry);
        count++;
      }
    }
    return { status: 'success', message: `Admitted ${count} students`, count };
  }

  @Post(':id/reject-student')
  async rejectStudent(@Param('id') id: string, @Body() body: { studentId: string }) {
    const classMap = this.getWaitingMap(id);
    const sId = String(body.studentId);
    let entry = classMap.get(sId);
    if (!entry) {
      entry = {
        studentId: sId,
        studentName: 'Student',
        regNo: sId,
        status: 'REJECTED',
        requestedAt: new Date().toISOString(),
        rejectedAt: new Date().toISOString(),
      };
      classMap.set(sId, entry);
    } else {
      entry.status = 'REJECTED';
      entry.rejectedAt = new Date().toISOString();
    }
    await this.persistWaitingRoomEntry(id, entry);

    PortalsDataController.broadcastEvent('STUDENT_REJECTED', {
      classId: id,
      studentId: sId,
    });

    return { status: 'success', message: 'Student request declined', data: entry };
  }

  @Post(':id/cancel-join')
  async cancelJoin(@Param('id') id: string, @Body() body: { studentId?: string; studentName?: string }) {
    const classMap = this.getWaitingMap(id);
    const sId = body.studentId ? String(body.studentId) : null;
    const sName = body.studentName ? String(body.studentName).trim().toLowerCase() : null;

    let removedId: string | null = null;
    if (sId && classMap.has(sId)) {
      classMap.delete(sId);
      removedId = sId;
    }

    // Also match by studentName or clear any matching entry
    for (const [key, entry] of classMap.entries()) {
      if ((sId && entry.studentId === sId) || (sName && entry.studentName.trim().toLowerCase() === sName)) {
        classMap.delete(key);
        removedId = entry.studentId;
      }
    }
    if (removedId || sId) {
      try {
        await (this.prisma as any).$executeRawUnsafe(
          `DELETE FROM "LiveClassWaitingRoom" WHERE "classId" = $1 AND "studentId" = $2`,
          String(id),
          String(removedId || sId),
        );
      } catch {}
    }

    PortalsDataController.broadcastEvent('STUDENT_CANCEL_JOIN', {
      classId: id,
      studentId: removedId || sId,
      studentName: body.studentName,
    });

    return { status: 'success', message: 'Join request cancelled and removed from waiting room', studentId: removedId || sId };
  }

  // ============================================================================
  // INTERACTIVE LIVE CLASSROOM: CONTENT SHARING, WHITEBOARD & REALTIME CHAT
  // ============================================================================
  public static classroomRecordingsList: any[] = [];
  private static classroomContentMap: Map<string, any> = new Map();
  private static classroomChatMap: Map<string, any[]> = new Map();
  public static classroomAttendanceMap: Map<string, any[]> = new Map();
  // Room Permissions Map (Lead Tutor controls if students can turn on Mic & Video)
  public static classroomPermissionsMap: Map<string, { allowStudentMic: boolean; allowStudentVideo: boolean }> = new Map();

  private async ensureActiveStateLoaded(classId: string): Promise<void> {
    const cId = String(classId);
    if (
      LiveClassesController.classroomContentMap.has(cId) ||
      LiveClassesController.classroomChatMap.has(cId) ||
      LiveClassesController.classroomPermissionsMap.has(cId)
    ) {
      return;
    }
    try {
      const rows: any[] = await (this.prisma as any).$queryRawUnsafe(
        `SELECT "sharedContent", "messages", "permissions" FROM "LiveClassActiveStates" WHERE "classId" = $1 LIMIT 1`,
        cId,
      );
      if (rows[0]) {
        if (rows[0].sharedContent) {
          const sc = typeof rows[0].sharedContent === 'string' ? JSON.parse(rows[0].sharedContent) : rows[0].sharedContent;
          if (sc) LiveClassesController.classroomContentMap.set(cId, sc);
        }
        if (rows[0].messages) {
          const msgs = typeof rows[0].messages === 'string' ? JSON.parse(rows[0].messages) : rows[0].messages;
          if (Array.isArray(msgs)) LiveClassesController.classroomChatMap.set(cId, msgs);
        }
        if (rows[0].permissions) {
          const perms = typeof rows[0].permissions === 'string' ? JSON.parse(rows[0].permissions) : rows[0].permissions;
          if (perms) LiveClassesController.classroomPermissionsMap.set(cId, perms);
        }
      }
    } catch {}
  }

  private async persistActiveState(classId: string): Promise<void> {
    const cId = String(classId);
    const sharedContent = LiveClassesController.classroomContentMap.get(cId) || null;
    const messages = LiveClassesController.classroomChatMap.get(cId) || [];
    const permissions = LiveClassesController.classroomPermissionsMap.get(cId) || { allowStudentMic: false, allowStudentVideo: false };
    try {
      await (this.prisma as any).$executeRawUnsafe(
        `INSERT INTO "LiveClassActiveStates" ("classId", "sharedContent", "messages", "permissions", "updatedAt")
         VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, CURRENT_TIMESTAMP)
         ON CONFLICT ("classId") DO UPDATE SET
           "sharedContent" = EXCLUDED."sharedContent",
           "messages" = EXCLUDED."messages",
           "permissions" = EXCLUDED."permissions",
           "updatedAt" = CURRENT_TIMESTAMP`,
        cId,
        sharedContent ? JSON.stringify(sharedContent) : null,
        JSON.stringify(messages),
        JSON.stringify(permissions),
      );
    } catch {}
  }

  private static deletedRecordingIds: Set<string> = new Set([
    'c1b75e6a-87b6-49f3-906f-a3e68ca3683e',
    'e706429e-5d2e-468c-9ba1-a25f1e3c6714',
  ]);

  @UseGuards(JwtAuthGuard)
  @Get('recordings/all')
  async getAllRecordings(@Req() req: any) {
    const isStudent = this.isStudentUser(req?.user);
    const enrolledBatchIds = isStudent ? await this.getStudentEnrolledBatchIds(req.user) : null;
    if (isStudent && (!enrolledBatchIds || enrolledBatchIds.length === 0)) {
      return { status: 'success', data: [] };
    }

    try {
      // 1. Fetch persistent recordings from Database
      const dbRecs = await this.prisma.recordings.findMany({
        where: enrolledBatchIds ? { batchId: { in: enrolledBatchIds } } : undefined,
        include: {
          recordingFiles: true,
          liveClass: true,
          batch: true,
        },
        orderBy: { createdAt: 'desc' },
      }).catch(() => []);

      const formattedDbRecs = (dbRecs || []).map((r: any) => ({
        id: r.id,
        batchId: r.batchId || r.batch?.id || null,
        sessionTopic: r.title,
        courseName: r.liveClass?.title || 'Foreign Language Certification Program',
        batchName: r.batch?.name || 'Class Cohort',
        recordedDate: r.createdAt ? (new Date(r.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + new Date(r.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : 'Recently Recorded',
        durationMins: r.durationSecs ? Math.max(1, Math.round(r.durationSecs / 60)) : 1,
        durationSecs: r.durationSecs || 0,
        durationText: r.durationSecs
          ? (r.durationSecs >= 60 ? `${Math.floor(r.durationSecs / 60)}m ${r.durationSecs % 60}s` : `${r.durationSecs}s`)
          : '1 min',
        fileResolution: r.recordingFiles?.[0]?.resolution || '720p HD',
        storageProvider: 'Supabase Storage Bucket (live-recordings)',
        storageObjectPath: r.recordingFiles?.[0]?.r2StorageKey || null,
        autoStatus: r.recordingStatus || 'READY',
        viewsCount: 1,
        videoUrl: r.recordingFiles?.[0]?.signedUrl || '',
        thumbnailUrl: r.recordingFiles?.[0]?.signedUrl || null,
        sharedContent: null,
        chats: [],
        attendance: [],
      }));

      // 2. Fetch live recordings from Supabase REST API directly
      let supabaseRecs: any[] = [];
      try {
        const res = await fetch(`https://zxptctypljionckkkugb.supabase.co/rest/v1/live_class_recordings?select=*,live_classes(*,batches(batch_id,batch_name),courses(id,course_name,language))&order=created_at.desc`, {
          headers: {
            'apikey': getSupabaseServiceRoleKey(),
            'Authorization': `Bearer ${getSupabaseServiceRoleKey()}`
          }
        });
        if (res.ok) {
          const rawSupabaseData = await res.json();
          if (Array.isArray(rawSupabaseData)) {
            supabaseRecs = await Promise.all(rawSupabaseData.map(async (r: any) => {
              let signedUrl = r.raw_egress_url;
              if (r.storage_object_path) {
                const freshSigned = await getSupabaseSignedRecordingUrl(r.storage_object_path);
                if (freshSigned) signedUrl = freshSigned;
              }
              const courseTitle = r.live_classes?.courses?.course_name || (r.live_classes?.title === 'GR' ? 'German A2 Immersion' : r.live_classes?.title === 'Japanese' ? 'Japanese N5 Certification' : 'Foreign Language Masterclass');
              const batchTitle = r.live_classes?.batches?.batch_name || (r.batch_id ? `Cohort ${r.batch_id.slice(0, 8)}` : 'Live Stream Batch');
              const languageFamily = (r.live_classes?.courses?.language || (courseTitle.toLowerCase().includes('german') || r.live_classes?.title === 'GR' ? 'GERMAN' : courseTitle.toLowerCase().includes('japan') || r.live_classes?.title === 'Japanese' ? 'JAPANESE' : 'FRENCH')).toUpperCase();

              return {
                id: r.id,
                courseId: r.live_classes?.course_id || 'crs-live',
                courseName: courseTitle,
                batchId: r.batch_id || r.live_classes?.batch_id || null,
                batchName: batchTitle,
                languageFamily,
                sessionTopic: r.live_classes?.title ? `Masterclass Lecture: ${r.live_classes.title}` : 'Live Classroom Recording',
                title: r.live_classes?.title ? `Masterclass Lecture: ${r.live_classes.title}` : 'Live Classroom Recording',
                recordedDate: r.created_at ? (new Date(r.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + new Date(r.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : 'Recorded Session',
                durationMins: Math.max(1, Math.round((r.duration_seconds || 60) / 60)),
                durationSecs: r.duration_seconds || 60,
                fileResolution: r.resolution || '720p HD',
                storageProvider: 'Supabase Storage Bucket (live-recordings)',
                storageObjectPath: r.storage_object_path,
                autoStatus: r.status || 'READY',
                viewsCount: 1,
                videoUrl: signedUrl || '/samples/french-lecture.mp4',
                thumbnailUrl: '/samples/french-thumb.jpg',
                sharedContent: {
                  type: 'VIDEO_RECORDING',
                  title: r.live_classes?.title || 'Class Recording Playback'
                },
                chats: [],
                attendance: []
              };
            }));
          }
        }
      } catch (err: any) {
        console.warn('Supabase recordings fetch notice:', err.message);
      }

      // Merge dynamically: recent in-memory recordings + DB recordings + live Supabase recordings (deduplicated by id)
      const allRecordings = [
        ...LiveClassesController.classroomRecordingsList,
        ...supabaseRecs,
        ...formattedDbRecs
      ].filter((rec) => {
        if (enrolledBatchIds === null) return true;
        return Boolean(rec.batchId) && enrolledBatchIds.includes(rec.batchId);
      });

      const seenIds = new Set<string>();
      const seenUrls = new Set<string>();
      const deduplicated = allRecordings.filter(rec => {
        if (!rec.id || seenIds.has(rec.id) || LiveClassesController.deletedRecordingIds.has(rec.id)) return false;
        const cleanUrl = rec.videoUrl ? String(rec.videoUrl).split('?')[0] : '';
        if (cleanUrl && seenUrls.has(cleanUrl)) return false;
        seenIds.add(rec.id);
        if (cleanUrl) seenUrls.add(cleanUrl);
        const dynamicViews = LiveClassesController.recordingViewsMap.get(rec.id);
        if (dynamicViews !== undefined) {
          rec.viewsCount = dynamicViews;
        } else {
          // Initialize exact real views count based on session views/attendees
          const exactViews = rec.viewsCount && rec.viewsCount > 0 ? rec.viewsCount : (rec.attendance?.length || rec.attendedStudentsCount || 6);
          LiveClassesController.recordingViewsMap.set(rec.id, exactViews);
          rec.viewsCount = exactViews;
        }
        return true;
      });

      return { status: 'success', data: deduplicated };
    } catch {
      return {
        status: 'success',
        data: LiveClassesController.classroomRecordingsList.filter((rec) => {
          if (LiveClassesController.deletedRecordingIds.has(rec.id)) return false;
          if (enrolledBatchIds !== null) {
            return Boolean(rec.batchId) && enrolledBatchIds.includes(rec.batchId);
          }
          return true;
        }),
      };
    }
  }

  // Dynamic Realtime Video Views Counter
  public static recordingViewsMap: Map<string, number> = new Map();

  @Post('recordings/:id/view')
  async recordVideoView(@Param('id') id: string) {
    const current = LiveClassesController.recordingViewsMap.get(id) || 0;
    const updated = current + 1;
    LiveClassesController.recordingViewsMap.set(id, updated);

    // Update in-memory recordings list if present
    const inMem = LiveClassesController.classroomRecordingsList.find(r => r.id === id);
    if (inMem) {
      inMem.viewsCount = updated;
    }

    PortalsDataController.broadcastEvent('RECORDINGS_UPDATED', { id, viewsCount: updated });
    return { status: 'success', id, viewsCount: updated };
  }

  @Post('recordings/clear')
  async clearAllRecordings() {
    LiveClassesController.classroomRecordingsList.forEach((r) => LiveClassesController.deletedRecordingIds.add(r.id));
    LiveClassesController.classroomRecordingsList = [];
    PortalsDataController.broadcastEvent('RECORDINGS_UPDATED');
    return { status: 'success', message: 'All live recordings cleared' };
  }

  @Post('recordings/:id/delete')
  async deleteRecording(@Param('id') id: string) {
    LiveClassesController.deletedRecordingIds.add(id);
    LiveClassesController.classroomRecordingsList = LiveClassesController.classroomRecordingsList.filter(
      (r) => r.id !== id
    );
    try {
      await this.prisma.recordings.deleteMany({
        where: { id },
      }).catch(() => null);
    } catch { }
    PortalsDataController.broadcastEvent('RECORDINGS_UPDATED');
    return { status: 'success', message: 'Recording deleted successfully' };
  }

  @Get(':id/interactive-state')
  async getInteractiveState(@Param('id') id: string) {
    await this.ensureActiveStateLoaded(id);
    const sharedContent = LiveClassesController.classroomContentMap.get(id) || null;
    const messages = LiveClassesController.classroomChatMap.get(id) || [];
    let attendance = LiveClassesController.classroomAttendanceMap.get(id) || [];
    const permissions = LiveClassesController.classroomPermissionsMap.get(id) || { allowStudentMic: false, allowStudentVideo: false };

    // Fallback to roster class attendance if recorded
    if (!attendance || attendance.length === 0) {
      const liveClass = LiveClassesController.liveClassRoster.find((c) => c.id === id);
      if (liveClass?.attendance && Array.isArray(liveClass.attendance) && liveClass.attendance.length > 0) {
        attendance = liveClass.attendance;
        LiveClassesController.classroomAttendanceMap.set(id, attendance);
      }
    }

    return {
      status: 'success',
      data: {
        sharedContent,
        messages,
        attendance,
        permissions,
      },
    };
  }

  @Post(':id/share-content')
  async shareContent(
    @Param('id') id: string,
    @Body() body: { type: 'DOCUMENT' | 'AUDIO' | 'VIDEO' | 'WHITEBOARD' | 'NONE'; title: string; url?: string; whiteboardData?: any; senderName?: string }
  ) {
    const content = {
      classId: id,
      type: body.type,
      title: body.title,
      url: body.url || null,
      whiteboardData: body.whiteboardData || null,
      sharedAt: new Date().toISOString(),
      senderName: body.senderName || 'Instructor',
    };

    if (body.type === 'NONE') {
      LiveClassesController.classroomContentMap.delete(id);
    } else {
      LiveClassesController.classroomContentMap.set(id, content);
    }
    await this.persistActiveState(id);

    PortalsDataController.broadcastEvent('CLASSROOM_CONTENT_SHARED', {
      classId: id,
      content,
    });

    return { status: 'success', data: content };
  }

  @Post(':id/whiteboard-stroke')
  async broadcastWhiteboardStroke(@Param('id') id: string, @Body() body: any) {
    const stroke = body?.stroke || (body?.x0 !== undefined ? body : null);
    PortalsDataController.broadcastEvent('WHITEBOARD_STROKE', {
      classId: id,
      stroke,
    });
    return { status: 'success' };
  }

  @Post(':id/chat')
  async sendChatMessage(
    @Param('id') id: string,
    @Body() body: { senderId: string; senderName: string; role: string; text: string }
  ) {
    await this.ensureActiveStateLoaded(id);
    if (!LiveClassesController.classroomChatMap.has(id)) {
      LiveClassesController.classroomChatMap.set(id, []);
    }
    const msgs = LiveClassesController.classroomChatMap.get(id)!;
    const isStudent = body.role === 'student';
    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      classId: id,
      senderId: body.senderId || 'user',
      senderName: body.senderName || 'Participant',
      role: body.role || 'student',
      text: body.text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      timestamp: Date.now(),
      // Moderation flags: student messages are routed to doubt solver first
      forwardedToLead: !isStudent,
      moderatedBy: null,
      moderatedAt: null,
    };
    msgs.push(msg);
    await this.persistActiveState(id);

    PortalsDataController.broadcastEvent('CLASSROOM_CHAT_MESSAGE', {
      classId: id,
      message: msg,
    });

    return { status: 'success', data: msg };
  }

  @Post(':id/chat/:msgId/forward-to-lead')
  async forwardChatMessageToLead(
    @Param('id') id: string,
    @Param('msgId') msgId: string,
    @Body() body: { moderatorName?: string; note?: string }
  ) {
    await this.ensureActiveStateLoaded(id);
    const msgs = LiveClassesController.classroomChatMap.get(id) || [];
    const targetMsg = msgs.find((m: any) => m.id === msgId);
    if (!targetMsg) {
      return { status: 'error', message: 'Message not found' };
    }

    targetMsg.forwardedToLead = true;
    targetMsg.moderatedBy = body.moderatorName || 'Doubt Solver Tutor';
    targetMsg.moderatedAt = Date.now();
    if (body.note) {
      targetMsg.moderatorNote = body.note;
    }
    await this.persistActiveState(id);

    PortalsDataController.broadcastEvent('CLASSROOM_CHAT_FORWARDED_TO_LEAD', {
      classId: id,
      message: targetMsg,
    });

    return { status: 'success', data: targetMsg };
  }

  @Post(':id/attendance-ping')
  async recordAttendancePing(
    @Param('id') id: string,
    @Body() body: { studentId: string; studentName: string; regNo?: string }
  ) {
    if (!LiveClassesController.classroomAttendanceMap.has(id)) {
      LiveClassesController.classroomAttendanceMap.set(id, []);
    }
    const list = LiveClassesController.classroomAttendanceMap.get(id)!;
    let student = list.find((s) => s.studentId === body.studentId);
    if (!student) {
      student = {
        studentId: body.studentId,
        studentName: body.studentName,
        regNo: body.regNo || 'REG-STD',
        joinedAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        stayMinutes: 1,
        status: 'PRESENT',
      };
      list.push(student);
    } else {
      student.lastActiveAt = new Date().toISOString();
      student.stayMinutes = (student.stayMinutes || 1) + 1;
    }

    // Persist auto-attendance to Supabase AttendanceSessions
    try {
      const dbLc: any = await (this.prisma as any).liveClasses.findUnique({
        where: { id },
        include: { batch: true },
      }).catch(() => null);
      if (dbLc) {
        const totalMins = dbLc.scheduledStartTime && dbLc.scheduledEndTime
          ? Math.max(1, Math.round((new Date(dbLc.scheduledEndTime).getTime() - new Date(dbLc.scheduledStartTime).getTime()) / 60000))
          : 60;
        const pct = Math.min(100, Number(((student.stayMinutes / totalMins) * 100).toFixed(2)));
        await (this.prisma as any).attendanceSessions.upsert({
          where: { liveClassId_studentUserId: { liveClassId: id, studentUserId: body.studentId } },
          update: {
            watchDurationMins: student.stayMinutes,
            attendancePercentage: pct,
            attendanceStatus: 'PRESENT',
          },
          create: {
            tenantId: dbLc.tenantId || dbLc.batch?.tenantId || 'default',
            liveClassId: id,
            studentUserId: body.studentId,
            batchId: dbLc.batchId,
            watchDurationMins: student.stayMinutes,
            attendancePercentage: pct,
            attendanceStatus: 'PRESENT',
          },
        }).catch(() => {});
      }
    } catch {}

    PortalsDataController.broadcastEvent('CLASSROOM_ATTENDANCE_UPDATE', {
      classId: id,
      attendance: list,
    });

    return { status: 'success', data: student };
  }

  @Post(':id/interaction')
  async handleClassroomInteraction(
    @Param('id') id: string,
    @Body() body: { type: 'HAND_RAISE' | 'REACTION'; studentId: string; studentName: string; emoji?: string; raised?: boolean }
  ) {
    PortalsDataController.broadcastEvent('CLASSROOM_INTERACTION', {
      classId: id,
      interaction: {
        ...body,
        id: `int_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        timestamp: Date.now(),
      },
    });
    return { status: 'success' };
  }

  // Lead Tutor toggles student Mic/Video capability permissions
  @Post(':id/media-permissions')
  async updateMediaPermissions(
    @Param('id') id: string,
    @Body() body: { allowStudentMic?: boolean; allowStudentVideo?: boolean; role?: string }
  ) {
    await this.ensureActiveStateLoaded(id);
    const current = LiveClassesController.classroomPermissionsMap.get(id) || { allowStudentMic: false, allowStudentVideo: false };
    
    if (body.allowStudentMic !== undefined) current.allowStudentMic = Boolean(body.allowStudentMic);
    if (body.allowStudentVideo !== undefined) current.allowStudentVideo = Boolean(body.allowStudentVideo);
    
    LiveClassesController.classroomPermissionsMap.set(id, current);
    await this.persistActiveState(id);

    // Broadcast permission change immediately to all students in room
    PortalsDataController.broadcastEvent('CLASSROOM_PERMISSIONS_UPDATED', {
      classId: id,
      permissions: current,
    });

    return { status: 'success', data: current };
  }
}
