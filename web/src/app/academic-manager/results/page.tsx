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
  ChevronLeft,
  ChevronRight,
  X,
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
      <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 pb-10 font-sans">
        {/* Back Button */}
        <div>
          <button
            type="button"
            onClick={() => setInspectStudent(null)}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold text-[#0D1B3E] hover:bg-[#FEF3C7] transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Student Directory</span>
          </button>
        </div>

        {/* Compact Student Header Banner */}
        <section className="bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] tracking-tight">
                {inspectStudent.name}
              </h1>
              {inspectStudent.rollNo && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#E0F2FE] border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E]">
                  {inspectStudent.rollNo}
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-[#0D1B3E]/75">{inspectStudent.email || '—'}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-[#0D1B3E]/80 pt-0.5">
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
          <div className="self-start sm:self-auto shrink-0">
            <span className="px-3 py-1 rounded-full bg-[#FEF3C7] border-2 border-[#0D1B3E] text-xs font-black text-[#0D1B3E]">
              Student 360° View
            </span>
          </div>
        </section>

        {/* 3 Pastel KPI Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-[#D1FAE5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider">
                Attendance %
              </p>
              <p className="text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">
                {inspectMetrics?.attendancePct ?? 0}%
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] text-[#0D1B3E] flex items-center justify-center border-2 border-[#0D1B3E]">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-[#EDE9FE] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider">
                LSRW Completion %
              </p>
              <p className="text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">
                {inspectMetrics?.lsrwPct ?? 0}%
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] text-[#0D1B3E] flex items-center justify-center border-2 border-[#0D1B3E]">
              <BookOpenCheck className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider">
                Avg Score
              </p>
              <p className="text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">
                {inspectMetrics?.avgScore ?? 0}%
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] text-[#0D1B3E] flex items-center justify-center border-2 border-[#0D1B3E]">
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
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                  : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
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
            <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 space-y-3">
              <h2 className="text-xs font-black text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
                <CalendarCheck2 className="w-4 h-4" />
                Attendance Summary
              </h2>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#D1FAE5] border border-[#0D1B3E] rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-extrabold text-[#0D1B3E] uppercase">Present</p>
                  <p className="text-lg font-black text-[#0D1B3E] tabular-nums">
                    {inspectMetrics?.presentCount ?? 0}
                  </p>
                </div>
                <div className="bg-[#FCE7F3] border border-[#0D1B3E] rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-extrabold text-[#0D1B3E] uppercase">Absent</p>
                  <p className="text-lg font-black text-[#0D1B3E] tabular-nums">
                    {inspectMetrics?.absentCount ?? 0}
                  </p>
                </div>
                <div className="bg-[#E0F2FE] border border-[#0D1B3E] rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-extrabold text-[#0D1B3E] uppercase">Rate</p>
                  <p className="text-lg font-black text-[#0D1B3E] tabular-nums">
                    {inspectMetrics?.attendancePct ?? 0}%
                  </p>
                </div>
              </div>
            </div>

            {/* LSRW 4-Skill Breakdown */}
            <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 space-y-3">
              <h2 className="text-xs font-black text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
                <BookOpenCheck className="w-4 h-4" />
                LSRW 4-Skill Breakdown
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {skillBreakdown.map((sb) => (
                  <div
                    key={sb.skill}
                    className="p-2.5 rounded-xl bg-[#FEF9E7] border border-[#0D1B3E] flex items-center justify-between"
                  >
                    <span className="text-[11px] font-extrabold text-[#0D1B3E]">{sb.skill}</span>
                    <span className="text-xs font-black text-[#0D1B3E] tabular-nums">
                      {sb.done}/{sb.total}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Assessments Summary */}
            <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 space-y-3">
              <h2 className="text-xs font-black text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4" />
                Assessments Summary
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-[#FEF3C7] border border-[#0D1B3E] rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-extrabold text-[#0D1B3E] uppercase">Total</p>
                  <p className="text-lg font-black text-[#0D1B3E] tabular-nums">{asmtList.length}</p>
                </div>
                <div className="bg-[#D1FAE5] border border-[#0D1B3E] rounded-xl p-2.5 text-center">
                  <p className="text-[10px] font-extrabold text-[#0D1B3E] uppercase">Avg Score</p>
                  <p className="text-lg font-black text-[#0D1B3E] tabular-nums">
                    {inspectMetrics?.avgScore ?? 0}%
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'attendance' && (
          <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 sm:p-5 space-y-3">
            <h2 className="text-xs font-black text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
              <CalendarCheck2 className="w-4 h-4" />
              Session-by-Session Attendance
            </h2>
            {attRecords.length === 0 ? (
              <p className="text-xs font-semibold text-[#0D1B3E]/70 bg-[#FEF9E7] border border-[#0D1B3E]/30 rounded-xl p-4">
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
                      className="p-3 rounded-xl border border-[#0D1B3E]/40 bg-[#FEF9E7] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#0D1B3E] truncate">
                          {rec.sessionTitle || rec.topic || rec.batchName || 'Class Session'}
                        </p>
                        <p className="text-[11px] font-semibold text-[#0D1B3E]/70">
                          {rec.date ? new Date(rec.date).toLocaleDateString() : 'Date N/A'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {typeof stay === 'number' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E0F2FE] border border-[#0D1B3E]/40 text-[#0D1B3E] text-[11px] font-bold">
                            <Clock className="w-3 h-3" />
                            {stay} min
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border border-[#0D1B3E] ${
                            isPresent ? 'bg-[#D1FAE5] text-[#0D1B3E]' : 'bg-[#FCE7F3] text-[#0D1B3E]'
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
          <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 sm:p-5 space-y-3">
            <h2 className="text-xs font-black text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
              <BookOpenCheck className="w-4 h-4" />
              LSRW Assignments ({inspectMetrics?.lsrwCompleted ?? 0}/{inspectMetrics?.lsrwTotal ?? 0})
            </h2>
            {asgnList.length === 0 ? (
              <p className="text-xs font-semibold text-[#0D1B3E]/70 bg-[#FEF9E7] border border-[#0D1B3E]/30 rounded-xl p-4">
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
                        className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-3.5 sm:p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h3 className="text-xs font-black text-[#0D1B3E] uppercase tracking-wider">
                            Session {sessionNum}
                          </h3>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]">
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
                                  className="p-3 rounded-xl border-2 border-dashed border-[#0D1B3E]/40 bg-[#FFFDF5] space-y-2 flex flex-col justify-between"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <div className="w-7 h-7 rounded-lg bg-[#FEF9E7] border border-[#0D1B3E]/40 text-[#0D1B3E]/60 flex items-center justify-center shrink-0">
                                        <SkillIcon className="w-3.5 h-3.5" />
                                      </div>
                                      <p className="text-xs font-extrabold text-[#0D1B3E]/70 truncate">{label}</p>
                                    </div>
                                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]/50">
                                      Pending
                                    </span>
                                  </div>
                                  <p className="text-[11px] font-medium text-[#0D1B3E]/55">No submission yet.</p>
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
                                className="p-3 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] space-y-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="w-7 h-7 rounded-lg bg-[#EDE9FE] border border-[#0D1B3E] text-[#0D1B3E] flex items-center justify-center shrink-0">
                                      <SkillIcon className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-extrabold text-[#0D1B3E] truncate">{label}</p>
                                      <p className="text-[10px] font-semibold text-[#0D1B3E]/65 truncate">
                                        {a.title || `${label} Task`}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0 space-y-1">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold border border-[#0D1B3E] ${
                                        statusLabel === 'Graded'
                                          ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                                          : statusLabel === 'Submitted'
                                          ? 'bg-[#E0F2FE] text-[#0D1B3E]'
                                          : 'bg-[#FEF3C7] text-[#0D1B3E]'
                                      }`}
                                    >
                                      {statusLabel}
                                    </span>
                                    {typeof a.score === 'number' && (
                                      <p className="text-xs font-black text-[#0D1B3E] tabular-nums">
                                        {a.score}
                                        {a.maxScore ? ` / ${a.maxScore}` : '%'}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {(a.feedback || a.tutorFeedback) && (
                                  <p className="text-[11px] font-medium text-[#0D1B3E] bg-[#FEF9E7] rounded-lg p-2 border border-[#0D1B3E]/30">
                                    <span className="font-extrabold">Feedback: </span>
                                    {a.feedback || a.tutorFeedback}
                                  </p>
                                )}

                                {a.audioUrl && (
                                  <div className="bg-[#FEF9E7] rounded-lg p-2 border border-[#0D1B3E]/30 space-y-1">
                                    <p className="text-[10px] font-extrabold text-[#0D1B3E] flex items-center gap-1">
                                      <Volume2 className="w-3 h-3" />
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
                                    className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#0D1B3E] hover:text-[#D97706] underline decoration-2 underline-offset-2"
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
          <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 sm:p-5 space-y-3">
            <h2 className="text-xs font-black text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
              <Award className="w-4 h-4" />
              Speaking Viva &amp; Assessments
            </h2>
            {asmtList.length === 0 ? (
              <p className="text-xs font-semibold text-[#0D1B3E]/70 bg-[#FEF9E7] border border-[#0D1B3E]/30 rounded-xl p-4">
                No assessment or Speaking Viva records found for this student.
              </p>
            ) : (
              <div className="space-y-2.5">
                {asmtList.map((asmt) => (
                  <div
                    key={asmt.id}
                    className="p-3.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-[#0D1B3E]">{asmt.title || 'Assessment'}</p>
                        <p className="text-[10px] font-semibold text-[#0D1B3E]/70">
                          {asmt.assessmentType === 'FINAL_LIVE_TUTOR_SPEAKING'
                            ? 'Live Speaking Viva'
                            : asmt.lrwSkill || 'Online Assessment'}
                          {asmt.assignedTutorName ? ` • Tutor: ${asmt.assignedTutorName}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-black text-[#0D1B3E] tabular-nums">
                          {typeof asmt.score === 'number'
                            ? `${asmt.score}${asmt.totalMarks ? ` / ${asmt.totalMarks}` : '%'}`
                            : asmt.status || 'Pending'}
                        </p>
                        {asmt.resultStatus && (
                          <span
                            className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold border border-[#0D1B3E] mt-0.5 ${
                              asmt.resultStatus === 'PASSED' ? 'bg-[#D1FAE5]' : 'bg-[#FCE7F3]'
                            } text-[#0D1B3E]`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {asmt.resultStatus}
                          </span>
                        )}
                      </div>
                    </div>
                    {(asmt.feedback || asmt.tutorFeedback) && (
                      <p className="text-[11px] font-medium text-[#0D1B3E] bg-[#FFFDF5] rounded-lg p-2.5 border border-[#0D1B3E]/30">
                        <span className="font-extrabold">Feedback: </span>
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
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 pb-10 font-sans">
      {/* Compact Header Banner */}
      <section className="bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] tracking-tight">
              Student Results &amp; Analytics Hub
            </h1>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
              Real-time attendance, LSRW completion, and assessment performance for{' '}
              <span className="font-extrabold text-[#0D1B3E]">
                {isOverall ? `All ${labels.institutionPlural}` : selectedCollege?.name || labels.institution}
              </span>
              .
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <span className="px-3 py-1.5 rounded-full bg-[#E0F2FE] border-2 border-[#0D1B3E] text-xs font-black text-[#0D1B3E] tabular-nums">
            {kpis.totalStudents} Students
          </span>
        </div>
      </section>

      {/* Campus Scope Filter */}
      <CollegeFilterBar className="!bg-[#FFFDF5] !border-2 !border-[#0D1B3E] !shadow-[3px_3px_0px_#0D1B3E]" />

      {/* 4-Tile Pastel KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#E0F2FE] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-3.5 sm:p-4 rounded-2xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider truncate">
              Total Students
            </p>
            <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">
              {kpis.totalStudents}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] text-[#0D1B3E] flex items-center justify-center border-2 border-[#0D1B3E] shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#D1FAE5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-3.5 sm:p-4 rounded-2xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider truncate">
              Avg Attendance %
            </p>
            <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">
              {kpis.avgAttendance}%
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] text-[#0D1B3E] flex items-center justify-center border-2 border-[#0D1B3E] shrink-0">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#EDE9FE] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-3.5 sm:p-4 rounded-2xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider truncate">
              LSRW Completion %
            </p>
            <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">
              {kpis.avgLsrw}%
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] text-[#0D1B3E] flex items-center justify-center border-2 border-[#0D1B3E] shrink-0">
            <BookOpenCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-3.5 sm:p-4 rounded-2xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider truncate">
              Avg Score
            </p>
            <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">
              {kpis.avgScore}%
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] text-[#0D1B3E] flex items-center justify-center border-2 border-[#0D1B3E] shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search & Batch/Course Filter + Responsive Student Directory */}
      <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
        <div className="p-3.5 sm:p-4 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#0D1B3E]" />
            <span className="text-xs font-black text-[#0D1B3E] uppercase tracking-wider">
              Student Directory
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={selectedBatch}
              onChange={(e) => setSelectedBatch(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-extrabold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
            >
              <option value="">All Batches / Courses</option>
              {campusBatches.map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name} {b.code ? `(${b.code})` : ''}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, email, roll no..."
                aria-label="Search students"
                className="w-full min-h-[38px] pl-8 pr-8 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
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
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs font-bold text-[#0D1B3E]/70">
            Loading student analytics from database...
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-xs font-bold text-[#0D1B3E]/70">
            No students match the current campus, batch, or search filter.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto max-h-[480px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FEF9E7] border-b-2 border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider">
                    <th className="px-4 py-3.5">Student &amp; Institution</th>
                    <th className="px-4 py-3.5">Course &amp; Batch</th>
                    <th className="px-4 py-3.5">Attendance</th>
                    <th className="px-4 py-3.5">LSRW</th>
                    <th className="px-4 py-3.5">Avg Score</th>
                    <th className="px-4 py-3.5 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0D1B3E]/15 text-xs">
                  {paginatedStudents.map((s) => {
                    const m = studentMetricsMap.get(s.id);
                    const attPct = m?.attendancePct ?? 0;
                    const lsrwPct = m?.lsrwPct ?? 0;
                    const score = m?.avgScore ?? 0;

                    return (
                      <tr key={s.id} className="hover:bg-[#FEF9E7]/85 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-extrabold text-[#0D1B3E]">{s.name}</p>
                          <p className="text-[11px] text-[#0D1B3E]/70 font-medium flex items-center gap-1 mt-0.5 flex-wrap">
                            <span>{s.email || s.rollNo || '—'}</span>
                            {(s.institutionName || s.collegeName) && (
                              <>
                                <span>•</span>
                                <span className="inline-flex items-center gap-0.5 text-[#0D1B3E] font-bold">
                                  <Building2 className="w-3 h-3" />
                                  {s.institutionName || s.collegeName}
                                </span>
                              </>
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#0D1B3E]">{s.courseName || s.programName || '—'}</p>
                          <p className="text-[11px] font-semibold text-[#0D1B3E]/65">{s.batchName || 'Unassigned'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums border border-[#0D1B3E] ${
                              attPct >= 75
                                ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                                : attPct >= 50
                                ? 'bg-[#FEF3C7] text-[#0D1B3E]'
                                : 'bg-[#FCE7F3] text-[#0D1B3E]'
                            }`}
                          >
                            {attPct}%
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-20 h-2.5 rounded-full bg-[#FEF3C7] border border-[#0D1B3E]/40 overflow-hidden">
                              <div
                                className="h-full bg-[#0D1B3E] rounded-full"
                                style={{ width: `${Math.min(100, Math.max(0, lsrwPct))}%` }}
                              />
                            </div>
                            <span className="font-extrabold text-[#0D1B3E] tabular-nums">{lsrwPct}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-black text-[#0D1B3E] tabular-nums">{score}%</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setInspectStudent(s);
                              setActiveTab('overview');
                            }}
                            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-extrabold transition-all cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Cards */}
            <div className="sm:hidden divide-y-2 divide-[#0D1B3E]/15">
              {paginatedStudents.map((s) => {
                const m = studentMetricsMap.get(s.id);
                const attPct = m?.attendancePct ?? 0;
                const lsrwPct = m?.lsrwPct ?? 0;
                const score = m?.avgScore ?? 0;

                return (
                  <div key={s.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#0D1B3E] truncate">{s.name}</p>
                        <p className="text-[11px] font-semibold text-[#0D1B3E]/70 truncate">
                          {s.batchName || s.courseName || 'Unassigned'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectStudent(s);
                          setActiveTab('overview');
                        }}
                        className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-extrabold shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-[#D1FAE5] border border-[#0D1B3E] rounded-xl p-2">
                        <p className="text-[10px] font-extrabold text-[#0D1B3E] uppercase">Attendance</p>
                        <p className="text-xs font-black text-[#0D1B3E] tabular-nums mt-0.5">{attPct}%</p>
                      </div>
                      <div className="bg-[#EDE9FE] border border-[#0D1B3E] rounded-xl p-2">
                        <p className="text-[10px] font-extrabold text-[#0D1B3E] uppercase">LSRW</p>
                        <p className="text-xs font-black text-[#0D1B3E] tabular-nums mt-0.5">{lsrwPct}%</p>
                      </div>
                      <div className="bg-[#FEF3C7] border border-[#0D1B3E] rounded-xl p-2">
                        <p className="text-[10px] font-extrabold text-[#0D1B3E] uppercase">Avg Score</p>
                        <p className="text-xs font-black text-[#0D1B3E] tabular-nums mt-0.5">{score}%</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Bar */}
            <div className="flex items-center justify-between px-4 py-3 border-t-2 border-[#0D1B3E] bg-[#FEF9E7]">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-extrabold text-[#0D1B3E] hover:bg-[#FEF3C7] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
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
          </>
        )}
      </section>
    </div>
  );
}
