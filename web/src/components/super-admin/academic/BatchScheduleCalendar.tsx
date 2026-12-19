'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';

interface BatchScheduleCalendarProps {
  selectedDays: string[];
  startDate: string;
  endDate: string;
  excludedDates: string[];
  extraDates: string[];
  disabledDays?: string[];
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

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function BatchScheduleCalendar({
  selectedDays,
  startDate,
  endDate,
  excludedDates,
  extraDates,
  disabledDays = [],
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
  const todayStr = useMemo(() => {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${mm}-${dd}`;
  }, []);

  const cells = useMemo(() => {
    const arr: Array<{ dateStr: string; dayNum: number } | null> = [];
    for (let i = 0; i < firstDayOfWeek; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      arr.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    while (arr.length % 7 !== 0) arr.push(null);
    return arr;
  }, [year, month, daysInMonth, firstDayOfWeek]);

  return (
    <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden">
      {/* Calendar Header */}
      <div className="px-3.5 sm:px-5 py-3 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex items-center justify-between gap-2">
        <h4 className="text-sm sm:text-base font-black text-[#0D1B3E] tracking-tight truncate">
          {monthLabel}
        </h4>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month - 1, 1))}
            aria-label="Previous month"
            className="p-1.5 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#FEF3C7] transition cursor-pointer shadow-[2px_2px_0px_#0D1B3E]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewDate(new Date())}
            className="px-2.5 py-1 rounded-xl bg-[#0D1B3E] text-[#FFFBEB] border-2 border-[#0D1B3E] hover:bg-[#1E3A8A] text-[11px] font-extrabold transition cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month + 1, 1))}
            aria-label="Next month"
            className="p-1.5 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#FEF3C7] transition cursor-pointer shadow-[2px_2px_0px_#0D1B3E]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Crisp #0D1B3E Weekday Strip */}
      <div className="grid grid-cols-7 bg-[#0D1B3E] text-[#FFFBEB] text-center text-[10px] sm:text-[11px] font-black uppercase tracking-wider py-2">
        {WEEKDAY_HEADERS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="p-2.5 sm:p-4 bg-[#FFFBEB]">
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells.map((cell, idx) => {
            if (!cell) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="h-10 sm:h-12 rounded-xl bg-[#FEF9E7]/50 border border-dashed border-[#0D1B3E]/10"
                />
              );
            }

            const { dateStr, dayNum } = cell;
            const dayCode = DAY_MAP[new Date(dateStr + 'T00:00:00').getDay()];
            const isDayDisabled = disabledDays.includes(dayCode);
            const inRange = (!startDate || dateStr >= startDate) && (!endDate || dateStr <= endDate);
            const isAuto = !isDayDisabled && inRange && selectedDays.includes(dayCode);
            const isExcluded = excludedDates.includes(dateStr);
            const isExtra = extraDates.includes(dateStr);
            const isScheduled = !isDayDisabled && ((isAuto && !isExcluded) || isExtra);
            const holidayTitle = holidays[dateStr];
            const dayEvents = eventsMap[dateStr] || [];
            const isToday = dateStr === todayStr;

            const tooltipParts = [
              isDayDisabled ? `${dayCode} locked by schedule preset` : '',
              holidayTitle ? `Holiday: ${holidayTitle}` : '',
              dayEvents.length > 0 ? `Events: ${dayEvents.join(', ')}` : '',
              !isDayDisabled ? 'Click to toggle class' : '',
            ].filter(Boolean);

            let cellStyle = 'bg-[#FFFDF5] text-[#0D1B3E] border-[#0D1B3E]/20 hover:border-[#0D1B3E] hover:bg-[#FEF9E7]';
            if (isDayDisabled) {
              cellStyle = 'bg-[#FEF9E7]/60 text-[#0D1B3E]/40 border-[#0D1B3E]/15 opacity-40 cursor-not-allowed';
            } else if (holidayTitle) {
              cellStyle = 'bg-[#FCE7F3] text-[#0D1B3E] border-[#0D1B3E] hover:brightness-95 cursor-pointer';
            } else if (isScheduled) {
              cellStyle = 'bg-[#D1FAE5] text-[#0D1B3E] border-[#0D1B3E] hover:brightness-95 cursor-pointer';
            } else if (dayEvents.length > 0) {
              cellStyle = 'bg-[#FEF3C7] text-[#0D1B3E] border-[#0D1B3E] hover:brightness-95 cursor-pointer';
            } else {
              cellStyle = 'bg-[#FFFDF5] text-[#0D1B3E] border-[#0D1B3E]/20 hover:border-[#0D1B3E] hover:bg-[#FEF9E7] cursor-pointer';
            }

            const dotColor = isDayDisabled
              ? null
              : holidayTitle
                ? 'bg-pink-600'
                : isScheduled
                  ? 'bg-emerald-700'
                  : dayEvents.length > 0
                    ? 'bg-[#D97706]'
                    : null;

            return (
              <button
                key={dateStr}
                type="button"
                disabled={isDayDisabled}
                title={tooltipParts.join(' | ')}
                onClick={() => {
                  if (isDayDisabled) return;
                  onToggleDate(dateStr, isAuto);
                }}
                className={`relative h-10 sm:h-12 rounded-xl text-xs font-extrabold border-2 transition flex flex-col items-center justify-center gap-0.5 ${cellStyle} ${
                  isToday ? 'ring-2 ring-[#0D1B3E] ring-offset-1 ring-offset-[#FFFBEB]' : ''
                }`}
              >
                <span
                  className={
                    isToday
                      ? 'px-1.5 py-0.5 rounded-md bg-[#0D1B3E] text-[#FFFBEB] text-[11px] font-black leading-none'
                      : 'leading-none'
                  }
                >
                  {dayNum}
                </span>
                {isDayDisabled ? (
                  <Lock className="w-2.5 h-2.5 text-[#0D1B3E]/40" />
                ) : (
                  dotColor && <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                )}
              </button>
            );
          })}
        </div>

        {/* Academic Calendar Legend */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-3 mt-3 text-[11px] font-bold text-[#0D1B3E] border-t-2 border-[#0D1B3E]/15">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#D1FAE5] border border-[#0D1B3E]/30">
            <span className="w-2 h-2 rounded-full bg-emerald-700 inline-block" /> Class Day
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#FCE7F3] border border-[#0D1B3E]/30">
            <span className="w-2 h-2 rounded-full bg-pink-600 inline-block" /> Holiday
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#FEF3C7] border border-[#0D1B3E]/30">
            <span className="w-2 h-2 rounded-full bg-[#D97706] inline-block" /> Academic Event
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#0D1B3E] text-[#FFFBEB]">
            Today
          </span>
          <span className="text-[#0D1B3E]/60 sm:ml-auto text-[10px] sm:text-[11px]">
            Click enabled dates to toggle
          </span>
        </div>
      </div>
    </div>
  );
}
