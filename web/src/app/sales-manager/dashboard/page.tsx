// ============================================================================
// AiYpan — SALES & ADMISSION MANAGEMENT DASHBOARD
// (/sales-manager/dashboard)
// Clean, professional, streamlined admission overview and student admissions roster
// ============================================================================

"use client";

import CreateTeamMemberDrawer from '@/components/shared/CreateTeamMemberDrawer';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Users,
  GraduationCap,
  School,
  Building2,
  CheckCircle2,
  ArrowRight,
  TrendingUp,
  UserPlus,
  FileCheck2,
  Search,
} from 'lucide-react';
import { fastFetch } from '@/lib/fastCache';
import { useCollege } from '@/context/CollegeContext';

export default function SalesManagerDashboardPage() {
  const [isAddSalesOpen, setIsAddSalesOpen] = useState(false);
  const { isSchoolMode, selectedCollegeId, isOverall, institutionCategory } = useCollege();
  const [admissions, setAdmissions] = useState<any[]>([]);
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    Promise.all([
      fetch('/api/portals/admissions', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/students', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/institutions', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ]).then(([admRes, stuRes, instRes]) => {
      const admList: any[] = admRes?.data || [];
      const stuList: any[] = (stuRes?.data || []).map((s: any) => ({
        id: s.id,
        fullName: s.name || s.fullName || 'Student',
        applicationNumber: s.studentId || s.rollNo || '—',
        institutionId: s.tenantId || s.institutionId || s.collegeId,
        institutionName: s.institutionName || s.collegeName || (s.studentId?.startsWith('SLS-') ? 'Sivakasi Lions School' : 'The American College'),
        admissionType: s.studentId?.startsWith('SLS-') || s.institutionName?.toLowerCase().includes('school') ? 'SCHOOL_STUDENT' : 'COLLEGE_STUDENT',
        courseName: s.courseName || s.programName || 'Unassigned',
        paymentStatus: s.feeStatus === 'PAID' || s.portalUnlocked ? 'PAID' : 'PENDING',
        status: s.status || 'ACTIVE',
      }));

      const merged = [...admList];
      stuList.forEach((st) => {
        if (!merged.some((m) => m.id === st.id || m.applicationNumber === st.applicationNumber)) {
          merged.push(st);
        }
      });

      setAdmissions(merged);
      setInstitutions(instRes?.data || []);
      setIsLoading(false);
    });
  }, []);

  // Filter based on scope
  const filteredAdmissions = useMemo(() => {
    return admissions.filter((a) => {
      if (institutionCategory !== 'ALL') {
        const isSchool = a.admissionType === 'SCHOOL_STUDENT' || a.institutionName?.toLowerCase().includes('school');
        if (isSchoolMode && !isSchool) return false;
        if (!isSchoolMode && isSchool) return false;

        if (!isOverall && a.institutionId && a.institutionId !== selectedCollegeId) {
          return false;
        }
      }

      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        const name = `${a.fullName || ''} ${a.firstName || ''} ${a.lastName || ''}`.toLowerCase();
        const appNo = (a.applicationNumber || a.id || '').toLowerCase();
        const inst = (a.institutionName || '').toLowerCase();
        return name.includes(q) || appNo.includes(q) || inst.includes(q);
      }

      return true;
    });
  }, [admissions, isSchoolMode, isOverall, selectedCollegeId, searchQuery, institutionCategory]);

  // Real Counts
  const totalAdmissions = filteredAdmissions.length;
  const collegeCount = new Set(
    admissions
      .filter((a) => a.admissionType !== 'SCHOOL_STUDENT' && !a.institutionName?.toLowerCase().includes('school'))
      .map((a) => a.institutionId || a.institutionName)
      .filter(Boolean)
  ).size;
  const schoolCount = new Set(
    admissions
      .filter((a) => a.admissionType === 'SCHOOL_STUDENT' || a.institutionName?.toLowerCase().includes('school'))
      .map((a) => a.institutionId || a.institutionName)
      .filter(Boolean)
  ).size;
  const paidCount = filteredAdmissions.filter((a) => a.paymentStatus === 'PAID').length;
  const paidRate = totalAdmissions > 0 ? Math.round((paidCount / totalAdmissions) * 100) : 100;

  return (
    <div className="space-y-6 pb-12 font-sans text-slate-900">
      {/* 1. Executive Hero Banner */}
      <div className="bg-gradient-to-br from-[#0B2447] via-[#133366] to-[#1E3A8A] p-6 sm:p-7 rounded-3xl text-white shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold tracking-wide text-cyan-200 mb-2.5">
            <TrendingUp className="w-3.5 h-3.5" />
            Admissions & Intake Console
          </span>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Admission & Sales Pipeline
          </h1>
          <p className="text-xs sm:text-sm text-blue-100/80 mt-1 max-w-xl">
            Real-time candidate enrollment tracking, college and school intake, and student fee status.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setIsAddSalesOpen(true)}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/15 transition-all flex items-center gap-1.5 cursor-pointer backdrop-blur-xs"
          >
            <UserPlus className="w-4 h-4 text-cyan-300" />
            <span>+ Sales Executive</span>
          </button>
          <Link
            href="/sales-manager/enroll-student"
            className="px-4 py-2.5 bg-white text-[#0B2447] hover:bg-blue-50 font-black text-xs rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-[#0052CC]" />
            <span>Enroll Student</span>
          </Link>
          <Link
            href="/sales-manager/onboard-institution"
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/15 transition-all flex items-center gap-1.5 backdrop-blur-xs"
          >
            <Building2 className="w-4 h-4 text-cyan-300" />
            <span>Add Institution</span>
          </Link>
        </div>
      </div>

      {/* 2. Key Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-blue-200 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Enrolled</span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center">
              <Users className="w-4 h-4 text-blue-600" />
            </div>
          </div>
          <p className="text-3xl font-black text-[#0B2447] tracking-tight">{totalAdmissions}</p>
          <p className="text-[11px] text-emerald-600 font-bold mt-1">Active candidates</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-blue-200 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">College Intake</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center">
              <GraduationCap className="w-4 h-4 text-sky-600" />
            </div>
          </div>
          <p className="text-3xl font-black text-[#0B2447] tracking-tight">{collegeCount}</p>
          <p className="text-[11px] text-slate-500 font-medium mt-1">Affiliated colleges</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-indigo-200 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">School Intake</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
              <School className="w-4 h-4 text-indigo-600" />
            </div>
          </div>
          <p className="text-3xl font-black text-[#0B2447] tracking-tight">{schoolCount}</p>
          <p className="text-[11px] text-slate-500 font-medium mt-1">Partner schools</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-emerald-200 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Fee Clearance</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
          <p className="text-3xl font-black text-emerald-600 tracking-tight">{paidRate}%</p>
          <p className="text-[11px] text-slate-500 font-medium mt-1">Tuition fees cleared</p>
        </div>
      </div>

      {/* 2.5 Separate Colleges & Schools Cards */}
      {institutions.length > 0 && (() => {
        const schools = institutions.filter((i: any) => i.type === 'SCHOOL' || i.name?.toLowerCase().includes('school'));
        const colleges = institutions.filter((i: any) => !(i.type === 'SCHOOL' || i.name?.toLowerCase().includes('school')));
        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Colleges Card */}
            <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                    <GraduationCap className="w-4 h-4 text-blue-600" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#0B2447]">Affiliated Colleges</h2>
                    <p className="text-[10px] text-slate-500">{colleges.length} onboarded</p>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200">
                  {colleges.length}
                </span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {colleges.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No colleges onboarded yet.</p>
                ) : (
                  colleges.map((c: any, idx: number) => (
                    <div key={c.id || idx} className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/70 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
                        <p className="text-[10px] font-mono text-slate-500">{c.code || c.id}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        ACTIVE
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Schools Card */}
            <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
                    <School className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#0B2447]">Partner Schools</h2>
                    <p className="text-[10px] text-slate-500">{schools.length} onboarded</p>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {schools.length}
                </span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {schools.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No schools onboarded yet.</p>
                ) : (
                  schools.map((s: any, idx: number) => (
                    <div key={s.id || idx} className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/70 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{s.name}</p>
                        <p className="text-[10px] font-mono text-slate-500">{s.code || s.id}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        ACTIVE
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 3. Intake & Fee Breakdown Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(() => {
          const instSchoolsCount = institutions.filter((i: any) => i.type === 'SCHOOL' || i.name?.toLowerCase().includes('school')).length;
          const instCollegesCount = institutions.length - instSchoolsCount;
          const instTotal = institutions.length;
          return (
            <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0B2447]">Institution Distribution</h2>
                <span className="text-[11px] font-bold text-slate-500">{instTotal} Total</span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex">
                <div
                  className="bg-blue-600 h-full transition-all"
                  style={{ width: `${instTotal > 0 ? Math.round((instCollegesCount / instTotal) * 100) : 50}%` }}
                />
                <div
                  className="bg-indigo-500 h-full transition-all"
                  style={{ width: `${instTotal > 0 ? Math.round((instSchoolsCount / instTotal) * 100) : 50}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" /> Colleges ({instCollegesCount})</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" /> Schools ({instSchoolsCount})</span>
              </div>
            </div>
          );
        })()}

        <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B2447]">Fee Clearance Overview</h2>
            <Link href="/sales-manager/admissions" className="text-xs font-bold text-[#0052CC] hover:underline flex items-center gap-1">
              <span>View Admissions</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="w-full h-3 rounded-full bg-amber-100 overflow-hidden">
            <div className="bg-emerald-500 h-full transition-all" style={{ width: `${paidRate}%` }} />
          </div>
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Cleared ({paidCount})</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" /> Pending ({Math.max(0, totalAdmissions - paidCount)})</span>
          </div>
        </div>
      </div>

      <CreateTeamMemberDrawer
        isOpen={isAddSalesOpen}
        onClose={() => setIsAddSalesOpen(false)}
        title="Add Sales Executive"
        subtitle="Create a scoped sub-admin account under Admissions & Sales"
        allowedRoles={[
          { id: 'SALES_EXECUTIVE', label: 'Sales Executive' },
          { id: 'ADMISSION_COUNSELOR', label: 'Admission Counselor' },
        ]}
      />
    </div>
  );
}
