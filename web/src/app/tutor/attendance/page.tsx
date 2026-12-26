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
      const cached =
        sessionStorage.getItem('isml_tutor_attendance_cache') ||
        localStorage.getItem('isml_tutor_attendance_cache');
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
        let bts = Array.isArray(bJson?.data) ? bJson.data : [];
        const stds = Array.isArray(sJson?.data) ? sJson.data : [];
        if (bts.length === 0 && cls.length > 0) {
          const seen = new Set<string>();
          bts = cls
            .map((c: any) => ({ id: c.batchId || c.id, name: c.batchName || c.batch || '' }))
            .filter((b: any) => b.name && !seen.has(b.name) && seen.add(b.name));
        }
        setClasses(cls);
        setBatches(bts);
        setStudents(stds);
        if (bts.length > 0) setSelectedBatch(bts[0].name);
        if (cls.length > 0) setSelectedClassId(cls[0].id);
        try {
          const payload = JSON.stringify({ classes: cls, batches: bts, students: stds });
          sessionStorage.setItem('isml_tutor_attendance_cache', payload);
          localStorage.setItem('isml_tutor_attendance_cache', payload);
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
    <div className="bg-[#FFFBEB] -m-4 sm:-m-6 px-3 sm:px-6 py-4 sm:py-6 min-h-screen space-y-5 pb-12 font-sans overflow-x-hidden text-[#0D1B3E]">
      {/* Header */}
      <div className="bg-[#FFFDF5] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] tracking-tight flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#F59E0B] shrink-0" />
            <span>Auto-Attendance (Live Class Based)</span>
          </h1>
          <p className="text-xs text-[#0D1B3E]/70 mt-0.5 font-medium">
            Attendance is automatically marked when a student attends &ge; 50% ({requiredMinutes}+ mins of {sessionDuration}m session). No manual marking required.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-emerald-100 text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] sm:text-xs font-extrabold self-start sm:self-auto shrink-0">
          Auto-Tracked via Live Studio
        </span>
      </div>

      {/* Batch & Session Selector + Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#FFFDF5] p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-2">
          <label className="block text-xs font-extrabold text-[#0D1B3E] uppercase tracking-wider">
            Select Batch
          </label>
          <select
            value={selectedBatch}
            onChange={(e) => setSelectedBatch(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          >
            <option value="">-- Select Batch --</option>
            {batches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div className="bg-[#FFFDF5] p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-2">
          <label className="block text-xs font-extrabold text-[#0D1B3E] uppercase tracking-wider">
            Select Live Class Session
          </label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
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

        <div className="bg-[#FFFDF5] p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-extrabold text-[#0D1B3E]/70 uppercase tracking-wider">Auto-Present (50%+)</p>
            <p className="text-2xl font-black text-[#0D1B3E] mt-0.5">
              {presentCount} <span className="text-xs font-bold text-[#0D1B3E]/60">/ {filteredStudents.length}</span>
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-100 text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Roster Table */}
      <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden">
        <div className="p-4 bg-[#FFFBEB] border-b-2 border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Video className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span className="text-xs font-extrabold text-[#0D1B3E] truncate">
              {activeClass?.title || 'Student Attendance Roster'}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {(['ALL', 'PRESENT', 'ABSENT'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 sm:px-3.5 sm:py-1.5 rounded-xl text-xs font-bold cursor-pointer transition border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] ${
                  statusFilter === st
                    ? 'bg-[#F59E0B] text-[#0D1B3E]'
                    : 'bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E]'
                }`}
              >
                {st === 'ALL' ? 'All' : st === 'PRESENT' ? 'Present' : 'Absent'}
              </button>
            ))}
            <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/50 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
          </div>
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center justify-between gap-3 p-3 rounded-xl border-2 border-[#0D1B3E]/20 bg-[#FFFDF5] animate-pulse">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-40 bg-[#0D1B3E]/15 rounded" />
                  <div className="h-3 w-24 bg-[#0D1B3E]/10 rounded" />
                </div>
                <div className="h-7 w-20 bg-[#0D1B3E]/15 rounded-lg" />
              </div>
            ))}
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-xs font-bold text-[#0D1B3E]/70">No students found.</div>
        ) : (
          <div className="divide-y-2 divide-[#0D1B3E]/10">
            {filteredStudents.map((s) => {
              const rec = attendanceMap[s.id];
              const isPresent = rec?.status === 'PRESENT';
              const mins = rec?.minutes || 0;
              return (
                <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FFFBEB] transition">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#0D1B3E] truncate">{s.name}</p>
                    <p className="text-[11px] font-medium text-[#0D1B3E]/65 truncate">{s.email || s.rollNo}</p>
                  </div>
                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <span className="text-[11px] font-extrabold text-[#0D1B3E]/80">{mins} mins</span>
                    {isPresent ? (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-[#0D1B3E] border-2 border-[#0D1B3E] text-[10px] font-extrabold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        PRESENT
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-[#FFFBEB] text-[#0D1B3E]/70 border-2 border-[#0D1B3E]/40 text-[10px] font-extrabold flex items-center gap-1">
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
