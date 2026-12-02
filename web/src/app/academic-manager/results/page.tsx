"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { Award, Search, Users, TrendingUp, CheckCircle2 } from 'lucide-react';
import { useCollege } from '@/context/CollegeContext';

interface BatchItem {
  id: string;
  name: string;
  code?: string;
  institutionId?: string;
}

interface StudentItem {
  id: string;
  name: string;
  email?: string;
  rollNo?: string;
  batchName?: string;
  tenantId?: string;
  collegeId?: string;
  averageScore?: number;
  overallProgress?: number;
  overallAttendance?: number;
}

export default function AcademicManagerResultsPage() {
  const { selectedCollegeId, isOverall, selectedCollege } = useCollege();
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [selectedBatch, setSelectedBatch] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/portals/batches', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/students', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ])
      .then(([bJson, sJson]) => {
        const bts = Array.isArray(bJson?.data) ? bJson.data : [];
        const stds = Array.isArray(sJson?.data) ? sJson.data : [];
        setBatches(bts);
        setStudents(stds);
        if (bts.length > 0) setSelectedBatch(bts[0].name);
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const campusMatch =
        isOverall || s.tenantId === selectedCollegeId || s.collegeId === selectedCollegeId;
      const batchMatch =
        !selectedBatch ||
        (s.batchName && s.batchName.toLowerCase().includes(selectedBatch.toLowerCase()));
      const searchMatch =
        !q ||
        s.name?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.rollNo?.toLowerCase().includes(q);
      return campusMatch && batchMatch && searchMatch;
    });
  }, [students, isOverall, selectedCollegeId, selectedBatch, searchQuery]);

  const avgScore = useMemo(() => {
    if (filteredStudents.length === 0) return 0;
    const sum = filteredStudents.reduce((acc, s) => acc + (Number(s.averageScore) || 0), 0);
    return Math.round(sum / filteredStudents.length);
  }, [filteredStudents]);

  return (
    <div className="bg-[#F7F6FB] -m-4 sm:-m-6 p-4 sm:p-6 min-h-screen space-y-5 pb-12 font-sans">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
            <Award className="w-5 h-5 text-[#0052CC]" />
            <span>Results &amp; Academic Progress</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Batch-wise student assessment scores and course progress for {isOverall ? 'All Campuses' : selectedCollege?.name}.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-full bg-blue-50 text-[#0052CC] border border-blue-100 text-xs font-extrabold self-start sm:self-auto">
          {filteredStudents.length} Students
        </span>
      </div>

      {/* Batch Filter & Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-2">
          <label className="block text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
            Select Batch
          </label>
          <select
            value={selectedBatch}
            onChange={(e) => setSelectedBatch(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
          >
            <option value="">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name} {b.code ? `(${b.code})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase">Batch Learners</p>
            <p className="text-2xl font-black text-[#0B2447] mt-0.5">{filteredStudents.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0052CC] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase">Batch Avg Score</p>
            <p className="text-2xl font-black text-emerald-600 mt-0.5">{avgScore}%</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs font-extrabold text-[#0B2447]">
            {selectedBatch || 'All Batches'} — Student Performance
          </span>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#0052CC]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">Loading results...</div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-xs font-semibold text-slate-500">
            No student results found for this batch.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Course Progress</th>
                  <th className="px-4 py-3">Avg Score</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredStudents.map((s) => {
                  const score = Number(s.averageScore) || 0;
                  const progress = Number(s.overallProgress) || 0;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#0B2447]">{s.name}</p>
                        <p className="text-[11px] text-slate-500">{s.email || s.rollNo}</p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {s.batchName || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full bg-[#0052CC] rounded-full" style={{ width: `${progress}%` }} />
                          </div>
                          <span className="font-bold text-slate-700">{progress}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-extrabold text-[#0B2447]">{score}%</td>
                      <td className="px-4 py-3">
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Active
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
