"use client";

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Video, Users, CheckCircle2, Clock, Search, Calendar, Eye, X, Sparkles } from 'lucide-react';
import { useCollege } from '@/context/CollegeContext';

interface SessionItem {
  id: string;
  title: string;
  batchName?: string;
  courseName?: string;
  institutionId?: string;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  scheduledDate?: string;
  timeSlot?: string;
  status?: string;
  durationMinutes?: number;
  attendedCount?: number;
}

export default function AcademicManagerAttendanceSessionsPage() {
  const { selectedCollege, isOverall } = useCollege();
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [batches, setBatches] = useState<Array<{ id: string; name: string; institutionId?: string; tenantId?: string }>>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [inspectSession, setInspectSession] = useState<SessionItem | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<string>('ALL');
  const [dayFilter, setDayFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LIVE' | 'ENDED' | 'SCHEDULED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/live-classes', { cache: 'no-store', credentials: 'include' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/batches', { cache: 'no-store', credentials: 'include' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/students', { cache: 'no-store', credentials: 'include' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/attendance', { cache: 'no-store', credentials: 'include' }).then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ])
      .then(([cJson, bJson, sJson, aJson]) => {
        setSessions(Array.isArray(cJson?.data) ? cJson.data : []);
        setBatches(Array.isArray(bJson?.data) ? bJson.data : []);
        setStudents(Array.isArray(sJson?.data) ? sJson.data : []);
        setAttendanceRecords(Array.isArray(aJson?.data) ? aJson.data : []);
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      const batchMatch = selectedBatch === 'ALL' || s.batchName === selectedBatch;
      const st = (s.status || 'SCHEDULED').toUpperCase();
      const statusMatch = statusFilter === 'ALL' || st === statusFilter;
      const sD = s.scheduledStartTime ? new Date(s.scheduledStartTime) : null;
      const dayCode = sD ? ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][sD.getDay()] : '';
      const localDateStr = sD ? `${sD.getFullYear()}-${String(sD.getMonth() + 1).padStart(2, '0')}-${String(sD.getDate()).padStart(2, '0')}` : '';
      const isTodaySession = sD ? sD.toDateString() === new Date().toDateString() : false;
      const dayMatch =
        dayFilter === 'ALL' ||
        (dayFilter === 'TODAY' && isTodaySession) ||
        dayCode === dayFilter;
      const dateMatch = !dateFilter || localDateStr === dateFilter;
      const searchMatch =
        !q ||
        s.title?.toLowerCase().includes(q) ||
        s.batchName?.toLowerCase().includes(q) ||
        s.courseName?.toLowerCase().includes(q);
      return batchMatch && statusMatch && dayMatch && dateMatch && searchMatch;
    });
  }, [sessions, selectedBatch, statusFilter, dayFilter, dateFilter, searchQuery]);

  const liveCount = useMemo(
    () => filteredSessions.filter((s) => (s.status || '').toUpperCase() === 'LIVE').length,
    [filteredSessions]
  );

  const totalAttended = useMemo(
    () => filteredSessions.reduce((acc, s) => acc + (Number(s.attendedCount) || 0), 0),
    [filteredSessions]
  );

  const getStatusPillClass = (status?: string) => {
    const st = (status || 'SCHEDULED').toUpperCase();
    if (st === 'LIVE') return 'bg-[#FCE7F3] text-[#0D1B3E] border border-[#0D1B3E]';
    if (st === 'ENDED') return 'bg-[#D1FAE5] text-[#0D1B3E] border border-[#0D1B3E]';
    return 'bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]';
  };

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] min-h-[calc(100dvh-4rem)] space-y-5 pb-12 font-sans">
      {/* Header */}
      <div className="bg-[#FFFDF5] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] tracking-tight">
                Live Class Auto-Attendance
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]">
                <Sparkles className="w-3 h-3" />
                50%+ Rule
              </span>
            </div>
            <p className="text-xs text-[#0D1B3E]/75 font-medium mt-0.5">
              Automated attendance (50%+ session duration = Present) for {isOverall ? 'All Campuses' : selectedCollege?.name}.
            </p>
          </div>
        </div>
        <Link
          href="/academic-manager/live-classes"
          className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 w-full sm:w-auto shrink-0 transition-all"
        >
          <Video className="w-4 h-4" />
          <span>Schedule Live Class</span>
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#E0F2FE] p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider">Total Sessions</p>
          <p className="text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">{filteredSessions.length}</p>
        </div>
        <div className="bg-[#FCE7F3] p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider">Live Now</p>
          <p className="text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">{liveCount}</p>
        </div>
        <div className="bg-[#D1FAE5] p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider">Auto-Present</p>
          <p className="text-2xl font-black text-[#0D1B3E] mt-1 tabular-nums">{totalAttended}</p>
        </div>
        <div className="bg-[#FEF3C7] p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <p className="text-[11px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider">Rule</p>
          <p className="text-sm font-black text-[#0D1B3E] mt-2">50%+ Live Duration</p>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden">
        <div className="p-3 sm:p-4 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['ALL', 'LIVE', 'ENDED', 'SCHEDULED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-extrabold cursor-pointer border-2 border-[#0D1B3E] transition-all ${
                  statusFilter === st
                    ? 'bg-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]'
                    : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                }`}
              >
                {st === 'ALL' ? 'All Classes' : st}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
            >
              <option value="ALL">All Days</option>
              <option value="TODAY">Today</option>
              <option value="MON">Monday</option>
              <option value="TUE">Tuesday</option>
              <option value="WED">Wednesday</option>
              <option value="THU">Thursday</option>
              <option value="FRI">Friday</option>
              <option value="SAT">Saturday</option>
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#FCE7F3] hover:bg-[#F59E0B] border-2 border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] cursor-pointer transition-colors"
              >
                Clear
              </button>
            )}
            <select
              value={selectedBatch}
              onChange={(e) => setSelectedBatch(e.target.value)}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
            >
              <option value="ALL">All Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.name}>{b.name}</option>
              ))}
            </select>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search session..."
                className="w-full min-h-[36px] pl-8 pr-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs font-bold text-[#0D1B3E]/70">Loading live sessions...</div>
        ) : filteredSessions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] border-2 border-[#0D1B3E] mx-auto flex items-center justify-center">
              <Calendar className="w-6 h-6 text-[#0D1B3E]" />
            </div>
            <p className="text-xs font-black text-[#0D1B3E]">No Live Class Sessions Found</p>
            <p className="text-[11px] font-medium text-[#0D1B3E]/70">
              Sessions will appear here once scheduled in Live Classes or Master Timetable.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FEF3C7] border-b-2 border-[#0D1B3E] text-[11px] font-black text-[#0D1B3E] uppercase tracking-wider">
                    <th className="px-4 py-3">Session</th>
                    <th className="px-4 py-3">Batch &amp; Course</th>
                    <th className="px-4 py-3">Schedule</th>
                    <th className="px-4 py-3">Auto-Present</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0D1B3E]/15 text-xs">
                  {filteredSessions.map((s) => {
                    const sD = s.scheduledStartTime ? new Date(s.scheduledStartTime) : null;
                    const eD = s.scheduledEndTime ? new Date(s.scheduledEndTime) : null;
                    const dateText = sD ? sD.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : (s.scheduledDate || 'Today');
                    const timeText = sD && eD ? `${sD.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – ${eD.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : (s.timeSlot || '');
                    const presentForSession = attendanceRecords.filter((a) => a.classId === s.id && a.status === 'PRESENT').length || s.attendedCount || 0;
                    return (
                      <tr key={s.id} className="hover:bg-[#FEF9E7] transition-colors">
                        <td className="px-4 py-3 font-extrabold text-[#0D1B3E]">{s.title}</td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#0D1B3E]">{s.batchName || '—'}</p>
                          <p className="text-[11px] font-medium text-[#0D1B3E]/70">{s.courseName || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-[#0D1B3E]/80 font-semibold whitespace-nowrap">
                          {dateText} {timeText ? `• ${timeText}` : ''}
                        </td>
                        <td className="px-4 py-3 font-black text-[#0D1B3E]">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#D1FAE5] border border-[#0D1B3E]">
                            <Users className="w-3.5 h-3.5" />
                            {presentForSession}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black inline-flex items-center gap-1 ${getStatusPillClass(s.status)}`}>
                            <CheckCircle2 className="w-3 h-3" />
                            {(s.status || 'SCHEDULED').toUpperCase()}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setInspectSession(s)}
                            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FEF3C7] hover:bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-extrabold transition-all cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y-2 divide-[#0D1B3E]/15">
              {filteredSessions.map((s) => {
                const sD = s.scheduledStartTime ? new Date(s.scheduledStartTime) : null;
                const eD = s.scheduledEndTime ? new Date(s.scheduledEndTime) : null;
                const dateText = sD ? sD.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : (s.scheduledDate || 'Today');
                const timeText = sD && eD ? `${sD.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – ${eD.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : (s.timeSlot || '');
                const presentForSession = attendanceRecords.filter((a) => a.classId === s.id && a.status === 'PRESENT').length || s.attendedCount || 0;
                return (
                  <div key={s.id} className="p-3.5 space-y-2.5 bg-[#FFFDF5]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-black text-[#0D1B3E] leading-snug">{s.title}</p>
                        <p className="text-[11px] font-bold text-[#0D1B3E]/75 mt-0.5 truncate">
                          {s.batchName || '—'} • {s.courseName || '—'}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 inline-flex items-center gap-1 ${getStatusPillClass(s.status)}`}>
                        {(s.status || 'SCHEDULED').toUpperCase()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="text-[11px] font-semibold text-[#0D1B3E]/75 flex items-center gap-2 flex-wrap">
                        <span>{dateText} {timeText ? `• ${timeText}` : ''}</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#D1FAE5] border border-[#0D1B3E] text-[#0D1B3E] font-black">
                          <Users className="w-3 h-3" /> {presentForSession}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectSession(s)}
                        className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-[#FEF3C7] hover:bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-extrabold cursor-pointer shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ─── Session Attendance Details Modal ─── */}
      {inspectSession && (() => {
        const matchedBatch = batches.find((b) => b.name === inspectSession.batchName);
        const instId = inspectSession.institutionId || matchedBatch?.institutionId || matchedBatch?.tenantId || '';
        const sessionStudents = students.filter((st) =>
          (st.batchName && inspectSession.batchName && st.batchName.toLowerCase().includes(inspectSession.batchName.toLowerCase())) ||
          (instId && (st.collegeId === instId || st.tenantId === instId))
        );
        const sessionAtt = attendanceRecords.filter((a) => a.classId === inspectSession.id);
        const enriched = sessionStudents.map((st) => {
          const rec = sessionAtt.find(
            (a) => a.studentId === st.id || a.studentName?.toLowerCase() === st.name?.toLowerCase()
          );
          return {
            ...st,
            attStatus: rec?.status || 'ABSENT',
            stayMins: rec?.stayMins || rec?.durationMins || 0,
          };
        });
        const presentCount = enriched.filter((e) => e.attStatus === 'PRESENT').length;
        return (
          <div className="fixed inset-0 z-50 bg-[#0D1B3E]/55 backdrop-blur-xs flex justify-end" onClick={() => setInspectSession(null)}>
            <div className="w-full max-w-lg h-full bg-[#FFFDF5] border-l-2 border-[#0D1B3E] shadow-2xl flex flex-col text-[#0D1B3E]" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-4 sm:px-6 py-4 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] shrink-0">
                <div className="min-w-0 pr-2">
                  <h3 className="text-base font-black text-[#0D1B3E] truncate">{inspectSession.title}</h3>
                  <p className="text-xs font-semibold text-[#0D1B3E]/75 mt-0.5">
                    {inspectSession.batchName} • Present:{' '}
                    <span className="inline-block px-1.5 py-0.5 rounded bg-[#D1FAE5] border border-[#0D1B3E] text-[#0D1B3E] font-black">
                      {presentCount} / {enriched.length}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectSession(null)}
                  aria-label="Close session attendance drawer"
                  className="p-2 rounded-xl bg-[#FFFDF5] hover:bg-[#FCE7F3] border-2 border-[#0D1B3E] text-[#0D1B3E] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-[#0D1B3E]/15">
                {enriched.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#0D1B3E]/70 font-bold">No students enrolled in this batch.</div>
                ) : (
                  enriched.map((st) => (
                    <div key={st.id} className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#FEF9E7]/60">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#0D1B3E] truncate">{st.name}</p>
                        <p className="text-[11px] font-medium text-[#0D1B3E]/65 truncate">{st.email}</p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[11px] font-bold text-[#0D1B3E]/75">{st.stayMins} mins</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border border-[#0D1B3E] ${
                            st.attStatus === 'PRESENT'
                              ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                              : 'bg-[#FCE7F3] text-[#0D1B3E]'
                          }`}
                        >
                          {st.attStatus}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
