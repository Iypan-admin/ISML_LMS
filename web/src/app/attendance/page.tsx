"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  CalendarCheck,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  User,
  BookOpen,
  Sparkles,
  TrendingUp,
  AlertCircle,
  Video,
  Award,
  BarChart3,
  PieChart as PieIcon,
  Layers,
  FileText,
  Mic,
  GraduationCap,
  ChevronRight,
  Filter,
  Check,
  Activity,
  Zap,
  Target
} from 'lucide-react';

interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  sessionTopic: string;
  courseName: string;
  batchName: string;
  facultyName: string;
  date: string;
  timeSlot: string;
  durationMins: number;
  stayMins: number;
  stayPercentage: number;
  status: 'PRESENT' | 'ABSENT';
  connectionStatus: string;
  approvedBy: string;
}

export default function AttendancePage() {
  const [studentInfo, setStudentInfo] = useState({
    name: 'Student',
    rollNo: '',
    college: 'Campus',
    course: 'Language Program',
    batch: 'Active Batch',
  });

  useEffect(() => {
    try {
      const stored = localStorage.getItem('isml_user');
      if (stored) {
        const u = JSON.parse(stored);
        if (u && (u.role === 'STUDENT' || u.name)) {
          setStudentInfo({
            name: u.name || 'Student',
            rollNo: u.rollNo || u.studentId || u.email || '',
            college: u.campusName || u.tenantName || 'Campus',
            course: u.courseName || u.enrolledCourse || 'Language Program',
            batch: u.batchName || 'Active Batch',
          });
        }
      }
    } catch { }
  }, []);

  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'ATTENDANCE' | 'ASSESSMENTS' | 'ASSIGNMENTS' | 'SPEAKING'>('OVERVIEW');
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoveredSlice, setHoveredSlice] = useState<number | null>(null);
  const [attendanceFilter, setAttendanceFilter] = useState<'ALL' | 'PRESENT' | 'ABSENT'>('ALL');

  // Fetch real attendance, assessments, assignments, and student profile data
  const loadPortalData = async () => {
    try {
      setLoading(true);
      const [attRes, asmtRes, assignRes, profileRes] = await Promise.all([
        fetch('/api/portals/attendance').catch(() => null),
        fetch('/api/portals/assessments').catch(() => null),
        fetch('/api/portals/assignments').catch(() => null),
        fetch('/api/portals/student/profile').catch(() => null),
      ]);

      let currentName = studentInfo.name;
      let currentRoll = studentInfo.rollNo;
      try {
        const stored = localStorage.getItem('isml_user');
        if (stored) {
          const u = JSON.parse(stored);
          if (u?.name) currentName = u.name;
          if (u?.rollNo || u?.studentId || u?.id) currentRoll = u.rollNo || u.studentId || u.id;
        }
      } catch { }

      if (profileRes && profileRes.ok) {
        const pJson = await profileRes.json();
        const p = pJson?.data || pJson;
        if (p && (p.name || p.studentName || p.rollNo || p.courseName)) {
          const resolvedName = p.name || p.studentName || currentName;
          const resolvedRoll = p.rollNo || p.registrationNumber || p.studentId || currentRoll;
          currentName = resolvedName;
          currentRoll = resolvedRoll;
          setStudentInfo((prev) => ({
            name: resolvedName || prev.name,
            rollNo: resolvedRoll || prev.rollNo,
            college: p.collegeName || p.campusName || p.tenantName || prev.college,
            course: p.courseName || p.enrolledCourse || prev.course,
            batch: p.batchName || prev.batch,
          }));
        }
      }

      if (attRes && attRes.ok) {
        const json = await attRes.json();
        if (json?.data && Array.isArray(json.data)) {
          const matched = json.data
            .filter(
              (r: any) =>
                (currentRoll && (r.studentId === currentRoll || r.studentRollNo === currentRoll)) ||
                (currentName && r.studentName?.toLowerCase() === currentName.toLowerCase())
            )
            .map((r: any) => ({
              ...r,
              status: r.status === 'PRESENT' ? 'PRESENT' : 'ABSENT',
            }));
          setRecords(matched);
        }
      }

      if (asmtRes && asmtRes.ok) {
        const json = await asmtRes.json();
        if (json?.data && Array.isArray(json.data)) {
          setAssessments(json.data);
        }
      }

      if (assignRes && assignRes.ok) {
        const json = await assignRes.json();
        if (json?.data && Array.isArray(json.data)) {
          setAssignments(json.data);
        }
      }
    } catch (e) {
      console.error('Failed to load student analytics data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    try {
      const stored = localStorage.getItem('isml_student_profile');
      if (stored) {
        const parsed = JSON.parse(stored);
        setStudentInfo((prev) => ({
          name: parsed.name || prev.name,
          rollNo: parsed.rollNo || parsed.registrationNumber || prev.rollNo,
          college: parsed.collegeName || parsed.campusName || prev.college,
          course: parsed.courseName || prev.course,
          batch: parsed.batchName || prev.batch,
        }));
      }
    } catch { }

    loadPortalData();

    const handleSync = () => loadPortalData();
    window.addEventListener('isml-realtime-event', handleSync);
    return () => window.removeEventListener('isml-realtime-event', handleSync);
  }, []);

  // Compute Live Analytics & Performance Metrics based purely on real database
  const totalSessions = records.length;
  const attendedCount = records.filter((r) => r.status === 'PRESENT').length;
  const attendanceRate = totalSessions > 0 ? Math.round((attendedCount / totalSessions) * 100) : 0;

  const totalAssignments = assignments.length;
  const completedAssignments = assignments.filter((a) => a.submissionCount > 0 || a.status === 'SUBMITTED').length;
  const assignmentScore = totalAssignments > 0 ? Math.round((completedAssignments / totalAssignments) * 100) : 0;

  const lrwAssessments = assessments.filter((a) => a.assessmentType === 'ONLINE_LRW_ASSESSMENT');
  const completedLRW = lrwAssessments.filter((a) => a.status === 'COMPLETED').length;
  const assessmentRate = lrwAssessments.length > 0 ? Math.round((completedLRW / lrwAssessments.length) * 100) : 0;

  const speakingExam = assessments.find((a) => a.assessmentType === 'FINAL_LIVE_TUTOR_SPEAKING');
  const speakingScore = speakingExam?.status === 'COMPLETED' ? (speakingExam.score || 0) : 0;

  // Real aggregate score (0 if no evaluated items scheduled yet)
  const hasAnyEvaluations = totalSessions > 0 || totalAssignments > 0 || lrwAssessments.length > 0 || !!speakingExam;
  const overallAggregateScore = hasAnyEvaluations
    ? Math.round(attendanceRate * 0.2 + assignmentScore * 0.25 + assessmentRate * 0.25 + speakingScore * 0.3)
    : 0;

  // Session-based LSRW Analytics (Listening, Speaking, Reading, Writing)
  const getSkillStats = (skillKey: 'LISTENING' | 'READING' | 'WRITING' | 'SPEAKING') => {
    const items = assignments.filter((a) => {
      const tag = String(a.skill || a.type || a.category || a.title || '').toUpperCase();
      return tag.includes(skillKey);
    });
    const total = items.length;
    const completed = items.filter((a) => a.submissionCount > 0 || a.status === 'SUBMITTED' || a.status === 'COMPLETED' || a.status === 'GRADED').length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pct };
  };

  const listeningStats = getSkillStats('LISTENING');
  const readingStats = getSkillStats('READING');
  const writingStats = getSkillStats('WRITING');
  const speakingStats = getSkillStats('SPEAKING');

  // 4 Pillars of Language Proficiency (Session-based LSRW)
  const lsrwMetrics = [
    { skill: 'Listening', score: listeningStats.pct, target: 100, color: '#3B82F6', ringColor: 'stroke-blue-500', fillBg: 'bg-[#E0F2FE]', barBg: 'bg-blue-500', badgeBg: 'bg-[#E0F2FE] text-[#0D1B3E] border-[#0D1B3E]', desc: `${listeningStats.completed} / ${listeningStats.total} sessions completed` },
    { skill: 'Speaking', score: speakingStats.total > 0 ? speakingStats.pct : speakingScore, target: 100, color: '#F59E0B', ringColor: 'stroke-amber-500', fillBg: 'bg-[#FEF3C7]', barBg: 'bg-amber-400', badgeBg: 'bg-[#FEF3C7] text-[#0D1B3E] border-[#0D1B3E]', desc: speakingStats.total > 0 ? `${speakingStats.completed} / ${speakingStats.total} sessions completed` : 'Live tutor viva & AI speaking' },
    { skill: 'Reading', score: readingStats.pct, target: 100, color: '#8B5CF6', ringColor: 'stroke-purple-500', fillBg: 'bg-[#EDE9FE]', barBg: 'bg-violet-500', badgeBg: 'bg-[#EDE9FE] text-[#0D1B3E] border-[#0D1B3E]', desc: `${readingStats.completed} / ${readingStats.total} sessions completed` },
    { skill: 'Writing', score: writingStats.pct, target: 100, color: '#EC4899', ringColor: 'stroke-pink-500', fillBg: 'bg-[#FCE7F3]', barBg: 'bg-pink-500', badgeBg: 'bg-[#FCE7F3] text-[#0D1B3E] border-[#0D1B3E]', desc: `${writingStats.completed} / ${writingStats.total} sessions completed` },
  ];

  // Donut Chart Slices (Computed circumference = 2 * PI * 42 ~= 263.89)
  const donutSlices = [
    { name: '1-on-1 Speaking Viva', pct: 30, color: '#F59E0B', bg: 'bg-amber-400', stroke: '#F59E0B', badge: 'bg-[#FEF3C7] text-[#0D1B3E] border-[#0D1B3E]', score: `${speakingScore}/100`, href: '/speaking-practice' },
    { name: 'Continuous LRW Assessments', pct: 25, color: '#8B5CF6', bg: 'bg-violet-500', stroke: '#8B5CF6', badge: 'bg-[#EDE9FE] text-[#0D1B3E] border-[#0D1B3E]', score: `${assessmentRate}%`, href: '/exams' },
    { name: 'Studio Assignments', pct: 25, color: '#EC4899', bg: 'bg-pink-500', stroke: '#EC4899', badge: 'bg-[#FCE7F3] text-[#0D1B3E] border-[#0D1B3E]', score: `${assignmentScore}%`, href: '/assignments' },
    { name: 'Live Class Attendance', pct: 20, color: '#3B82F6', bg: 'bg-blue-500', stroke: '#3B82F6', badge: 'bg-[#E0F2FE] text-[#0D1B3E] border-[#0D1B3E]', score: `${attendanceRate}%`, href: '/live-classes' },
  ];

  const CIRCUMFERENCE = 263.89;

  return (
    <div className="space-y-5 sm:space-y-6 pb-8 font-sans text-[#0D1B3E] dark:text-slate-100 max-w-7xl mx-auto overflow-x-hidden">
      {/* TOP HEADER BANNER */}
      <div className="relative overflow-hidden bg-[#FFFDF7] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-7 rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] space-y-4 sm:space-y-5">
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="px-3 py-1 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                Student Analytics
              </span>
              <span className="px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-black bg-[#EDE9FE] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-indigo-300 border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                CEFR Certified
              </span>
            </div>
            <h1 className="text-xl sm:text-3xl font-black text-[#0D1B3E] dark:text-slate-100 tracking-tight leading-snug">
              Academic Results &amp; Analytics
            </h1>
            <p className="text-xs sm:text-sm font-bold text-[#0D1B3E]/70 dark:text-slate-300 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{studentInfo.college}</span>
              <span className="text-[#0D1B3E]/40 dark:text-slate-500">•</span>
              <span>{studentInfo.batch}</span>
              <span className="text-[#0D1B3E]/40 dark:text-slate-500">•</span>
              <span className="text-[#0D1B3E] dark:text-sky-300 font-black bg-[#E0F2FE] dark:bg-[#1E293B] px-2 py-0.5 rounded border border-[#0D1B3E] dark:border-[#334155]">{studentInfo.course}</span>
            </p>
          </div>
        </div>

        {/* NAVIGATION TABS */}
        <div className="pt-3 border-t-2 border-[#0D1B3E]/15 dark:border-[#334155]">
          {/* Mobile view: Scrollable Neo-Brutalist pill bar */}
          <div className="flex sm:hidden bg-white dark:bg-[#0B1221] border-2 border-[#0D1B3E] dark:border-[#334155] p-1.5 rounded-xl gap-1.5 overflow-x-auto scrollbar-none shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
            {[
              { id: 'OVERVIEW', label: 'Overview', icon: BarChart3 },
              { id: 'ATTENDANCE', label: `Attn (${attendanceRate}%)`, icon: CalendarCheck },
              { id: 'ASSESSMENTS', label: 'LRW', icon: BookOpen },
              { id: 'ASSIGNMENTS', label: 'Tasks', icon: FileText },
              { id: 'SPEAKING', label: 'Viva', icon: Mic },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex-1 min-w-[72px] min-h-[44px] py-2 px-2 rounded-lg transition-all duration-150 flex flex-col items-center justify-center gap-1 cursor-pointer border-2 ${isActive
                    ? 'bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] font-black'
                    : 'bg-transparent text-[#0D1B3E]/70 dark:text-slate-400 border-transparent hover:bg-[#FFFDF7] dark:hover:bg-[#1E293B] hover:text-[#0D1B3E] dark:hover:text-slate-100 font-bold'
                    }`}
                >
                  <Icon className="w-4 h-4 text-[#0D1B3E] dark:text-current" />
                  <span className="text-[10px] leading-none whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Desktop & Tablet view */}
          <div className="hidden sm:flex flex-wrap items-center gap-2.5 text-xs font-bold">
            {[
              { id: 'OVERVIEW', label: 'Overview & Charts', icon: BarChart3 },
              { id: 'ATTENDANCE', label: `Live Attendance (${attendanceRate}%)`, icon: CalendarCheck },
              { id: 'ASSIGNMENTS', label: 'LSRW Assignments', icon: FileText },
              { id: 'SPEAKING', label: '1-on-1 Speaking Viva', icon: Mic },
              { id: 'ASSESSMENTS', label: 'Assessment', icon: BookOpen },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl transition-all duration-150 flex items-center gap-2 whitespace-nowrap cursor-pointer text-xs border-2 ${isActive
                    ? 'bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] font-black'
                    : 'bg-white dark:bg-[#131C31] text-[#0D1B3E]/80 dark:text-slate-300 border-[#0D1B3E]/25 dark:border-[#334155] hover:border-[#0D1B3E] dark:hover:border-slate-500 hover:bg-[#FFFDF7] dark:hover:bg-[#1E293B] hover:text-[#0D1B3E] dark:hover:text-slate-100 font-bold'
                    }`}
                >
                  <Icon className="w-4 h-4 text-[#0D1B3E] dark:text-current" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* VIEW 1: OVERALL CHARTS SUITE (BAR CHART & DONUT CHART) */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-4 sm:space-y-6">
          {/* CHARTS GRID */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
            {/* CHART 1: VERTICAL MULTI-SKILL COLUMN/BAR CHART */}
            <div className="lg:col-span-7 bg-[#FFFDF7] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] space-y-4 sm:space-y-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#E0F2FE] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-sky-300 flex items-center justify-center font-bold shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] flex-shrink-0">
                    <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[#0D1B3E] dark:text-slate-100">
                      LSRW 4-Pillars Competency
                    </h3>
                    <p className="text-[10px] sm:text-[11px] font-bold text-[#0D1B3E]/60 dark:text-slate-300">
                      Listening, Reading, Writing &amp; Viva
                    </p>
                  </div>
                </div>
                <span className="text-[10px] sm:text-xs font-mono font-black bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 px-2.5 sm:px-3 py-1 rounded-lg border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] whitespace-nowrap">
                  Target: 100
                </span>
              </div>

              {/* VERTICAL BAR CHART VISUALIZATION */}
              <div className="h-56 sm:h-68 pt-6 px-1 sm:px-6 flex items-end justify-between gap-2 sm:gap-8 border-b-2 border-[#0D1B3E] dark:border-[#334155] relative">
                {/* Horizontal reference grid lines */}
                <div className="absolute inset-x-0 top-0 border-b border-dashed border-[#0D1B3E]/25 dark:border-[#334155] text-[9px] sm:text-[10px] text-[#0D1B3E]/60 dark:text-slate-400 font-mono font-bold flex items-center justify-between"><span>100</span><span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-[#0D1B3E]/60 dark:text-slate-400 font-black hidden sm:inline">Max Target</span></div>
                <div className="absolute inset-x-0 top-1/4 border-b border-dashed border-[#0D1B3E]/20 dark:border-[#334155]/70 text-[9px] sm:text-[10px] text-[#0D1B3E]/60 dark:text-slate-400 font-mono font-bold">75</div>
                <div className="absolute inset-x-0 top-2/4 border-b border-dashed border-[#0D1B3E]/40 dark:border-slate-500 text-[9px] sm:text-[10px] text-[#0D1B3E] dark:text-slate-200 font-mono font-black flex items-center justify-between"><span>50 (Pass)</span><span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-[#0D1B3E] dark:text-slate-200 font-black hidden sm:inline">Threshold</span></div>
                <div className="absolute inset-x-0 top-3/4 border-b border-dashed border-[#0D1B3E]/20 dark:border-[#334155]/70 text-[9px] sm:text-[10px] text-[#0D1B3E]/60 dark:text-slate-400 font-mono font-bold">25</div>

                {lsrwMetrics.map((item) => {
                  const heightPercent = item.score;
                  return (
                    <div key={item.skill} className="flex-1 flex flex-col items-center h-full justify-end z-10 group">
                      {/* Hover Tooltip */}
                      <div className="opacity-0 group-hover:opacity-100 transition-all duration-150 -translate-y-1 group-hover:translate-y-0 mb-1 sm:mb-2 px-2 sm:px-3 py-1 bg-[#0D1B3E] dark:bg-[#1E293B] text-white text-[9px] sm:text-[11px] font-black rounded-lg pointer-events-none shadow-[2px_2px_0px_#FEF3C7] dark:shadow-[2px_2px_0px_#020617] whitespace-nowrap flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${item.barBg} border border-white`}></span>
                        <span>{item.score}/100</span>
                      </div>

                      {/* Animated Column Bar */}
                      <div className="w-full max-w-[44px] sm:max-w-[60px] bg-white dark:bg-[#0B1221] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-t-xl h-full flex items-end p-1 overflow-hidden relative shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                        <div
                          className={`w-full rounded-t-md ${item.fillBg} border-t-2 border-x-2 border-[#0D1B3E] dark:border-[#334155] transition-all duration-700 ease-out flex items-start justify-center pt-1.5 sm:pt-2 relative`}
                          style={{ height: `${heightPercent}%` }}
                        >
                          <span className="text-[10px] sm:text-xs font-black text-[#0D1B3E] font-mono">
                            {item.score}
                          </span>
                        </div>
                      </div>

                      {/* Bar Footer Label */}
                      <span className="text-[10px] sm:text-xs font-black text-[#0D1B3E] dark:text-slate-100 mt-2 sm:mt-3 text-center leading-tight">
                        {item.skill.split(' ')[0]}
                      </span>
                      <span className={`text-[8px] sm:text-[9px] mt-1 px-1.5 sm:px-2 py-0.5 rounded-md font-black uppercase border-2 ${item.badgeBg}`}>
                        {item.score >= 85 ? 'Strong' : item.score > 0 ? 'Active' : 'Pending'}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Chart Legend with Pastel Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
                {lsrwMetrics.map((item) => (
                  <div key={item.skill} className={`p-2.5 sm:p-3 rounded-xl ${item.fillBg} border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs`}>
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className={`w-2.5 h-2.5 rounded-full ${item.barBg} border border-[#0D1B3E]`}></span>
                      <strong className="text-[#0D1B3E] text-[10px] sm:text-[11px] font-black truncate">{item.skill.split(' ')[0]}</strong>
                    </div>
                    <p className="text-xs sm:text-sm font-mono font-black text-[#0D1B3E]">{item.score}%</p>
                    <p className="text-[9px] font-bold text-[#0D1B3E]/70 truncate hidden sm:block mt-0.5">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* CHART 2: SVG DONUT CHART WITH PASTEL HOVER SEGMENTS */}
            <div className="lg:col-span-5 bg-[#FFFDF7] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] flex flex-col justify-between space-y-4 sm:space-y-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#EDE9FE] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-indigo-300 flex items-center justify-center font-bold shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] flex-shrink-0">
                    <PieIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[#0D1B3E] dark:text-slate-100">
                      Assessment Weightage Donut
                    </h3>
                    <p className="text-[10px] sm:text-[11px] font-bold text-[#0D1B3E]/60 dark:text-slate-300">Score distribution</p>
                  </div>
                </div>
                <span className="text-[9px] sm:text-[10px] font-black uppercase bg-[#FCE7F3] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-pink-300 px-2.5 sm:px-3 py-1 rounded-lg border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] whitespace-nowrap">
                  100% Weight
                </span>
              </div>

              {/* DONUT CHART CONTAINER */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 my-auto">
                <div className="relative w-40 h-40 sm:w-48 sm:h-48 flex items-center justify-center flex-shrink-0 bg-white dark:bg-[#0B1221] rounded-full border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-1">
                  <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
                    {/* Ring Segments: 30% Speaking (Amber), 25% Assessments (Purple), 25% Assignments (Pink), 20% Attendance (Blue) */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#F59E0B"
                      strokeWidth={hoveredSlice === 0 ? "14" : "11"}
                      strokeDasharray={`${0.3 * (2 * Math.PI * 40)} ${2 * Math.PI * 40}`}
                      strokeDashoffset="0"
                      className="cursor-pointer transition-all duration-300"
                      onMouseEnter={() => setHoveredSlice(0)}
                      onMouseLeave={() => setHoveredSlice(null)}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#8B5CF6"
                      strokeWidth={hoveredSlice === 1 ? "14" : "11"}
                      strokeDasharray={`${0.25 * (2 * Math.PI * 40)} ${2 * Math.PI * 40}`}
                      strokeDashoffset={-0.3 * (2 * Math.PI * 40)}
                      className="cursor-pointer transition-all duration-300"
                      onMouseEnter={() => setHoveredSlice(1)}
                      onMouseLeave={() => setHoveredSlice(null)}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#EC4899"
                      strokeWidth={hoveredSlice === 2 ? "14" : "11"}
                      strokeDasharray={`${0.25 * (2 * Math.PI * 40)} ${2 * Math.PI * 40}`}
                      strokeDashoffset={-0.55 * (2 * Math.PI * 40)}
                      className="cursor-pointer transition-all duration-300"
                      onMouseEnter={() => setHoveredSlice(2)}
                      onMouseLeave={() => setHoveredSlice(null)}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#3B82F6"
                      strokeWidth={hoveredSlice === 3 ? "14" : "11"}
                      strokeDasharray={`${0.2 * (2 * Math.PI * 40)} ${2 * Math.PI * 40}`}
                      strokeDashoffset={-0.8 * (2 * Math.PI * 40)}
                      className="cursor-pointer transition-all duration-300"
                      onMouseEnter={() => setHoveredSlice(3)}
                      onMouseLeave={() => setHoveredSlice(null)}
                    />
                  </svg>

                  {/* Centered Donut Value */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <span className="text-xl sm:text-2xl font-black text-[#0D1B3E] dark:text-slate-100 leading-none">
                      {hoveredSlice !== null ? donutSlices[hoveredSlice].score : `${overallAggregateScore}%`}
                    </span>
                    <span className="text-[9px] sm:text-[10px] font-black text-[#0D1B3E]/70 dark:text-slate-300 mt-1 uppercase tracking-wide">
                      {hoveredSlice !== null ? donutSlices[hoveredSlice].name.split(' ')[0] : 'Aggregate'}
                    </span>
                  </div>
                </div>

                {/* Donut Legend with Neo-Brutalist Cards */}
                <div className="space-y-2 flex-1 w-full">
                  {donutSlices.map((slice, idx) => (
                    <Link
                      key={slice.name}
                      href={slice.href}
                      onMouseEnter={() => setHoveredSlice(idx)}
                      onMouseLeave={() => setHoveredSlice(null)}
                      className={`min-h-[44px] p-2.5 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] transition-all duration-150 cursor-pointer flex items-center justify-between text-xs ${hoveredSlice === idx
                        ? 'bg-[#FEF3C7] dark:bg-[#1E293B] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] -translate-y-0.5'
                        : 'bg-white dark:bg-[#0B1221] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] hover:bg-[#FFFDF7] dark:hover:bg-[#1E293B]'
                        }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-3 h-3 rounded-full ${slice.bg} border border-[#0D1B3E] dark:border-[#334155] flex-shrink-0`}></span>
                        <span className="font-black text-[#0D1B3E] dark:text-slate-100 text-[10px] sm:text-[11px] truncate">{slice.name}</span>
                      </div>
                      <span className={`font-mono font-black text-[10px] sm:text-[11px] px-2 py-0.5 rounded-md border-2 ${slice.badge} flex-shrink-0`}>
                        {slice.score}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="p-3 sm:p-3.5 bg-[#D1FAE5] dark:bg-emerald-950/50 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] text-xs text-[#0D1B3E] dark:text-emerald-200 flex items-center justify-between shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
                <span className="font-black flex items-center gap-1.5 text-[11px] sm:text-xs">
                  <ShieldCheck className="w-4 h-4 text-[#0D1B3E] dark:text-emerald-300" />
                  Status:
                </span>
                <span className="font-black flex items-center gap-1 text-[#0D1B3E] dark:text-emerald-200 bg-white dark:bg-[#131C31] px-2.5 py-1 rounded-lg border-2 border-[#0D1B3E] dark:border-[#334155] text-[10px] sm:text-xs">
                  <Check className="w-3.5 h-3.5 text-[#0D1B3E] dark:text-emerald-300 stroke-[3]" />{' '}
                  {!hasAnyEvaluations
                    ? 'Pending'
                    : overallAggregateScore >= 75
                      ? 'On Track'
                      : overallAggregateScore >= 50
                        ? 'In Progress'
                        : 'Needs Attention'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: VERIFIED ATTENDANCE LEDGER */}
      {activeTab === 'ATTENDANCE' && (() => {
        const presentCount = records.filter((r) => r.status === 'PRESENT').length;
        const absentCount = records.filter((r) => r.status === 'ABSENT').length;
        const filteredRecords =
          attendanceFilter === 'ALL'
            ? records
            : records.filter((r) => r.status === attendanceFilter);

        const emptyFilterMessage =
          attendanceFilter === 'ABSENT'
            ? 'No absent sessions recorded.'
            : attendanceFilter === 'PRESENT'
              ? 'No present sessions recorded.'
              : 'No attendance records found for this cohort yet.';

        const renderStatusBadge = (status: AttendanceRecord['status'], compact = false) => {
          const sizeClasses = compact
            ? 'px-2.5 py-0.5 text-[9px]'
            : 'px-3 py-1 text-[10px]';
          if (status === 'ABSENT') {
            return (
              <span className={`inline-flex items-center gap-1 ${sizeClasses} rounded-lg font-black tracking-wider bg-[#FCE7F3] text-[#0D1B3E] border-2 border-[#0D1B3E] uppercase flex-shrink-0`}>
                <XCircle className="w-3 h-3 text-[#0D1B3E]" />
                ABSENT
              </span>
            );
          }
          return (
            <span className={`inline-flex items-center gap-1 ${sizeClasses} rounded-lg font-black tracking-wider bg-[#D1FAE5] text-[#0D1B3E] border-2 border-[#0D1B3E] uppercase flex-shrink-0`}>
              <CheckCircle2 className="w-3 h-3 text-[#0D1B3E]" />
              PRESENT
            </span>
          );
        };

        return (
          <div className="bg-[#FFFDF7] dark:bg-[#131C31] rounded-2xl border border-[#0D1B3E]/15 dark:border-[#334155] overflow-hidden">
            <div className="p-4 sm:p-6 border-b-2 border-[#0D1B3E] dark:border-[#334155] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-black text-[#0D1B3E] dark:text-slate-100">
                    Verified Live Lecture Attendance Ledger
                  </h2>
                  <p className="text-[11px] sm:text-xs font-bold text-[#0D1B3E]/70 dark:text-slate-300 mt-0.5">
                    Session-by-session &amp; date-wise logs for your cohort ({studentInfo.batch})
                  </p>
                </div>

                {/* Compact 3-Stat Summary Strip */}
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-white dark:bg-[#1E293B] px-3 py-2.5 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                    <p className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/60 dark:text-slate-400">Total</p>
                    <p className="text-lg font-black text-[#0D1B3E] dark:text-slate-100 tabular-nums leading-tight mt-0.5">{records.length}</p>
                  </div>
                  <div className="rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#D1FAE5] dark:bg-emerald-950/60 px-3 py-2.5 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                    <p className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/80 dark:text-emerald-300">Present</p>
                    <p className="text-lg font-black text-[#0D1B3E] dark:text-emerald-200 tabular-nums leading-tight mt-0.5">{presentCount}</p>
                  </div>
                  <div className="rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FCE7F3] dark:bg-rose-950/60 px-3 py-2.5 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                    <p className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/80 dark:text-rose-300">Absent</p>
                    <p className="text-lg font-black text-[#0D1B3E] dark:text-rose-200 tabular-nums leading-tight mt-0.5">{absentCount}</p>
                  </div>
                </div>

                {/* Filter Pills */}
                <div className="flex flex-wrap items-center gap-2">
                  {([
                    { id: 'ALL', label: 'All', count: records.length },
                    { id: 'PRESENT', label: 'Present', count: presentCount },
                    { id: 'ABSENT', label: 'Absent', count: absentCount },
                  ] as const).map((pill) => {
                    const isSelected = attendanceFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setAttendanceFilter(pill.id)}
                        className={`min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border-2 border-[#0D1B3E] dark:border-[#334155] ${isSelected
                          ? 'bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]'
                          : 'bg-white dark:bg-[#0B1221] text-[#0D1B3E]/80 dark:text-slate-300 hover:bg-[#FFFDF7] dark:hover:bg-[#1E293B] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]'
                          }`}
                      >
                        <span>{pill.label}</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md border border-[#0D1B3E] dark:border-[#334155] tabular-nums ${isSelected ? 'bg-white dark:bg-[#131C31] text-[#0D1B3E] dark:text-amber-300' : 'bg-[#FFFDF7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-300'
                            }`}
                        >
                          {pill.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mobile Stacked List Cards */}
              <div className="sm:hidden divide-y-2 divide-[#0D1B3E]/15 dark:divide-[#334155] bg-white dark:bg-[#0B1221]">
                {filteredRecords.length === 0 ? (
                  <div className="p-6 text-center text-xs font-bold text-[#0D1B3E]/60 dark:text-slate-400">
                    {emptyFilterMessage}
                  </div>
                ) : (
                  filteredRecords.map((r) => {
                    const pct = Math.max(0, Math.min(100, r.stayPercentage || 0));
                    const barColor =
                      r.status === 'ABSENT'
                        ? 'bg-pink-400'
                        : 'bg-emerald-400';
                    return (
                      <div key={r.id} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-black text-sm text-[#0D1B3E] dark:text-slate-100 leading-snug">{r.sessionTopic}</p>
                            <p className="text-[11px] font-bold text-[#0D1B3E]/70 dark:text-slate-300 flex items-center gap-1 mt-0.5">
                              <User className="w-3 h-3 text-[#0D1B3E] dark:text-slate-400 flex-shrink-0" />
                              <span className="truncate">Faculty: <strong>{r.facultyName || 'Faculty'}</strong></span>
                            </p>
                          </div>
                          {renderStatusBadge(r.status, true)}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#0D1B3E] dark:text-slate-200 pt-2 border-t border-[#0D1B3E]/15 dark:border-[#334155] tabular-nums gap-3">
                          <div>
                            <span className="font-black text-[#0D1B3E] dark:text-slate-100">{r.date}</span>
                            {r.timeSlot && <span className="text-[#0D1B3E]/60 dark:text-slate-400 font-mono font-bold ml-1.5">{r.timeSlot}</span>}
                          </div>
                          <div className="flex flex-col items-end gap-1 min-w-[120px]">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold"><strong className="text-[#0D1B3E] dark:text-slate-100">{r.stayMins}</strong> / {r.durationMins} mins</span>
                              <span className="font-mono font-black text-[#0D1B3E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-[#1E293B] px-1.5 py-0.5 rounded border border-[#0D1B3E] dark:border-[#334155]">
                                {pct}%
                              </span>
                            </div>
                            <div className="w-full h-2 bg-[#FFFDF7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] rounded-full overflow-hidden">
                              <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden sm:block overflow-x-auto bg-white dark:bg-[#0B1221]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FEF3C7] dark:bg-[#1E293B] border-b-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 font-black uppercase tracking-wider text-xs">
                    <tr>
                      <th className="p-3.5 pl-6">Date &amp; Time Slot</th>
                      <th className="p-3.5">Session Topic &amp; Faculty</th>
                      <th className="p-3.5">Stay Duration &amp; %</th>
                      <th className="p-3.5">Verification</th>
                      <th className="p-3.5 pr-6 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0D1B3E]/15 dark:divide-[#334155]">
                    {filteredRecords.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center font-bold text-[#0D1B3E]/60 dark:text-slate-400">
                          {emptyFilterMessage}
                        </td>
                      </tr>
                    ) : (
                      filteredRecords.map((r) => {
                        const pct = Math.max(0, Math.min(100, r.stayPercentage || 0));
                        const barColor =
                          r.status === 'ABSENT'
                            ? 'bg-pink-400'
                            : 'bg-emerald-400';
                        return (
                          <tr key={r.id} className="hover:bg-[#FFFDF7] dark:hover:bg-[#1E293B]/60 transition-colors">
                            <td className="p-3.5 pl-6 font-bold text-[#0D1B3E] dark:text-slate-100 tabular-nums whitespace-nowrap">
                              <p className="font-black text-[#0D1B3E] dark:text-slate-100">{r.date}</p>
                              {r.timeSlot && <p className="text-[11px] text-[#0D1B3E]/60 dark:text-slate-400 font-mono">{r.timeSlot}</p>}
                            </td>
                            <td className="p-3.5 space-y-0.5">
                              <p className="font-black text-[#0D1B3E] dark:text-slate-100 leading-snug">{r.sessionTopic}</p>
                              <p className="text-[11px] text-[#0D1B3E]/70 dark:text-slate-300 flex items-center gap-1 font-bold">
                                <User className="w-3 h-3 text-[#0D1B3E] dark:text-slate-400" />
                                <span>Faculty: <strong>{r.facultyName || 'Faculty'}</strong></span>
                              </p>
                            </td>
                            <td className="p-3.5 text-[#0D1B3E] dark:text-slate-200 tabular-nums min-w-[160px]">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-bold"><strong className="text-[#0D1B3E] dark:text-slate-100">{r.stayMins}</strong> / {r.durationMins} mins</span>
                                <span className="font-mono font-black text-[#0D1B3E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-[#1E293B] px-1.5 py-0.5 rounded border border-[#0D1B3E] dark:border-[#334155] text-[11px]">
                                  {pct}%
                                </span>
                              </div>
                              <div className="w-full h-2 bg-[#FFFDF7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] rounded-full overflow-hidden">
                                <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                              </div>
                            </td>
                            <td className="p-3.5 text-[11px] text-[#0D1B3E] dark:text-slate-100">
                              <span className="inline-flex items-center gap-1 text-[#0D1B3E] dark:text-sky-300 font-black bg-[#E0F2FE] dark:bg-[#1E293B] px-2 py-0.5 rounded border border-[#0D1B3E] dark:border-[#334155]">
                                <ShieldCheck className="w-3.5 h-3.5 text-[#0D1B3E] dark:text-sky-300" /> Verified
                              </span>
                            </td>
                            <td className="p-3.5 pr-6 text-right">
                              {renderStatusBadge(r.status)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
              </div>
        );
      })()}

            {/* VIEW 3: ONLINE ASSESSMENTS (LRW) */}
            {activeTab === 'ASSESSMENTS' && (
              <div className="bg-[#FFFDF7] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155] gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-[#0D1B3E] dark:text-slate-100">
                      Continuous Online Assessments (LRW)
                    </h3>
                    <p className="text-[11px] sm:text-xs font-bold text-[#0D1B3E]/70 dark:text-slate-300">
                      Listening, Reading, and Writing competencies
                    </p>
                  </div>
                  <Link
                    href="/exams"
                    className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 bg-[#EDE9FE] hover:bg-[#FEF3C7] dark:bg-[#1E293B] dark:hover:bg-[#334155] text-[#0D1B3E] dark:text-slate-100 border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-black transition-all shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-center gap-1.5 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                  >
                    <span>Go to Exams Portal</span>
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>

                {lrwAssessments.length === 0 ? (
                  <div className="p-8 text-center bg-white dark:bg-[#0B1221] rounded-2xl border-2 border-dashed border-[#0D1B3E]/40 dark:border-[#334155] space-y-2">
                    <BookOpen className="w-8 h-8 text-[#0D1B3E]/40 dark:text-slate-500 mx-auto" />
                    <p className="text-sm font-black text-[#0D1B3E] dark:text-slate-100">No Continuous Online Assessments Scheduled</p>
                    <p className="text-xs font-bold text-[#0D1B3E]/60 dark:text-slate-400">Assessments will appear here once scheduled by the Academic Manager.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-1">
                    {lrwAssessments.map((asmt, idx) => {
                      const isCompleted = asmt?.status === 'COMPLETED';
                      const isGraded = asmt?.status === 'GRADED' || (isCompleted && asmt?.score !== undefined && asmt?.score !== null);

                      return (
                        <div key={asmt.id || idx} className="p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-white dark:bg-[#1E293B] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-2.5 flex flex-col justify-between">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black px-2.5 py-0.5 rounded-lg bg-[#E0F2FE] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-sky-300 border-2 border-[#0D1B3E] dark:border-[#334155] tabular-nums">
                                0{idx + 1}
                              </span>
                              <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-lg border-2 border-[#0D1B3E] dark:border-[#334155] ${isGraded
                                ? 'bg-[#D1FAE5] dark:bg-emerald-950/60 text-[#0D1B3E] dark:text-emerald-300'
                                : isCompleted
                                  ? 'bg-[#EDE9FE] dark:bg-indigo-950/60 text-[#0D1B3E] dark:text-indigo-300'
                                  : 'bg-[#FEF3C7] dark:bg-amber-950/60 text-[#0D1B3E] dark:text-amber-300'
                                }`}>
                                {isGraded ? 'Graded' : isCompleted ? 'Completed' : 'Pending'}
                              </span>
                            </div>
                            <h4 className="text-xs sm:text-sm font-black text-[#0D1B3E] dark:text-slate-100 line-clamp-2">
                              {asmt?.title || `Assessment 0${idx + 1}`}
                            </h4>
                            <div className="text-[11px] font-bold text-[#0D1B3E]/70 dark:text-slate-300 space-y-0.5 tabular-nums">
                              <p>Total Marks: <strong className="text-[#0D1B3E] dark:text-slate-100">{asmt?.totalMarks ?? 0}</strong></p>
                              <p>Passing: <strong className="text-[#0D1B3E] dark:text-slate-100">{asmt?.passingMarks ?? 0}</strong></p>
                              {(isCompleted || isGraded) && (
                                <p>Score: <strong className="text-[#0D1B3E] dark:text-emerald-300 bg-[#D1FAE5] dark:bg-emerald-950/60 px-1.5 py-0.5 rounded border border-[#0D1B3E] dark:border-[#334155]">{asmt?.score ?? 0} / {asmt?.totalMarks ?? 0}</strong></p>
                              )}
                            </div>
                            {asmt?.feedback && (
                              <p className="text-[11px] font-medium text-[#0D1B3E] dark:text-slate-200 bg-[#FFFDF7] dark:bg-[#0B1221] p-2 rounded-lg border-2 border-[#0D1B3E]/20 dark:border-[#334155] line-clamp-2">
                                {asmt.feedback}
                              </p>
                            )}
                          </div>
                          <div className="pt-2 border-t-2 border-[#0D1B3E]/15 dark:border-[#334155] text-right">
                            <span className="text-[11px] font-black text-[#0D1B3E] dark:text-slate-200">
                              {isCompleted || isGraded ? 'Recorded in LMS' : 'Action Required'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

{/* VIEW 4: ASSIGNMENTS STATUS */ }
{
  activeTab === 'ASSIGNMENTS' && (
    <div className="bg-[#FFFDF7] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155] gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-black text-[#0D1B3E] dark:text-slate-100">
            LSRW Assignments
          </h3>
          <p className="text-[11px] sm:text-xs font-bold text-[#0D1B3E]/70 dark:text-slate-300">
            Assigned by Academic Manager and verified by Faculty Tutor
          </p>
        </div>
        <Link
          href="/assignments"
          className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 bg-[#FEF3C7] hover:bg-[#D1FAE5] dark:bg-[#1E293B] dark:hover:bg-[#334155] text-[#0D1B3E] dark:text-slate-100 border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-black transition-all shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-center gap-1.5 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          <span>Open Assignments Studio</span>
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 pt-1">
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FFFDF5] dark:bg-[#1E293B] border border-[#0D1B3E]/15 dark:border-[#334155] space-y-1">
          <span className="text-[10px] uppercase font-black text-[#0D1B3E]/60 dark:text-slate-400">Total Assigned</span>
          <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] dark:text-slate-100 tabular-nums">{assignments.length}</p>
          <p className="text-[11px] font-bold text-[#0D1B3E]/70 dark:text-slate-300">Active homework tasks</p>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#E0F2FE] dark:bg-[#1E293B] border border-[#0D1B3E]/15 dark:border-[#334155] space-y-1">
          <span className="text-[10px] uppercase font-black text-[#0D1B3E]/70 dark:text-sky-300">Completion Score</span>
          <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] dark:text-slate-100 tabular-nums">{assignmentScore}%</p>
          <p className="text-[11px] font-bold text-[#0D1B3E]/70 dark:text-slate-300">Based on submitted tasks</p>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#EDE9FE] dark:bg-[#1E293B] border border-[#0D1B3E]/15 dark:border-[#334155] space-y-1">
          <span className="text-[10px] uppercase font-black text-[#0D1B3E]/70 dark:text-indigo-300">Faculty Review</span>
          <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] dark:text-slate-100">
            {assignments.length === 0
              ? 'Pending'
              : completedAssignments === totalAssignments
                ? 'Verified'
                : `${completedAssignments}/${totalAssignments}`}
          </p>
          <p className="text-[11px] font-bold text-[#0D1B3E]/70 dark:text-slate-300">Synchronized with gradebook</p>
        </div>
      </div>

      {/* 4-Skill LSRW Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
        {[
          { label: 'Listening', stats: listeningStats, bg: 'bg-[#E0F2FE] dark:bg-[#1E293B]' },
          { label: 'Speaking', stats: speakingStats, bg: 'bg-[#FEF3C7] dark:bg-[#1E293B]' },
          { label: 'Reading', stats: readingStats, bg: 'bg-[#EDE9FE] dark:bg-[#1E293B]' },
          { label: 'Writing', stats: writingStats, bg: 'bg-[#FCE7F3] dark:bg-[#1E293B]' },
        ].map((item) => (
          <div key={item.label} className={`p-3 sm:p-3.5 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] ${item.bg} flex items-center justify-between gap-2`}>
            <div className="min-w-0">
              <p className="text-[11px] font-black text-[#0D1B3E] dark:text-slate-100 truncate">{item.label}</p>
              <p className="text-xs font-extrabold text-[#0D1B3E]/80 dark:text-slate-300 tabular-nums mt-0.5">
                {item.stats.completed} / {item.stats.total}
              </p>
            </div>
            <span className="text-sm sm:text-base font-black tabular-nums text-[#0D1B3E] dark:text-amber-300">
              {item.stats.pct}%
            </span>
          </div>
        ))}
      </div>

      {assignments.length === 0 ? (
        <div className="p-8 text-center bg-white dark:bg-[#0B1221] rounded-2xl border-2 border-dashed border-[#0D1B3E]/40 dark:border-[#334155] space-y-2">
          <FileText className="w-8 h-8 text-[#0D1B3E]/40 dark:text-slate-500 mx-auto" />
          <p className="text-sm font-black text-[#0D1B3E] dark:text-slate-100">No Assignments Assigned Yet</p>
          <p className="text-xs font-bold text-[#0D1B3E]/60 dark:text-slate-400">Homework and LSRW tasks will appear here once assigned.</p>
        </div>
      ) : (
        <div className="space-y-3 pt-1">
          {(() => {
            const sessionMap = new Map<number, any[]>();
            assignments.forEach((a) => {
              const explicitNum = typeof a?.sessionNumber === 'number' && !Number.isNaN(a.sessionNumber) ? a.sessionNumber : null;
              const match = String(a?.sessionTitle || a?.title || '').match(/session\s*(\d+)/i);
              const sessionNum = explicitNum ?? (match ? parseInt(match[1], 10) : 1);
              const list = sessionMap.get(sessionNum) || [];
              list.push(a);
              sessionMap.set(sessionNum, list);
            });

            const sortedSessions = Array.from(sessionMap.entries()).sort((a, b) => a[0] - b[0]);
            const skills: Array<{ key: 'LISTENING' | 'SPEAKING' | 'READING' | 'WRITING'; label: string }> = [
              { key: 'LISTENING', label: 'Listening' },
              { key: 'SPEAKING', label: 'Speaking' },
              { key: 'READING', label: 'Reading' },
              { key: 'WRITING', label: 'Writing' },
            ];

            return sortedSessions.map(([sessionNum, sessionItems]) => {
              const skillCards = skills.map((sk) => {
                const matched = sessionItems.find((a) => {
                  const tag = String(a?.skill || a?.type || a?.category || a?.title || '').toUpperCase();
                  return tag.includes(sk.key);
                });
                const rawStatus = String(matched?.status || '').toUpperCase();
                const isGraded = Boolean(matched) && (rawStatus === 'GRADED' || (matched?.score !== undefined && matched?.score !== null && Number(matched.score) > 0));
                const isSubmitted = Boolean(matched) && (isGraded || rawStatus === 'SUBMITTED' || rawStatus === 'COMPLETED' || (matched?.submissionCount > 0));
                const statusLabel = isGraded ? 'Graded' : isSubmitted ? 'Submitted' : 'Pending';
                return { ...sk, matched, isGraded, isSubmitted, statusLabel };
              });

              const completedInSession = skillCards.filter((c) => c.isSubmitted).length;

              return (
                <div key={sessionNum} className="p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-white dark:bg-[#0B1221] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155]">
                    <h4 className="text-xs sm:text-sm font-black text-[#0D1B3E] dark:text-slate-100">
                      Session {sessionNum}
                    </h4>
                    <span className="text-[11px] font-black text-[#0D1B3E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-[#1E293B] px-2.5 py-0.5 rounded-lg border border-[#0D1B3E] dark:border-[#334155] tabular-nums">
                      {completedInSession} / 4 LSRW completed
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {skillCards.map((c) => (
                      <div key={c.key} className="p-3 rounded-xl bg-[#FFFDF7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] space-y-1.5 flex flex-col justify-between">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-black text-[#0D1B3E] dark:text-slate-100">{c.label}</span>
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border border-[#0D1B3E] dark:border-[#334155] flex-shrink-0 ${c.isGraded
                            ? 'bg-[#D1FAE5] dark:bg-emerald-950/60 text-[#0D1B3E] dark:text-emerald-300'
                            : c.isSubmitted
                              ? 'bg-[#E0F2FE] dark:bg-sky-950/60 text-[#0D1B3E] dark:text-sky-300'
                              : 'bg-[#FEF3C7] dark:bg-amber-950/60 text-[#0D1B3E] dark:text-amber-300'
                            }`}>
                            {c.statusLabel}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-[#0D1B3E]/70 dark:text-slate-300 line-clamp-1">
                          {c.matched?.title || (c.matched ? `${c.label} task` : 'Not assigned')}
                        </p>
                        {c.isGraded && (
                          <p className="text-[11px] font-black text-[#0D1B3E] dark:text-emerald-300 tabular-nums">
                            Score: {c.matched.score}/{c.matched?.totalMarks ?? 100}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            });
          })()}
        </div>
      )}
    </div>
  )
}

{/* VIEW 5: SPEAKING EXAM */ }
{
  activeTab === 'SPEAKING' && (
    <div className="bg-[#FFFDF7] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155] gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-black text-[#0D1B3E] dark:text-slate-100">
            1-on-1 Oral Speaking Viva Examination
          </h3>
          <p className="text-[11px] sm:text-xs font-bold text-[#0D1B3E]/70 dark:text-slate-300">
            Live WebRTC face-to-face defense with assigned faculty tutor
          </p>
        </div>
        <Link
          href="/exams"
          className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 bg-[#D1FAE5] hover:bg-[#FEF3C7] dark:bg-[#1E293B] dark:hover:bg-[#334155] text-[#0D1B3E] dark:text-slate-100 border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-black transition-all shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-center gap-1.5 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          <span>Go to Speaking Stage</span>
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>

      {!speakingExam ? (
        <div className="p-8 text-center bg-white dark:bg-[#0B1221] rounded-2xl border-2 border-dashed border-[#0D1B3E]/40 dark:border-[#334155] space-y-2">
          <Mic className="w-8 h-8 text-[#0D1B3E]/40 dark:text-slate-500 mx-auto" />
          <p className="text-sm font-black text-[#0D1B3E] dark:text-slate-100">No Speaking Viva Scheduled Yet</p>
          <p className="text-xs font-bold text-[#0D1B3E]/60 dark:text-slate-400">Your 1-on-1 oral defense status, score, and faculty feedback will appear here once scheduled.</p>
        </div>
      ) : (
        <div className="p-4 sm:p-6 rounded-2xl bg-[#E0F2FE] dark:bg-[#1E293B] border border-[#0D1B3E]/15 dark:border-[#334155] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Video className="w-5 h-5 text-[#0D1B3E] dark:text-sky-300" />
              <strong className="text-sm font-black text-[#0D1B3E] dark:text-slate-100">{speakingExam.title || '1-on-1 Oral Speaking Viva'}</strong>
            </div>
            <span className={`px-3 py-1 rounded-lg text-[11px] font-black border-2 border-[#0D1B3E] dark:border-[#334155] self-start sm:self-auto ${speakingExam.status === 'COMPLETED'
              ? 'bg-[#D1FAE5] dark:bg-emerald-950/60 text-[#0D1B3E] dark:text-emerald-300'
              : 'bg-white dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100'
              }`}>
              {speakingExam.status === 'COMPLETED' ? 'Completed' : 'Pending'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1 tabular-nums">
            <div className="bg-white dark:bg-[#0B1221] p-3 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155]">
              <span className="text-[10px] uppercase font-black text-[#0D1B3E]/60 dark:text-slate-400 block">Score</span>
              <span className="text-base font-black text-[#0D1B3E] dark:text-slate-100">
                {speakingExam.status === 'COMPLETED' ? `${speakingScore} / ${speakingExam.totalMarks ?? 100}` : 'Pending'}
              </span>
            </div>
            <div className="bg-white dark:bg-[#0B1221] p-3 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155]">
              <span className="text-[10px] uppercase font-black text-[#0D1B3E]/60 dark:text-slate-400 block">Passing</span>
              <span className="text-base font-black text-[#0D1B3E] dark:text-slate-100">{speakingExam.passingMarks ?? 50}</span>
            </div>
            <div className="bg-white dark:bg-[#0B1221] p-3 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] col-span-2 sm:col-span-1">
              <span className="text-[10px] uppercase font-black text-[#0D1B3E]/60 dark:text-slate-400 block">Evaluation</span>
              <span className="text-xs font-black text-[#0D1B3E] dark:text-slate-100">
                {speakingExam.status === 'COMPLETED' ? 'CEFR Evaluated' : 'Awaiting Viva'}
              </span>
            </div>
          </div>
          {speakingExam.feedback && (
            <p className="text-xs font-medium text-[#0D1B3E] dark:text-slate-200 bg-white dark:bg-[#0B1221] p-3 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] leading-relaxed">
              <strong>Faculty Feedback:</strong> {speakingExam.feedback}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
          </div >
        );
      }
