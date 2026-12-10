// ============================================================================
// AiYpan LMS — MASTER TUTOR DASHBOARD (/tutor/dashboard)
// Multi-Role Unified Teaching Command: Lead Trainer, Substitute, Doubt Solver, Assistant Tutor
// Dynamic batch permissions assigned by Academic Manager
// ============================================================================

"use client";

import React, { useState, useMemo, useEffect } from 'react';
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

  useEffect(() => {
    fetch('/api/portals/assignments')
      .then(r => r.json())
      .then(d => {
        if (d?.data && Array.isArray(d.data)) {
          setPendingAssignmentsCount(d.data.length);
        }
      })
      .catch(() => {});

    fetch('/api/portals/curriculum-sessions')
      .then(r => r.json())
      .then(d => {
        const list = Array.isArray(d?.data) ? d.data : Array.isArray(d?.sessions) ? d.sessions : Array.isArray(d) ? d : [];
        setCurriculumSessions(list);
      })
      .catch(() => {})
      .finally(() => setCurriculumLoading(false));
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

  const firstName = (currentFaculty?.name || 'Tutor').split(' ')[0];
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayDate = now.getDate();
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] text-slate-900 px-3.5 py-4 pb-24 sm:p-6 lg:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* ─── 1. WELCOME TUTOR BAR ─── */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white font-black text-base flex items-center justify-center shrink-0 shadow-sm">
              {firstName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate">
                  Welcome, {currentFaculty?.name || firstName}!
                </h1>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                  FACULTY
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium truncate">
                {myAllocations.length} Assigned Batches • {leadBatches.length} Lead Cohorts
              </p>
              {(() => {
                const primaryAlloc: any = myAllocations[0];
                const firstSession: any = curriculumSessions[0];
                const course = primaryAlloc?.courseName || primaryAlloc?.subjectName || firstSession?.courseName || firstSession?.course || 'Assigned Course';
                const language = primaryAlloc?.language || firstSession?.language || 'Language';
                const level = primaryAlloc?.level || firstSession?.level || 'Level';
                return (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      Course: {course}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Language: {language}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                      Level: {level}
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/tutor/live-classes"
              className="flex-1 sm:flex-none justify-center px-4 py-2 bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 transition"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Live Studio</span>
            </Link>
            <Link
              href="/tutor/doubts"
              className="flex-1 sm:flex-none justify-center px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1.5 transition"
            >
              <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
              <span>Doubts</span>
            </Link>
          </div>
        </div>

        {/* ─── 2. MAIN 12-COL WORKSPACE ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT 8 COLS */}
          <div className="lg:col-span-8 space-y-6">
            {/* PASTEL OVERVIEW TILES */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div className="rounded-3xl bg-[#FAF5EB] p-4 flex flex-col justify-between min-h-[120px]">
                <span className="text-[11px] font-bold text-amber-800/70">Lead Batches</span>
                <div className="text-2xl font-black text-slate-900">{leadBatches.length}</div>
                <span className="text-[11px] text-slate-500 font-medium">Primary Host</span>
              </div>
              <div className="rounded-3xl bg-[#EAFBF3] p-4 flex flex-col justify-between min-h-[120px]">
                <span className="text-[11px] font-bold text-emerald-800/70">Total Cohorts</span>
                <div className="text-2xl font-black text-slate-900">{myAllocations.length}</div>
                <span className="text-[11px] text-slate-500 font-medium">Active</span>
              </div>
              <div className="rounded-3xl bg-[#F9EEFA] p-4 flex flex-col justify-between min-h-[120px]">
                <span className="text-[11px] font-bold text-fuchsia-800/70">Assignments</span>
                <div className="text-2xl font-black text-slate-900">{pendingAssignmentsCount}</div>
                <span className="text-[11px] text-slate-500 font-medium">Published</span>
              </div>
              <div className="rounded-3xl bg-[#EEF4FF] p-4 flex flex-col justify-between min-h-[120px]">
                <span className="text-[11px] font-bold text-blue-800/70">Doubts</span>
                <div className="text-2xl font-black text-slate-900">{pendingDoubtsCount}</div>
                <span className="text-[11px] text-slate-500 font-medium">Pending</span>
              </div>
            </div>

            {/* ASSIGNED BATCHES + QUICK TOOLS */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Assigned Batches */}
              <div className="rounded-3xl bg-white p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-800">Courses & Batches</h3>
                  <Link href="/tutor/batches" className="text-xs font-bold text-indigo-600 hover:underline">
                    View all
                  </Link>
                </div>
                {filteredAllocations.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">No batches assigned yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                    {filteredAllocations.slice(0, 5).map((alloc: any, idx: number) => {
                      const slot = getSlotTimingStatus(alloc.scheduleSlots);
                      const canHost = canStartLiveClassForBatch(alloc.batchId);
                      return (
                        <div
                          key={alloc.id || idx}
                          className="flex items-center justify-between p-2.5 rounded-2xl hover:bg-slate-50 transition gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{alloc.batchName}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {alloc.subjectName || alloc.courseName} • {alloc.tutorRole?.replace(/_/g, ' ')}
                            </p>
                          </div>
                          {canHost ? (
                            false ? (
                              <button
                                type="button"
                                onClick={() => handleStartClass(alloc.batchName, alloc.subjectName || 'Live Class', alloc.tutorRole)}
                                className="px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 cursor-pointer transition bg-rose-600 text-white animate-pulse"
                              >
                                Join Live
                              </button>
                            ) : (
                              <Link
                                href="/tutor/batches"
                                className="px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 bg-slate-100 text-slate-600 hover:bg-slate-200 transition"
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

              {/* Faculty Quick Tools */}
              <div className="rounded-3xl bg-white p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-800">Faculty Console</h3>
                  <Link href="/tutor/batches" className="text-xs font-bold text-indigo-600 hover:underline">
                    All tools
                  </Link>
                </div>
                <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                  <Link href="/tutor/live-classes" className="flex items-center justify-between p-3 rounded-2xl bg-rose-50/70 hover:bg-rose-50 transition">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                        <Video className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">Live Classes</p>
                        <p className="text-[11px] text-slate-500">Host & manage studio sessions</p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-rose-700 shrink-0" />
                  </Link>

                  <Link href="/tutor/attendance" className="flex items-center justify-between p-3 rounded-2xl bg-emerald-50/70 hover:bg-emerald-50 transition">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <CheckSquare className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">Attendance</p>
                        <p className="text-[11px] text-slate-500">Mark student presence</p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-emerald-700 shrink-0" />
                  </Link>

                  <Link href="/tutor/assignments" className="flex items-center justify-between p-3 rounded-2xl bg-amber-50/70 hover:bg-amber-50 transition">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <ClipboardList className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">Assignments</p>
                        <p className="text-[11px] text-slate-500">Review & grade submissions</p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-amber-700 shrink-0" />
                  </Link>

                  <Link href="/tutor/curriculum" className="flex items-center justify-between p-3 rounded-2xl bg-cyan-50/70 hover:bg-cyan-50 transition">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-cyan-600 text-white flex items-center justify-center shrink-0">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">Courses & Curriculum</p>
                        <p className="text-[11px] text-slate-500">Syllabus & teaching modules</p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-cyan-700 shrink-0" />
                  </Link>

                  <Link href="/tutor/doubts" className="flex items-center justify-between p-3 rounded-2xl bg-indigo-50/70 hover:bg-indigo-50 transition">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                        <MessageSquare className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">Doubt Support</p>
                        <p className="text-[11px] text-slate-500">Reply to student questions</p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-indigo-700 shrink-0" />
                  </Link>
                </div>
              </div>
            </div>

            {/* SESSION-BASED LSRW CURRICULUM PREVIEW */}
            <div className="rounded-3xl bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-cyan-600" />
                  <h3 className="text-sm font-extrabold text-slate-800">Session-based LSRW Curriculum</h3>
                </div>
                <Link href="/tutor/curriculum" className="text-xs font-bold text-indigo-600 hover:underline">
                  Full syllabus
                </Link>
              </div>
              {curriculumLoading ? (
                <p className="text-xs text-slate-400 py-4 text-center">Loading curriculum sessions...</p>
              ) : curriculumSessions.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">No curriculum sessions available yet.</p>
              ) : (
                <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                  {curriculumSessions.slice(0, 6).map((session: any, idx: number) => {
                    const sessionNum = session.sessionNumber ?? session.session_number ?? idx + 1;
                    const title = session.title || session.topic || `Session ${sessionNum}`;
                    const course = session.courseName || session.course || 'Course';
                    const language = session.language || '';
                    const level = session.level || '';
                    const lsrw = session.lsrw || session.lsrwContent || {};
                    const listening = lsrw.listening || session.listening;
                    const speaking = lsrw.speaking || session.speaking;
                    const reading = lsrw.reading || session.reading;
                    const writing = lsrw.writing || session.writing;

                    return (
                      <div key={session.id || idx} className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-cyan-100 text-cyan-800 shrink-0">
                              Session {sessionNum}
                            </span>
                            <p className="text-xs font-extrabold text-slate-900 truncate">{title}</p>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 shrink-0">
                            <span>{course}</span>
                            {language && <span>• {language}</span>}
                            {level && <span>• {level}</span>}
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                          {listening && (
                            <div className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-100 text-slate-700">
                              <span className="font-bold text-blue-700">L: </span>{listening}
                            </div>
                          )}
                          {speaking && (
                            <div className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-100 text-slate-700">
                              <span className="font-bold text-emerald-700">S: </span>{speaking}
                            </div>
                          )}
                          {reading && (
                            <div className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-100 text-slate-700">
                              <span className="font-bold text-amber-700">R: </span>{reading}
                            </div>
                          )}
                          {writing && (
                            <div className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-100 text-slate-700">
                              <span className="font-bold text-fuchsia-700">W: </span>{writing}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT 4 COLS: SCHEDULED CALENDAR */}
          <div className="lg:col-span-4 space-y-5">
            <div className="rounded-3xl bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800">Scheduled</h3>
                  <p className="text-[11px] font-semibold text-slate-400">{monthLabel}</p>
                </div>
                <Link
                  href="/tutor/live-classes"
                  className="px-3 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-[11px] font-bold transition"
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
                  const weekday = new Date(year, month, day).getDay();
                  const hasClass = weekday >= 1 && weekday <= 5;
                  return (
                    <div
                      key={day}
                      className={`relative py-1.5 rounded-full text-xs flex flex-col items-center justify-center ${
                        isToday
                          ? 'bg-slate-900 text-white font-extrabold shadow-xs'
                          : hasClass
                          ? 'text-slate-700 font-semibold hover:bg-indigo-50'
                          : 'text-slate-400'
                      }`}
                    >
                      <span>{day}</span>
                      {hasClass && (
                        <span className={`w-1 h-1 rounded-full mt-0.5 ${isToday ? 'bg-cyan-400' : 'bg-indigo-400'}`} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
