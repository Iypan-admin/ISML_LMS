// ============================================================================
// AiYpan LMS — TUTOR: LIVE CLASSES & TIMETABLE HUB (/tutor/live-classes)
// Timetable Matrix & Live Classroom Hub
// ============================================================================

"use client";

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Video,
  Radio,
  Clock,
  Calendar,
  Users,
  ShieldCheck,
  Lock,
  Search,
  CheckCircle2,
  CalendarDays,
  ArrowRight,
  Filter,
  GraduationCap,
  Sparkles,
  Building2,
  ExternalLink,
  PlayCircle,
  Layers,
  ChevronRight,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import FacultyRoleSwitcherBar from '@/components/tutor/FacultyRoleSwitcherBar';
import { useTutor } from '@/context/TutorContext';
import { useToast } from '@/context/ToastContext';
import { LiveClass } from '@/mock/liveClasses';
import LiveWebinarStudioModal from '@/components/tutor/LiveWebinarStudioModal';
import { fastFetch } from '@/lib/fastCache';

const DAYS_OF_WEEK = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;

export default function TutorLiveClassesPage() {
  const { showSuccess, showInfo } = useToast();
  const { currentFaculty, myAllocations, canStartLiveClassForBatch } = useTutor();
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [timeWindows, setTimeWindows] = useState<Record<string, { startMs: number; endMs: number }>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [timetableSlots, setTimetableSlots] = useState<any[]>([]);
  const [activeViewMode, setActiveViewMode] = useState<'WEEKLY_TIMETABLE' | 'CARDS_GRID'>('WEEKLY_TIMETABLE');
  const [selectedDayFilter, setSelectedDayFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LIVE_NOW' | 'TODAY' | 'UPCOMING' | 'COMPLETED'>('ALL');
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>('ALL');
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeWebinar, setActiveWebinar] = useState<LiveClass | null>(null);
  const [activeInspectModal, setActiveInspectModal] = useState<'COURSES' | 'BATCHES' | 'TODAY' | null>(null);

  // Month state for Interactive Calendar View
  const [currentCalendarDate, setCurrentCalendarDate] = useState<Date>(() => new Date());

  // Helper for calendar month navigation
  const monthName = currentCalendarDate.toLocaleDateString([], { month: 'long', year: 'numeric' });
  const handlePrevMonth = () => {
    setCurrentCalendarDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };
  const handleNextMonth = () => {
    setCurrentCalendarDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  // Live clock tick (every 15s) so Join/Start button enables/disables automatically at exact class time
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  // 1. Fetch live classes from API route (with instant 0ms sessionStorage cache)
  useEffect(() => {
    const mapItems = (items: any[]): { list: LiveClass[]; windows: Record<string, { startMs: number; endMs: number }> } => {
      const windows: Record<string, { startMs: number; endMs: number }> = {};
      const list = items.map((item: any) => {
        const startDate = item.scheduledStartTime ? new Date(item.scheduledStartTime) : new Date();
        const endDate = item.scheduledEndTime
          ? new Date(item.scheduledEndTime)
          : new Date(startDate.getTime() + (item.durationMinutes || 60) * 60000);
        const duration = item.durationMinutes || 60;
        windows[item.id] = { startMs: startDate.getTime(), endMs: endDate.getTime() };

        const formatTime = (d: Date) =>
          d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const formatDate = (d: Date) =>
          d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

        const formattedTimeSlot = item.timeSlot
          ? item.timeSlot.replace('–', '-')
          : `${formatTime(startDate)} - ${formatTime(endDate)}`;
        const formattedDate = formatDate(startDate);

        let computedStatus = 'UPCOMING';
        if (item.status === 'LIVE' || item.isBroadcastingNow) {
          computedStatus = 'LIVE_NOW';
        } else if (item.status === 'COMPLETED' || item.status === 'ENDED') {
          computedStatus = 'COMPLETED';
        } else if (item.status === 'TODAY' || item.isScheduledToday) {
          computedStatus = 'TODAY';
        } else {
          computedStatus = 'UPCOMING';
        }

        return {
          id: item.id,
          topic: item.title || 'Live Interactive Class',
          tutorName: item.tutorName || currentFaculty.name,
          tutorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
          tutorTitle: 'Lead Certified Faculty',
          status: computedStatus as any,
          date: formattedDate,
          timeSlot: formattedTimeSlot,
          durationMins: duration,
          batchCode: item.batchCode || 'BAT-01',
          batchName: item.batchName || 'General Batch',
          moduleName: item.courseName || 'Course',
          roomToken: item.roomName || item.id,
          attendeesCount: item.enrolledStudentsCount || 0,
          recordingAvailable: item.recordingAvailable || false,
        };
      });
      return { list, windows };
    };

    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem('isml_tutor_live_classes_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            const { list, windows } = mapItems(parsed);
            setClasses(list);
            setTimeWindows(windows);
          }
        }
      } catch {}
    }

    fastFetch('/api/live-classes', (json) => {
      if (json?.data && Array.isArray(json.data)) {
        const { list, windows } = mapItems(json.data);
        setClasses(list);
        setTimeWindows(windows);
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.setItem('isml_tutor_live_classes_cache', JSON.stringify(json.data));
          } catch {}
        }
      }
    });

    // 2. Fetch full timetable database for the matrix view
    fastFetch('/api/portals/timetable', (json) => {
      if (json?.data && Array.isArray(json.data)) {
        setTimetableSlots(json.data);
      }
    });
  }, [currentFaculty.name]);

  // Restore active webinar on client mount from localStorage / sessionStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('isml_tutor_liveclass_active') || sessionStorage.getItem('isml_tutor_liveclass_active');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.id) {
            setActiveWebinar(parsed);
          }
        }
      } catch {}
    }
  }, []);

  const handleStartClass = (cls: LiveClass) => {
    setActiveWebinar(cls);
    fetch(`/api/live-classes/${cls.id}/start`, { method: 'POST' }).catch(() => {});
    if (typeof window !== 'undefined') {
      try {
        const val = JSON.stringify(cls);
        localStorage.setItem('isml_tutor_liveclass_active', val);
        sessionStorage.setItem('isml_tutor_liveclass_active', val);
      } catch {}
    }
  };

  const handleCloseWebinar = () => {
    setActiveWebinar(null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('isml_tutor_liveclass_active');
        sessionStorage.removeItem('isml_tutor_liveclass_active');
      } catch {}
    }
  };

  // Filter classes strictly assigned to this faculty
  const myFilteredClasses = useMemo(() => {
    return classes.filter((c) => {
      // Purge mock/stale test session entries
      if (c.id === 'live-class-french-01' || c.topic.includes('live-class-french-01')) {
        return false;
      }

      // Check allocation match
      const isAllocated = myAllocations.some((a) => {
        const b1 = a.batchName?.toLowerCase().trim() || '';
        const b2 = c.batchName?.toLowerCase().trim() || '';
        return b1 === b2 || b1.includes(b2) || b2.includes(b1);
      });

      if (!isAllocated && myAllocations.length > 0) return false;

      if (statusFilter === 'LIVE_NOW' && c.status !== 'LIVE_NOW') return false;
      if (statusFilter === 'TODAY' && c.status !== 'TODAY' && c.status !== 'LIVE_NOW') return false;
      if (statusFilter === 'UPCOMING' && c.status !== 'UPCOMING') return false;
      if (statusFilter === 'COMPLETED' && c.status !== 'COMPLETED') return false;

      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return c.topic.toLowerCase().includes(q) || c.batchName.toLowerCase().includes(q) || c.moduleName.toLowerCase().includes(q);
      }
      return true;
    });
  }, [classes, myAllocations, statusFilter, searchQuery]);

  // Group timetable slots by day
  const slotsByDay = useMemo(() => {
    const facultyNameLower = currentFaculty.name.toLowerCase().trim();
    const myBatchNames = myAllocations.map((a) => a.batchName.toLowerCase().trim());

    // Filter slots for this tutor
    const mySlots = timetableSlots.filter((slot) => {
      const slotFaculty = (slot.facultyName || '').toLowerCase().trim();
      const slotBatch = (slot.batchName || '').toLowerCase().trim();
      return (
        slotFaculty === facultyNameLower ||
        slotFaculty.includes(facultyNameLower) ||
        facultyNameLower.includes(slotFaculty) ||
        myBatchNames.includes(slotBatch)
      );
    });

    const grouped: Record<string, any[]> = {};
    DAYS_OF_WEEK.forEach((d) => {
      grouped[d] = [];
    });

    mySlots.forEach((slot) => {
      const d = String(slot.day || 'FRIDAY').toUpperCase().trim();
      if (grouped[d]) {
        grouped[d].push(slot);
      }
    });

    return grouped;
  }, [timetableSlots, currentFaculty.name, myAllocations]);

  // Active Live Now Class (if any)
  const activeLiveNow = myFilteredClasses.find((c) => c.status === 'LIVE_NOW');
  const todayClassesCount = myFilteredClasses.filter((c) => c.status === 'TODAY' || c.status === 'LIVE_NOW').length;

  // Render Full-Screen Studio Modal if Tutor is Inside Class
  if (activeWebinar) {
    const matchingAlloc = myAllocations.find(
      (a) => a.batchName?.toLowerCase().trim() === activeWebinar.batchName?.toLowerCase().trim()
    );
    const tutorRole = matchingAlloc?.tutorRole || 'LEAD_TRAINER';
    const isLeadHost = tutorRole === 'LEAD_TRAINER';

    const courseOptions = useMemo(
    () => Array.from(new Set(classes.map((c) => c.moduleName).filter(Boolean))),
    [classes],
  );
  const batchOptions = useMemo(
    () => Array.from(new Set(classes.map((c) => c.batchName).filter(Boolean))),
    [classes],
  );

  const filteredClasses = useMemo(() => {
    return myFilteredClasses.filter((c) => {
      if (selectedCourseFilter !== 'ALL' && c.moduleName !== selectedCourseFilter) return false;
      if (selectedBatchFilter !== 'ALL' && c.batchName !== selectedBatchFilter) return false;
      return true;
    });
  }, [myFilteredClasses, selectedCourseFilter, selectedBatchFilter]);

  return (
      <LiveWebinarStudioModal
        isOpen={true}
        onClose={handleCloseWebinar}
        classId={activeWebinar.id}
        sessionTitle={activeWebinar.topic}
        batchName={activeWebinar.batchName}
        subjectCode={activeWebinar.batchCode}
        tutorName={currentFaculty.name}
        isHost={isLeadHost}
        tutorRole={tutorRole}
        onEndSession={handleCloseWebinar}
      />
    );
  }

  const courseOptions = useMemo(
    () => Array.from(new Set(classes.map((c) => c.moduleName).filter(Boolean))),
    [classes],
  );
  const batchOptions = useMemo(
    () => Array.from(new Set(classes.map((c) => c.batchName).filter(Boolean))),
    [classes],
  );

  const filteredClasses = useMemo(() => {
    return myFilteredClasses.filter((c) => {
      if (selectedCourseFilter !== 'ALL' && c.moduleName !== selectedCourseFilter) return false;
      if (selectedBatchFilter !== 'ALL' && c.batchName !== selectedBatchFilter) return false;
      return true;
    });
  }, [myFilteredClasses, selectedCourseFilter, selectedBatchFilter]);

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] text-slate-900 px-3.5 py-4 pb-24 sm:p-6 lg:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-5">
      {/* ─── Clean Header + View Switcher (Table | Calendar) ─── */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              Live Classes & Timetable
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-indigo-600">{currentFaculty.primaryLanguage} Faculty</span>
              <span>•</span>
              <span>{myAllocations.length} Active {myAllocations.length === 1 ? 'Batch' : 'Batches'}</span>
              <span>•</span>
              <span>{filteredClasses.length} Scheduled {filteredClasses.length === 1 ? 'Session' : 'Sessions'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeLiveNow && (
            <button
              onClick={() => handleStartClass(activeLiveNow)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer animate-pulse transition"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Join Live ({activeLiveNow.batchName})</span>
            </button>
          )}
          <div className="flex items-center bg-slate-100 rounded-xl p-1 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setActiveViewMode('WEEKLY_TIMETABLE')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeViewMode === 'WEEKLY_TIMETABLE'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Schedule</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveViewMode('CARDS_GRID')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeViewMode === 'CARDS_GRID'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── Compact KPI Summary Strip ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Sessions</p>
            <p className="text-xl font-black text-slate-900 mt-0.5">{myFilteredClasses.length}</p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
            <Calendar className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-indigo-100 p-3.5 sm:p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-500">Today</p>
            <p className="text-xl font-black text-indigo-700 mt-0.5">{todayClassesCount}</p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Clock className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-100 p-3.5 sm:p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-500">Live Now</p>
            <p className="text-xl font-black text-rose-600 mt-0.5">{activeLiveNow ? 1 : 0}</p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <Radio className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-100 p-3.5 sm:p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Active Batches</p>
            <p className="text-xl font-black text-emerald-700 mt-0.5">{myAllocations.length}</p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <GraduationCap className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* ─── Search, Course/Batch & Status Filter Bar ─── */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search batch, course, or topic..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 transition"
            />
          </div>
          <select
            value={selectedCourseFilter}
            onChange={(e) => setSelectedCourseFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-700 focus:outline-none focus:bg-white focus:border-indigo-500 cursor-pointer"
          >
            <option value="ALL">All Courses</option>
            {courseOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={selectedBatchFilter}
            onChange={(e) => setSelectedBatchFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-700 focus:outline-none focus:bg-white focus:border-indigo-500 cursor-pointer"
          >
            <option value="ALL">All Batches</option>
            {batchOptions.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {['ALL', 'LIVE_NOW', 'TODAY', 'UPCOMING', 'COMPLETED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st as any)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* ─── SCHEDULE VIEW (Mobile Cards + Desktop Table) ─── */}
      {activeViewMode === 'WEEKLY_TIMETABLE' ? (
        <div className="space-y-3">
          {filteredClasses.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs py-14 px-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800">No classes scheduled for this filter</p>
                <p className="text-xs text-slate-500 mt-1">Try clearing your search or switching the status filter.</p>
              </div>
              {(statusFilter !== 'ALL' || selectedCourseFilter !== 'ALL' || selectedBatchFilter !== 'ALL' || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('ALL');
                    setSelectedCourseFilter('ALL');
                    setSelectedBatchFilter('ALL');
                    setSearchQuery('');
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold cursor-pointer transition"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile & Tablet Card List */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden">
                {filteredClasses.map((cls) => {
                  const matchedAlloc = myAllocations.find(
                    (a) => a.batchName === cls.batchName || a.batchId === cls.batchCode,
                  );
                  const canHost = matchedAlloc ? canStartLiveClassForBatch(matchedAlloc.batchId) : true;
                  const isLive = cls.status === 'LIVE_NOW';
                  const isToday = cls.status === 'TODAY';
                  const win = timeWindows[cls.id];
                  const isWithinWindow = Boolean(win && nowMs >= win.startMs && nowMs <= win.endMs);
                  const isEnded = Boolean(win && nowMs > win.endMs) || cls.status === 'COMPLETED';
                  const canLaunch = canHost && !isEnded && (isLive || isWithinWindow);
                  return (
                    <div
                      key={cls.id}
                      className={`bg-white rounded-2xl border p-4 space-y-3 shadow-2xs transition ${
                        isLive
                          ? 'border-rose-300 ring-2 ring-rose-100'
                          : isToday
                          ? 'border-indigo-200'
                          : 'border-slate-200/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                            <Clock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <span>{cls.timeSlot}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{cls.date}</p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                            isLive
                              ? 'bg-rose-100 text-rose-700 animate-pulse'
                              : isToday
                              ? 'bg-indigo-100 text-indigo-700'
                              : cls.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {cls.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="pt-2 border-t border-slate-100">
                        <p className="text-sm font-extrabold text-slate-900">{cls.batchName}</p>
                        <p className="text-xs font-semibold text-indigo-600">{cls.moduleName}</p>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-1">{cls.topic}</p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="text-[11px] font-semibold text-slate-500">
                          {cls.durationMins} mins • {cls.batchCode}
                        </span>
                        {canHost ? (
                          <button
                            type="button"
                            disabled={!canLaunch}
                            onClick={() => canLaunch && handleStartClass(cls)}
                            className={`px-3.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition ${
                              isLive
                                ? 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer shadow-xs'
                                : canLaunch
                                ? 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-xs'
                                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <Video className="w-3.5 h-3.5" />
                            <span>{isLive ? 'Join Live' : canLaunch ? 'Start Studio' : isEnded ? 'Ended' : 'Scheduled'}</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-semibold">View Only</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block bg-white rounded-3xl border border-slate-200/80 shadow-2xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                        <th className="py-3.5 px-5">Time & Date</th>
                        <th className="py-3.5 px-5">Batch & Course</th>
                        <th className="py-3.5 px-5">Session Topic</th>
                        <th className="py-3.5 px-5">Status</th>
                        <th className="py-3.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredClasses.map((cls) => {
                        const matchedAlloc = myAllocations.find(
                          (a) => a.batchName === cls.batchName || a.batchId === cls.batchCode,
                        );
                        const canHost = matchedAlloc ? canStartLiveClassForBatch(matchedAlloc.batchId) : true;
                        const isLive = cls.status === 'LIVE_NOW';
                        const isToday = cls.status === 'TODAY';
                        const win = timeWindows[cls.id];
                        const isWithinWindow = Boolean(win && nowMs >= win.startMs && nowMs <= win.endMs);
                        const isEnded = Boolean(win && nowMs > win.endMs) || cls.status === 'COMPLETED';
                        const canLaunch = canHost && !isEnded && (isLive || isWithinWindow);
                        return (
                          <tr
                            key={cls.id}
                            className={`transition ${
                              isLive
                                ? 'bg-rose-50/40 hover:bg-rose-50/70'
                                : isToday
                                ? 'bg-indigo-50/25 hover:bg-indigo-50/50'
                                : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-3.5 px-5 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${isLive ? 'bg-rose-500 animate-ping' : isToday ? 'bg-indigo-500' : 'bg-slate-300'}`} />
                                <div>
                                  <div className="font-bold text-slate-900">{cls.timeSlot}</div>
                                  <div className="text-[11px] text-slate-500">{cls.date} • {cls.durationMins}m</div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-5">
                              <div className="font-bold text-slate-900">{cls.batchName}</div>
                              <div className="text-[11px] font-medium text-indigo-600">{cls.moduleName}</div>
                            </td>
                            <td className="py-3.5 px-5 text-slate-700 font-medium max-w-xs truncate">
                              {cls.topic}
                            </td>
                            <td className="py-3.5 px-5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                                  isLive
                                    ? 'bg-rose-100 text-rose-700'
                                    : isToday
                                    ? 'bg-indigo-100 text-indigo-700'
                                    : cls.status === 'COMPLETED'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {cls.status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              {canHost ? (
                                <button
                                  type="button"
                                  disabled={!canLaunch}
                                  onClick={() => canLaunch && handleStartClass(cls)}
                                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[11px] font-bold transition ${
                                    isLive
                                      ? 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer shadow-xs'
                                      : canLaunch
                                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-xs'
                                      : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                  }`}
                                >
                                  <Video className="w-3.5 h-3.5" />
                                  <span>{isLive ? 'Join Live' : canLaunch ? 'Start Studio' : isEnded ? 'Ended' : 'Scheduled'}</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400 font-semibold">View Only</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        /* ─── CALENDAR VIEW (Clean Apple / Google Calendar Style) ─── */
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">{monthName}</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer transition"
              >
                ← Prev
              </button>
              <button
                type="button"
                onClick={() => setCurrentCalendarDate(new Date())}
                className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-700 cursor-pointer transition"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer transition"
              >
                Next →
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="grid grid-cols-7 bg-slate-50/80 border-b border-slate-200/80 text-center text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-2.5">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {Array.from(
                { length: new Date(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth(), 1).getDay() },
                (_, i) => <div key={`e-${i}`} className="bg-slate-50/40 min-h-[64px] sm:min-h-[92px]" />,
              )}
              {Array.from(
                { length: new Date(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth() + 1, 0).getDate() },
                (_, i) => {
                  const day = i + 1;
                  const d = new Date(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth(), day);
                  const dayName = d.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
                  const dayDateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
                  const dayClasses = filteredClasses.filter(
                    (c) =>
                      c.date === dayDateStr ||
                      timetableSlots.some(
                        (s: any) =>
                          (s.dayOfWeek || '').toUpperCase() === dayName &&
                          (s.batchName === c.batchName || s.courseName === c.moduleName),
                      ),
                  );
                  const isToday =
                    day === new Date().getDate() &&
                    currentCalendarDate.getMonth() === new Date().getMonth() &&
                    currentCalendarDate.getFullYear() === new Date().getFullYear();

                  return (
                    <div
                      key={day}
                      className={`p-1.5 sm:p-2 min-h-[64px] sm:min-h-[92px] flex flex-col gap-1 transition ${
                        isToday ? 'bg-indigo-50/40' : 'bg-white hover:bg-slate-50/60'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] flex items-center justify-center self-start ${
                          isToday
                            ? 'bg-slate-900 text-white font-extrabold'
                            : 'text-slate-700 font-semibold'
                        }`}
                      >
                        {day}
                      </span>
                      <div className="space-y-1">
                        {dayClasses.slice(0, 2).map((cls) => {
                          const isLive = cls.status === 'LIVE_NOW';
                          const win = timeWindows[cls.id];
                          const isWithinWindow = Boolean(win && nowMs >= win.startMs && nowMs <= win.endMs);
                          const isEnded = Boolean(win && nowMs > win.endMs) || cls.status === 'COMPLETED';
                          const canClick = !isEnded && (isLive || isWithinWindow);
                          return (
                            <button
                              key={cls.id}
                              type="button"
                              disabled={!canClick}
                              onClick={() => canClick && handleStartClass(cls)}
                              title={`${cls.batchName} • ${cls.timeSlot}`}
                              className={`w-full text-left px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] font-bold truncate transition ${
                                isLive
                                  ? 'bg-rose-600 text-white cursor-pointer hover:bg-rose-700'
                                  : canClick
                                  ? 'bg-indigo-600 text-white cursor-pointer hover:bg-indigo-700'
                                  : 'bg-indigo-50 text-indigo-700 cursor-default'
                              }`}
                            >
                              {cls.batchName}
                            </button>
                          );
                        })}
                        {dayClasses.length > 2 && (
                          <span className="block text-[9px] font-bold text-slate-400 px-1">
                            +{dayClasses.length - 2} more
                          </span>
                        )}
                      </div>
                    </div>
                  );
                },
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Active Webinar Studio Modal ─── */}
      {activeWebinar && (
        <LiveWebinarStudioModal
          isOpen={true}
          onClose={() => setActiveWebinar(null)}
          classId={activeWebinar.id}
          sessionTitle={activeWebinar.topic}
          batchName={activeWebinar.batchName}
          subjectCode={activeWebinar.batchCode}
          tutorName={currentFaculty.name}
          isHost={true}
          tutorRole="LEAD_TRAINER"
          onEndSession={() => setActiveWebinar(null)}
        />
      )}
      </div>
    </div>
  );
}
