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
import { useToast } from '@/context/ToastContext';

interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  category: string;
  institutionId?: string;
}

const CATEGORY_STYLES: Record<string, string> = {
  ACADEMIC: 'bg-[#E0F2FE] text-[#0D1B3E] border-[#0D1B3E]/40',
  EXAM: 'bg-[#FEF3C7] text-[#0D1B3E] border-[#0D1B3E]/40',
  HOLIDAY: 'bg-[#FCE7F3] text-[#0D1B3E] border-[#0D1B3E]/40',
  BATCH: 'bg-[#D1FAE5] text-[#0D1B3E] border-[#0D1B3E]/40',
};

export default function AcademicManagerCalendarPage() {
  const { institutions } = useCollege();
  const { showSuccess } = useToast();
  const [scopeType, setScopeType] = useState<'ALL' | 'COLLEGE' | 'SCHOOL'>('ALL');
  const [selectedInst, setSelectedInst] = useState<string>('ALL');
  const [currentDate, setCurrentDate] = useState(() => new Date(2026, 11, 1));
  const [events, setEvents] = useState<CalendarEvent[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('aiypan_academic_calendar_events');
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    return [];
  });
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

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDate) return;
    const cat = newCategory === 'CUSTOM' ? (customCategory.trim() || 'ACADEMIC') : newCategory;
    const newEv: CalendarEvent = {
      id: `ev-${Date.now()}`,
      date: newDate,
      title: newTitle.trim(),
      category: cat,
      institutionId: selectedInst || 'ALL',
    };

    setEvents((prev) => {
      const next = [...prev, newEv];
      try {
        localStorage.setItem('aiypan_academic_calendar_events', JSON.stringify(next));
      } catch {}
      return next;
    });

    // Submit to Super Admin / Admin Head Approvals Queue
    await fetch('/api/portals/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: `appr-cal-${Date.now()}`,
        requestType: 'CALENDAR_EVENT_CREATION',
        module: 'Academic Calendar',
        title: `Calendar Event: ${newEv.title} (${newEv.date})`,
        description: `Academic Manager proposed "${newEv.title}" [${newEv.category}] for ${newEv.date}.`,
        entityType: 'CALENDAR_EVENT',
        entityId: newEv.id,
        requestedByUserId: 'Academic Manager',
        priority: 'MEDIUM',
        submittedPayload: newEv,
        details: newEv,
      }),
    }).catch(() => null);

    showSuccess(`Calendar event "${newEv.title}" submitted for Super Admin / Admin Head approval.`);
    setNewTitle('');
    setShowAddModal(false);
  };

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 font-sans">
      {/* Header */}
      <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <CalendarIcon className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E0F2FE] border border-[#0D1B3E] text-[10px] font-black uppercase tracking-wider text-[#0D1B3E] mb-1.5">
              <CalendarIcon className="w-3 h-3" />
              Academic Year 2026–2027
            </span>
            <h1 className="text-lg sm:text-2xl font-black tracking-tight text-[#0D1B3E] leading-tight">
              Academic Calendar &amp; Cycles
            </h1>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
              Schedule term dates, exams, batch launches, and holidays (routed to Super Admin / Admin Head for approval).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="min-h-[40px] w-full sm:w-auto px-3.5 py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] font-extrabold text-xs rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Add Calendar Event</span>
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Calendar Grid */}
        <section className="lg:col-span-8 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
          <div className="px-3.5 sm:px-5 py-3 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-black text-[#0D1B3E] tracking-tight truncate">
              {monthName}
            </h2>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
                aria-label="Previous month"
                className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] hover:bg-[#FEF3C7] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentDate(new Date())}
                className="min-h-[36px] px-3 py-1 rounded-xl bg-[#0D1B3E] text-[#FFFBEB] border-2 border-[#0D1B3E] hover:bg-[#1E3A8A] text-xs font-extrabold cursor-pointer transition-colors"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
                aria-label="Next month"
                className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] hover:bg-[#FEF3C7] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 bg-[#0D1B3E] text-[#FFFBEB] text-center text-[10px] sm:text-[11px] font-black uppercase tracking-wider py-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-[#0D1B3E]/15 bg-[#FFFDF5]">
            {calendarDays.map((day, idx) => {
              if (!day) {
                return <div key={`empty-${idx}`} className="min-h-[64px] sm:min-h-[86px] bg-[#FEF9E7]/50" />;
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
                  className="min-h-[64px] sm:min-h-[86px] p-1 sm:p-2 hover:bg-[#FEF3C7]/60 transition-colors cursor-pointer flex flex-col gap-1 min-w-0"
                >
                  <span
                    className={`w-6 h-6 rounded-lg text-[11px] sm:text-xs font-extrabold flex items-center justify-center shrink-0 ${
                      isToday
                        ? 'bg-[#0D1B3E] text-[#FFFBEB] border border-[#0D1B3E]'
                        : 'text-[#0D1B3E]'
                    }`}
                  >
                    {day}
                  </span>
                  <div className="space-y-1 min-w-0">
                    {dayEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className={`px-1 sm:px-1.5 py-0.5 rounded text-[9px] font-extrabold border truncate ${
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
        </section>

        {/* Right Sidebar */}
        <div className="lg:col-span-4 space-y-4">
          <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b-2 border-[#0D1B3E]/10">
              <h3 className="text-sm font-black text-[#0D1B3E] truncate">Events in {monthName}</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E] tabular-nums shrink-0">
                {monthEvents.length}
              </span>
            </div>
            {monthEvents.length === 0 ? (
              <p className="text-xs font-medium text-[#0D1B3E]/60 py-6 text-center bg-[#FEF9E7] rounded-xl border border-dashed border-[#0D1B3E]/25">
                No events scheduled for this month.
              </p>
            ) : (
              <div className="space-y-2.5">
                {monthEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E]/30 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase border ${
                          CATEGORY_STYLES[ev.category] || CATEGORY_STYLES.ACADEMIC
                        }`}
                      >
                        {ev.category}
                      </span>
                      <span className="text-[10px] font-mono font-bold text-[#0D1B3E]/75 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {ev.date}
                      </span>
                    </div>
                    <p className="text-xs font-extrabold text-[#0D1B3E]">{ev.title}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-[#0D1B3E] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Quick Schedule</span>
            </h3>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-extrabold">
              {([
                { id: 'ACADEMIC', label: 'Academic', style: 'bg-[#E0F2FE] hover:bg-[#BAE6FD]' },
                { id: 'EXAM', label: 'Exam / Viva', style: 'bg-[#FEF3C7] hover:bg-[#FDE68A]' },
                { id: 'HOLIDAY', label: 'Holiday', style: 'bg-[#FCE7F3] hover:bg-[#FBCFE8]' },
                { id: 'BATCH', label: 'Batch Start', style: 'bg-[#D1FAE5] hover:bg-[#A7F3D0]' },
              ] as const).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setNewCategory(cat.id);
                    setShowAddModal(true);
                  }}
                  className={`min-h-[40px] px-2.5 py-2 rounded-xl border-2 border-[#0D1B3E] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-between gap-1.5 transition-all cursor-pointer ${cat.style}`}
                >
                  <span className="truncate">+ {cat.label}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-[#FFFDF5] border border-[#0D1B3E]/40 text-[10px] font-black tabular-nums shrink-0">
                    {monthEvents.filter((e) => e.category === cat.id).length}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Add Calendar Event Drawer */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#0D1B3E]/45 backdrop-blur-xs">
          <form
            onSubmit={handleAddEvent}
            className="w-full max-w-md bg-[#FFFBEB] text-[#0D1B3E] h-full shadow-2xl border-l-2 border-[#0D1B3E] flex flex-col"
          >
            <div className="px-5 py-4 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex items-center justify-between shrink-0">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-[#D97706]">
                  Academic Calendar
                </span>
                <h3 className="text-base font-black text-[#0D1B3E] mt-0.5">Add Calendar Event</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#FCE7F3] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
              <div>
                <label className="block font-extrabold text-[#0D1B3E] mb-1.5">Event Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. French A1 Mid-Term Assessment"
                  className="w-full min-h-[42px] px-3 py-2.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/40 outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>
              <div>
                <label className="block font-extrabold text-[#0D1B3E] mb-1.5">Date *</label>
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl font-semibold text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>
              <div>
                <label className="block font-extrabold text-[#0D1B3E] mb-1.5">Institution Scope</label>
                <div className="flex gap-1.5 mb-2">
                  {(['ALL', 'COLLEGE', 'SCHOOL'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setScopeType(t);
                        setSelectedInst('ALL');
                      }}
                      className={`flex-1 min-h-[36px] py-1.5 rounded-xl text-[11px] font-extrabold border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                        scopeType === t
                          ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                          : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                      }`}
                    >
                      {t === 'ALL' ? 'All' : t === 'COLLEGE' ? 'Colleges' : 'Schools'}
                    </button>
                  ))}
                </div>
                <select
                  value={selectedInst}
                  onChange={(e) => setSelectedInst(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl font-semibold text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
                >
                  <option value="ALL">
                    {scopeType === 'COLLEGE'
                      ? 'Select College...'
                      : scopeType === 'SCHOOL'
                        ? 'Select School...'
                        : 'All Institutions'}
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
                <label className="block font-extrabold text-[#0D1B3E] mb-1.5">Category *</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl font-semibold text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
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
                    placeholder="Type custom category"
                    className="w-full min-h-[42px] mt-2 px-3 py-2.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl font-semibold text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                )}
              </div>
            </div>

            <div className="p-4 border-t-2 border-[#0D1B3E] flex items-center justify-end gap-2.5 bg-[#FEF9E7] shrink-0">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-extrabold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black cursor-pointer"
              >
                Submit for Approval
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
