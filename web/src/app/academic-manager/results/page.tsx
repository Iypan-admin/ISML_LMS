"use client";

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Search,
  Users,
  TrendingUp,
  CheckCircle2,
  CalendarCheck2,
  BookOpenCheck,
  Eye,
  ArrowLeft,
  Clock,
  FileText,
  Volume2,
  ExternalLink,
  Building2,
  Mic,
  Headphones,
  BookOpen,
  PenTool,
  Filter,
} from 'lucide-react';
import { useCollege } from '@/context/CollegeContext';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';

interface BatchItem {
  id: string;
  name: string;
  code?: string;
  courseName?: string;
  programName?: string;
  institutionId?: string;
  tenantId?: string;
  collegeId?: string;
}

interface StudentItem {
  id: string;
  name: string;
  email?: string;
  rollNo?: string;
  batchId?: string;
  batchName?: string;
  courseName?: string;
  programName?: string;
  institutionName?: string;
  collegeName?: string;
  tenantId?: string;
  collegeId?: string;
  institutionId?: string;
  averageScore?: number;
  overallProgress?: number;
  overallAttendance?: number;
  status?: string;
}

interface AttendanceRecord {
  id?: string;
  studentId?: string;
  studentName?: string;
  studentEmail?: string;
  batchId?: string;
  batchName?: string;
  sessionTitle?: string;
  topic?: string;
  date?: string;
  status?: string;
  present?: boolean;
  durationMinutes?: number;
  stayDuration?: number;
  stayMinutes?: number;
  tenantId?: string;
  collegeId?: string;
}

interface AssignmentRecord {
  id: string;
  title?: string;
  studentId?: string;
  studentEmail?: string;
  batchId?: string;
  batchName?: string;
  courseName?: string;
  skill?: string;
  lrwSkill?: string;
  category?: string;
  status?: string;
  submitted?: boolean;
  completed?: boolean;
  score?: number;
  maxScore?: number;
  feedback?: string;
  tutorFeedback?: string;
  audioUrl?: string;
  fileUrl?: string;
  submissionUrl?: string;
  attachmentUrl?: string;
  tenantId?: string;
  collegeId?: string;
}

interface AssessmentRecord {
  id: string;
  title?: string;
  studentId?: string;
  studentEmail?: string;
  batchId?: string;
  batchName?: string;
  courseName?: string;
  assessmentType?: string;
  lrwSkill?: string;
  status?: string;
  score?: number;
  totalMarks?: number;
  passingMarks?: number;
  resultStatus?: string;
  feedback?: string;
  tutorFeedback?: string;
  assignedTutorName?: string;
  scheduledDate?: string;
  tenantId?: string;
  collegeId?: string;
}

function extractArray<T>(json: unknown): T[] {
  if (Array.isArray(json)) return json as T[];
  if (json && typeof json === 'object' && Array.isArray((json as { data?: unknown }).data)) {
    return (json as { data: T[] }).data;
  }
  return [];
}

function normalizeSkill(raw?: string): 'LISTENING' | 'SPEAKING' | 'READING' | 'WRITING' | 'OTHER' {
  const s = (raw || '').toUpperCase();
  if (s.includes('LISTEN')) return 'LISTENING';
  if (s.includes('SPEAK') || s.includes('VIVA')) return 'SPEAKING';
  if (s.includes('READ')) return 'READING';
  if (s.includes('WRIT')) return 'WRITING';
  return 'OTHER';
}

export default function AcademicManagerResultsPage() {
  const { selectedCollegeId, isOverall, selectedCollege, labels } = useCollege();

  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);

  const PAGE_SIZE = 10;
  const [selectedBatch, setSelectedBatch] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [inspectStudent, setInspectStudent] = useState<StudentItem | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'attendance' | 'lsrw' | 'assessments'>('overview');

  useEffect(() => {
    let active = true;
    setLoading(true);

    const fetchOpts: RequestInit = { credentials: 'include', cache: 'no-store' };

    Promise.all([
      fetch('/api/portals/students?limit=500', fetchOpts).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('/api/portals/attendance', fetchOpts).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('/api/portals/assessments', fetchOpts).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('/api/portals/assignments', fetchOpts).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('/api/portals/batches', fetchOpts).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ])
      .then(([sJson, attJson, asmtJson, asgnJson, bJson]) => {
        if (!active) return;
        const rawStudents = extractArray<any>(sJson);
        const rawBatches = extractArray<any>(bJson);
        const resolvedStudents: StudentItem[] = rawStudents.map((s) => {
          const matchedBatch = rawBatches.find(
            (b) =>
              b.id === s.batchId ||
              (Array.isArray(b.enrollments) &&
                b.enrollments.some((e: any) => e.studentUserId === s.id))
          );
          const batchName =
            s.batchName ||
            s.batch?.name ||
            s.enrollments?.[0]?.batch?.name ||
            matchedBatch?.name ||
            undefined;
          const courseName =
            s.courseName ||
            s.course?.name ||
            s.batch?.course?.name ||
            s.enrollments?.[0]?.batch?.course?.name ||
            matchedBatch?.course?.name ||
            matchedBatch?.courseName ||
            undefined;
          return {
            ...s,
            batchName,
            courseName,
          };
        });
        setStudents(resolvedStudents);
        setAttendance(extractArray<AttendanceRecord>(attJson));
        setAssessments(extractArray<AssessmentRecord>(asmtJson));
        setAssignments(extractArray<AssignmentRecord>(asgnJson));
        setBatches(rawBatches);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Compute per-student analytics from real DB records
  const studentMetricsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        presentCount: number;
        absentCount: number;
        attendancePct: number;
        attendanceRecords: AttendanceRecord[];
        lsrwCompleted: number;
        lsrwTotal: number;
        lsrwPct: number;
        studentAssignments: AssignmentRecord[];
        studentAssessments: AssessmentRecord[];
        avgScore: number;
      }
    >();

    for (const s of students) {
      const sAtt = attendance.filter(
        (a) =>
          a.studentId === s.id ||
          (s.email && a.studentEmail && a.studentEmail.toLowerCase() === s.email.toLowerCase())
      );

      let presentCount = 0;
      let absentCount = 0;
      for (const a of sAtt) {
        const st = (a.status || '').toUpperCase();
        if (a.present === true || st === 'PRESENT' || st === 'P') {
          presentCount++;
        } else if (a.present === false || st === 'ABSENT' || st === 'A') {
          absentCount++;
        }
      }
      const totalAtt = presentCount + absentCount;
      const attendancePct =
        totalAtt > 0
          ? Math.round((presentCount / totalAtt) * 100)
          : Math.round(Number(s.overallAttendance) || 0);

      const sAsgn = assignments.filter(
        (a) =>
          a.studentId === s.id ||
          (s.email && a.studentEmail && a.studentEmail.toLowerCase() === s.email.toLowerCase()) ||
          (!a.studentId && !a.studentEmail && s.batchName && a.batchName === s.batchName)
      );

      const lsrwTotal = sAsgn.length;
      const lsrwCompleted = sAsgn.filter((a) => {
        const st = (a.status || '').toUpperCase();
        return a.completed || a.submitted || st === 'COMPLETED' || st === 'SUBMITTED' || st === 'GRADED';
      }).length;
      const lsrwPct =
        lsrwTotal > 0
          ? Math.round((lsrwCompleted / lsrwTotal) * 100)
          : Math.round(Number(s.overallProgress) || 0);

      const sAsmt = assessments.filter(
        (a) =>
          a.studentId === s.id ||
          (s.email && a.studentEmail && a.studentEmail.toLowerCase() === s.email.toLowerCase()) ||
          (!a.studentId && !a.studentEmail && s.batchName && a.batchName === s.batchName)
      );

      const scoredAssessments = sAsmt.filter((a) => typeof a.score === 'number');
      const avgScore =
        scoredAssessments.length > 0
          ? Math.round(
              scoredAssessments.reduce((acc, a) => {
                const max = a.totalMarks && a.totalMarks > 0 ? a.totalMarks : 100;
                return acc + ((Number(a.score) || 0) / max) * 100;
              }, 0) / scoredAssessments.length
            )
          : Math.round(Number(s.averageScore) || 0);

      map.set(s.id, {
        presentCount,
        absentCount,
        attendancePct,
        attendanceRecords: sAtt,
        lsrwCompleted,
        lsrwTotal,
        lsrwPct,
        studentAssignments: sAsgn,
        studentAssessments: sAsmt,
        avgScore,
      });
    }

    return map;
  }, [students, attendance, assignments, assessments]);

  const campusBatches = useMemo(() => {
    return batches.filter(
      (b) =>
        isOverall ||
        b.tenantId === selectedCollegeId ||
        b.collegeId === selectedCollegeId ||
        b.institutionId === selectedCollegeId
    );
  }, [batches, isOverall, selectedCollegeId]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const campusMatch =
        isOverall ||
        s.tenantId === selectedCollegeId ||
        s.collegeId === selectedCollegeId ||
        s.institutionId === selectedCollegeId;

      const batchMatch =
        !selectedBatch ||
        (s.batchName && s.batchName.toLowerCase() === selectedBatch.toLowerCase()) ||
        (s.courseName && s.courseName.toLowerCase() === selectedBatch.toLowerCase());

      const searchMatch =
        !q ||
        s.name?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.rollNo?.toLowerCase().includes(q) ||
        s.batchName?.toLowerCase().includes(q) ||
        s.courseName?.toLowerCase().includes(q);

      return campusMatch && batchMatch && searchMatch;
    });
  }, [students, isOverall, selectedCollegeId, selectedBatch, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedBatch]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStudents.slice(start, start + PAGE_SIZE);
  }, [filteredStudents, safePage]);

  // 4-Tile KPI Aggregates
  const kpis = useMemo(() => {
    const total = filteredStudents.length;
    if (total === 0) {
      return { totalStudents: 0, avgAttendance: 0, avgLsrw: 0, avgScore: 0 };
    }
    let attSum = 0;
    let lsrwSum = 0;
    let scoreSum = 0;

    for (const s of filteredStudents) {
      const m = studentMetricsMap.get(s.id);
      attSum += m ? m.attendancePct : 0;
      lsrwSum += m ? m.lsrwPct : 0;
      scoreSum += m ? m.avgScore : 0;
    }

    return {
      totalStudents: total,
      avgAttendance: Math.round(attSum / total),
      avgLsrw: Math.round(lsrwSum / total),
      avgScore: Math.round(scoreSum / total),
    };
  }, [filteredStudents, studentMetricsMap]);

  const inspectMetrics = inspectStudent ? studentMetricsMap.get(inspectStudent.id) : undefined;

  if (inspectStudent) {
    const attRecords = inspectMetrics?.attendanceRecords ?? [];
    const asgnList = inspectMetrics?.studentAssignments ?? [];
    const asmtList = inspectMetrics?.studentAssessments ?? [];

    const skillBreakdown = (['LISTENING', 'SPEAKING', 'READING', 'WRITING'] as const).map((sk) => {
      const items = asgnList.filter((a) => normalizeSkill(a.lrwSkill || a.skill || a.category) === sk);
      const done = items.filter((a) => {
        const st = (a.status || '').toUpperCase();
        return a.completed || a.submitted || st === 'COMPLETED' || st === 'SUBMITTED' || st === 'GRADED';
      }).length;
      return { skill: sk, total: items.length, done };
    });

    const tabs: { id: 'overview' | 'attendance' | 'lsrw' | 'assessments'; label: string }[] = [
      { id: 'overview', label: 'Overview' },
      { id: 'attendance', label: `Attendance (${attRecords.length})` },
      { id: 'lsrw', label: `LSRW Assignments (${asgnList.length})` },
      { id: 'assessments', label: `Speaking Viva & Assessments (${asmtList.length})` },
    ];

    return (
      <div className="bg-[#F7F6FB] -m-4 sm:-m-6 p-4 sm:p-6 min-h-screen space-y-5 pb-14 font-sans">
        {/* Back Button */}
        <div>
          <button
            type="button"
            onClick={() => setInspectStudent(null)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-extrabold text-[#0B2447] hover:bg-slate-50 shadow-2xs transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Student Directory
          </button>
        </div>

        {/* Compact Royal-Navy Student Header Banner */}
        <div className="bg-gradient-to-r from-[#0B2447] via-[#13325B] to-[#19376D] text-white p-5 rounded-2xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black tracking-tight">{inspectStudent.name}</h1>
              {inspectStudent.rollNo && (
                <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[11px] font-bold">
                  {inspectStudent.rollNo}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-200/90">
              {inspectStudent.email || '—'}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-sky-200/90 pt-0.5">
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" />
                {inspectStudent.institutionName || inspectStudent.collegeName || selectedCollege?.name || labels.institution}
              </span>
              <span>•</span>
              <span>
                {[inspectStudent.courseName || inspectStudent.programName, inspectStudent.batchName]
                  .filter(Boolean)
                  .join(' — ') || 'Unassigned Batch'}
              </span>
            </div>
          </div>
          <div className="self-start sm:self-auto">
            <span className="px-3 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs font-extrabold">
              Student 360° View
            </span>
          </div>
        </div>

        {/* 3 Mild-Pastel KPI Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-emerald-50/70 border border-emerald-100 p-4 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-emerald-700/80 uppercase tracking-wider">
                Attendance %
              </p>
              <p className="text-2xl font-black text-[#0B2447] mt-1 tabular-nums">
                {inspectMetrics?.attendancePct ?? 0}%
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/80 text-emerald-600 flex items-center justify-center border border-emerald-100">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-indigo-50/70 border border-indigo-100 p-4 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-indigo-700/80 uppercase tracking-wider">
                LSRW Completion %
              </p>
              <p className="text-2xl font-black text-[#0B2447] mt-1 tabular-nums">
                {inspectMetrics?.lsrwPct ?? 0}%
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/80 text-indigo-600 flex items-center justify-center border border-indigo-100">
              <BookOpenCheck className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-amber-50/70 border border-amber-100 p-4 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-amber-700/80 uppercase tracking-wider">
                Avg Score
              </p>
              <p className="text-2xl font-black text-[#0B2447] mt-1 tabular-nums">
                {inspectMetrics?.avgScore ?? 0}%
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/80 text-amber-600 flex items-center justify-center border border-amber-100">
              <Award className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Clean Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#0B2447] text-white shadow-2xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Attendance Summary */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <h2 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider flex items-center gap-1.5">
                <CalendarCheck2 className="w-4 h-4 text-emerald-600" />
                Attendance Summary
              </h2>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-bold text-emerald-700 uppercase">Present</p>
                  <p className="text-lg font-black text-[#0B2447] tabular-nums">
                    {inspectMetrics?.presentCount ?? 0}
                  </p>
                </div>
                <div className="bg-rose-50/70 border border-rose-100 rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-bold text-rose-700 uppercase">Absent</p>
                  <p className="text-lg font-black text-[#0B2447] tabular-nums">
                    {inspectMetrics?.absentCount ?? 0}
                  </p>
                </div>
                <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-bold text-blue-700 uppercase">Rate</p>
                  <p className="text-lg font-black text-[#0B2447] tabular-nums">
                    {inspectMetrics?.attendancePct ?? 0}%
                  </p>
                </div>
              </div>
            </div>

            {/* LSRW 4-Skill Breakdown */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <h2 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider flex items-center gap-1.5">
                <BookOpenCheck className="w-4 h-4 text-indigo-600" />
                LSRW 4-Skill Breakdown
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {skillBreakdown.map((sb) => (
                  <div
                    key={sb.skill}
                    className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-100 flex items-center justify-between"
                  >
                    <span className="text-[11px] font-bold text-[#0B2447]">{sb.skill}</span>
                    <span className="text-xs font-black text-indigo-600 tabular-nums">
                      {sb.done}/{sb.total}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Assessments Summary */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <h2 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-600" />
                Assessments Summary
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-amber-50/70 border border-amber-100 rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-bold text-amber-700 uppercase">Total</p>
                  <p className="text-lg font-black text-[#0B2447] tabular-nums">{asmtList.length}</p>
                </div>
                <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-bold text-emerald-700 uppercase">Avg Score</p>
                  <p className="text-lg font-black text-[#0B2447] tabular-nums">
                    {inspectMetrics?.avgScore ?? 0}%
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'attendance' && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3">
            <h2 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider flex items-center gap-1.5">
              <CalendarCheck2 className="w-4 h-4 text-emerald-600" />
              Session-by-Session Attendance
            </h2>
            {attRecords.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-4">
                No session attendance records found for this student.
              </p>
            ) : (
              <div className="space-y-2">
                {attRecords.map((rec, idx) => {
                  const isPresent = rec.present === true || (rec.status || '').toUpperCase() === 'PRESENT';
                  const stay = rec.durationMinutes ?? rec.stayDuration ?? rec.stayMinutes;
                  return (
                    <div
                      key={rec.id || `${rec.date || 'att'}-${idx}`}
                      className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0B2447] truncate">
                          {rec.sessionTitle || rec.topic || rec.batchName || 'Class Session'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {rec.date ? new Date(rec.date).toLocaleDateString() : 'Date N/A'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {typeof stay === 'number' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                            <Clock className="w-3 h-3" />
                            {stay} min
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                            isPresent
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {isPresent ? 'Present' : 'Absent'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'lsrw' && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3">
            <h2 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider flex items-center gap-1.5">
              <BookOpenCheck className="w-4 h-4 text-indigo-600" />
              LSRW Assignments ({inspectMetrics?.lsrwCompleted ?? 0}/{inspectMetrics?.lsrwTotal ?? 0})
            </h2>
            {asgnList.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-4">
                No LSRW assignments recorded for this student yet.
              </p>
            ) : (
              <div className="space-y-4">
                {(() => {
                  const sessionMap = new Map<number, typeof asgnList>();
                  asgnList.forEach((a) => {
                    const anyA = a as any;
                    let sNum = Number(anyA.sessionNumber);
                    if (!Number.isFinite(sNum) || sNum <= 0) {
                      const sourceText = `${anyA.sessionTitle || ''} ${a.title || ''}`;
                      const match = sourceText.match(/session\s*(\d+)/i);
                      sNum = match ? parseInt(match[1], 10) : 1;
                    }
                    if (!sessionMap.has(sNum)) sessionMap.set(sNum, []);
                    sessionMap.get(sNum)!.push(a);
                  });

                  const sortedSessions = Array.from(sessionMap.entries()).sort(([a], [b]) => a - b);
                  const SKILLS = [
                    { key: 'LISTENING', label: 'Listening', Icon: Headphones },
                    { key: 'SPEAKING', label: 'Speaking', Icon: Mic },
                    { key: 'READING', label: 'Reading', Icon: BookOpen },
                    { key: 'WRITING', label: 'Writing', Icon: PenTool },
                  ] as const;

                  return sortedSessions.map(([sessionNum, items]) => {
                    const bySkill = new Map<string, (typeof asgnList)[number]>();
                    items.forEach((a) => {
                      const sk = normalizeSkill(a.lrwSkill || a.skill || a.category);
                      if (!bySkill.has(sk)) bySkill.set(sk, a);
                    });

                    const completedCount = SKILLS.filter(({ key }) => {
                      const a = bySkill.get(key);
                      if (!a) return false;
                      const rawStatus = (a.status || '').toUpperCase();
                      return (
                        rawStatus === 'GRADED' ||
                        typeof a.score === 'number' ||
                        Boolean(a.completed || a.submitted || rawStatus === 'SUBMITTED' || rawStatus === 'COMPLETED')
                      );
                    }).length;

                    return (
                      <div
                        key={sessionNum}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5 sm:p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
                            Session {sessionNum}
                          </h3>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {completedCount} / 4 LSRW completed
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          {SKILLS.map(({ key, label, Icon: SkillIcon }) => {
                            const a = bySkill.get(key);
                            if (!a) {
                              return (
                                <div
                                  key={key}
                                  className="p-3 rounded-xl border border-dashed border-slate-200 bg-white/70 space-y-2 flex flex-col justify-between"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                                        <SkillIcon className="w-3.5 h-3.5" />
                                      </div>
                                      <p className="text-xs font-bold text-slate-500 truncate">{label}</p>
                                    </div>
                                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
                                      Pending
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-400">No submission yet.</p>
                                </div>
                              );
                            }

                            const rawStatus = (a.status || '').toUpperCase();
                            const statusLabel =
                              rawStatus === 'GRADED' || typeof a.score === 'number'
                                ? 'Graded'
                                : a.completed || a.submitted || rawStatus === 'SUBMITTED' || rawStatus === 'COMPLETED'
                                  ? 'Submitted'
                                  : 'Pending';
                            const fileLink = a.fileUrl || a.submissionUrl || a.attachmentUrl;

                            return (
                              <div
                                key={a.id}
                                className="p-3 rounded-xl border border-slate-200/80 bg-white space-y-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                                      <SkillIcon className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-[#0B2447] truncate">
                                        {label}
                                      </p>
                                      <p className="text-[10px] text-slate-500 truncate">
                                        {a.title || `${label} Task`}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0 space-y-1">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                        statusLabel === 'Graded'
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : statusLabel === 'Submitted'
                                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                                      }`}
                                    >
                                      {statusLabel}
                                    </span>
                                    {typeof a.score === 'number' && (
                                      <p className="text-xs font-black text-[#0B2447] tabular-nums">
                                        {a.score}{a.maxScore ? ` / ${a.maxScore}` : '%'}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {(a.feedback || a.tutorFeedback) && (
                                  <p className="text-[11px] text-slate-600 bg-slate-50 rounded-lg p-2 border border-slate-100">
                                    <span className="font-bold text-[#0B2447]">Feedback: </span>
                                    {a.feedback || a.tutorFeedback}
                                  </p>
                                )}

                                {a.audioUrl && (
                                  <div className="bg-slate-50 rounded-lg p-2 border border-slate-100 space-y-1">
                                    <p className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                                      <Volume2 className="w-3 h-3 text-indigo-600" />
                                      Audio Submission
                                    </p>
                                    <audio controls src={a.audioUrl} className="w-full h-8" />
                                  </div>
                                )}

                                {fileLink && (
                                  <a
                                    href={fileLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
                                  >
                                    <FileText className="w-3.5 h-3.5" />
                                    View Submitted File
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        )}

        {activeTab === 'assessments' && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3">
            <h2 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider flex items-center gap-1.5">
              <Award className="w-4 h-4 text-amber-600" />
              Speaking Viva &amp; Assessments
            </h2>
            {asmtList.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-4">
                No assessment or Speaking Viva records found for this student.
              </p>
            ) : (
              <div className="space-y-2.5">
                {asmtList.map((asmt) => (
                  <div
                    key={asmt.id}
                    className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#0B2447]">
                          {asmt.title || 'Assessment'}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {asmt.assessmentType === 'FINAL_LIVE_TUTOR_SPEAKING'
                            ? 'Live Speaking Viva'
                            : asmt.lrwSkill || 'Online Assessment'}
                          {asmt.assignedTutorName ? ` • Tutor: ${asmt.assignedTutorName}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-black text-[#0B2447] tabular-nums">
                          {typeof asmt.score === 'number'
                            ? `${asmt.score}${asmt.totalMarks ? ` / ${asmt.totalMarks}` : '%'}`
                            : asmt.status || 'Pending'}
                        </p>
                        {asmt.resultStatus && (
                          <span
                            className={`inline-flex items-center gap-0.5 text-[10px] font-extrabold ${
                              asmt.resultStatus === 'PASSED' ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {asmt.resultStatus}
                          </span>
                        )}
                      </div>
                    </div>
                    {(asmt.feedback || asmt.tutorFeedback) && (
                      <p className="text-[11px] text-slate-600 bg-white rounded-lg p-2.5 border border-slate-100">
                        <span className="font-bold text-[#0B2447]">Feedback: </span>
                        {asmt.feedback || asmt.tutorFeedback}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-[#F7F6FB] -m-4 sm:-m-6 p-4 sm:p-6 min-h-screen space-y-5 pb-14 font-sans">
      {/* Compact Royal-Navy Header */}
      <div className="bg-gradient-to-r from-[#0B2447] via-[#13325B] to-[#19376D] text-white p-5 rounded-2xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-sky-300 shrink-0" />
            <h1 className="text-lg sm:text-xl font-black tracking-tight">
              Student Results &amp; Analytics Hub
            </h1>
          </div>
          <p className="text-xs text-slate-200/90 mt-1">
            Real-time attendance, LSRW completion, and assessment performance for{' '}
            <span className="font-bold text-white">
              {isOverall ? `All ${labels.institutionPlural}` : selectedCollege?.name || labels.institution}
            </span>
            .
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="px-3 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs font-extrabold tabular-nums">
            {kpis.totalStudents} Students
          </span>
        </div>
      </div>

      {/* Campus Scope Filter */}
      <CollegeFilterBar />

      {/* 4-Tile Mild Pastel KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-blue-50/70 border border-blue-100 p-4 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-blue-700/80 uppercase tracking-wider">
              Total Students
            </p>
            <p className="text-2xl font-black text-[#0B2447] mt-1 tabular-nums">
              {kpis.totalStudents}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/80 text-blue-600 flex items-center justify-center border border-blue-100">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-emerald-50/70 border border-emerald-100 p-4 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-emerald-700/80 uppercase tracking-wider">
              Avg Attendance %
            </p>
            <p className="text-2xl font-black text-[#0B2447] mt-1 tabular-nums">
              {kpis.avgAttendance}%
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/80 text-emerald-600 flex items-center justify-center border border-emerald-100">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-indigo-50/70 border border-indigo-100 p-4 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-indigo-700/80 uppercase tracking-wider">
              LSRW Completion %
            </p>
            <p className="text-2xl font-black text-[#0B2447] mt-1 tabular-nums">
              {kpis.avgLsrw}%
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/80 text-indigo-600 flex items-center justify-center border border-indigo-100">
            <BookOpenCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-amber-50/70 border border-amber-100 p-4 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-amber-700/80 uppercase tracking-wider">
              Avg Score
            </p>
            <p className="text-2xl font-black text-[#0B2447] mt-1 tabular-nums">
              {kpis.avgScore}%
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/80 text-amber-600 flex items-center justify-center border border-amber-100">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search & Batch/Course Filter + Responsive Student Directory */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#0052CC]" />
            <span className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
              Student Directory
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={selectedBatch}
              onChange={(e) => setSelectedBatch(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
            >
              <option value="">All Batches / Courses</option>
              {campusBatches.map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name} {b.code ? `(${b.code})` : ''}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, email, roll no..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#0052CC]"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs font-semibold text-slate-500">
            Loading student analytics from database...
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-xs font-semibold text-slate-500">
            No students match the current campus, batch, or search filter.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto max-h-[480px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                    <th className="px-4 py-3">Student &amp; Institution</th>
                    <th className="px-4 py-3">Course &amp; Batch</th>
                    <th className="px-4 py-3">Attendance</th>
                    <th className="px-4 py-3">LSRW</th>
                    <th className="px-4 py-3">Avg Score</th>
                    <th className="px-4 py-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {paginatedStudents.map((s) => {
                    const m = studentMetricsMap.get(s.id);
                    const attPct = m?.attendancePct ?? 0;
                    const lsrwPct = m?.lsrwPct ?? 0;
                    const score = m?.avgScore ?? 0;

                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#0B2447]">{s.name}</p>
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <span>{s.email || s.rollNo || '—'}</span>
                            {(s.institutionName || s.collegeName) && (
                              <>
                                <span>•</span>
                                <span className="inline-flex items-center gap-0.5 text-slate-600 font-medium">
                                  <Building2 className="w-3 h-3" />
                                  {s.institutionName || s.collegeName}
                                </span>
                              </>
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-700">{s.courseName || s.programName || '—'}</p>
                          <p className="text-[11px] text-slate-500">{s.batchName || 'Unassigned'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold tabular-nums border ${
                              attPct >= 75
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : attPct >= 50
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {attPct}%
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-20 h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-indigo-500 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(0, lsrwPct))}%` }}
                              />
                            </div>
                            <span className="font-bold text-slate-700 tabular-nums">{lsrwPct}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-extrabold text-[#0B2447] tabular-nums">
                          {score}%
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setInspectStudent(s);
                              setActiveTab('overview');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0052CC] border border-blue-200/80 text-[11px] font-extrabold transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Inspect
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Cards */}
            <div className="sm:hidden divide-y divide-slate-100">
              {paginatedStudents.map((s) => {
                const m = studentMetricsMap.get(s.id);
                const attPct = m?.attendancePct ?? 0;
                const lsrwPct = m?.lsrwPct ?? 0;
                const score = m?.avgScore ?? 0;

                return (
                  <div key={s.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#0B2447]">{s.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {s.batchName || s.courseName || 'Unassigned'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectStudent(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-50 text-[#0052CC] border border-blue-200/80 text-[11px] font-extrabold shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-2">
                        <p className="text-[10px] font-bold text-emerald-700 uppercase">Attendance</p>
                        <p className="text-xs font-black text-[#0B2447] tabular-nums mt-0.5">
                          {attPct}%
                        </p>
                      </div>
                      <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl p-2">
                        <p className="text-[10px] font-bold text-indigo-700 uppercase">LSRW</p>
                        <p className="text-xs font-black text-[#0B2447] tabular-nums mt-0.5">
                          {lsrwPct}%
                        </p>
                      </div>
                      <div className="bg-amber-50/70 border border-amber-100 rounded-xl p-2">
                        <p className="text-[10px] font-bold text-amber-700 uppercase">Avg Score</p>
                        <p className="text-xs font-black text-[#0B2447] tabular-nums mt-0.5">
                          {score}%
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Bar */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 bg-slate-50/60">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <span className="text-xs font-semibold text-slate-600 tabular-nums">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
