'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  FileBarChart2,
  Download,
  Printer,
  GraduationCap,
  School,
  TrendingUp,
  Users,
  BadgeDollarSign,
  AlertCircle,
} from 'lucide-react';

export default function FinanceReportsPage() {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/portals/transactions', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/students', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/institutions', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ]).then(([txRes, stuRes, instRes]) => {
      setTransactions(txRes?.data || []);
      setStudents(stuRes?.data || []);
      setInstitutions(instRes?.data || []);
      setIsLoading(false);
    });
  }, []);

  const totalCollected = transactions.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

  const campusRows = useMemo(() => {
    return institutions.map((inst: any) => {
      const isSchool = inst.type === 'SCHOOL' || inst.name?.toLowerCase().includes('school');
      const instStudents = students.filter((s: any) => {
        if (s.tenantId === inst.id || s.institutionId === inst.id || s.collegeId === inst.id || s.collegeId === inst.code) return true;
        const roll = (s.studentId || s.rollNo || '').toUpperCase();
        const email = (s.email || '').toLowerCase();
        if (inst.code === 'AMER-COL' && (roll.startsWith('AMER-') || email.includes('americancollege'))) return true;
        if (inst.code === 'SIVA-LIONS' && (roll.startsWith('SLS-') || email.includes('sivakasilions'))) return true;
        return false;
      });
      const instTx = transactions.filter(
        (t: any) => t.collegeId === inst.id || t.institutionId === inst.id || t.collegeId === inst.code
      );
      const collected = instTx.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
      return {
        id: inst.id,
        name: inst.name,
        code: inst.code,
        type: isSchool ? 'SCHOOL' : 'COLLEGE',
        studentsCount: instStudents.length,
        txCount: instTx.length,
        collected,
      };
    });
  }, [institutions, students, transactions]);

  const handleExportCsv = () => {
    const headers = ['Institution', 'Code', 'Type', 'Enrolled Students', 'Transactions', 'Collected (INR)'];
    const rows = campusRows.map((r) => [
      `"${r.name}"`,
      r.code,
      r.type,
      r.studentsCount,
      r.txCount,
      r.collected,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finance-audit-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-0 space-y-6 pb-12 font-sans text-slate-900">
      {/* Header */}
      <div className="bg-gradient-to-br from-[#0B2447] via-[#133366] to-[#1E3A8A] p-6 rounded-3xl text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-cyan-200 mb-2">
            <FileBarChart2 className="w-3.5 h-3.5" />
            Campus Treasury Audit Engine
          </span>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Financial Intelligence &amp; Audit Reports
          </h1>
          <p className="text-xs text-blue-100/80 mt-1">
            Consolidated campus-wise enrollment, challan collections, and audit-ready financial statements.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => window.print()}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/15 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-cyan-300" />
            <span>Print</span>
          </button>
          <button
            onClick={handleExportCsv}
            className="px-4 py-2.5 bg-white text-[#0B2447] hover:bg-blue-50 font-black text-xs rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#0052CC]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Enrolled Students</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-[#0B2447]">{students.length}</p>
        </div>
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Realized Collections</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-600">₹{totalCollected.toLocaleString('en-IN')}</p>
        </div>
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Recorded Challans</span>
            <BadgeDollarSign className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-[#0B2447]">{transactions.length}</p>
        </div>
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Campuses</span>
            <AlertCircle className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-[#0B2447]">{institutions.length}</p>
        </div>
      </div>

      {/* Campus Audit Table */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100">
          <h2 className="text-sm font-bold text-[#0B2447]">Campus-Wise Financial Audit Summary</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3.5 px-4">Institution</th>
                <th className="py-3.5 px-4">Type</th>
                <th className="py-3.5 px-4 text-right">Enrolled Students</th>
                <th className="py-3.5 px-4 text-right">Challans / Transfers</th>
                <th className="py-3.5 px-4 text-right">Total Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-400">Loading audit summary...</td>
                </tr>
              ) : campusRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-400">No campus records found.</td>
                </tr>
              ) : (
                campusRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${row.type === 'SCHOOL' ? 'bg-indigo-50 text-indigo-600' : 'bg-blue-50 text-blue-600'}`}>
                          {row.type === 'SCHOOL' ? <School className="w-4 h-4" /> : <GraduationCap className="w-4 h-4" />}
                        </div>
                        <div>
                          <p className="font-bold text-[#0B2447]">{row.name}</p>
                          <p className="text-[10px] font-mono text-slate-400">{row.code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${row.type === 'SCHOOL' ? 'bg-indigo-50 text-indigo-700' : 'bg-blue-50 text-blue-700'}`}>
                        {row.type}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-slate-800">{row.studentsCount}</td>
                    <td className="py-3.5 px-4 text-right font-bold text-slate-800">{row.txCount}</td>
                    <td className="py-3.5 px-4 text-right font-black text-emerald-700">₹{row.collected.toLocaleString('en-IN')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
