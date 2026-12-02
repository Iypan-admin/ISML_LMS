"use client";

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Image from 'next/image';
import { 
  Film, 
  Search, 
  Clock, 
  ShieldCheck, 
  Play, 
  Pause,
  Calendar, 
  CalendarDays,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Eye, 
  Sparkles,
  Download,
  RefreshCw,
  Maximize,
  Video,
  FileText,
  Volume2,
  VolumeX,
  RotateCcw,
  RotateCw,
  X
} from 'lucide-react';

export interface LiveRecordingItem {
  id: string;
  sessionTopic: string;
  tutorName?: string;
  courseName?: string;
  batchName?: string;
  recordedDate: string;
  durationMins: number;
  durationSecs?: number;
  durationText?: string;
  fileResolution?: string;
  storageProvider?: string;
  uploadSlaStatus?: string;
  expiresAt?: string;
  thumbnailUrl?: string | null;
  videoUrl: string;
  viewsCount?: number;
  sharedContent?: any;
  chats?: any[];
  attendance?: any[];
}

export default function RecordingsPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [recordings, setRecordings] = useState<LiveRecordingItem[]>([]);
  const [selectedRecording, setSelectedRecording] = useState<LiveRecordingItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'TABLE' | 'CALENDAR' | 'GRID'>('TABLE');
  const [currentCalendarMonth, setCurrentCalendarMonth] = useState<Date>(new Date());
  const [activeDateModal, setActiveDateModal] = useState<{ dateStr: string; items: LiveRecordingItem[] } | null>(null);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [currentSpeed, setCurrentSpeed] = useState<number>(1);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (v) {
      if (v.paused) {
        v.play().catch(() => {});
        setIsPlaying(true);
      } else {
        v.pause();
        setIsPlaying(false);
      }
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (v) {
      v.muted = !v.muted;
      setIsMuted(v.muted);
    }
  };

  const setSpeed = (speed: number) => {
    const v = videoRef.current;
    if (v) {
      v.playbackRate = speed;
      setCurrentSpeed(speed);
    }
  };

  // Fetch real original recorded sessions from backend
  const fetchLiveRecordings = async () => {
    try {
      setLoading(true);
      let studentCampusId = '';
      try {
        const stored = localStorage.getItem('isml_user');
        if (stored) {
          const u = JSON.parse(stored);
          studentCampusId = u.campusId || u.tenantId || (u.rollNo?.startsWith('AMER-COL') || u.campusName === 'The American College' ? '521323cd-00da-49a6-98ed-6b7918d181b4' : '');
        }
      } catch {}
      const [res, liveRes] = await Promise.all([
        fetch('/api/live-classes/recordings/all'),
        fetch(studentCampusId ? `/api/live-classes?campusId=${encodeURIComponent(studentCampusId)}` : '/api/live-classes').catch(() => null),
      ]);
      const json = await res.json();
      let allowedBatchNames: string[] = [];
      if (liveRes && liveRes.ok) {
        const lJson = await liveRes.json().catch(() => null);
        const campusClasses = Array.isArray(lJson?.data) ? lJson.data : [];
        allowedBatchNames = campusClasses.map((c: any) => (c.batchName || '').toLowerCase().trim()).filter(Boolean);
      }
      if (json.status === 'success' && Array.isArray(json.data) && json.data.length > 0) {
        const filtered = studentCampusId
          ? json.data.filter((r: any) =>
              r.institutionId === studentCampusId ||
              allowedBatchNames.includes((r.batchName || '').toLowerCase().trim())
            )
          : json.data;
        setRecordings(filtered);
      } else {
        // Fallback to client localStorage archived recordings
        try {
          const saved = JSON.parse(localStorage.getItem('isml_archived_live_recordings') || '[]');
          if (Array.isArray(saved) && saved.length > 0) {
            setRecordings(saved);
          } else {
            setRecordings([]);
          }
        } catch {
          setRecordings([]);
        }
      }
    } catch (err) {
      console.warn('Error fetching real live recordings:', err);
      try {
        const saved = JSON.parse(localStorage.getItem('isml_archived_live_recordings') || '[]');
        if (Array.isArray(saved) && saved.length > 0) {
          setRecordings(saved);
        } else {
          setRecordings([]);
        }
      } catch {
        setRecordings([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveRecordings();

    const handleUpdate = (e: any) => {
      if (e?.detail?.type === 'RECORDINGS_UPDATED' || e?.detail?.type === 'LIVE_CLASS_ENDED') {
        fetchLiveRecordings();
      }
    };
    window.addEventListener('isml-realtime-event', handleUpdate);
    return () => window.removeEventListener('isml-realtime-event', handleUpdate);
  }, []);

  const formatTime = (secs: number) => {
    if (!secs || isNaN(secs) || secs === Infinity) return '00:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleSeek = (newTime: number) => {
    const v = videoRef.current;
    if (v) {
      const clamped = Math.max(0, Math.min(newTime, videoDuration || v.duration || 60));
      v.currentTime = clamped;
      setCurrentTime(clamped);
    }
  };

  const monthName = currentCalendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const handlePrevMonth = () => {
    setCurrentCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };
  const handleNextMonth = () => {
    setCurrentCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  // Full Month Calendar Matrix for Recordings
  const calendarMonthDays = useMemo(() => {
    const year = currentCalendarMonth.getFullYear();
    const month = currentCalendarMonth.getMonth();

    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 is Sunday
    const daysInCurrentMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const calendarCells: Array<{
      date: Date;
      dateStr: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      recordings: LiveRecordingItem[];
    }> = [];

    // Leading days from previous month
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const dayNum = daysInPrevMonth - i;
      const d = new Date(year, month - 1, dayNum);
      const dateStr = d.toISOString().split('T')[0];
      calendarCells.push({
        date: d,
        dateStr,
        dayNumber: dayNum,
        isCurrentMonth: false,
        isToday: false,
        recordings: [],
      });
    }

    // Days in current month
    const todayStr = new Date().toISOString().split('T')[0];
    for (let dayNum = 1; dayNum <= daysInCurrentMonth; dayNum++) {
      const d = new Date(year, month, dayNum);
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      
      const matchingRecs = recordings.filter((r) => {
        const rDate = new Date(r.recordedDate);
        if (!isNaN(rDate.getTime())) {
          return rDate.toISOString().split('T')[0] === dateStr;
        }
        return false;
      });

      calendarCells.push({
        date: d,
        dateStr,
        dayNumber: dayNum,
        isCurrentMonth: true,
        isToday: dateStr === todayStr,
        recordings: matchingRecs,
      });
    }

    // Trailing days
    const remaining = 7 - (calendarCells.length % 7);
    if (remaining < 7) {
      for (let dayNum = 1; dayNum <= remaining; dayNum++) {
        const d = new Date(year, month + 1, dayNum);
        const dateStr = d.toISOString().split('T')[0];
        calendarCells.push({
          date: d,
          dateStr,
          dayNumber: dayNum,
          isCurrentMonth: false,
          isToday: false,
          recordings: [],
        });
      }
    }

    return calendarCells;
  }, [currentCalendarMonth, recordings]);

  const filteredRecordings = recordings.filter((rec) => {
    const q = searchQuery.toLowerCase();
    const topic = (rec.sessionTopic || '').toLowerCase();
    const tutor = (rec.tutorName || '').toLowerCase();
    const batch = (rec.batchName || '').toLowerCase();
    const course = (rec.courseName || '').toLowerCase();
    return topic.includes(q) || tutor.includes(q) || batch.includes(q) || course.includes(q);
  });

  return (
    <div className="space-y-6 pb-8 font-sans">
      {/* Page Banner & View Switcher */}
      <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-sky-50 text-slate-900 p-4 sm:p-6 rounded-2xl shadow-xs border border-blue-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-[#0052CC]">
            <ShieldCheck className="w-4 h-4 text-[#0052CC]" />
            <span>HD Video Replays • Access Anytime, Anywhere</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B2447]">Live Class Recordings Archive</h1>
          <p className="text-xs text-slate-600">
            Missed a live class? Watch high-definition recorded replays of all past live sessions at your own pace.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* View Toggle */}
          <div className="bg-white/90 backdrop-blur-xs p-1 rounded-xl flex items-center border border-blue-200 shadow-2xs text-xs font-bold">
            <button
              onClick={() => setViewMode('TABLE')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'TABLE'
                  ? 'bg-[#0052CC] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Table View</span>
            </button>
            <button
              onClick={() => setViewMode('CALENDAR')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'CALENDAR'
                  ? 'bg-[#0052CC] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
            <button
              onClick={() => setViewMode('GRID')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'GRID'
                  ? 'bg-[#0052CC] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
          </div>

          <button
            onClick={fetchLiveRecordings}
            className="p-2 rounded-xl border border-blue-200 bg-white/80 hover:bg-white text-[#0052CC] shadow-2xs cursor-pointer"
            title="Refresh Recordings"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ─── VIEW 0: PROFESSIONAL TABULAR COLUMN VIEW (DAY | DATE | SESSION NAME | VIDEO) ─── */}
      {viewMode === 'TABLE' && (
        <div className="space-y-4">
          {/* Search & Filter Header */}
          <div className="flex items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 w-full max-w-md">
              <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search session name, tutor, batch..."
                className="bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none w-full font-medium"
              />
            </div>
            <div className="text-xs font-bold text-slate-500 whitespace-nowrap">
              Total Recordings: <strong className="text-slate-900">{filteredRecordings.length}</strong>
            </div>
          </div>

          {/* Table Container */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-black uppercase tracking-wider text-[11px]">
                    <th className="py-3.5 px-4 w-28">Day</th>
                    <th className="py-3.5 px-4 w-36">Date</th>
                    <th className="py-3.5 px-4 min-w-[220px]">Session Name</th>
                    <th className="py-3.5 px-4 w-44">Batch & Tutor</th>
                    <th className="py-3.5 px-4 w-28">Duration</th>
                    <th className="py-3.5 px-4 text-center w-36">Video Replay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && recordings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                        <span>Loading recordings archive...</span>
                      </td>
                    </tr>
                  ) : filteredRecordings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <Film className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="font-bold text-slate-700">No recorded sessions found</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">Try searching with a different keyword</p>
                      </td>
                    </tr>
                  ) : (
                    filteredRecordings.map((rec) => {
                      const d = new Date(rec.recordedDate);
                      const isValidDate = !isNaN(d.getTime());
                      const dayName = isValidDate ? d.toLocaleDateString('en-US', { weekday: 'long' }) : 'Friday';
                      const formattedDate = isValidDate ? d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : rec.recordedDate;

                      return (
                        <tr key={rec.id} className="hover:bg-blue-50/40 transition-colors group">
                          {/* 1. DAY */}
                          <td className="py-4 px-4 font-black text-slate-800">
                            <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 group-hover:bg-blue-100 text-slate-700 group-hover:text-blue-800 text-[11px] uppercase tracking-wide border border-slate-200 group-hover:border-blue-200">
                              {dayName}
                            </span>
                          </td>

                          {/* 2. DATE */}
                          <td className="py-4 px-4 font-mono font-bold text-slate-600">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <span>{formattedDate}</span>
                            </div>
                          </td>

                          {/* 3. SESSION NAME */}
                          <td className="py-4 px-4">
                            <div className="space-y-1">
                              <p className="font-extrabold text-[#0B2447] text-xs leading-snug group-hover:text-blue-700 transition-colors">
                                {rec.sessionTopic}
                              </p>
                              <div className="flex items-center gap-2 text-[10px] text-slate-400">
                                <span className="font-mono bg-purple-50 text-purple-700 px-1.5 py-0.2 rounded border border-purple-200 font-bold">
                                  {rec.courseName || 'French / International'}
                                </span>
                                <span>•</span>
                                <span>{rec.uploadSlaStatus || 'Archived Full HD'}</span>
                              </div>
                            </div>
                          </td>

                          {/* 4. BATCH & TUTOR */}
                          <td className="py-4 px-4 text-xs">
                            <p className="font-bold text-slate-800">{rec.batchName || 'Loyola Cohort'}</p>
                            <p className="text-[11px] text-slate-500 font-medium">{rec.tutorName || 'Certified Native Faculty'}</p>
                          </td>

                          {/* 5. DURATION */}
                          <td className="py-4 px-4 font-mono font-bold text-slate-600">
                            <div className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              <span>{rec.durationText || `${rec.durationMins || 1} Mins`}</span>
                            </div>
                          </td>

                          {/* 6. VIDEO (ACTION BUTTON / TRIGGER) */}
                          <td className="py-4 px-4 text-center">
                            <button
                              onClick={() => {
                                setSelectedRecording(rec);
                                setCurrentTime(0);
                                setVideoDuration(rec.durationSecs || rec.durationMins * 60 || 60);
                              }}
                              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0052CC] hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-all transform active:scale-95 cursor-pointer whitespace-nowrap"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Watch Video</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── VIEW 1: FULL CALENDAR ARCHIVE VIEW ─── */}
      {viewMode === 'CALENDAR' && (
        <div className="space-y-6">
          {/* Calendar Toolbar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center font-black shrink-0 shadow-2xs">
                <CalendarDays className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-black text-slate-900 tracking-tight">
                    {monthName}
                  </h3>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 uppercase tracking-wider">
                    Recorded Archive Grid
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  Select any date to watch high-definition video recordings of past sessions
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Quick Search */}
              <div className="relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter replay topic, batch..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0052CC] text-slate-900 font-medium"
                />
              </div>

              {/* Month Navigation */}
              <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50 p-0.5 shadow-2xs">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1.5 rounded-lg hover:bg-white text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
                  title="Previous Month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentCalendarMonth(new Date())}
                  className="px-3 py-1 text-xs font-bold text-[#0052CC] hover:bg-white rounded-lg transition-colors cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1.5 rounded-lg hover:bg-white text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
                  title="Next Month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* 📅 FULL RESPONSIVE CALENDAR MONTH GRID FOR RECORDINGS 📅 */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
            {/* Weekday Column Headers */}
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80 text-center text-xs font-black tracking-wider text-slate-700 uppercase">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                <div key={day} className="py-3 px-2 border-r last:border-r-0 border-slate-200/80">
                  {day}
                </div>
              ))}
            </div>

            {/* Days Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
              {calendarMonthDays.map((cell, idx) => {
                const hasRecs = cell.recordings.length > 0;

                return (
                  <div
                    key={`${cell.dateStr}-${idx}`}
                    onClick={() => {
                      if (hasRecs) {
                        setActiveDateModal({
                          dateStr: cell.dateStr,
                          items: cell.recordings,
                        });
                      }
                    }}
                    className={`min-h-[115px] sm:min-h-[135px] p-2 flex flex-col justify-between transition-all group ${
                      !cell.isCurrentMonth
                        ? 'bg-slate-50/40 text-slate-300'
                        : cell.isToday
                        ? 'bg-blue-50/30'
                        : 'bg-white hover:bg-slate-50/60'
                    } ${hasRecs ? 'cursor-pointer hover:shadow-xs' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span
                        className={`text-xs font-black w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                          cell.isToday
                            ? 'bg-[#0052CC] text-white shadow-2xs'
                            : hasRecs
                            ? 'bg-blue-600 text-white'
                            : cell.isCurrentMonth
                            ? 'text-slate-800'
                            : 'text-slate-400'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>

                      {hasRecs && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.2 rounded-full bg-cyan-100 text-cyan-800 flex items-center gap-1 border border-cyan-200">
                          <Film className="w-2.5 h-2.5 text-cyan-700" />
                          <span>{cell.recordings.length} Replay{cell.recordings.length !== 1 ? 's' : ''}</span>
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 flex-1 overflow-hidden">
                      {cell.recordings.slice(0, 2).map((item) => (
                        <div
                          key={item.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRecording(item);
                            setCurrentTime(0);
                            setVideoDuration(item.durationSecs || item.durationMins * 60 || 60);
                          }}
                          className="p-1.5 rounded-lg text-[10px] font-bold border transition-all truncate bg-blue-50/70 hover:bg-blue-100 text-blue-900 border-blue-200 shadow-2xs cursor-pointer flex items-center justify-between gap-1"
                          title={item.sessionTopic}
                        >
                          <div className="flex items-center gap-1 truncate">
                            <Play className="w-2.5 h-2.5 fill-current text-[#0052CC] shrink-0" />
                            <span className="truncate">{item.sessionTopic}</span>
                          </div>
                          <span className="text-[9px] font-mono text-blue-600 shrink-0 font-medium">
                            {item.durationMins}m
                          </span>
                        </div>
                      ))}

                      {cell.recordings.length > 2 && (
                        <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-md inline-block">
                          +{cell.recordings.length - 2} more
                        </span>
                      )}
                    </div>

                    {!hasRecs && cell.isCurrentMonth && (
                      <div className="text-[10px] text-slate-300 font-medium italic mt-auto">
                        No replays
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ─── VIEW 2: CLASSIC VIDEO CARDS GRID ─── */}
      {viewMode === 'GRID' && (
        <div className="space-y-6">
          {/* Search Bar */}
          <div className="flex items-center bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-2xs">
            <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recordings by topic, batch name, or tutor name..."
              className="bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none w-full"
            />
          </div>

          {loading && recordings.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 space-y-3">
              <div className="w-10 h-10 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-bold text-slate-600">Loading original webinar recordings...</p>
            </div>
          ) : filteredRecordings.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3">
              <Film className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">No Recorded Live Sessions Found</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {searchQuery
                  ? `No live recordings match "${searchQuery}". Try a different keyword.`
                  : 'When tutors conclude live webinars with recording enabled, the sessions will be archived here automatically.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredRecordings.map((recording) => (
                <div
                  key={recording.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow"
                >
                  <div className="relative aspect-video bg-black overflow-hidden group">
                    {recording.thumbnailUrl && !recording.thumbnailUrl.includes('french-thumb.jpg') && !recording.thumbnailUrl.startsWith('data:application/pdf') ? (
                      <img
                        src={recording.thumbnailUrl}
                        alt={recording.sessionTopic}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-90"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-black text-slate-400 p-4 text-center">
                        <div className="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mb-1.5">
                          <Video className="w-5 h-5 text-slate-400" />
                        </div>
                        <span className="text-xs font-bold text-slate-200 line-clamp-1">{recording.sessionTopic}</span>
                        <span className="text-[10px] text-slate-500 font-mono mt-0.5">Live Webinar Full HD Recording</span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />

                    <button
                      onClick={() => {
                        setSelectedRecording(recording);
                        setCurrentTime(0);
                        setVideoDuration(recording.durationSecs || recording.durationMins * 60 || 60);
                      }}
                      className="absolute inset-0 flex items-center justify-center cursor-pointer"
                    >
                      <div className="p-4 rounded-full bg-[#0052CC] text-white shadow-xl transform group-hover:scale-110 transition-transform">
                        <Play className="w-6 h-6 fill-current" />
                      </div>
                    </button>

                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-900/80 font-mono text-[10px] font-bold border border-slate-700">
                        {recording.fileResolution || '720p HD'}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] font-mono text-cyan-300">
                        <Eye className="w-3.5 h-3.5" /> {recording.viewsCount || 1} Student Views
                      </span>
                    </div>
                  </div>

                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                        {recording.uploadSlaStatus || 'ARCHIVED IN CLOUD'}
                      </span>
                      <span className="text-xs font-mono text-slate-500">{recording.recordedDate}</span>
                    </div>

                    <h3 className="text-base font-bold text-[#0B2447] leading-snug line-clamp-2">
                      {recording.sessionTopic}
                    </h3>

                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-1">
                      <p>
                        <span className="font-semibold text-slate-800">Batch:</span> {recording.batchName || 'Loyola Cohort'}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-800">Duration:</span> {recording.durationText || `${recording.durationMins || 1} mins`}
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedRecording(recording);
                        setCurrentTime(0);
                        setVideoDuration(recording.durationSecs || recording.durationMins * 60 || 60);
                      }}
                      className="w-full py-2.5 bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Watch Live Webinar Replay</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 🔍 DATE MODAL: REPLAYS FOR SELECTED CALENDAR DAY 🔍 */}
      {activeDateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl border border-slate-200 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0052CC] flex items-center justify-center font-black">
                  <Film className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    Replays for {new Date(activeDateModal.dateStr).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {activeDateModal.items.length} webinar recordings archived
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveDateModal(null)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {activeDateModal.items.map((rec) => (
                <div
                  key={rec.id}
                  className="p-3.5 rounded-2xl border border-slate-200 hover:border-blue-300 bg-slate-50/50 space-y-2 transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-black text-[#0052CC]">
                      Duration: {rec.durationText || `${rec.durationMins || 1} Mins`}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                      Full HD 720p
                    </span>
                  </div>

                  <h4 className="text-xs font-extrabold text-slate-900">{rec.sessionTopic}</h4>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span>Batch: <strong>{rec.batchName || 'Loyola Cohort'}</strong></span>
                    <span>Tutor: <strong>{rec.tutorName || 'Certified Native Faculty'}</strong></span>
                  </div>

                  <button
                    onClick={() => {
                      setActiveDateModal(null);
                      setSelectedRecording(rec);
                      setCurrentTime(0);
                      setVideoDuration(rec.durationSecs || rec.durationMins * 60 || 60);
                    }}
                    className="w-full mt-2 py-2 bg-[#0052CC] hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-md cursor-pointer transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Watch Recording Replay</span>
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setActiveDateModal(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Video Modal Player */}
      {selectedRecording && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-[#071730] border border-[#1E3A8A] rounded-3xl w-full max-w-4xl overflow-hidden text-white shadow-2xl flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between border-b border-[#1E3A8A] p-4 shrink-0">
              <div className="truncate">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Original Cloud Recording • Full HD
                </span>
                <h3 className="text-sm sm:text-base font-bold text-white truncate mt-1">
                  {selectedRecording.sessionTopic}
                </h3>
              </div>
              <button
                onClick={() => setSelectedRecording(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-rose-600 text-slate-300 hover:text-white transition-colors cursor-pointer text-xs font-bold"
              >
                ✕ Close
              </button>
            </div>

            <div className="relative aspect-video bg-black flex flex-col justify-between overflow-hidden select-none">
              {/* Video Viewport */}
              <div
                className="relative w-full flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black cursor-pointer"
                onClick={togglePlayPause}
              >
                <video
                  ref={videoRef}
                  key={selectedRecording.id + (selectedRecording.videoUrl || '')}
                  src={selectedRecording.videoUrl || '/samples/french-lecture.mp4'}
                  autoPlay
                  playsInline
                  preload="auto"
                  className="w-full h-full object-contain"
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onTimeUpdate={() => {
                    const v = videoRef.current;
                    if (v && !isScrubbing) {
                      setCurrentTime(v.currentTime);
                      if (!videoDuration || videoDuration === 0) {
                        const d = (v.duration && !isNaN(v.duration) && v.duration !== Infinity && v.duration > 0)
                          ? v.duration
                          : (selectedRecording.durationSecs || selectedRecording.durationMins * 60 || 60);
                        setVideoDuration(d);
                      }
                    }
                  }}
                  onLoadedMetadata={() => {
                    const v = videoRef.current;
                    if (v) {
                      const d = (v.duration && !isNaN(v.duration) && v.duration !== Infinity && v.duration > 0)
                        ? v.duration
                        : (selectedRecording.durationSecs || selectedRecording.durationMins * 60 || 60);
                      setVideoDuration(d);
                      setIsPlaying(!v.paused);
                    }
                  }}
                  onError={() => {
                    if (selectedRecording.videoUrl !== '/samples/french-lecture.mp4') {
                      setSelectedRecording((prev) => prev ? { ...prev, videoUrl: '/samples/french-lecture.mp4' } : null);
                    }
                  }}
                />

                {/* Central Play/Pause Watermark Overlay when Paused */}
                {!isPlaying && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[2px] transition-all pointer-events-none">
                    <div className="w-16 h-16 rounded-full bg-blue-600/90 text-white flex items-center justify-center shadow-2xl transform scale-110">
                      <Play className="w-8 h-8 fill-white ml-1" />
                    </div>
                  </div>
                )}
              </div>

              {/* Modern Media Player Scrub Bar & Controls */}
              <div className="w-full bg-gradient-to-t from-slate-950 via-slate-900/95 to-slate-900/80 border-t border-white/10 px-4 py-2.5 flex flex-col gap-2 z-20">
                {/* Scrubbing Range Bar */}
                <div className="relative w-full flex items-center group/scrubber py-1">
                  {/* Background Track */}
                  <div className="w-full h-1.5 group-hover/scrubber:h-2.5 bg-white/20 rounded-full overflow-hidden transition-all duration-150 relative">
                    <div
                      className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full"
                      style={{
                        width: `${videoDuration > 0 ? (currentTime / videoDuration) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={videoDuration || 100}
                    step={0.1}
                    value={currentTime}
                    onMouseDown={() => setIsScrubbing(true)}
                    onTouchStart={() => setIsScrubbing(true)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCurrentTime(val);
                      handleSeek(val);
                    }}
                    onMouseUp={() => setIsScrubbing(false)}
                    onTouchEnd={() => setIsScrubbing(false)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    title="Seek time"
                  />
                </div>

                {/* Controls Row */}
                <div className="flex items-center justify-between text-xs text-white">
                  {/* Left: Play/Pause, -10s, +10s, Volume, Timestamps */}
                  <div className="flex items-center gap-3">
                    <button
                      onClick={togglePlayPause}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                      title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                    >
                      {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white" />}
                    </button>

                    <button
                      onClick={() => handleSeek(currentTime - 10)}
                      className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white rounded-lg font-semibold cursor-pointer transition-colors flex items-center gap-1"
                      title="Rewind 10 seconds"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="text-[11px]">-10s</span>
                    </button>

                    <button
                      onClick={() => handleSeek(currentTime + 10)}
                      className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white rounded-lg font-semibold cursor-pointer transition-colors flex items-center gap-1"
                      title="Forward 10 seconds"
                    >
                      <span className="text-[11px]">+10s</span>
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={toggleMute}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
                      title={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                    </button>

                    {/* Timestamp: Current Time / Total Duration */}
                    <div className="font-mono text-xs text-slate-300 bg-black/60 px-2.5 py-1 rounded-lg border border-white/10">
                      <span className="text-white font-bold">{formatTime(currentTime)}</span>
                      <span className="mx-1 text-slate-500">/</span>
                      <span className="text-cyan-300 font-bold">{formatTime(videoDuration)}</span>
                    </div>
                  </div>

                  {/* Right: Speed Multiplier & Fullscreen */}
                  <div className="flex items-center gap-2">
                    {/* Playback Speed selector */}
                    {[1, 1.25, 1.5, 2].map((speed) => (
                      <button
                        key={speed}
                        onClick={() => setSpeed(speed)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          currentSpeed === speed
                            ? 'bg-blue-600 text-white ring-1 ring-blue-400'
                            : 'bg-white/10 hover:bg-white/20 text-slate-300'
                        }`}
                        title={`${speed}x Speed`}
                      >
                        {speed}x
                      </button>
                    ))}

                    {/* Fullscreen Button */}
                    <button
                      onClick={() => {
                        const v = videoRef.current;
                        if (v) {
                          if (!document.fullscreenElement) {
                            if (v.requestFullscreen) {
                              v.requestFullscreen().catch(() => {});
                            } else if ((v as any).webkitRequestFullscreen) {
                              (v as any).webkitRequestFullscreen();
                            }
                          } else {
                            document.exitFullscreen().catch(() => {});
                          }
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-[#0052CC] text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                      title="Full Screen (F)"
                    >
                      <Maximize className="w-3.5 h-3.5" />
                      <span className="text-[11px] font-bold hidden sm:inline">Fullscreen</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[#1E3A8A] flex items-center justify-between text-xs text-slate-300 shrink-0">
              <p>
                Batch: <strong className="text-white">{selectedRecording.batchName || 'Loyola French Cohort'}</strong> • Recorded on {selectedRecording.recordedDate}
              </p>
              <p className="font-mono text-cyan-300">Supabase Cloud Stream</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
