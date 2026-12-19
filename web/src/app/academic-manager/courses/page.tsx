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
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 font-sans">
      <div className="space-y-3">
        <Breadcrumbs items={[{ label: 'Academic Structure' }, { label: 'Courses' }]} />
        <CollegeFilterBar className="!bg-[#FFFDF5] !border-2 !border-[#0D1B3E] !shadow-[3px_3px_0px_#0D1B3E]" />
      </div>

      {/* 1. Hero Header */}
      <section className="rounded-2xl bg-[#FFFDF5] text-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] border-2 border-[#0D1B3E]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#E0F2FE] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-[#0D1B3E]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight text-[#0D1B3E]">
                Courses
              </h1>
              <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
                Manage course curriculum, faculty allocation, and batch schedules across departments.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditCourse(null);
              setIsCreateOpen(true);
            }}
            className="min-h-[40px] w-full sm:w-auto px-3.5 py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Create New Course</span>
          </button>
        </div>
      </section>

      {/* 2. Filter Bar */}
      <section className="bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-2xl p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Institution Type Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-black text-[#0D1B3E]/70 uppercase tracking-wider mr-1">Type:</span>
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
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer border-2 border-[#0D1B3E] ${
                  institutionTypeFilter === tab.id
                    ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                    : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, code, faculty..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-xs font-semibold bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
          </div>
        </div>

        {/* Retail (Individual) Schedule & Access Options */}
        {institutionTypeFilter === 'RETAIL' && (
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 bg-[#EDE9FE] border-2 border-[#0D1B3E] rounded-xl px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-black text-[#0D1B3E]">Schedule Format:</span>
              {(['Weekday', 'Weekend', 'Both'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setDraftScheduleFormat(fmt)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer border-2 border-[#0D1B3E] ${
                    draftScheduleFormat === fmt
                      ? 'bg-[#0D1B3E] text-[#FFFBEB]'
                      : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-black text-[#0D1B3E]">Retail Access:</span>
              {(['1st Course Free', 'Paid'] as const).map((access) => (
                <button
                  key={access}
                  type="button"
                  onClick={() => setDraftRetailAccess(access)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer border-2 border-[#0D1B3E] ${
                    draftRetailAccess === access
                      ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                      : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  {access}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Status Tabs */}
        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t-2 border-[#0D1B3E]/10">
          {[
            { id: 'ALL', label: 'All Courses' },
            { id: 'PUBLISHED', label: 'Approved / Published' },
            { id: 'DRAFT', label: 'Draft / Pending' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as 'ALL' | 'PUBLISHED' | 'DRAFT')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer border-2 border-[#0D1B3E] ${
                statusFilter === tab.id
                  ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                  : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* 3. Responsive Courses List */}
      {isLoading ? (
        <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl p-8 text-center text-xs font-bold text-[#0D1B3E]/70 shadow-[3px_3px_0px_#0D1B3E]">
          Loading courses...
        </div>
      ) : displayCourses.length === 0 ? (
        <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl p-8 text-center space-y-1.5 shadow-[3px_3px_0px_#0D1B3E]">
          <p className="text-sm font-black text-[#0D1B3E]">No active courses</p>
          <p className="text-xs font-medium text-[#0D1B3E]/70">
            No active courses found for the current campus scope or filter.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <section className="hidden md:block bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl overflow-hidden shadow-[4px_4px_0px_#0D1B3E]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FEF9E7] border-b-2 border-[#0D1B3E] text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]">
                    <th className="py-3 px-4">Course &amp; Code</th>
                    <th className="py-3 px-4">Target / Campus</th>
                    <th className="py-3 px-4">Schedule &amp; Access</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0D1B3E]/15 text-xs bg-[#FFFDF5]">
                  {displayCourses.map((row) => {
                    const meta = retailMetaByCourse[row.id];
                    const retail = isCourseRetail(row);
                    const scheduleFormat = meta?.scheduleFormat || (retail ? 'Weekday' : undefined);
                    const retailAccess = meta?.retailAccess || (retail ? 'Paid' : undefined);
                    return (
                      <tr key={row.id} className="hover:bg-[#FEF9E7]/85 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="space-y-1.5">
                            <p className="font-extrabold text-[#0D1B3E] text-xs sm:text-sm leading-snug line-clamp-1">
                              {row.name}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[10px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                                {row.code}
                              </span>
                              <span className="text-[10px] font-extrabold text-[#0D1B3E] bg-[#EDE9FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                                {row.durationDays ? `${row.durationDays} Days` : (row.duration || '90 Days')}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5">
                            <p className="text-xs font-extrabold text-[#0D1B3E] line-clamp-1">
                              {retail ? 'Retail (Individual)' : (row.collegeName || 'Universal / All Campuses')}
                            </p>
                            <p className="text-[11px] text-[#0D1B3E]/70 font-semibold line-clamp-1">
                              Faculty: {row.facultyName || 'Unassigned'}
                            </p>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {scheduleFormat ? (
                              <span className="text-[10px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                                {scheduleFormat}
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#0D1B3E]/75">
                                {row.program || 'Standard Track'}
                              </span>
                            )}
                            {retailAccess && (
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border border-[#0D1B3E]/40 ${
                                  retailAccess === '1st Course Free'
                                    ? 'text-[#0D1B3E] bg-[#D1FAE5]'
                                    : 'text-[#0D1B3E] bg-[#FEF3C7]'
                                }`}
                              >
                                {retailAccess}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border border-[#0D1B3E] ${
                              row.status === 'PUBLISHED'
                                ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                                : row.status === 'ARCHIVED' || (row.status as string) === 'REJECTED'
                                  ? 'bg-[#FCE7F3] text-[#0D1B3E]'
                                  : 'bg-[#FEF3C7] text-[#0D1B3E]'
                            }`}
                          >
                            {row.status === 'PUBLISHED' ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 text-[#0D1B3E]" />
                                <span>Active</span>
                              </>
                            ) : row.status === 'ARCHIVED' || (row.status as string) === 'REJECTED' ? (
                              <span>Rejected</span>
                            ) : (
                              <span>Draft</span>
                            )}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewCourseDetail(row)}
                              className="min-h-[36px] px-2.5 py-1.5 text-[#0D1B3E] bg-[#E0F2FE] hover:bg-[#BAE6FD] border-2 border-[#0D1B3E] rounded-xl shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold inline-flex items-center gap-1 transition-all cursor-pointer"
                              title="View Full Curriculum Specifications"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditCourse(row);
                                setIsCreateOpen(true);
                              }}
                              className="min-h-[36px] px-2.5 py-1.5 text-[#0D1B3E] bg-[#FEF3C7] hover:bg-[#FDE68A] border-2 border-[#0D1B3E] rounded-xl shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold inline-flex items-center gap-1 transition-all cursor-pointer"
                              title="Edit Course"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Mobile Cards */}
          <div className="md:hidden grid grid-cols-1 gap-3">
            {displayCourses.map((row) => {
              const meta = retailMetaByCourse[row.id];
              const retail = isCourseRetail(row);
              const scheduleFormat = meta?.scheduleFormat || (retail ? 'Weekday' : undefined);
              const retailAccess = meta?.retailAccess || (retail ? 'Paid' : undefined);
              return (
                <article
                  key={row.id}
                  className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 shadow-[3px_3px_0px_#0D1B3E] space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1.5 min-w-0">
                      <p className="font-black text-[#0D1B3E] text-sm leading-snug">{row.name}</p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                          {row.code}
                        </span>
                        <span className="text-[10px] font-extrabold text-[#0D1B3E] bg-[#EDE9FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40">
                          {row.durationDays ? `${row.durationDays} Days` : (row.duration || '90 Days')}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border border-[#0D1B3E] ${
                        row.status === 'PUBLISHED'
                          ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                          : row.status === 'ARCHIVED' || (row.status as string) === 'REJECTED'
                            ? 'bg-[#FCE7F3] text-[#0D1B3E]'
                            : 'bg-[#FEF3C7] text-[#0D1B3E]'
                      }`}
                    >
                      {row.status === 'PUBLISHED'
                        ? 'Active'
                        : row.status === 'ARCHIVED' || (row.status as string) === 'REJECTED'
                          ? 'Rejected'
                          : 'Draft'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-[#0D1B3E]/85 bg-[#FEF9E7] rounded-xl p-2.5 border border-[#0D1B3E]/20">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Building2 className="w-3.5 h-3.5 text-[#0D1B3E]/65 shrink-0" />
                      <span className="truncate">
                        {retail ? 'Retail (Individual)' : (row.collegeName || 'All Campuses')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CalendarClock className="w-3.5 h-3.5 text-[#0D1B3E]/65 shrink-0" />
                      <span className="truncate">
                        {scheduleFormat || row.program || 'Standard'}
                        {retailAccess ? ` · ${retailAccess}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setViewCourseDetail(row)}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-extrabold text-[#0D1B3E] bg-[#E0F2FE] hover:bg-[#BAE6FD] border-2 border-[#0D1B3E] rounded-xl shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditCourse(row);
                        setIsCreateOpen(true);
                      }}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-extrabold text-[#0D1B3E] bg-[#FEF3C7] hover:bg-[#FDE68A] border-2 border-[#0D1B3E] rounded-xl shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit Course</span>
                    </button>
                  </div>
                </article>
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
