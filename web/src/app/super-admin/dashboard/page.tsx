"use client";

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  BookOpen,
  Layers,
  GraduationCap,
  ShieldCheck,
  Users,
  Video,
  CheckCircle2,
  ChevronRight,
  Wallet,
} from 'lucide-react';
import { useCollege } from '@/context/CollegeContext';

export default function SuperAdminDashboardPage() {
  const { institutions, filteredInstitutions, institutionCategory, selectedCollege, isOverall } = useCollege();
  const [rawData, setRawData] = useState<{
    courses: any[];
    batches: any[];
    students: any[];
    approvals: number;
  }>({
    courses: [],
    batches: [],
    students: [],
    approvals: 0,
  });

  useEffect(() => {
    Promise.all([
      fetch('/api/portals/courses?includeDrafts=true', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/batches', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/students', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/approvals', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ]).then(([c, b, s, a]) => {
      const pendingApprovals = Array.isArray(a?.data)
        ? a.data.filter((item: any) => item.status === 'PENDING' || item.status === 'PENDING_APPROVAL').length
        : 0;
      setRawData({
        courses: Array.isArray(c?.data) ? c.data : [],
        batches: Array.isArray(b?.data) ? b.data : [],
        students: Array.isArray(s?.data) ? s.data : [],
        approvals: pendingApprovals,
      });
    });
  }, []);

  const { scopedInstitutions, counts, scopeLabel } = useMemo(() => {
    const isRetail = institutionCategory === 'RETAIL';
    const isAll = institutionCategory === 'ALL';
    const insts = isRetail
      ? []
      : isAll
        ? institutions
        : !isOverall && selectedCollege
          ? [selectedCollege]
          : filteredInstitutions;

    const instIds = new Set(insts.map((i) => i.id));
    const getInstId = (item: any) => item?.institutionId || item?.institution?.id || item?.collegeId || null;

    const scopedCourses = rawData.courses.filter((c: any) => {
      if (isAll) return true;
      const cInstId = getInstId(c);
      if (isRetail) return c.targetSegment === 'RETAIL' || (!cInstId && !c.targetSegment);
      if (!isOverall && selectedCollege) {
        return cInstId === selectedCollege.id || (!cInstId && c.targetSegment === institutionCategory);
      }
      return c.targetSegment === institutionCategory || (cInstId && instIds.has(cInstId));
    });

    const courseIds = new Set(scopedCourses.map((c: any) => c.id));

    const scopedBatches = rawData.batches.filter((b: any) => {
      if (isAll) return true;
      const bInstId = getInstId(b);
      if (bInstId && !isRetail) {
        return !isOverall && selectedCollege ? bInstId === selectedCollege.id : instIds.has(bInstId);
      }
      return courseIds.has(b.courseId || b.course?.id);
    });

    const scopedStudents = rawData.students.filter((s: any) => {
      if (isAll) return true;
      const sInstId = getInstId(s);
      if (isRetail) return !sInstId;
      if (!isOverall && selectedCollege) return sInstId === selectedCollege.id;
      return sInstId && instIds.has(sInstId);
    });

    const label = isAll
      ? 'All Campuses'
      : isRetail
        ? 'Retail / Individual'
        : !isOverall && selectedCollege
          ? selectedCollege.name
          : institutionCategory === 'SCHOOL'
            ? 'All Schools'
            : 'All Colleges';

    return {
      scopedInstitutions: insts,
      scopeLabel: label,
      counts: {
        courses: scopedCourses.length,
        batches: scopedBatches.length,
        students: scopedStudents.length,
        approvals: rawData.approvals,
      },
    };
  }, [rawData, institutionCategory, selectedCollege, isOverall, filteredInstitutions]);

  return (
    <div className="bg-[#F7F6FB] p-2 sm:p-3 min-h-screen space-y-5 pb-12 font-sans w-full">
      {/* 1. Clean White Welcome Card */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#0052CC] text-white flex items-center justify-center font-black text-sm shrink-0 shadow-xs">
            SA
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black text-[#0B2447] tracking-tight">
                Welcome, Super Admin!
              </h1>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-50 text-[#0052CC] border border-blue-100">
                {institutionCategory === 'ALL' ? 'RETAIL' : isOverall ? 'ALL' : selectedCollege?.code || 'CAMPUS'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              AiYpan Executive Control • {scopeLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/super-admin/users"
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-[#0B2447] border border-slate-200 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5"
          >
            <Users className="w-3.5 h-3.5 text-[#0052CC]" />
            <span>Manage Users</span>
          </Link>
          <Link
            href="/super-admin/approvals"
            className="px-3.5 py-2 bg-[#0052CC] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Approvals ({counts.approvals})</span>
          </Link>
        </div>
      </div>

      {/* 2. Deep Navy Hero Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-gradient-to-r from-[#061A36] via-[#092B5A] to-[#0052CC] p-5 sm:p-6 rounded-2xl text-white shadow-md">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-cyan-400/20 text-cyan-300 border border-cyan-400/30 uppercase tracking-wider">
              Governance Hub
            </span>
            <span className="text-xs text-blue-200 font-medium">
              {counts.students} Enrolled Learners • {counts.courses} Courses • {counts.batches} Batches
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
            AiYpan Platform Overview — {scopeLabel}
          </h2>
          <p className="text-xs text-blue-100/80">
            Approve new courses, batches, and assignments, and monitor campus operations from one place.
          </p>
        </div>

        <Link
          href="/super-admin/approvals"
          className="px-4 py-2.5 bg-white text-[#0B2447] hover:bg-slate-100 rounded-xl text-xs font-extrabold transition-colors flex items-center gap-1.5 shadow-md shrink-0"
        >
          <CheckCircle2 className="w-4 h-4 text-[#0052CC]" />
          <span>Review Approvals →</span>
        </Link>
      </div>

      {/* 3. 4 Clean KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Link href="/super-admin/institutions" className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-[#0052CC]/40 transition">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Campuses</span>
            <Building2 className="w-4 h-4 text-[#0052CC]" />
          </div>
          <p className="text-2xl font-black text-[#0B2447] mt-1">{scopedInstitutions.length}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{institutionCategory === 'SCHOOL' ? 'Schools' : institutionCategory === 'COLLEGE' ? 'Colleges' : 'Direct B2C'}</p>
        </Link>

        <Link href="/super-admin/courses" className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-[#0052CC]/40 transition">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Courses</span>
            <BookOpen className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-[#0B2447] mt-1">{counts.courses}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Published &amp; Draft</p>
        </Link>

        <Link href="/super-admin/academic/batches" className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-[#0052CC]/40 transition">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Batches</span>
            <Layers className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-black text-[#0B2447] mt-1">{counts.batches}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Active Cohorts</p>
        </Link>

        <Link href="/super-admin/students" className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-[#0052CC]/40 transition">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Students</span>
            <GraduationCap className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-[#0B2447] mt-1">{counts.students}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Registered Learners</p>
        </Link>
      </div>

      {/* 4. Two-Column Clean Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: Active Campuses */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3.5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
              {institutionCategory === 'ALL' ? 'Retail Scope' : `Partner Campuses (${scopedInstitutions.length})`}
            </h3>
            <Link href="/super-admin/institutions" className="text-xs font-bold text-[#0052CC] hover:underline">
              View All →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {scopedInstitutions.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                {institutionCategory === 'ALL'
                  ? 'Direct B2C & individual language enrollments outside college/school campuses.'
                  : 'No campuses found for this filter.'}
              </p>
            ) : (
              scopedInstitutions.map((inst) => (
                <div key={inst.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0B2447] truncate">{inst.name}</p>
                    <p className="text-[11px] text-slate-500">{inst.code} • {inst.type}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold shrink-0">
                    ACTIVE
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Retail Learners + Quick Controls */}
        <div className="space-y-4">
          <Link
            href="/super-admin/students"
            className="block bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 hover:border-[#0052CC]/40 transition space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-100 text-[10px] font-extrabold uppercase">
                Retail / Individual
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="text-sm font-black text-[#0B2447]">Retail &amp; Direct Learners</h3>
            <p className="text-xs text-slate-500">
              Direct B2C &amp; individual language enrollments outside college/school campuses.
            </p>
          </Link>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
          <h3 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider border-b border-slate-100 pb-3">
            Quick Controls
          </h3>
          {[
            { label: 'Users & RBAC Roles', href: '/super-admin/users', icon: Users },
            { label: 'Pending Approvals', href: '/super-admin/approvals', icon: ShieldCheck },
            { label: 'Live Classes', href: '/super-admin/classes', icon: Video },
            { label: 'Finance & Treasury', href: '/super-admin/finance', icon: Wallet },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-blue-50/70 border border-slate-200/70 transition"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 text-[#0052CC]" />
                  <span className="text-xs font-bold text-[#0B2447]">{item.label}</span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </Link>
            );
          })}
          </div>
        </div>
      </div>
    </div>
  );
}
