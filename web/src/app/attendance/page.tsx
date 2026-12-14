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
    } catch {}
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
      } catch {}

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
    { skill: 'Listening', score: listeningStats.pct, target: 100, color: '#3B82F6', ringColor: 'stroke-blue-500', fillBg: 'bg-blue-500', gradient: 'from-blue-500 to-indigo-600', badgeBg: 'bg-blue-50 text-blue-700 border-blue-200', desc: `${listeningStats.completed} / ${listeningStats.total} sessions completed` },
    { skill: 'Speaking', score: speakingStats.total > 0 ? speakingStats.pct : speakingScore, target: 100, color: '#F59E0B', ringColor: 'stroke-amber-500', fillBg: 'bg-amber-500', gradient: 'from-amber-500 to-orange-600', badgeBg: 'bg-amber-50 text-amber-700 border-amber-200', desc: speakingStats.total > 0 ? `${speakingStats.completed} / ${speakingStats.total} sessions completed` : 'Live tutor viva & AI speaking' },
    { skill: 'Reading', score: readingStats.pct, target: 100, color: '#8B5CF6', ringColor: 'stroke-purple-500', fillBg: 'bg-purple-500', gradient: 'from-purple-500 to-indigo-600', badgeBg: 'bg-purple-50 text-purple-700 border-purple-200', desc: `${readingStats.completed} / ${readingStats.total} sessions completed` },
    { skill: 'Writing', score: writingStats.pct, target: 100, color: '#EC4899', ringColor: 'stroke-pink-500', fillBg: 'bg-pink-500', gradient: 'from-pink-500 to-rose-600', badgeBg: 'bg-pink-50 text-pink-700 border-pink-200', desc: `${writingStats.completed} / ${writingStats.total} sessions completed` },
  ];

  // Donut Chart Slices (Computed circumference = 2 * PI * 42 ~= 263.89)
  const donutSlices = [
    { name: '1-on-1 Speaking Viva', pct: 30, color: '#F59E0B', bg: 'bg-amber-500', stroke: '#F59E0B', badge: 'bg-amber-50 text-amber-700 border-amber-200', score: `${speakingScore}/100`, href: '/speaking-practice' },
    { name: 'Continuous LRW Assessments', pct: 25, color: '#8B5CF6', bg: 'bg-purple-500', stroke: '#8B5CF6', badge: 'bg-purple-50 text-purple-700 border-purple-200', score: `${assessmentRate}%`, href: '/exams' },
    { name: 'Studio Assignments', pct: 25, color: '#EC4899', bg: 'bg-pink-500', stroke: '#EC4899', badge: 'bg-pink-50 text-pink-700 border-pink-200', score: `${assignmentScore}%`, href: '/assignments' },
    { name: 'Live Class Attendance', pct: 20, color: '#3B82F6', bg: 'bg-blue-500', stroke: '#3B82F6', badge: 'bg-blue-50 text-blue-700 border-blue-200', score: `${attendanceRate}%`, href: '/live-classes' },
  ];

  const CIRCUMFERENCE = 263.89;

  return (
    <div className="space-y-4 sm:space-y-6 pb-6 font-sans text-slate-900 max-w-7xl mx-auto">
      {/* TOP HEADER BANNER */}
      <div className="relative overflow-hidden bg-white border border-slate-200/80 p-4 sm:p-7 rounded-2xl sm:rounded-3xl shadow-xs space-y-4 sm:space-y-5">
        {/* Subtle decorative glowing background blurs */}
        <div className="absolute -top-16 -right-16 w-48 sm:w-64 h-48 sm:h-64 bg-blue-100/50 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-48 sm:w-64 h-48 sm:h-64 bg-purple-100/50 rounded-full blur-3xl pointer-events-none" />

        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs">
                Student Analytics
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                CEFR Certified
              </span>
            </div>
            <h1 className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight leading-snug">
              Academic Results & Analytics
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{studentInfo.college}</span>
              <span className="text-slate-300">•</span>
              <span>{studentInfo.batch}</span>
              <span className="text-slate-300">•</span>
              <span className="text-blue-600 font-bold">{studentInfo.course}</span>
            </p>
          </div>
        </div>

        {/* NAVIGATION TABS (Mobile Segmented Slider Control) */}
        <div className="pt-2 border-t border-slate-100">
          {/* Mobile view: Modern pill segments bar */}
          <div className="flex sm:hidden bg-slate-100/90 p-1 rounded-2xl gap-1 overflow-x-auto scrollbar-none">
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
                  className={`flex-1 min-w-[64px] py-2 px-1 rounded-xl transition-all duration-200 flex flex-col items-center justify-center gap-1 cursor-pointer ${
                    isActive
                      ? 'bg-white text-blue-600 shadow-sm font-black'
                      : 'text-slate-500 hover:text-slate-800 font-bold'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-blue-600 stroke-[2.5]' : 'text-slate-400'}`} />
                  <span className="text-[10px] leading-none whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Desktop & Tablet view */}
          <div className="hidden sm:flex items-center gap-2 overflow-x-auto text-xs font-bold scrollbar-none">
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
                  className={`px-4 py-2.5 rounded-xl transition-all duration-200 flex items-center gap-2 whitespace-nowrap cursor-pointer text-xs ${
                    isActive
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/25 font-black scale-[1.02]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-bold'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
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
            <div className="lg:col-span-7 bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 p-4 sm:p-7 shadow-xs space-y-4 sm:space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold shadow-sm shadow-blue-500/20 flex-shrink-0">
                    <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-800">
                      LSRW 4-Pillars Competency
                    </h3>
                    <p className="text-[10px] sm:text-[11px] text-slate-400">
                      Listening, Reading, Writing & Viva
                    </p>
                  </div>
                </div>
                <span className="text-[10px] sm:text-xs font-mono font-black bg-gradient-to-r from-blue-50 to-indigo-50 text-blue-700 px-2.5 sm:px-3 py-1 rounded-xl border border-blue-200 shadow-2xs">
                  Target: 100
                </span>
              </div>

              {/* VERTICAL BAR CHART VISUALIZATION */}
              <div className="h-56 sm:h-68 pt-6 px-1 sm:px-6 flex items-end justify-between gap-2 sm:gap-8 border-b border-slate-200 relative">
                {/* Horizontal reference grid lines */}
                <div className="absolute inset-x-0 top-0 border-b border-dashed border-slate-200/80 text-[9px] sm:text-[10px] text-slate-400 font-mono flex items-center justify-between"><span>100</span><span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-slate-400 font-bold hidden sm:inline">Max Target</span></div>
                <div className="absolute inset-x-0 top-1/4 border-b border-dashed border-slate-200/80 text-[9px] sm:text-[10px] text-slate-400 font-mono">75</div>
                <div className="absolute inset-x-0 top-2/4 border-b border-dashed border-amber-300/60 text-[9px] sm:text-[10px] text-amber-600 font-mono flex items-center justify-between"><span>50 (Pass)</span><span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-amber-500 font-bold hidden sm:inline">Threshold</span></div>
                <div className="absolute inset-x-0 top-3/4 border-b border-dashed border-slate-200/80 text-[9px] sm:text-[10px] text-slate-400 font-mono">25</div>

                {lsrwMetrics.map((item) => {
                  const heightPercent = item.score;
                  return (
                    <div key={item.skill} className="flex-1 flex flex-col items-center h-full justify-end z-10 group">
                      {/* Hover Tooltip */}
                      <div className="opacity-0 group-hover:opacity-100 transition-all duration-200 -translate-y-1 group-hover:translate-y-0 mb-1 sm:mb-2 px-2 sm:px-3 py-1 bg-slate-900 text-white text-[9px] sm:text-[11px] font-black rounded-lg sm:rounded-xl pointer-events-none shadow-xl whitespace-nowrap flex items-center gap-1">
                        <span className={`w-1.5 h-1.5 rounded-full ${item.fillBg}`}></span>
                        <span>{item.score}/100</span>
                      </div>

                      {/* Animated Column Bar */}
                      <div className="w-full max-w-[42px] sm:max-w-[58px] bg-slate-100/80 rounded-t-xl sm:rounded-t-2xl h-full flex items-end p-1 overflow-hidden relative shadow-inner">
                        <div
                          className={`w-full rounded-t-lg sm:rounded-t-xl bg-gradient-to-t ${item.gradient} transition-all duration-700 ease-out group-hover:brightness-110 shadow-md flex items-start justify-center pt-1.5 sm:pt-2 relative`}
                          style={{ height: `${heightPercent}%` }}
                        >
                          <span className="text-[10px] sm:text-[11px] font-black text-white font-mono drop-shadow-md">
                            {item.score}
                          </span>
                        </div>
                      </div>

                      {/* Bar Footer Label */}
                      <span className="text-[10px] sm:text-xs font-black text-slate-800 mt-2 sm:mt-3 text-center leading-tight">
                        {item.skill.split(' ')[0]}
                      </span>
                      <span className={`text-[8px] sm:text-[9px] mt-0.5 px-1.5 sm:px-2 py-0.5 rounded font-extrabold uppercase border ${item.badgeBg}`}>
                        {item.score >= 85 ? 'Strong' : item.score > 0 ? 'Active' : 'Pending'}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Chart Legend with Colorful Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-1">
                {lsrwMetrics.map((item) => (
                  <div key={item.skill} className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-slate-50/80 border border-slate-200/90 text-xs">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className={`w-2 h-2 rounded-full ${item.fillBg}`}></span>
                      <strong className="text-slate-800 text-[10px] sm:text-[11px] truncate">{item.skill.split(' ')[0]}</strong>
                    </div>
                    <p className="text-[11px] font-mono font-black text-slate-900">{item.score}%</p>
                    <p className="text-[9px] text-slate-400 truncate hidden sm:block mt-0.5">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* CHART 2: SVG DONUT CHART WITH COLORFUL HOVER SEGMENTS */}
            <div className="lg:col-span-5 bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 p-4 sm:p-7 shadow-xs flex flex-col justify-between space-y-4 sm:space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-purple-600 to-pink-600 text-white flex items-center justify-center font-bold shadow-sm shadow-purple-500/20 flex-shrink-0">
                    <PieIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-800">
                      Assessment Weightage Donut
                    </h3>
                    <p className="text-[10px] sm:text-[11px] text-slate-400">Score distribution</p>
                  </div>
                </div>
                <span className="text-[9px] sm:text-[10px] font-black uppercase bg-gradient-to-r from-purple-100 to-pink-100 text-purple-900 px-2.5 sm:px-3 py-1 rounded-xl border border-purple-200">
                  100% Weight
                </span>
              </div>

              {/* DONUT CHART CONTAINER */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 my-auto">
                <div className="relative w-40 h-40 sm:w-48 sm:h-48 flex items-center justify-center flex-shrink-0">
                  <svg className="w-40 h-40 sm:w-48 sm:h-48 -rotate-90 transform" viewBox="0 0 100 100">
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
                    <span className="text-xl sm:text-2xl font-black text-slate-900 leading-none">
                      {hoveredSlice !== null ? `${donutSlices[hoveredSlice].pct}%` : `${overallAggregateScore}%`}
                    </span>
                    <span className="text-[9px] sm:text-[10px] font-black text-slate-500 mt-1 uppercase tracking-wide">
                      {hoveredSlice !== null ? donutSlices[hoveredSlice].name.split(' ')[0] : 'Aggregate'}
                    </span>
                  </div>
                </div>

                {/* Donut Legend with Vibrant Cards */}
                <div className="space-y-1.5 sm:space-y-2 flex-1 w-full">
                  {donutSlices.map((slice, idx) => (
                    <Link
                      key={slice.name}
                      href={slice.href}
                      onMouseEnter={() => setHoveredSlice(idx)}
                      onMouseLeave={() => setHoveredSlice(null)}
                      className={`p-2 sm:p-2.5 rounded-xl sm:rounded-2xl border transition-all duration-200 cursor-pointer flex items-center justify-between text-xs ${
                        hoveredSlice === idx
                          ? 'bg-slate-100 border-slate-400 shadow-sm scale-[1.01]'
                          : 'bg-slate-50/70 border-slate-200/90 hover:bg-slate-100/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full ${slice.bg} shadow-2xs`}></span>
                        <span className="font-bold text-slate-800 text-[10px] sm:text-[11px]">{slice.name}</span>
                      </div>
                      <span className={`font-mono font-black text-[10px] sm:text-[11px] px-2 py-0.5 rounded-md border ${slice.badge}`}>
                        {slice.score}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="p-3 sm:p-3.5 bg-gradient-to-r from-blue-50/90 via-indigo-50/90 to-purple-50/90 rounded-xl sm:rounded-2xl border border-blue-200/80 text-xs text-blue-900 flex items-center justify-between shadow-2xs">
                <span className="font-extrabold flex items-center gap-1 text-[11px] sm:text-xs">
                  <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600" />
                  Status:
                </span>
                <span className="font-black flex items-center gap-1 text-blue-800 bg-white px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg sm:rounded-xl shadow-2xs border border-blue-200 text-[10px] sm:text-xs">
                  <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-blue-600 stroke-[3]" />{' '}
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
              <span className={`inline-flex items-center gap-1 ${sizeClasses} rounded-full font-black tracking-wider bg-rose-100 text-rose-800 border border-rose-200 uppercase flex-shrink-0`}>
                <XCircle className="w-3 h-3 text-rose-600" />
                ABSENT
              </span>
            );
          }
          return (
            <span className={`inline-flex items-center gap-1 ${sizeClasses} rounded-full font-black tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200 uppercase flex-shrink-0`}>
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              PRESENT
            </span>
          );
        };

        return (
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Verified Live Lecture Attendance Ledger
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                  Session-by-session &amp; date-wise logs for your cohort ({studentInfo.batch})
                </p>
              </div>
              <span className="text-xs font-mono font-bold bg-slate-100 text-slate-700 px-3 py-1 rounded-xl border border-slate-200 self-start sm:self-auto tabular-nums">
                {filteredRecords.length} of {records.length} Sessions
              </span>
            </div>

            {/* Compact 3-Stat Summary Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total</p>
                <p className="text-lg font-black text-slate-900 tabular-nums leading-tight mt-0.5">{records.length}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Present</p>
                <p className="text-lg font-black text-emerald-800 tabular-nums leading-tight mt-0.5">{presentCount}</p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Absent</p>
                <p className="text-lg font-black text-rose-800 tabular-nums leading-tight mt-0.5">{absentCount}</p>
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full tabular-nums ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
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
          <div className="sm:hidden divide-y divide-slate-100">
            {filteredRecords.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                {emptyFilterMessage}
              </div>
            ) : (
              filteredRecords.map((r) => {
                const pct = Math.max(0, Math.min(100, r.stayPercentage || 0));
                const barColor =
                  r.status === 'ABSENT'
                    ? 'bg-rose-500'
                    : 'bg-emerald-500';
                return (
                <div key={r.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-extrabold text-sm text-slate-900 leading-snug">{r.sessionTopic}</p>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <User className="w-3 h-3 text-blue-500 flex-shrink-0" />
                        <span className="truncate">Faculty: <strong>{r.facultyName || 'Faculty'}</strong></span>
                      </p>
                    </div>
                    {renderStatusBadge(r.status, true)}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1.5 border-t border-slate-100 tabular-nums gap-3">
                    <div>
                      <span className="font-bold text-slate-800">{r.date}</span>
                      {r.timeSlot && <span className="text-slate-400 font-mono ml-1.5">{r.timeSlot}</span>}
                    </div>
                    <div className="flex flex-col items-end gap-1 min-w-[120px]">
                      <div className="flex items-center gap-1.5">
                        <span><strong className="text-slate-800">{r.stayMins}</strong> / {r.durationMins} mins</span>
                        <span className="font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                          {pct}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-xs">
                <tr>
                  <th className="p-3 pl-6">Date &amp; Time Slot</th>
                  <th className="p-3">Session Topic &amp; Faculty</th>
                  <th className="p-3">Stay Duration &amp; %</th>
                  <th className="p-3">Verification</th>
                  <th className="p-3 pr-6 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      {emptyFilterMessage}
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((r) => {
                    const pct = Math.max(0, Math.min(100, r.stayPercentage || 0));
                    const barColor =
                      r.status === 'ABSENT'
                        ? 'bg-rose-500'
                        : 'bg-emerald-500';
                    return (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-3 pl-6 font-medium text-slate-700 tabular-nums whitespace-nowrap">
                        <p className="font-bold text-slate-900">{r.date}</p>
                        {r.timeSlot && <p className="text-[11px] text-slate-400 font-mono">{r.timeSlot}</p>}
                      </td>
                      <td className="p-3 space-y-0.5">
                        <p className="font-extrabold text-slate-900 leading-snug">{r.sessionTopic}</p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1 font-medium">
                          <User className="w-3 h-3 text-blue-500" />
                          <span>Faculty: <strong>{r.facultyName || 'Faculty'}</strong></span>
                        </p>
                      </td>
                      <td className="p-3 text-slate-600 tabular-nums min-w-[160px]">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span><strong className="text-slate-800">{r.stayMins}</strong> / {r.durationMins} mins</span>
                          <span className="font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 text-[11px]">
                            {pct}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                      <td className="p-3 text-[11px] text-slate-500">
                        <span className="flex items-center gap-1 text-slate-700 font-semibold">
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-600" /> Verified
                        </span>
                      </td>
                      <td className="p-3 pr-6 text-right">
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
        );
      })()}

      {/* VIEW 3: ONLINE ASSESSMENTS (LRW) */}
      {activeTab === 'ASSESSMENTS' && (
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Continuous Online Assessments (LRW)
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500">
                Listening, Reading, and Writing competencies
              </p>
            </div>
            <Link
              href="/exams"
              className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black transition-all shadow-sm shadow-blue-500/20 flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <span>Go to Exams Portal</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {lrwAssessments.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No Continuous Online Assessments Scheduled</p>
              <p className="text-xs text-slate-400">Assessments will appear here once scheduled by the Academic Manager.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-1">
              {lrwAssessments.map((asmt, idx) => {
                const isCompleted = asmt?.status === 'COMPLETED';
                const isGraded = asmt?.status === 'GRADED' || (isCompleted && asmt?.score !== undefined && asmt?.score !== null);

                return (
                  <div key={asmt.id || idx} className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black px-2.5 py-0.5 rounded-lg bg-blue-600 text-white tabular-nums">
                          0{idx + 1}
                        </span>
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                          isGraded
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : isCompleted
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}>
                          {isGraded ? 'Graded' : isCompleted ? 'Completed' : 'Pending'}
                        </span>
                      </div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2">
                        {asmt?.title || `Assessment 0${idx + 1}`}
                      </h4>
                      <div className="text-[11px] text-slate-500 space-y-0.5 tabular-nums">
                        <p>Total Marks: <strong className="text-slate-800">{asmt?.totalMarks ?? 0}</strong></p>
                        <p>Passing: <strong className="text-slate-800">{asmt?.passingMarks ?? 0}</strong></p>
                        {(isCompleted || isGraded) && (
                          <p>Score: <strong className="text-blue-700">{asmt?.score ?? 0} / {asmt?.totalMarks ?? 0}</strong></p>
                        )}
                      </div>
                      {asmt?.feedback && (
                        <p className="text-[11px] text-slate-600 bg-white p-2 rounded-lg border border-slate-200/80 line-clamp-2">
                          {asmt.feedback}
                        </p>
                      )}
                    </div>
                    <div className="pt-2 border-t border-slate-200 text-right">
                      <span className="text-[11px] font-bold text-blue-700">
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

      {/* VIEW 4: ASSIGNMENTS STATUS */}
      {activeTab === 'ASSIGNMENTS' && (
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                LSRW Assignments
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500">
                Assigned by Academic Manager and verified by Faculty Tutor
              </p>
            </div>
            <Link
              href="/assignments"
              className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black transition-all shadow-sm shadow-blue-500/20 flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <span>Open Assignments Studio</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-1">
            <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400">Total Assigned</span>
              <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">{assignments.length}</p>
              <p className="text-[11px] text-slate-500">Active homework tasks</p>
            </div>
            <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400">Completion Score</span>
              <p className="text-xl sm:text-2xl font-black text-blue-700 tabular-nums">{assignmentScore}%</p>
              <p className="text-[11px] text-slate-500">Based on submitted tasks</p>
            </div>
            <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400">Faculty Review</span>
              <p className="text-xl sm:text-2xl font-black text-indigo-700">
                {assignments.length === 0
                  ? 'Pending'
                  : completedAssignments === totalAssignments
                  ? 'Verified'
                  : `${completedAssignments}/${totalAssignments}`}
              </p>
              <p className="text-[11px] text-slate-500">Synchronized with gradebook</p>
            </div>
          </div>

          {/* 4-Skill LSRW Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
            {[
              { label: 'Listening', stats: listeningStats, color: 'text-blue-700', bg: 'bg-blue-50/70 border-blue-200/80' },
              { label: 'Speaking', stats: speakingStats, color: 'text-amber-700', bg: 'bg-amber-50/70 border-amber-200/80' },
              { label: 'Reading', stats: readingStats, color: 'text-purple-700', bg: 'bg-purple-50/70 border-purple-200/80' },
              { label: 'Writing', stats: writingStats, color: 'text-pink-700', bg: 'bg-pink-50/70 border-pink-200/80' },
            ].map((item) => (
              <div key={item.label} className={`p-3 sm:p-3.5 rounded-xl border ${item.bg} flex items-center justify-between gap-2`}>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-slate-600 truncate">{item.label}</p>
                  <p className="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {item.stats.completed} / {item.stats.total}
                  </p>
                </div>
                <span className={`text-sm sm:text-base font-black tabular-nums ${item.color}`}>
                  {item.stats.pct}%
                </span>
              </div>
            ))}
          </div>

          {assignments.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
              <FileText className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No Assignments Assigned Yet</p>
              <p className="text-xs text-slate-400">Homework and LSRW tasks will appear here once assigned.</p>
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
                    <div key={sessionNum} className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                        <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                          Session {sessionNum}
                        </h4>
                        <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                          {completedInSession} / 4 LSRW completed
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {skillCards.map((c) => (
                          <div key={c.key} className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-1.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-bold text-slate-900">{c.label}</span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${
                                c.isGraded
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : c.isSubmitted
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}>
                                {c.statusLabel}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-1">
                              {c.matched?.title || (c.matched ? `${c.label} task` : 'Not assigned')}
                            </p>
                            {c.isGraded && (
                              <p className="text-[11px] font-bold text-emerald-700 tabular-nums">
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
      )}

      {/* VIEW 5: SPEAKING EXAM */}
      {activeTab === 'SPEAKING' && (
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                1-on-1 Oral Speaking Viva Examination
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500">
                Live WebRTC face-to-face defense with assigned faculty tutor
              </p>
            </div>
            <Link
              href="/exams"
              className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black transition-all shadow-sm shadow-blue-500/20 flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <span>Go to Speaking Stage</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {!speakingExam ? (
            <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
              <Mic className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No Speaking Viva Scheduled Yet</p>
              <p className="text-xs text-slate-400">Your 1-on-1 oral defense status, score, and faculty feedback will appear here once scheduled.</p>
            </div>
          ) : (
            <div className="p-4 sm:p-6 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Video className="w-5 h-5 text-blue-600" />
                  <strong className="text-sm text-slate-900">{speakingExam.title || '1-on-1 Oral Speaking Viva'}</strong>
                </div>
                <span className={`px-3 py-1 rounded-full text-[11px] font-bold border self-start sm:self-auto ${
                  speakingExam.status === 'COMPLETED'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-white text-blue-700 border-blue-200'
                }`}>
                  {speakingExam.status === 'COMPLETED' ? 'Completed' : 'Pending'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1 tabular-nums">
                <div className="bg-white p-3 rounded-xl border border-blue-100">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Score</span>
                  <span className="text-base font-black text-slate-900">
                    {speakingExam.status === 'COMPLETED' ? `${speakingScore} / ${speakingExam.totalMarks ?? 100}` : 'Pending'}
                  </span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-blue-100">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Passing</span>
                  <span className="text-base font-black text-slate-900">{speakingExam.passingMarks ?? 50}</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-blue-100 col-span-2 sm:col-span-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Evaluation</span>
                  <span className="text-xs font-bold text-blue-700">
                    {speakingExam.status === 'COMPLETED' ? 'CEFR Evaluated' : 'Awaiting Viva'}
                  </span>
                </div>
              </div>
              {speakingExam.feedback && (
                <p className="text-xs text-slate-700 bg-white p-3 rounded-xl border border-blue-100 leading-relaxed">
                  <strong>Faculty Feedback:</strong> {speakingExam.feedback}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
