'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Calendar, Clock, Users, ArrowRight, CheckCircle2, AlertCircle, Sparkles, ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { getTabToken } from '@/lib/tabSession';

interface CatalogCourse {
  id: string;
  name: string;
  language?: string | { name?: string };
  courseFee?: number;
}

interface CatalogBatch {
  id: string;
  name: string;
  courseId: string;
  courseName?: string;
  languageName?: string;
  status?: string;
  maxStudents?: number;
  enrolledCount?: number;
  isFull?: boolean;
  startDate?: string;
  endDate?: string;
  scheduleDays?: string;
  daysOfWeek?: string;
  timing?: string;
  timeSlot?: string;
  batchTiming?: string;
  timingSlot?: string;
  schedule?: string;
  track?: string;
}

type TrackFilter = 'ALL' | 'WEEKDAY' | 'WEEKEND';
type StatusFilter = 'ALL' | 'UPCOMING' | 'STARTED';

function inferTrack(batch: CatalogBatch): 'WEEKDAY' | 'WEEKEND' {
  const hay = `${batch.track || ''} ${batch.daysOfWeek || ''} ${batch.scheduleDays || ''} ${batch.name || ''}`.toLowerCase();
  if (hay.includes('weekend') || hay.includes('sat') || hay.includes('sun')) {
    return 'WEEKEND';
  }
  return 'WEEKDAY';
}

function formatDate(raw?: string): string {
  if (!raw) return 'TBD';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function isPastOrMissingBatch(startDate?: string): boolean {
  if (!startDate) return true;
  const d = new Date(startDate);
  if (Number.isNaN(d.getTime())) return true;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const batchDay = new Date(d);
  batchDay.setHours(0, 0, 0, 0);
  return batchDay.getTime() < today.getTime();
}

export default function SelectBatchPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [courses, setCourses] = useState<CatalogCourse[]>([]);
  const [batches, setBatches] = useState<CatalogBatch[]>([]);
  const [studentLanguage, setStudentLanguage] = useState<string>('');
  const [alreadyEnrolled, setAlreadyEnrolled] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const CACHE_KEY = 'isml_select_batch_cache';

    // Instant 0ms stale-while-revalidate hydration
    let hasCached = false;
    try {
      const raw = sessionStorage.getItem(CACHE_KEY) || localStorage.getItem(CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached?.batches) && cached.batches.length > 0) {
          setCourses(Array.isArray(cached.courses) ? cached.courses : []);
          setBatches(cached.batches);
          if (cached.studentLanguage) setStudentLanguage(cached.studentLanguage);
          if (typeof cached.alreadyEnrolled === 'boolean') setAlreadyEnrolled(cached.alreadyEnrolled);
          setLoading(false);
          hasCached = true;
        }
      }
    } catch {}

    async function load() {
      if (!hasCached) setLoading(true);
      setError(null);
      try {
        const token = getTabToken();
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

        const [catalogRes, statusRes, batchesRes] = await Promise.all([
          fetch('/api/portals/public/retail-catalog', { cache: 'no-store' }),
          fetch('/api/portals/retail-status', { headers, cache: 'no-store' }).catch(() => null),
          fetch('/api/portals/batches', { headers, cache: 'no-store' }).catch(() => null),
        ]);

        if (!catalogRes.ok) {
          throw new Error('Failed to load available batches.');
        }

        const catalogJson = await catalogRes.json();
        const courseList: CatalogCourse[] = Array.isArray(catalogJson?.courses) ? catalogJson.courses : [];
        let batchList: CatalogBatch[] = Array.isArray(catalogJson?.batches) ? catalogJson.batches : [];

        if (batchesRes && batchesRes.ok) {
          try {
            const batchesJson = await batchesRes.json();
            const extraList: any[] = Array.isArray(batchesJson?.data)
              ? batchesJson.data
              : Array.isArray(batchesJson?.batches)
                ? batchesJson.batches
                : Array.isArray(batchesJson)
                  ? batchesJson
                  : [];
            const extraMap = new Map<string, any>();
            extraList.forEach((eb: any) => {
              if (eb?.id) extraMap.set(String(eb.id), eb);
            });
            batchList = batchList.map((b) => {
              const extra = extraMap.get(String(b.id));
              if (!extra) return b;
              return {
                ...b,
                batchTiming: b.batchTiming || extra.batchTiming || extra.timingSlot || extra.schedule,
                track: b.track || extra.track,
                daysOfWeek: b.daysOfWeek || extra.daysOfWeek,
                startDate: b.startDate || extra.startDate,
                endDate: b.endDate || extra.endDate,
              };
            });
          } catch {}
        }

        let lang = '';
        let hasBatch = false;
        if (statusRes && statusRes.ok) {
          const statusJson = await statusRes.json();
          const enrolled = Array.isArray(statusJson?.enrolledCourses) ? statusJson.enrolledCourses : [];
          if (enrolled.length > 0 || statusJson?.batchId) {
            hasBatch = true;
          }
          lang = statusJson?.language || statusJson?.preferredLanguage || '';
        }

        if (!active) return;
        setCourses(courseList);
        setBatches(batchList);
        setStudentLanguage(lang);
        setAlreadyEnrolled(hasBatch);

        try {
          const serialized = JSON.stringify({
            courses: courseList,
            batches: batchList,
            studentLanguage: lang,
            alreadyEnrolled: hasBatch,
            ts: Date.now(),
          });
          sessionStorage.setItem(CACHE_KEY, serialized);
          localStorage.setItem(CACHE_KEY, serialized);
        } catch {}
      } catch (err: any) {
        if (active && !hasCached) setError(err?.message || 'Unable to load batches.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const courseMap = useMemo(() => {
    const map = new Map<string, CatalogCourse>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const { filteredBatches, languageFallbackUsed } = useMemo(() => {
    const langMatches = (b: CatalogBatch) => {
      if (!studentLanguage) return true;
      const target = studentLanguage.trim().toLowerCase();
      const course = courseMap.get(b.courseId);
      const courseLang =
        typeof course?.language === 'string'
          ? course.language
          : course?.language?.name || '';
      const hay = `${courseLang} ${b.languageName || ''} ${b.courseName || ''} ${course?.name || ''}`.toLowerCase();
      return hay.includes(target);
    };

    const anyLangMatch = studentLanguage ? batches.some(langMatches) : true;
    const base = anyLangMatch ? batches.filter(langMatches) : batches;

    const result = base.filter((b) => {
      if (trackFilter !== 'ALL' && inferTrack(b) !== trackFilter) {
        return false;
      }
      const isStarted = isPastOrMissingBatch(b.startDate) || String(b.status || '').toUpperCase() === 'COMPLETED';
      if (statusFilter === 'UPCOMING' && isStarted) return false;
      if (statusFilter === 'STARTED' && !isStarted) return false;
      if (selectedDateKey) {
        if (!b.startDate) return false;
        const d = new Date(b.startDate);
        if (Number.isNaN(d.getTime())) return false;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (key !== selectedDateKey) return false;
      }
      return true;
    });

    return {
      filteredBatches: result,
      languageFallbackUsed: Boolean(studentLanguage && !anyLangMatch && batches.length > 0),
    };
  }, [batches, courseMap, studentLanguage, trackFilter, statusFilter, selectedDateKey]);

  const calendarDateMap = useMemo(() => {
    const map = new Map<string, { upcoming: number; started: number }>();
    batches.forEach((b) => {
      if (!b.startDate) return;
      const d = new Date(b.startDate);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const entry = map.get(key) || { upcoming: 0, started: 0 };
      const isStarted = isPastOrMissingBatch(b.startDate) || String(b.status || '').toUpperCase() === 'COMPLETED';
      if (isStarted) entry.started += 1;
      else entry.upcoming += 1;
      map.set(key, entry);
    });
    return map;
  }, [batches]);

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; key: string | null }> = [];
    for (let i = 0; i < firstDay; i += 1) {
      cells.push({ day: null, key: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, key });
    }
    return cells;
  }, [calendarMonth]);

  async function handleEnroll(batchId: string) {
    if (alreadyEnrolled) {
      setError('You are already enrolled in a batch. Only one batch enrollment is allowed.');
      return;
    }
    setEnrollingId(batchId);
    setError(null);
    setSuccessMsg(null);
    try {
      const token = getTabToken();
      const res = await fetch('/api/portals/student/enroll-batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ batchId }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Could not enroll in batch.');
      }

      setSuccessMsg('Batch enrolled! Redirecting to your dashboard...');
      setTimeout(() => {
        router.push('/dashboard');
      }, 600);
    } catch (err: any) {
      setError(err?.message || 'Enrollment failed. Please try again.');
    } finally {
      setEnrollingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFFDF7] text-[#0D1B3E] px-4 py-6 sm:px-6 lg:px-8">
      <div className="w-full space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-xs font-extrabold hover:translate-x-[1px] hover:translate-y-[1px] transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </Link>
          {studentLanguage && (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#E0F2FE] border-2 border-[#0D1B3E] text-xs font-extrabold">
              <Sparkles className="w-3.5 h-3.5" />
              Language: {studentLanguage}
            </span>
          )}
        </div>

        {/* Header Card */}
        <div className="rounded-3xl bg-[#FEF08A] border-2 border-[#0D1B3E] shadow-[6px_6px_0px_#0D1B3E] p-6 sm:p-8">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Choose Your Learning Batch
          </h1>
          <p className="mt-2 text-sm sm:text-base font-semibold text-[#0D1B3E]/80 max-w-2xl">
            Pick a schedule that fits your routine. You can enroll in one active batch at a time and start attending live classes right away.
          </p>

          {/* Track Filter Button Cards (No dropdowns!) */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { id: 'ALL' as TrackFilter, label: 'All Batches', sub: 'View every open cohort', bg: 'bg-white' },
              { id: 'WEEKDAY' as TrackFilter, label: 'Weekday (Mon–Fri)', sub: 'Consistent daily pace', bg: 'bg-[#DCFCE7]' },
              { id: 'WEEKEND' as TrackFilter, label: 'Weekend (Sat–Sun)', sub: 'Flexible weekend sessions', bg: 'bg-[#FCE7F3]' },
            ].map((tab) => {
              const active = trackFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTrackFilter(tab.id)}
                  className={`text-left p-4 rounded-2xl border-2 border-[#0D1B3E] transition-all ${tab.bg} ${
                    active
                      ? 'shadow-[4px_4px_0px_#0D1B3E] -translate-y-0.5 ring-2 ring-[#0D1B3E]'
                      : 'shadow-[2px_2px_0px_#0D1B3E] opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black">{tab.label}</span>
                    {active && <CheckCircle2 className="w-4 h-4 text-[#0D1B3E]" />}
                  </div>
                  <p className="text-xs font-semibold text-[#0D1B3E]/70 mt-1">{tab.sub}</p>
                </button>
              );
            })}
          </div>

          {/* Status Filter Pills */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL' as StatusFilter, label: 'All' },
              { id: 'UPCOMING' as StatusFilter, label: 'Upcoming (Open)' },
              { id: 'STARTED' as StatusFilter, label: 'Started / Completed' },
            ].map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`px-3.5 py-1.5 rounded-full border-2 border-[#0D1B3E] text-xs font-black transition-all ${
                    active
                      ? 'bg-[#0D1B3E] text-white shadow-[2px_2px_0px_#0D1B3E]'
                      : 'bg-white text-[#0D1B3E] hover:bg-[#FFFDF7]'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Batch Start Calendar */}
        <div className="rounded-3xl bg-white border-2 border-[#0D1B3E] shadow-[5px_5px_0px_#0D1B3E] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#0D1B3E]" />
              <h2 className="text-base sm:text-lg font-black">Batch Start Calendar</h2>
              {selectedDateKey && (
                <button
                  type="button"
                  onClick={() => setSelectedDateKey(null)}
                  className="ml-2 px-3 py-1 rounded-full bg-[#FEE2E2] border-2 border-[#0D1B3E] text-[11px] font-black hover:bg-[#FECACA]"
                >
                  Clear Date ({selectedDateKey}) ✕
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
                aria-label="Previous month"
                className="p-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF7] hover:bg-[#FEF08A]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs sm:text-sm font-black min-w-[120px] text-center">
                {calendarMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </span>
              <button
                type="button"
                onClick={() => setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
                aria-label="Next month"
                className="p-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF7] hover:bg-[#FEF08A]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-extrabold text-[#0D1B3E]/60 mb-1.5">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.key) {
                return <div key={`empty-${idx}`} className="h-10" />;
              }
              const info = calendarDateMap.get(cell.key);
              const isSelected = selectedDateKey === cell.key;
              const hasUpcoming = Boolean(info && info.upcoming > 0);
              const hasStarted = Boolean(info && info.started > 0);
              const hasAny = hasUpcoming || hasStarted;

              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={!hasAny}
                  onClick={() => {
                    if (!hasAny) return;
                    setSelectedDateKey((prev) => (prev === cell.key ? null : cell.key));
                  }}
                  className={`h-10 rounded-xl border text-xs font-black flex flex-col items-center justify-center transition-all ${
                    isSelected
                      ? 'bg-[#0D1B3E] text-white border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                      : hasUpcoming
                        ? 'bg-[#A7F3D0] border-2 border-[#0D1B3E] hover:bg-[#6EE7B7] cursor-pointer'
                        : hasStarted
                          ? 'bg-slate-200 border-2 border-[#0D1B3E]/40 text-slate-600 hover:bg-slate-300 cursor-pointer'
                          : 'bg-[#FFFDF7] border-[#0D1B3E]/10 text-[#0D1B3E]/40 cursor-default'
                  }`}
                >
                  <span>{cell.day}</span>
                </button>
              );
            })}
          </div>
        </div>

        {languageFallbackUsed && (
          <div className="rounded-2xl bg-[#FEF9C3] border-2 border-[#0D1B3E] px-4 py-2.5 text-xs font-bold text-[#0D1B3E]">
            Showing all available batches (no exact match found for &ldquo;{studentLanguage}&rdquo;).
          </div>
        )}

        {/* Alerts */}
        {alreadyEnrolled && (
          <div className="rounded-2xl bg-[#DBEAFE] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <p className="text-sm font-bold">
                You already have an active batch enrollment (1-batch limit).
              </p>
            </div>
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-xl bg-[#0D1B3E] text-white text-xs font-extrabold shrink-0"
            >
              Go to Dashboard →
            </Link>
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-[#FEE2E2] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] p-4 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0" />
            <p className="text-sm font-bold text-red-900">{error}</p>
          </div>
        )}

        {successMsg && (
          <div className="rounded-2xl bg-[#DCFCE7] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] p-4 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <p className="text-sm font-bold text-emerald-900">{successMsg}</p>
          </div>
        )}

        {/* Batch Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-48 rounded-2xl bg-white border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] animate-pulse p-5"
              />
            ))}
          </div>
        ) : filteredBatches.length === 0 ? (
          <div className="rounded-2xl bg-white border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] p-8 text-center">
            <p className="text-base font-black">No batches available for this filter.</p>
            <p className="text-xs font-semibold text-[#0D1B3E]/70 mt-1">
              Try switching between Weekday and Weekend tracks.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredBatches.map((batch) => {
              const course = courseMap.get(batch.courseId);
              const track = inferTrack(batch);
              const max = Number(batch.maxStudents ?? 0);
              const enrolled = Number(batch.enrolledCount ?? 0);
              const seatsLeft = max > 0 ? Math.max(0, max - enrolled) : null;
              const isFull = Boolean(batch.isFull) || (seatsLeft !== null && seatsLeft <= 0);
              const isStartedOrClosed = isPastOrMissingBatch(batch.startDate);
              const isDisabled = isFull || isStartedOrClosed || alreadyEnrolled;
              const timingLabel =
                batch.batchTiming ||
                batch.timingSlot ||
                batch.schedule ||
                batch.timeSlot ||
                batch.timing ||
                'TBD';
              const scheduleLabel =
                batch.daysOfWeek ||
                batch.scheduleDays ||
                (track === 'WEEKEND' ? 'Sat–Sun' : 'Mon–Fri');
              const isSubmitting = enrollingId === batch.id;

              return (
                <div
                  key={batch.id}
                  className={`rounded-2xl bg-white border-2 border-[#0D1B3E] shadow-[5px_5px_0px_#0D1B3E] p-5 flex flex-col justify-between gap-4 transition-transform ${
                    isStartedOrClosed ? 'opacity-60 grayscale-[30%] cursor-not-allowed' : 'hover:-translate-y-0.5'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full border-2 border-[#0D1B3E] text-[11px] font-black ${
                          track === 'WEEKEND' ? 'bg-[#FCE7F3]' : 'bg-[#DCFCE7]'
                        }`}
                      >
                        {track === 'WEEKEND' ? 'Weekend (Sat–Sun)' : 'Weekday (Mon–Fri)'}
                      </span>
                      {isStartedOrClosed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border-2 border-[#0D1B3E] text-[11px] font-extrabold bg-slate-200 text-slate-700">
                          Started / Closed
                        </span>
                      ) : seatsLeft !== null ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border-2 border-[#0D1B3E] text-[11px] font-extrabold ${
                            isFull ? 'bg-[#FEE2E2] text-red-900' : 'bg-[#FEF9C3]'
                          }`}
                        >
                          <Users className="w-3 h-3" />
                          {isFull ? 'Batch Full' : `${seatsLeft} seats left`}
                        </span>
                      ) : null}
                    </div>

                    <h2 className="mt-3 text-lg font-black leading-snug">{batch.name}</h2>
                    {(batch.courseName || course?.name) && (
                      <p className="text-xs font-bold text-[#0D1B3E]/70 mt-0.5">{batch.courseName || course?.name}</p>
                    )}

                    {/* 2x2 Detail Grid */}
                    <div className="mt-4 grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-[#FFFDF7] border border-[#0D1B3E]/20 p-2.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/60 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          Start Date
                        </div>
                        <div className="text-xs font-black mt-0.5">{formatDate(batch.startDate)}</div>
                      </div>
                      <div className="rounded-xl bg-[#FFFDF7] border border-[#0D1B3E]/20 p-2.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/60 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          End Date
                        </div>
                        <div className="text-xs font-black mt-0.5">{formatDate(batch.endDate)}</div>
                      </div>
                      <div className="rounded-xl bg-[#FFFDF7] border border-[#0D1B3E]/20 p-2.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/60">
                          Schedule
                        </div>
                        <div className="text-xs font-black mt-0.5">{scheduleLabel}</div>
                      </div>
                      <div className="rounded-xl bg-[#FFFDF7] border border-[#0D1B3E]/20 p-2.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/60 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Time Slot
                        </div>
                        <div className="text-xs font-black mt-0.5">{timingLabel}</div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isDisabled || isSubmitting}
                    onClick={() => handleEnroll(batch.id)}
                    className={`w-full py-3 px-4 rounded-xl border-2 border-[#0D1B3E] font-black text-sm flex items-center justify-center gap-2 transition-all ${
                      isDisabled
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-[#A7F3D0] hover:bg-[#6EE7B7] shadow-[3px_3px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px]'
                    }`}
                  >
                    {isSubmitting
                      ? 'Enrolling...'
                      : isStartedOrClosed
                        ? 'Enrollment Closed'
                        : isFull
                          ? 'Batch Full'
                          : 'Enroll & Start'}
                    {!isDisabled && !isSubmitting && <ArrowRight className="w-4 h-4" />}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
