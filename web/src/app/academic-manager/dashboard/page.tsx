// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER DASHBOARD (/academic-manager/dashboard)
// Warm Cream & Neo-Brutalist Pastel Operations Control Center
// Live KPIs, Today's Class Schedule, Faculty Allocations, Attendance Rates & Requests
// ============================================================================

"use client";

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  Users,
  GraduationCap,
  BookOpen,
  Layers,
  Video,
  CheckSquare,
  Send,
  ArrowRight,
  UserCheck,
  AlertCircle,
  Sparkles,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import { useCollege } from '@/context/CollegeContext';
import LiveMeetingInspectionModal, { ClassSessionData } from '@/components/academic-manager/LiveMeetingInspectionModal';
import { fastFetch } from '@/lib/fastCache';
import CreateTeamMemberDrawer from '@/components/shared/CreateTeamMemberDrawer';

export default function AcademicManagerDashboardPage() {
  const { selectedCollegeId, isOverall, selectedCollege, institutions, isSchoolMode, institutionCategory } = useCollege();
  const [inspectingSession, setInspectingSession] = React.useState<ClassSessionData | null>(null);
  const [isAddTeamOpen, setIsAddTeamOpen] = React.useState(false);

  // Live Curriculum Matrices from Database
  const [schoolMatrices, setSchoolMatrices] = React.useState<any[]>([]);
  const [collegeMatrices, setCollegeMatrices] = React.useState<any[]>([]);
  const [dbCourses, setDbCourses] = React.useState<any[]>([]);
  const [dbBatches, setDbBatches] = React.useState<any[]>([]);
  const [dbLiveClasses, setDbLiveClasses] = React.useState<any[]>([]);
  const [dbAttendance, setDbAttendance] = React.useState<any[]>([]);
  const [dbStudents, setDbStudents] = React.useState<any[]>([]);

  React.useEffect(() => {
    // 1. Fetch School Matrices (Next.js internal API)
    fastFetch('/api/portals/curriculum-matrices/schools', (data) => {
      if (data?.status === 'success' && Array.isArray(data.data) && data.data.length > 0) {
        setSchoolMatrices(data.data);
      }
    });

    // 2. Fetch College Pacing Matrices (Next.js internal API)
    fastFetch('/api/portals/curriculum-matrices/colleges', (data) => {
      if (data?.status === 'success' && Array.isArray(data.data) && data.data.length > 0) {
        setCollegeMatrices(data.data);
      }
    });

    // Fetch live courses from local DB
    fastFetch('/api/portals/courses', (data) => {
      if (data?.status === 'success' && Array.isArray(data.data)) {
        setDbCourses(data.data);
      }
    });

    // Fetch live batches from local DB
    fastFetch('/api/portals/batches', (data) => {
      if (data?.status === 'success' && Array.isArray(data.data)) {
        setDbBatches(data.data);
      }
    });

    // Fetch live classes from local DB
    fastFetch('/api/live-classes', (data) => {
      if (data?.data && Array.isArray(data.data)) {
        setDbLiveClasses(data.data);
      }
    });

    // Fetch live attendance from local DB
    fastFetch('/api/portals/attendance', (data) => {
      if (data?.status === 'success' && Array.isArray(data.data)) {
        setDbAttendance(data.data);
      }
    });

    // Fetch live students from local DB
    fastFetch('/api/portals/students?limit=10000', (data) => {
      if (data?.status === 'success' && Array.isArray(data.data)) {
        setDbStudents(data.data);
      }
    });
  }, []);

  // Scoped Data filtered dynamically by School vs College
  const scopedDepts = useMemo(() => {
    return isOverall
      ? []
      : ([] as any[]).filter((d) => !d.institutionId || d.institutionId === selectedCollegeId);
  }, [isOverall, selectedCollegeId]);

  const scopedPrograms = useMemo(() => {
    const deptIds = scopedDepts.map((d) => d.id);
    return isOverall
      ? []
      : ([] as any[]).filter((p) => deptIds.includes(p.departmentId));
  }, [scopedDepts, isOverall]);

  const scopedBatches = useMemo(() => {
    // Strictly live DB batches
    if (dbBatches.length > 0) {
      let list = dbBatches.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code,
        status: b.status,
        startDate: b.startDate ? b.startDate.split('T')[0] : '2026-11-03',
        batchTiming: '09:00 - 10:30 AM',
        studentsCount: b.maxStudents || 45,
        completionRate: 25,
        institutionId: b.tenantId || 'inst-01',
      }));

      const isRetail = (institutionCategory as string) === 'RETAIL';
      const isAll = institutionCategory === 'ALL';
      const instIds = new Set(institutions.filter((i) => (isSchoolMode ? i.type === 'SCHOOL' : i.type !== 'SCHOOL')).map((i) => i.id));
      if (isAll) {
        // Show all batches
      } else if (isRetail) {
        list = list.filter((b) => !b.institutionId || b.institutionId === 'inst-01');
      } else if (!isOverall && selectedCollegeId) {
        list = list.filter((b) => b.institutionId === selectedCollegeId);
      } else {
        list = list.filter((b) => instIds.has(b.institutionId));
      }
      return list;
    }
    return [];
  }, [dbBatches, isOverall, selectedCollegeId, institutionCategory, isSchoolMode, institutions]);

  const scopedCourses = useMemo(() => {
    // Strictly live DB courses
    if (dbCourses.length > 0) {
      const isRetail = (institutionCategory as string) === 'RETAIL';
      const isAll = institutionCategory === 'ALL';
      const instIds = new Set(institutions.filter((i) => (isSchoolMode ? i.type === 'SCHOOL' : i.type !== 'SCHOOL')).map((i) => i.id));
      let filtered = isAll ? dbCourses : dbCourses.filter((c) => {
        const cInstId = c.institutionId || c.tenantId || null;
        if (isRetail) return c.targetSegment === 'RETAIL' || (!cInstId && !c.targetSegment);
        if (!isOverall && selectedCollegeId) {
          return cInstId === selectedCollegeId || (!cInstId && c.targetSegment === institutionCategory);
        }
        return c.targetSegment === institutionCategory || (cInstId && instIds.has(cInstId));
      });
      return filtered.map((c, i) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        department: isSchoolMode ? 'School Languages Wing' : 'College Foreign Languages',
        program: isSchoolMode ? 'K-12 School Curriculum (35m–45m Periods)' : 'Higher Education Certification Track',
        teachingHours: c.teachingHours || 80,
        assessmentsCount: c.assessmentsCount || 4,
        humanSpeakingMinutes: 10,
        aiSpeakingTimesPerDay: 3,
        targetLevel: 'A1',
        duration: isSchoolMode ? '60 Hours (Academic Term)' : '3 Months (90 Days Fast-Track)',
        completionRate: Number(c.completionRate ?? 0),
        status: c.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
      }));
    }
    return [];
  }, [dbCourses, isSchoolMode, isOverall, selectedCollegeId, institutionCategory, institutions]);

  // Aggregate Metrics based on real database records
  const totalStudentsCount = useMemo(() => {
    if (dbStudents.length > 0) {
      const isRetail = (institutionCategory as string) === 'RETAIL';
      const isAll = institutionCategory === 'ALL';
      const instIds = new Set(institutions.filter((i) => (isSchoolMode ? i.type === 'SCHOOL' : i.type !== 'SCHOOL')).map((i) => i.id));
      return dbStudents.filter((s) => {
        if (isAll) return true;
        const sInstId = s.institutionId || s.tenantId || s.collegeId || null;
        if (isRetail) return !sInstId;
        if (!isOverall && selectedCollegeId) {
          return sInstId === selectedCollegeId || (selectedCollege?.code && s.tenantCode === selectedCollege.code);
        }
        return sInstId && instIds.has(sInstId);
      }).length;
    }
    return 0;
  }, [dbStudents, isOverall, selectedCollegeId, selectedCollege, institutionCategory, isSchoolMode, institutions]);

  const totalBatchesCount = useMemo(() => {
    return scopedBatches.length;
  }, [scopedBatches]);

  const totalCoursesCount = useMemo(() => {
    return scopedCourses.length;
  }, [scopedCourses]);

  const totalActiveClassesCount = useMemo(() => {
    const batchIds = new Set(scopedBatches.map((b) => b.id));
    return dbLiveClasses.filter((c) => {
      if (c.batchId && batchIds.size > 0) return batchIds.has(c.batchId);
      if (c.institutionId && !isOverall && selectedCollegeId) return c.institutionId === selectedCollegeId;
      return isOverall && batchIds.size === 0;
    }).length;
  }, [dbLiveClasses, scopedBatches, isOverall, selectedCollegeId]);

  // Today's Live Sessions filtered strictly by isScheduledToday from DB
  const todayLiveSessions = useMemo(() => {
    if (dbLiveClasses.length > 0) {
      // Filter ONLY classes scheduled for today!
      const todayClasses = dbLiveClasses.filter((c) => c.isScheduledToday || c.status === 'LIVE' || c.status === 'TODAY' || c.status === 'COMPLETED');
      // If there are specific today sessions, show them; otherwise fallback to sessions with isScheduledToday true
      const strictlyToday = dbLiveClasses.filter((c) => c.isScheduledToday);
      const targetList = strictlyToday.length > 0 ? strictlyToday : todayClasses.slice(0, 2);

      return targetList.map((c) => ({
        id: c.id,
        topic: c.title,
        batchName: c.batchName || 'Interactive Batch',
        batchCode: c.batchCode || (c.batchName?.substring(0, 8) ?? 'BAT-LIVE'),
        moduleName: c.courseName || 'Curriculum Module',
        tutorName: c.tutorName || 'Unassigned',
        tutorTitle: 'CEFR Certified Language Specialist',
        tutorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
        date: c.scheduledStartTime ? c.scheduledStartTime.split('T')[0] : '2026-11-13',
        timeSlot: c.timeSlot || `${c.durationMinutes || 90} Mins Session`,
        durationMins: c.durationMinutes || 90,
        status: c.status === 'LIVE' ? 'LIVE_NOW' : (c.status === 'COMPLETED' ? 'COMPLETED' : 'TODAY'),
        attendeesCount: c.enrolledStudentsCount || 10,
        roomToken: c.roomName || 'isml-live-room',
        recordingAvailable: !!c.recordingAvailable,
      }));
    }
    return [];
  }, [dbLiveClasses]);

  const avgAttendance = 88;

  // ─── Dynamic Master Matrix Calculations (Responsive to Campus & Course Scope) ───
  const dynamicMatrixMetrics = useMemo(() => {
    if (isSchoolMode) {
      const rows = schoolMatrices.length > 0 ? schoolMatrices : [];
      const totalHours = rows.reduce((acc, r) => acc + (r.durationHours || 60), 0) || (9 * 60);
      return {
        levelsCount: rows.length || 9,
        levelsLabel: `${rows.length || 9} School Sub-Levels (A1.1 to B1.4)`,
        totalTeachingHours: totalHours,
        periodCategoriesCount: 6,
        pacingTracksCount: 6,
        speakingRange: '10 – 20 Mins / 2 Wks',
        aiRange: '2 – 4x Daily Practice',
        assessRange: '4 – 6 Before Finals',
        examMode: 'Offline Center Only',
      };
    } else {
      const rows = collegeMatrices.length > 0 ? collegeMatrices : [];
      const totalHours = rows.reduce((acc, r) => acc + (r.durationHours || 100), 0) || 1160;
      return {
        levelsCount: rows.length || 8,
        levelsLabel: `${rows.length || 8} Higher Education Tracks`,
        totalTeachingHours: totalHours,
        periodCategoriesCount: 3,
        pacingTracksCount: 3,
        speakingRange: '10 – 40 Mins / Week',
        aiRange: '3 – 10x Daily Practice',
        assessRange: '4 – 6 Before Finals',
        examMode: 'Offline Center Only',
      };
    }
  }, [isSchoolMode, schoolMatrices, collegeMatrices]);

  const kpiCards = [
    {
      title: 'Active Courses',
      value: totalCoursesCount,
      subtext: 'Foreign Language Programs',
      icon: BookOpen,
      bg: 'bg-[#E0F2FE]',
    },
    {
      title: 'Student Batches',
      value: totalBatchesCount,
      subtext: 'Morning & Evening Batches',
      icon: Layers,
      bg: 'bg-[#EDE9FE]',
    },
    {
      title: 'Enrolled Learners',
      value: totalStudentsCount,
      subtext: 'Active Registered Students',
      icon: GraduationCap,
      bg: 'bg-[#D1FAE5]',
    },
    {
      title: 'Weekly Live Classes',
      value: totalActiveClassesCount,
      subtext: 'Scheduled Studio Sessions',
      icon: Video,
      bg: 'bg-[#FCE7F3]',
    },
  ];

  // Calculate real batch attendance dynamically from real database records
  const attendanceSummaryList = useMemo(() => {
    const batchSummaryMap: { [key: string]: { total: number; present: number; course: string } } = {};
    if (dbAttendance.length > 0) {
      dbAttendance.forEach((att) => {
        const key = att.batchName || 'General Batch';
        if (!batchSummaryMap[key]) {
          batchSummaryMap[key] = { total: 0, present: 0, course: att.courseName || 'Sample Course' };
        }
        batchSummaryMap[key].total++;
        if (att.status === 'PRESENT') batchSummaryMap[key].present++;
      });
    }

    return Object.entries(batchSummaryMap).map(([batch, stat]) => ({
      batch,
      course: stat.course,
      percentage: Math.round((stat.present / stat.total) * 100),
      studentsCount: stat.total,
    }));
  }, [dbAttendance]);

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] min-h-[calc(100dvh-4rem)] space-y-5 pb-12 font-sans rounded-2xl">
      <CollegeFilterBar className="!bg-[#FFFDF5] !border-2 !border-[#0D1B3E] !shadow-[3px_3px_0px_#0D1B3E]" />

      {/* ─── 1. Unified Welcome & Academic Control Center Hero ─── */}
      <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[#0D1B3E] flex items-center justify-center font-black text-sm shrink-0">
              AM
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-xl font-black text-[#0D1B3E] tracking-tight">
                  Welcome, Academic Coordinator!
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E] uppercase tracking-wider">
                  {isOverall ? 'All Campuses' : selectedCollege?.code || 'CAMPUS'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5 truncate">
                {isOverall ? 'All Campuses (Consolidated)' : selectedCollege?.name} • Academic Operations
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:flex sm:items-center gap-2 sm:flex-wrap w-full lg:w-auto">
            <Link
              href="/academic-manager/courses"
              className="min-h-[44px] px-3.5 py-2 bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>Courses</span>
            </Link>
            <button
              type="button"
              onClick={() => setIsAddTeamOpen(true)}
              className="min-h-[44px] px-3.5 py-2 bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>+ Assistant Manager</span>
            </button>
            <Link
              href="/academic-manager/batches"
              className="min-h-[44px] px-3.5 py-2 bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5"
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>Student Batches</span>
            </Link>
          </div>
        </div>

        {/* Operations Strip inside Unified Hero */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#FEF3C7] border-t-2 border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#FCE7F3] text-[#0D1B3E] border border-[#0D1B3E] uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] animate-pulse" />
                Live Operations
              </span>
              <span className="text-xs text-[#0D1B3E]/85 font-bold">
                {totalActiveClassesCount} Weekly Studio Sessions • {totalStudentsCount} Enrolled Learners
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#0D1B3E] tracking-tight">
              Academic Control Center — {isOverall ? 'All Campuses' : selectedCollege?.name}
            </h2>
            <p className="text-xs text-[#0D1B3E]/75 font-medium">
              Monitor live classes, faculty schedules, batch capacity, and student attendance in real time.
            </p>
          </div>

          <Link
            href="/academic-manager/live-classes"
            className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 shrink-0"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span>View Live Classes →</span>
          </Link>
        </div>
      </section>

      {/* ─── 2. Key Academic KPIs (Pastel Neo-Brutalist Tiles) ─── */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.title}
              className={`${kpi.bg} rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] flex items-center justify-between gap-3`}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/75 truncate">
                  {kpi.title}
                </p>
                <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] mt-0.5 tabular-nums">
                  {kpi.value}
                </p>
                <p className="text-[11px] font-bold text-[#0D1B3E]/75 mt-0.5 truncate">
                  {kpi.subtext}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5 text-[#0D1B3E]" />
              </div>
            </div>
          );
        })}
      </section>

      {/* ─── 3. Two-Column Operational Hub ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left Column: Today's Live Sessions & Course Progress */}
        <div className="lg:col-span-2 space-y-5">
          {/* Today's Schedule */}
          <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
            <div className="px-4 py-3 border-b-2 border-[#0D1B3E] bg-[#FEF9E7] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <Video className="w-4 h-4 text-[#0D1B3E] shrink-0" />
                <h2 className="text-xs sm:text-sm font-black text-[#0D1B3E] uppercase tracking-wider truncate">
                  Today&apos;s Live Classes &amp; Online Meetings
                </h2>
              </div>
              <Link
                href="/academic-manager/live-classes"
                className="min-h-[44px] inline-flex items-center gap-1 text-xs font-extrabold text-[#0D1B3E] hover:text-[#D97706] underline decoration-2 underline-offset-2 shrink-0"
              >
                <span>View All Classes</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="divide-y divide-[#0D1B3E]/15">
              {todayLiveSessions.length === 0 ? (
                <div className="py-8 px-4 text-center">
                  <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] flex items-center justify-center mx-auto mb-2.5">
                    <Video className="w-5 h-5 text-[#0D1B3E]" />
                  </div>
                  <p className="text-xs sm:text-sm font-extrabold text-[#0D1B3E]">
                    No Live Classes Scheduled Today
                  </p>
                  <p className="text-[11px] font-medium text-[#0D1B3E]/70 mt-0.5">
                    Classes will appear here once scheduled in Master Timetable.
                  </p>
                </div>
              ) : (
                todayLiveSessions.map((session) => (
                  <div
                    key={session.id}
                    className="p-4 hover:bg-[#FEF9E7]/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/40">
                          {session.batchCode}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border border-[#0D1B3E] ${
                            session.status === 'LIVE_NOW'
                              ? 'bg-[#FCE7F3] text-[#0D1B3E] animate-pulse'
                              : 'bg-[#D1FAE5] text-[#0D1B3E]'
                          }`}
                        >
                          {session.status === 'LIVE_NOW' ? 'Live Now' : 'Scheduled Today'}
                        </span>
                      </div>

                      <h3 className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] line-clamp-1">
                        {session.topic}
                      </h3>

                      <p className="text-[11px] sm:text-xs font-medium text-[#0D1B3E]/75">
                        Teacher: <strong className="text-[#0D1B3E] font-extrabold">{session.tutorName}</strong> • {session.batchName} ({session.timeSlot})
                      </p>
                    </div>

                    <div className="shrink-0 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setInspectingSession({
                            id: session.id,
                            topic: session.topic,
                            subjectName: session.moduleName,
                            batchName: session.batchName,
                            batchCode: session.batchCode,
                            facultyName: session.tutorName,
                            facultyAvatar: session.tutorAvatar || "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
                            facultyTitle: session.tutorTitle,
                            date: session.date,
                            timeSlot: session.timeSlot,
                            durationMins: session.durationMins,
                            status: session.status === 'LIVE_NOW' ? "LIVE_NOW" : "TODAY",
                            attendeesCount: session.attendeesCount,
                          });
                        }}
                        className={`min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          session.status === 'LIVE_NOW'
                            ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E]'
                            : 'bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#0D1B3E]'
                        }`}
                        title="Enter Classroom to Mark Student Attendance & Inspect Session"
                      >
                        <UserCheck className="w-4 h-4 text-[#0D1B3E] shrink-0" />
                        <span>{session.status === 'LIVE_NOW' ? 'Join & Mark Attendance' : 'Open Class Roll Call'}</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Active Courses & Batches Progress */}
          <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
            <div className="px-4 py-3 border-b-2 border-[#0D1B3E] bg-[#FEF9E7] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 text-[#0D1B3E] shrink-0" />
                <h2 className="text-xs sm:text-sm font-black text-[#0D1B3E] uppercase tracking-wider truncate">
                  Course &amp; Batch Completion Progress
                </h2>
              </div>
              <Link
                href="/academic-manager/courses"
                className="min-h-[44px] inline-flex items-center gap-1 text-xs font-extrabold text-[#0D1B3E] hover:text-[#D97706] underline decoration-2 underline-offset-2 shrink-0"
              >
                <span>View All</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="divide-y divide-[#0D1B3E]/15">
              {scopedCourses.length === 0 ? (
                <div className="py-8 px-4 text-center">
                  <div className="w-10 h-10 rounded-xl bg-[#E0F2FE] border-2 border-[#0D1B3E] flex items-center justify-center mx-auto mb-2">
                    <BookOpen className="w-5 h-5 text-[#0D1B3E]" />
                  </div>
                  <p className="text-xs sm:text-sm font-extrabold text-[#0D1B3E]">No Active Courses</p>
                  <p className="text-[11px] font-medium text-[#0D1B3E]/70 mt-0.5">
                    Courses will appear here once registered.
                  </p>
                </div>
              ) : (
                scopedCourses.slice(0, 5).map((crs) => (
                  <div
                    key={crs.id}
                    className="p-4 hover:bg-[#FEF9E7]/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[10px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                          {crs.code}
                        </span>
                        <span className="text-[11px] font-bold text-[#0D1B3E]/70">{crs.department}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border border-[#0D1B3E] ${
                            crs.status === 'PUBLISHED'
                              ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                              : 'bg-[#FEF3C7] text-[#0D1B3E]'
                          }`}
                        >
                          {crs.status === 'PUBLISHED' ? 'Active ✓' : 'Draft (Awaiting Super Admin)'}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] truncate">
                        {crs.name}
                      </p>
                    </div>

                    <div className="shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-1 sm:pt-0">
                      <div className="text-[10px] font-extrabold text-[#0D1B3E]/65 uppercase tracking-wider">
                        {crs.status === 'PUBLISHED' ? 'Syllabus Done' : 'Approval Status'}
                      </div>
                      <div
                        className={`text-xs font-black px-2.5 py-0.5 rounded-lg border border-[#0D1B3E]/40 tabular-nums ${
                          crs.status === 'PUBLISHED' ? 'bg-[#D1FAE5] text-[#0D1B3E]' : 'bg-[#FEF3C7] text-[#0D1B3E]'
                        }`}
                      >
                        {crs.status === 'PUBLISHED' ? `${crs.completionRate}%` : 'Pending Sign-Off'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Attendance Benchmarks & Governance Tasks */}
        <div className="space-y-5">
          {/* Attendance Health Card */}
          <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
            <div className="px-4 py-3 border-b-2 border-[#0D1B3E] bg-[#D1FAE5] flex items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-black text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-[#0D1B3E] shrink-0" />
                <span>Student Attendance</span>
              </h3>
              <Link
                href="/academic-manager/attendance/sessions"
                className="min-h-[44px] inline-flex items-center text-xs font-extrabold text-[#0D1B3E] hover:text-[#D97706] underline decoration-2 underline-offset-2 shrink-0"
              >
                Full Sessions
              </Link>
            </div>

            <div className="divide-y divide-[#0D1B3E]/15">
              {attendanceSummaryList.length === 0 ? (
                <div className="py-7 px-4 text-center">
                  <div className="w-10 h-10 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] flex items-center justify-center mx-auto mb-2">
                    <CheckSquare className="w-5 h-5 text-[#0D1B3E]" />
                  </div>
                  <p className="text-xs font-extrabold text-[#0D1B3E]">No Attendance Records</p>
                  <p className="text-[11px] font-medium text-[#0D1B3E]/70 mt-0.5">
                    Attendance logs will appear as classes are marked.
                  </p>
                </div>
              ) : (
                attendanceSummaryList.map((rec, idx) => (
                  <div key={idx} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FEF9E7]/70 transition-colors">
                    <div className="min-w-0">
                      <span className="text-xs font-extrabold text-[#0D1B3E] block truncate">
                        {rec.batch}
                      </span>
                      <span className="text-[11px] text-[#0D1B3E]/70 font-medium block truncate">
                        {rec.course} • {rec.studentsCount} records
                      </span>
                    </div>
                    <span className="font-black text-xs text-[#0D1B3E] bg-[#D1FAE5] px-2.5 py-1 rounded-lg border border-[#0D1B3E] tabular-nums shrink-0">
                      {rec.percentage}%
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Academic Governance Tasks */}
          <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
            <div className="px-4 py-3 border-b-2 border-[#0D1B3E] bg-[#FEF9E7] flex items-center gap-2">
              <Send className="w-4 h-4 text-[#0D1B3E] shrink-0" />
              <h3 className="text-xs sm:text-sm font-black text-[#0D1B3E] uppercase tracking-wider">
                Pending Action Items
              </h3>
            </div>

            <div className="p-4 space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#EDE9FE] border border-[#0D1B3E]/40 text-[#0D1B3E] flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#0D1B3E] shrink-0 mt-0.5" />
                <div className="text-[11px] leading-relaxed font-medium">
                  <strong className="font-extrabold">Speaking Viva Slots:</strong> 1-to-1 human oral exam appointments verified online only for DELF A1 &amp; JLPT N5.
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FEF3C7] border border-[#0D1B3E]/40 text-[#0D1B3E] flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#0D1B3E] shrink-0 mt-0.5" />
                <div className="text-[11px] leading-relaxed font-medium">
                  <strong className="font-extrabold">Continuous Assessments:</strong> 4 assessments before final exam configured across French, German, and Spanish A1 batches.
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#D1FAE5] border border-[#0D1B3E]/40 text-[#0D1B3E] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#0D1B3E] shrink-0 mt-0.5" />
                <div className="text-[11px] leading-relaxed font-medium">
                  <strong className="font-extrabold">Final Exams Offline Center:</strong> Physical hall allocations &amp; invigilator rosters ready for examination center audit.
                </div>
              </div>

              <Link
                href="/academic-manager/curriculum"
                className="min-h-[44px] w-full mt-1 px-4 py-2.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all"
              >
                <span>Manage Curriculums</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </section>
        </div>
      </div>

      {/* 🎬 GOOGLE MEET STYLE LIVE INSPECTION ROOM */}
      {inspectingSession && (
        <LiveMeetingInspectionModal
          isOpen={!!inspectingSession}
          onClose={() => setInspectingSession(null)}
          session={inspectingSession}
        />
      )}
      <CreateTeamMemberDrawer
        isOpen={isAddTeamOpen}
        onClose={() => setIsAddTeamOpen(false)}
        title="Add Assistant Academic Manager"
        subtitle="Create a scoped sub-admin account under Academic Operations"
        allowedRoles={[
          { id: 'ASSISTANT_ACADEMIC_MANAGER', label: 'Assistant Academic Manager' },
        ]}
      />
    </div>
  );
}
