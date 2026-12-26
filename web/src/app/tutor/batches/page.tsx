// ============================================================================
// AiYpan LMS — TUTOR: MY BATCHES & ENROLLED STUDENTS (/tutor/batches)
// Step-by-Step Clean & User-Friendly Hierarchy:
// STEP 1: Select Course (French A1, French A2, French B1, French B2) in pastel cards
// STEP 2: View and Select Batches under that specific course
// STEP 3: Click "View Student Roster" to open the Right-Side Slide-Over Drawer
// ============================================================================

"use client";

import React, { useState, useMemo, useEffect, useLayoutEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Layers,
  Users,
  Search,
  BookOpen,
  Calendar,
  Clock,
  CheckCircle2,
  CheckSquare,
  GraduationCap,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  Sparkles,
  Award,
  Video,
  Radio,
  FileText,
  Mail,
  Phone,
  Eye,
  X,
  Filter,
  TrendingUp,
  AlertCircle,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import FacultyRoleSwitcherBar from '@/components/tutor/FacultyRoleSwitcherBar';
import { useTutor } from '@/context/TutorContext';
import { fastFetch } from '@/lib/fastCache';

export interface BatchStudent {
  id: string;
  name: string;
  rollNo: string;
  email: string;
  mobile: string;
  avatarUrl: string;
  collegeName: string;
  attendancePercentage: number;
  cefrLevel: string;
  lsrwStatus: {
    listening: number;
    speaking: number;
    reading: number;
    writing: number;
  };
  assessmentsCompleted: number;
  doubtsRaised: number;
  gradeStatus: 'EXCELLENT' | 'GOOD' | 'NEEDS_ATTENTION';
}

interface BatchCardItem {
  id: string;
  batchId: string;
  batchName: string;
  sectionCode: string;
  schedule: string;
  dutyRole: string;
  dutyBadgeColor: string;
  studentsCount: number;
  students: BatchStudent[];
}

interface CoursePortfolioItem {
  id: string;
  code: string;
  levelBadge: string;
  name: string;
  cefrTrack: string;
  pastelBg: string;
  pastelBorder: string;
  accentColor: string;
  iconBg: string;
  batches: BatchCardItem[];
}

const PASTEL_STYLES = [
  { pastelBg: 'bg-emerald-50/70', pastelBorder: 'border-emerald-200', accentColor: 'text-emerald-700', iconBg: 'bg-emerald-100 text-emerald-800' },
  { pastelBg: 'bg-blue-50/70', pastelBorder: 'border-blue-200', accentColor: 'text-blue-700', iconBg: 'bg-blue-100 text-blue-800' },
  { pastelBg: 'bg-indigo-50/70', pastelBorder: 'border-indigo-200', accentColor: 'text-indigo-700', iconBg: 'bg-indigo-100 text-indigo-800' },
  { pastelBg: 'bg-purple-50/70', pastelBorder: 'border-purple-200', accentColor: 'text-purple-700', iconBg: 'bg-purple-100 text-purple-800' },
];

export default function TutorBatchesPage() {
  const { currentFaculty, myAllocations } = useTutor();
  const [coursesPortfolio, setCoursesPortfolio] = useState<CoursePortfolioItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem('isml_tutor_batches_cache') || localStorage.getItem('isml_tutor_batches_cache');
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return [];
  });
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const cached = sessionStorage.getItem('isml_tutor_batches_cache') || localStorage.getItem('isml_tutor_batches_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCoursesPortfolio(parsed);
          setSelectedCourseId((prev) => prev || parsed[0].id);
          setIsLoading(false);
        }
      }
    } catch {}
  }, []);

  // Fetch live courses and batches dynamically, filtered by tutor's allocations with 0ms fast cache
  useEffect(() => {
    let isCancelled = false;

    async function loadPortfolio() {
      try {
        let rawCourses: any[] = [];
        let rawBatches: any[] = [];
        let rawStudents: any[] = [];

        await Promise.all([
          fastFetch('/api/portals/courses', (cJson) => {
            if (cJson?.data) rawCourses = cJson.data;
          }),
          fastFetch('/api/portals/batches', (bJson) => {
            if (bJson?.data) rawBatches = bJson.data;
          }),
          fastFetch('/api/portals/students?limit=500', (sJson) => {
            if (sJson?.data) rawStudents = sJson.data;
          }),
        ]);

        if (isCancelled) return;

        // If tutor has specific allocations, restrict strictly to their allocated courses
        const allocatedCourseIds = new Set(myAllocations.map((a) => a.courseId).filter(Boolean));
        const allocatedCourseNames = new Set(myAllocations.map((a) => a.courseName?.toLowerCase()).filter(Boolean));
        const allocatedSubjectCodes = new Set(myAllocations.map((a) => a.subjectCode?.toLowerCase()).filter(Boolean));
        const allocatedBatchIds = new Set(myAllocations.map((a) => a.batchId).filter(Boolean));
        const allocatedBatchNames = new Set(myAllocations.map((a) => a.batchName?.toLowerCase()).filter(Boolean));

        let assignedCourses = rawCourses.filter((c: any) => {
          if (myAllocations.length === 0) return true;
          return (
            allocatedCourseIds.has(c.id) ||
            allocatedCourseNames.has(c.name?.toLowerCase()) ||
            allocatedSubjectCodes.has(c.code?.toLowerCase())
          );
        });

        // Fallback: if rawCourses is empty (e.g. cross-campus course) but rawBatches has assigned batches, derive course entries from rawBatches
        if (assignedCourses.length === 0 && rawBatches.length > 0) {
          const derivedMap = new Map<string, any>();
          rawBatches.forEach((b: any) => {
            const cId = b.programId || (Array.isArray(b.courseIds) && b.courseIds[0]) || b.id;
            const cName = b.programName || (Array.isArray(b.courseNames) && b.courseNames[0]) || b.name || 'Assigned Course';
            if (!derivedMap.has(cId)) {
              derivedMap.set(cId, {
                id: cId,
                code: b.code || 'COURSE',
                name: cName,
                department: b.department || 'Language Department',
                duration: b.duration || 'Active Track',
              });
            }
          });
          assignedCourses = Array.from(derivedMap.values());
        }

        const portfolio: CoursePortfolioItem[] = assignedCourses.map((c: any, idx: number) => {
          const style = PASTEL_STYLES[idx % PASTEL_STYLES.length];
          const courseBatches = rawBatches
            .filter((b: any) => {
              const matchesCourse =
                b.programId === c.id ||
                b.courseIds?.includes(c.id) ||
                (b.programName && c.name && b.programName.toLowerCase() === c.name.toLowerCase()) ||
                (b.code && c.code && b.code.toLowerCase().includes(c.code.toLowerCase()));
              const matchesAllocation =
                myAllocations.length === 0 ||
                allocatedBatchIds.has(b.id) ||
                allocatedBatchNames.has(b.name?.toLowerCase());
              return matchesCourse || matchesAllocation;
            })
            .map((b: any, bIdx: number) => {
              const matchedAlloc = myAllocations.find(
                (a) => a.batchId === b.id || a.batchName?.toLowerCase() === b.name?.toLowerCase()
              );
              const dutyRole =
                String(matchedAlloc?.tutorRole || '').toUpperCase() === 'MODERATOR' || b.isModerator
                  ? 'Moderator'
                  : matchedAlloc?.tutorRole === 'LEAD_TRAINER'
                  ? 'Main'
                  : matchedAlloc?.tutorRole === 'SUBSTITUTE_TUTOR'
                  ? 'Substitute Standby'
                  : matchedAlloc?.tutorRole === 'DOUBT_SOLVING_TUTOR'
                  ? 'Doubt Clearing Faculty'
                  : 'Main';

              const schedule = b.batchTiming || matchedAlloc?.scheduleSlots?.[0] || '07:30 PM – 11:00 PM';

              // Filter students strictly belonging to this batch's institution (e.g. The American College)
              const batchInstitutionId = b.institutionId || '521323cd-00da-49a6-98ed-6b7918d181b4';
              // Prefer enrolledStudentsList directly from /api/portals/batches (covers retail + multi-batch students)
              const directEnrolled: any[] = Array.isArray(b.enrolledStudentsList) ? b.enrolledStudentsList : [];
              const collegeStudents =
                directEnrolled.length > 0
                  ? directEnrolled.map((es: any) => {
                      const matchedRaw = (rawStudents || []).find(
                        (std: any) => std.id === es.id || std.userId === es.id || std.studentProfileId === es.id,
                      );
                      return matchedRaw ? { ...es, ...matchedRaw, id: es.id } : es;
                    })
                  : (rawStudents || []).filter((std: any) => {
                      if (Array.isArray(b.studentIds) && (b.studentIds.includes(std.id) || b.studentIds.includes(std.userId) || b.studentIds.includes(std.studentProfileId))) {
                        return true;
                      }
                      if (std.batchId && b.id && std.batchId === b.id) {
                        return true;
                      }
                      if (std.batchName && b.name) {
                        return std.batchName.toLowerCase().includes(b.name.toLowerCase());
                      }
                      const tenantId = std.collegeId || std.tenantId || std.institutionId;
                      return tenantId === batchInstitutionId;
                    });

              // Map strictly live DB students for this batch (zero hardcoded mock values)
              const batchStudents: BatchStudent[] = collegeStudents.map((std: any, sIdx: number) => ({
                id: std.id || std.studentId || `std-${sIdx + 1}`,
                name: std.name || 'Student',
                rollNo: std.studentId || std.rollNo || '—',
                email: std.email || '—',
                mobile: std.phone || std.mobile || '—',
                avatarUrl: '',
                collegeName: std.tenantName || std.collegeName || '—',
                attendancePercentage: typeof std.attendancePercentage === 'number' ? std.attendancePercentage : 0,
                cefrLevel: std.currentLevel || std.cefrLevel || 'A1',
                lsrwStatus: std.lsrwStatus || {
                  listening: 0,
                  speaking: 0,
                  reading: 0,
                  writing: 0,
                },
                assessmentsCompleted: typeof std.assessmentsCompleted === 'number' ? std.assessmentsCompleted : 0,
                doubtsRaised: typeof std.doubtsRaised === 'number' ? std.doubtsRaised : 0,
                gradeStatus:
                  (std.attendancePercentage ?? 0) >= 85
                    ? 'EXCELLENT'
                    : (std.attendancePercentage ?? 0) >= 70
                    ? 'GOOD'
                    : 'NEEDS_ATTENTION',
              }));

              return {
                id: b.id,
                batchId: b.id,
                batchName: b.name,
                sectionCode: `SEC-${String.fromCharCode(65 + bIdx)}`,
                schedule,
                dutyRole,
                dutyBadgeColor: 'bg-blue-50 text-[#0052CC] border-blue-200',
                studentsCount: batchStudents.length,
                students: batchStudents,
              };
            });

          return {
            id: c.id,
            code: c.code || `CRS-${idx + 1}`,
            levelBadge: c.program || 'Certificate',
            name: c.name,
            cefrTrack: `${c.department || 'Languages'} • ${c.duration || '90 Days'}`,
            ...style,
            batches: courseBatches,
          };
        });

        if (!isCancelled) {
          setCoursesPortfolio(portfolio);
          try {
            const serialized = JSON.stringify(portfolio);
            sessionStorage.setItem('isml_tutor_batches_cache', serialized);
            localStorage.setItem('isml_tutor_batches_cache', serialized);
          } catch {}
          if (portfolio.length > 0) {
            setSelectedCourseId((prev) => prev || portfolio[0].id);
          }
        }
      } catch (e) {
        console.error('Failed to load tutor portfolio:', e);
      } finally {
        if (!isCancelled) setIsLoading(false);
      }
    }

    loadPortfolio();
    return () => {
      isCancelled = true;
    };
  }, [myAllocations]);

  // Right-Side Drawer State (Student Roster)
  const [activeBatchDrawer, setActiveBatchDrawer] = useState<{
    batchId: string;
    batchName: string;
    courseName: string;
    roleName: string;
    students: BatchStudent[];
  } | null>(null);

  // Student inspection inside right side drawer
  const [inspectStudent, setInspectStudent] = useState<BatchStudent | null>(null);

  // Active selected Course
  const activeCourse = useMemo(() => {
    return coursesPortfolio.find((c) => c.id === selectedCourseId) || coursesPortfolio[0] || {
      id: 'crs-none',
      code: 'COURSE',
      levelBadge: 'CEFR',
      name: 'No Active Teaching Cohorts',
      cefrTrack: 'Pedagogy Track',
      pastelBg: 'bg-slate-50',
      pastelBorder: 'border-slate-200',
      accentColor: 'text-slate-600',
      iconBg: 'bg-slate-100 text-slate-600',
      batches: []
    };
  }, [coursesPortfolio, selectedCourseId]);

  // Batches under the active course
  const currentBatches = activeCourse.batches;

  // Filtered Batches
  const filteredBatches = useMemo(() => {
    if (!searchQuery) return currentBatches;
    const q = searchQuery.toLowerCase();
    return currentBatches.filter(
      (b) =>
        b.batchName.toLowerCase().includes(q) ||
        b.dutyRole.toLowerCase().includes(q) ||
        b.sectionCode.toLowerCase().includes(q)
    );
  }, [currentBatches, searchQuery]);

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-[#FFFBEB] text-[#0D1B3E] px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:p-8 font-sans relative overflow-x-hidden">
      <div className="max-w-7xl mx-auto space-y-5">

      {/* ─── Page Header Title ─── */}
      <div className="bg-[#FFFDF5] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-black text-[#0D1B3E] tracking-tight">
            My Assigned Cohorts &amp; Student Directory
          </h1>
          <p className="text-xs text-[#0D1B3E]/70 mt-0.5 font-medium">
            Select your language course and explore allocated cohorts, student rosters, and performance dossiers.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isLoading && coursesPortfolio.length === 0 ? (
            <span className="px-3 py-1.5 bg-[#FFFBEB] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold animate-pulse">
              Loading Cohorts...
            </span>
          ) : (
            <span className="px-3 py-1.5 bg-[#FFFBEB] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold">
              {coursesPortfolio.reduce((acc, c) => acc + (c.batches?.length ?? 0), 0)} Active Teaching Cohorts
            </span>
          )}
        </div>
      </div>

      {/* ─── STEP 1: SELECT COURSE ─── */}
      {isLoading && coursesPortfolio.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-5 shadow-[3px_3px_0px_#0D1B3E] animate-pulse space-y-3">
              <div className="h-4 w-24 bg-[#0D1B3E]/15 rounded" />
              <div className="h-5 w-3/4 bg-[#0D1B3E]/20 rounded" />
              <div className="h-3 w-1/2 bg-[#0D1B3E]/10 rounded" />
            </div>
          ))}
        </div>
      ) : coursesPortfolio.length === 0 ? (
        <div className="p-6 sm:p-8 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] text-center space-y-3 shadow-[3px_3px_0px_#0D1B3E]">
          <div className="w-12 h-12 rounded-full bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] mx-auto flex items-center justify-center font-bold">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-black text-[#0D1B3E]">
              {isLoading ? 'Loading Assigned Teaching Cohorts...' : 'No Course Allocations Assigned Yet'}
            </h3>
            <p className="text-xs text-[#0D1B3E]/70 mt-1 max-w-md mx-auto font-medium">
              {isLoading
                ? 'Fetching your official assigned courses and cohorts from the Academic Manager...'
                : 'You have not been assigned to any course or cohort batch yet. Please contact the Academic Manager to allocate your teaching workload.'}
            </p>
          </div>
          {!isLoading && (
            <Link
              href="/tutor/dashboard"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs sm:px-4 sm:py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold rounded-xl transition-all shadow-[2px_2px_0px_#0D1B3E]"
            >
              <span>Back to Dashboard</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-black flex items-center justify-center">
                1
              </span>
              <h2 className="text-sm font-black text-[#0D1B3E] uppercase tracking-wider">
                Select Language Course
              </h2>
            </div>
            <span className="text-xs text-[#0D1B3E]/70 font-semibold">
              Click course card to reveal assigned batches
            </span>
          </div>

          {/* Dynamic Course Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {coursesPortfolio.map((crs) => {
              const isSelected = selectedCourseId === crs.id;
              const totalCourseStudents = (crs.batches ?? []).reduce((acc, b) => acc + (b.studentsCount ?? 0), 0);

              return (
                <button
                  key={crs.id}
                  onClick={() => setSelectedCourseId(crs.id)}
                  className={`p-4 rounded-2xl border-2 border-[#0D1B3E] text-left transition-all cursor-pointer flex flex-col justify-between space-y-3 relative overflow-hidden shadow-[3px_3px_0px_#0D1B3E] ${
                    isSelected
                      ? 'bg-[#FEF3C7]'
                      : 'bg-[#FFFDF5] hover:bg-[#FFFBEB]'
                  }`}
                >
                  {/* Active selection ribbon */}
                  {isSelected && (
                    <div className="absolute top-0 right-0 w-8 h-8 flex items-center justify-center">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#0D1B3E]"></span>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E]">
                        {crs.code}
                      </span>
                      <span className="text-[10px] font-extrabold text-[#0D1B3E]/70">
                        {crs.levelBadge}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xs font-black leading-snug text-[#0D1B3E]">
                        {crs.name}
                      </h3>
                      <p className="text-[11px] text-[#0D1B3E]/70 font-medium mt-0.5">
                        {crs.cefrTrack}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t-2 border-[#0D1B3E]/15 flex items-center justify-between text-[11px] font-bold">
                    <span className="text-[#0D1B3E]/80">
                      {crs.batches?.length ?? 0} {(crs.batches?.length ?? 0) === 1 ? 'Cohort' : 'Cohorts'}
                    </span>
                    <span className="text-[#0D1B3E] font-black">
                      {totalCourseStudents} Learners
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── STEP 2: ASSIGNED BATCHES UNDER SELECTED COURSE ─── */}
      {coursesPortfolio.length > 0 && (
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#FFFDF5] p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-6 h-6 rounded-full bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-black flex items-center justify-center shrink-0">
              2
            </span>
            <h2 className="text-xs sm:text-sm font-black text-[#0D1B3E] uppercase tracking-wider">
              Assigned Batches for <span className="underline decoration-[#F59E0B] decoration-2">{activeCourse.code}: {activeCourse.name}</span>
            </h2>
          </div>

          {/* Search within course batches */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#0D1B3E]/60 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search batch or section..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FFFBEB] border-2 border-[#0D1B3E] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B] text-[#0D1B3E] font-semibold placeholder:text-[#0D1B3E]/50"
            />
          </div>
        </div>

        {/* Moderators List Section */}
        {(() => {
          const moderatorBatches = coursesPortfolio.flatMap((c: any) =>
            (c.batches ?? [])
              .filter((b: any) => b.dutyRole === 'Moderator')
              .map((b: any) => ({ ...b, courseName: c.name, courseCode: c.code }))
          );
          return (
            <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#0D1B3E]">
                  Moderators List
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E]">
                  {moderatorBatches.length} Assigned
                </span>
              </div>
              {moderatorBatches.length === 0 ? (
                <p className="text-xs text-[#0D1B3E]/65 font-semibold">
                  You are not assigned anything
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {moderatorBatches.map((mb: any) => (
                    <div
                      key={mb.id}
                      className="px-3.5 py-2.5 rounded-xl bg-[#FFFBEB] border-2 border-[#0D1B3E] text-xs shadow-[2px_2px_0px_#0D1B3E]"
                    >
                      <div className="font-extrabold text-[#0D1B3E]">{mb.courseName}</div>
                      <div className="text-[11px] text-[#0D1B3E]/75 font-semibold mt-0.5">
                        {mb.batchName} • {mb.schedule}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* Moderator Status Banner */}
        {(() => {
          const isModeratorInCourse = (filteredBatches ?? []).some((b) => b.dutyRole === 'Moderator');
          return (
            <div
              className={`px-4 py-3 rounded-xl border-2 border-[#0D1B3E] text-xs font-bold flex items-center gap-2 shadow-[2px_2px_0px_#0D1B3E] ${
                isModeratorInCourse
                  ? 'bg-[#FEF3C7] text-[#0D1B3E]'
                  : 'bg-[#FFFDF5] text-[#0D1B3E]/80'
              }`}
            >
              <span>
                {isModeratorInCourse
                  ? 'You are a moderator for this course'
                  : 'You are not assigned as a moderator in any of the courses'}
              </span>
            </div>
          );
        })()}

        {/* Batches Table under this Course */}
        <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden w-full">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FFFBEB] border-b-2 border-[#0D1B3E] text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]">
                  <th className="px-4 py-3.5">Batch &amp; Course</th>
                  <th className="px-4 py-3.5">Schedule</th>
                  <th className="px-4 py-3.5">Your Role</th>
                  <th className="px-4 py-3.5">Moderator</th>
                  <th className="px-4 py-3.5">Students</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#0D1B3E]/10 text-xs">
                {(filteredBatches ?? []).map((b) => {
                  const isCurrentlyInspecting = activeBatchDrawer?.batchId === b.batchId;
                  const isMod = b.dutyRole === 'Moderator';
                  return (
                    <tr key={b.id} className={`transition-colors ${isCurrentlyInspecting ? 'bg-[#FEF3C7]/60' : 'hover:bg-[#FFFBEB]'}`}>
                      <td className="px-4 py-3.5">
                        <div className="font-extrabold text-[#0D1B3E]">{b.batchName}</div>
                        <div className="text-[11px] text-[#0D1B3E]/65 font-medium mt-0.5">{activeCourse.name}</div>
                      </td>
                      <td className="px-4 py-3.5 text-[#0D1B3E]/80 font-medium">{b.schedule}</td>
                      <td className="px-4 py-3.5"><span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold border-2 border-[#0D1B3E] bg-[#FFFBEB] text-[#0D1B3E]">{b.dutyRole}</span></td>
                      <td className="px-4 py-3.5"><span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border-2 border-[#0D1B3E] ${isMod ? 'bg-[#FEF3C7] text-[#0D1B3E]' : 'bg-[#FFFDF5] text-[#0D1B3E]/60'}`}>{isMod ? 'Moderator' : 'Not Moderator'}</span></td>
                      <td className="px-4 py-3.5 font-black text-[#0D1B3E]">{b.studentsCount}</td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          <button onClick={() => setActiveBatchDrawer({ batchId: b.batchId, batchName: b.batchName, courseName: activeCourse.name, roleName: b.dutyRole, students: b.students })} className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl font-bold shadow-[2px_2px_0px_#0D1B3E] transition-colors cursor-pointer">View Students</button>
                          <Link href="/tutor/attendance" className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl font-bold shadow-[2px_2px_0px_#0D1B3E] transition-colors">Attendance</Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}

      {/* ─── 4. PROFESSIONAL RIGHT-SIDE SLIDE-OVER DRAWER ─── */}
      {activeBatchDrawer && (
        <div className="fixed inset-0 z-50 bg-[#0D1B3E]/40 backdrop-blur-xs flex items-center justify-end p-0 font-sans animate-in fade-in duration-200">
          <div className="bg-[#FFFDF5] w-full max-w-2xl h-full shadow-2xl border-l-2 border-[#0D1B3E] flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-200">
            {/* Drawer Top Navigation & Header */}
            <div className="p-4 sm:p-5 bg-[#FFFBEB] border-b-2 border-[#0D1B3E] text-[#0D1B3E] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] uppercase tracking-wider">
                    {activeBatchDrawer.roleName}
                  </span>
                  <span className="text-xs font-bold text-[#0D1B3E]/70">Cohort Roster Drawer</span>
                </div>
                <h2 className="text-base sm:text-lg font-black text-[#0D1B3E] mt-1 truncate">
                  {activeBatchDrawer.batchName}
                </h2>
                <p className="text-xs font-semibold text-[#0D1B3E]/75 truncate">{activeBatchDrawer.courseName}</p>
              </div>

              <button
                onClick={() => {
                  setActiveBatchDrawer(null);
                  setInspectStudent(null);
                }}
                className="p-2 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-colors cursor-pointer shrink-0"
                title="Close Drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Main Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {inspectStudent ? (
                /* Sub-view: Detailed Student Performance Inspection */
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-3 border-b-2 border-[#0D1B3E]/15">
                    <button
                      onClick={() => setInspectStudent(null)}
                      className="px-3 py-1.5 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold shadow-[2px_2px_0px_#0D1B3E] transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Back to Student Roster</span>
                    </button>
                    <span className="px-2.5 py-1 rounded-lg bg-[#FEF3C7] border border-[#0D1B3E] text-[11px] font-black text-[#0D1B3E]">
                      Individual Student Dossier
                    </span>
                  </div>

                  {/* Student Header Card */}
                  <div className="p-4 bg-[#FEF3C7]/60 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-[#0D1B3E] text-[#F59E0B] border-2 border-[#0D1B3E] font-black text-base flex items-center justify-center shrink-0">
                      {(inspectStudent.name || 'S').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-[#0D1B3E] truncate">{inspectStudent.name}</h3>
                      <p className="text-xs text-[#0D1B3E]/80 font-mono font-bold">{inspectStudent.rollNo}</p>
                      <p className="text-[11px] text-[#0D1B3E]/65 font-semibold mt-0.5 truncate">{inspectStudent.collegeName}</p>
                    </div>
                  </div>

                  {/* Contact & Attendance */}
                  <div className="p-3.5 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-bold">Verified Email:</span>
                      <span className="font-extrabold text-[#0D1B3E] truncate">{inspectStudent.email}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-bold">Mobile:</span>
                      <span className="font-extrabold text-[#0D1B3E]">{inspectStudent.mobile}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-bold">Current CEFR Level:</span>
                      <span className="px-2 py-0.5 rounded-md border border-[#0D1B3E] text-[10px] font-black bg-[#E0F2FE] text-[#0D1B3E]">
                        {inspectStudent.cefrLevel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#0D1B3E]/15">
                      <span className="text-[#0D1B3E]/70 font-bold">Live Attendance:</span>
                      <span className="px-2 py-0.5 rounded-md border border-[#0D1B3E] bg-[#D1FAE5] font-black text-[#0D1B3E] text-xs">
                        {inspectStudent.attendancePercentage}%
                      </span>
                    </div>
                  </div>

                  {/* CEFR LSRW Competency Scores */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#0D1B3E]">
                      LSRW Competency Matrix
                    </h4>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="p-3 bg-[#E0F2FE] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                        <span className="text-[10px] font-black text-[#0D1B3E]">🎧 LISTENING</span>
                        <div className="text-base font-black text-[#0D1B3E] mt-0.5">
                          {inspectStudent.lsrwStatus.listening}/100
                        </div>
                      </div>
                      <div className="p-3 bg-[#EDE9FE] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                        <span className="text-[10px] font-black text-[#0D1B3E]">🗣️ SPEAKING</span>
                        <div className="text-base font-black text-[#0D1B3E] mt-0.5">
                          {inspectStudent.lsrwStatus.speaking}/100
                        </div>
                      </div>
                      <div className="p-3 bg-[#FEF3C7] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                        <span className="text-[10px] font-black text-[#0D1B3E]">📖 READING</span>
                        <div className="text-base font-black text-[#0D1B3E] mt-0.5">
                          {inspectStudent.lsrwStatus.reading}/100
                        </div>
                      </div>
                      <div className="p-3 bg-[#D1FAE5] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                        <span className="text-[10px] font-black text-[#0D1B3E]">✍️ WRITING</span>
                        <div className="text-base font-black text-[#0D1B3E] mt-0.5">
                          {inspectStudent.lsrwStatus.writing}/100
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Assessment Performance */}
                  <div className="p-3.5 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[#0D1B3E]/70 font-bold text-[11px] block">Tests Completed</span>
                      <span className="font-black text-[#0D1B3E] text-sm">
                        {inspectStudent.assessmentsCompleted} / 12 Submissions
                      </span>
                    </div>
                    <div>
                      <span className="text-[#0D1B3E]/70 font-bold text-[11px] block">Doubts Asked</span>
                      <span className="font-black text-[#0D1B3E] text-sm">
                        {inspectStudent.doubtsRaised} Q&A Tickets
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* Primary View: Full Cohort Student Directory */
                <div className="space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                      Enrolled Students ({activeBatchDrawer.students.length} Learners)
                    </span>
                    <span className="text-[11px] font-bold text-[#0052CC]">
                      Batch Roster
                    </span>
                  </div>

                  {activeBatchDrawer.students.length === 0 ? (
                    <div className="p-8 bg-slate-50 rounded-2xl border border-slate-200 text-center space-y-2.5 my-4">
                      <div className="w-10 h-10 rounded-full bg-blue-100 text-[#0052CC] mx-auto flex items-center justify-center font-bold">
                        <Users className="w-5 h-5" />
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-800">No Enrolled Students In This Cohort</h4>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        Learners have not yet been enrolled into this batch cohort. Once students are admitted and enrolled by the Academic Manager or College Admin, their live dossiers and attendance records will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activeBatchDrawer.students.map((st) => (
                        <div
                          key={st.id}
                          className="p-3.5 rounded-xl border-2 border-[#0D1B3E] hover:bg-[#FFFBEB] transition-all flex items-center justify-between gap-3 bg-[#FFFDF5] shadow-[2px_2px_0px_#0D1B3E]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] font-black text-xs flex items-center justify-center shrink-0">
                              {(st.name || 'S').charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <h4 className="text-xs font-extrabold text-[#0D1B3E] truncate">{st.name}</h4>
                              <p className="text-[11px] font-mono text-[#0D1B3E]/70">{st.rollNo}</p>
                              <div className="flex items-center gap-2 mt-1">
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]">
                                  {st.cefrLevel}
                                </span>
                                <span className="text-[11px] font-extrabold text-emerald-700">
                                  {st.attendancePercentage}% Att.
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => setInspectStudent(st)}
                              className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1 shadow-[2px_2px_0px_#0D1B3E]"
                            >
                              <span>Inspect</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Drawer Bottom Controls */}
            <div className="p-4 bg-[#FFFBEB] border-t-2 border-[#0D1B3E] flex items-center justify-between text-xs shrink-0">
              <span className="text-[#0D1B3E]/75 font-bold">
                Official Roster • {activeBatchDrawer.students.length} Learners
              </span>
              <button
                onClick={() => {
                  setActiveBatchDrawer(null);
                  setInspectStudent(null);
                }}
                className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl font-bold cursor-pointer transition-colors"
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
