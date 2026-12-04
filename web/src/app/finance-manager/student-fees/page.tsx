'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Receipt,
  Search,
  Download,
  Building2,
  CheckCircle2,
  Landmark,
  Calendar,
  GraduationCap,
  School,
} from 'lucide-react';

export default function FinanceCampusChallanLedgerPage() {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'COLLEGE' | 'SCHOOL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    Promise.all([
      fetch('/api/portals/transactions', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/institutions', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ]).then(([txRes, instRes]) => {
      setTransactions(txRes?.data || []);
      setInstitutions(instRes?.data || []);
      setIsLoading(false);
    });
  }, []);

  const enriched = useMemo(() => {
    return transactions.map((tx: any) => {
      const inst = institutions.find(
        (i: any) => i.id === tx.collegeId || i.id === tx.institutionId || i.code === tx.collegeId
      );
      const instName = tx.collegeName || tx.institutionName || inst?.name || 'Affiliated Campus';
      const isSchool =
        inst?.type === 'SCHOOL' ||
        instName.toLowerCase().includes('school') ||
        (tx.collegeId || '').includes('SIVA');
      return {
        ...tx,
        instName,
        instCode: inst?.code || tx.collegeId || 'CAMPUS',
        instType: isSchool ? 'SCHOOL' : 'COLLEGE',
      };
    });
  }, [transactions, institutions]);

  const filtered = useMemo(() => {
    return enriched.filter((tx) => {
      if (typeFilter !== 'ALL' && tx.instType !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (tx.instName || '').toLowerCase().includes(q) ||
          (tx.referenceNumber || tx.challanNumber || tx.id || '').toLowerCase().includes(q) ||
          (tx.bankName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [enriched, typeFilter, searchQuery]);

  const totalAmount = filtered.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
  const collegeTotal = enriched.filter((t) => t.instType === 'COLLEGE').reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
  const schoolTotal = enriched.filter((t) => t.instType === 'SCHOOL').reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

  const handleExportCsv = () => {
    const headers = ['Institution', 'Type', 'Challan/UTR Ref', 'Payment Mode', 'Bank', 'Date', 'Students', 'Amount', 'Status'];
    const rows = filtered.map((t) => [
      `"${t.instName}"`,
      t.instType,
      t.referenceNumber || t.challanNumber || t.id,
      t.paymentMode || 'NEFT_RTGS',
      `"${t.bankName || 'SBI'}"`,
      t.depositDate || t.createdAt || '',
      t.studentsCount || 1,
      t.amount || 0,
      t.status || 'CLEARED',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campus-challan-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-0 space-y-6 pb-12 font-sans text-slate-900">
      {/* Header */}
      <div className="bg-gradient-to-br from-[#0B2447] via-[#133366] to-[#1E3A8A] p-6 rounded-3xl text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-cyan-200 mb-2">
            <Receipt className="w-3.5 h-3.5" />
            Campus Remittance &amp; Challan Ledger
          </span>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Campus-Wise Challan &amp; Payment Ledger
          </h1>
          <p className="text-xs text-blue-100/80 mt-1">
            Track bulk bank challans, NEFT/RTGS transfers, and fee clearances submitted by College &amp; School Admins.
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="px-4 py-2.5 bg-white text-[#0B2447] hover:bg-blue-50 disabled:opacity-50 font-black text-xs rounded-xl transition-all shadow-sm flex items-center gap-2 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-[#0052CC]" />
          <span>Export Ledger CSV</span>
        </button>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Challans / Transfers</p>
          <p className="text-2xl font-black text-[#0B2447] mt-2">{filtered.length}</p>
        </div>
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Cleared Amount</p>
          <p className="text-2xl font-black text-emerald-600 mt-2">₹{totalAmount.toLocaleString('en-IN')}</p>
        </div>
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">College Remittances</p>
          <p className="text-2xl font-black text-blue-700 mt-2">₹{collegeTotal.toLocaleString('en-IN')}</p>
        </div>
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">School Remittances</p>
          <p className="text-2xl font-black text-indigo-700 mt-2">₹{schoolTotal.toLocaleString('en-IN')}</p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 self-start">
            {(['ALL', 'COLLEGE', 'SCHOOL'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setTypeFilter(tab)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  typeFilter === tab ? 'bg-white text-[#0B2447] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL' ? 'All Campuses' : tab === 'COLLEGE' ? 'Colleges' : 'Schools'}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search campus, challan no, or bank..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0052CC]"
            />
          </div>
        </div>

        {/* Ledger Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3.5 px-4">Institution / Campus</th>
                <th className="py-3.5 px-4">Challan / UTR Ref</th>
                <th className="py-3.5 px-4">Bank &amp; Mode</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4 text-right">Amount</th>
                <th className="py-3.5 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                    Loading campus challan ledger...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                    No campus challans or NEFT/RTGS clearances recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((tx, idx) => (
                  <tr key={tx.id || idx} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${tx.instType === 'SCHOOL' ? 'bg-indigo-50 text-indigo-600' : 'bg-blue-50 text-blue-600'}`}>
                          {tx.instType === 'SCHOOL' ? <School className="w-4 h-4" /> : <GraduationCap className="w-4 h-4" />}
                        </div>
                        <div>
                          <p className="font-bold text-[#0B2447]">{tx.instName}</p>
                          <p className="text-[10px] font-mono text-slate-400">{tx.instCode} • {tx.instType}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
                      {tx.referenceNumber || tx.challanNumber || tx.id}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-800">{tx.bankName || 'State Bank of India'}</p>
                      <p className="text-[10px] text-slate-500">{tx.paymentMode || 'NEFT / RTGS'}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      {tx.depositDate || (tx.createdAt ? new Date(tx.createdAt).toLocaleDateString('en-IN') : '—')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-black text-[#0B2447]">
                      ₹{(Number(tx.amount) || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        {tx.status || 'CLEARED'}
                      </span>
                    </td>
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
