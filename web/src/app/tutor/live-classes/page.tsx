// ============================================================================
// AiYpan LMS — TUTOR: LIVE CLASSES & CALENDAR STUDIO (/tutor/live-classes)
// Royal-Navy Hero Header, Dynamic Color-Coded Calendar & Pastel Session Cards
// ============================================================================

"use client";

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Video,
  BookOpen,
  Clock,
  CalendarDays,
  Users,
  ShieldCheck,
  Lock,
  Search,
  CheckCircle2,
  Sparkles,
  PlayCircle,
  ChevronLeft,
  ChevronRight,
  Film,
  Radio,
  FolderOpen,
  FileText,
  ExternalLink,
  X,
  ArrowLeft,
  Volume2,
  Presentation,
  Loader2,
} from 'lucide-react';
import FacultyRoleSwitcherBar from '@/components/tutor/FacultyRoleSwitcherBar';
import { useTutor } from '@/context/TutorContext';
import { useToast } from '@/context/ToastContext';
import { LiveClass } from '@/mock/liveClasses';
import LiveWebinarStudioModal from '@/components/tutor/LiveWebinarStudioModal';
import RecordingPlayerModal from '@/components/live/RecordingPlayerModal';
import { fastCache, fastFetch } from '@/lib/fastCache';
import { getTabUser } from '@/lib/tabSession';

type CalendarCategory = 'LIVE_UPCOMING' | 'COMPLETED' | 'EXAM';

interface TutorLiveClass extends LiveClass {
  batchId?: string | null;
  tutorId?: string | null;
  mainTutorUserId?: string | null;
  substituteTutorUserId?: string | null;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  rawStatus?: string;
  isBroadcastingNow?: boolean;
}

interface TutorCalendarEvent {
  id: string;
  title: string;
  dateStr: string;
  timeSlot?: string;
  category: CalendarCategory;
  batchName?: string;
  courseName?: string;
  liveClass?: TutorLiveClass;
}

const IST_TIME_ZONE = 'Asia/Kolkata';
const PRE_START_WINDOW_MS = 15 * 60 * 1000;

const toYmd = (input: Date | string): string => {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

const formatIstTime = (d: Date): string =>
  d.toLocaleTimeString('en-IN', {
    timeZone: IST_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

const formatIstDate = (d: Date): string =>
  d.toLocaleDateString('en-IN', {
    timeZone: IST_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

export default function TutorLiveClassesPage() {
  const { showInfo } = useToast();
  const { currentFaculty, myAllocations, canStartLiveClassForBatch } = useTutor();

  const [classes, setClasses] = useState<TutorLiveClass[]>([]);
  const [rawClasses, setRawClasses] = useState<any[]>([]);
  const [tutorBatches, setTutorBatches] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [timeWindows, setTimeWindows] = useState<Record<string, { startMs: number; endMs: number }>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LIVE_NOW' | 'TODAY' | 'UPCOMING' | 'COMPLETED'>('ALL');
  const [sessionsPage, setSessionsPage] = useState(1);
  const SESSIONS_PER_PAGE = 8;
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>('ALL');
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [activeWebinar, setActiveWebinar] = useState<TutorLiveClass | null>(null);

  // Session-wise Teaching Materials Side Panel state (inside active Live Class)
  const [materialsPanelOpen, setMaterialsPanelOpen] = useState(false);
  const [curriculumSessions, setCurriculumSessions] = useState<any[]>([]);
  const [materialsLoading, setMaterialsLoading] = useState(false);
  const [selectedMaterialSessionNum, setSelectedMaterialSessionNum] = useState<number | null>(null);
  const [activeMaterialViewer, setActiveMaterialViewer] = useState<{
    title: string;
    url: string;
    kind: 'pdf' | 'pptx' | 'audio' | 'link';
  } | null>(null);

  // Calendar state
  const [currentCalendarMonth, setCurrentCalendarMonth] = useState<Date>(() => new Date());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(() => toYmd(new Date()));

  // Recordings state
  const [recordingsList, setRecordingsList] = useState<any[]>([]);
  const [recordingsLoading, setRecordingsLoading] = useState(false);
  const [classesLoading, setClassesLoading] = useState(true);
  const [recSearch, setRecSearch] = useState('');
  const [recBatchFilter, setRecBatchFilter] = useState('ALL');
  const [recPage, setRecPage] = useState(1);
  const [activeRecording, setActiveRecording] = useState<{ title: string; subtitle?: string; url: string } | null>(null);

  // Live clock tick (every 15s) so Start/Join button enables/disables automatically at exact class time
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const mapItems = useCallback((items: any[]): { list: TutorLiveClass[]; windows: Record<string, { startMs: number; endMs: number }> } => {
    const windows: Record<string, { startMs: number; endMs: number }> = {};
    const now = Date.now();
    const todayIst = toYmd(new Date(now));
    const list: TutorLiveClass[] = items.map((item: any) => {
      const startDate = item.scheduledStartTime ? new Date(item.scheduledStartTime) : new Date();
      const endDate = item.scheduledEndTime
        ? new Date(item.scheduledEndTime)
        : new Date(startDate.getTime() + (item.durationMinutes || 60) * 60000);
      const duration = item.durationMinutes || 60;
      windows[item.id] = { startMs: startDate.getTime(), endMs: endDate.getTime() };

      const formattedTimeSlot = item.scheduledStartTime
        ? `${formatIstTime(startDate)} - ${formatIstTime(endDate)} IST`
        : item.timeSlot
          ? item.timeSlot.replace('–', '-')
          : `${formatIstTime(startDate)} - ${formatIstTime(endDate)} IST`;
      const formattedDate = formatIstDate(startDate);

      const isBroadcasting = item.status === 'LIVE' || item.isBroadcastingNow === true;
      const isEnded = item.status === 'COMPLETED' || item.status === 'ENDED' || (!isBroadcasting && endDate.getTime() < now);
      const isWithinWindow = now >= startDate.getTime() && now <= endDate.getTime();

      let computedStatus: LiveClass['status'] = 'UPCOMING';
      if (isEnded) {
        computedStatus = 'COMPLETED';
      } else if (isBroadcasting || isWithinWindow) {
        computedStatus = 'LIVE_NOW';
      } else if (item.status === 'TODAY' || item.isScheduledToday || toYmd(startDate) === todayIst) {
        computedStatus = 'TODAY';
      } else {
        computedStatus = 'UPCOMING';
      }

      return {
        id: item.id,
        topic: item.title || 'Live Interactive Class',
        tutorName: item.tutorName || currentFaculty.name,
        tutorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        tutorTitle: 'Lead Certified Faculty',
        status: computedStatus,
        date: formattedDate,
        timeSlot: formattedTimeSlot,
        durationMins: duration,
        batchId: item.batchId || item.batch?.id || null,
        batchCode: item.batchCode || 'BAT-01',
        batchName: item.batchName || 'General Batch',
        moduleName: item.courseName || 'Course',
        roomToken: item.roomName || item.id,
        attendeesCount: item.enrolledStudentsCount || 0,
        recordingAvailable: item.recordingAvailable || false,
        tutorId: item.tutorId || null,
        mainTutorUserId: item.mainTutorUserId || null,
        substituteTutorUserId: item.substituteTutorUserId || null,
        scheduledStartTime: item.scheduledStartTime || startDate.toISOString(),
        scheduledEndTime: item.scheduledEndTime || endDate.toISOString(),
        rawStatus: item.status,
        isBroadcastingNow: isBroadcasting,
      };
    });
    return { list, windows };
  }, [currentFaculty.name]);

  // 1. Clear stale caches and fetch live classes, batches, calendar events, attendance, and recordings
  const refreshLiveClassesAndCalendar = useCallback((bypassCache = true) => {
    if (bypassCache) {
      fastCache.clear('/api/live-classes');
      fastCache.clear('/api/portals/calendar');
      fastCache.clear('/api/portals/batches');
      fastCache.clear('/api/portals/attendance');
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('isml_tutor_live_classes_cache');
          localStorage.removeItem('isml_tutor_live_classes_cache');
        } catch {}
      }
    }
    const fetchOpts: RequestInit = { cache: 'no-store' };

    fastFetch('/api/live-classes', (json, fromCache) => {
      if (bypassCache && fromCache) return;
      const listRaw = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : null;
      if (listRaw) {
        setRawClasses(listRaw);
        const { list, windows } = mapItems(listRaw);
        setClasses(list);
        setTimeWindows(windows);
        setNowMs(Date.now());
        if (typeof window !== 'undefined') {
          try {
            const serialized = JSON.stringify(listRaw);
            sessionStorage.setItem('isml_tutor_live_classes_cache', serialized);
            localStorage.setItem('isml_tutor_live_classes_cache', serialized);
          } catch {}
        }
      }
      setClassesLoading(false);
    }, fetchOpts);

    fastFetch('/api/portals/calendar', (json, fromCache) => {
      if (bypassCache && fromCache) return;
      const list = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
      if (Array.isArray(list)) setCalendarEvents(list);
    }, fetchOpts);

    fastFetch('/api/portals/batches', (json, fromCache) => {
      if (bypassCache && fromCache) return;
      const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
      if (Array.isArray(list)) setTutorBatches(list);
    }, fetchOpts);

    fastFetch('/api/portals/attendance', (json, fromCache) => {
      if (bypassCache && fromCache) return;
      const list = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
      if (Array.isArray(list)) setAttendanceRecords(list);
    }, fetchOpts);
  }, [mapItems]);

  useEffect(() => {
    refreshLiveClassesAndCalendar(true);

    const handleRealtime = (e: any) => {
      const type = e?.detail?.type;
      if (
        type === 'BATCH_UPDATED' ||
        type === 'BATCHES_UPDATED' ||
        type === 'BATCH_CREATED' ||
        type === 'BATCH_DELETED' ||
        type === 'LIVE_CLASS_UPDATED' ||
        type === 'LIVE_CLASSES_UPDATED' ||
        type === 'LIVE_CLASS_ENDED' ||
        type === 'LIVE_CLASS_DELETED' ||
        type === 'LIVE_CLASSES_CLEARED' ||
        type === 'PORTAL_UPDATE' ||
        type === 'APPROVAL_REVIEWED' ||
        type === 'FACULTY_ASSIGNED'
      ) {
        refreshLiveClassesAndCalendar(true);
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);

    let cancelled = false;
    const loadRecordings = async () => {
      let hasCachedRecs = false;
      try {
        const cached = localStorage.getItem('isml_recordings_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            setRecordingsList(parsed);
            setRecordingsLoading(false);
            hasCachedRecs = true;
          }
        }
      } catch {}

      if (!hasCachedRecs) {
        setRecordingsLoading(true);
      }
      try {
        const token = typeof window !== 'undefined' ? (localStorage.getItem('isml_token') || localStorage.getItem('token') || '') : '';
        const res = await fetch('/api/portals/recordings', {
          credentials: 'include',
          cache: 'no-store',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data)
            ? data
            : Array.isArray(data?.recordings)
              ? data.recordings
              : Array.isArray(data?.data)
                ? data.data
                : [];
          if (!cancelled) {
            setRecordingsList(list);
            try { localStorage.setItem('isml_recordings_cache', JSON.stringify(list)); } catch {}
          }
        }
      } catch {
        // ignore network errors
      } finally {
        if (!cancelled) setRecordingsLoading(false);
      }
    };
    loadRecordings();
    return () => {
      cancelled = true;
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, [currentFaculty.name, refreshLiveClassesAndCalendar]);

  // Restore active webinar on client mount from localStorage / sessionStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('isml_tutor_liveclass_active') || sessionStorage.getItem('isml_tutor_liveclass_active');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.id) {
            setActiveWebinar(parsed);
          }
        }
      } catch {}
    }
  }, []);

  const handleStartClass = (cls: LiveClass) => {
    setActiveWebinar(cls);
    fetch(`/api/live-classes/${cls.id}/start`, { method: 'POST' }).catch(() => {});
    if (typeof window !== 'undefined') {
      try {
        const val = JSON.stringify(cls);
        localStorage.setItem('isml_tutor_liveclass_active', val);
        sessionStorage.setItem('isml_tutor_liveclass_active', val);
      } catch {}
    }
  };

  const handleCloseWebinar = () => {
    setActiveWebinar(null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('isml_tutor_liveclass_active');
        sessionStorage.removeItem('isml_tutor_liveclass_active');
      } catch {}
    }
  };

  const tutorIdentity = useMemo(() => {
    const tabUser = getTabUser();
    const ids = new Set<string>();
    if (tabUser?.id) ids.add(String(tabUser.id));
    if (tabUser?.userId) ids.add(String(tabUser.userId));
    if (tabUser?.sub) ids.add(String(tabUser.sub));
    if (currentFaculty?.id && currentFaculty.id !== 'fac-joy-jk' && currentFaculty.id !== 'fac-user') {
      ids.add(String(currentFaculty.id));
    }
    const name = String(tabUser?.name || currentFaculty?.name || '').toLowerCase().trim();
    return { ids, name };
  }, [currentFaculty.id, currentFaculty.name]);

  const allocatedBatchScope = useMemo(() => {
    const batchIds = new Set<string>();
    const batchNames = new Set<string>();
    myAllocations.forEach((a) => {
      if (a.batchId) batchIds.add(String(a.batchId));
      if (a.batchName) batchNames.add(a.batchName.toLowerCase().trim());
    });
    tutorBatches.forEach((b: any) => {
      if (b?.id) batchIds.add(String(b.id));
      if (b?.name) batchNames.add(String(b.name).toLowerCase().trim());
    });
    return { batchIds, batchNames };
  }, [myAllocations, tutorBatches]);

  const isClassOwnedByTutor = useCallback(
    (raw: any, cls?: TutorLiveClass): boolean => {
      const id = String(cls?.id || raw?.id || '');
      const topic = String(cls?.topic || raw?.title || '');
      if (id === 'live-class-french-01' || topic.includes('live-class-french-01')) {
        return false;
      }

      const mainId = raw?.mainTutorUserId || cls?.mainTutorUserId;
      const subId = raw?.substituteTutorUserId || cls?.substituteTutorUserId;
      const tId = raw?.tutorId || cls?.tutorId;
      if (
        (mainId && tutorIdentity.ids.has(String(mainId))) ||
        (subId && tutorIdentity.ids.has(String(subId))) ||
        (tId && tutorIdentity.ids.has(String(tId)))
      ) {
        return true;
      }

      if (
        Array.isArray(raw?.batch?.batchTutors) &&
        raw.batch.batchTutors.some((bt: any) =>
          tutorIdentity.ids.has(String(bt?.tutorUserId || bt?.userId || bt?.id || '')),
        )
      ) {
        return true;
      }

      const batchId = String(cls?.batchId || raw?.batchId || raw?.batch?.id || '');
      if (batchId && allocatedBatchScope.batchIds.has(batchId)) {
        return true;
      }

      const batchName = String(cls?.batchName || raw?.batchName || raw?.batch?.name || '').toLowerCase().trim();
      if (batchName && allocatedBatchScope.batchNames.has(batchName)) {
        return true;
      }

      return false;
    },
    [tutorIdentity, allocatedBatchScope],
  );

  const rawClassMap = useMemo(() => {
    const map = new Map<string, any>();
    rawClasses.forEach((r: any) => {
      if (r?.id) map.set(r.id, r);
    });
    return map;
  }, [rawClasses]);

  const tutorRawClasses = useMemo(
    () => rawClasses.filter((r: any) => isClassOwnedByTutor(r)),
    [rawClasses, isClassOwnedByTutor],
  );

  // Evaluate all tutor-owned classes dynamically against nowMs
  const tutorClasses = useMemo(() => {
    const todayIst = toYmd(new Date(nowMs));
    return classes
      .filter((c) => isClassOwnedByTutor(rawClassMap.get(c.id), c))
      .map((c) => {
        const raw = rawClassMap.get(c.id);
        const win = timeWindows[c.id];
        const isBroadcasting = raw?.status === 'LIVE' || raw?.isBroadcastingNow === true;
        const isRawEnded = raw?.status === 'COMPLETED' || raw?.status === 'ENDED';
        if (!win) return c;

        let status: LiveClass['status'] = c.status;
        if (isRawEnded || (!isBroadcasting && nowMs > win.endMs)) {
          status = 'COMPLETED';
        } else if (isBroadcasting || (nowMs >= win.startMs && nowMs <= win.endMs)) {
          status = 'LIVE_NOW';
        } else if (toYmd(new Date(win.startMs)) === todayIst) {
          status = 'TODAY';
        } else {
          status = 'UPCOMING';
        }
        return status === c.status ? c : { ...c, status };
      });
  }, [classes, rawClassMap, timeWindows, nowMs, isClassOwnedByTutor]);

  const hasTutorLaunchPermission = useCallback(
    (cls: TutorLiveClass): boolean => {
      const raw = rawClassMap.get(cls.id);
      const batchId = String(cls.batchId || raw?.batchId || '');
      if (batchId && canStartLiveClassForBatch(batchId)) return true;

      const batchNameLower = cls.batchName.toLowerCase().trim();
      const matchedAlloc = myAllocations.find(
        (a) =>
          (batchId && a.batchId === batchId) ||
          (batchNameLower && a.batchName?.toLowerCase().trim() === batchNameLower),
      );
      if (matchedAlloc) {
        return matchedAlloc.tutorRole === 'LEAD_TRAINER' || matchedAlloc.tutorRole === 'SUBSTITUTE_TUTOR';
      }

      const mainId = raw?.mainTutorUserId || cls.mainTutorUserId;
      const subId = raw?.substituteTutorUserId || cls.substituteTutorUserId;
      const tId = raw?.tutorId || cls.tutorId;
      if (
        (mainId && tutorIdentity.ids.has(String(mainId))) ||
        (subId && tutorIdentity.ids.has(String(subId))) ||
        (tId && tutorIdentity.ids.has(String(tId)))
      ) {
        return true;
      }

      const matchedBatch = tutorBatches.find(
        (b: any) =>
          (batchId && String(b?.id) === batchId) ||
          (batchNameLower && String(b?.name || '').toLowerCase().trim() === batchNameLower),
      );
      if (matchedBatch && Array.isArray(matchedBatch.batchTutors)) {
        return matchedBatch.batchTutors.some(
          (bt: any) =>
            tutorIdentity.ids.has(String(bt?.tutorUserId || '')) &&
            ['MAIN_TUTOR', 'LEAD_TRAINER', 'SUBSTITUTE_TUTOR'].includes(String(bt?.tutorRole || '').toUpperCase()),
        );
      }

      return false;
    },
    [rawClassMap, canStartLiveClassForBatch, myAllocations, tutorIdentity, tutorBatches],
  );

  const getLaunchTimingState = useCallback(
    (cls: TutorLiveClass) => {
      const raw = rawClassMap.get(cls.id);
      const win = timeWindows[cls.id];
      const isBroadcasting = raw?.status === 'LIVE' || raw?.isBroadcastingNow === true;
      const isRawEnded = raw?.status === 'COMPLETED' || raw?.status === 'ENDED';
      const isPastEnd = Boolean(win) && nowMs > win.endMs;
      const isWithinWindow = Boolean(win) && nowMs >= win.startMs - PRE_START_WINDOW_MS && nowMs <= win.endMs;
      const isCompleted = isPastEnd || (!isWithinWindow && (cls.status === 'COMPLETED' || isRawEnded));
      const isLive = !isCompleted && (isBroadcasting || cls.status === 'LIVE_NOW' || (Boolean(win) && nowMs >= win.startMs && nowMs <= win.endMs));
      const isPreStartWindow =
        !isCompleted &&
        !isLive &&
        Boolean(win) &&
        nowMs >= win.startMs - PRE_START_WINDOW_MS &&
        nowMs < win.startMs;
      const hasPermission = hasTutorLaunchPermission(cls);
      const canLaunch = !isCompleted && hasPermission && (isLive || isPreStartWindow);
      return { isCompleted, isLive, isPreStartWindow, hasPermission, canLaunch };
    },
    [rawClassMap, timeWindows, nowMs, hasTutorLaunchPermission],
  );

  // Filter tutor-owned classes by tab & search query
  const myFilteredClasses = useMemo(() => {
    return tutorClasses.filter((c) => {
      if (statusFilter === 'LIVE_NOW' && c.status !== 'LIVE_NOW') return false;
      if (statusFilter === 'TODAY' && c.status !== 'TODAY' && c.status !== 'LIVE_NOW') return false;
      if (statusFilter === 'UPCOMING' && c.status !== 'UPCOMING') return false;
      if (statusFilter === 'COMPLETED' && c.status !== 'COMPLETED') return false;

      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return (
          c.topic.toLowerCase().includes(q) ||
          c.batchName.toLowerCase().includes(q) ||
          c.moduleName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tutorClasses, statusFilter, searchQuery]);

  const activeLaunchClass = useMemo(
    () =>
      tutorClasses.find((c) => getLaunchTimingState(c).isLive && getLaunchTimingState(c).canLaunch) ||
      tutorClasses.find((c) => getLaunchTimingState(c).canLaunch) ||
      null,
    [tutorClasses, getLaunchTimingState],
  );

  const courseOptions = useMemo(
    () => Array.from(new Set(tutorClasses.map((c) => c.moduleName).filter(Boolean))),
    [tutorClasses],
  );
  const batchOptions = useMemo(
    () => Array.from(new Set(tutorClasses.map((c) => c.batchName).filter(Boolean))),
    [tutorClasses],
  );

  const filteredClasses = useMemo(() => {
    return myFilteredClasses.filter((c) => {
      if (selectedCourseFilter !== 'ALL' && c.moduleName !== selectedCourseFilter) return false;
      if (selectedBatchFilter !== 'ALL' && c.batchName !== selectedBatchFilter) return false;
      return true;
    });
  }, [myFilteredClasses, selectedCourseFilter, selectedBatchFilter]);

  useEffect(() => {
    setSessionsPage(1);
  }, [statusFilter, selectedCourseFilter, selectedBatchFilter, searchQuery]);

  const totalSessionPages = Math.max(1, Math.ceil(filteredClasses.length / SESSIONS_PER_PAGE));
  const paginatedClasses = useMemo(() => {
    const safePage = Math.min(sessionsPage, totalSessionPages);
    const start = (safePage - 1) * SESSIONS_PER_PAGE;
    return filteredClasses.slice(start, start + SESSIONS_PER_PAGE);
  }, [filteredClasses, sessionsPage, totalSessionPages]);

  // Build unified calendar events strictly for this tutor from /api/live-classes, /api/portals/calendar, and /api/portals/attendance
  const eventsByDate = useMemo(() => {
    const map: Record<string, TutorCalendarEvent[]> = {};
    const addEvent = (ev: TutorCalendarEvent) => {
      if (!map[ev.dateStr]) map[ev.dateStr] = [];
      map[ev.dateStr].push(ev);
    };

    const classById = new Map(tutorClasses.map((c) => [c.id, c]));
    const tutorRawClassIdSet = new Set(tutorRawClasses.map((r: any) => String(r.id)));
    const todayIst = toYmd(new Date(nowMs));

    tutorRawClasses.forEach((item: any) => {
      const startDate = item.scheduledStartTime ? new Date(item.scheduledStartTime) : new Date();
      if (Number.isNaN(startDate.getTime())) return;
      const dateStr = toYmd(startDate);
      if (!dateStr) return;
      const mappedClass = classById.get(item.id);
      const isCompleted =
        mappedClass?.status === 'COMPLETED' ||
        item.status === 'COMPLETED' ||
        item.status === 'ENDED';
      addEvent({
        id: `lc-${item.id}`,
        title: item.title || 'Live Class',
        dateStr,
        timeSlot: mappedClass?.timeSlot || item.timeSlot,
        category: isCompleted ? 'COMPLETED' : 'LIVE_UPCOMING',
        batchName: item.batchName,
        courseName: item.courseName,
        liveClass: mappedClass,
      });
    });

    calendarEvents.forEach((ev: any, idx: number) => {
      const typeStr = String(ev.type || ev.category || '').toUpperCase();
      // Skip live-class entries from /api/portals/calendar because tutorRawClasses is authoritative
      if (
        (ev.id && tutorRawClassIdSet.has(String(ev.id))) ||
        typeStr === 'CLASS' ||
        typeStr === 'LIVE_CLASS'
      ) {
        return;
      }
      if (ev.batchId && allocatedBatchScope.batchIds.size > 0 && !allocatedBatchScope.batchIds.has(String(ev.batchId))) {
        return;
      }
      if (!ev.batchId && ev.batchName && allocatedBatchScope.batchNames.size > 0 && !allocatedBatchScope.batchNames.has(String(ev.batchName).toLowerCase().trim())) {
        return;
      }
      const rawDate = ev.date || ev.startDate || ev.scheduledDate || ev.eventDate;
      if (!rawDate) return;
      const dateStr = toYmd(rawDate);
      if (!dateStr) return;
      const titleStr = String(ev.title || ev.name || 'Academic Event');
      let category: CalendarCategory = dateStr < todayIst ? 'COMPLETED' : 'LIVE_UPCOMING';
      if (typeStr.includes('EXAM') || titleStr.toLowerCase().includes('exam') || titleStr.toLowerCase().includes('test')) {
        category = 'EXAM';
      } else if (typeStr.includes('COMPLETED') || ev.completed) {
        category = 'COMPLETED';
      }
      addEvent({
        id: `cal-${ev.id || idx}`,
        title: titleStr,
        dateStr,
        timeSlot: ev.timeSlot || ev.time,
        category,
        batchName: ev.batchName,
        courseName: ev.courseName,
      });
    });

    attendanceRecords.forEach((rec: any, idx: number) => {
      // Only honor attendance linked to an existing live class owned by this tutor
      if (!rec.classId || !tutorRawClassIdSet.has(String(rec.classId))) return;
      const rawDate = rec.date || rec.sessionDate || rec.createdAt;
      if (!rawDate) return;
      const dateStr = toYmd(rawDate);
      if (!dateStr) return;
      if (!map[dateStr]?.some((e) => e.category === 'COMPLETED')) {
        addEvent({
          id: `att-${rec.id || idx}`,
          title: rec.sessionTitle || rec.topic || 'Completed Session',
          dateStr,
          category: 'COMPLETED',
          batchName: rec.batchName,
        });
      }
    });

    return map;
  }, [tutorRawClasses, tutorClasses, calendarEvents, attendanceRecords, allocatedBatchScope, nowMs]);

  const calYear = currentCalendarMonth.getFullYear();
  const calMonth = currentCalendarMonth.getMonth();

  const calendarMonthDays = useMemo(() => {
    const firstDayOfMonth = new Date(calYear, calMonth, 1);
    const startWeekday = firstDayOfMonth.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const todayStr = toYmd(new Date());

    const cells: Array<{
      dateStr: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      events: TutorCalendarEvent[];
    }> = [];

    const prevMonthLastDay = new Date(calYear, calMonth, 0).getDate();
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = new Date(calYear, calMonth - 1, prevMonthLastDay - i);
      const dateStr = toYmd(d);
      cells.push({
        dateStr,
        dayNumber: d.getDate(),
        isCurrentMonth: false,
        isToday: dateStr === todayStr,
        events: eventsByDate[dateStr] || [],
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(calYear, calMonth, day);
      const dateStr = toYmd(d);
      cells.push({
        dateStr,
        dayNumber: day,
        isCurrentMonth: true,
        isToday: dateStr === todayStr,
        events: eventsByDate[dateStr] || [],
      });
    }

    const remaining = (7 - (cells.length % 7)) % 7;
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(calYear, calMonth + 1, day);
      const dateStr = toYmd(d);
      cells.push({
        dateStr,
        dayNumber: day,
        isCurrentMonth: false,
        isToday: dateStr === todayStr,
        events: eventsByDate[dateStr] || [],
      });
    }

    return cells;
  }, [calYear, calMonth, eventsByDate]);

  const selectedDateEvents = eventsByDate[selectedCalendarDate] || [];

  const filteredRecordings = useMemo(() => {
    const q = recSearch.trim().toLowerCase();
    return recordingsList.filter((r) => {
      if (!q) return true;
      return (
        String(r.title || r.topic || '').toLowerCase().includes(q) ||
        String(r.batchName || '').toLowerCase().includes(q) ||
        String(r.courseName || '').toLowerCase().includes(q)
      );
    });
  }, [recordingsList, recSearch]);

  // Fetch session-wise curriculum materials when entering an active Live Class
  useEffect(() => {
    if (!activeWebinar) {
      setMaterialsPanelOpen(false);
      setActiveMaterialViewer(null);
      return;
    }

    const rawActive = rawClasses.find((r) => r.id === activeWebinar.id);
    const parsedFromTitle = (() => {
      const m = activeWebinar.topic?.match(/session\s*(\d+)/i);
      return m ? Number(m[1]) : null;
    })();
    const initialSessionNum =
      typeof rawActive?.sessionNumber === 'number'
        ? rawActive.sessionNumber
        : parsedFromTitle;

    let cancelled = false;
    setMaterialsLoading(true);
    fetch('/api/portals/curriculum-sessions', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const list = Array.isArray(data.sessions) ? data.sessions : [];
        setCurriculumSessions(list);
        if (initialSessionNum !== null) {
          setSelectedMaterialSessionNum(initialSessionNum);
        } else if (list.length > 0) {
          setSelectedMaterialSessionNum((prev) => prev ?? list[0].sessionNumber ?? 1);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setMaterialsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeWebinar, rawClasses]);

  const activeSessionMaterials = useMemo(() => {
    if (selectedMaterialSessionNum === null) return [];
    const session = curriculumSessions.find(
      (s) => Number(s.sessionNumber) === Number(selectedMaterialSessionNum)
    );
    if (!session) return [];

    const items: {
      id: string;
      title: string;
      source: string;
      url: string;
      kind: 'pdf' | 'pptx' | 'audio' | 'link';
    }[] = [];
    const seen = new Set<string>();

    const inferKind = (url: string, mediaType?: string): 'pdf' | 'pptx' | 'audio' | 'link' => {
      const lower = (url || '').toLowerCase();
      const mt = (mediaType || '').toLowerCase();
      if (mt.includes('audio') || /\.(mp3|wav|ogg|m4a)(\?|$)/.test(lower)) return 'audio';
      if (mt.includes('ppt') || /\.(ppt|pptx)(\?|$)/.test(lower)) return 'pptx';
      if (mt.includes('pdf') || /\.pdf(\?|$)/.test(lower)) return 'pdf';
      return 'pdf';
    };

    const pushItem = (id: string, title: string, source: string, url?: string, mediaType?: string) => {
      if (!url || typeof url !== 'string' || !url.trim()) return;
      const cleanUrl = url.trim();
      if (seen.has(cleanUrl)) return;
      seen.add(cleanUrl);
      items.push({
        id,
        title: title || 'Teaching Material',
        source,
        url: cleanUrl,
        kind: inferKind(cleanUrl, mediaType),
      });
    };

    pushItem(
      `sess-media-${session.id}`,
      session.downloadLabel || `${session.title || 'Session'} Material`,
      'Session Media',
      session.mediaUrl,
      session.mediaType
    );
    pushItem(
      `sess-dl-${session.id}`,
      session.downloadLabel || `${session.title || 'Session'} Handout`,
      'Session Download',
      session.downloadUrl,
      session.mediaType
    );

    if (Array.isArray(session.conceptBlocks)) {
      session.conceptBlocks.forEach((b: any, idx: number) => {
        pushItem(
          `cb-${idx}`,
          b.downloadLabel || b.title || `Concept Material ${idx + 1}`,
          'Concept Block',
          b.mediaUrl || b.url || b.downloadUrl,
          b.mediaType
        );
      });
    }

    if (session.lsrw && typeof session.lsrw === 'object') {
      (['listening', 'speaking', 'reading', 'writing'] as const).forEach((skill) => {
        const arr = session.lsrw[skill];
        if (!Array.isArray(arr)) return;
        arr.forEach((entry: any, idx: number) => {
          const label = `LSRW • ${skill.charAt(0).toUpperCase() + skill.slice(1)}`;
          pushItem(
            `lsrw-${skill}-m-${idx}`,
            entry.downloadLabel || entry.title || `${skill} Material`,
            label,
            entry.mediaUrl || entry.downloadUrl || entry.assignmentLink,
            entry.mediaType
          );
          if (entry.referenceAudioUrl) {
            pushItem(
              `lsrw-${skill}-a-${idx}`,
              `${entry.title || skill} Reference Audio`,
              label,
              entry.referenceAudioUrl,
              'audio'
            );
          }
        });
      });
    }

    return items;
  }, [curriculumSessions, selectedMaterialSessionNum]);

  // Render Full-Screen Studio Modal if Tutor is Inside Class
  if (activeWebinar) {
    const matchingAlloc = myAllocations.find(
      (a) => a.batchName?.toLowerCase().trim() === activeWebinar.batchName?.toLowerCase().trim()
    );
    const tutorRole = matchingAlloc?.tutorRole || 'LEAD_TRAINER';
    const isLeadHost = tutorRole === 'LEAD_TRAINER';

    return (
      <>
        <LiveWebinarStudioModal
          isOpen={true}
          onClose={handleCloseWebinar}
          classId={activeWebinar.id}
          sessionTitle={activeWebinar.topic}
          batchName={activeWebinar.batchName}
          subjectCode={activeWebinar.batchCode}
          tutorName={currentFaculty.name}
          isHost={isLeadHost}
          tutorRole={tutorRole}
          onEndSession={handleCloseWebinar}
          onToggleMaterials={() => setMaterialsPanelOpen((prev) => !prev)}
          materialsOpen={materialsPanelOpen}
          materialsCount={activeSessionMaterials.length}
        />

        {/* Side-by-Side Session Materials Drawer (Desktop) / Full-Width Sheet (Mobile) */}
        {materialsPanelOpen && (
          <aside className="fixed top-0 right-0 bottom-0 z-[60] w-full sm:w-[400px] lg:w-[440px] bg-[#131C31] border-l-2 border-[#334155] shadow-2xl flex flex-col text-white animate-in slide-in-from-right duration-200">
            {/* Panel Header */}
            <div className="px-3.5 sm:px-4 py-3 border-b-2 border-[#334155] flex items-center justify-between gap-2 bg-[#0B1221]">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMaterialsPanelOpen(false)}
                  className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#1E293B] hover:bg-[#273549] border border-[#334155] text-xs font-bold text-white cursor-pointer shrink-0"
                  aria-label="Back to Live Class"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Back</span>
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-[#F59E0B] shrink-0 hidden sm:block" />
                    <h2 className="text-sm font-black truncate text-white">Session Materials</h2>
                    {activeSessionMaterials.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] text-[10px] font-black leading-none shrink-0">
                        {activeSessionMaterials.length}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">
                    {activeWebinar.batchName} • {activeWebinar.topic}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMaterialsPanelOpen(false)}
                className="p-1.5 rounded-xl bg-[#1E293B] border border-[#334155] text-slate-300 hover:text-white hover:border-[#F59E0B] transition cursor-pointer shrink-0"
                aria-label="Close Materials Panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Session Switcher */}
            {curriculumSessions.length > 0 && (
              <div className="px-4 py-2.5 border-b border-[#334155] bg-[#131C31] flex items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#F59E0B] shrink-0">
                  Session
                </span>
                <select
                  value={selectedMaterialSessionNum ?? ''}
                  onChange={(e) => {
                    setSelectedMaterialSessionNum(Number(e.target.value));
                    setActiveMaterialViewer(null);
                  }}
                  className="flex-1 min-w-0 bg-[#1E293B] border-2 border-[#334155] rounded-xl px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-[#F59E0B]"
                >
                  {curriculumSessions.map((s) => (
                    <option key={s.id || s.sessionNumber} value={s.sessionNumber}>
                      Session {s.sessionNumber}: {s.title || 'Untitled'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Panel Body: Embedded Viewer or Material List */}
            {activeMaterialViewer ? (
              <div className="flex-1 flex flex-col min-h-0 p-3 gap-2.5 bg-[#0B1221]">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveMaterialViewer(null)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#1E293B] hover:bg-[#273549] border border-[#334155] text-xs font-bold text-white transition cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>All Files</span>
                  </button>
                  <span className="text-xs font-bold text-slate-100 truncate flex-1">
                    {activeMaterialViewer.title}
                  </span>
                  <a
                    href={activeMaterialViewer.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-xl bg-[#1E293B] hover:bg-[#273549] border border-[#334155] text-[#F59E0B] hover:text-white transition shrink-0"
                    title="Open in new tab"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {activeMaterialViewer.kind === 'audio' ? (
                  <div className="p-4 rounded-xl bg-[#131C31] border-2 border-[#334155]">
                    <audio controls src={activeMaterialViewer.url} className="w-full" />
                  </div>
                ) : (
                  <iframe
                    src={activeMaterialViewer.url}
                    title={activeMaterialViewer.title}
                    className="w-full flex-1 rounded-xl bg-white border-2 border-[#334155]"
                  />
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-[#0B1221]">
                {materialsLoading ? (
                  <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin text-[#F59E0B]" />
                    <span>Loading session materials...</span>
                  </div>
                ) : activeSessionMaterials.length === 0 ? (
                  <div className="text-center py-12 px-4 text-slate-400 text-xs space-y-1.5">
                    <FolderOpen className="w-8 h-8 mx-auto text-[#F59E0B]/60 mb-2" />
                    <p className="font-bold text-slate-200">No materials for this session</p>
                    <p>Try switching sessions above or check Tutor Resources.</p>
                  </div>
                ) : (
                  activeSessionMaterials.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        setActiveMaterialViewer({
                          title: item.title,
                          url: item.url,
                          kind: item.kind,
                        })
                      }
                      className="w-full text-left p-3 rounded-xl bg-[#131C31] hover:bg-[#1E293B] border-2 border-[#334155] hover:border-[#F59E0B] transition flex items-start gap-3 group cursor-pointer"
                    >
                      <div className="p-2 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#F59E0B] shrink-0 mt-0.5">
                        {item.kind === 'audio' ? (
                          <Volume2 className="w-4 h-4" />
                        ) : item.kind === 'pptx' ? (
                          <Presentation className="w-4 h-4" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-white group-hover:text-[#F59E0B] truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{item.source}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </aside>
        )}
      </>
    );
  }

  return (
    <div className="relative w-full overflow-x-hidden bg-[#FFFBEB] -m-4 sm:-m-6 px-3 sm:px-6 py-4 sm:py-6 space-y-5 pb-12 font-sans text-[#0D1B3E] min-h-screen">
      {classesLoading && classes.length === 0 && (
        <div className="fixed inset-0 z-40 bg-[#FFFBEB]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] px-6 py-5 flex items-center gap-3">
            <div className="w-5 h-5 rounded-full border-2 border-[#0D1B3E] border-t-transparent animate-spin" />
            <span className="text-sm font-black text-[#0D1B3E]">Loading Live Classes...</span>
          </div>
        </div>
      )}
      <FacultyRoleSwitcherBar />

      {/* Neo-Brutalist Hero Header */}
      <div className="bg-[#FFFDF5] text-[#0D1B3E] rounded-2xl p-4 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] border-2 border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#0D1B3E]/80">
            <ShieldCheck className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span className="truncate">
              Faculty Live Studio • {currentFaculty.name}
            </span>
          </div>
          <h1 className="text-lg sm:text-2xl font-black tracking-tight text-[#0D1B3E]">
            Tutor Live Studio &amp; Academic Calendar
          </h1>
          <p className="text-xs text-[#0D1B3E]/70 font-medium">
            Host live LiveKit classrooms, track scheduled sessions, and review class recordings.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto shrink-0">
          <button
            disabled={!activeLaunchClass}
            onClick={() => {
              if (activeLaunchClass) {
                handleStartClass(activeLaunchClass);
              }
            }}
            className={`${
              activeLaunchClass
                ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] cursor-pointer'
                : 'bg-[#FFFBEB] text-[#0D1B3E]/40 border-2 border-[#0D1B3E]/40 cursor-not-allowed'
            } w-full sm:w-auto justify-center px-3 py-1.5 text-xs sm:px-4 sm:py-2 rounded-xl font-bold shrink-0 inline-flex items-center gap-2 transition-colors`}
          >
            {activeLaunchClass ? (
              <span className="w-2 h-2 rounded-full bg-[#0D1B3E] animate-pulse" />
            ) : (
              <Radio className="w-3.5 h-3.5" />
            )}
            <Video className="w-3.5 h-3.5" />
            <span>
              {activeLaunchClass && activeLaunchClass.status !== 'LIVE_NOW'
                ? 'Start Live Class'
                : 'Join Live Class'}
            </span>
          </button>
        </div>
      </div>

      {/* Main Grid: Dynamic Color-Coded Calendar + Selected Date Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Calendar Card */}
        <div className="lg:col-span-7 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-3 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-[#F59E0B]" />
              <h2 className="text-base sm:text-lg font-black text-[#0D1B3E]">
                {currentCalendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentCalendarMonth(new Date(calYear, calMonth - 1, 1))}
                className="p-1.5 rounded-lg border-2 border-[#0D1B3E] bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#0D1B3E] cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  const now = new Date();
                  setCurrentCalendarMonth(now);
                  setSelectedCalendarDate(toYmd(now));
                }}
                className="px-2.5 py-1 rounded-lg border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7] text-xs font-bold text-[#0D1B3E] cursor-pointer"
              >
                Today
              </button>
              <button
                onClick={() => setCurrentCalendarMonth(new Date(calYear, calMonth + 1, 1))}
                className="p-1.5 rounded-lg border-2 border-[#0D1B3E] bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#0D1B3E] cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3-Item Color Legend */}
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> Live / Upcoming
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400" /> Completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Exam
            </span>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarMonthDays.map((cell) => {
              const isSelected = selectedCalendarDate === cell.dateStr;
              const todayIstStr = toYmd(new Date(nowMs));
              const primaryEv =
                cell.dateStr < todayIstStr
                  ? cell.events.find((e) => e.category === 'COMPLETED') ||
                    cell.events.find((e) => e.category === 'EXAM') ||
                    cell.events[0]
                  : cell.events.find((e) => e.category === 'LIVE_UPCOMING') ||
                    cell.events.find((e) => e.category === 'EXAM') ||
                    cell.events.find((e) => e.category === 'COMPLETED') ||
                    cell.events[0];

              const eventBoxClass = primaryEv
                ? primaryEv.category === 'LIVE_UPCOMING'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100/80'
                  : primaryEv.category === 'COMPLETED'
                  ? 'bg-rose-50 border-rose-200 text-rose-900 hover:bg-rose-100/80'
                  : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100/80'
                : cell.isToday
                ? 'bg-indigo-50/70 border-indigo-300'
                : cell.isCurrentMonth
                ? 'bg-white/90 border-slate-200/80 hover:border-indigo-200'
                : 'bg-slate-50/50 border-slate-100 text-slate-400';

              return (
                <button
                  key={cell.dateStr}
                  onClick={() => setSelectedCalendarDate(cell.dateStr)}
                  className={`min-h-[54px] sm:min-h-[68px] p-1 sm:p-1.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${eventBoxClass} ${
                    isSelected ? 'ring-2 ring-indigo-500 border-indigo-400' : ''
                  }`}
                >
                  <span
                    className={`text-xs font-bold leading-none ${
                      isSelected || cell.isToday
                        ? 'text-indigo-700'
                        : cell.isCurrentMonth
                        ? 'text-slate-800'
                        : 'text-slate-400'
                    }`}
                  >
                    {cell.dayNumber}
                  </span>

                  {primaryEv && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          primaryEv.category === 'LIVE_UPCOMING'
                            ? 'bg-emerald-500'
                            : primaryEv.category === 'COMPLETED'
                            ? 'bg-rose-400'
                            : 'bg-amber-400'
                        }`}
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Schedule Card */}
        <div className="lg:col-span-5 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                Selected Date
              </p>
              <h3 className="text-base font-black text-[#0D1B3E]">
                {new Date(`${selectedCalendarDate}T00:00:00+05:30`).toLocaleDateString('en-IN', {
                  timeZone: IST_TIME_ZONE,
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </h3>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-extrabold">
              {selectedDateEvents.length} {selectedDateEvents.length === 1 ? 'Event' : 'Events'}
            </span>
          </div>

          {selectedDateEvents.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-[#0D1B3E]/40 bg-[#FFFBEB] p-6 text-center space-y-1.5">
              <Sparkles className="w-5 h-5 text-[#F59E0B] mx-auto" />
              <p className="text-sm font-extrabold text-[#0D1B3E]">No sessions scheduled</p>
              <p className="text-xs text-[#0D1B3E]/70 font-medium">
                Select another highlighted date on the calendar to view classes or exams.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {selectedDateEvents.map((ev) => {
                const badgeClass =
                  ev.category === 'LIVE_UPCOMING'
                    ? 'bg-emerald-100 text-[#0D1B3E] border-[#0D1B3E]'
                    : ev.category === 'COMPLETED'
                    ? 'bg-rose-100 text-[#0D1B3E] border-[#0D1B3E]'
                    : 'bg-amber-100 text-[#0D1B3E] border-[#0D1B3E]';
                return (
                  <div
                    key={ev.id}
                    className="rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] p-3.5 space-y-2 shadow-[2px_2px_0px_#0D1B3E]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#0D1B3E] truncate">{ev.title}</p>
                        {(ev.batchName || ev.courseName) && (
                          <p className="text-xs text-[#0D1B3E]/70 font-medium truncate">
                            {[ev.batchName, ev.courseName].filter(Boolean).join(' • ')}
                          </p>
                        )}
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${badgeClass}`}>
                        {ev.category === 'LIVE_UPCOMING'
                          ? 'Live / Upcoming'
                          : ev.category === 'COMPLETED'
                          ? 'Completed'
                          : 'Exam'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D1B3E]/75">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{ev.timeSlot || 'Scheduled'}</span>
                      </span>
                      {ev.liveClass && (() => {
                        const launchState = getLaunchTimingState(ev.liveClass);
                        if (!launchState.canLaunch && ev.category === 'COMPLETED') return null;
                        return launchState.canLaunch ? (
                          <button
                            onClick={() => handleStartClass(ev.liveClass!)}
                            className="w-full sm:w-auto justify-center px-3 py-1.5 text-xs sm:px-4 sm:py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Video className="w-3.5 h-3.5" />
                            {launchState.isLive ? 'Join Live Class' : 'Start Live Class'}
                          </button>
                        ) : (
                          <button
                            disabled
                            className="px-3 py-1.5 text-xs rounded-xl bg-[#FFFBEB] text-[#0D1B3E]/50 border-2 border-[#0D1B3E]/30 font-bold inline-flex items-center gap-1.5 cursor-not-allowed"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            {launchState.hasPermission ? 'Scheduled' : 'View Only'}
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3 sm:p-4 space-y-3 shadow-[3px_3px_0px_#0D1B3E]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap">
            {(['ALL', 'LIVE_NOW', 'TODAY', 'UPCOMING', 'COMPLETED'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border-2 border-[#0D1B3E] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === tab
                    ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                    : 'bg-[#FFFBEB] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                }`}
              >
                {tab === 'ALL'
                  ? 'All Sessions'
                  : tab === 'LIVE_NOW'
                  ? 'Live Now'
                  : tab === 'TODAY'
                  ? 'Today'
                  : tab === 'UPCOMING'
                  ? 'Upcoming'
                  : 'Completed'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
            <div className="relative sm:w-56">
              <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search topic or batch..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/50 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            {(courseOptions.length > 0 || batchOptions.length > 0) && (
              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                {courseOptions.length > 0 && (
                  <select
                    value={selectedCourseFilter}
                    onChange={(e) => setSelectedCourseFilter(e.target.value)}
                    className="w-full sm:w-auto min-w-0 px-2.5 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  >
                    <option value="ALL">All Courses</option>
                    {courseOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                )}

                {batchOptions.length > 0 && (
                  <select
                    value={selectedBatchFilter}
                    onChange={(e) => setSelectedBatchFilter(e.target.value)}
                    className="w-full sm:w-auto min-w-0 px-2.5 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  >
                    <option value="ALL">All Batches</option>
                    {batchOptions.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Session Cards Grid */}
      {filteredClasses.length === 0 ? (
        <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] p-8 text-center space-y-2">
          <Video className="w-8 h-8 text-[#F59E0B] mx-auto" />
          <h3 className="text-sm font-black text-[#0D1B3E]">No matching live classes</h3>
          <p className="text-xs text-[#0D1B3E]/70 font-medium">
            Try clearing your filters or selecting a different status tab.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden md:block bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FFFBEB] border-b-2 border-[#0D1B3E] text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]">
                    <th className="py-3.5 px-4">Session / Topic</th>
                    <th className="py-3.5 px-4">Course &amp; Batch</th>
                    <th className="py-3.5 px-4">Date &amp; Time</th>
                    <th className="py-3.5 px-4">Students</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {paginatedClasses.map((cls) => {
                    const { isCompleted, isLive, isPreStartWindow, hasPermission, canLaunch } = getLaunchTimingState(cls);

                    return (
                      <tr
                        key={cls.id}
                        className={`transition-colors hover:bg-slate-50/80 ${
                          isLive ? 'bg-emerald-50/30' : isPreStartWindow ? 'bg-amber-50/30' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4 max-w-[260px]">
                          <p className="font-bold text-slate-900 truncate" title={cls.topic}>
                            {cls.topic}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 max-w-[220px]">
                          <p className="font-semibold text-slate-700 truncate" title={cls.moduleName}>
                            {cls.moduleName}
                          </p>
                          <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200/80 text-[10px] font-bold text-slate-600 truncate max-w-full">
                            {cls.batchName}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                            <CalendarDays className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <span>{cls.date}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                            <Clock className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                            <span>{cls.timeSlot}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                            <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            {cls.attendeesCount}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {!isCompleted ? (
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 ${
                                isLive
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isPreStartWindow
                                  ? 'bg-amber-200 text-amber-900'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isLive && (
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                              )}
                              {isLive
                                ? 'LIVE NOW'
                                : isPreStartWindow
                                ? 'Starting Soon'
                                : cls.status === 'TODAY'
                                ? 'Today'
                                : 'Upcoming'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-right">
                          {isCompleted ? (
                            <button
                              disabled
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFBEB] text-[#0D1B3E]/40 border-2 border-[#0D1B3E]/30 text-xs font-bold cursor-not-allowed"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Session Ended
                            </button>
                          ) : canLaunch ? (
                            <button
                              onClick={() => handleStartClass(cls)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:px-4 sm:py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold cursor-pointer transition-colors shadow-[2px_2px_0px_#0D1B3E]"
                            >
                              <Video className="w-3.5 h-3.5" />
                              {isLive ? 'Join Live Class' : 'Start Live Class'}
                            </button>
                          ) : (
                            <button
                              disabled
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFBEB] text-[#0D1B3E]/50 border-2 border-[#0D1B3E]/30 text-xs font-bold cursor-not-allowed"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              {hasPermission ? 'Scheduled' : 'View Only'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Compact Cards View */}
          <div className="md:hidden space-y-3">
            {paginatedClasses.map((cls) => {
              const { isCompleted, isLive, isPreStartWindow, hasPermission, canLaunch } = getLaunchTimingState(cls);

              return (
                <div
                  key={cls.id}
                  className={`rounded-2xl border-2 border-[#0D1B3E] p-4 space-y-3 shadow-[3px_3px_0px_#0D1B3E] ${
                    isLive || isPreStartWindow
                      ? 'bg-[#FEF3C7]'
                      : 'bg-[#FFFDF5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 truncate">
                      {cls.batchName}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ${
                        isLive
                          ? 'bg-emerald-100 text-emerald-800'
                          : isCompleted
                          ? 'bg-rose-100 text-rose-800'
                          : isPreStartWindow
                          ? 'bg-amber-200 text-amber-900'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isLive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                      )}
                      {isLive
                        ? 'LIVE NOW'
                        : isCompleted
                        ? 'Completed'
                        : isPreStartWindow
                        ? 'Starting Soon'
                        : cls.status === 'TODAY'
                        ? 'Today'
                        : 'Upcoming'}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 line-clamp-2">
                      {cls.topic}
                    </h3>
                    <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                      {cls.moduleName}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="w-3.5 h-3.5 text-indigo-500" />
                      {cls.date}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-indigo-500" />
                      {cls.timeSlot}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-indigo-500" />
                      {cls.attendeesCount} Students
                    </span>
                  </div>

                  <div className="pt-2 border-t-2 border-[#0D1B3E]/15">
                    {isCompleted ? (
                      <button
                        disabled
                        className="w-full py-1.5 px-3 rounded-xl bg-[#FFFBEB] text-[#0D1B3E]/40 border-2 border-[#0D1B3E]/30 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Session Ended
                      </button>
                    ) : canLaunch ? (
                      <button
                        onClick={() => handleStartClass(cls)}
                        className="w-full py-1.5 px-3 rounded-xl text-xs font-bold text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors bg-[#F59E0B] hover:bg-[#D97706]"
                      >
                        <Video className="w-3.5 h-3.5" />
                        {isLive ? 'Join Live Class' : 'Start Live Class'}
                      </button>
                    ) : (
                      <button
                        disabled
                        className="w-full py-1.5 px-3 rounded-xl bg-[#FFFBEB] text-[#0D1B3E]/50 border-2 border-[#0D1B3E]/30 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        {hasPermission ? 'Scheduled' : 'View Only'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {filteredClasses.length > SESSIONS_PER_PAGE && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] px-4 py-2.5 shadow-[3px_3px_0px_#0D1B3E] text-xs font-bold text-[#0D1B3E]">
              <span>
                Showing {(Math.min(sessionsPage, totalSessionPages) - 1) * SESSIONS_PER_PAGE + 1}–
                {Math.min(Math.min(sessionsPage, totalSessionPages) * SESSIONS_PER_PAGE, filteredClasses.length)} of{' '}
                {filteredClasses.length} sessions
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={sessionsPage <= 1}
                  onClick={() => setSessionsPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] hover:bg-[#FEF3C7] disabled:opacity-45 disabled:cursor-not-allowed font-extrabold cursor-pointer transition-colors"
                >
                  ← Prev
                </button>
                <span className="px-2.5 py-1 rounded-lg bg-[#FEF3C7] border border-[#0D1B3E] font-black">
                  Page {Math.min(sessionsPage, totalSessionPages)} / {totalSessionPages}
                </span>
                <button
                  type="button"
                  disabled={sessionsPage >= totalSessionPages}
                  onClick={() => setSessionsPage((p) => Math.min(totalSessionPages, p + 1))}
                  className="px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-45 disabled:cursor-not-allowed font-extrabold cursor-pointer transition-colors"
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Class Recordings Section */}
      <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 space-y-4 shadow-[3px_3px_0px_#0D1B3E]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
              <Film className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#0D1B3E]">Class Recordings</h2>
              <p className="text-xs text-[#0D1B3E]/70 font-medium">Watch past class recordings and review session materials</p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#FFFBEB] border-2 border-[#0D1B3E] text-xs font-extrabold text-[#0D1B3E] self-start sm:self-auto">
            {filteredRecordings.length} {filteredRecordings.length === 1 ? 'Recording' : 'Recordings'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative sm:w-80">
            <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={recSearch}
              onChange={(e) => {
                setRecSearch(e.target.value);
                setRecPage(1);
              }}
              placeholder="Search by session, topic, or batch..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/50 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
          </div>
          <select
            value={recBatchFilter}
            onChange={(e) => {
              setRecBatchFilter(e.target.value);
              setRecPage(1);
            }}
            className="sm:w-56 px-3 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-extrabold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
          >
            <option value="ALL">All Batches</option>
            {Array.from(
              new Set(
                filteredRecordings
                  .map((r: any) => String(r.batchName || r.batchCode || '').trim())
                  .filter(Boolean),
              ),
            ).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        {recordingsLoading ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading recordings...</div>
        ) : filteredRecordings.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">No recordings available yet.</div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#0D1B3E] text-[11px] font-black uppercase tracking-wider text-[#0D1B3E] bg-[#FFFBEB]">
                    <th className="py-3 px-4">Session</th>
                    <th className="py-3 px-4">Topic</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {(recBatchFilter === 'ALL' ? filteredRecordings : filteredRecordings.filter((r: any) => String(r.batchName || r.batchCode || '').trim() === recBatchFilter)).slice((recPage - 1) * SESSIONS_PER_PAGE, recPage * SESSIONS_PER_PAGE).map((rec, idx) => {
                    const title = rec.title || rec.topic || `Recording #${idx + 1}`;
                    const subtitle = [rec.batchName, rec.courseName].filter(Boolean).join(' • ');
                    const url = rec.recordingUrl || rec.videoUrl || rec.playbackUrl || rec.storageUrl || rec.fileUrl || rec.url || rec.recordingFiles?.[0]?.fileUrl || rec.recordingFiles?.[0]?.cdnUrl || rec.recordingFiles?.[0]?.streamUrl || rec.recordingFiles?.[0]?.signedUrl || rec.recordingFiles?.[0]?.url || rec.recordingFiles?.[0]?.storageUrl || '';
                    const sessionLabel = rec.sessionNumber ? `SESSION ${rec.sessionNumber}` : `SESSION ${idx + 1}`;
                    const dateStr = rec.recordedAt || rec.createdAt || rec.date;
                    const formattedDate = dateStr
                      ? new Date(dateStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
                        ' • ' +
                        new Date(dateStr).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase()
                      : 'Recorded';
                    return (
                      <tr key={rec.id || idx} className="hover:bg-slate-50/60 transition">
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                            {sessionLabel}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">{title}</td>
                        <td className="py-3.5 px-4 text-slate-500">{formattedDate}</td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveRecording({ title, subtitle, url })}
                              disabled={!url}
                              className={`px-3 py-1.5 text-xs sm:px-4 sm:py-2 rounded-xl border-2 border-[#0D1B3E] font-bold inline-flex items-center gap-1.5 transition ${
                                url
                                  ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] cursor-pointer'
                                  : 'bg-[#FFFBEB] text-[#0D1B3E]/45 opacity-60 cursor-not-allowed'
                              }`}
                            >
                              <Video className="w-3.5 h-3.5" />
                              {url ? 'View Recording' : 'No Recording'}
                            </button>
                            <Link
                              href="/tutor/curriculum"
                              className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] font-bold inline-flex items-center gap-1.5 transition"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              View Materials
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {(recBatchFilter === 'ALL' ? filteredRecordings : filteredRecordings.filter((r: any) => String(r.batchName || r.batchCode || '').trim() === recBatchFilter)).slice((recPage - 1) * SESSIONS_PER_PAGE, recPage * SESSIONS_PER_PAGE).map((rec, idx) => {
                const title = rec.title || rec.topic || `Recording #${idx + 1}`;
                const subtitle = [rec.batchName, rec.courseName].filter(Boolean).join(' • ');
                const url = rec.recordingUrl || rec.videoUrl || rec.playbackUrl || rec.storageUrl || rec.fileUrl || rec.url || rec.recordingFiles?.[0]?.fileUrl || rec.recordingFiles?.[0]?.cdnUrl || rec.recordingFiles?.[0]?.streamUrl || rec.recordingFiles?.[0]?.signedUrl || rec.recordingFiles?.[0]?.url || rec.recordingFiles?.[0]?.storageUrl || '';
                const sessionLabel = rec.sessionNumber ? `SESSION ${rec.sessionNumber}` : `SESSION ${idx + 1}`;
                const dateStr = rec.recordedAt || rec.createdAt || rec.date;
                const formattedDate = dateStr
                  ? new Date(dateStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
                    ' • ' +
                    new Date(dateStr).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase()
                  : 'Recorded';
                return (
                  <div key={rec.id || idx} className="rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] shadow-[2px_2px_0px_#0D1B3E] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E] font-extrabold text-[10px]">
                        {sessionLabel}
                      </span>
                      <span className="text-[11px] font-semibold text-[#0D1B3E]/70">{formattedDate}</span>
                    </div>
                    <p className="text-sm font-extrabold text-[#0D1B3E]">{title}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveRecording({ title, subtitle, url })}
                        className="py-2 px-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition"
                      >
                        <Video className="w-3.5 h-3.5 shrink-0" />
                        <span>Recording</span>
                      </button>
                      <Link
                        href="/tutor/curriculum"
                        className="py-2 px-2.5 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition"
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>Materials</span>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {activeRecording && (
        <RecordingPlayerModal
          isOpen={true}
          onClose={() => setActiveRecording(null)}
          title={activeRecording.title}
          subtitle={activeRecording.subtitle}
          videoUrl={activeRecording.url}
        />
      )}
    </div>
  );
}
