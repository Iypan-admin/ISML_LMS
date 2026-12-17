"use client";

import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Users, Video, XCircle, Search } from 'lucide-react';

interface LiveClassItem {
  id: string;
  title: string;
  batchName?: string;
  courseName?: string;
  scheduledDate?: string;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  status?: string;
  durationMinutes?: number;
}

interface StudentItem {
  id: string;
  name: string;
  email?: string;
  rollNo?: string;
  batchName?: string;
  collegeId?: string;
  tenantId?: string;
}

export default function TutorAutoAttendancePage() {
  const [classes, setClasses] = useState<LiveClassItem[]>([]);
  const [batches, setBatches] = useState<Array<{ id: string; name: string; institutionId?: string; tenantId?: string }>>([]);
  const [selectedBatch, setSelectedBatch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PRESENT' | 'ABSENT'>('ALL');
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, { minutes: number; status: 'PRESENT' | 'ABSENT' }>>({});

  useLayoutEffect(() => {
    try {
      const cached = localStorage.getItem('isml_tutor_attendance_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.classes)) setClasses(parsed.classes);
        if (Array.isArray(parsed?.batches)) {
          setBatches(parsed.batches);
          if (parsed.batches.length > 0) setSelectedBatch(parsed.batches[0].name);
        }
        if (Array.isArray(parsed?.students)) setStudents(parsed.students);
        if (parsed?.classes?.length > 0) setSelectedClassId(parsed.classes[0].id);
        setLoading(false);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const token = typeof window !== 'undefined'
      ? (sessionStorage.getItem('isml_token') || localStorage.getItem('isml_token') || localStorage.getItem('token') || '')
      : '';
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
    Promise.all([
      fetch('/api/live-classes', { cache: 'no-store', credentials: 'include', headers, signal: controller.signal }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/batches', { cache: 'no-store', credentials: 'include', headers, signal: controller.signal }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/students', { cache: 'no-store', credentials: 'include', headers, signal: controller.signal }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ])
      .then(([cJson, bJson, sJson]) => {
        const cls = Array.isArray(cJson?.data) ? cJson.data : [];
        const bts = Array.isArray(bJson?.data) ? bJson.data : [];
        const stds = Array.isArray(sJson?.data) ? sJson.data : [];
        setClasses(cls);
        setBatches(bts);
        setStudents(stds);
        if (bts.length > 0) setSelectedBatch(bts[0].name);
        if (cls.length > 0) setSelectedClassId(cls[0].id);
        try {
          localStorage.setItem('isml_tutor_attendance_cache', JSON.stringify({ classes: cls, batches: bts, students: stds }));
        } catch {}
      })
      .finally(() => {
        clearTimeout(timer);
        setLoading(false);
      });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || classes[0] || null,
    [classes, selectedClassId]
  );

  const sessionDuration = activeClass?.durationMinutes || 60;
  const requiredMinutes = Math.ceil(sessionDuration * 0.5);

  useLayoutEffect(() => {
    try {
      const cached = localStorage.getItem('isml_tutor_attendance_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.classes)) setClasses(parsed.classes);
        if (Array.isArray(parsed?.batches)) {
          setBatches(parsed.batches);
          if (parsed.batches.length > 0) setSelectedBatch(parsed.batches[0].name);
        }
        if (Array.isArray(parsed?.students)) setStudents(parsed.students);
        if (parsed?.classes?.length > 0) setSelectedClassId(parsed.classes[0].id);
        setLoading(false);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!selectedClassId) return;
    fetch(`/api/live-classes/${selectedClassId}/interactive-state`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const pings = json?.data?.attendancePings || json?.attendancePings || {};
        const next: Record<string, { minutes: number; status: 'PRESENT' | 'ABSENT' }> = {};
        Object.entries(pings).forEach(([studentId, val]: [string, any]) => {
          const mins = Number(val?.minutes || val?.durationMinutes || 0);
          next[studentId] = {
            minutes: mins,
            status: mins >= requiredMinutes ? 'PRESENT' : 'ABSENT',
          };
        });
        setAttendanceMap(next);
      })
      .catch(() => setAttendanceMap({}));
  }, [selectedClassId, requiredMinutes]);

  const filteredStudents = useMemo(() => {
    if (!selectedBatch) return [];
    const q = searchQuery.trim().toLowerCase();
    const selectedBatchObj = batches.find((b) => b.name === selectedBatch);
    const batchInstId = selectedBatchObj?.institutionId || selectedBatchObj?.tenantId || '';
    return students.filter((s) => {
      const batchMatch =
        (s.batchName && s.batchName.toLowerCase().includes(selectedBatch.toLowerCase())) ||
        (batchInstId && (s.collegeId === batchInstId || s.tenantId === batchInstId));
      const searchMatch =
        !q ||
        s.name?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.rollNo?.toLowerCase().includes(q);
      const isPresent = attendanceMap[s.id]?.status === 'PRESENT';
      const statusMatch =
        statusFilter === 'ALL' ||
        (statusFilter === 'PRESENT' && isPresent) ||
        (statusFilter === 'ABSENT' && !isPresent);
      return batchMatch && searchMatch && statusMatch;
    });
  }, [students, searchQuery, selectedBatch, statusFilter, attendanceMap]);

  const presentCount = useMemo(
    () => filteredStudents.filter((s) => attendanceMap[s.id]?.status === 'PRESENT').length,
    [filteredStudents, attendanceMap]
  );

  return (
    <div className="bg-[#F7F6FB] -m-4 sm:-m-6 p-4 sm:p-6 min-h-screen space-y-5 pb-12 font-sans">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#0052CC]" />
            <span>Auto-Attendance (Live Class Based)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Attendance is automatically marked when a student attends &ge; 50% ({requiredMinutes}+ mins of {sessionDuration}m session). No manual marking required.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold self-start sm:self-auto">
          Auto-Tracked via Live Studio
        </span>
      </div>

      {/* Batch & Session Selector + Stats */}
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
            <option value="">-- Select Batch --</option>
            {batches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-2">
          <label className="block text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
            Select Live Class Session
          </label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
          >
            {classes.length === 0 ? (
              <option value="">No live classes found</option>
            ) : (
              classes.map((c) => {
                const sD = c.scheduledStartTime ? new Date(c.scheduledStartTime) : null;
                const eD = c.scheduledEndTime ? new Date(c.scheduledEndTime) : null;
                const dateLabel = sD ? sD.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '';
                const timeLabel = sD && eD ? `${sD.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – ${eD.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';
                return (
                  <option key={c.id} value={c.id}>
                    {dateLabel ? `${dateLabel} • ${timeLabel} — ` : ''}{c.title} {c.batchName ? `(${c.batchName})` : ''}
                  </option>
                );
              })
            )}
          </select>
        </div>

        <div className="bg-gradient-to-br from-emerald-50/80 via-white to-sky-50/70 p-4 rounded-2xl border border-emerald-200/80 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Auto-Present (50%+)</p>
            <p className="text-2xl font-black text-emerald-900 mt-0.5">
              {presentCount} <span className="text-xs font-semibold text-slate-500">/ {filteredStudents.length}</span>
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shadow-2xs">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Roster Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 bg-gradient-to-r from-indigo-50/70 via-sky-50/70 to-emerald-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Video className="w-4 h-4 text-[#0052CC]" />
            <span className="text-xs font-extrabold text-[#0B2447]">
              {activeClass?.title || 'Student Attendance Roster'}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {(['ALL', 'PRESENT', 'ABSENT'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition border ${
                  statusFilter === st
                    ? 'bg-[#0052CC] text-white border-[#0052CC]'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {st === 'ALL' ? 'All' : st === 'PRESENT' ? 'Present' : 'Absent'}
              </button>
            ))}
            <div className="relative w-full sm:w-56">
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
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">Loading attendance logs...</div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">No students found.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredStudents.map((s) => {
              const rec = attendanceMap[s.id];
              const isPresent = rec?.status === 'PRESENT';
              const mins = rec?.minutes || 0;
              return (
                <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{s.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{s.email || s.rollNo}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] font-bold text-slate-600">{mins} mins</span>
                    {isPresent ? (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        PRESENT
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-extrabold flex items-center gap-1">
                        <XCircle className="w-3 h-3" />
                        ABSENT
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
