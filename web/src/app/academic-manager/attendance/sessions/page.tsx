"use client";

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Video, Users, CheckCircle2, Clock, Search, Calendar, Eye, X } from 'lucide-react';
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

  return (
    <div className="bg-[#F7F6FB] -m-4 sm:-m-6 p-4 sm:p-6 min-h-screen space-y-5 pb-12 font-sans">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#0052CC]" />
            <span>Live Class Auto-Attendance</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated attendance (50%+ session duration = Present) for {isOverall ? 'All Campuses' : selectedCollege?.name}.
          </p>
        </div>
        <Link
          href="/academic-manager/live-classes"
          className="px-4 py-2 rounded-xl bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto shadow-xs"
        >
          <Video className="w-4 h-4" />
          <span>Schedule Live Class</span>
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Total Sessions</p>
          <p className="text-2xl font-black text-[#0B2447] mt-1">{filteredSessions.length}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Live Now</p>
          <p className="text-2xl font-black text-rose-600 mt-1">{liveCount}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Auto-Present</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{totalAttended}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Rule</p>
          <p className="text-sm font-extrabold text-[#0052CC] mt-2">50%+ Live Duration</p>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {(['ALL', 'LIVE', 'ENDED', 'SCHEDULED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition ${
                  statusFilter === st
                    ? 'bg-[#0052CC] text-white border-[#0052CC]'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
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
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#0B2447]"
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
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#0B2447]"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-600 cursor-pointer"
              >
                Clear
              </button>
            )}
            <select
              value={selectedBatch}
              onChange={(e) => setSelectedBatch(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#0B2447]"
            >
              <option value="ALL">All Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.name}>{b.name}</option>
              ))}
            </select>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search session..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#0052CC]"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">Loading live sessions...</div>
        ) : filteredSessions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-700">No Live Class Sessions Found</p>
            <p className="text-[11px] text-slate-500">
              Sessions will appear here once scheduled in Live Classes or Master Timetable.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <th className="px-4 py-3">Session</th>
                  <th className="px-4 py-3">Batch &amp; Course</th>
                  <th className="px-4 py-3">Schedule</th>
                  <th className="px-4 py-3">Auto-Present</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSessions.map((s) => {
                  const sD = s.scheduledStartTime ? new Date(s.scheduledStartTime) : null;
                  const eD = s.scheduledEndTime ? new Date(s.scheduledEndTime) : null;
                  const dateText = sD ? sD.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : (s.scheduledDate || 'Today');
                  const timeText = sD && eD ? `${sD.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – ${eD.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : (s.timeSlot || '');
                  const presentForSession = attendanceRecords.filter((a) => a.classId === s.id && a.status === 'PRESENT').length || s.attendedCount || 0;
                  return (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-bold text-[#0B2447]">{s.title}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-700">{s.batchName || '—'}</p>
                      <p className="text-[11px] text-slate-500">{s.courseName || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 font-medium whitespace-nowrap">
                      {dateText} {timeText ? `• ${timeText}` : ''}
                    </td>
                    <td className="px-4 py-3 font-extrabold text-emerald-600">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {presentForSession}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-1 rounded-full bg-blue-50 text-[#0052CC] border border-blue-100 text-[10px] font-extrabold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        {(s.status || 'SCHEDULED').toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectSession(s)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-[#0052CC] text-slate-700 hover:text-white text-[11px] font-bold transition cursor-pointer"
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
          <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end" onClick={() => setInspectSession(null)}>
            <div className="w-full max-w-lg h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
                <div>
                  <h3 className="text-base font-extrabold text-[#0B2447]">{inspectSession.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {inspectSession.batchName} • Present: <strong className="text-emerald-600">{presentCount}</strong> / {enriched.length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectSession(null)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {enriched.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 font-semibold">No students enrolled in this batch.</div>
                ) : (
                  enriched.map((st) => (
                    <div key={st.id} className="px-6 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 truncate">{st.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">{st.email}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[11px] font-semibold text-slate-500">{st.stayMins} mins</span>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                            st.attStatus === 'PRESENT'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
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
