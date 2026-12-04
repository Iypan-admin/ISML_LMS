'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, Sparkles } from 'lucide-react';

interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  category: string;
  institutionId?: string;
}

const CATEGORY_STYLES: Record<string, string> = {
  ACADEMIC: 'bg-sky-50 text-sky-700 border-sky-200',
  EXAM: 'bg-amber-50 text-amber-800 border-amber-200',
  HOLIDAY: 'bg-rose-50 text-rose-700 border-rose-200',
  BATCH: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export default function StudentCalendarPage() {
  const [currentDate, setCurrentDate] = useState(() => new Date(2026, 11, 1));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [studentTenantId, setStudentTenantId] = useState<string>('');

  useEffect(() => {
    try {
      const rawUser = localStorage.getItem('isml_user');
      if (rawUser) {
        const u = JSON.parse(rawUser);
        setStudentTenantId(u.tenantId || u.campusId || u.institutionId || '');
      }
      const rawEvents = localStorage.getItem('aiypan_academic_calendar_events');
      if (rawEvents) {
        setEvents(JSON.parse(rawEvents));
      }
    } catch {}
  }, []);

  const scopedEvents = useMemo(() => {
    return events.filter((ev) => {
      if (!ev.institutionId || ev.institutionId === 'ALL') return true;
      if (studentTenantId && ev.institutionId === studentTenantId) return true;
      return false;
    });
  }, [events, studentTenantId]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const monthName = currentDate.toLocaleString('en-IN', { month: 'long', year: 'numeric' });

  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [year, month]);

  const monthEvents = useMemo(() => {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    return scopedEvents.filter((e) => e.date.startsWith(prefix)).sort((a, b) => a.date.localeCompare(b.date));
  }, [scopedEvents, year, month]);

  return (
    <div className="w-full space-y-5 pb-12 font-sans text-slate-900">
      {/* Mild Pastel Hero Banner */}
      <div className="bg-gradient-to-r from-indigo-50 via-sky-50 to-emerald-50 border border-indigo-100/80 p-5 sm:p-6 rounded-3xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 border border-indigo-200/70 text-[11px] font-bold text-indigo-700 mb-2 shadow-2xs">
            <CalendarIcon className="w-3.5 h-3.5 text-indigo-600" />
            Academic Year 2026–2027
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Academic Calendar
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Term dates, exams, batch schedules, and holidays for your campus.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-sky-100/70 text-sky-800 border border-sky-200 text-[11px] font-bold">
            Academic
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-amber-100/70 text-amber-800 border border-amber-200 text-[11px] font-bold">
            Exam / Viva
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-rose-100/70 text-rose-800 border border-rose-200 text-[11px] font-bold">
            Holiday
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-emerald-100/70 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
            Batch Start
          </span>
        </div>
      </div>

      {/* Full-Width Responsive Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-9 bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <h2 className="text-base sm:text-lg font-black text-[#0B2447]">{monthName}</h2>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 text-slate-600 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentDate(new Date())}
                className="px-3.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-700 cursor-pointer transition-colors"
              >
                Today
              </button>
              <button
                onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 text-slate-600 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 bg-indigo-50/40 border-b border-slate-200 text-center text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-indigo-900/70 py-3">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {calendarDays.map((day, idx) => {
              if (!day) return <div key={`empty-${idx}`} className="min-h-[90px] sm:min-h-[104px] bg-slate-50/40" />;
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const dayEvents = scopedEvents.filter((e) => e.date === dateStr);
              const isToday = new Date().toISOString().slice(0, 10) === dateStr;
              const isWeekend = idx % 7 === 0 || idx % 7 === 6;

              return (
                <div
                  key={dateStr}
                  className={`min-h-[90px] sm:min-h-[104px] p-2 sm:p-2.5 flex flex-col gap-1.5 transition-colors ${
                    isToday
                      ? 'bg-indigo-50/50 ring-1 ring-inset ring-indigo-300'
                      : isWeekend
                      ? 'bg-slate-50/50'
                      : 'bg-white hover:bg-sky-50/30'
                  }`}
                >
                  <span
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full text-xs font-bold flex items-center justify-center ${
                      isToday ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700'
                    }`}
                  >
                    {day}
                  </span>
                  <div className="space-y-1">
                    {dayEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border truncate ${
                          CATEGORY_STYLES[ev.category] || CATEGORY_STYLES.ACADEMIC
                        }`}
                        title={ev.title}
                      >
                        {ev.title}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Upcoming Events Panel */}
        <div className="xl:col-span-3 bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-4 self-start">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-black text-[#0B2447] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              <span>{monthName}</span>
            </h3>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
              {monthEvents.length}
            </span>
          </div>
          {monthEvents.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No events scheduled for this month.</p>
          ) : (
            <div className="space-y-2.5">
              {monthEvents.map((ev) => (
                <div key={ev.id} className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-md text-[9px] font-black border ${CATEGORY_STYLES[ev.category] || CATEGORY_STYLES.ACADEMIC}`}>
                      {ev.category}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {ev.date}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-900">{ev.title}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
