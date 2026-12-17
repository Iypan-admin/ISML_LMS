'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface BatchScheduleCalendarProps {
  selectedDays: string[];
  startDate: string;
  endDate: string;
  excludedDates: string[];
  extraDates: string[];
  onToggleDate: (dateStr: string, isAutoScheduled: boolean) => void;
}

const DAY_MAP: Record<number, string> = {
  0: 'SUN',
  1: 'MON',
  2: 'TUE',
  3: 'WED',
  4: 'THU',
  5: 'FRI',
  6: 'SAT',
};

export default function BatchScheduleCalendar({
  selectedDays,
  startDate,
  endDate,
  excludedDates,
  extraDates,
  onToggleDate,
}: BatchScheduleCalendarProps) {
  const [viewDate, setViewDate] = useState<Date>(() => (startDate ? new Date(startDate) : new Date()));
  const [holidays, setHolidays] = useState<Record<string, string>>({});
  const [eventsMap, setEventsMap] = useState<Record<string, string[]>>({});

  useEffect(() => {
    const loadCalendar = () => {
      fetch('/api/portals/calendar')
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
          const hMap: Record<string, string> = {};
          const eMap: Record<string, string[]> = {};
          list.forEach((ev: any) => {
            const d = (ev.date || ev.startDate || '').split('T')[0];
            if (!d) return;
            const title = ev.title || ev.name || 'Academic Event';
            if (ev.type === 'HOLIDAY' || ev.category === 'HOLIDAY' || title.toLowerCase().includes('holiday')) {
              hMap[d] = title;
            } else {
              if (!eMap[d]) eMap[d] = [];
              eMap[d].push(title);
            }
          });
          setHolidays(hMap);
          setEventsMap(eMap);
        })
        .catch(() => {});
    };

    loadCalendar();
    window.addEventListener('isml-realtime-event', loadCalendar);
    return () => window.removeEventListener('isml-realtime-event', loadCalendar);
  }, []);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();

  const monthLabel = viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const cells = useMemo(() => {
    const arr: Array<{ dateStr: string; dayNum: number } | null> = [];
    for (let i = 0; i < firstDayOfWeek; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      arr.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    return arr;
  }, [year, month, daysInMonth, firstDayOfWeek]);

  return (
    <div className="rounded-3xl bg-white p-5 border border-slate-200/80 shadow-2xs space-y-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setViewDate(new Date(year, month - 1, 1))}
          aria-label="Previous month"
          className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-sm font-bold text-slate-900 tracking-tight">{monthLabel}</span>
        <button
          type="button"
          onClick={() => setViewDate(new Date(year, month + 1, 1))}
          aria-label="Next month"
          className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-slate-400">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <div key={i} className="py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((cell, idx) => {
          if (!cell) return <div key={`empty-${idx}`} />;
          const { dateStr, dayNum } = cell;
          const dayCode = DAY_MAP[new Date(dateStr + 'T00:00:00').getDay()];
          const inRange = (!startDate || dateStr >= startDate) && (!endDate || dateStr <= endDate);
          const isAuto = inRange && selectedDays.includes(dayCode);
          const isExcluded = excludedDates.includes(dateStr);
          const isExtra = extraDates.includes(dateStr);
          const isScheduled = (isAuto && !isExcluded) || isExtra;
          const holidayTitle = holidays[dateStr];
          const dayEvents = eventsMap[dateStr] || [];
          const tooltipParts = [
            holidayTitle ? `Holiday: ${holidayTitle}` : '',
            dayEvents.length > 0 ? `Events: ${dayEvents.join(', ')}` : '',
            'Click to toggle class',
          ].filter(Boolean);

          const cellStyle = holidayTitle
            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100/80'
            : isScheduled
              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80'
              : dayEvents.length > 0
                ? 'bg-amber-50 text-amber-700 hover:bg-amber-100/80'
                : 'text-slate-700 hover:bg-slate-50';

          const dotColor = holidayTitle
            ? 'bg-rose-500'
            : isScheduled
              ? 'bg-emerald-500'
              : dayEvents.length > 0
                ? 'bg-amber-500'
                : null;

          return (
            <button
              key={dateStr}
              type="button"
              title={tooltipParts.join(' | ')}
              onClick={() => onToggleDate(dateStr, isAuto)}
              className={`h-10 sm:h-11 rounded-xl text-xs font-semibold transition flex flex-col items-center justify-center gap-0.5 cursor-pointer ${cellStyle}`}
            >
              <span>{dayNum}</span>
              {dotColor && <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-4 pt-3 text-[11px] font-medium text-slate-600 border-t border-slate-100">
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Class Day
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Holiday
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> Academic Event
        </span>
        <span className="text-slate-400 sm:ml-auto">Click any date to customize</span>
      </div>
    </div>
  );
}
