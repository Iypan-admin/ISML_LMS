// ============================================================================
// AiYpan LMS — MASTER TUTOR DASHBOARD (/tutor/dashboard)
// Multi-Role Unified Teaching Command: Lead Trainer, Substitute, Doubt Solver, Assistant Tutor
// Dynamic batch permissions assigned by Academic Manager
// ============================================================================

"use client";

import React, { useState, useMemo, useEffect, useLayoutEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Video,
  Users,
  CheckSquare,
  MessageSquare,
  ClipboardList,
  Award,
  BookOpen,
  Calendar,
  Clock,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  AlertCircle,
  Lock,
  Unlock,
  Radio,
  FileText,
  UserCheck,
  CheckCircle2,
  CalendarDays,
  ExternalLink,
  GraduationCap,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import StatCard from '@/components/common/StatCard';
import FacultyRoleSwitcherBar from '@/components/tutor/FacultyRoleSwitcherBar';
import { fastCache } from '@/lib/fastCache';
import { useTutor } from '@/context/TutorContext';
import { mockLiveClasses } from '@/mock/liveClasses';

import { mockDoubtThreads } from '@/mock/doubts';
import { TutorRoleType } from '@/mock/facultyAssignments';
import { useToast } from '@/context/ToastContext';
import LiveWebinarStudioModal from '@/components/tutor/LiveWebinarStudioModal';

export default function MasterTutorDashboardPage() {
  const { showSuccess, showInfo } = useToast();
  const [activeWebinar, setActiveWebinar] = useState<{ batchName: string; subjectName: string; id?: string; tutorRole?: string } | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('isml_tutor_active_webinar') || sessionStorage.getItem('isml_tutor_active_webinar');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && (parsed.batchName || parsed.subjectName)) return parsed;
        }
      } catch {}
    }
    return null;
  });

  // Restore active webinar on client mount from localStorage / sessionStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('isml_tutor_active_webinar') || sessionStorage.getItem('isml_tutor_active_webinar');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && (parsed.batchName || parsed.subjectName)) {
            setActiveWebinar(parsed);
          }
        }
      } catch {}
    }
  }, []);

  const handleOpenWebinar = (data: { batchName: string; subjectName: string; id?: string; tutorRole?: string }) => {
    setActiveWebinar(data);
    if (typeof window !== 'undefined') {
      try {
        const val = JSON.stringify(data);
        localStorage.setItem('isml_tutor_active_webinar', val);
        sessionStorage.setItem('isml_tutor_active_webinar', val);
      } catch {}
    }
  };

  const handleCloseWebinar = () => {
    setActiveWebinar(null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('isml_tutor_active_webinar');
        sessionStorage.removeItem('isml_tutor_active_webinar');
      } catch {}
    }
  };
  const {
    currentFaculty,
    myAllocations,
    activeRoleFilter,
    setActiveRoleFilter,
    canStartLiveClassForBatch,
    canMarkAttendanceForBatch,
    canGradeAssignmentsForBatch,
    canAnswerDoubtsForBatch,
  } = useTutor();

  // Real-time slot status checker (Checks if slot is currently LIVE, UPCOMING, or CONCLUDED)
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 30000); // refresh every 30s
    return () => clearInterval(timer);
  }, []);

  const getSlotTimingStatus = (scheduleSlots: string[] = []) => {
    if (!scheduleSlots || scheduleSlots.length === 0) return { isLive: false, label: 'No Live Schedule', badge: 'bg-slate-100 text-slate-500' };

    const daysMap: Record<string, number> = {
      SUN: 0, SUNDAY: 0,
      MON: 1, MONDAY: 1,
      TUE: 2, TUESDAY: 2,
      WED: 3, WEDNESDAY: 3,
      THU: 4, THURSDAY: 4,
      FRI: 5, FRIDAY: 5,
      SAT: 6, SATURDAY: 6,
    };

    const currentDay = currentTime.getDay();
    const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();

    let isScheduledToday = false;
    let isCurrentlyLive = false;
    let startsSoon = false;
    let timeRangeText = '';

    for (const slotStr of scheduleSlots) {
      // Parse days e.g. "Mon, Wed, Fri 07:30 PM - 09:00 PM" or "Mon & Wed 10:00 AM - 11:30 AM"
      const parts = slotStr.split(/\d/);
      const daysPart = parts[0] || '';
      const matchedDays = Object.keys(daysMap).filter((d) => new RegExp(`\\b${d}\\b`, 'i').test(daysPart));

      const matchesDay = matchedDays.some((d) => daysMap[d] === currentDay);
      if (matchesDay) {
        isScheduledToday = true;

        // Extract time range e.g. "07:30 PM - 09:00 PM"
        const timeMatch = slotStr.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))\s*[-–]\s*(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
        if (timeMatch) {
          timeRangeText = `${timeMatch[1]} - ${timeMatch[2]}`;
          const parseMinutes = (t: string) => {
            const [time, meridiem] = t.trim().split(/\s+/);
            const [h, m] = time.split(':').map(Number);
            let hours = h % 12;
            if (meridiem.toUpperCase() === 'PM') hours += 12;
            return hours * 60 + m;
          };

          const startMinutes = parseMinutes(timeMatch[1]);
          const endMinutes = parseMinutes(timeMatch[2]);

          // Enable 15 minutes before session begins up until end time
          if (currentMinutes >= startMinutes - 15 && currentMinutes <= endMinutes) {
            isCurrentlyLive = true;
          } else if (currentMinutes < startMinutes && startMinutes - currentMinutes <= 60) {
            startsSoon = true;
          }
        }
      }
    }

    if (isCurrentlyLive) {
      return { isLive: true, label: '🔴 LIVE SESSION IN PROGRESS', badge: 'bg-rose-100 text-rose-700 border-rose-300 animate-pulse' };
    }
    if (startsSoon) {
      return { isLive: false, label: '⏳ UPCOMING IN < 1 HOUR', badge: 'bg-amber-100 text-amber-800 border-amber-300' };
    }
    if (isScheduledToday) {
      return { isLive: false, label: `SCHEDULED TODAY (${timeRangeText || 'Upcoming'})`, badge: 'bg-blue-100 text-blue-800 border-blue-200' };
    }
    return { isLive: false, label: 'NO ACTIVE SESSION NOW', badge: 'bg-slate-100 text-slate-600 border-slate-200' };
  };
  const filteredAllocations = useMemo(() => {
    if (activeRoleFilter === 'ALL') return myAllocations;
    return myAllocations.filter((a) => a.tutorRole === activeRoleFilter);
  }, [myAllocations, activeRoleFilter]);

  // Lead Batches Count
  const leadBatches = myAllocations.filter((a) => a.tutorRole === 'LEAD_TRAINER');
  const substituteBatches = myAllocations.filter((a) => a.tutorRole === 'SUBSTITUTE_TUTOR');
  const doubtBatches = myAllocations.filter((a) => a.tutorRole === 'DOUBT_SOLVING_TUTOR');
  const assistantBatches = myAllocations.filter((a) => a.tutorRole === 'ASSISTANT_TUTOR');

  // Pending Tasks
  const pendingDoubtsCount = 0;
  const [pendingAssignmentsCount, setPendingAssignmentsCount] = useState(0);
  const [curriculumSessions, setCurriculumSessions] = useState<any[]>([]);
  const [curriculumLoading, setCurriculumLoading] = useState(true);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [liveClassesList, setLiveClassesList] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [calendarMonthOffset, setCalendarMonthOffset] = useState<number>(0);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = sessionStorage.getItem('isml_tutor_dashboard_cache') || localStorage.getItem('isml_tutor_dashboard_cache');
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached && typeof cached === 'object') {
          if (typeof cached.pendingAssignmentsCount === 'number') setPendingAssignmentsCount(cached.pendingAssignmentsCount);
          if (Array.isArray(cached.curriculumSessions)) setCurriculumSessions(cached.curriculumSessions);
          if (Array.isArray(cached.liveClassesList)) setLiveClassesList(cached.liveClassesList);
          if (Array.isArray(cached.calendarEvents)) setCalendarEvents(cached.calendarEvents);
          if (Array.isArray(cached.attendanceRecords)) setAttendanceRecords(cached.attendanceRecords);
          setCurriculumLoading(false);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cacheState: Record<string, any> = {};
    try {
      const existing = sessionStorage.getItem('isml_tutor_dashboard_cache') || localStorage.getItem('isml_tutor_dashboard_cache');
      if (existing) Object.assign(cacheState, JSON.parse(existing));
    } catch {}

    const persistCache = () => {
      try {
        const serialized = JSON.stringify(cacheState);
        sessionStorage.setItem('isml_tutor_dashboard_cache', serialized);
        localStorage.setItem('isml_tutor_dashboard_cache', serialized);
      } catch {}
    };

    fetch('/api/portals/assignments')
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        if (d?.data && Array.isArray(d.data)) {
          setPendingAssignmentsCount(d.data.length);
          cacheState.pendingAssignmentsCount = d.data.length;
          persistCache();
        }
      })
      .catch(() => {});

    fetch('/api/portals/curriculum-sessions')
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        const list = Array.isArray(d?.data) ? d.data : Array.isArray(d?.sessions) ? d.sessions : Array.isArray(d) ? d : [];
        setCurriculumSessions(list);
        cacheState.curriculumSessions = list;
        persistCache();
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setCurriculumLoading(false);
      });

    const fetchLiveAndCalendar = (bypassCache = false) => {
      if (bypassCache) {
        fastCache.clear('/api/live-classes');
        fastCache.clear('/api/portals/calendar');
      }
      const fetchOpts: RequestInit | undefined = bypassCache ? { cache: 'no-store' } : undefined;

      fetch('/api/live-classes', fetchOpts)
        .then(r => r.json())
        .then(d => {
          if (cancelled) return;
          const list = Array.isArray(d?.data) ? d.data : Array.isArray(d?.classes) ? d.classes : Array.isArray(d) ? d : [];
          setLiveClassesList(list);
          setCurrentTime(new Date());
          fastCache.set('/api/live-classes', d);
          cacheState.liveClassesList = list;
          persistCache();
        })
        .catch(() => {});

      fetch('/api/portals/calendar', fetchOpts)
        .then(r => r.json())
        .then(d => {
          if (cancelled) return;
          const list = Array.isArray(d?.data) ? d.data : Array.isArray(d?.events) ? d.events : Array.isArray(d) ? d : [];
          setCalendarEvents(list);
          fastCache.set('/api/portals/calendar', d);
          cacheState.calendarEvents = list;
          persistCache();
        })
        .catch(() => {});
    };

    fetchLiveAndCalendar(false);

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
        fetchLiveAndCalendar(true);
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);

    fetch('/api/portals/attendance')
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        const list = Array.isArray(d?.data) ? d.data : Array.isArray(d?.records) ? d.records : Array.isArray(d) ? d : [];
        setAttendanceRecords(list);
        cacheState.attendanceRecords = list;
        persistCache();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, []);

  const handleStartClass = (batchName: string, subjectName: string, tutorRole: string = 'LEAD_TRAINER') => {
    handleOpenWebinar({ batchName, subjectName, id: 'live-class-french-01', tutorRole });
  };

  const handleDeniedAccess = (roleName: string) => {
    showInfo(`Access Restricted: This batch is assigned to you as "${roleName}". Live Class creation is reserved for Lead Trainers.`);
  };

  // If Tutor is inside active webinar studio, render ONLY the full-screen Studio Classroom Modal!
  // This completely eliminates any background dashboard flash during page refresh.
  if (activeWebinar) {
    const isHost = activeWebinar.tutorRole !== 'DOUBT_SOLVING_TUTOR' && activeWebinar.tutorRole !== 'ASSISTANT_TUTOR';
    return (
      <LiveWebinarStudioModal
        isOpen={true}
        onClose={handleCloseWebinar}
        classId={activeWebinar.id || 'live-class-french-01'}
        sessionTitle={`Interactive Live Webinar • ${activeWebinar.subjectName}`}
        batchName={activeWebinar.batchName}
        subjectCode="LIVE-WEBINAR-STUDIO"
        tutorName={currentFaculty.name}
        isHost={isHost}
        tutorRole={activeWebinar.tutorRole || 'LEAD_TRAINER'}
        onEndSession={handleCloseWebinar}
      />
    );
  }

  const tutorName = currentFaculty?.name || 'Tutor';
  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const allocStudents = myAllocations.reduce((sum: number, a: any) => sum + (Number(a.studentCount ?? a.enrolledStudentsCount ?? a._count?.enrollments) || 0), 0);
  const liveBatchStudentMap = new Map<string, number>();
  liveClassesList.forEach((lc: any) => {
    const key = String(lc.batchId || lc.batchName || '');
    const cnt = Number(lc.enrolledStudentsCount ?? lc.studentCount ?? lc.batch?._count?.enrollments ?? 0);
    if (key && cnt > (liveBatchStudentMap.get(key) || 0)) {
      liveBatchStudentMap.set(key, cnt);
    }
  });
  const totalStudentsCount = allocStudents > 0
    ? allocStudents
    : Array.from(liveBatchStudentMap.values()).reduce((s, n) => s + n, 0);

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-[#FFFBEB] text-[#0D1B3E] px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:p-8 font-sans overflow-x-hidden">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* ─── 1. COMPACT NEO-BRUTALIST HERO BANNER ─── */}
        <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-[#0D1B3E] px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="min-w-0 space-y-1">
            <h1 className="text-base sm:text-xl font-black tracking-tight truncate">
              {timeGreeting}, {tutorName}
            </h1>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-semibold truncate">
              {myAllocations.length} Assigned Batches • {leadBatches.length} Lead Cohorts • {pendingAssignmentsCount} Pending Grading
            </p>
          </div>
          <Link
            href="/tutor/live-classes"
            className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold shadow-[2px_2px_0px_#0D1B3E] transition"
          >
            <span>Live Studio →</span>
          </Link>
        </div>

        {/* ─── 2. MAIN 12-COL WORKSPACE ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT 8 COLS */}
          <div className="lg:col-span-8 space-y-6">
            {/* NEO-BRUTALIST KPI STRIP */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 flex flex-col justify-between min-h-[104px]">
                <span className="text-[11px] font-extrabold text-[#0D1B3E]/70 uppercase tracking-wider">Assigned Batches</span>
                <div className="text-2xl font-black text-[#0D1B3E] tabular-nums">{myAllocations.length}</div>
                <span className="text-[11px] text-[#0D1B3E]/70 font-bold">{leadBatches.length} Lead</span>
              </div>
              <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 flex flex-col justify-between min-h-[104px]">
                <span className="text-[11px] font-extrabold text-[#0D1B3E]/70 uppercase tracking-wider">Total Students</span>
                <div className="text-2xl font-black text-[#0D1B3E] tabular-nums">{totalStudentsCount}</div>
                <span className="text-[11px] text-[#0D1B3E]/70 font-bold">Enrolled</span>
              </div>
              <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 flex flex-col justify-between min-h-[104px]">
                <span className="text-[11px] font-extrabold text-[#0D1B3E]/70 uppercase tracking-wider">Pending Grading</span>
                <div className="text-2xl font-black text-[#0D1B3E] tabular-nums">{pendingAssignmentsCount}</div>
                <span className="text-[11px] text-[#0D1B3E]/70 font-bold">Assignments</span>
              </div>
              <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 flex flex-col justify-between min-h-[104px]">
                <span className="text-[11px] font-extrabold text-[#0D1B3E]/70 uppercase tracking-wider">Live Sessions</span>
                <div className="text-2xl font-black text-[#0D1B3E] tabular-nums">{liveClassesList.length}</div>
                <span className="text-[11px] text-[#0D1B3E]/70 font-bold">Scheduled</span>
              </div>
            </div>

            {/* CORE TEACHING HUB */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Link
                href="/tutor/live-classes"
                className="rounded-2xl bg-[#FFFDF5] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 flex flex-col justify-between gap-3 transition group"
              >
                <div className="w-9 h-9 rounded-xl bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center">
                  <Video className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-[#0D1B3E]">Live Webinar Studio</div>
                  <div className="text-[11px] text-[#0D1B3E]/70 font-semibold mt-0.5">Host & stream</div>
                </div>
              </Link>
              <Link
                href="/tutor/attendance"
                className="rounded-2xl bg-[#FFFDF5] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 flex flex-col justify-between gap-3 transition group"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-200 text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center">
                  <CheckSquare className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-[#0D1B3E]">Attendance Marking</div>
                  <div className="text-[11px] text-[#0D1B3E]/70 font-semibold mt-0.5">Daily roll call</div>
                </div>
              </Link>
              <Link
                href="/tutor/assignments"
                className="rounded-2xl bg-[#FFFDF5] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 flex flex-col justify-between gap-3 transition group"
              >
                <div className="w-9 h-9 rounded-xl bg-amber-200 text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-[#0D1B3E]">Assignments & Grading</div>
                  <div className="text-[11px] text-[#0D1B3E]/70 font-semibold mt-0.5">Review work</div>
                </div>
              </Link>
              <Link
                href="/tutor/doubts"
                className="rounded-2xl bg-[#FFFDF5] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 flex flex-col justify-between gap-3 transition group"
              >
                <div className="w-9 h-9 rounded-xl bg-rose-200 text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-[#0D1B3E]">Doubt Clearance Desk</div>
                  <div className="text-[11px] text-[#0D1B3E]/70 font-semibold mt-0.5">Answer queries</div>
                </div>
              </Link>
            </div>

            {/* ASSIGNED BATCHES */}
            <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-[#0D1B3E]">Courses & Batches</h3>
                  <Link href="/tutor/batches" className="px-3 py-1 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-bold shadow-[2px_2px_0px_#0D1B3E] transition">
                    View all
                  </Link>
                </div>
                {filteredAllocations.length === 0 ? (
                  <p className="text-xs text-[#0D1B3E]/60 font-semibold py-6 text-center">No batches assigned yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {filteredAllocations.slice(0, 5).map((alloc: any, idx: number) => {
                      const slot = getSlotTimingStatus(alloc.scheduleSlots);
                      const canHost = canStartLiveClassForBatch(alloc.batchId);
                      return (
                        <div
                          key={alloc.id || idx}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-[#FFFBEB] border-2 border-[#0D1B3E]/20 hover:border-[#0D1B3E] transition gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-[#0D1B3E] truncate">{alloc.batchName}</p>
                            <p className="text-[11px] text-[#0D1B3E]/65 font-medium truncate">
                              {alloc.subjectName || alloc.courseName} • {alloc.tutorRole?.replace(/_/g, ' ')}
                            </p>
                          </div>
                          {canHost ? (
                            false ? (
                              <button
                                type="button"
                                onClick={() => handleStartClass(alloc.batchName, alloc.subjectName || 'Live Class', alloc.tutorRole)}
                                className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 rounded-xl font-bold shrink-0 cursor-pointer transition bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]"
                              >
                                Join Live
                              </button>
                            ) : (
                              <Link
                                href="/tutor/batches"
                                className="px-3 py-1.5 text-xs sm:px-3.5 sm:py-1.5 rounded-xl font-bold shrink-0 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition"
                              >
                                View Batch
                              </Link>
                            )
                          ) : (
                            <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-500 text-[10px] font-bold shrink-0">
                              Support
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
          </div>

          {/* RIGHT 4 COLS: DYNAMIC COLOR-CODED CALENDAR */}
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

              return (
                <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-[#0D1B3E]">Scheduled</h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <button
                          type="button"
                          onClick={() => setCalendarMonthOffset((m) => m - 1)}
                          className="px-2 py-0.5 rounded-lg bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#0D1B3E] text-[#0D1B3E] text-xs font-bold transition cursor-pointer"
                          aria-label="Previous month"
                        >
                          ‹
                        </button>
                        <p className="text-[11px] font-extrabold text-[#0D1B3E] min-w-[95px] text-center">{monthLabel}</p>
                        <button
                          type="button"
                          onClick={() => setCalendarMonthOffset((m) => m + 1)}
                          className="px-2 py-0.5 rounded-lg bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#0D1B3E] text-[#0D1B3E] text-xs font-bold transition cursor-pointer"
                          aria-label="Next month"
                        >
                          ›
                        </button>
                      </div>
                    </div>
                    <Link
                      href="/tutor/live-classes"
                      className="px-3 py-1.5 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-bold transition shrink-0"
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

                      const matchedClasses = liveClassesList.filter((lc: any) => {
                        const d = lc.scheduledStartTime || lc.scheduledAt || lc.startTime || lc.date || lc.createdAt;
                        return toYmd(d) === dateStr;
                      });
                      const hasCompletedAttendance = attendanceRecords.some((ar: any) => {
                        const d = ar.date || ar.sessionDate || ar.createdAt;
                        return toYmd(d) === dateStr;
                      });

                      const isCompletedClass =
                        hasCompletedAttendance ||
                        matchedClasses.some((lc: any) => {
                          const st = String(lc.status || '').toUpperCase();
                          return ['COMPLETED', 'ENDED', 'FINISHED'].includes(st) || dateStr < todayYmd;
                        });
                      const isLiveOrUpcoming =
                        dateStr >= todayYmd &&
                        (matchedClasses.some((lc: any) => {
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
                          href="/tutor/live-classes"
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

                  {/* 3-ITEM LEGEND */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[10px] font-bold text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Live / Upcoming
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-500" />
                      Completed
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      Exam
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* ─── 3. MORE TEACHING TOOLS (FULL WIDTH) ─── */}
        <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-[#0D1B3E]">More Teaching Tools</h3>
            <Link href="/tutor/batches" className="px-3 py-1 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-bold shadow-[2px_2px_0px_#0D1B3E] transition">
              All tools
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <Link href="/tutor/live-classes" className="flex items-center gap-3 p-3 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition">
              <div className="w-9 h-9 rounded-xl bg-emerald-200 text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                <Video className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] truncate">Live Classes</p>
                <p className="text-[11px] text-[#0D1B3E]/70 font-medium truncate">Host studio sessions</p>
              </div>
            </Link>

            <Link href="/tutor/attendance" className="flex items-center gap-3 p-3 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition">
              <div className="w-9 h-9 rounded-xl bg-sky-200 text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                <CheckSquare className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] truncate">Attendance</p>
                <p className="text-[11px] text-[#0D1B3E]/70 font-medium truncate">Mark student presence</p>
              </div>
            </Link>

            <Link href="/tutor/assignments" className="flex items-center gap-3 p-3 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition">
              <div className="w-9 h-9 rounded-xl bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] truncate">Assignments</p>
                <p className="text-[11px] text-[#0D1B3E]/70 font-medium truncate">Grade submissions</p>
              </div>
            </Link>

            <Link href="/tutor/curriculum" className="flex items-center gap-3 p-3 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition">
              <div className="w-9 h-9 rounded-xl bg-violet-200 text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] truncate">Curriculum</p>
                <p className="text-[11px] text-[#0D1B3E]/70 font-medium truncate">Syllabus & modules</p>
              </div>
            </Link>

            <Link href="/tutor/doubts" className="flex items-center gap-3 p-3 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition">
              <div className="w-9 h-9 rounded-xl bg-rose-200 text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0D1B3E] truncate">Doubt Support</p>
                <p className="text-[11px] text-[#0D1B3E]/70 font-medium truncate">Reply to students</p>
              </div>
            </Link>
          </div>
        </div>

      </div>
    </div>
  );
}
