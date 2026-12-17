// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER: COURSES BUILDER (/academic-manager/courses)
// Complete Multi-Section Course Builder, Curriculum Mapping, Faculty & Publish Lifecycle
// ============================================================================

"use client";

import React, { useState } from 'react';
import { BookOpen, Plus, Edit2, CheckCircle2, Eye, Search, Building2, CalendarClock } from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import { CourseSummary } from '@/types/rbac';
import { useToast } from '@/context/ToastContext';
import CreateCourseDrawer from '@/components/super-admin/academic/CreateCourseDrawer';
import DeleteConfirmDrawer from '@/components/common/DeleteConfirmDrawer';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import ViewEnrolledStudentsDrawer from '@/components/super-admin/academic/ViewEnrolledStudentsDrawer';
import CourseDetailDrawer from '@/components/academic-manager/CourseDetailDrawer';
import { useCollege } from '@/context/CollegeContext';
import { fastFetch } from '@/lib/fastCache';

export default function AcademicManagerCoursesPage() {
  const { showSuccess } = useToast();
  const { selectedCollegeId, isOverall, isSchoolMode } = useCollege();
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT'>('ALL');
  const [institutionTypeFilter, setInstitutionTypeFilter] = useState<'ALL' | 'COLLEGE' | 'SCHOOL' | 'RETAIL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [retailMetaByCourse, setRetailMetaByCourse] = useState<
    Record<string, { scheduleFormat?: 'Weekday' | 'Weekend' | 'Both'; retailAccess?: '1st Course Free' | 'Paid' }>
  >({});
  const [draftScheduleFormat, setDraftScheduleFormat] = useState<'Weekday' | 'Weekend' | 'Both'>('Weekday');
  const [draftRetailAccess, setDraftRetailAccess] = useState<'1st Course Free' | 'Paid'>('Paid');
  const [courses, setCourses] = useState<CourseSummary[]>(() => {
    // 0ms instant cached load from sessionStorage
    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem('isml_courses_cache');
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return [];
  });
  const [isLoading, setIsLoading] = useState(() => {
    if (typeof window !== 'undefined') {
      return !sessionStorage.getItem('isml_courses_cache');
    }
    return true;
  });
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editCourse, setEditCourse] = useState<CourseSummary | null>(null);
  const [deleteCourse, setDeleteCourse] = useState<CourseSummary | null>(null);
  const [studentsDrawerCourse, setStudentsDrawerCourse] = useState<CourseSummary | null>(null);
  const [viewCourseDetail, setViewCourseDetail] = useState<CourseSummary | null>(null);

  // Fetch live courses directly from DB API
  const fetchLiveCourses = React.useCallback(() => {
    fetch('/api/portals/courses?includeDrafts=true')
      .then((res) => res.json())
      .then((res) => {
        if (res && res.status === 'success' && Array.isArray(res.data)) {
          const liveCourses: CourseSummary[] = res.data.map((c: any) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            collegeId: c.collegeId || c.tenantId || '',
            collegeName: c.collegeName || c.tenant?.name || '',
            department: c.department || 'Languages & Humanities',
            program: c.program || c.duration || `${c.durationDays || 90} Days Track`,
            semester: 1,
            academicYear: c.academicYear || null,
            duration: c.duration || (c.durationDays ? `${c.durationDays} Days` : '—'),
            durationDays: c.durationDays ? Number(c.durationDays) : null,
            durationType: c.durationType || (c.durationDays === 180 ? '6_MONTHS' : c.durationDays === 365 ? '1_YEAR' : c.durationDays === 90 ? '3_MONTHS' : 'CUSTOM'),
            facultyName: c.facultyName || null,
            substituteTutors: c.substituteTutors || [],
            doubtSupportTutor: c.doubtSupportTutor,
            enrolledStudents: c.enrolledStudents || 0,
            completionRate: c.completionRate || 0,
            courseFee: c.courseFee || 0,
            status: c.status || 'DRAFT',
          }));
          setCourses(liveCourses);
          if (typeof window !== 'undefined') {
            try {
              sessionStorage.setItem('isml_courses_cache', JSON.stringify(liveCourses));
            } catch {}
          }
        }
      })
      .catch((err) => {
        console.warn('Failed to fetch courses:', err);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  React.useEffect(() => {
    fetchLiveCourses();

    const handleRealtime = (e: any) => {
      const type = e?.detail?.type;
      if (type === 'COURSES_UPDATED' || type === 'APPROVAL_REVIEWED' || type === 'APPROVAL_SUBMITTED') {
        console.log('⚡ [Academic Courses] Realtime Event Detected:', type);
        fetchLiveCourses();
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);

    return () => {
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, [fetchLiveCourses]);

  // Filter courses based on selected school/college/retail or overall, deduplicating by id
  const isCourseRetail = React.useCallback((c: CourseSummary) => {
    const anyCourse = c as CourseSummary & { institutionType?: string; isRetail?: boolean };
    return (
      anyCourse.institutionType === 'RETAIL' ||
      anyCourse.isRetail === true ||
      Boolean(c.code && c.code.startsWith('RET')) ||
      Boolean(c.program && c.program.toLowerCase().includes('retail')) ||
      Boolean(c.name && c.name.toLowerCase().includes('retail')) ||
      Boolean(c.collegeName && c.collegeName.toLowerCase().includes('retail'))
    );
  }, []);

  const displayCourses = React.useMemo(() => {
    const map = new Map<string, CourseSummary>();
    courses.forEach((c) => {
      // School vs College vs Retail type check
      const isCourseSchool = (c.code && c.code.startsWith('SCH')) || (c.program && c.program.toLowerCase().includes('school')) || (c.name && c.name.toLowerCase().includes('school'));
      const retail = isCourseRetail(c);

      if (institutionTypeFilter === 'RETAIL') {
        if (!retail) return;
      } else if (institutionTypeFilter === 'SCHOOL') {
        if (!isCourseSchool) return;
      } else if (institutionTypeFilter === 'COLLEGE') {
        if (isCourseSchool || retail) return;
      } else {
        if (isSchoolMode && !isCourseSchool && courses.some(co => (co.code && co.code.startsWith('SCH')) || (co.name && co.name.toLowerCase().includes('school')))) {
          return;
        }
        if (!isSchoolMode && isCourseSchool) {
          return;
        }
      }

      let matches = false;
      if (isOverall || institutionTypeFilter === 'RETAIL') {
        matches = true;
      } else if (!c.collegeId) {
        // Universal/Master courses (no specific tenantId) are available to all colleges
        matches = true;
      } else {
        // Course assigned to a specific college
        matches = c.collegeId === selectedCollegeId;
      }

      if (statusFilter !== 'ALL' && c.status !== statusFilter) {
        return;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesSearch =
          c.name?.toLowerCase().includes(q) ||
          c.code?.toLowerCase().includes(q) ||
          c.department?.toLowerCase().includes(q) ||
          c.facultyName?.toLowerCase().includes(q) ||
          c.collegeName?.toLowerCase().includes(q);
        if (!matchesSearch) return;
      }

      if (matches && !map.has(c.id)) {
        map.set(c.id, c);
      }
    });
    return Array.from(map.values());
  }, [courses, isOverall, selectedCollegeId, isSchoolMode, statusFilter, institutionTypeFilter, isCourseRetail, searchQuery]);

  const handleTogglePublish = (course: CourseSummary) => {
    const nextStatus = course.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    setCourses((prev) =>
      prev.map((c) =>
        c.id === course.id
          ? { ...c, status: nextStatus }
          : c
      )
    );
    showSuccess(`Course "${course.name}" status updated to ${nextStatus}.`);
  };

  const handleCourseCreated = (newCourse: CourseSummary) => {
    if (institutionTypeFilter === 'RETAIL' || isCourseRetail(newCourse)) {
      setRetailMetaByCourse((prev) => ({
        ...prev,
        [newCourse.id]: {
          scheduleFormat: draftScheduleFormat,
          retailAccess: draftRetailAccess,
        },
      }));
    }
    setCourses((prev) => [newCourse, ...prev]);
    fetchLiveCourses();
  };

  const handleCourseUpdated = (updatedCourse: CourseSummary) => {
    if (institutionTypeFilter === 'RETAIL' || isCourseRetail(updatedCourse)) {
      setRetailMetaByCourse((prev) => ({
        ...prev,
        [updatedCourse.id]: {
          scheduleFormat: draftScheduleFormat,
          retailAccess: draftRetailAccess,
        },
      }));
    }
    setCourses((prev) => prev.map((c) => (c.id === updatedCourse.id ? updatedCourse : c)));
  };

  const handleCourseDeleted = () => {
    if (!deleteCourse) return;
    setCourses((prev) => prev.filter((c) => c.id !== deleteCourse.id));
    showSuccess(`Course "${deleteCourse.name}" (${deleteCourse.code}) deleted.`);
    setDeleteCourse(null);
  };

  return (
    <div className="space-y-4 sm:space-y-5 pb-8 font-sans">
      <Breadcrumbs items={[{ label: 'Academic Structure' }, { label: 'Courses' }]} />

      <CollegeFilterBar />

      {/* 1. Clean Hero Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0B2447] via-[#13325C] to-[#19376D] text-white p-4 sm:p-6 shadow-sm border border-[#1E3A8A]/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-white/10 border border-white/15">
                <BookOpen className="w-5 h-5 text-sky-200" />
              </span>
              <span>Courses</span>
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/85">
              Manage course curriculum, faculty allocation, and batch schedules across departments.
            </p>
          </div>

          <button
            onClick={() => {
              setEditCourse(null);
              setIsCreateOpen(true);
            }}
            className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-sky-50 text-[#0B2447] rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Course</span>
          </button>
        </div>
      </div>

      {/* 2. Clean Filter Bar */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Institution Type Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">Type:</span>
            {[
              { id: 'ALL', label: 'All' },
              { id: 'COLLEGE', label: 'College' },
              { id: 'SCHOOL', label: 'School' },
              { id: 'RETAIL', label: 'Retail (Individual)' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInstitutionTypeFilter(tab.id as 'ALL' | 'COLLEGE' | 'SCHOOL' | 'RETAIL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                  institutionTypeFilter === tab.id
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200 shadow-2xs'
                    : 'bg-slate-50/70 text-slate-600 border-slate-200 hover:bg-slate-100/80'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, code, faculty..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-xs bg-slate-50/80 border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-300"
            />
          </div>
        </div>

        {/* Retail (Individual) Schedule & Access Options */}
        {institutionTypeFilter === 'RETAIL' && (
          <div className="flex flex-wrap items-center gap-4 bg-indigo-50/60 border border-indigo-200/80 rounded-xl px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-indigo-900">Schedule Format:</span>
              {(['Weekday', 'Weekend', 'Both'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setDraftScheduleFormat(fmt)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                    draftScheduleFormat === fmt
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-indigo-900">Retail Access:</span>
              {(['1st Course Free', 'Paid'] as const).map((access) => (
                <button
                  key={access}
                  type="button"
                  onClick={() => setDraftRetailAccess(access)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                    draftRetailAccess === access
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {access}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Status Tabs */}
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100">
          {[
            { id: 'ALL', label: 'All Courses' },
            { id: 'PUBLISHED', label: 'Approved / Published' },
            { id: 'DRAFT', label: 'Draft / Pending' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as 'ALL' | 'PUBLISHED' | 'DRAFT')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                statusFilter === tab.id
                  ? 'bg-sky-50 text-[#0B2447] border-sky-200 shadow-2xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Responsive Courses List */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs font-semibold text-slate-500">
          Loading courses...
        </div>
      ) : displayCourses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-1.5">
          <p className="text-sm font-bold text-[#0B2447]">No active courses</p>
          <p className="text-xs text-slate-500">No active courses found for the current campus scope or filter.</p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <th className="py-3 px-4">Course &amp; Code</th>
                    <th className="py-3 px-4">Target / Campus</th>
                    <th className="py-3 px-4">Schedule &amp; Access</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {displayCourses.map((row) => {
                    const meta = retailMetaByCourse[row.id];
                    const retail = isCourseRetail(row);
                    const scheduleFormat = meta?.scheduleFormat || (retail ? 'Weekday' : undefined);
                    const retailAccess = meta?.retailAccess || (retail ? 'Paid' : undefined);
                    return (
                      <tr key={row.id} className="hover:bg-sky-50/30 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            <p className="font-bold text-[#0B2447] text-xs leading-snug line-clamp-1">{row.name}</p>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[10px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                {row.code}
                              </span>
                              <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                                {row.durationDays ? `${row.durationDays} Days` : (row.duration || '90 Days')}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5">
                            <p className="text-xs font-bold text-slate-800 line-clamp-1">
                              {retail ? 'Retail (Individual)' : (row.collegeName || 'Universal / All Campuses')}
                            </p>
                            <p className="text-[11px] text-slate-500 font-medium line-clamp-1">
                              Faculty: {row.facultyName || 'Unassigned'}
                            </p>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {scheduleFormat ? (
                              <span className="text-[10px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md border border-sky-200">
                                {scheduleFormat}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-500">{row.program || 'Standard Track'}</span>
                            )}
                            {retailAccess && (
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                  retailAccess === '1st Course Free'
                                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                    : 'text-amber-700 bg-amber-50 border-amber-200'
                                }`}
                              >
                                {retailAccess}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                row.status === 'PUBLISHED'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : row.status === 'ARCHIVED' || (row.status as string) === 'REJECTED'
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {row.status === 'PUBLISHED' ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  <span>Active</span>
                                </>
                              ) : row.status === 'ARCHIVED' || (row.status as string) === 'REJECTED' ? (
                                <span>Rejected</span>
                              ) : (
                                <span>Draft</span>
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setViewCourseDetail(row)}
                              className="p-2 text-blue-600 hover:text-white bg-blue-50 hover:bg-blue-600 border border-blue-200 hover:border-blue-600 rounded-lg transition-all cursor-pointer"
                              title="View Full Curriculum Specifications"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setEditCourse(row);
                                setIsCreateOpen(true);
                              }}
                              className="p-2 text-slate-700 hover:text-blue-600 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors cursor-pointer"
                              title="Edit Course"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Edge-to-Edge Cards */}
          <div className="md:hidden -mx-4 sm:mx-0 divide-y divide-slate-200 border-y sm:border border-slate-200 bg-white rounded-none sm:rounded-2xl overflow-hidden">
            {displayCourses.map((row) => {
              const meta = retailMetaByCourse[row.id];
              const retail = isCourseRetail(row);
              const scheduleFormat = meta?.scheduleFormat || (retail ? 'Weekday' : undefined);
              const retailAccess = meta?.retailAccess || (retail ? 'Paid' : undefined);
              return (
                <div key={row.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <p className="font-bold text-[#0B2447] text-sm leading-snug">{row.name}</p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                          {row.code}
                        </span>
                        <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                          {row.durationDays ? `${row.durationDays} Days` : (row.duration || '90 Days')}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        row.status === 'PUBLISHED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : row.status === 'ARCHIVED' || (row.status as string) === 'REJECTED'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {row.status === 'PUBLISHED' ? 'Active' : row.status === 'ARCHIVED' || (row.status as string) === 'REJECTED' ? 'Rejected' : 'Draft'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50/80 rounded-xl p-2.5 border border-slate-100">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate font-medium">
                        {retail ? 'Retail (Individual)' : (row.collegeName || 'All Campuses')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CalendarClock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate font-medium">
                        {scheduleFormat || row.program || 'Standard'}
                        {retailAccess ? ` · ${retailAccess}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => setViewCourseDetail(row)}
                      className="flex-1 min-h-[44px] px-3 py-2 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>View Details</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditCourse(row);
                        setIsCreateOpen(true);
                      }}
                      className="flex-1 min-h-[44px] px-3 py-2 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                      <span>Edit Course</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <CreateCourseDrawer
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          setEditCourse(null);
        }}
        onCourseCreated={handleCourseCreated}
        onCourseUpdated={handleCourseUpdated}
        editCourse={editCourse}
      />

      <CourseDetailDrawer
        isOpen={!!viewCourseDetail}
        onClose={() => setViewCourseDetail(null)}
        course={viewCourseDetail}
        onEdit={(crs) => {
          setEditCourse(crs);
          setIsCreateOpen(true);
        }}
      />

      <ViewEnrolledStudentsDrawer
        isOpen={!!studentsDrawerCourse}
        onClose={() => setStudentsDrawerCourse(null)}
        title={studentsDrawerCourse?.name || 'Enrolled Learners'}
        subtitle={`Code: ${studentsDrawerCourse?.code || ''}`}
        students={[]}
      />
    </div>
  );
}
