// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER: LIVE CLASSES (/academic-manager/live-classes)
// Date & Calendar-based Live Online Class Schedules, Meeting Inspection & Attendance
// ============================================================================

"use client";

import React, { useState, useMemo } from 'react';
import {
  Video,
  Plus,
  Calendar as CalendarIcon,
  Clock,
  Users,
  CheckCircle2,
  LayoutGrid,
  List,
  Radio,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import { ClassSessionItem } from '@/types/rbac';
import { useToast } from '@/context/ToastContext';
import ScheduleClassModal from '@/components/academic-manager/ScheduleClassModal';
import DeleteConfirmDrawer from '@/components/common/DeleteConfirmDrawer';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import { useCollege } from '@/context/CollegeContext';
import LiveMeetingInspectionModal, { ClassSessionData } from '@/components/academic-manager/LiveMeetingInspectionModal';

interface EnhancedLiveClass {
  id: string;
  title: string;
  language: string;
  level: string;
  courseName: string;
  batchName: string;
  batchCode: string;
  tutorName: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  timeSlot: string;
  durationMinutes: number;
  meetingUrl: string;
  roomName: string;
  status: 'LIVE' | 'TODAY' | 'UPCOMING' | 'COMPLETED' | 'DRAFT';
  isBroadcastingNow: boolean;
  tutorJoined: boolean;
  isScheduledToday: boolean;
  enrolledStudentsCount: number;
  attendedStudentsCount: number;
  recordingAvailable: boolean;
  recordingUrl?: string;
  institutionId: string;
  campusName: string;
  dateStr: string; // YYYY-MM-DD
  dayName: string; // Monday, Tuesday...
  formattedDate: string; // "13 Nov 2026"
}

const TABLE_PAGE_SIZE = 10;

export default function AcademicManagerLiveClassesPage() {
  const { showSuccess, showWarning } = useToast();
  const { selectedCollegeId, isOverall, isSchoolMode } = useCollege();
  const [classes, setClasses] = useState<EnhancedLiveClass[]>([]);
  const [viewMode, setViewMode] = useState<'CALENDAR' | 'TABLE'>('TABLE');
  const [selectedDayFilter, setSelectedDayFilter] = useState<string>('ALL'); // 'ALL' | 'TODAY' | 'YYYY-MM-DD'
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LIVE_NOW' | 'TODAY' | 'UPCOMING'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [editSession, setEditSession] = useState<ClassSessionItem | null>(null);
  const [deleteSession, setDeleteSession] = useState<ClassSessionItem | null>(null);
  const [inspectingSession, setInspectingSession] = useState<ClassSessionData | null>(null);

  // Fetch live classes from backend API
  const fetchLiveClasses = React.useCallback(async () => {
    try {
      const res = await fetch('/api/live-classes', { cache: 'no-store' });
      const json = await res.json();
      if (json?.data && Array.isArray(json.data)) {
        const mapped: EnhancedLiveClass[] = json.data.map((c: any) => {
          const startDate = c.scheduledStartTime ? new Date(c.scheduledStartTime) : new Date();
          const endDate = c.scheduledEndTime
            ? new Date(c.scheduledEndTime)
            : new Date(startDate.getTime() + (c.durationMinutes || 60) * 60000);
          const dateStr = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;
          const dayName = startDate.toLocaleDateString('en-US', { weekday: 'long' });
          const formattedDate = startDate.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
          const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const computedTimeSlot = c.timeSlot || `${fmtTime(startDate)} – ${fmtTime(endDate)}`;

          const nowMs = Date.now();
          const isEnded = c.status === 'ENDED' || c.status === 'COMPLETED' || endDate.getTime() < nowMs;
          const inLiveWindow =
            !isEnded &&
            (c.status === 'LIVE' ||
              Boolean(c.isBroadcastingNow) ||
              (nowMs >= startDate.getTime() && nowMs <= endDate.getTime()));

          return {
            id: c.id,
            title: c.title || c.subjectName || 'Course',
            language: c.language || 'French',
            level: c.level || 'A1',
            courseName: c.courseName || 'Course',
            batchName: c.batchName || 'Interactive Batch',
            batchCode: c.batchCode || 'BAT-01',
            tutorName: c.tutorName || 'Faculty',
            scheduledStartTime: c.scheduledStartTime,
            scheduledEndTime: c.scheduledEndTime,
            timeSlot: computedTimeSlot,
            durationMinutes: c.durationMinutes || 90,
            meetingUrl: c.meetingUrl || '',
            roomName: c.roomName || '',
            status: inLiveWindow
              ? 'LIVE'
              : isEnded
              ? 'COMPLETED'
              : startDate.toDateString() === new Date().toDateString()
              ? 'TODAY'
              : 'UPCOMING',
            isBroadcastingNow: inLiveWindow,
            tutorJoined: Boolean(c.tutorJoined) || c.status === 'LIVE',
            isScheduledToday: Boolean(c.isScheduledToday),
            enrolledStudentsCount: c.enrolledStudentsCount || 10,
            attendedStudentsCount: c.attendedStudentsCount || 0,
            recordingAvailable: Boolean(c.recordingAvailable),
            recordingUrl: c.recordingUrl,
            institutionId: c.institutionId || '521323cd-00da-49a6-98ed-6b7918d181b4',
            campusName: c.campusName || 'The American College',
            dateStr,
            dayName,
            formattedDate,
          };
        });
        setClasses(mapped);
      }
    } catch {}
  }, []);

  React.useEffect(() => {
    fetchLiveClasses();
    const interval = setInterval(fetchLiveClasses, 4000);
    return () => clearInterval(interval);
  }, [fetchLiveClasses]);

  // Filter classes based on College/School scope, status, and search
  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classes.filter((c) => {
      if (statusFilter === 'LIVE_NOW' && !c.isBroadcastingNow) return false;
      if (statusFilter === 'TODAY' && !c.isScheduledToday) return false;
      if (statusFilter === 'UPCOMING' && (c.status === 'COMPLETED' || c.isBroadcastingNow)) return false;

      const isClassSchool =
        c.batchName.toLowerCase().includes('school') ||
        c.batchName.includes('Grade') ||
        c.title.toLowerCase().includes('school');

      if (isSchoolMode && !isClassSchool && classes.some((cl) => cl.batchName.toLowerCase().includes('school'))) {
        return false;
      }
      if (!isSchoolMode && isClassSchool) {
        return false;
      }

      if (q) {
        const matchesSearch =
          c.title.toLowerCase().includes(q) ||
          c.batchName.toLowerCase().includes(q) ||
          c.tutorName.toLowerCase().includes(q) ||
          c.courseName.toLowerCase().includes(q);
        if (!matchesSearch) return false;
      }

      if (isOverall) return true;
      if (c.institutionId && c.institutionId === selectedCollegeId) return true;
      const batch = ([] as any[]).find((b) => b.name === c.batchName || b.code === c.batchCode);
      if (batch?.institutionId && batch.institutionId === selectedCollegeId) return true;
      return true;
    });
  }, [classes, statusFilter, isSchoolMode, isOverall, selectedCollegeId, searchQuery]);

  // Reset pagination when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery, selectedCollegeId, isSchoolMode]);

  // Unique list of dates available in sorted order
  const dateTabs = useMemo(() => {
    const map = new Map<string, { dateStr: string; dayName: string; formattedDate: string; count: number; isToday: boolean }>();
    filteredClasses.forEach((c) => {
      if (!map.has(c.dateStr)) {
        map.set(c.dateStr, {
          dateStr: c.dateStr,
          dayName: c.dayName,
          formattedDate: c.formattedDate,
          count: 0,
          isToday: c.isScheduledToday,
        });
      }
      map.get(c.dateStr)!.count += 1;
    });
    return Array.from(map.values()).sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  }, [filteredClasses]);

  // Classes filtered by the active date tab
  const activeDateClasses = useMemo(() => {
    if (selectedDayFilter === 'ALL') return filteredClasses;
    if (selectedDayFilter === 'TODAY') return filteredClasses.filter((c) => c.isScheduledToday);
    return filteredClasses.filter((c) => c.dateStr === selectedDayFilter);
  }, [filteredClasses, selectedDayFilter]);

  // Group classes by Date string for Calendar grouping view
  const groupedByDate = useMemo(() => {
    const groups: { [dateStr: string]: { dateStr: string; dayName: string; formattedDate: string; isToday: boolean; items: EnhancedLiveClass[] } } = {};
    activeDateClasses.forEach((c) => {
      if (!groups[c.dateStr]) {
        groups[c.dateStr] = {
          dateStr: c.dateStr,
          dayName: c.dayName,
          formattedDate: c.formattedDate,
          isToday: c.isScheduledToday,
          items: [],
        };
      }
      groups[c.dateStr].items.push(c);
    });
    return Object.values(groups).sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  }, [activeDateClasses]);

  // Handlers
  const handleLaunchInspect = (row: EnhancedLiveClass) => {
    if (!row.isBroadcastingNow) {
      showWarning(
        `Class is scheduled for ${row.dayName} at ${row.timeSlot}. ${row.tutorName || 'The assigned tutor'} has not started the broadcast yet.`,
        'Session Not Live'
      );
      return;
    }
    setInspectingSession({
      id: row.id,
      topic: row.title,
      subjectName: row.courseName,
      batchName: row.batchName,
      batchCode: row.batchCode,
      facultyName: row.tutorName,
      date: row.dateStr,
      timeSlot: row.timeSlot,
      status: 'LIVE_NOW',
      roomOrLink: row.meetingUrl,
      attendeesCount: row.enrolledStudentsCount,
    });
  };

  const totalPages = Math.max(1, Math.ceil(filteredClasses.length / TABLE_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedClasses = useMemo(() => {
    const start = (safePage - 1) * TABLE_PAGE_SIZE;
    return filteredClasses.slice(start, start + TABLE_PAGE_SIZE);
  }, [filteredClasses, safePage]);

  const liveNowCount = useMemo(() => classes.filter((c) => c.isBroadcastingNow).length, [classes]);
  const todayCount = useMemo(() => classes.filter((c) => c.isScheduledToday).length, [classes]);

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 font-sans">
      <div className="space-y-3">
        <Breadcrumbs items={[{ label: 'Teaching & Learning' }, { label: 'Online Live Classes' }]} />
        <CollegeFilterBar className="!bg-[#FFFDF5] !border-2 !border-[#0D1B3E] !shadow-[3px_3px_0px_#0D1B3E]" />
      </div>

      {/* Header Banner + Controls */}
      <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#FCE7F3] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
              <Video className="w-5 h-5 text-[#0D1B3E]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] tracking-tight">
                  Live Class Schedule &amp; Studio
                </h1>
                {liveNowCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#FCE7F3] text-[#0D1B3E] border border-[#0D1B3E] animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48] animate-ping" />
                    {liveNowCount} Live
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
                Weekly calendar timetable view of all foreign language live video classes.
              </p>
            </div>
          </div>

          {/* Primary Schedule CTA */}
          <button
            type="button"
            onClick={() => {
              setEditSession(null);
              setIsScheduleOpen(true);
            }}
            className="min-h-[40px] w-full sm:w-auto px-3.5 py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Schedule Live Class</span>
          </button>
        </div>

        {/* Toolbar: Search + Quick Filters + View Switcher */}
        <div className="pt-3 border-t-2 border-[#0D1B3E]/10 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 w-full xl:max-w-sm">
            <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject, tutor, or batch..."
              aria-label="Search live classes"
              className="w-full min-h-[38px] pl-9 pr-8 py-1.5 bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-[#FEF3C7] text-[#0D1B3E]/70 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
            {/* Status Filter Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                  statusFilter === 'ALL'
                    ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                    : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                }`}
              >
                All ({filteredClasses.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('LIVE_NOW')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] transition-all flex items-center gap-1.5 cursor-pointer ${
                  statusFilter === 'LIVE_NOW'
                    ? 'bg-[#FCE7F3] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                    : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FCE7F3]/60'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48] animate-ping" />
                <span>Live ({liveNowCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('TODAY')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                  statusFilter === 'TODAY'
                    ? 'bg-[#E0F2FE] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                    : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#E0F2FE]/60'
                }`}
              >
                Today ({todayCount})
              </button>
            </div>

            {/* View Mode Toggle: Calendar vs Table */}
            <div className="bg-[#FEF9E7] p-1 rounded-xl flex items-center border-2 border-[#0D1B3E] text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setViewMode('CALENDAR')}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'CALENDAR'
                    ? 'bg-[#0D1B3E] text-[#FFFBEB]'
                    : 'text-[#0D1B3E]/75 hover:text-[#0D1B3E]'
                }`}
                title="Calendar & Day View"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Calendar</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('TABLE')}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'TABLE'
                    ? 'bg-[#0D1B3E] text-[#FFFBEB]'
                    : 'text-[#0D1B3E]/75 hover:text-[#0D1B3E]'
                }`}
                title="Table View"
              >
                <List className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* CALENDAR VIEW */}
      {viewMode === 'CALENDAR' ? (
        <div className="space-y-5">
          {/* Calendar Day Picker Bar */}
          <div className="bg-[#FEF9E7] p-3 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-x-auto">
            <div className="flex items-center gap-2 min-w-max">
              <button
                type="button"
                onClick={() => setSelectedDayFilter('ALL')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] transition-all flex items-center gap-2 cursor-pointer ${
                  selectedDayFilter === 'ALL'
                    ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                    : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                <span>All Days</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                    selectedDayFilter === 'ALL'
                      ? 'bg-[#F59E0B] text-[#0D1B3E]'
                      : 'bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]/30'
                  }`}
                >
                  {filteredClasses.length}
                </span>
              </button>

              {dateTabs.map((tab) => {
                const isSelected = selectedDayFilter === tab.dateStr;
                return (
                  <button
                    key={tab.dateStr}
                    type="button"
                    onClick={() => setSelectedDayFilter(tab.dateStr)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer border-2 border-[#0D1B3E] ${
                      isSelected
                        ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                        : tab.isToday
                        ? 'bg-[#FEF3C7] text-[#0D1B3E] hover:bg-[#FDE68A]'
                        : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF9E7]'
                    }`}
                  >
                    <div className="text-left leading-tight">
                      <div className="flex items-center gap-1">
                        <span className="font-extrabold uppercase tracking-wider text-[11px]">{tab.dayName}</span>
                        {tab.isToday && (
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${
                              isSelected ? 'bg-[#F59E0B] text-[#0D1B3E]' : 'bg-[#0D1B3E] text-[#FFFBEB]'
                            }`}
                          >
                            Today
                          </span>
                        )}
                      </div>
                      <span className={`text-[10px] ${isSelected ? 'text-[#FFFBEB]/80' : 'text-[#0D1B3E]/65'}`}>
                        {tab.formattedDate}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                        isSelected
                          ? 'bg-[#F59E0B] text-[#0D1B3E]'
                          : 'bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/30'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grouped Days with Session Cards */}
          {groupedByDate.length === 0 ? (
            <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-10 text-center">
              <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] flex items-center justify-center mx-auto mb-3">
                <CalendarIcon className="w-5 h-5 text-[#0D1B3E]" />
              </div>
              <h3 className="text-sm font-extrabold text-[#0D1B3E]">No live classes for this selection</h3>
              <p className="text-xs text-[#0D1B3E]/70 mt-1">
                There are no scheduled live sessions for the selected day or campus filter.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedByDate.map((group) => (
                <div key={group.dateStr} className="space-y-3">
                  {/* Date Section Header */}
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center font-bold text-xs ${
                          group.isToday ? 'bg-[#F59E0B] text-[#0D1B3E]' : 'bg-[#0D1B3E] text-[#FFFBEB]'
                        }`}
                      >
                        <CalendarIcon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-sm font-black text-[#0D1B3E]">
                            {group.dayName}, {group.formattedDate}
                          </h2>
                          {group.isToday && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]">
                              Today
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-[#0D1B3E]/70">
                          {group.items.length} {group.items.length === 1 ? 'Live Class' : 'Live Classes'} Scheduled
                        </p>
                      </div>
                    </div>
                    <div className="h-0.5 bg-[#0D1B3E]/15 flex-1 ml-2" />
                  </div>

                  {/* Grid of Live Class Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {group.items.map((session) => {
                      const isLive = session.isBroadcastingNow;
                      const isCompleted = session.status === 'COMPLETED';

                      return (
                        <div
                          key={session.id}
                          className={`rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col justify-between overflow-hidden transition-transform hover:-translate-y-0.5 ${
                            isLive
                              ? 'bg-[#FFFDF5] ring-2 ring-[#F59E0B]'
                              : isCompleted
                              ? 'bg-[#FEF9E7]'
                              : 'bg-[#FFFDF5]'
                          }`}
                        >
                          <div className="p-4 space-y-2.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]">
                                <Users className="w-3 h-3" />
                                <span className="truncate max-w-[140px]">{session.batchName}</span>
                              </span>

                              {isLive ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#FCE7F3] text-[#0D1B3E] border border-[#0D1B3E] animate-pulse">
                                  <span className="w-2 h-2 rounded-full bg-[#E11D48] animate-ping" />
                                  Live Now
                                </span>
                              ) : isCompleted ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Completed
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#D1FAE5] text-[#0D1B3E] border border-[#0D1B3E]">
                                  ✓ Scheduled
                                </span>
                              )}
                            </div>

                            <div>
                              <h3 className="font-extrabold text-[#0D1B3E] text-sm leading-snug line-clamp-1">
                                {session.title}
                              </h3>
                              <p className="text-xs text-[#0D1B3E]/70 font-medium line-clamp-1 mt-0.5">
                                {session.campusName}
                              </p>
                            </div>

                            <div className="space-y-1.5 pt-2.5 border-t border-[#0D1B3E]/15 text-xs">
                              <div className="flex items-center justify-between text-[#0D1B3E] font-bold">
                                <span className="flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-[#0D1B3E]" />
                                  {session.timeSlot}
                                </span>
                                <span className="text-[11px] font-semibold text-[#0D1B3E]/65">
                                  ({session.durationMinutes} Mins)
                                </span>
                              </div>

                              <div className="flex items-center justify-between pt-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <div className="w-6 h-6 rounded-full bg-[#EDE9FE] border border-[#0D1B3E] text-[#0D1B3E] flex items-center justify-center text-[10px] font-black shrink-0">
                                    {session.tutorName?.slice(0, 2).toUpperCase()}
                                  </div>
                                  <span className="text-xs font-bold text-[#0D1B3E] truncate">
                                    {session.tutorName}
                                  </span>
                                </div>
                                <span className="text-[11px] text-[#0D1B3E]/75 font-bold shrink-0">
                                  {session.enrolledStudentsCount} Learners
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Card Footer: Join / Inspect CTA */}
                          <div className="p-3 bg-[#FEF9E7] border-t-2 border-[#0D1B3E] flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0D1B3E]/75">
                              <Radio className="w-3.5 h-3.5 text-[#0D1B3E]" />
                              <span>Live Class Session</span>
                            </span>

                            <button
                              type="button"
                              onClick={() => handleLaunchInspect(session)}
                              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-all flex items-center gap-1.5 cursor-pointer ${
                                isLive
                                  ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] animate-pulse'
                                  : 'bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E]'
                              }`}
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span>{isLive ? 'Inspect Live' : 'Open Studio'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* TABLE VIEW (Desktop Table + Mobile Cards) */
        <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
          {paginatedClasses.length === 0 ? (
            <div className="p-10 text-center">
              <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] flex items-center justify-center mx-auto mb-3">
                <Video className="w-5 h-5 text-[#0D1B3E]" />
              </div>
              <h3 className="text-sm font-extrabold text-[#0D1B3E]">No online live classes scheduled</h3>
              <p className="text-xs text-[#0D1B3E]/70 mt-1">
                No online classes scheduled for this campus scope or filter.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Compact Cards */}
              <div className="lg:hidden divide-y-2 divide-[#0D1B3E]/15">
                {paginatedClasses.map((c) => {
                  const isLive = c.isBroadcastingNow;
                  return (
                    <div key={c.id} className="p-3.5 space-y-2.5 hover:bg-[#FEF9E7]/70 transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/50">
                            {c.batchName}
                          </span>
                          <h3 className="text-sm font-extrabold text-[#0D1B3E] mt-1 line-clamp-1">
                            {c.title}
                          </h3>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border border-[#0D1B3E] shrink-0 ${
                            isLive ? 'bg-[#FCE7F3] text-[#0D1B3E] animate-pulse' : 'bg-[#D1FAE5] text-[#0D1B3E]'
                          }`}
                        >
                          {isLive ? 'Live Now' : 'Scheduled'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#0D1B3E]/80 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <CalendarIcon className="w-3.5 h-3.5" />
                          {c.formattedDate} · {c.timeSlot}
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-[#0D1B3E]">
                          Tutor: {c.tutorName}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleLaunchInspect(c)}
                        className={`min-h-[38px] w-full px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center gap-1.5 cursor-pointer ${
                          isLive
                            ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E]'
                            : 'bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E]'
                        }`}
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>{isLive ? (c.tutorJoined ? 'Inspect Live' : 'Waiting for Tutor') : 'Scheduled'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#FEF9E7] border-b-2 border-[#0D1B3E]">
                    <tr className="text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider">
                      <th className="py-3.5 px-4">Date &amp; Day</th>
                      <th className="py-3.5 px-4">Course &amp; Batch</th>
                      <th className="py-3.5 px-4">Assigned Tutor</th>
                      <th className="py-3.5 px-4">Live Status</th>
                      <th className="py-3.5 px-4 text-right">Inspection</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0D1B3E]/15 text-xs">
                    {paginatedClasses.map((c) => {
                      const d = new Date(c.dateStr);
                      const day = isNaN(d.getTime()) ? c.dayName.slice(0, 3) : d.toLocaleDateString('en-US', { weekday: 'short' });
                      const dayNum = isNaN(d.getTime()) ? '' : d.getDate();
                      const isLive = c.isBroadcastingNow;

                      return (
                        <tr key={c.id} className="hover:bg-[#FEF9E7]/85 transition-colors">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-xl bg-[#E0F2FE] border-2 border-[#0D1B3E] flex flex-col items-center justify-center text-center shrink-0">
                                <span className="text-[9px] font-black uppercase text-[#0D1B3E] leading-none">{day}</span>
                                <span className="text-xs font-black text-[#0D1B3E] leading-none mt-0.5">{dayNum}</span>
                              </div>
                              <div>
                                <p className="font-extrabold text-xs text-[#0D1B3E]">{c.dateStr}</p>
                                <p className="text-[11px] text-[#0D1B3E]/70 font-semibold">{c.timeSlot}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-extrabold text-[#0D1B3E] text-xs leading-snug">{c.title}</p>
                            <span className="inline-flex items-center px-2 py-0.5 mt-1 rounded-md text-[10px] font-extrabold bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]/40">
                              {c.batchName}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-[#EDE9FE] border border-[#0D1B3E] text-[#0D1B3E] flex items-center justify-center text-[10px] font-black shrink-0">
                                {c.tutorName?.slice(0, 2).toUpperCase()}
                              </div>
                              <span className="text-xs font-bold text-[#0D1B3E]">{c.tutorName}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase border border-[#0D1B3E] ${
                                isLive ? 'bg-[#FCE7F3] text-[#0D1B3E] animate-pulse' : 'bg-[#D1FAE5] text-[#0D1B3E]'
                              }`}
                            >
                              {isLive ? (
                                <>
                                  <span className="w-2 h-2 rounded-full bg-[#E11D48] animate-ping" />
                                  <span>Broadcasting Live</span>
                                </>
                              ) : (
                                <span>Scheduled</span>
                              )}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleLaunchInspect(c)}
                              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                                isLive
                                  ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] animate-pulse'
                                  : 'bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E]'
                              }`}
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span>{isLive ? (c.tutorJoined ? 'Inspect Live' : 'Waiting for Tutor') : 'Scheduled'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between px-4 py-3 border-t-2 border-[#0D1B3E] bg-[#FEF9E7]">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-extrabold text-[#0D1B3E] hover:bg-[#FEF3C7] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <span className="text-xs font-extrabold text-[#0D1B3E] tabular-nums">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage >= totalPages}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-extrabold text-[#0D1B3E] hover:bg-[#FEF3C7] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Timetable-Style Schedule Live Class Modal */}
      <ScheduleClassModal
        isOpen={isScheduleOpen}
        onClose={() => {
          setIsScheduleOpen(false);
          setEditSession(null);
        }}
        onScheduledSuccess={() => fetchLiveClasses()}
      />

      {/* Delete / Cancel Drawer */}
      <DeleteConfirmDrawer
        isOpen={!!deleteSession}
        onClose={() => setDeleteSession(null)}
        onConfirm={() => {
          if (!deleteSession) return;
          showSuccess(`Online live class for "${deleteSession.subjectName}" removed.`);
          setDeleteSession(null);
        }}
        title="Cancel Online Class"
        entityType="Online Class Session"
        entityName={deleteSession?.subjectName}
        description="Are you sure you want to cancel this online session?"
      />

      {/* Google Meet / LiveKit Live Inspection Modal */}
      {inspectingSession && (
        <LiveMeetingInspectionModal
          isOpen={!!inspectingSession}
          onClose={() => setInspectingSession(null)}
          session={inspectingSession}
        />
      )}
    </div>
  );
}
