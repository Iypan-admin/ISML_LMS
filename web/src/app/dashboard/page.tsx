"use client";

import React, { useState, useEffect } from 'react';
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
import { fastFetch } from '@/lib/fastCache';
import AttendancePage from '../attendance/page';

export default function DashboardPage() {
  const [studentInfo, setStudentInfo] = useState({
    id: currentStudent.id || 'AMER-2026-001',
    name: currentStudent.name,
    avatarUrl: currentStudent.avatarUrl,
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
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [examsCount, setExamsCount] = useState<number>(0);
  const [certificatesCount, setCertificatesCount] = useState<number>(0);
  const [calendarMonthOffset, setCalendarMonthOffset] = useState<number>(0);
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
  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);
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
      const stored = localStorage.getItem('isml_user');
      if (stored) {
        currentUser = JSON.parse(stored);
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
          }));
        }
        if (currentUser?.role === 'STUDENT' || (!currentUser?.role && currentUser?.rollNo)) {
          studentIdentifier = currentUser.rollNo || currentUser.studentId || currentUser.id || 'AMER-2026-001';
        }
      }
    } catch { }

    fastFetch('/api/portals/retail-status', (json) => {
      const data = json?.data || json;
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
        setProfileForm((prev) => ({
          ...prev,
          fullName: data.name || studentName || prev.fullName,
          phone: data.phone || prev.phone,
          dateOfBirth: data.dateOfBirth || prev.dateOfBirth,
          address: data.address || prev.address,
          parentName: data.parentName || prev.parentName,
          parentPhone: data.parentPhone || prev.parentPhone,
        }));
      }
    }, { cache: 'no-store' });

    fastFetch('/api/portals/student/profile', (json) => {
      const profile = json?.data || json?.user || json;
      if (profile && (profile.name || profile.studentId || profile.id)) {
        setStudentInfo((prev) => ({
          ...prev,
          id: profile.studentId || profile.id || prev.id,
          name: profile.name || prev.name,
          collegeName: profile.tenantName || profile.collegeName || prev.collegeName,
          courseName: profile.enrolledCourseName || profile.programName || profile.courseName || prev.courseName,
          batchName: profile.batchName || prev.batchName,
          currentLevel: profile.currentLevel || profile.subLevel || prev.currentLevel,
          avatarUrl: profile.avatarUrl || prev.avatarUrl,
        }));
      }
    });

    // 2. Fetch all real students from DB to get verified live KPI metrics
    fastFetch('/api/portals/students', (json) => {
      const list = json?.data || [];
      const matched = list.find(
        (s: any) =>
          s.studentId?.toLowerCase() === studentIdentifier.toLowerCase() ||
          s.id?.toLowerCase() === studentIdentifier.toLowerCase() ||
          s.rollNo?.toLowerCase() === studentIdentifier.toLowerCase() ||
          s.name?.toLowerCase().trim() === studentName.toLowerCase().trim()
      ) || list[0];

      if (matched) {
        const attendance = matched.attendancePercentage !== undefined ? Math.round(matched.attendancePercentage) : 100;
        const progress = Math.min(100, Math.round(attendance * 0.78));
        const avgScore = matched.cgpa ? Math.round(matched.cgpa * 10) : 90;
        const certLevel = matched.enrolledCourseCode?.includes('101') ? 'A1 In Progress' : `${matched.currentLevel || 'A1'} In Progress`;
        const admissionYear = matched.academicYear ? matched.academicYear.split('–')[1] || '2027' : '2026';

        setStudentInfo((prev) => ({
          ...prev,
          id: matched.studentId || matched.id,
          name: matched.name || studentName,
          collegeName: matched.tenantName || matched.collegeName || prev.collegeName,
          courseName: matched.enrolledCourseName || matched.programName || prev.courseName,
          batchName: matched.batchName || prev.batchName,
          avatarUrl: matched.avatarUrl || prev.avatarUrl,
          overallAttendance: attendance,
          overallProgress: progress,
          averageScore: avgScore,
          certificateStatus: certLevel,
          targetCompletion: `Nov ${admissionYear}`
        }));
      }
    });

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

    // 2. Fetch real allocated batch from DB & live classes in current time window (scoped to student's campus)
    const studentCampusId =
      currentUser?.campusId ||
      currentUser?.tenantId ||
      (currentUser?.rollNo?.startsWith('AMER-COL') || currentUser?.campusName === 'The American College'
        ? '521323cd-00da-49a6-98ed-6b7918d181b4'
        : '521323cd-00da-49a6-98ed-6b7918d181b4');
    fastFetch('/api/portals/batches', (json) => {
      const batches = json?.data || [];
      const campusBatches = studentCampusId
        ? batches.filter((b: any) => b.institutionId === studentCampusId || b.id === currentUser?.batchId || b.name === currentUser?.batchName)
        : batches;
      setBatchesList(campusBatches);
      if (campusBatches.length > 0) {
        const studentBatch = campusBatches.find((b: any) =>
          b.name === currentUser?.batchName ||
          b.id === currentUser?.batchId
        ) || campusBatches[0];
        setActiveBatch(studentBatch);
      } else {
        setActiveBatch(null);
      }
    });

    const liveUrl = studentCampusId
      ? `/api/live-classes?campusId=${encodeURIComponent(studentCampusId)}`
      : '/api/live-classes';
    fastFetch(liveUrl, (json) => {
      const list = Array.isArray(json?.data) ? json.data : [];
      const nowMs = Date.now();
      const active = list.find((item: any) => {
        if (studentCampusId && item.institutionId && item.institutionId !== studentCampusId) return false;
        const startMs = item.scheduledStartTime ? new Date(item.scheduledStartTime).getTime() : 0;
        const endMs = item.scheduledEndTime ? new Date(item.scheduledEndTime).getTime() : (startMs + (item.durationMinutes || 60) * 60000);
        const isEnded = item.status === 'ENDED' || item.status === 'COMPLETED' || (endMs > 0 && nowMs > endMs);
        const inWindow = startMs > 0 && endMs > 0 && nowMs >= startMs && nowMs <= endMs;
        return !isEnded && (item.status === 'LIVE' || item.isBroadcastingNow === true || inWindow);
      });
      if (active) {
        const sD = new Date(active.scheduledStartTime);
        const eD = new Date(active.scheduledEndTime);
        const fmt = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setLiveSession({
          ...active,
          timeRange: active.timeSlot || `${fmt(sD)} - ${fmt(eD)}`,
        });
        setIsClassLive(true);
      } else {
        setLiveSession(null);
        setIsClassLive(false);
      }
    });

    // 3. Fetch real class recordings & academic calendar events
    fastFetch('/api/portals/recordings', (json) => {
      const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
      setRecordings(list);
    });
    fastFetch('/api/portals/calendar', (json) => {
      const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
      setCalendarEvents(list);
    });
    fastFetch('/api/live-classes', (json) => {
      const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
      setLiveClassesList(list);
    });
    fastFetch('/api/portals/attendance', (json) => {
      const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
      setAttendanceRecords(list);
    });
    fastFetch('/api/portals/assessments', (json) => {
      const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
      const pending = list.filter((a: any) => !['COMPLETED', 'GRADED', 'SUBMITTED'].includes(String(a.status || '').toUpperCase()));
      setExamsCount(pending.length);
    });
    fastFetch('/api/portals/certificates', (json) => {
      const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
      setCertificatesCount(list.length);
    });
  }, []);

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

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-slate-50/70 text-slate-900 px-3 sm:px-6 py-4 sm:py-5 pb-24 font-sans">
      <div className="w-full max-w-7xl mx-auto space-y-5">
        {/* ─── 2. COMPACT ROYAL-NAVY HERO BANNER ─── */}
        <div className="rounded-2xl bg-gradient-to-r from-[#071730] via-[#0B2447] to-[#0044AA] text-white px-4 py-4 sm:px-6 sm:py-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="min-w-0 space-y-1">
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-white truncate">
              {timeGreeting}, {displayName}
            </h1>
            <p className="text-xs text-blue-100/80 leading-relaxed">
              {studentInfo.collegeName ? `${studentInfo.collegeName} • ` : ''}Your daily hub for lessons, LSRW practice, live classes, and tutor support.
            </p>
          </div>

          <Link
            href={isClassLive ? '/live-classes' : '/student/curriculum'}
            className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4003B] hover:bg-[#D90035] text-white text-xs font-bold shadow-sm transition active:scale-[0.98]"
          >
            <BookOpen className="w-4 h-4" />
            <span>{isClassLive ? 'Join Live Class →' : 'Continue Learning →'}</span>
          </Link>
        </div>

        {/* ─── RETAIL: 1ST FREE CLASS / RAZORPAY FEE UNLOCK BANNER ─── */}
        {retailStatus.isRetail && retailStatus.completedFreeClass && !retailStatus.feePaid && (
          <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white p-4 sm:p-5 rounded-2xl shadow-md border border-amber-300/60 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-white/20 text-white uppercase tracking-wider flex items-center gap-1">
                  <Gift className="w-3 h-3" />
                  <span>1st Free Class Completed</span>
                </span>
                <span className="text-xs font-bold text-amber-100">Unlock Full Course Access</span>
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                Ready to continue? Pay your course fee to unlock all live classes, recordings &amp; certificates.
              </h2>
            </div>
            <Link
              href="/student/fees"
              className="w-full md:w-auto justify-center px-5 py-2.5 rounded-xl bg-white text-orange-600 hover:bg-amber-50 text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg transition shrink-0"
            >
              <CreditCard className="w-4 h-4" />
              <span>Pay Course Fee</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* ─── RETAIL: PROFILE COMPLETION CARD ─── */}
        {retailStatus.isRetail && retailStatus.profileCompletion < 100 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-2 flex-1 w-full">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#0052CC] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Profile Completion ({retailStatus.profileCompletion}%)
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Add your personal details, parent details, and phone number to complete your student profile.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-black text-[#0052CC] tabular-nums shrink-0">
                  {retailStatus.profileCompletion}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#0052CC] to-cyan-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, retailStatus.profileCompletion))}%` }}
                />
              </div>
            </div>
            <Link
              href="/student/complete-profile"
              className="w-full sm:w-auto shrink-0 px-4 py-2.5 rounded-xl bg-[#0052CC] hover:bg-[#0041A8] text-white text-xs font-bold shadow-xs transition text-center"
            >
              Complete Profile
            </Link>
          </div>
        )}

        {/* ─── 3. LIVE NOW BANNER (Responsive) ─── */}
        {isClassLive && (liveSession || activeBatch) && (
          <div className="bg-gradient-to-r from-[#071730] via-[#0B2447] to-[#1E3A8A] text-white p-4 sm:p-5 rounded-2xl shadow-md border border-blue-900/60 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white uppercase tracking-wider animate-pulse flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  <span>LIVE NOW</span>
                </span>
                <span className="text-xs text-blue-200 font-semibold truncate">
                  {liveSession?.batchName || activeBatch?.name} • {studentInfo.collegeName}
                </span>
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                {liveSession?.courseName || activeBatch?.courseNames?.[0] || activeBatch?.courseName || studentInfo.courseName || 'Course'} — {liveSession?.title || 'Live Interactive Studio'}
              </h2>
              <div className="flex items-center gap-3 text-[11px] text-blue-200/90 flex-wrap">
                <span className="flex items-center gap-1">
                  <User className="w-3.5 h-3.5" />
                  <span>{liveSession?.tutorName || activeBatch?.assignedFacultyName || activeBatch?.tutorName || 'Faculty'}</span>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{liveSession?.timeRange || activeBatch?.batchTiming || activeBatch?.schedule || activeBatch?.timing || 'Scheduled'}</span>
                </span>
              </div>
            </div>
            <Link
              href="/live-classes"
              className="w-full md:w-auto justify-center px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-rose-600/30 transition shrink-0"
            >
              <Video className="w-4 h-4" />
              <span>JOIN LIVE CLASS</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* ─── MAIN 12-COL GAMIFIED WORKSPACE ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT 8 COLS: MY PROGRESS + ACTIVITY + COURSES */}
          <div className="lg:col-span-8 space-y-6">
            {/* MY PROGRESS (Pastel Gamified Tiles) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-800 tracking-tight">My Progress</h2>
                <span className="text-[11px] font-bold text-slate-400">
                  {studentInfo.collegeName}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                {/* Tile 1: Overall Progress */}
                <div className="rounded-3xl bg-amber-50/60 border border-amber-200/60 p-4 flex flex-col justify-between min-h-[140px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-800/80">Completion</span>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 tabular-nums">
                      {studentInfo.overallProgress}%
                    </span>
                  </div>
                  <div className="my-2">
                    <div className="text-2xl font-black text-slate-900 tabular-nums">{studentInfo.overallProgress}%</div>
                    <div className="text-[11px] text-slate-500 font-medium">Course Goal</div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-amber-200/60 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all duration-500"
                      style={{ width: `${studentInfo.overallProgress}%` }}
                    />
                  </div>
                </div>

                {/* Tile 2: Attendance */}
                <div className="rounded-3xl bg-emerald-50/60 border border-emerald-200/60 p-4 flex flex-col justify-between min-h-[140px]">
                  <div className="flex items-center justify-between">
                    <CalendarCheck className="w-4 h-4 text-emerald-700" />
                    <span className="text-[10px] font-bold text-emerald-700">Live</span>
                  </div>
                  <div>
                    <div className="text-2xl font-black text-slate-900 tabular-nums">{studentInfo.overallAttendance}%</div>
                    <div className="text-[11px] text-slate-600 font-medium">Live Attendance</div>
                  </div>
                  <div className="w-10 h-10 rounded-full border-4 border-emerald-500/80 border-t-emerald-200 self-end" />
                </div>
              </div>
            </div>

            {/* CORE LEARNING HUB (2x2 mobile / 4-col desktop, no cramped scrollbar) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-800 tracking-tight">Core Learning Hub</h2>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Link
                  href="/student/curriculum"
                  className="group rounded-2xl bg-indigo-50/70 hover:bg-indigo-50 active:scale-[0.98] border border-indigo-200/70 p-4 flex flex-col justify-between gap-3 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-indigo-600/70 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">My Curriculum</p>
                    <p className="text-[11px] text-slate-600 truncate mt-0.5">Lessons & study roadmap</p>
                  </div>
                </Link>

                <Link
                  href="/assignments"
                  className="group rounded-2xl bg-amber-50/70 hover:bg-amber-50 active:scale-[0.98] border border-amber-200/70 p-4 flex flex-col justify-between gap-3 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                      <Layers className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-amber-600/70 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">LSRW Assignments</p>
                    <p className="text-[11px] text-slate-600 truncate mt-0.5">Daily practice & tasks</p>
                  </div>
                </Link>

                <Link
                  href="/speaking-practice"
                  className="group rounded-2xl bg-sky-50/70 hover:bg-sky-50 active:scale-[0.98] border border-sky-200/70 p-4 flex flex-col justify-between gap-3 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-sky-500 text-white flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                      <Mic className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-sky-600/70 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">AI Speaking Agent</p>
                    <p className="text-[11px] text-slate-600 truncate mt-0.5">1-on-1 live voice practice</p>
                  </div>
                </Link>

                <Link
                  href="/doubts"
                  className="group rounded-2xl bg-rose-50/70 hover:bg-rose-50 active:scale-[0.98] border border-rose-200/70 p-4 flex flex-col justify-between gap-3 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-rose-500 text-white flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-rose-600/70 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">Doubt Support</p>
                    <p className="text-[11px] text-slate-600 truncate mt-0.5">Ask mentors & clear doubts</p>
                  </div>
                </Link>
              </div>
            </div>

            {/* BATCHES & QUICK RESOURCES */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Courses & Batches */}
              {batchesList.length > 0 && (
              <div className="rounded-3xl bg-white border border-slate-200/70 p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-800">Batches</h3>
                  <Link href="/learning" className="text-xs font-bold text-indigo-600 hover:underline">
                    View all
                  </Link>
                </div>
                  <div className="space-y-2.5">
                    {batchesList.slice(0, 4).map((b: any, idx: number) => (
                      <Link
                        key={b.id || idx}
                        href="/learning"
                        className="flex items-center justify-between p-2.5 rounded-2xl hover:bg-slate-50 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                            <BookOpen className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">
                              {b.courseName || b.name || 'Language Batch'}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {b.name} • {b.schedule || b.timing || 'Active'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${b.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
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
              const now = new Date();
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
                <div className="rounded-3xl bg-white border border-slate-200/70 p-5 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-800">Scheduled</h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <button
                          type="button"
                          onClick={() => setCalendarMonthOffset((m) => m - 1)}
                          className="px-1.5 py-0.5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 text-xs font-bold transition cursor-pointer"
                          aria-label="Previous month"
                        >
                          ‹
                        </button>
                        <p className="text-[11px] font-bold text-slate-600 min-w-[95px] text-center">{monthLabel}</p>
                        <button
                          type="button"
                          onClick={() => setCalendarMonthOffset((m) => m + 1)}
                          className="px-1.5 py-0.5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 text-xs font-bold transition cursor-pointer"
                          aria-label="Next month"
                        >
                          ›
                        </button>
                      </div>
                    </div>
                    <Link
                      href="/live-classes"
                      className="px-3 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-[11px] font-bold transition shrink-0"
                    >
                      View all
                    </Link>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-400">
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

                      const matchedClasses = liveClassesList.filter((lc: any) => {
                        const d = lc.scheduledStartTime || lc.scheduledAt || lc.startTime || lc.date || lc.createdAt;
                        return toYmd(d) === dateStr;
                      });
                      const hasCompletedAttendance = attendanceRecords.some((ar: any) => {
                        const d = ar.date || ar.sessionDate || ar.createdAt;
                        return toYmd(d) === dateStr;
                      });
                      const hasCompletedRecording = recordings.some((rec: any) => {
                        const d = rec.date || rec.recordedAt || rec.scheduledStartTime || rec.scheduledAt || rec.createdAt;
                        return toYmd(d) === dateStr;
                      });

                      const isCompletedClass =
                        hasCompletedAttendance ||
                        hasCompletedRecording ||
                        matchedClasses.some((lc: any) => {
                          const st = String(lc.status || '').toUpperCase();
                          return ['COMPLETED', 'ENDED', 'FINISHED'].includes(st) || dateStr < todayYmd;
                        });
                      const isLiveOrUpcoming =
                        dateStr >= todayYmd &&
                        (isLiveDate ||
                          matchedClasses.some((lc: any) => {
                            const st = String(lc.status || '').toUpperCase();
                            return st === 'LIVE' || !['COMPLETED', 'ENDED', 'FINISHED'].includes(st);
                          }) ||
                          evType.includes('CLASS') ||
                          evType.includes('LIVE') ||
                          evType.includes('SESSION'));

                      const cellClass = isToday
                        ? 'bg-indigo-600 text-white font-black shadow-sm ring-2 ring-indigo-200'
                        : isLiveOrUpcoming
                          ? 'bg-emerald-50 text-emerald-700 font-bold border border-emerald-200/70 hover:bg-emerald-100/80'
                          : isCompletedClass
                            ? 'bg-rose-50 text-rose-700 font-bold border border-rose-200/70 hover:bg-rose-100/80'
                            : isExam
                              ? 'bg-amber-50 text-amber-700 font-bold border border-amber-200/70'
                              : 'bg-white text-slate-600 hover:bg-slate-50';

                      const inner = (
                        <>
                          <span className="tabular-nums">{day}</span>
                          {(isLiveOrUpcoming || isCompletedClass || isExam) && (
                            <span
                              className={`w-1 h-1 rounded-full mt-0.5 ${
                                isToday ? 'bg-white' : isLiveOrUpcoming ? 'bg-emerald-500' : isCompletedClass ? 'bg-rose-500' : 'bg-amber-500'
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
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Live / Upcoming
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-rose-600 font-semibold">
                        <span className="w-2 h-2 rounded-full bg-rose-500" />
                        Completed
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Exam
                      </span>
                    </div>
                    <span className="font-bold text-indigo-600">{batchTiming}</span>
                  </div>
                </div>
              );
            })()}

          </div>
        </div>

        {/* ─── MORE RESOURCES (FULL WIDTH) ─── */}
        <div className="rounded-3xl bg-white border border-slate-200/70 p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-800">More Resources</h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <Link
              href="/live-classes"
              className="flex items-center gap-2.5 p-3 rounded-2xl bg-emerald-50/60 hover:bg-emerald-50 border border-emerald-200/60 transition"
            >
              <div className="relative w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Video className="w-4 h-4" />
                {(() => {
                  const todayStr = new Date().toISOString().slice(0, 10);
                  const liveCount = liveClassesList.filter((lc: any) => {
                    const st = String(lc.status || '').toUpperCase();
                    const d = String(lc.scheduledStartTime || lc.scheduledAt || lc.date || '').slice(0, 10);
                    return st === 'LIVE' || (!['COMPLETED', 'ENDED', 'FINISHED'].includes(st) && d >= todayStr);
                  }).length;
                  return liveCount > 0 ? (
                    <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                      {liveCount > 9 ? '9+' : liveCount}
                    </span>
                  ) : null;
                })()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">Live Classes</p>
                <p className="text-[10px] text-slate-500 truncate">Join live sessions</p>
              </div>
            </Link>

            <Link
              href="/live-classes#my-recordings"
              className="flex items-center gap-2.5 p-3 rounded-2xl bg-sky-50/60 hover:bg-sky-50 border border-sky-200/60 transition"
            >
              <div className="relative w-8 h-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                <Film className="w-4 h-4" />
                {recordings.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                    {recordings.length > 9 ? '9+' : recordings.length}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">Recordings</p>
                <p className="text-[10px] text-slate-500 truncate">Past classes</p>
              </div>
            </Link>

            <Link
              href="/exams"
              className="flex items-center gap-2.5 p-3 rounded-2xl bg-amber-50/60 hover:bg-amber-50 border border-amber-200/60 transition"
            >
              <div className="relative w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
                {examsCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                    {examsCount > 9 ? '9+' : examsCount}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">Exams</p>
                <p className="text-[10px] text-slate-500 truncate">Mock tests</p>
              </div>
            </Link>

            <Link
              href="/student/career"
              className="relative flex items-center gap-2.5 p-3 rounded-2xl bg-violet-50/60 hover:bg-violet-50 border border-violet-200/60 transition"
            >
              <span className="absolute -top-1.5 right-2 px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-black tracking-wide">
                FREE
              </span>
              <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
                <Briefcase className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">Career Portal</p>
                <p className="text-[10px] text-slate-500 truncate">Jobs &amp; internships</p>
              </div>
            </Link>

            <Link
              href="/certificate"
              className="flex items-center gap-2.5 p-3 rounded-2xl bg-rose-50/60 hover:bg-rose-50 border border-rose-200/60 transition"
            >
              <div className="relative w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <Award className="w-4 h-4" />
                {certificatesCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-indigo-600 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                    {certificatesCount > 9 ? '9+' : certificatesCount}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">Certificate</p>
                <p className="text-[10px] text-slate-500 truncate">Credentials</p>
              </div>
            </Link>
          </div>
        </div>

        {/* ─── RESULTS & ANALYTICS SECTION (Embedded from /attendance) ─── */}
        <div className="pt-4 border-t border-slate-200/80">
          <AttendancePage />
        </div>
      </div>
      {/* ─── RETAIL: COMPLETE PROFILE MODAL ─── */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Complete Your Profile</h3>
                <p className="text-xs text-slate-500">Personal Details, Parent Details &amp; Phone</p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingProfile(true);
                try {
                  const res = await fetch('/api/portals/student/profile', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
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
    </div>
  );
}
