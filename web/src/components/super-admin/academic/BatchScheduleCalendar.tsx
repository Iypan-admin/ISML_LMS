'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from 'lucide-react';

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
    <div className="bg-white border border-indigo-200 rounded-xl p-3 space-y-2.5 shadow-2xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
          <CalendarIcon className="w-3.5 h-3.5 text-indigo-600" />
          <span>{monthLabel}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month - 1, 1))}
            className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month + 1, 1))}
            className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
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

          return (
            <button
              key={dateStr}
              type="button"
              title={tooltipParts.join(' | ')}
              onClick={() => onToggleDate(dateStr, isAuto)}
              className={`h-7 rounded-lg text-[11px] font-bold transition relative flex items-center justify-center cursor-pointer ${
                holidayTitle
                  ? isScheduled
                    ? 'bg-amber-500 text-white ring-1 ring-amber-600'
                    : 'bg-rose-50 text-rose-600 border border-rose-200'
                  : isScheduled
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : dayEvents.length > 0
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {dayNum}
              {holidayTitle && (
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-rose-500" />
              )}
              {!holidayTitle && dayEvents.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] font-semibold text-slate-500 border-t border-slate-100">
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded bg-indigo-600 inline-block" /> Class Day
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded bg-rose-100 border border-rose-300 inline-block" /> Holiday
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300 inline-block" /> Academic Event
        </span>
        <span className="text-slate-400 ml-auto">Click any date to customize</span>
      </div>
    </div>
  );
}
