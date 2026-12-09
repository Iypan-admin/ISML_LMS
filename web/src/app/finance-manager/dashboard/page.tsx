'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  BadgeDollarSign,
  AlertCircle,
  Users,
  GraduationCap,
  School,
  ArrowRight,
  UserPlus,
  FileBarChart2,
  Receipt,
  CheckCircle2,
} from 'lucide-react';
import { useCollege } from '@/context/CollegeContext';
import CreateTeamMemberDrawer from '@/components/shared/CreateTeamMemberDrawer';

export default function FinanceManagerDashboardPage() {
  const [isAddFinanceOpen, setIsAddFinanceOpen] = useState(false);
  const { selectedCollegeId, selectedCollege, isOverall, institutionCategory, filteredInstitutions } = useCollege();

  const [allFees, setAllFees] = useState<any[]>([]);
  const [allTransactions, setAllTransactions] = useState<any[]>([]);
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/portals/student-fees', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/transactions', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/students', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/institutions', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ]).then(([feesRes, txRes, stuRes, instRes]) => {
      const feesList: any[] = feesRes?.data || [];
      if (feesList.length > 0) {
        setAllFees(feesList);
      } else {
        const stuList: any[] = (stuRes?.data || []).map((s: any) => ({
          id: s.id,
          studentName: s.name || s.fullName || 'Student',
          collegeId: s.tenantId || s.institutionId || s.collegeId,
          collegeName: s.institutionName || s.collegeName || '',
          netPayable: 0,
          paidAmount: 0,
          outstandingBalance: 0,
        }));
        setAllFees(stuList);
      }
      setAllTransactions(txRes?.data || []);
      setInstitutions(instRes?.data || []);
      setIsLoading(false);
    });
  }, []);

  const matchesScope = (item: any) => {
    if (institutionCategory === 'ALL') return true;
    if (!isOverall) {
      return (
        item.collegeId === selectedCollegeId ||
        item.institutionId === selectedCollegeId ||
        (selectedCollege?.name && item.collegeName?.toLowerCase().includes(selectedCollege.name.toLowerCase()))
      );
    }
    const instIds = new Set(filteredInstitutions.map((i) => i.id));
    return instIds.has(item.collegeId || item.institutionId);
  };

  const filteredFees = useMemo(() => allFees.filter(matchesScope), [allFees, institutionCategory, isOverall, selectedCollegeId, selectedCollege, filteredInstitutions]);
  const filteredTransactions = useMemo(() => allTransactions.filter(matchesScope), [allTransactions, institutionCategory, isOverall, selectedCollegeId, selectedCollege, filteredInstitutions]);

  const totalExpected = filteredFees.reduce((acc, f) => acc + (f.netPayable || f.totalFees || 0), 0);
  const totalCollected = filteredFees.reduce((acc, f) => acc + (f.paidAmount || 0), 0);
  const totalOutstanding = filteredFees.reduce((acc, f) => acc + (f.outstandingBalance || 0), 0);
  const collectionPct = totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 100) : 0;

  const schools = institutions.filter((i: any) => i.type === 'SCHOOL' || i.name?.toLowerCase().includes('school'));
  const colleges = institutions.filter((i: any) => !(i.type === 'SCHOOL' || i.name?.toLowerCase().includes('school')));

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-0 space-y-6 pb-12 font-sans text-slate-900">
      {/* 1. Executive Hero Banner */}
      <div className="bg-gradient-to-br from-[#0B2447] via-[#133366] to-[#1E3A8A] p-6 sm:p-7 rounded-3xl text-white shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold tracking-wide text-cyan-200 mb-2.5">
            <BadgeDollarSign className="w-3.5 h-3.5" />
            Institutional Treasury &amp; Fee Command
          </span>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Finance &amp; Revenue Overview
          </h1>
          <p className="text-xs sm:text-sm text-blue-100/80 mt-1 max-w-xl">
            Real-time fee collection, pending dues, and campus-wise financial ledger across colleges and schools.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setIsAddFinanceOpen(true)}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/15 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-cyan-300" />
            <span>+ Finance Assistant</span>
          </button>
          <Link
            href="/finance-manager/student-fees"
            className="px-4 py-2.5 bg-white text-[#0B2447] hover:bg-blue-50 font-black text-xs rounded-xl transition-all shadow-sm flex items-center gap-1.5"
          >
            <Receipt className="w-4 h-4 text-[#0052CC]" />
            <span>Student Fee Ledgers</span>
          </Link>
        </div>
      </div>

      {/* 2. 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-blue-200 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Expected Fees</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center">
              <BadgeDollarSign className="w-4 h-4 text-blue-600" />
            </div>
          </div>
          <p className="text-2xl font-black text-[#0B2447]">₹{totalExpected.toLocaleString('en-IN')}</p>
          <p className="text-[11px] text-slate-500 mt-1">Net term demand</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-emerald-200 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Realized Revenue</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
          <p className="text-2xl font-black text-emerald-600">₹{totalCollected.toLocaleString('en-IN')}</p>
          <p className="text-[11px] text-emerald-600 font-bold mt-1">{collectionPct}% collected</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-amber-200 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Outstanding Dues</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center">
              <AlertCircle className="w-4 h-4 text-amber-500" />
            </div>
          </div>
          <p className="text-2xl font-black text-amber-600">₹{totalOutstanding.toLocaleString('en-IN')}</p>
          <p className="text-[11px] text-slate-500 mt-1">Pending student balances</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-indigo-200 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Enrolled Students</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
          </div>
          <p className="text-2xl font-black text-[#0B2447]">{filteredFees.length}</p>
          <p className="text-[11px] text-slate-500 mt-1">Active fee accounts</p>
        </div>
      </div>

      {/* 3. Institute-Wise Financial Summary (Colleges & Schools) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                <GraduationCap className="w-4 h-4 text-blue-600" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#0B2447]">Affiliated Colleges</h2>
                <p className="text-[10px] text-slate-500">{colleges.length} active campuses</p>
              </div>
            </div>
            <Link href="/finance-manager/student-fees" className="text-xs font-bold text-[#0052CC] hover:underline flex items-center gap-1">
              <span>Ledgers</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {isLoading ? (
            <p className="text-xs text-slate-400 py-4 text-center">Loading...</p>
          ) : colleges.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No colleges found.</p>
          ) : (
            <div className="space-y-2">
              {colleges.map((c: any, idx: number) => {
                const instFees = allFees.filter((f) => f.collegeId === c.id || f.institutionId === c.id || f.collegeId === c.code || (c.name && f.collegeName?.toLowerCase().includes(c.name.toLowerCase())));
                const paid = instFees.reduce((acc, f) => acc + (f.paidAmount || 0), 0);
                const pending = instFees.reduce((acc, f) => acc + (f.outstandingBalance || 0), 0);
                return (
                  <div key={c.id || idx} className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
                      <p className="text-[10px] font-mono text-slate-500">{c.code || c.id} • {instFees.length} students</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-[11px]">
                      <span className="font-bold text-emerald-700">Paid: ₹{paid.toLocaleString('en-IN')}</span>
                      <span className="font-bold text-amber-600">Due: ₹{pending.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
                <School className="w-4 h-4 text-indigo-600" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#0B2447]">Partner Schools</h2>
                <p className="text-[10px] text-slate-500">{schools.length} active campuses</p>
              </div>
            </div>
            <Link href="/finance-manager/reports" className="text-xs font-bold text-[#0052CC] hover:underline flex items-center gap-1">
              <span>Reports</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {isLoading ? (
            <p className="text-xs text-slate-400 py-4 text-center">Loading...</p>
          ) : schools.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No schools found.</p>
          ) : (
            <div className="space-y-2">
              {schools.map((s: any, idx: number) => {
                const instFees = allFees.filter((f) => f.collegeId === s.id || f.institutionId === s.id || f.collegeId === s.code || (s.name && f.collegeName?.toLowerCase().includes(s.name.toLowerCase())));
                const paid = instFees.reduce((acc, f) => acc + (f.paidAmount || 0), 0);
                const pending = instFees.reduce((acc, f) => acc + (f.outstandingBalance || 0), 0);
                return (
                  <div key={s.id || idx} className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{s.name}</p>
                      <p className="text-[10px] font-mono text-slate-500">{s.code || s.id} • {instFees.length} students</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-[11px]">
                      <span className="font-bold text-emerald-700">Paid: ₹{paid.toLocaleString('en-IN')}</span>
                      <span className="font-bold text-amber-600">Due: ₹{pending.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 4. Quick Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link href="/finance-manager/student-fees" className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:border-blue-300 hover:shadow-md transition-all flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#0B2447]">Student Fee Ledgers</h3>
              <p className="text-xs text-slate-500 mt-0.5">Review student-wise billing, challans &amp; clearances</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>

        <Link href="/finance-manager/reports" className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:border-indigo-300 hover:shadow-md transition-all flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
              <FileBarChart2 className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#0B2447]">Reports &amp; Audit Ledger</h3>
              <p className="text-xs text-slate-500 mt-0.5">{filteredTransactions.length} recorded transactions</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>
      </div>

      <CreateTeamMemberDrawer
        isOpen={isAddFinanceOpen}
        onClose={() => setIsAddFinanceOpen(false)}
        title="Add Finance Team Member"
        subtitle="Provision a Finance Assistant or Finance Controller account"
        allowedRoles={[
          { id: 'FINANCE_MANAGER', label: 'Finance Assistant' },
          { id: 'FINANCE_CONTROLLER', label: 'Finance Controller' },
        ]}
        onCreated={() => setIsAddFinanceOpen(false)}
      />
    </div>
  );
}
