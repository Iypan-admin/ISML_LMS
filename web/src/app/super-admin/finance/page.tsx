"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { Wallet, Building2, BookOpen, Search, CheckCircle2 } from 'lucide-react';
import { fastFetch } from '@/lib/fastCache';
import { useCollege } from '@/context/CollegeContext';

interface CourseFeeItem {
  id: string;
  code: string;
  name: string;
  courseFee?: number;
  emiEnabled?: boolean;
  emiMonths?: number;
  status?: string;
  collegeName?: string;
  segment?: 'COLLEGE' | 'SCHOOL' | 'RETAIL';
}

export default function SuperAdminFinancePage() {
  const { institutionCategory } = useCollege();
  const [courses, setCourses] = useState<CourseFeeItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem('isml_finance_courses_cache');
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return [];
  });
  const [segment, setSegment] = useState<'ALL' | 'COLLEGE' | 'SCHOOL' | 'RETAIL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setSegment(institutionCategory === 'ALL' ? 'RETAIL' : institutionCategory);
  }, [institutionCategory]);

  useEffect(() => {
    fastFetch('/api/portals/courses?includeDrafts=true', (json) => {
      const list = Array.isArray(json?.data) ? json.data : [];
      const mapped = list.map((c: any) => {
        const isSchool = /school|siva|sch-/i.test(`${c.code} ${c.name} ${c.collegeName || ''}`);
        const isRetail = /retail|individual|b2c/i.test(`${c.code} ${c.name} ${c.collegeName || ''}`);
        return {
          ...c,
          segment: isRetail ? 'RETAIL' : isSchool ? 'SCHOOL' : 'COLLEGE',
        };
      });
      setCourses(mapped);
      try {
        sessionStorage.setItem('isml_finance_courses_cache', JSON.stringify(mapped));
      } catch {}
      setLoading(false);
    });
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      const segMatch = segment === 'ALL' || c.segment === segment;
      const searchMatch =
        !q ||
        c.name?.toLowerCase().includes(q) ||
        c.code?.toLowerCase().includes(q);
      return segMatch && searchMatch;
    });
  }, [courses, segment, searchQuery]);

  return (
    <div className="bg-[#F7F6FB] p-2 sm:p-3 min-h-screen space-y-5 pb-12 font-sans w-full">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#0052CC]" />
            <span>Finance &amp; Treasury</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Unified course fee &amp; EMI overview across Colleges, Schools, and Retail learners.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-full bg-blue-50 text-[#0052CC] border border-blue-100 text-xs font-extrabold self-start sm:self-auto">
          {filtered.length} Courses
        </span>
      </div>

      {/* Segment Filter & Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {([
              { id: 'ALL', label: 'All Segments' },
              { id: 'COLLEGE', label: 'Colleges' },
              { id: 'SCHOOL', label: 'Schools' },
              { id: 'RETAIL', label: 'Retail' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSegment(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition ${
                  segment === tab.id
                    ? 'bg-[#0052CC] text-white border-[#0052CC]'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search course or code..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#0052CC]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">Loading finance data...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-700">No Courses Found</p>
            <p className="text-[11px] text-slate-500">No courses match the selected segment.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Segment</th>
                  <th className="px-4 py-3">Course Fee</th>
                  <th className="px-4 py-3">EMI Option</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#0B2447] flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-[#0052CC]" />
                        <span>{c.name}</span>
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">{c.code}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-extrabold">
                        {c.segment}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-extrabold text-[#0B2447]">
                      ₹{Number(c.courseFee || 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-600">
                      {c.emiEnabled ? `${c.emiMonths || 3} Installments` : 'One-Time'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        {c.status || 'PUBLISHED'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
