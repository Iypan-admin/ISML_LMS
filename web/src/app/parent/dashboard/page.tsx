'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  BookOpen,
  GraduationCap,
  Layers,
  CreditCard,
  Mail,
  UserCheck,
  AlertCircle,
  ArrowRight,
  Calendar,
} from 'lucide-react';

interface LinkedWard {
  id: string;
  fullName: string;
  email: string;
  rollNo: string;
  status: string;
  batchName: string;
  courseName: string;
  attendancePercent: number;
  feeStatus: string;
}

export default function ParentDashboardPage() {
  const [parentInfo, setParentInfo] = useState({
    id: '',
    name: 'Parent / Guardian',
    email: '',
  });
  const [wards, setWards] = useState<LinkedWard[]>([]);
  const [selectedWardId, setSelectedWardId] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let pEmail = '';
    let pId = '';
    let pName = 'Parent / Guardian';

    try {
      const stored = localStorage.getItem('isml_user');
      if (stored) {
        const u = JSON.parse(stored);
        pId = u.id || u.userId || '';
        pEmail = u.email || '';
        pName = u.name || u.fullName || 'Parent / Guardian';
      }
    } catch {}

    setParentInfo({ id: pId, name: pName, email: pEmail });

    const loadWardData = async () => {
      try {
        const [parentsRes, studentsRes] = await Promise.all([
          fetch('/api/portals/parents', { cache: 'no-store' }),
          fetch('/api/portals/students', { cache: 'no-store' }),
        ]);

        const parentsJson = parentsRes.ok ? await parentsRes.json() : { data: [] };
        const studentsJson = studentsRes.ok ? await studentsRes.json() : { data: [] };

        const allLinks: any[] = parentsJson.data || [];
        const allStudents: any[] = studentsJson.data || [];

        // Match only links belonging to the logged-in parent
        const myLinks = allLinks.filter((l: any) => {
          if (pId && l.parent?.id === pId) return true;
          if (pEmail && l.parent?.email?.toLowerCase() === pEmail.toLowerCase()) return true;
          return false;
        });

        const mappedWards: LinkedWard[] = myLinks.map((l: any) => {
          const st = allStudents.find((s: any) => s.id === l.student?.id) || {};
          return {
            id: l.student?.id || st.id || '',
            fullName: st.name || l.student?.fullName || 'Student',
            email: st.email || l.student?.email || '',
            rollNo: st.studentId || l.student?.rollNo || '—',
            status: st.status || l.student?.status || 'ACTIVE',
            batchName: st.batchName || 'Unassigned',
            courseName: st.courseName || st.programName || 'Unassigned',
            attendancePercent: typeof st.attendancePercent === 'number' ? st.attendancePercent : 0,
            feeStatus: st.feeStatus || (st.portalUnlocked ? 'PAID' : 'PENDING'),
          };
        });

        setWards(mappedWards);
        if (mappedWards.length > 0) {
          setSelectedWardId(mappedWards[0].id);
        }
      } catch (e) {
        console.error('Error loading parent ward data:', e);
      } finally {
        setIsLoading(false);
      }
    };

    loadWardData();
  }, []);

  const activeWard = wards.find((w) => w.id === selectedWardId) || wards[0];

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto py-12 px-4 space-y-6 animate-pulse">
        <div className="h-28 bg-slate-200/70 rounded-3xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-slate-200/70 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto pb-12 space-y-6 font-sans text-slate-900">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#0B2447] via-[#133366] to-[#1E3A8A] rounded-3xl p-6 sm:p-8 text-white shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold tracking-wide text-cyan-200">
              <UserCheck className="w-3.5 h-3.5" />
              Parent Oversight Portal
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight mt-2.5">
              Welcome, {parentInfo.name}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/80 mt-1">
              {parentInfo.email || 'Verified Guardian Account'}
            </p>
          </div>

          {wards.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {wards.map((w) => (
                <button
                  key={w.id}
                  onClick={() => setSelectedWardId(w.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    w.id === activeWard?.id
                      ? 'bg-white text-[#0B2447] shadow-sm'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {w.fullName}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {!activeWard ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-3 shadow-xs">
          <AlertCircle className="w-10 h-10 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-800">No Linked Student Found</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Your guardian account is not currently linked to any student record. Please contact your campus administrator.
          </p>
        </div>
      ) : (
        <>
          {/* Student Identity Card */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 text-blue-700 font-black text-lg flex items-center justify-center shrink-0">
                {activeWard.fullName.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-black text-slate-900">{activeWard.fullName}</h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {activeWard.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1">
                  <span className="font-mono font-semibold text-slate-700">{activeWard.rollNo}</span>
                  {activeWard.email && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      {activeWard.email}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <Link
              href="/parent/courses"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors shrink-0"
            >
              <span>View Curriculum</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* 4-Card Student Metrics Grid (Strictly Real Student Data) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Course */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Enrolled Course</span>
                <BookOpen className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-base font-black text-slate-900 truncate" title={activeWard.courseName}>
                {activeWard.courseName}
              </p>
              <p className="text-[11px] text-slate-500">Active language track</p>
            </div>

            {/* Batch */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Assigned Batch</span>
                <Layers className="w-4 h-4 text-purple-600" />
              </div>
              <p className="text-base font-black text-slate-900 truncate" title={activeWard.batchName}>
                {activeWard.batchName}
              </p>
              <p className="text-[11px] text-slate-500">Current cohort</p>
            </div>

            {/* Attendance */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Attendance</span>
                <Calendar className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-black text-slate-900">{activeWard.attendancePercent}%</p>
              <p className="text-[11px] text-slate-500">Recorded session attendance</p>
            </div>

            {/* Fee Status */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Fee Status</span>
                <CreditCard className="w-4 h-4 text-amber-600" />
              </div>
              <div className="flex items-center gap-2">
                <p className="text-base font-black text-slate-900">{activeWard.feeStatus}</p>
                {activeWard.feeStatus === 'PAID' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-500" />
                )}
              </div>
              <p className="text-[11px] text-slate-500">Institutional fee ledger</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
