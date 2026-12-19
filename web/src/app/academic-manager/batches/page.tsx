// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER: BATCHES & COHORTS (/academic-manager/batches)
// Warm Cream & Neo-Brutalist Pastel Cohort Management Workspace
// Preserves CreateBatchDrawer, BatchDetailDrawer, Retail Counts & Live SSE Sync
// ============================================================================

"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Layers,
  Plus,
  Edit2,
  Users,
  BookOpen,
  Clock,
  CheckCircle2,
  Eye,
  Search,
  X,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  CalendarDays,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import { Batch } from '@/types/rbac';
import CreateBatchDrawer from '@/components/super-admin/academic/CreateBatchDrawer';
import BatchDetailDrawer from '@/components/academic-manager/BatchDetailDrawer';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import { useCollege } from '@/context/CollegeContext';
import { fastFetch, fastCache } from '@/lib/fastCache';

type ScheduleFilter = 'ALL' | 'WEEKDAY' | 'WEEKEND';
type SortKey = 'name' | 'programName' | 'enrolledCount' | 'status';

const PAGE_SIZE = 10;

export default function AcademicManagerBatchesPage() {
  const { selectedCollegeId, isOverall, institutionCategory } = useCollege();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editBatch, setEditBatch] = useState<Batch | null>(null);
  const [viewBatchDetail, setViewBatchDetail] = useState<Batch | null>(null);

  // Fetch live batches from backend API with local route fallback
  const fetchLiveBatches = useCallback(() => {
    fastFetch('/api/portals/batches', (json) => {
      if (json && json.status === 'success' && Array.isArray(json.data)) {
        setBatches((prev) => {
          const prevMap = new Map(prev.map((p) => [p.id, p]));
          return json.data.map((b: any) => {
            const existing = prevMap.get(b.id);
            const hasDays = Array.isArray(b.scheduleDays) && b.scheduleDays.length > 0;
            return {
              id: b.id,
              name: b.name,
              code: b.code || `BAT-${b.id?.slice(-4)}`,
              institutionId: b.institutionId || '',
              institutionName: b.institutionName || 'Unassigned',
              programId: b.programId || b.courseId || 'course-track',
              programName: b.programName || b.courseNames?.[0] || 'Language Certification',
              departmentName: b.departmentName || 'Foreign Languages & Linguistics',
              academicYear: b.academicYear || '2026–2027',
              admissionYear: Number(b.admissionYear) || 2026,
              graduationYear: Number(b.graduationYear) || 2027,
              currentSemesterNumber: b.currentSemesterNumber || 1,
              sectionsCount: b.sectionsCount || 1,
              studentsCount: b.studentsCount ?? b.maxStudents ?? 0,
              maxStudents: b.maxStudents ?? b.studentsCount ?? null,
              enrolledCount: Number(b.enrolledCount ?? b._count?.enrollments ?? 0),
              retailEnrolledCount: Number(b.retailEnrolledCount ?? 0),
              courseIds: b.courseIds || (b.courseId ? [b.courseId] : []),
              courseNames: b.courseNames || [],
              batchTiming: b.batchTiming || existing?.batchTiming || '10:00 AM – 11:30 AM',
              scheduleDays: hasDays
                ? b.scheduleDays
                : existing?.scheduleDays?.length
                  ? existing.scheduleDays
                  : ['mon', 'wed', 'fri'],
              assignedFacultyName: b.assignedFacultyName || 'Unassigned',
              assignedStaffNames: b.assignedStaffNames || [],
              status: b.status === 'ACTIVE' || b.status === 'ONGOING' ? 'ACTIVE' : b.status || 'DRAFT',
              createdAt: b.createdAt || new Date().toISOString(),
            };
          });
        });
      }
      setIsLoading(false);
    });
  }, []);

  useEffect(() => {
    const onSync = () => fetchLiveBatches();
    window.addEventListener('isml_sync', onSync);
    return () => window.removeEventListener('isml_sync', onSync);
  }, [fetchLiveBatches]);

  useEffect(() => {
    fetchLiveBatches();

    const handleRealtime = (e: any) => {
      const type = e?.detail?.type;
      if (
        type === 'BATCH_UPDATED' ||
        type === 'BATCHES_UPDATED' ||
        type === 'APPROVAL_REVIEWED' ||
        type === 'APPROVAL_SUBMITTED'
      ) {
        console.log('⚡ [Academic Batches] Realtime Event Detected:', type);
        fastCache.clear('/api/portals/batches');
        fetchLiveBatches();
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);

    fastFetch('/api/portals/courses', (json) => {
      if (json?.status === 'success' && Array.isArray(json.data)) {
        setCourses(json.data);
      }
    });

    return () => {
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, [fetchLiveBatches]);

  const isRetailBatch = useCallback(
    (b: any) =>
      !b.institutionId ||
      b.institutionId === '' ||
      b.targetSegment === 'RETAIL' ||
      String(b.institutionName || '').toLowerCase().includes('retail') ||
      String(b.institutionName || '').toLowerCase().includes('individual'),
    []
  );

  const isWeekendBatch = useCallback((b: any) => {
    const days = Array.isArray(b.scheduleDays) ? b.scheduleDays.map((d: string) => d.toUpperCase()) : [];
    return days.length > 0 && days.every((d: string) => d === 'SAT' || d === 'SUN');
  }, []);

  // Campus / category scoped batches (before schedule & search filters)
  const scopedBatches = useMemo(() => {
    return batches.filter((b: any) => {
      if (String(institutionCategory) === 'RETAIL') {
        return isRetailBatch(b);
      }
      if (isOverall) return true;
      if (b.institutionId && (b.institutionId === selectedCollegeId || b.institutionId === 'inst-01')) {
        return true;
      }
      const linkedCourse = courses.find(
        (c: any) => c.id === b.programId || (Array.isArray(b.courseIds) && b.courseIds.includes(c.id))
      );
      if (linkedCourse) {
        if (linkedCourse.collegeId === selectedCollegeId) return true;
        if (Array.isArray(linkedCourse.collegeIds) && linkedCourse.collegeIds.includes(selectedCollegeId)) {
          return true;
        }
      }
      return false;
    });
  }, [batches, courses, isOverall, selectedCollegeId, institutionCategory, isRetailBatch]);

  // Quick stats and schedule counts derived from scoped batches
  const stats = useMemo(() => {
    let activeCount = 0;
    let draftCount = 0;
    let totalEnrolled = 0;
    let totalRetail = 0;
    let totalCapacity = 0;
    let weekendCount = 0;
    let weekdayCount = 0;

    for (const b of scopedBatches) {
      if (b.status === 'ACTIVE') activeCount += 1;
      else draftCount += 1;

      totalEnrolled += Number(b.enrolledCount ?? 0);
      totalRetail += Number(b.retailEnrolledCount ?? 0);
      totalCapacity += Number(b.maxStudents ?? b.studentsCount ?? 0);

      if (isWeekendBatch(b)) weekendCount += 1;
      else weekdayCount += 1;
    }

    return {
      totalBatches: scopedBatches.length,
      activeCount,
      draftCount,
      totalEnrolled,
      totalRetail,
      totalCapacity,
      weekendCount,
      weekdayCount,
    };
  }, [scopedBatches, isWeekendBatch]);

  // Schedule filter applied
  const displayBatches = useMemo(() => {
    return scopedBatches.filter((b) => {
      if (scheduleFilter === 'WEEKEND' && !isWeekendBatch(b)) return false;
      if (scheduleFilter === 'WEEKDAY' && isWeekendBatch(b)) return false;
      return true;
    });
  }, [scopedBatches, scheduleFilter, isWeekendBatch]);

  // Search + sort applied
  const filteredBatches = useMemo(() => {
    let result = [...displayBatches];

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter((b) => {
        const fields = [
          b.name,
          b.code,
          b.programName,
          ...(Array.isArray(b.courseNames) ? b.courseNames : []),
          b.batchTiming,
          b.academicYear,
          String(b.admissionYear ?? ''),
          String(b.graduationYear ?? ''),
          b.institutionName,
          b.assignedFacultyName,
        ];
        return fields.some((f) => f && String(f).toLowerCase().includes(q));
      });
    }

    if (sortKey) {
      result.sort((a, b) => {
        const valA = a[sortKey];
        const valB = b[sortKey];
        if (valA === valB) return 0;
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;

        const compare =
          typeof valA === 'number' && typeof valB === 'number'
            ? valA - valB
            : String(valA).localeCompare(String(valB));

        return sortDirection === 'asc' ? compare : -compare;
      });
    }

    return result;
  }, [displayBatches, searchQuery, sortKey, sortDirection]);

  // Reset to page 1 when filters or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [scheduleFilter, searchQuery, selectedCollegeId, institutionCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredBatches.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedBatches = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredBatches.slice(start, start + PAGE_SIZE);
  }, [filteredBatches, safePage]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else {
        setSortKey(null);
        setSortDirection('asc');
      }
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ChevronsUpDown className="w-3.5 h-3.5 text-[#0D1B3E]/40 shrink-0" />;
    }
    return sortDirection === 'asc' ? (
      <ChevronUp className="w-3.5 h-3.5 text-[#0D1B3E] shrink-0" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 text-[#0D1B3E] shrink-0" />
    );
  };

  const handleBatchCreated = (newBatch: Batch) => {
    setBatches((prev) => [newBatch, ...prev]);
    fastCache.clear('/api/portals/batches');
    fetchLiveBatches();
  };

  const handleBatchUpdated = (updatedBatch: Batch) => {
    setBatches((prev) => prev.map((b) => (b.id === updatedBatch.id ? updatedBatch : b)));
    fastCache.clear('/api/portals/batches');
    fetchLiveBatches();
  };

  const openCreateDrawer = () => {
    setEditBatch(null);
    setIsDrawerOpen(true);
  };

  const openEditDrawer = (batch: Batch) => {
    setEditBatch(batch);
    setIsDrawerOpen(true);
  };

  const schedulePills: { key: ScheduleFilter; label: string; count: number }[] = [
    { key: 'ALL', label: 'All', count: stats.totalBatches },
    { key: 'WEEKDAY', label: 'Weekday', count: stats.weekdayCount },
    { key: 'WEEKEND', label: 'Weekend', count: stats.weekendCount },
  ];

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 font-sans">
      {/* Top Breadcrumb & Campus Scoper */}
      <div className="space-y-3">
        <Breadcrumbs items={[{ label: 'Academic Structure' }, { label: 'Batches & Cohorts' }]} />
        <CollegeFilterBar />
      </div>

      {/* Hero Header + Primary CTA */}
      <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5 text-[#0D1B3E]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-2xl font-extrabold text-[#0D1B3E] tracking-tight leading-tight">
                  Academic Cohorts &amp; Batch Setup
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]">
                  <Sparkles className="w-3 h-3" />
                  Live Sync
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-1">
                Configure student admission cohorts, intake seat capacity, class schedules, and Super Admin approvals.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openCreateDrawer}
            className="min-h-[42px] px-4 py-2.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#0D1B3E] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer w-full sm:w-auto shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Create Cohort Batch</span>
          </button>
        </div>

        {/* Quick Stats Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t-2 border-[#0D1B3E]/10">
          <div className="bg-[#E0F2FE] rounded-xl border-2 border-[#0D1B3E] p-3.5 shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/75">
                Total Batches
              </p>
              <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] mt-0.5 tabular-nums">
                {stats.totalBatches}
              </p>
              <p className="text-[11px] font-bold text-[#0D1B3E]/75 mt-0.5 truncate">
                {stats.weekdayCount} Weekday · {stats.weekendCount} Weekend
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5 text-[#0D1B3E]" />
            </div>
          </div>

          <div className="bg-[#D1FAE5] rounded-xl border-2 border-[#0D1B3E] p-3.5 shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/75">
                Active Batches
              </p>
              <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] mt-0.5 tabular-nums">
                {stats.activeCount}
              </p>
              <p className="text-[11px] font-bold text-[#0D1B3E]/75 mt-0.5 truncate">
                {stats.draftCount} Awaiting Approval
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-[#0D1B3E]" />
            </div>
          </div>

          <div className="bg-[#EDE9FE] rounded-xl border-2 border-[#0D1B3E] p-3.5 shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/75">
                Total Enrolled / Retail
              </p>
              <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] mt-0.5 tabular-nums">
                {stats.totalEnrolled}
                <span className="text-sm font-extrabold text-[#0D1B3E]/70 ml-1.5">
                  / {stats.totalRetail} Retail
                </span>
              </p>
              <p className="text-[11px] font-bold text-[#0D1B3E]/75 mt-0.5 truncate">
                {stats.totalCapacity > 0
                  ? `${stats.totalCapacity} total intake seats`
                  : 'Open cohort capacity'}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-[#0D1B3E]" />
            </div>
          </div>
        </div>
      </section>

      {/* Search & Schedule Filter Toolbar */}
      <section className="bg-[#FEF9E7] rounded-2xl border-2 border-[#0D1B3E] p-3 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 w-full md:max-w-md">
          <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search cohorts by title, code, course, timing, or year..."
            aria-label="Search batches"
            className="w-full min-h-[42px] pl-10 pr-9 py-2 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs sm:text-sm font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-[#FEF3C7] text-[#0D1B3E]/70 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Schedule Filter Pills */}
        <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Schedule filter">
          {schedulePills.map((pill) => {
            const active = scheduleFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setScheduleFilter(pill.key)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] transition-all cursor-pointer inline-flex items-center gap-2 ${
                  active
                    ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                    : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E]'
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums ${
                    active
                      ? 'bg-[#F59E0B] text-[#0D1B3E]'
                      : 'bg-[#FEF9E7] text-[#0D1B3E] border border-[#0D1B3E]/25'
                  }`}
                >
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Desktop Table View (lg+) */}
      <section className="hidden lg:block bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#FEF9E7] border-b-2 border-[#0D1B3E]">
              <tr>
                <th
                  onClick={() => handleSort('name')}
                  className="px-4 py-3.5 text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider cursor-pointer select-none hover:bg-[#FEF3C7]/70 transition-colors w-[29%]"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Batch Cohort</span>
                    {renderSortIcon('name')}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('programName')}
                  className="px-4 py-3.5 text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider cursor-pointer select-none hover:bg-[#FEF3C7]/70 transition-colors w-[27%]"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Course Track &amp; Schedule</span>
                    {renderSortIcon('programName')}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('enrolledCount')}
                  className="px-4 py-3.5 text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider cursor-pointer select-none hover:bg-[#FEF3C7]/70 transition-colors w-[15%]"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Enrolled / Seats</span>
                    {renderSortIcon('enrolledCount')}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('status')}
                  className="px-4 py-3.5 text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider cursor-pointer select-none hover:bg-[#FEF3C7]/70 transition-colors w-[16%]"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Status</span>
                    {renderSortIcon('status')}
                  </div>
                </th>
                <th className="px-4 py-3.5 text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider text-right w-[13%]">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#0D1B3E]/15 bg-[#FFFDF5]">
              {isLoading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-4">
                      <div className="h-4 bg-[#FEF3C7] rounded-md w-3/4 mb-2" />
                      <div className="h-3 bg-[#FEF9E7] rounded-md w-1/2" />
                    </td>
                    <td className="px-4 py-4">
                      <div className="h-4 bg-[#FEF3C7] rounded-md w-2/3 mb-2" />
                      <div className="h-3 bg-[#FEF9E7] rounded-md w-1/2" />
                    </td>
                    <td className="px-4 py-4">
                      <div className="h-6 bg-[#E0F2FE] rounded-full w-28" />
                    </td>
                    <td className="px-4 py-4">
                      <div className="h-6 bg-[#D1FAE5] rounded-full w-24" />
                    </td>
                    <td className="px-4 py-4 text-right">
                      <div className="h-9 bg-[#FEF9E7] rounded-xl w-32 ml-auto" />
                    </td>
                  </tr>
                ))
              ) : paginatedBatches.length > 0 ? (
                paginatedBatches.map((row) => {
                  const enrolled = Number(row.enrolledCount ?? 0);
                  const capacity = Number(row.maxStudents ?? row.studentsCount ?? 0);
                  const retailCount = Number(row.retailEnrolledCount ?? 0);
                  const weekend = isWeekendBatch(row);
                  const retail = isRetailBatch(row);
                  const isActive = row.status === 'ACTIVE';

                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-[#FEF9E7]/85 transition-colors duration-150"
                    >
                      {/* Batch Cohort */}
                      <td className="px-4 py-3.5 align-middle">
                        <div className="space-y-1.5">
                          <p className="font-extrabold text-[#0D1B3E] text-sm leading-snug line-clamp-1">
                            {row.name}
                          </p>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                              {row.code || 'COHORT'}
                            </span>
                            <span className="text-[10px] font-extrabold text-[#0D1B3E] bg-[#FEF3C7] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                              AY {row.academicYear || `${row.admissionYear}–${row.graduationYear}`}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Course Track & Schedule */}
                      <td className="px-4 py-3.5 align-middle">
                        <div className="space-y-1">
                          <p className="text-xs font-extrabold text-[#0D1B3E] line-clamp-1 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-[#0D1B3E]/70 shrink-0" />
                            <span className="truncate">
                              {row.programName || row.courseNames?.[0] || 'Language Certification'}
                            </span>
                          </p>
                          <div className="flex items-center gap-1.5 text-[11px] text-[#0D1B3E]/80 font-semibold flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-[#0D1B3E]/60 shrink-0" />
                              <span>{row.batchTiming || '10:00 AM – 11:30 AM'}</span>
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border border-[#0D1B3E]/40 ${
                                weekend
                                  ? 'bg-[#EDE9FE] text-[#0D1B3E]'
                                  : 'bg-[#E0F2FE] text-[#0D1B3E]'
                              }`}
                            >
                              {weekend ? 'Weekend' : 'Weekday'}
                            </span>
                            {retail && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]/40">
                                Retail (Individual)
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Enrolled / Seats */}
                      <td className="px-4 py-3.5 align-middle">
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1.5 font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2.5 py-1 rounded-full border border-[#0D1B3E]/50 text-[11px] tabular-nums">
                            <Users className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {capacity > 0 ? `${enrolled} / ${capacity} Enrolled` : `${enrolled} Enrolled`}
                            </span>
                          </span>
                          {capacity > 0 && (
                            <p className={`text-[10px] font-bold ${capacity - enrolled > 0 ? 'text-[#065F46]' : 'text-[#991B1B]'}`}>
                              {capacity - enrolled > 0
                                ? `${capacity - enrolled} seats left`
                                : enrolled > capacity
                                ? `Full (+${enrolled - capacity} over cap)`
                                : 'Batch Full'}
                            </p>
                          )}
                          {retailCount > 0 && (
                            <p className="text-[10px] font-extrabold text-[#0D1B3E] bg-[#FEF3C7] inline-block px-2 py-0.5 rounded-md border border-[#0D1B3E]/30">
                              incl. {retailCount} Retail
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5 align-middle">
                        <div className="space-y-1">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border border-[#0D1B3E] ${
                              isActive
                                ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                                : 'bg-[#FEF3C7] text-[#0D1B3E]'
                            }`}
                          >
                            {isActive ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 text-[#0D1B3E]" />
                                <span>Active ✓</span>
                              </>
                            ) : (
                              <>
                                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] animate-ping" />
                                <span>Draft</span>
                              </>
                            )}
                          </span>
                          <p className="text-[10px] text-[#0D1B3E]/70 font-semibold truncate">
                            {isActive ? 'Authorized by Super Admin' : 'Awaiting Super Admin Approval'}
                          </p>
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setViewBatchDetail(row)}
                            className="min-h-[40px] px-3 py-1.5 bg-[#E0F2FE] hover:bg-[#BAE6FD] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer whitespace-nowrap"
                            title="View Enrolled Students & Cohort Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Details</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditDrawer(row)}
                            className="min-h-[40px] px-3 py-1.5 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer whitespace-nowrap"
                            title="Edit Batch"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="p-10 text-center bg-[#FFFDF5]">
                    <div className="max-w-md mx-auto bg-[#FEF9E7] rounded-2xl border-2 border-[#0D1B3E] p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-2">
                      <Layers className="w-8 h-8 text-[#0D1B3E] mx-auto" />
                      <h3 className="text-sm font-extrabold text-[#0D1B3E]">No cohort batches</h3>
                      <p className="text-xs font-medium text-[#0D1B3E]/75">
                        {searchQuery.trim() || scheduleFilter !== 'ALL'
                          ? 'No batches match your current search or schedule filter.'
                          : 'No active batches enrolled under this campus scope.'}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mobile & Tablet Card Layout (< lg) */}
      <section className="lg:hidden">
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="p-4 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] animate-pulse space-y-3"
              >
                <div className="h-4 bg-[#FEF3C7] rounded-md w-2/3" />
                <div className="h-16 bg-[#FEF9E7] rounded-xl" />
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-10 bg-[#E0F2FE] rounded-xl" />
                  <div className="h-10 bg-[#FEF3C7] rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        ) : paginatedBatches.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {paginatedBatches.map((row) => {
              const enrolled = Number(row.enrolledCount ?? 0);
              const capacity = Number(row.maxStudents ?? row.studentsCount ?? 0);
              const retailCount = Number(row.retailEnrolledCount ?? 0);
              const weekend = isWeekendBatch(row);
              const retail = isRetailBatch(row);
              const isActive = row.status === 'ACTIVE';

              return (
                <article
                  key={row.id}
                  className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 shadow-[3px_3px_0px_#0D1B3E] flex flex-col justify-between gap-3"
                >
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                          {row.code || 'COHORT'}
                        </span>
                        <span className="text-[10px] font-extrabold text-[#0D1B3E] bg-[#FEF3C7] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                          AY {row.academicYear || `${row.admissionYear}–${row.graduationYear}`}
                        </span>
                      </div>
                      <h2 className="text-sm font-extrabold text-[#0D1B3E] leading-snug break-words">
                        {row.name}
                      </h2>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border border-[#0D1B3E] shrink-0 ${
                        isActive ? 'bg-[#D1FAE5] text-[#0D1B3E]' : 'bg-[#FEF3C7] text-[#0D1B3E]'
                      }`}
                    >
                      {isActive ? (
                        <>
                          <CheckCircle2 className="w-3 h-3 text-[#0D1B3E]" />
                          <span>Active ✓</span>
                        </>
                      ) : (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] animate-ping" />
                          <span>Draft</span>
                        </>
                      )}
                    </span>
                  </div>

                  {/* Card Details Box */}
                  <div className="bg-[#FEF9E7] rounded-xl border border-[#0D1B3E]/25 p-3 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-[#0D1B3E]">
                      <BookOpen className="w-3.5 h-3.5 text-[#0D1B3E]/70 shrink-0" />
                      <span className="truncate">
                        {row.programName || row.courseNames?.[0] || 'Language Certification'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-semibold text-[#0D1B3E]/85">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#0D1B3E]/65 shrink-0" />
                        <span>{row.batchTiming || '10:00 AM – 11:30 AM'}</span>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border border-[#0D1B3E]/40 ${
                          weekend ? 'bg-[#EDE9FE] text-[#0D1B3E]' : 'bg-[#E0F2FE] text-[#0D1B3E]'
                        }`}
                      >
                        {weekend ? 'Weekend' : 'Weekday'}
                      </span>
                      {retail && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]/40">
                          Retail (Individual)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#0D1B3E]/15 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2.5 py-1 rounded-full border border-[#0D1B3E]/40 text-[11px] tabular-nums">
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {capacity > 0 ? `${enrolled} / ${capacity} Enrolled` : `${enrolled} Enrolled`}
                        </span>
                      </span>

                      {retailCount > 0 ? (
                        <span className="text-[10px] font-extrabold text-[#0D1B3E] bg-[#FEF3C7] px-2 py-0.5 rounded-md border border-[#0D1B3E]/30">
                          incl. {retailCount} Retail
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-[#0D1B3E]/65">
                          {isActive ? 'Authorized' : 'Pending Approval'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Touch Action Buttons (min-h-[40px]) */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setViewBatchDetail(row)}
                      className="min-h-[40px] w-full px-3 py-2 bg-[#E0F2FE] hover:bg-[#BAE6FD] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditDrawer(row)}
                      className="min-h-[40px] w-full px-3 py-2 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-6 shadow-[3px_3px_0px_#0D1B3E] text-center space-y-2">
            <Layers className="w-8 h-8 text-[#0D1B3E] mx-auto" />
            <h3 className="text-sm font-extrabold text-[#0D1B3E]">No cohort batches</h3>
            <p className="text-xs font-medium text-[#0D1B3E]/75">
              {searchQuery.trim() || scheduleFilter !== 'ALL'
                ? 'No batches match your current search or schedule filter.'
                : 'No active batches enrolled under this campus scope.'}
            </p>
          </div>
        )}
      </section>

      {/* Pagination Footer */}
      {filteredBatches.length > 0 && (
        <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] px-4 py-2.5 shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-[#0D1B3E]">
          <p className="font-semibold">
            Showing{' '}
            <span className="font-black">{(safePage - 1) * PAGE_SIZE + 1}</span> to{' '}
            <span className="font-black">
              {Math.min(safePage * PAGE_SIZE, filteredBatches.length)}
            </span>{' '}
            of <span className="font-black">{filteredBatches.length}</span> batches
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] disabled:opacity-40 disabled:cursor-not-allowed text-[#0D1B3E] font-extrabold inline-flex items-center gap-1 transition-colors cursor-pointer"
              title="Previous Page"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            <span className="px-2.5 py-1 rounded-lg bg-[#FEF3C7] border border-[#0D1B3E]/40 font-extrabold tabular-nums">
              Page {safePage} / {totalPages}
            </span>

            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] disabled:opacity-40 disabled:cursor-not-allowed text-[#0D1B3E] font-extrabold inline-flex items-center gap-1 transition-colors cursor-pointer"
              title="Next Page"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Create / Edit Batch Drawer */}
      <CreateBatchDrawer
        isOpen={isDrawerOpen}
        onClose={() => {
          setIsDrawerOpen(false);
          setEditBatch(null);
        }}
        onBatchCreated={handleBatchCreated}
        onBatchUpdated={handleBatchUpdated}
        editBatch={editBatch}
      />

      {/* Batch Detail Drawer */}
      <BatchDetailDrawer
        isOpen={!!viewBatchDetail}
        onClose={() => setViewBatchDetail(null)}
        batch={viewBatchDetail}
        onEdit={(b) => {
          setEditBatch(b);
          setIsDrawerOpen(true);
        }}
      />
    </div>
  );
}
