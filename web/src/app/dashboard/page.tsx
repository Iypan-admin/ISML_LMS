"use client";

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Video,
  PlayCircle,
  Film,
  BookOpen,
  CalendarCheck,
  Award,
  ArrowRight,
  Clock,
  User,
  ShieldCheck,
  CheckCircle2,
  Mic,
  Layers,
  GraduationCap,
  Zap,
  Gift,
  X,
  CreditCard,
  MessageSquare,
  Briefcase,
  Calendar
} from 'lucide-react';
const currentStudent = {
  id: '',
  name: 'Student',
  rollNo: '',
  collegeName: 'AiYpan',
  avatarUrl: '/logo.png',
  enrolledCourse: '',
  subLevel: '',
  batchName: '',
};
import { fastCache, fastFetch } from '@/lib/fastCache';
import { getTabToken, getTabUser } from '@/lib/tabSession';
import { DefaultAvatar } from '@/components/common/DefaultAvatar';
import AttendancePage from '../attendance/page';

export default function DashboardPage() {
  const [studentInfo, setStudentInfo] = useState({
    id: currentStudent.id || 'AMER-2026-001',
    name: currentStudent.name,
    avatarUrl: currentStudent.avatarUrl,
    gender: '',
    collegeName: currentStudent.collegeName,
    currentLevel: currentStudent.subLevel,
    courseName: currentStudent.enrolledCourse,
    batchName: currentStudent.batchName,
    overallAttendance: 0,
    overallProgress: 0,
    averageScore: 0,
  });

  const [activeBatch, setActiveBatch] = useState<any>(null);
  const [batchesList, setBatchesList] = useState<any[]>([]);
  const [recordings, setRecordings] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [liveClassesList, setLiveClassesList] = useState<any[]>([]);
  const [liveClassesLoaded, setLiveClassesLoaded] = useState<boolean>(false);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [examsCount, setExamsCount] = useState<number>(0);
  const [certificatesCount, setCertificatesCount] = useState<number>(0);
  const [calendarMonthOffset, setCalendarMonthOffset] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isClassLive, setIsClassLive] = useState<boolean>(false);
  const [liveSession, setLiveSession] = useState<any>(null);
  const [showTrialBanner, setShowTrialBanner] = useState<boolean>(true);

  // Dynamic Free Trial Quota (10.0 Hours = 600 Mins)
  const [consumedMinutes, setConsumedMinutes] = useState<number>(0);
  const [remainingFreeMins, setRemainingFreeMins] = useState<number>(600); // Default 10.0 Hours pristine for new learners
  const [consumedPercentage, setConsumedPercentage] = useState<number>(0);
  const [isFullyEnrolled, setIsFullyEnrolled] = useState<boolean>(false);

  // Retail Student Status & Profile Completion Modal
  const [retailStatus, setRetailStatus] = useState<{
    isRetail: boolean;
    profileCompletion: number;
    completedFreeClass: boolean;
    feePaid: boolean;
  }>({
    isRetail: false,
    profileCompletion: 0,
    completedFreeClass: false,
    feePaid: true,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [resolvedEnrolledBatchIds, setResolvedEnrolledBatchIds] = useState<string[]>([]);
  const [resolvedBatchName, setResolvedBatchName] = useState<string>('');
  const resolvedEnrolledBatchIdsRef = useRef<string[]>([]);
  const resolvedBatchNameRef = useRef<string>('');
  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);
  const [showBatchSelectModal, setShowBatchSelectModal] = useState<boolean>(false);
  const [showProfileGateModal, setShowProfileGateModal] = useState<boolean>(false);
  const [profileCompleted, setProfileCompleted] = useState<boolean>(true);
  const [savingProfile, setSavingProfile] = useState<boolean>(false);
  const [profileForm, setProfileForm] = useState({
    fullName: '',
    phone: '',
    dateOfBirth: '',
    address: '',
    parentName: '',
    parentPhone: '',
  });

  useEffect(() => {
    // 1. Identify currently active logged in student
    let currentUser: any = null;
    let studentIdentifier = 'AMER-2026-001';
    let studentName = 'Muthu Pandian';

    try {
      currentUser = getTabUser();
      if (currentUser) {
        if (currentUser?.name) {
          studentName = currentUser.name;
          setStudentInfo((prev) => ({
            ...prev,
            id: currentUser.rollNo || currentUser.studentId || currentUser.id || prev.id,
            name: currentUser.name,
            collegeName: currentUser.collegeName || currentUser.tenantName || prev.collegeName,
            courseName: currentUser.enrolledCourseName || currentUser.courseName || prev.courseName,
            batchName: currentUser.batchName || prev.batchName,
            currentLevel: currentUser.currentLevel || currentUser.subLevel || prev.currentLevel,
            avatarUrl: currentUser.avatarUrl || prev.avatarUrl,
            gender: currentUser.gender || prev.gender,
          }));
        }
        if (currentUser?.role === 'STUDENT' || (!currentUser?.role && currentUser?.rollNo)) {
          studentIdentifier = currentUser.rollNo || currentUser.studentId || currentUser.id || 'AMER-2026-001';
        }
      }
      const retailCacheRaw = localStorage.getItem('isml_retail_profile_cache');
      if (retailCacheRaw) {
        const retailCache = JSON.parse(retailCacheRaw);
        const cachedAvatar = retailCache?.avatarUrl || retailCache?.profile?.avatarUrl;
        const cachedGender = retailCache?.gender || retailCache?.profile?.gender;
        if (cachedAvatar || cachedGender) {
          setStudentInfo((prev) => ({
            ...prev,
            avatarUrl: cachedAvatar || prev.avatarUrl,
            gender: cachedGender || prev.gender,
          }));
        }
      }
    } catch { }

    const initialEnrolledBatchIds: string[] = Array.from(
      new Set(
        [
          ...(Array.isArray(currentUser?.enrolledBatchIds) ? currentUser.enrolledBatchIds : []),
          currentUser?.batchId,
        ].filter(Boolean).map(String),
      ),
    );
    const initialEnrolledBatchName = currentUser?.batchName ? String(currentUser.batchName).trim() : '';
    resolvedEnrolledBatchIdsRef.current = initialEnrolledBatchIds;
    resolvedBatchNameRef.current = initialEnrolledBatchName;
    setResolvedEnrolledBatchIds(initialEnrolledBatchIds);
    setResolvedBatchName(initialEnrolledBatchName);

    fastFetch('/api/portals/retail-status', (json) => {
      setIsLoading(false);
      const data = json?.data || json;
      if (data) {
        const retailBatches: any[] = [];
        if (Array.isArray(data.enrolledBatches)) {
          retailBatches.push(...data.enrolledBatches);
        }
        if (
          data.enrolledBatch?.id &&
          !retailBatches.some((b: any) => String(b?.id) === String(data.enrolledBatch.id))
        ) {
          retailBatches.push(data.enrolledBatch);
        }
        if (retailBatches.length > 0) {
          const primaryBatch = data.enrolledBatch?.id ? data.enrolledBatch : retailBatches[0];
          const nextIds = Array.from(
            new Set([
              ...resolvedEnrolledBatchIdsRef.current,
              ...retailBatches.map((b: any) => b?.id).filter(Boolean).map(String),
            ]),
          );
          const nextBatchName = String(primaryBatch?.name || resolvedBatchNameRef.current || '').trim();
          resolvedEnrolledBatchIdsRef.current = nextIds;
          resolvedBatchNameRef.current = nextBatchName;
          setResolvedEnrolledBatchIds(nextIds);
          setResolvedBatchName(nextBatchName);

          if (nextBatchName) {
            setStudentInfo((prev) => ({
              ...prev,
              batchName: prev.batchName || nextBatchName,
            }));
          }

          try {
            const tabUser = getTabUser();
            if (tabUser) {
              const existingIds = Array.isArray(tabUser.enrolledBatchIds)
                ? tabUser.enrolledBatchIds.map(String)
                : [];
              const missingIds = nextIds.some((id) => !existingIds.includes(id));
              if (
                missingIds ||
                (!tabUser.batchId && primaryBatch?.id) ||
                (!tabUser.batchName && nextBatchName)
              ) {
                const updatedUser = {
                  ...tabUser,
                  batchId: tabUser.batchId || primaryBatch?.id,
                  batchName: tabUser.batchName || nextBatchName,
                  batchCode: tabUser.batchCode || primaryBatch?.code,
                  enrolledBatchIds: Array.from(new Set([...existingIds, ...nextIds])),
                };
                const serialized = JSON.stringify(updatedUser);
                sessionStorage.setItem('isml_user', serialized);
                localStorage.setItem('isml_user', serialized);
              }
            }
          } catch {}
        }
        const enrolledCoursesList = Array.isArray(data.enrolledCourses) ? data.enrolledCourses : [];
        const hasEnrolledBatch =
          enrolledCoursesList.length > 0 ||
          Boolean(data.batchId) ||
          retailBatches.length > 0 ||
          resolvedEnrolledBatchIdsRef.current.length > 0;
        if (!hasEnrolledBatch) {
          setShowBatchSelectModal(true);
        }
        if (typeof data.profileCompleted === 'boolean') {
          setProfileCompleted(data.profileCompleted);
        } else if (typeof data.profileCompletionPct === 'number') {
          setProfileCompleted(data.profileCompletionPct >= 100);
        }
      }
      if (data && data.isRetail) {
        setRetailStatus({
          isRetail: true,
          profileCompletion:
            typeof data.profileCompletionPct === 'number'
              ? data.profileCompletionPct
              : typeof data.profile?.profileCompletionPct === 'number'
                ? data.profile.profileCompletionPct
                : typeof data.profileCompletion === 'number'
                  ? data.profileCompletion
                  : 0,
          completedFreeClass: Boolean(data.completedFreeClass),
          feePaid: Boolean(data.feePaid),
        });
        if (data.enrolledBatch?.id) {
          const enrolled = {
            id: data.enrolledBatch.id,
            name: data.enrolledBatch.name,
            code: data.enrolledBatch.code,
            status: 'ACTIVE',
          };
          setBatchesList((prev) => (prev.length > 0 ? prev : [enrolled]));
          setActiveBatch((prev: any) => prev || enrolled);
        }
        setProfileForm((prev) => ({
          ...prev,
          fullName: data.name || studentName || prev.fullName,
          phone: data.phone || prev.phone,
          dateOfBirth: data.dateOfBirth || prev.dateOfBirth,
          address: data.address || prev.address,
          parentName: data.parentName || prev.parentName,
          parentPhone: data.parentPhone || prev.parentPhone,
        }));
        const retailAvatar = data.avatarUrl || data.profile?.avatarUrl;
        const retailGender = data.gender || data.profile?.gender;
        if (retailAvatar || retailGender) {
          setStudentInfo((prev) => ({
            ...prev,
            avatarUrl: retailAvatar || prev.avatarUrl,
            gender: retailGender || prev.gender,
          }));
        }
      }
    }, { cache: 'no-store' });



    // 3. Fetch real attendance records to calculate EXACT live webinar minutes attended
    fastFetch('/api/portals/attendance', (json) => {
      const attList = json?.data || [];
      const studentAtt = attList.filter(
        (a: any) =>
          a.studentId?.toLowerCase() === studentIdentifier.toLowerCase() ||
          a.studentName?.toLowerCase().trim() === studentName.toLowerCase().trim() ||
          a.studentRollNo?.toLowerCase() === studentIdentifier.toLowerCase()
      );

      // Sum exact stay minutes from attended live webinars
      let totalAttendedMins = 0;
      if (studentAtt.length > 0) {
        totalAttendedMins = studentAtt.reduce((sum: number, rec: any) => sum + (rec.stayMins || rec.durationMins || 60), 0);
      } else {
        // For new students who haven't attended any live sessions yet, consumed is 0 mins (10.0 Hours full free pass)
        try {
          const sessionSecs = localStorage.getItem(`isml_student_stay_${studentIdentifier}`);
          if (sessionSecs) {
            const diffM = Math.floor((Date.now() - parseInt(sessionSecs, 10)) / 60000);
            totalAttendedMins = Math.max(diffM, 0);
          } else {
            totalAttendedMins = 0;
          }
        } catch {
          totalAttendedMins = 0;
        }
      }

      const totalFreeTrialCapMins = 600; // 10.0 Hours Full Access Pass
      const remaining = Math.max(0, totalFreeTrialCapMins - totalAttendedMins);
      const usedPercent = Math.min(100, Math.round((totalAttendedMins / totalFreeTrialCapMins) * 100));

      setConsumedMinutes(totalAttendedMins);
      setRemainingFreeMins(remaining);
      setConsumedPercentage(usedPercent);
    });

    // 4. Check if student has paid fees or is in free trial mode
    fastFetch('/api/portals/student-fees', (json) => {
      const fees = json?.data || [];
      const myFee = fees.find(
        (f: any) =>
          (f.rollNo && f.rollNo.toLowerCase() === studentIdentifier.toLowerCase()) ||
          (f.studentId && f.studentId.toLowerCase() === studentIdentifier.toLowerCase()) ||
          (f.name && f.name.toLowerCase().trim() === studentName.toLowerCase().trim())
      );
      if (myFee) {
        if (myFee.paymentStatus === 'PAID' || (myFee.outstandingBalance === 0 && myFee.paidAmount > 0)) {
          setIsFullyEnrolled(true);
        } else {
          setIsFullyEnrolled(false);
        }
      }
    });

    // 2. Fetch real allocated batch from DB & live classes in current time window (scoped to enrolled batches)
    const isItemInEnrolledBatch = (item: any) => {
      if (!item) return false;
      const scopeIds = resolvedEnrolledBatchIdsRef.current;
      const scopeName = resolvedBatchNameRef.current;
      if (scopeIds.length === 0) return true;
      if (item.batchId) return scopeIds.includes(String(item.batchId));
      if (scopeName && item.batchName) return String(item.batchName).trim() === scopeName;
      return false;
    };

    const liveUrl = '/api/live-classes';
    const dashboardCache: Record<string, any> = {};

    const persistDashboardCache = () => {
      try {
        const serialized = JSON.stringify(dashboardCache);
        sessionStorage.setItem('isml_student_dashboard_cache', serialized);
        localStorage.setItem('isml_student_dashboard_cache', serialized);
      } catch {}
    };

    const refreshBatchesAndLive = (bypassCache = false) => {
      if (bypassCache) {
        fastCache.clear('/api/portals/batches');
        fastCache.clear('/api/live-classes');
        fastCache.clear('/api/portals/calendar');
        fastCache.clear('/api/portals/recordings');
        fastCache.clear('/api/portals/attendance');
        delete dashboardCache.batchesList;
        delete dashboardCache.activeBatch;
        delete dashboardCache.liveClassesList;
        delete dashboardCache.calendarEvents;
        try {
          sessionStorage.removeItem('isml_student_dashboard_cache');
          localStorage.removeItem('isml_student_dashboard_cache');
          sessionStorage.removeItem('isml_student_live_classes_cache');
          localStorage.removeItem('isml_student_live_classes_cache');
        } catch {}
      }
      const fetchOpts: RequestInit = { cache: 'no-store' };

      fastFetch('/api/portals/batches', (json) => {
        const batches = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        const scopeIds = resolvedEnrolledBatchIdsRef.current;
        const scopeName = resolvedBatchNameRef.current;
        const matchedBatches = (scopeIds.length > 0 || scopeName)
          ? batches.filter((b: any) => scopeIds.includes(String(b.id)) || (scopeName && b.name === scopeName))
          : [];
        const enrolledBatches = matchedBatches.length > 0 ? matchedBatches : batches;
        setBatchesList(enrolledBatches);
        dashboardCache.batchesList = enrolledBatches;
        if (enrolledBatches.length > 0) {
          const studentBatch = enrolledBatches.find((b: any) =>
            (scopeName && b.name === scopeName) ||
            scopeIds.includes(String(b.id))
          ) || enrolledBatches[0];
          setActiveBatch(studentBatch);
          dashboardCache.activeBatch = studentBatch;
          if (scopeIds.length === 0 && studentBatch?.id) {
            const fallbackIds = enrolledBatches.map((b: any) => b?.id).filter(Boolean).map(String);
            resolvedEnrolledBatchIdsRef.current = fallbackIds;
            resolvedBatchNameRef.current = String(studentBatch.name || '').trim();
            setResolvedEnrolledBatchIds(fallbackIds);
            setResolvedBatchName(String(studentBatch.name || '').trim());
          }
        } else {
          setActiveBatch(null);
          dashboardCache.activeBatch = null;
        }
        persistDashboardCache();
      }, fetchOpts);

      fastFetch(liveUrl, (json) => {
        const rawList = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        const list = rawList.filter(isItemInEnrolledBatch);
        setLiveClassesList(list);
        setLiveClassesLoaded(true);
        setNowMs(Date.now());
        dashboardCache.liveClassesList = list;
        persistDashboardCache();
      }, fetchOpts);

      fastFetch('/api/portals/calendar', (json) => {
        const rawList = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        const list = rawList.filter(isItemInEnrolledBatch);
        setCalendarEvents(list);
        dashboardCache.calendarEvents = list;
        persistDashboardCache();
      }, fetchOpts);

      fastFetch('/api/portals/recordings', (json) => {
        const rawList = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        setRecordings(rawList.filter(isItemInEnrolledBatch));
      }, fetchOpts);

      fastFetch('/api/portals/attendance', (json) => {
        const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        setAttendanceRecords(list);
      }, fetchOpts);
    };

    refreshBatchesAndLive(true);

    const handleRealtime = (e: any) => {
      const type = e?.detail?.type;
      if (
        type === 'BATCH_UPDATED' ||
        type === 'BATCHES_UPDATED' ||
        type === 'LIVE_CLASS_UPDATED' ||
        type === 'LIVE_CLASSES_UPDATED' ||
        type === 'LIVE_CLASS_ENDED' ||
        type === 'LIVE_CLASS_DELETED' ||
        type === 'LIVE_CLASSES_CLEARED' ||
        type === 'PORTAL_UPDATE' ||
        type === 'APPROVAL_REVIEWED' ||
        type === 'FACULTY_ASSIGNED'
      ) {
        refreshBatchesAndLive(true);
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);

    fastFetch('/api/portals/assessments', (json) => {
      const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
      const pending = list.filter((a: any) => !['COMPLETED', 'GRADED', 'SUBMITTED'].includes(String(a.status || '').toUpperCase()));
      setExamsCount(pending.length);
    }, { cache: 'no-store' });

    return () => {
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const active = liveClassesList.find((item: any) => {
      const startMs = item.scheduledStartTime ? new Date(item.scheduledStartTime).getTime() : 0;
      const endMs = item.scheduledEndTime
        ? new Date(item.scheduledEndTime).getTime()
        : startMs + (item.durationMinutes || 60) * 60000;
      const st = String(item.status || '').toUpperCase();
      const isBroadcasting = st === 'LIVE' || st === 'LIVE_NOW' || item.isBroadcastingNow === true;
      const isEnded = st === 'ENDED' || st === 'COMPLETED' || st === 'CANCELLED' || (endMs > 0 && nowMs > endMs);
      const inWindow = startMs > 0 && endMs > 0 && nowMs >= startMs && nowMs <= endMs;
      return !isEnded && inWindow && (isBroadcasting || inWindow);
    });
    if (active) {
      const sD = new Date(active.scheduledStartTime);
      const eD = active.scheduledEndTime
        ? new Date(active.scheduledEndTime)
        : new Date(sD.getTime() + (active.durationMinutes || 60) * 60000);
      const fmt = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLiveSession({
        ...active,
        timeRange:
          active.scheduledStartTime && active.scheduledEndTime
            ? `${fmt(sD)} - ${fmt(eD)}`
            : active.timeSlot || `${fmt(sD)} - ${fmt(eD)}`,
      });
      setIsClassLive(true);
    } else {
      setLiveSession(null);
      setIsClassLive(false);
    }
  }, [liveClassesList, nowMs]);

  const displayName = (studentInfo.name && studentInfo.name.trim()) || 'Student';
  const firstName = displayName.split(' ')[0];
  const avatarInitial = displayName.charAt(0).toUpperCase();
  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const cleanCourseName =
    studentInfo.courseName && !studentInfo.courseName.toLowerCase().includes('sample')
      ? studentInfo.courseName
      : 'Language Program';
  const activeBatchLabel = liveSession?.batchName || activeBatch?.name || studentInfo.batchName;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] p-4 sm:p-6 space-y-5 animate-pulse">
        <div className="w-full space-y-5">
          {/* Hero Banner Skeleton */}
          <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E]/20 dark:border-[#334155] shrink-0" />
              <div className="space-y-2">
                <div className="h-5 w-48 rounded-lg bg-[#0D1B3E]/10 dark:bg-[#1E293B]" />
                <div className="h-3.5 w-64 sm:w-80 rounded bg-[#FEF3C7] dark:bg-[#1E293B]" />
              </div>
            </div>
            <div className="h-9 w-36 rounded-xl bg-[#E0F2FE] dark:bg-[#1E293B]" />
          </div>

          {/* Stats Row Skeleton */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
                <div className="h-3.5 w-24 rounded bg-[#FEF3C7] dark:bg-[#1E293B]" />
                <div className="h-7 w-16 rounded bg-[#0D1B3E]/10 dark:bg-[#1E293B] blur-[1px]" />
                <div className="h-3 w-28 rounded bg-[#FEF9E7] dark:bg-[#1E293B]" />
              </div>
            ))}
          </div>

          {/* Main Content Grid Skeleton */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-4">
              <div className="h-5 w-40 rounded bg-[#0D1B3E]/10 dark:bg-[#1E293B]" />
              <div className="h-28 w-full rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B]" />
              <div className="h-28 w-full rounded-xl bg-[#E0F2FE] dark:bg-[#1E293B]" />
            </div>
            <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-4">
              <div className="h-5 w-36 rounded bg-[#0D1B3E]/10 dark:bg-[#1E293B]" />
              <div className="h-48 w-full rounded-xl bg-[#FEF3C7] dark:bg-[#1E293B]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-[#FFFBEB] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100 px-3 sm:px-6 py-4 sm:py-5 pb-12 font-sans overflow-x-clip touch-pan-y scroll-smooth">
      <div className="w-full space-y-5">
        {/* ─── 2. MILD PASTEL HERO BANNER ─── */}
        <div className="rounded-2xl bg-gradient-to-r from-[#FEF9E7] via-[#FFFDF5] to-[#FEF3C7]/60 dark:from-[#131C31] dark:via-[#131C31] dark:to-[#1E293B] border border-[#0D1B3E]/12 dark:border-[#334155] shadow-sm text-[#0D1B3E] dark:text-slate-100 px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="w-13 h-13 sm:w-15 sm:h-15 rounded-full border border-[#0D1B3E]/20 dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#1E293B] overflow-hidden shrink-0 shadow-sm">
              {studentInfo.avatarUrl && studentInfo.avatarUrl !== '/logo.png' ? (
                <img
                  src={studentInfo.avatarUrl}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <DefaultAvatar gender={studentInfo.gender} className="w-full h-full" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#0D1B3E]/10 text-[#0D1B3E] dark:bg-[#F59E0B]/20 dark:text-[#F59E0B]">
                  {studentInfo.currentLevel || 'A1'}
                </span>
                {cleanCourseName && (
                  <span className="text-[11px] font-semibold text-[#0D1B3E]/70 dark:text-amber-300 truncate">
                    {cleanCourseName}
                  </span>
                )}
              </div>
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-[#0D1B3E] dark:text-slate-100 truncate">
                {timeGreeting}, {displayName}
              </h1>
              <p className="text-xs font-medium text-[#0D1B3E]/75 dark:text-slate-300 leading-relaxed">
                {studentInfo.collegeName ? `${studentInfo.collegeName} • ` : ''}Your daily hub for lessons, LSRW practice, live classes, and tutor support.
              </p>
            </div>
          </div>

          <Link
            href={isClassLive ? '/live-classes' : '/student/curriculum'}
            className="min-h-[44px] w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] text-xs font-bold border border-[#0D1B3E]/20 dark:border-[#334155] shadow-sm transition"
          >
            <BookOpen className="w-4 h-4" />
            <span>{isClassLive ? 'Join Live Class →' : 'Continue Learning →'}</span>
          </Link>
        </div>

        {/* ─── RETAIL: 1ST FREE CLASS / RAZORPAY FEE UNLOCK BANNER ─── */}
        {retailStatus.isRetail && retailStatus.completedFreeClass && !retailStatus.feePaid && (
          <div className="bg-[#FCE7F3] dark:bg-[#131C31] text-[#0D1B3E] dark:text-slate-100 p-4 sm:p-5 rounded-2xl border border-[#0D1B3E]/15 dark:border-[#334155] dark:shadow-[3px_3px_0px_#020617] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#FEF3C7] dark:bg-[#F59E0B]/20 text-[#0D1B3E] dark:text-[#F59E0B] border border-[#0D1B3E] dark:border-[#F59E0B]/50 uppercase tracking-wider flex items-center gap-1">
                  <Gift className="w-3 h-3" />
                  <span>1st Free Class Completed</span>
                </span>
                <span className="text-xs font-bold text-[#0D1B3E]/80 dark:text-slate-300">Unlock Full Course Access</span>
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#0D1B3E] dark:text-slate-100">
                Ready to continue? Pay your course fee to unlock all live classes, recordings &amp; certificates.
              </h2>
            </div>
            <Link
              href="/student/fees"
              className="min-h-[44px] w-full md:w-auto justify-center px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition shrink-0"
            >
              <CreditCard className="w-4 h-4" />
              <span>Pay Course Fee</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* ─── RETAIL: PROFILE COMPLETION CARD ─── */}
        {retailStatus.isRetail && retailStatus.profileCompletion < 100 && (
          <div className="bg-[#E0F2FE] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-5 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-2 flex-1 w-full">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#FFFDF5] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-[#F59E0B] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100">
                      Profile Completion ({retailStatus.profileCompletion}%)
                    </h3>
                    <p className="text-[11px] text-[#0D1B3E]/75 dark:text-slate-300 font-medium">
                      Add your personal details, parent details, and phone number to complete your student profile.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-black text-[#0D1B3E] dark:text-slate-100 tabular-nums shrink-0">
                  {retailStatus.profileCompletion}%
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#FFFDF5] dark:bg-[#0F172A] border border-[#0D1B3E] dark:border-[#334155] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#F59E0B] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, retailStatus.profileCompletion))}%` }}
                />
              </div>
            </div>
            <Link
              href="/student/complete-profile"
              className="min-h-[44px] inline-flex items-center justify-center w-full sm:w-auto shrink-0 px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] text-xs font-bold transition text-center"
            >
              Complete Profile
            </Link>
          </div>
        )}

        {/* ─── MAIN 12-COL GAMIFIED WORKSPACE ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT 8 COLS: MY PROGRESS + ACTIVITY + COURSES */}
          <div className="lg:col-span-8 space-y-6">
            {/* TODAY'S STUDY FOCUS (Mild, Clean Quick Actions) */}
            <div className="rounded-2xl bg-[#FFFDF5] dark:bg-[#131C31] border border-[#0D1B3E]/12 dark:border-[#334155] shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-[#0D1B3E]/10 dark:border-[#334155] flex items-center justify-between bg-[#FEF9E7]/70 dark:bg-[#1E293B]/60">
                <h2 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 tracking-tight">Today&apos;s Study Focus</h2>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[#F59E0B]/20 text-[#0D1B3E] dark:text-[#F59E0B]">
                  Quick Start
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#0D1B3E]/10 dark:divide-[#334155]">
                <Link
                  href="/live-classes"
                  onClick={(e) => {
                    if (!profileCompleted) {
                      e.preventDefault();
                      setShowProfileGateModal(true);
                    }
                  }}
                  className="group p-4 flex items-center justify-between gap-3 bg-[#FEF9E7]/40 dark:bg-[#131C31] hover:bg-[#FEF3C7]/60 dark:hover:bg-[#1E293B] transition-colors min-h-[78px]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border border-[#0D1B3E]/15 text-[#0D1B3E] flex items-center justify-center shrink-0">
                      <Video className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#0D1B3E] dark:text-slate-100">Live Classes &amp; Recordings</div>
                      <div className="text-[11px] text-[#0D1B3E]/65 dark:text-slate-300 font-medium mt-0.5 truncate">
                        Join today&apos;s live session or watch replays
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 px-3 py-1.5 rounded-xl bg-[#F59E0B]/90 group-hover:bg-[#F59E0B] text-[#0D1B3E] text-[11px] font-bold transition">
                    Open →
                  </span>
                </Link>

                <Link
                  href="/doubts?tab=ai"
                  className="group p-4 flex items-center justify-between gap-3 bg-[#F0FDF4]/50 dark:bg-[#131C31] hover:bg-[#ECFDF5] dark:hover:bg-[#1E293B] transition-colors min-h-[78px]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#D1FAE5] border border-[#0D1B3E]/15 text-[#0D1B3E] flex items-center justify-center shrink-0">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#0D1B3E] dark:text-slate-100">24/7 AI Language Tutor</div>
                      <div className="text-[11px] text-[#0D1B3E]/65 dark:text-slate-300 font-medium mt-0.5 truncate">
                        Instant grammar, vocab &amp; exam-prep help
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 px-3 py-1.5 rounded-xl bg-[#0D1B3E]/5 group-hover:bg-[#F59E0B] text-[#0D1B3E] dark:text-slate-100 dark:group-hover:text-[#0D1B3E] text-[11px] font-bold transition-all">
                    Ask AI →
                  </span>
                </Link>
              </div>
            </div>

            {/* CORE LEARNING HUB (Mild, Unified Section) */}
            <div className="rounded-2xl bg-[#FFFDF5] dark:bg-[#131C31] border border-[#0D1B3E]/12 dark:border-[#334155] shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-[#0D1B3E]/10 dark:border-[#334155] bg-[#FEF9E7]/70 dark:bg-[#1E293B]/60">
                <h2 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 tracking-tight">Core Learning Hub</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#0D1B3E]/15 dark:divide-[#334155]">
                <Link
                  href="/student/curriculum"
                  className="group min-h-[44px] p-4 flex items-center justify-between gap-3 hover:bg-[#F5F3FF] dark:hover:bg-[#1E293B] transition-colors sm:border-b sm:border-[#0D1B3E]/15 sm:dark:border-[#334155]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0D1B3E] dark:bg-[#1E293B] text-white dark:text-[#F59E0B] dark:border dark:border-[#334155] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 leading-snug">My Curriculum</p>
                      <p className="text-[11px] text-[#0D1B3E]/75 dark:text-slate-300 truncate mt-0.5">Lessons &amp; study roadmap</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0D1B3E] dark:text-slate-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>

                <Link
                  href="/assignments"
                  onClick={(e) => {
                    if (!profileCompleted) {
                      e.preventDefault();
                      setShowProfileGateModal(true);
                    }
                  }}
                  className="group min-h-[44px] p-4 flex items-center justify-between gap-3 hover:bg-[#FEF3C7]/60 dark:hover:bg-[#1E293B] transition-colors sm:border-b sm:border-[#0D1B3E]/15 sm:dark:border-[#334155]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <Layers className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 leading-snug">LSRW Assignments</p>
                      <p className="text-[11px] text-[#0D1B3E]/75 dark:text-slate-300 truncate mt-0.5">Daily practice &amp; tasks</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0D1B3E] dark:text-slate-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>

                <Link
                  href="/speaking-practice"
                  className="group min-h-[44px] p-4 flex items-center justify-between gap-3 hover:bg-[#ECFDF5] dark:hover:bg-[#1E293B] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0D1B3E] dark:bg-[#1E293B] text-white dark:text-[#F59E0B] dark:border dark:border-[#334155] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <Mic className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 leading-snug">AI Speaking Agent</p>
                      <p className="text-[11px] text-[#0D1B3E]/75 dark:text-slate-300 truncate mt-0.5">1-on-1 live voice practice</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0D1B3E] dark:text-slate-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>

                <Link
                  href="/doubts"
                  className="group min-h-[44px] p-4 flex items-center justify-between gap-3 hover:bg-[#FEF9E7] dark:hover:bg-[#1E293B] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0D1B3E] dark:bg-[#1E293B] text-white dark:text-[#F59E0B] dark:border dark:border-[#334155] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 leading-snug">Doubt Support</p>
                      <p className="text-[11px] text-[#0D1B3E]/75 dark:text-slate-300 truncate mt-0.5">Ask mentors &amp; clear doubts</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0D1B3E] dark:text-slate-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              </div>
            </div>

            {/* BATCHES & QUICK RESOURCES */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Courses & Batches */}
              {batchesList.length > 0 && (
              <div className="rounded-2xl bg-[#FFFDF5] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] p-5 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100">Batches</h3>
                  <Link href="/learning" className="text-xs font-bold text-[#0D1B3E] dark:text-slate-200 underline decoration-2 underline-offset-2 hover:text-[#D97706] dark:hover:text-[#F59E0B]">
                    View all
                  </Link>
                </div>
                  <div className="space-y-2.5">
                    {batchesList.slice(0, 4).map((b: any, idx: number) => (
                      <Link
                        key={b.id || idx}
                        href="/learning"
                        className="min-h-[44px] flex items-center justify-between p-2.5 rounded-xl border border-[#0D1B3E]/15 dark:border-[#334155] hover:bg-[#FEF3C7]/60 dark:hover:bg-[#1E293B] transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#EDE9FE] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-[#F59E0B] flex items-center justify-center shrink-0">
                            <BookOpen className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#0D1B3E] dark:text-slate-100 truncate">
                              {b.courseName || b.name || 'Language Batch'}
                            </p>
                            <p className="text-[11px] text-[#0D1B3E]/65 dark:text-slate-300 truncate">
                              {b.name} • {b.schedule || b.timing || 'Active'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#0D1B3E] dark:border-[#334155] shrink-0 ${b.status === 'ACTIVE'
                            ? 'bg-[#D1FAE5] dark:bg-emerald-500/20 text-[#0D1B3E] dark:text-emerald-300'
                            : 'bg-[#FFFDF7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-200'
                            }`}
                        >
                          {b.status || 'ACTIVE'}
                        </span>
                      </Link>
                    ))}
                  </div>
              </div>
              )}

              {/* Quick Resources */}
            </div>
          </div>

          {/* RIGHT 4 COLS: SCHEDULED (DYNAMIC FULL MONTH) */}
          <div className="lg:col-span-4 space-y-5">
            {(() => {
              const now = new Date(nowMs);
              const viewDate = new Date(now.getFullYear(), now.getMonth() + calendarMonthOffset, 1);
              const year = viewDate.getFullYear();
              const month = viewDate.getMonth();
              const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();
              const todayDate = isCurrentMonth ? now.getDate() : -1;
              const firstDayOfMonth = new Date(year, month, 1).getDay();
              const daysInMonth = new Date(year, month + 1, 0).getDate();
              const monthLabel = viewDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
              const batchTiming = activeBatch?.batchTiming || activeBatch?.schedule || activeBatch?.timing || 'Scheduled';

              return (
                <div className="rounded-2xl bg-[#FFFDF5] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] p-5 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100">Scheduled</h3>
                      <div className="flex items-center gap-1.5 mt-1">
                        <button
                          type="button"
                          onClick={() => setCalendarMonthOffset((m) => m - 1)}
                          className="min-h-[36px] min-w-[36px] px-2 py-1 rounded-lg bg-[#FEF3C7] dark:bg-[#1E293B] hover:bg-[#F59E0B] dark:hover:bg-[#F59E0B] text-[#0D1B3E] dark:text-slate-100 dark:hover:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] text-xs font-black transition cursor-pointer"
                          aria-label="Previous month"
                        >
                          ‹
                        </button>
                        <p className="text-[11px] font-extrabold text-[#0D1B3E] dark:text-slate-100 min-w-[95px] text-center">{monthLabel}</p>
                        <button
                          type="button"
                          onClick={() => setCalendarMonthOffset((m) => m + 1)}
                          className="min-h-[36px] min-w-[36px] px-2 py-1 rounded-lg bg-[#FEF3C7] dark:bg-[#1E293B] hover:bg-[#F59E0B] dark:hover:bg-[#F59E0B] text-[#0D1B3E] dark:text-slate-100 dark:hover:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] text-xs font-black transition cursor-pointer"
                          aria-label="Next month"
                        >
                          ›
                        </button>
                      </div>
                    </div>
                    <Link
                      href="/live-classes"
                      className="min-h-[44px] inline-flex items-center px-3.5 py-1.5 rounded-xl bg-[#EDE9FE] dark:bg-[#1E293B] hover:bg-[#DDD6FE] dark:hover:bg-[#334155] text-[#0D1B3E] dark:text-slate-100 border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] text-[11px] font-bold transition shrink-0"
                    >
                      View all
                    </Link>
                  </div>

                  <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-extrabold text-[#0D1B3E]/70 dark:text-slate-400">
                    {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                      <div key={i} className="py-1">{d}</div>
                    ))}
                    {Array.from({ length: firstDayOfMonth }, (_, i) => (
                      <div key={`empty-${i}`} />
                    ))}
                    {Array.from({ length: daysInMonth }, (_, i) => {
                      const day = i + 1;
                      const isToday = day === todayDate;
                      const toYmd = (val: any) => {
                        if (!val) return '';
                        const raw = String(val).trim();
                        if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
                        const dt = new Date(raw);
                        if (isNaN(dt.getTime())) return '';
                        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                      };

                      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                      const dayEvent = calendarEvents.find((ev: any) => toYmd(ev.date || ev.startDate) === dateStr);
                      const evType = String(dayEvent?.type || dayEvent?.category || '').toUpperCase();
                      const isExam = evType.includes('EXAM') || evType.includes('TEST');

                      const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                      const liveDate = liveSession?.scheduledStartTime || liveSession?.scheduledAt || liveSession?.date || liveSession?.startTime;
                      const isLiveDate = Boolean(liveDate && toYmd(liveDate) === dateStr);

                      const classIds = new Set(liveClassesList.map((lc: any) => String(lc.id || '')).filter(Boolean));
                      const matchedClasses = liveClassesList.filter((lc: any) => {
                        const d = lc.scheduledStartTime || lc.scheduledAt || lc.startTime || lc.date || lc.createdAt;
                        return toYmd(d) === dateStr;
                      });
                      const hasCompletedAttendance = attendanceRecords.some((ar: any) => {
                        const refClassId = ar.classId || ar.liveClassId;
                        if (refClassId && liveClassesLoaded && !classIds.has(String(refClassId))) return false;
                        const d = ar.date || ar.sessionDate || ar.createdAt;
                        return toYmd(d) === dateStr;
                      });
                      const hasCompletedRecording = recordings.some((rec: any) => {
                        const d = rec.date || rec.recordedAt || rec.scheduledStartTime || rec.scheduledAt || rec.createdAt;
                        return toYmd(d) === dateStr;
                      });

                      const isClassEnded = (lc: any) => {
                        const st = String(lc.status || '').toUpperCase();
                        if (['COMPLETED', 'ENDED', 'FINISHED', 'CANCELLED'].includes(st)) return true;
                        if (st === 'LIVE' || st === 'LIVE_NOW' || lc.isBroadcastingNow === true) return false;
                        const endRaw = lc.scheduledEndTime || lc.endTime;
                        const endMs = endRaw ? new Date(endRaw).getTime() : NaN;
                        return (!Number.isNaN(endMs) && nowMs > endMs) || dateStr < todayYmd;
                      };

                      const isCompletedClass =
                        hasCompletedAttendance ||
                        hasCompletedRecording ||
                        matchedClasses.some(isClassEnded);
                      const isClassCalendarEvent = evType.includes('CLASS') || evType.includes('LIVE') || evType.includes('SESSION');
                      const isLiveOrUpcoming =
                        dateStr >= todayYmd &&
                        (isLiveDate ||
                          matchedClasses.some((lc: any) => !isClassEnded(lc)) ||
                          (isClassCalendarEvent && !liveClassesLoaded));

                      const cellClass = isToday
                        ? 'bg-[#0D1B3E] dark:bg-[#F59E0B] text-white dark:text-[#0D1B3E] font-black border-2 border-[#0D1B3E] dark:border-[#F59E0B] shadow-[2px_2px_0px_#F59E0B] dark:shadow-[2px_2px_0px_#020617]'
                        : isLiveOrUpcoming
                          ? 'bg-[#D1FAE5] dark:bg-emerald-500/20 text-[#0D1B3E] dark:text-emerald-200 font-bold border-2 border-[#0D1B3E] dark:border-emerald-400/50 hover:bg-[#A7F3D0] dark:hover:bg-emerald-500/30'
                          : isCompletedClass
                            ? 'bg-[#FCE7F3] dark:bg-rose-500/20 text-[#0D1B3E] dark:text-rose-200 font-bold border-2 border-[#0D1B3E] dark:border-rose-400/50 hover:bg-[#FBCFE8] dark:hover:bg-rose-500/30'
                            : isExam
                              ? 'bg-[#FEF3C7] dark:bg-amber-500/20 text-[#0D1B3E] dark:text-amber-200 font-bold border-2 border-[#0D1B3E] dark:border-amber-400/50'
                              : 'bg-[#FFFDF7] dark:bg-[#0F172A] text-[#0D1B3E] dark:text-slate-200 border border-[#0D1B3E]/20 dark:border-[#334155] hover:bg-[#E0F2FE] dark:hover:bg-[#1E293B]';

                      const inner = (
                        <>
                          <span className="tabular-nums">{day}</span>
                          {(isLiveOrUpcoming || isCompletedClass || isExam) && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                                isToday ? 'bg-[#F59E0B]' : isLiveOrUpcoming ? 'bg-emerald-600' : isCompletedClass ? 'bg-rose-600' : 'bg-amber-600'
                              }`}
                            />
                          )}
                        </>
                      );

                      return isLiveOrUpcoming || isCompletedClass || isToday ? (
                        <Link
                          key={day}
                          href="/live-classes"
                          title={dayEvent?.title || (isLiveOrUpcoming ? 'Live / Upcoming Class' : isCompletedClass ? 'Completed Class' : 'Today')}
                          className={`relative py-1.5 rounded-xl text-xs flex flex-col items-center justify-center transition ${cellClass}`}
                        >
                          {inner}
                        </Link>
                      ) : (
                        <div
                          key={day}
                          title={dayEvent?.title}
                          className={`relative py-1.5 rounded-xl text-xs flex flex-col items-center justify-center ${cellClass}`}
                        >
                          {inner}
                        </div>
                      );
                    })}
                  </div>

                  {/* Dynamic Color Legend */}
                  <div className="pt-3 border-t border-[#0D1B3E]/10 dark:border-[#334155] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 text-[#0D1B3E] dark:text-slate-200 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border border-emerald-700" />
                        Live
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#0D1B3E] dark:text-slate-200 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-300 border border-sky-700" />
                        Upcoming
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#0D1B3E] dark:text-slate-200 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-violet-300 border border-violet-700" />
                        Completed
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#0D1B3E] dark:text-slate-200 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-300 border border-rose-700" />
                        Absent
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#0D1B3E] dark:text-slate-200 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-300 border border-amber-700" />
                        Exam
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

          </div>
        </div>

        {/* ─── MORE RESOURCES (FULL WIDTH, UNIFIED SECTION) ─── */}
        <div className="rounded-2xl bg-[#FFFDF5] dark:bg-[#131C31] border border-[#0D1B3E]/15 dark:border-[#334155] dark:shadow-[3px_3px_0px_#020617] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#0D1B3E]/15 dark:border-[#334155] bg-[#FEF9E7] dark:bg-[#1E293B]/60 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100">More Resources</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#0D1B3E]/15 dark:divide-[#334155]">
            <Link
              href="/live-classes"
              className="min-h-[44px] flex items-center gap-3 p-3.5 hover:bg-[#ECFDF5] dark:hover:bg-[#1E293B] transition-colors"
            >
              <div className="relative w-8 h-8 rounded-xl bg-[#0D1B3E] dark:bg-[#1E293B] text-white dark:text-[#F59E0B] dark:border dark:border-[#334155] flex items-center justify-center shrink-0">
                <Video className="w-4 h-4" />
                {(() => {
                  const dNow = new Date(nowMs);
                  const todayStr = `${dNow.getFullYear()}-${String(dNow.getMonth() + 1).padStart(2, '0')}-${String(dNow.getDate()).padStart(2, '0')}`;
                  const liveCount = liveClassesList.filter((lc: any) => {
                    const st = String(lc.status || '').toUpperCase();
                    if (st === 'LIVE' || st === 'LIVE_NOW' || lc.isBroadcastingNow === true) return true;
                    if (['COMPLETED', 'ENDED', 'FINISHED', 'CANCELLED'].includes(st)) return false;
                    const endRaw = lc.scheduledEndTime || lc.endTime;
                    const endMs = endRaw ? new Date(endRaw).getTime() : NaN;
                    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
                    const rawDate = lc.scheduledStartTime || lc.scheduledAt || lc.date;
                    const dt = rawDate ? new Date(rawDate) : null;
                    const d = dt && !isNaN(dt.getTime())
                      ? `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
                      : '';
                    return d >= todayStr;
                  }).length;
                  return liveCount > 0 ? (
                    <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] dark:border-[#334155] text-[9px] font-black flex items-center justify-center">
                      {liveCount > 9 ? '9+' : liveCount}
                    </span>
                  ) : null;
                })()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 truncate">Live Classes</p>
                <p className="text-[10px] text-[#0D1B3E]/70 dark:text-slate-300 truncate">Join live sessions</p>
              </div>
            </Link>

            <Link
              href="/live-classes#my-recordings"
              className="min-h-[44px] flex items-center gap-3 p-3.5 hover:bg-[#F5F3FF] dark:hover:bg-[#1E293B] transition-colors"
            >
              <div className="relative w-8 h-8 rounded-xl bg-[#0D1B3E] dark:bg-[#1E293B] text-white dark:text-[#F59E0B] dark:border dark:border-[#334155] flex items-center justify-center shrink-0">
                <Film className="w-4 h-4" />
                {recordings.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] dark:border-[#334155] text-[9px] font-black flex items-center justify-center">
                    {recordings.length > 9 ? '9+' : recordings.length}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 truncate">Recordings</p>
                <p className="text-[10px] text-[#0D1B3E]/70 dark:text-slate-300 truncate">Past classes</p>
              </div>
            </Link>

            <Link
              href="/exams"
              className="min-h-[44px] flex items-center gap-3 p-3.5 hover:bg-[#FEF3C7]/60 dark:hover:bg-[#1E293B] transition-colors"
            >
              <div className="relative w-8 h-8 rounded-xl bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] dark:border-[#334155] flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
                {examsCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#0D1B3E] dark:bg-slate-100 text-white dark:text-[#0D1B3E] text-[9px] font-black flex items-center justify-center">
                    {examsCount > 9 ? '9+' : examsCount}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 truncate">Exams</p>
                <p className="text-[10px] text-[#0D1B3E]/70 dark:text-slate-300 truncate">Mock tests</p>
              </div>
            </Link>

            <Link
              href="/student/career"
              className="min-h-[44px] relative flex items-center gap-3 p-3.5 hover:bg-[#F5F3FF] dark:hover:bg-[#1E293B] transition-colors"
            >
              <span className="px-1.5 py-0.5 rounded-full bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] dark:border-[#334155] text-[9px] font-black tracking-wide shrink-0 order-last ml-auto">
                FREE
              </span>
              <div className="w-8 h-8 rounded-xl bg-[#0D1B3E] dark:bg-[#1E293B] text-white dark:text-[#F59E0B] dark:border dark:border-[#334155] flex items-center justify-center shrink-0">
                <Briefcase className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 truncate">Career Portal</p>
                <p className="text-[10px] text-[#0D1B3E]/70 dark:text-slate-300 truncate">Jobs &amp; internships</p>
              </div>
            </Link>

            <Link
              href="/certificate"
              className="min-h-[44px] flex items-center gap-3 p-3.5 hover:bg-[#FEF9E7] dark:hover:bg-[#1E293B] transition-colors"
            >
              <div className="relative w-8 h-8 rounded-xl bg-[#0D1B3E] dark:bg-[#1E293B] text-white dark:text-[#F59E0B] dark:border dark:border-[#334155] flex items-center justify-center shrink-0">
                <Award className="w-4 h-4" />
                {certificatesCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] dark:border-[#334155] text-[9px] font-black flex items-center justify-center">
                    {certificatesCount > 9 ? '9+' : certificatesCount}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 truncate">Certificate</p>
                <p className="text-[10px] text-[#0D1B3E]/70 dark:text-slate-300 truncate">Credentials</p>
              </div>
            </Link>
          </div>
        </div>

        {/* ─── RESULTS & ANALYTICS SECTION (Embedded from /attendance) ─── */}
        <div className="pt-4 border-t border-slate-200/80 dark:border-[#334155]">
          <AttendancePage />
        </div>
      </div>
      {/* ─── RETAIL: COMPLETE PROFILE MODAL ─── */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border border-[#0D1B3E]/15 dark:border-[#334155] dark:shadow-[3px_3px_0px_#020617] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-[#334155] flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">Complete Your Profile</h3>
                <p className="text-xs text-slate-500 dark:text-slate-300">Personal Details, Parent Details &amp; Phone</p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E293B] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingProfile(true);
                try {
                  const token = getTabToken();
                  const res = await fetch('/api/portals/student/profile', {
                    method: 'PATCH',
                    credentials: 'include',
                    headers: {
                      'Content-Type': 'application/json',
                      ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify(profileForm),
                  });
                  const filledCount = [
                    profileForm.fullName,
                    profileForm.phone,
                    profileForm.dateOfBirth,
                    profileForm.address,
                    profileForm.parentName,
                    profileForm.parentPhone,
                  ].filter((v) => String(v || '').trim().length > 0).length;
                  const nextPct = Math.max(retailStatus.profileCompletion, Math.round((filledCount / 6) * 100));
                  if (res.ok) {
                    setRetailStatus((prev) => ({ ...prev, profileCompletion: nextPct }));
                  }
                } catch {
                  // non-blocking
                } finally {
                  setSavingProfile(false);
                  setShowProfileModal(false);
                }
              }}
              className="p-5 space-y-4"
            >
              <div className="space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Personal Details</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="date"
                    placeholder="Date of Birth"
                    value={profileForm.dateOfBirth}
                    onChange={(e) => setProfileForm((p) => ({ ...p, dateOfBirth: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Address"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Phone &amp; Parent Details</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="tel"
                    placeholder="Student Phone"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="text"
                    placeholder="Parent / Guardian Name"
                    value={profileForm.parentName}
                    onChange={(e) => setProfileForm((p) => ({ ...p, parentName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <input
                  type="tel"
                  placeholder="Parent Phone"
                  value={profileForm.parentPhone}
                  onChange={(e) => setProfileForm((p) => ({ ...p, parentPhone: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 rounded-xl bg-[#0052CC] hover:bg-[#0041A8] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Selection Pop-up Modal */}
      {showBatchSelectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#FFFDF7] border-2 border-[#0D1B3E] shadow-[6px_6px_0px_#0D1B3E] p-6 relative">
            <button
              type="button"
              onClick={() => setShowBatchSelectModal(false)}
              aria-label="Close modal"
              className="absolute top-4 right-4 p-1.5 rounded-lg border-2 border-[#0D1B3E] bg-white hover:bg-slate-100 text-[#0D1B3E]"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="w-12 h-12 rounded-2xl bg-[#FEF08A] border-2 border-[#0D1B3E] flex items-center justify-center mb-4">
              <Calendar className="w-6 h-6 text-[#0D1B3E]" />
            </div>
            <h3 className="text-xl font-black text-[#0D1B3E]">Select your batch to get started</h3>
            <p className="mt-2 text-xs sm:text-sm font-semibold text-[#0D1B3E]/75">
              You haven&apos;t enrolled in a batch yet. Pick a Weekday or Weekend schedule that works best for you.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <Link
                href="/student/select-batch"
                className="flex-1 py-3 px-4 rounded-xl bg-[#A7F3D0] hover:bg-[#6EE7B7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-center text-sm font-black text-[#0D1B3E] flex items-center justify-center gap-2"
              >
                Choose Batch →
              </Link>
              <button
                type="button"
                onClick={() => setShowBatchSelectModal(false)}
                className="py-3 px-4 rounded-xl bg-white border-2 border-[#0D1B3E] text-xs font-extrabold text-[#0D1B3E]"
              >
                Later
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Profile Completion Gate Modal */}
      {showProfileGateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#FFFDF7] border-2 border-[#0D1B3E] shadow-[6px_6px_0px_#0D1B3E] p-6 relative">
            <button
              type="button"
              onClick={() => setShowProfileGateModal(false)}
              aria-label="Close modal"
              className="absolute top-4 right-4 p-1.5 rounded-lg border-2 border-[#0D1B3E] bg-white hover:bg-slate-100 text-[#0D1B3E]"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="w-12 h-12 rounded-2xl bg-[#FCE7F3] border-2 border-[#0D1B3E] flex items-center justify-center mb-4">
              <User className="w-6 h-6 text-[#0D1B3E]" />
            </div>
            <h3 className="text-xl font-black text-[#0D1B3E]">Complete your Profile</h3>
            <p className="mt-2 text-xs sm:text-sm font-semibold text-[#0D1B3E]/75">
              Please complete your student profile before accessing Live Classes or LSRW Practice.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <Link
                href="/profile"
                className="flex-1 py-3 px-4 rounded-xl bg-[#FEF08A] hover:bg-[#FDE047] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-center text-sm font-black text-[#0D1B3E] flex items-center justify-center gap-2"
              >
                Complete your Profile →
              </Link>
              <button
                type="button"
                onClick={() => setShowProfileGateModal(false)}
                className="py-3 px-4 rounded-xl bg-white border-2 border-[#0D1B3E] text-xs font-extrabold text-[#0D1B3E]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
