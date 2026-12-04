'use client';

import React, { useState, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock,
  Sparkles,
  X,
} from 'lucide-react';
import { useCollege } from '@/context/CollegeContext';

interface CalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  category: 'ACADEMIC' | 'EXAM' | 'HOLIDAY' | 'BATCH';
}

const INITIAL_EVENTS: CalendarEvent[] = [];

const CATEGORY_STYLES: Record<CalendarEvent['category'], string> = {
  ACADEMIC: 'bg-blue-50 text-blue-700 border-blue-200',
  EXAM: 'bg-amber-50 text-amber-800 border-amber-200',
  HOLIDAY: 'bg-rose-50 text-rose-700 border-rose-200',
  BATCH: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export default function SuperAdminAcademicCalendarPage() {
  const { institutions } = useCollege();
  const [scopeType, setScopeType] = useState<'ALL' | 'COLLEGE' | 'SCHOOL'>('ALL');
  const [selectedInst, setSelectedInst] = useState<string>('ALL');
  const [currentDate, setCurrentDate] = useState(() => new Date(2026, 11, 1)); // Dec 2026
  const [events, setEvents] = useState<CalendarEvent[]>(INITIAL_EVENTS);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState('2026-12-10');
  const [newCategory, setNewCategory] = useState<string>('ACADEMIC');
  const [customCategory, setCustomCategory] = useState('');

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
    return events.filter((e) => e.date.startsWith(prefix)).sort((a, b) => a.date.localeCompare(b.date));
  }, [events, year, month]);

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDate) return;
    const cat = newCategory === 'CUSTOM' ? (customCategory.trim() || 'ACADEMIC') : newCategory;
    const newEv = {
      id: `ev-${Date.now()}`,
      date: newDate,
      title: newTitle.trim(),
      category: cat as any,
      institutionId: selectedInst || 'ALL',
    };
    setEvents((prev) => {
      const next = [...prev, newEv];
      try {
        localStorage.setItem('aiypan_academic_calendar_events', JSON.stringify(next));
      } catch {}
      return next;
    });
    setNewTitle('');
    setShowAddModal(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-0 space-y-6 pb-12 font-sans text-slate-900">
      {/* Header */}
      <div className="bg-gradient-to-br from-[#0B2447] via-[#133366] to-[#1E3A8A] p-6 rounded-3xl text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-cyan-200 mb-2">
            <CalendarIcon className="w-3.5 h-3.5" />
            Academic Year 2026–2027
          </span>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Academic Calendar &amp; Cycles
          </h1>
          <p className="text-xs text-blue-100/80 mt-1">
            Interactive monthly schedule for term commencements, exams, batch launches, and institutional holidays.
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2.5 bg-white text-[#0B2447] hover:bg-blue-50 font-black text-xs rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#0052CC]" />
          <span>Add Calendar Event</span>
        </button>
      </div>

      {/* Main Calendar + Upcoming Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Monthly Calendar Grid (8 cols) */}
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-base font-black text-[#0B2447]">{monthName}</h2>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentDate(new Date())}
                className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Today
              </button>
              <button
                onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200 text-center text-[10px] font-black uppercase tracking-wider text-slate-500 py-2.5">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {calendarDays.map((day, idx) => {
              if (!day) {
                return <div key={`empty-${idx}`} className="min-h-[86px] bg-slate-50/40" />;
              }
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const dayEvents = events.filter((e) => e.date === dateStr);
              const isToday = new Date().toISOString().slice(0, 10) === dateStr;

              return (
                <div
                  key={dateStr}
                  onClick={() => {
                    setNewDate(dateStr);
                    setShowAddModal(true);
                  }}
                  className="min-h-[86px] p-2 hover:bg-blue-50/40 transition-colors cursor-pointer flex flex-col gap-1"
                >
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                      isToday ? 'bg-[#0052CC] text-white' : 'text-slate-700'
                    }`}
                  >
                    {day}
                  </span>
                  <div className="space-y-1">
                    {dayEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold border truncate ${CATEGORY_STYLES[ev.category]}`}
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

        {/* Right Side: Month Schedule & Legend (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0B2447]">Events in {monthName}</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200">
                {monthEvents.length}
              </span>
            </div>

            {monthEvents.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No events scheduled for this month.</p>
            ) : (
              <div className="space-y-2.5">
                {monthEvents.map((ev) => (
                  <div key={ev.id} className="p-3 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2 py-0.5 rounded text-[9px] font-black border ${CATEGORY_STYLES[ev.category]}`}>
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

          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Quick Schedule</span>
            </h3>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-bold">
              {([
                { id: 'ACADEMIC', label: 'Academic', style: 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100' },
                { id: 'EXAM', label: 'Exam / Viva', style: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
                { id: 'HOLIDAY', label: 'Holiday', style: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100' },
                { id: 'BATCH', label: 'Batch Start', style: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' },
              ] as const).map((cat) => {
                const count = monthEvents.filter((e) => e.category === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setNewCategory(cat.id);
                      setShowAddModal(true);
                    }}
                    className={`px-3 py-2 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${cat.style}`}
                  >
                    <span>+ {cat.label}</span>
                    <span className="px-1.5 py-0.2 rounded-md bg-white/70 text-[10px] font-black">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Add Event Right-Side Slide-Over Drawer */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
          <form
            onSubmit={handleAddEvent}
            className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
          >
            <div className="px-6 py-5 bg-[#0B2447] text-white flex items-center justify-between shrink-0">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                  Academic Calendar
                </span>
                <h3 className="text-base font-black text-white mt-0.5">Add Calendar Event</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Event Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. French A1 Mid-Term Assessment"
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-[#0052CC]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Date *</label>
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-[#0052CC]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Institution Scope</label>
                <div className="flex gap-1.5 mb-2">
                  {(['ALL', 'COLLEGE', 'SCHOOL'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setScopeType(t);
                        setSelectedInst('ALL');
                      }}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        scopeType === t
                          ? 'bg-[#0052CC] text-white border-[#0052CC]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {t === 'ALL' ? 'All' : t === 'COLLEGE' ? 'Colleges' : 'Schools'}
                    </button>
                  ))}
                </div>
                <select
                  value={selectedInst}
                  onChange={(e) => setSelectedInst(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-[#0052CC] cursor-pointer"
                >
                  <option value="ALL">
                    {scopeType === 'COLLEGE' ? 'Select College...' : scopeType === 'SCHOOL' ? 'Select School...' : 'All Institutions'}
                  </option>
                  {institutions
                    .filter((inst: any) => {
                      const isSchool = inst.type === 'SCHOOL' || inst.name?.toLowerCase().includes('school');
                      if (scopeType === 'COLLEGE') return !isSchool;
                      if (scopeType === 'SCHOOL') return isSchool;
                      return true;
                    })
                    .map((inst: any) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Notes / Description</label>
                <textarea
                  rows={2}
                  placeholder="Optional instructions or venue details..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-[#0052CC] resize-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Category *</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-[#0052CC] cursor-pointer"
                >
                  <option value="ACADEMIC">Academic</option>
                  <option value="EXAM">Exam / Viva</option>
                  <option value="HOLIDAY">Holiday</option>
                  <option value="BATCH">Batch Start</option>
                  <option value="CUSTOM">Custom...</option>
                </select>
                {newCategory === 'CUSTOM' && (
                  <input
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="Type custom category (e.g. Workshop)"
                    className="w-full mt-2 p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-[#0052CC]"
                  />
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Calendar Preview</p>
                <div className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-bold border ${CATEGORY_STYLES[newCategory as CalendarEvent['category']] || CATEGORY_STYLES.ACADEMIC}`}>
                  {newTitle.trim() || 'Event Title'} • {newCategory === 'CUSTOM' ? (customCategory.trim() || 'CUSTOM') : newCategory} • {newDate}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-white shrink-0">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                Save Event
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
