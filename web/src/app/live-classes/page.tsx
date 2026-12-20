"use client";

import { fastCache, fastFetch } from '@/lib/fastCache';
import { getTabToken, getTabUser } from '@/lib/tabSession';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import RecordingPlayerModal from '@/components/live/RecordingPlayerModal';
import {
  Video,
  Clock,
  User,
  Users,
  MessageSquare,
  Hand,
  Mic,
  MicOff,
  VideoOff,
  ShieldCheck,
  X,
  Send,
  CheckCircle2,
  Film,
  PhoneOff,
  Smile,
  Monitor,
  BarChart2,
  Lock,
  Volume2,
  Calendar,
  CalendarDays,
  LayoutGrid,
  List,
  Search,
  ChevronLeft,
  ChevronRight,
  Radio,
  Building2,
  Sparkles,
  BookOpen,
  ExternalLink,
} from 'lucide-react';
import type { LiveClass } from '@/mock/liveClasses';
const currentStudent = {
  id: '',
  name: 'Student',
  rollNo: '',
  collegeName: 'AiYpan',
  enrolledCourse: '',
  batchName: '',
};
import RealLiveKitStage from '@/components/live/RealLiveKitStage';
import InteractiveWhiteboard from '@/components/live/InteractiveWhiteboard';
import SharedContentStage from '@/components/live/SharedContentStage';
import { soundNotification } from '@/lib/soundNotification';

const mockParticipants: any[] = [];

export default function LiveClassesPage() {
  const [mounted, setMounted] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeTab, setActiveTab] = useState<'LIVE_NOW' | 'TODAY' | 'UPCOMING' | 'COMPLETED'>('LIVE_NOW');
  const [activeRoom, setActiveRoom] = useState<LiveClass | null>(null);

  // Calendar & Timetable Views State
  const [viewMode, setViewMode] = useState<'CALENDAR' | 'LIST'>('CALENDAR');
  const [currentCalendarMonth, setCurrentCalendarMonth] = useState<Date>(new Date());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [searchQuery, setSearchQuery] = useState('');

  // My Recordings State
  const [recordingsList, setRecordingsList] = useState<any[]>([]);
  const [recordingsLoading, setRecordingsLoading] = useState(false);
  const [recSearch, setRecSearch] = useState('');
  const [recSessionFilter, setRecSessionFilter] = useState<string>('ALL');
  const [activeRecording, setActiveRecording] = useState<{ title: string; subtitle?: string; url: string } | null>(null);

  // Studio Drawer State
  const [rightDrawerTab, setRightDrawerTab] = useState<'CHAT' | 'PEOPLE' | 'POLLS'>('CHAT');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<Array<{ id?: string; sender: string; role: string; text: string; time: string }>>([]);
  const [micOn, setMicOn] = useState<boolean>(false);
  const [videoOn, setVideoOn] = useState<boolean>(false);
  const [handRaised, setHandRaised] = useState(false);
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);
  const [pollVoted, setPollVoted] = useState<number | null>(null);

  // Synchronized Interactive Content & Whiteboard from Tutor
  const [studentContent, setStudentContent] = useState<any>(null);
  const [participantsList, setParticipantsList] = useState<Array<{ id: string; name: string; role: string; regNo?: string; isHost?: boolean }>>([]);

  const [stayTimeSecs, setStayTimeSecs] = useState<number>(0);

  // Active verified Student Profile state (Always ensures real student identity, never Finance Manager / Staff)
  const [activeStudent, setActiveStudent] = useState({
    id: '',
    name: '',
    rollNo: '',
    collegeName: '',
    batchName: '',
  });

  const getEnrolledBatchScope = (userOverride?: any) => {
    try {
      const u = userOverride ?? getTabUser();
      if (u) {
        const ids: string[] = Array.from(
          new Set(
            [
              ...(Array.isArray(u?.enrolledBatchIds) ? u.enrolledBatchIds : []),
              u?.batchId,
            ].filter(Boolean).map(String),
          ),
        );
        const batchName = u?.batchName ? String(u.batchName).trim() : '';
        return { ids, batchName };
      }
    } catch {}
    return { ids: [] as string[], batchName: '' };
  };

  const isItemInEnrolledBatch = (item: any, scope: { ids: string[]; batchName: string }) => {
    if (!item) return false;
    if (scope.ids.length === 0) return true;
    if (item.batchId) return scope.ids.includes(String(item.batchId));
    if (scope.batchName && item.batchName) return String(item.batchName).trim() === scope.batchName;
    return false;
  };

  useEffect(() => {
    let cancelled = false;
    const scope = getEnrolledBatchScope();
    const loadRecordings = async () => {
      // Instant 0ms cache hydration
      let hasCachedRecs = false;
      try {
        const cached = localStorage.getItem('isml_recordings_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            setRecordingsList(parsed.filter((r) => isItemInEnrolledBatch(r, scope)));
            setRecordingsLoading(false);
            hasCachedRecs = true;
          }
        }
      } catch {}

      if (!hasCachedRecs) {
        setRecordingsLoading(true);
      }
      try {
        const token = getTabToken();
        const res = await fetch('/api/portals/recordings', {
          credentials: 'include',
          cache: 'no-store',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (res.ok) {
          const data = await res.json();
          const rawList = Array.isArray(data)
            ? data
            : Array.isArray(data?.recordings)
              ? data.recordings
              : Array.isArray(data?.data)
                ? data.data
                : [];
          const list = rawList.filter((r: any) => isItemInEnrolledBatch(r, scope));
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
    };
  }, []);

  const recordingSessions = useMemo(() => {
    const set = new Set<string>();
    recordingsList.forEach((rec) => {
      const label =
        rec.session ||
        rec.sessionName ||
        rec.sessionLabel ||
        (rec.sessionNumber ? `Session ${rec.sessionNumber}` : '');
      if (label) set.add(String(label));
    });
    return Array.from(set);
  }, [recordingsList]);

  const filteredRecordings = useMemo(() => {
    const q = recSearch.trim().toLowerCase();
    return recordingsList.filter((rec) => {
      const sessionLabel = String(
        rec.session ||
          rec.sessionName ||
          rec.sessionLabel ||
          (rec.sessionNumber ? `Session ${rec.sessionNumber}` : '')
      );
      if (recSessionFilter !== 'ALL' && sessionLabel !== recSessionFilter) {
        return false;
      }
      if (!q) return true;
      const title = String(rec.topic || rec.title || rec.subject || '').toLowerCase();
      const tutor = String(rec.tutorName || rec.tutor || '').toLowerCase();
      return (
        sessionLabel.toLowerCase().includes(q) ||
        title.includes(q) ||
        tutor.includes(q)
      );
    });
  }, [recordingsList, recSearch, recSessionFilter]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const u = getTabUser();
      if (u) {
        if (u.role === 'STUDENT' || (u.rollNo && !u.role?.includes('MANAGER') && !u.role?.includes('ADMIN') && !u.role?.includes('TUTOR'))) {
          setActiveStudent((prev) => ({
            id: u.studentId || u.rollNo || u.id || prev.id,
            name: u.name || u.fullName || prev.name || 'Student',
            rollNo: u.rollNo || u.studentId || prev.rollNo,
            collegeName: u.campusName || u.tenantName || prev.collegeName,
            batchName: prev.batchName || u.batchName || '',
          }));
        }
      }
    } catch { }
  }, []);

  useEffect(() => {
    setMounted(true);
    // Note: Do NOT auto-restore old stale active room from localStorage if tutor ended or isn't in room!
    // Clean stale sessions on mount so student always knocks or waits for tutor approval
    try {
      localStorage.removeItem('isml_student_active_room');
      sessionStorage.removeItem('isml_student_active_room');
      localStorage.removeItem('isml_student_waiting_status');
      sessionStorage.removeItem('isml_student_waiting_status');
      localStorage.removeItem('isml_student_requesting_class');
      sessionStorage.removeItem('isml_student_requesting_class');

      const storedTime = localStorage.getItem('isml_student_stay_time_start') || sessionStorage.getItem('isml_student_stay_time_start');
      if (storedTime) {
        const t = parseInt(storedTime, 10);
        if (!isNaN(t)) {
          const diff = Math.floor((Date.now() - t) / 1000);
          setStayTimeSecs(diff >= 0 ? diff : 0);
        }
      }
    } catch { }
  }, []);

  useEffect(() => {
    if (!activeRoom) return;

    try {
      const stored = localStorage.getItem('isml_student_stay_time_start') || sessionStorage.getItem('isml_student_stay_time_start');
      if (!stored) {
        const now = Date.now().toString();
        localStorage.setItem('isml_student_stay_time_start', now);
        sessionStorage.setItem('isml_student_stay_time_start', now);
      }
    } catch { }

    const timer = setInterval(() => {
      try {
        const stored = localStorage.getItem('isml_student_stay_time_start') || sessionStorage.getItem('isml_student_stay_time_start');
        if (stored) {
          const t = parseInt(stored, 10);
          if (!isNaN(t)) {
            const diff = Math.floor((Date.now() - t) / 1000);
            setStayTimeSecs(diff >= 0 ? diff : 0);
            return;
          }
        }
      } catch { }
      setStayTimeSecs((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [activeRoom]);

  const formatStayTime = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')} Mins`;
  };

  // Prevent accidental page reload (F5 / Ctrl+R / browser reload) while in live class
  useEffect(() => {
    if (!activeRoom) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = 'Live class session in progress. Please use the Leave button to exit.';
      return e.returnValue;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'F5' ||
        ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R'))
      ) {
        e.preventDefault();
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeRoom]);

  const [classesList, setClassesList] = useState<LiveClass[]>([]);
  const [liveClassesLoaded, setLiveClassesLoaded] = useState(false);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  // Waiting Room state for Student
  const [waitingRoomStatus, setWaitingRoomStatus] = useState<'IDLE' | 'WAITING' | 'ADMITTED' | 'DECLINED'>('IDLE');
  const [requestingClass, setRequestingClass] = useState<LiveClass | null>(null);

  // Tutor permission state for student media capabilities
  const [canStudentUnmute, setCanStudentUnmute] = useState(false);
  const [canStudentShareVideo, setCanStudentShareVideo] = useState(false);

  const handleExitRoom = useCallback(() => {
    setActiveRoom(null);
    setWaitingRoomStatus('IDLE');
    setRequestingClass(null);
    setStayTimeSecs(0);
    try {
      localStorage.removeItem('isml_student_active_room');
      localStorage.removeItem('isml_student_waiting_status');
      localStorage.removeItem('isml_student_requesting_class');
      localStorage.removeItem('isml_student_stay_time_start');
      sessionStorage.removeItem('isml_student_active_room');
      sessionStorage.removeItem('isml_student_waiting_status');
      sessionStorage.removeItem('isml_student_requesting_class');
      sessionStorage.removeItem('isml_student_stay_time_start');
    } catch { }
  }, []);

  const handleEnterRoom = useCallback((cls: LiveClass) => {
    setActiveRoom(cls);
    setWaitingRoomStatus('ADMITTED');
    setRequestingClass(cls);
    try {
      const jsonStr = JSON.stringify(cls);
      localStorage.setItem('isml_student_active_room', jsonStr);
      localStorage.setItem('isml_student_waiting_status', 'ADMITTED');
      localStorage.setItem('isml_student_requesting_class', jsonStr);
      sessionStorage.setItem('isml_student_active_room', jsonStr);
      sessionStorage.setItem('isml_student_waiting_status', 'ADMITTED');
      sessionStorage.setItem('isml_student_requesting_class', jsonStr);
    } catch { }
  }, []);

  const handleSetWaiting = useCallback((cls: LiveClass) => {
    setRequestingClass(cls);
    setWaitingRoomStatus('WAITING');
    try {
      const jsonStr = JSON.stringify(cls);
      localStorage.setItem('isml_student_waiting_status', 'WAITING');
      localStorage.setItem('isml_student_requesting_class', jsonStr);
      sessionStorage.setItem('isml_student_waiting_status', 'WAITING');
      sessionStorage.setItem('isml_student_requesting_class', jsonStr);
    } catch { }
  }, []);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const text = chatInput;
    setChatInput('');

    // Broadcast through backend interactive chat API so tutor and other students see it instantly
    if (activeRoom) {
      try {
        const token = getTabToken();
        await fetch(`/api/live-classes/${activeRoom.id}/chat`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            senderId: activeStudent.id,
            senderName: activeStudent.name,
            role: 'student',
            text,
          }),
        });
      } catch { }
    } else {
      setMessages(prev => [...prev, { sender: activeStudent.name, role: 'Student', text, time: '10:44 AM' }]);
    }
  };

  const [floatingEmojis, setFloatingEmojis] = useState<Array<{ id: string; emoji: string; studentName: string; left: number }>>([]);

  const handleToggleHandRaise = async () => {
    const nextState = !handRaised;
    setHandRaised(nextState);
    if (activeRoom) {
      try {
        const token = getTabToken();
        await fetch(`/api/live-classes/${activeRoom.id}/interaction`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            type: 'HAND_RAISE',
            studentId: activeStudent.id,
            studentName: activeStudent.name,
            raised: nextState,
          }),
        });
      } catch { }
    }
  };

  const handleSendReaction = async (emoji: string) => {
    setSelectedEmoji(emoji);
    setTimeout(() => setSelectedEmoji(null), 2000);

    if (activeRoom) {
      try {
        const token = getTabToken();
        await fetch(`/api/live-classes/${activeRoom.id}/interaction`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            type: 'REACTION',
            studentId: activeStudent.id,
            studentName: activeStudent.name,
            emoji,
          }),
        });
      } catch { }
    }
  };

  const openMobileDrawer = (tab: 'CHAT' | 'PEOPLE' | 'POLLS') => {
    setRightDrawerTab(tab);
    setMobileDrawerOpen(true);
  };

  const mapStudentLiveClasses = useCallback((items: any[]): LiveClass[] => {
    const now = Date.now();
    return items.map((item: any) => {
      const startDate = item.scheduledStartTime ? new Date(item.scheduledStartTime) : new Date();
      const endDate = item.scheduledEndTime
        ? new Date(item.scheduledEndTime)
        : new Date(startDate.getTime() + (item.durationMinutes || 60) * 60000);

      const formatTime = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const formatDate = (d: Date) => d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

      const formattedTimeSlot = item.scheduledStartTime
        ? `${formatTime(startDate)} – ${formatTime(endDate)}`
        : item.timeSlot || `${formatTime(startDate)} – ${formatTime(endDate)}`;
      const formattedDate = formatDate(startDate);

      const isBroadcasting = item.status === 'LIVE' || item.isBroadcastingNow === true;
      const isEnded = item.status === 'ENDED' || item.status === 'COMPLETED' || (!isBroadcasting && endDate.getTime() < now);
      const isWithinWindow = now >= startDate.getTime() - 10 * 60 * 1000 && now <= endDate.getTime();
      const isLive = !isEnded && (isBroadcasting || isWithinWindow);
      const isToday = startDate.toDateString() === new Date(now).toDateString();

      let computedStatus: LiveClass['status'] = 'UPCOMING';
      if (isLive) computedStatus = 'LIVE_NOW';
      else if (isEnded) computedStatus = 'COMPLETED';
      else if (isToday) computedStatus = 'TODAY';
      else computedStatus = 'UPCOMING';

      return {
        id: item.id,
        topic: item.title || 'Live Interactive Class',
        tutorName: item.tutorName || 'Joy JK',
        tutorAvatar: '',
        tutorTitle: 'Lead Certified Faculty',
        status: computedStatus,
        date: formattedDate,
        timeSlot: formattedTimeSlot,
        durationMins: item.durationMinutes || 90,
        batchId: item.batchId || null,
        batchCode: item.batchCode || 'BAT-01',
        batchName: item.batchName || 'Evening Batch',
        moduleName: item.courseName || 'Sample Course',
        roomToken: item.roomName || item.id,
        attendeesCount: item.enrolledStudentsCount || 10,
        recordingAvailable: isEnded,
        scheduledStartTime: item.scheduledStartTime || startDate.toISOString(),
        scheduledEndTime: item.scheduledEndTime || endDate.toISOString(),
      } as LiveClass;
    });
  }, []);

  useEffect(() => {
    const url = '/api/live-classes';
    let isCancelled = false;

    const refreshLiveAndCalendar = async (bypassCache = false) => {
      if (bypassCache) {
        fastCache.clear('/api/live-classes');
        fastCache.clear('/api/portals/calendar');
        fastCache.clear('/api/portals/attendance');
        fastCache.clear('/api/portals/retail-status');
        try {
          sessionStorage.removeItem('isml_student_live_classes_cache');
          localStorage.removeItem('isml_student_live_classes_cache');
        } catch {}
      }
      const token = getTabToken();
      const fetchOpts: RequestInit = {
        cache: 'no-store',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      };
      let latestScope = getEnrolledBatchScope();

      const [retailRes, liveRes, calRes, attRes] = await Promise.allSettled([
        fetch('/api/portals/retail-status', fetchOpts).then((r) => (r.ok ? r.json() : null)),
        fetch(url, fetchOpts).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/portals/calendar', fetchOpts).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/portals/attendance', fetchOpts).then((r) => (r.ok ? r.json() : null)),
      ]);

      if (isCancelled) return;

      if (retailRes.status === 'fulfilled' && retailRes.value) {
        const retailData = retailRes.value?.data || retailRes.value;
        const retailBatches: any[] = [];
        if (Array.isArray(retailData?.enrolledBatches)) {
          retailBatches.push(...retailData.enrolledBatches);
        }
        if (
          retailData?.enrolledBatch?.id &&
          !retailBatches.some((b) => String(b?.id) === String(retailData.enrolledBatch.id))
        ) {
          retailBatches.push(retailData.enrolledBatch);
        }

        if (retailBatches.length > 0) {
          const primaryBatch = retailData?.enrolledBatch?.id ? retailData.enrolledBatch : retailBatches[0];
          const resolvedIds = Array.from(
            new Set([
              ...latestScope.ids,
              ...retailBatches.map((b) => b?.id).filter(Boolean).map(String),
            ]),
          );
          const resolvedBatchName = String(primaryBatch?.name || latestScope.batchName || '').trim();
          latestScope = {
            ids: resolvedIds,
            batchName: resolvedBatchName,
          };

          const displayBatchName = primaryBatch?.name
            ? primaryBatch.code
              ? `${primaryBatch.name} (${primaryBatch.code})`
              : String(primaryBatch.name)
            : resolvedBatchName;

          if (displayBatchName) {
            setActiveStudent((prev) => ({
              ...prev,
              batchName: displayBatchName,
            }));
          }

          try {
            const tabUser = getTabUser();
            if (tabUser) {
              const existingIds = Array.isArray(tabUser.enrolledBatchIds)
                ? tabUser.enrolledBatchIds.map(String)
                : [];
              const missingIds = resolvedIds.some((id) => !existingIds.includes(id));
              if (
                missingIds ||
                (!tabUser.batchId && primaryBatch?.id) ||
                (!tabUser.batchName && resolvedBatchName)
              ) {
                const updatedUser = {
                  ...tabUser,
                  batchId: tabUser.batchId || primaryBatch?.id,
                  batchName: tabUser.batchName || resolvedBatchName,
                  batchCode: tabUser.batchCode || primaryBatch?.code,
                  enrolledBatchIds: Array.from(new Set([...existingIds, ...resolvedIds])),
                };
                const serialized = JSON.stringify(updatedUser);
                sessionStorage.setItem('isml_user', serialized);
                localStorage.setItem('isml_user', serialized);
              }
            }
          } catch {}
        }
      }

      if (liveRes.status === 'fulfilled' && liveRes.value) {
        const json = liveRes.value;
        const rawLive = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : null;
        if (rawLive) {
          const scoped = rawLive.filter((c: any) => isItemInEnrolledBatch(c, latestScope));
          fastCache.set(url, { ...(Array.isArray(json) ? {} : json), data: scoped });
          try {
            const serialized = JSON.stringify(scoped);
            sessionStorage.setItem('isml_student_live_classes_cache', serialized);
            localStorage.setItem('isml_student_live_classes_cache', serialized);
          } catch {}
          const mapped = mapStudentLiveClasses(scoped);
          if (mapped.length > 0 && mapped[0].batchName) {
            setActiveStudent((prev) => ({
              ...prev,
              batchName: prev.batchName || `${mapped[0].batchName} (${mapped[0].batchCode || 'BAT-01'})`,
            }));
          }
          setClassesList(mapped);
          setLiveClassesLoaded(true);
          setNowMs(Date.now());
        }
      }

      if (calRes.status === 'fulfilled' && calRes.value) {
        const json = calRes.value;
        fastCache.set('/api/portals/calendar', json);
        const list = json.events || json.data || json.items || (Array.isArray(json) ? json : []);
        if (Array.isArray(list)) {
          setCalendarEvents(list.filter((ev: any) => isItemInEnrolledBatch(ev, latestScope)));
        }
      }

      if (attRes.status === 'fulfilled' && attRes.value) {
        const json = attRes.value;
        const list = json.records || json.attendance || json.data || json.items || (Array.isArray(json) ? json : []);
        if (Array.isArray(list)) setAttendanceRecords(list);
      }
    };

    void refreshLiveAndCalendar(true);

    const handleRealtime = (e: any) => {
      const type = e?.detail?.type;
      if (
        type === 'BATCH_UPDATED' ||
        type === 'BATCHES_UPDATED' ||
        type === 'LIVE_CLASS_UPDATED' ||
        type === 'LIVE_CLASSES_UPDATED' ||
        type === 'LIVE_CLASS_ENDED' ||
        type === 'LIVE_CLASS_DELETED' ||
        type === 'LIVE_CLASSES_CLEARED' ||
        type === 'PORTAL_UPDATE' ||
        type === 'APPROVAL_REVIEWED' ||
        type === 'FACULTY_ASSIGNED'
      ) {
        void refreshLiveAndCalendar(true);
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);

    return () => {
      isCancelled = true;
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, [mapStudentLiveClasses]);

  // Poll waiting room status if student is in WAITING state
  useEffect(() => {
    if (waitingRoomStatus !== 'WAITING' || !requestingClass) return;

    const studentId = activeStudent.rollNo || activeStudent.id || 'AMER-COL-STD-23';

    const interval = setInterval(async () => {
      try {
        const token = getTabToken();
        const res = await fetch(`/api/live-classes/${requestingClass.id}/join-status?studentId=${encodeURIComponent(studentId)}`, {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        const json = await res.json();
        if (json.data?.status === 'APPROVED') {
          handleEnterRoom(requestingClass);
          clearInterval(interval);
        } else if (json.data?.status === 'REJECTED') {
          handleExitRoom();
          setWaitingRoomStatus('DECLINED');
          clearInterval(interval);
        }
      } catch { }
    }, 500);

    return () => clearInterval(interval);
  }, [waitingRoomStatus, requestingClass, activeStudent, handleEnterRoom, handleExitRoom]);

  // Real-time Interactive Sync: Content, Whiteboard, Chat & Attendance Ping
  useEffect(() => {
    if (!activeRoom) return;
    const classId = activeRoom.id;

    // 1. Initial fetch of interactive state from backend
    const initToken = getTabToken();
    fetch(`/api/live-classes/${classId}/interactive-state`, {
      credentials: 'include',
      headers: initToken ? { Authorization: `Bearer ${initToken}` } : undefined,
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.data) {
          if (res.data.sharedContent && res.data.sharedContent.type !== 'NONE') {
            setStudentContent(res.data.sharedContent);
          }
          if (res.data.permissions) {
            setCanStudentUnmute(Boolean(res.data.permissions.allowStudentMic));
            setCanStudentShareVideo(Boolean(res.data.permissions.allowStudentVideo));
            if (!res.data.permissions.allowStudentMic) setMicOn(false);
            if (!res.data.permissions.allowStudentVideo) setVideoOn(false);
          }
          if (res.data.messages && Array.isArray(res.data.messages)) {
            setMessages(
              res.data.messages.map((m: any) => ({
                id: m.id,
                sender: m.senderName || m.sender,
                role: m.role === 'teacher' ? 'Faculty Instructor' : 'Student',
                text: m.text,
                time: m.time,
              }))
            );
          }
          if (res.data.attendance && Array.isArray(res.data.attendance)) {
            const tutorEntry = {
              id: 'tutor_host',
              name: activeRoom.tutorName || 'Course Instructor',
              role: 'Host Instructor',
              regNo: 'FACULTY-LEAD',
              isHost: true,
            };
            const studentEntries = res.data.attendance.map((s: any) => {
              // Sanitize any stale staff/finance names to active student name
              const isStaffName = /finance|admin|manager|staff/i.test(s.studentName || '') || /finance|admin/i.test(s.studentId || '');
              return {
                id: isStaffName ? activeStudent.id : s.studentId,
                name: isStaffName ? activeStudent.name : s.studentName,
                role: 'Enrolled Learner',
                regNo: isStaffName ? activeStudent.rollNo : (s.regNo || activeStudent.rollNo),
                isHost: false,
              };
            });
            setParticipantsList([tutorEntry, ...studentEntries]);
          } else {
            setParticipantsList([
              {
                id: 'tutor_host',
                name: activeRoom.tutorName || 'Course Instructor',
                role: 'Host Instructor',
                regNo: 'FACULTY-LEAD',
                isHost: true,
              },
              {
                id: activeStudent.id,
                name: activeStudent.name,
                role: 'Enrolled Learner',
                regNo: activeStudent.rollNo,
                isHost: false,
              },
            ]);
          }
        }
      })
      .catch(() => { });

    // 2. Attendance Ping: Auto records verified student attendance in DB every 30 seconds
    const studentId = activeStudent.id;
    const studentName = activeStudent.name;
    const regNo = activeStudent.rollNo;

    const attendanceTimer = setInterval(() => {
      const pingToken = getTabToken();
      fetch(`/api/live-classes/${classId}/attendance-ping`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(pingToken ? { Authorization: `Bearer ${pingToken}` } : {}),
        },
        body: JSON.stringify({
          studentId,
          studentName,
          regNo,
        }),
      }).catch(() => { });
    }, 30000);

    // Initial ping on entry
    fetch(`/api/live-classes/${classId}/attendance-ping`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(initToken ? { Authorization: `Bearer ${initToken}` } : {}),
      },
      body: JSON.stringify({
        studentId,
        studentName,
        regNo,
      }),
    }).catch(() => { });

    // 3. Listen for Realtime Tutor Broadcasts: Shared Content & Chat Messages
    const handleRealtime = (e: any) => {
      const detail = e?.detail;
      if (detail?.payload?.classId !== classId) return;

      if (detail?.type === 'CLASSROOM_CONTENT_SHARED') {
        const c = detail?.payload?.content;
        if (c?.type === 'NONE') {
          setStudentContent(null);
        } else {
          setStudentContent(c);
        }
      }

      if (detail?.type === 'CLASSROOM_PERMISSIONS_UPDATED') {
        const perms = detail?.payload?.permissions;
        if (perms) {
          setCanStudentUnmute(Boolean(perms.allowStudentMic));
          setCanStudentShareVideo(Boolean(perms.allowStudentVideo));
          if (!perms.allowStudentMic) {
            setMicOn(false);
            soundNotification.playNoticeTone();
          }
          if (!perms.allowStudentVideo) {
            setVideoOn(false);
          }
        }
      }

      if (detail?.type === 'CLASSROOM_CHAT_MESSAGE') {
        const m = detail.payload.message;
        setMessages((prev) => {
          if (m?.id && prev.some((existing) => existing.id === m.id)) {
            return prev;
          }
          // Play pleasant incoming chat message notification sound
          soundNotification.playMessagePop();

          return [
            ...prev,
            {
              id: m.id,
              sender: m.senderName,
              role: m.role === 'teacher' ? 'Faculty Instructor' : 'Student',
              text: m.text,
              time: m.time,
            },
          ];
        });
      }

      if (detail?.type === 'CLASSROOM_INTERACTION') {
        const inter = detail.payload?.interaction;
        if (inter?.type === 'REACTION' && inter.emoji) {
          const emojiId = inter.id || `em_${Date.now()}_${Math.random()}`;
          const leftPercent = 25 + Math.floor(Math.random() * 50);
          setFloatingEmojis((prev) => {
            if (prev.some((e) => e.id === emojiId)) return prev;
            return [...prev, { id: emojiId, emoji: inter.emoji, studentName: inter.studentName, left: leftPercent }];
          });
          setTimeout(() => {
            setFloatingEmojis((prev) => prev.filter((e) => e.id !== emojiId));
          }, 2500);
        }
      }

      if (detail?.type === 'CLASSROOM_ATTENDANCE_UPDATE') {
        const attList = detail.payload?.attendance;
        if (Array.isArray(attList)) {
          const tutorEntry = {
            id: 'tutor_host',
            name: activeRoom.tutorName || 'Course Instructor',
            role: 'Host Instructor',
            regNo: 'FACULTY-LEAD',
            isHost: true,
          };
          const studentEntries = attList.map((s: any) => {
            const isStaffName = /finance|admin|manager|staff/i.test(s.studentName || '') || /finance|admin/i.test(s.studentId || '');
            return {
              id: isStaffName ? activeStudent.id : s.studentId,
              name: isStaffName ? activeStudent.name : s.studentName,
              role: 'Enrolled Learner',
              regNo: isStaffName ? activeStudent.rollNo : (s.regNo || activeStudent.rollNo),
              isHost: false,
            };
          });
          setParticipantsList([tutorEntry, ...studentEntries]);
        }
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);

    return () => {
      clearInterval(attendanceTimer);
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, [activeRoom]);

  // Real-time Event Listener & Polling: If tutor ends session, automatically kick out student!
  useEffect(() => {
    if (!activeRoom) return;
    const currentActiveRoomId = (activeRoom as any).id;
    if (!currentActiveRoomId) return;

    // SSE Realtime Event Listener (Instant Webhook/SSE - Zero need to poll or reload)
    const handleClassEnded = (e: any) => {
      if (e?.detail?.type === 'LIVE_CLASS_ENDED') {
        const endedId = e?.detail?.payload?.classId;
        if (!endedId || endedId === currentActiveRoomId) {
          handleExitRoom();
        }
      }
    };

    // Auto-Kick & End Class Timer: When scheduledEndTime passes, automatically end session!
    const endMs = (activeRoom as any).scheduledEndTime
      ? new Date((activeRoom as any).scheduledEndTime).getTime()
      : (activeRoom as any).timeSlot
        ? 0
        : 0;

    let autoEndTimer: NodeJS.Timeout | null = null;
    if (endMs && endMs > Date.now()) {
      autoEndTimer = setTimeout(() => {
        handleExitRoom();
        alert('This scheduled live class session has reached its end time (10:04 AM) and is now closed.');
      }, endMs - Date.now());
    } else if (endMs && endMs <= Date.now()) {
      handleExitRoom();
    }

    window.addEventListener('isml-realtime-event', handleClassEnded);

    return () => {
      if (autoEndTimer) clearTimeout(autoEndTimer);
      window.removeEventListener('isml-realtime-event', handleClassEnded);
    };
  }, [activeRoom, handleExitRoom]);

  const handleStudentJoinClick = async (item: LiveClass) => {
    // If class is already ENDED / COMPLETED, block join directly!
    if (item.status === 'COMPLETED') {
      alert('This live class session has already ended. Please view the recording in the VOD library.');
      return;
    }

    handleSetWaiting(item);

    const studentId = activeStudent.rollNo || activeStudent.id || 'AMER-COL-STD-23';
    const studentName = activeStudent.name || 'Muthu Pandian';
    const regNo = activeStudent.rollNo || 'AMER-COL-STD-23';

    try {
      const token = getTabToken();
      const res = await fetch(`/api/live-classes/${item.id}/request-join`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          studentId,
          studentName,
          regNo,
        }),
      });
      const data = await res.json();
      if (data.status === 'ended' || data.error === 'ENDED') {
        handleExitRoom();
        alert('This session has already ended by the host tutor.');
      }
    } catch { }
  };
  const handleCancelJoinRequest = async () => {
    if (!requestingClass) {
      setWaitingRoomStatus('IDLE');
      return;
    }

    const studentId = activeStudent.rollNo || activeStudent.id || 'AMER-COL-STD-23';
    const studentName = activeStudent.name || 'Muthu Pandian';

    const classId = requestingClass.id;
    setWaitingRoomStatus('IDLE');
    setRequestingClass(null);

    try {
      const token = getTabToken();
      await fetch(`/api/live-classes/${classId}/cancel-join`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ studentId, studentName }),
      });
    } catch { }
  };

  const filteredClasses = classesList.filter((c: any) => c.status === activeTab || (activeTab === "TODAY" && c.status === "SCHEDULED"));

  // Calendar Helpers & Computations
  const monthName = currentCalendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const handlePrevMonth = () => {
    setCurrentCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };
  const handleNextMonth = () => {
    setCurrentCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const toLocalDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const toYmd = (val: string | Date | undefined | null): string => {
    if (!val) return '';
    if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
      return val.trim();
    }
    const d = val instanceof Date ? val : new Date(val);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const todayYmd = toYmd(new Date(nowMs));

  const getClassWindowMs = (cls: LiveClass) => {
    const raw = cls as any;
    const startRaw = raw.scheduledStartTime || raw.scheduledAt || raw.startTime;
    const endRaw = raw.scheduledEndTime || raw.endTime;
    const startMs = startRaw ? new Date(startRaw).getTime() : NaN;
    const endMs = endRaw
      ? new Date(endRaw).getTime()
      : !Number.isNaN(startMs)
      ? startMs + 60 * 60 * 1000
      : NaN;
    return { startMs, endMs };
  };

  type UnifiedCalendarEvent = {
    id: string;
    title: string;
    subtitle: string;
    timeSlot: string;
    dateYmd: string;
    category: 'LIVE_UPCOMING' | 'COMPLETED' | 'EXAM' | 'ACADEMIC' | 'ATTENDANCE';
    status?: string;
    liveClass?: LiveClass;
  };

  const eventsByDate: Record<string, UnifiedCalendarEvent[]> = {};
  const pushEvent = (ymd: string, ev: UnifiedCalendarEvent) => {
    if (!ymd) return;
    if (!eventsByDate[ymd]) eventsByDate[ymd] = [];
    eventsByDate[ymd].push(ev);
  };

  const isClassJoinableNow = (cls: LiveClass): boolean => {
    const rawStatus = String(cls.status || '').toUpperCase();
    if (rawStatus === 'CANCELLED') return false;
    const { startMs, endMs } = getClassWindowMs(cls);
    const hasEnd = !Number.isNaN(endMs);
    if (hasEnd && nowMs > endMs) return false;
    if (!Number.isNaN(startMs) && hasEnd && nowMs >= startMs - 10 * 60 * 1000 && nowMs <= endMs) {
      return true;
    }
    if (rawStatus === 'COMPLETED' || rawStatus === 'ENDED') return false;
    if (rawStatus === 'LIVE_NOW' || rawStatus === 'LIVE') return true;
    return false;
  };

  const getDisabledJoinLabel = (cls: LiveClass): string => {
    const { startMs, endMs } = getClassWindowMs(cls);
    if (!Number.isNaN(endMs) && nowMs > endMs) return 'Ended';
    if (!Number.isNaN(startMs) && nowMs < startMs - 10 * 60 * 1000) return 'Starts Soon';
    return 'Join Now';
  };

  const classIds = new Set<string>();
  classesList.forEach((cls) => {
    if (cls.id) classIds.add(String(cls.id));
    const ymd = toYmd((cls as any).scheduledStartTime || (cls as any).scheduledAt || (cls as any).startTime || cls.date || (cls as any).createdAt);
    const rawStatus = String(cls.status || '').toUpperCase();
    const { endMs } = getClassWindowMs(cls);
    const isPastDate = Boolean(ymd && ymd < todayYmd);
    const isLiveStatus = rawStatus === 'LIVE_NOW' || rawStatus === 'LIVE';
    const isCompleted =
      rawStatus === 'COMPLETED' ||
      rawStatus === 'ENDED' ||
      (!isLiveStatus && ((!Number.isNaN(endMs) && nowMs > endMs) || isPastDate));
    const isJoinableWindow = !isCompleted && (isLiveStatus || isClassJoinableNow(cls));
    pushEvent(ymd, {
      id: `cls-${cls.id}`,
      title: cls.topic || 'Live Class',
      subtitle: `${cls.moduleName || 'Course'} • ${cls.tutorName || 'Faculty'}`,
      timeSlot: cls.timeSlot || '',
      dateYmd: ymd,
      category: isCompleted ? 'COMPLETED' : 'LIVE_UPCOMING',
      status: isJoinableWindow ? 'LIVE_NOW' : cls.status,
      liveClass: cls,
    });
  });

  calendarEvents.forEach((ev, idx) => {
    const ymd = toYmd(ev.scheduledStartTime || ev.scheduledAt || ev.startTime || ev.date || ev.startDate || ev.createdAt);
    const rawType = String(ev.type || ev.category || ev.eventType || '').toUpperCase();
    const isClassItem = rawType === 'CLASS' || rawType === 'LIVE_CLASS' || rawType.includes('LIVE_CLASS');
    const refClassId = String(ev.liveClassId || ev.classId || ev.id || '');
    if (isClassItem && ((refClassId && classIds.has(refClassId)) || liveClassesLoaded)) return;

    const isExam =
      rawType.includes('EXAM') ||
      rawType.includes('TEST') ||
      rawType.includes('QUIZ') ||
      rawType.includes('VIVA') ||
      rawType.includes('ASSESSMENT');
    const rawStatus = String(ev.status || '').toUpperCase();
    const endRaw = ev.scheduledEndTime || ev.endTime;
    const endMs = endRaw ? new Date(endRaw).getTime() : NaN;
    const isPastDate = Boolean(ymd && ymd < todayYmd);
    const isFutureOrToday = Boolean(ymd && ymd >= todayYmd);
    const isLiveStatus = rawStatus === 'LIVE' || rawStatus === 'LIVE_NOW';
    const isEndedStatus = rawStatus === 'ENDED' || rawStatus === 'COMPLETED' || rawStatus === 'CANCELLED';
    const isUpcomingStatus =
      rawStatus === 'SCHEDULED' || rawStatus === 'UPCOMING' || rawStatus === 'TODAY' || rawStatus === 'ACTIVE';
    const isCompleted =
      isEndedStatus || (!isLiveStatus && ((!Number.isNaN(endMs) && nowMs > endMs) || isPastDate));

    const category: UnifiedCalendarEvent['category'] = isExam
      ? 'EXAM'
      : isCompleted
      ? 'COMPLETED'
      : isClassItem || isLiveStatus || isUpcomingStatus || isFutureOrToday
      ? 'LIVE_UPCOMING'
      : 'ACADEMIC';

    pushEvent(ymd, {
      id: `cal-${ev.id || idx}`,
      title: ev.title || ev.name || ev.topic || 'Academic Event',
      subtitle: ev.description || ev.courseName || ev.batchName || ev.type || 'Academic Event',
      timeSlot: ev.timeSlot || ev.time || '',
      dateYmd: ymd,
      category,
      status: ev.status,
    });
  });

  attendanceRecords.forEach((rec, idx) => {
    const refClassId = rec.classId || rec.liveClassId;
    if (refClassId && liveClassesLoaded && !classIds.has(String(refClassId))) return;
    const ymd = toYmd(rec.scheduledStartTime || rec.scheduledAt || rec.startTime || rec.date || rec.createdAt);
    const attStatus = String(rec.status || 'PRESENT').toUpperCase();
    pushEvent(ymd, {
      id: `att-${rec.id || idx}`,
      title: rec.sessionTitle || rec.topic || rec.courseName || 'Attendance Logged',
      subtitle: `Attendance: ${attStatus}`,
      timeSlot: rec.timeSlot || '',
      dateYmd: ymd,
      category: 'ATTENDANCE',
      status: attStatus,
    });
  });

  const upcomingAndLiveClasses = classesList.filter(
    (c) => c.status === 'LIVE_NOW' || c.status === 'TODAY' || c.status === 'UPCOMING'
  );
  const liveNowClass = classesList.find(isClassJoinableNow) || null;

  // Calendar Month Matrix Generation (Weeks x 7 Days)
  const calYear = currentCalendarMonth.getFullYear();
  const calMonth = currentCalendarMonth.getMonth();
  const firstDayIndex = new Date(calYear, calMonth, 1).getDay();
  const daysInCurrentMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(calYear, calMonth, 0).getDate();

  const calendarMonthDays: Array<{
    date: Date;
    dateStr: string;
    dayNumber: number;
    isCurrentMonth: boolean;
    isToday: boolean;
    events: UnifiedCalendarEvent[];
  }> = [];

  for (let i = firstDayIndex - 1; i >= 0; i--) {
    const dayNum = daysInPrevMonth - i;
    const d = new Date(calYear, calMonth - 1, dayNum);
    const dateStr = toYmd(d);
    calendarMonthDays.push({
      date: d,
      dateStr,
      dayNumber: dayNum,
      isCurrentMonth: false,
      isToday: dateStr === todayYmd,
      events: eventsByDate[dateStr] || [],
    });
  }

  for (let dayNum = 1; dayNum <= daysInCurrentMonth; dayNum++) {
    const d = new Date(calYear, calMonth, dayNum);
    const dateStr = toYmd(d);
    calendarMonthDays.push({
      date: d,
      dateStr,
      dayNumber: dayNum,
      isCurrentMonth: true,
      isToday: dateStr === todayYmd,
      events: eventsByDate[dateStr] || [],
    });
  }

  const remainingCells = 7 - (calendarMonthDays.length % 7);
  if (remainingCells < 7) {
    for (let dayNum = 1; dayNum <= remainingCells; dayNum++) {
      const d = new Date(calYear, calMonth + 1, dayNum);
      const dateStr = toYmd(d);
      calendarMonthDays.push({
        date: d,
        dateStr,
        dayNumber: dayNum,
        isCurrentMonth: false,
        isToday: dateStr === todayYmd,
        events: eventsByDate[dateStr] || [],
      });
    }
  }

  // Prevent SSR hydration mismatch before browser mounted
  if (!mounted) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-500 dark:text-slate-400">
        <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // If student is inside active live class room, render ONLY the full-screen classroom view!
  // This eliminates any underlying dashboard flash during reload.
  if (activeRoom) {
    return (
      <div className="fixed inset-0 bg-[#121212] z-50 flex flex-col font-sans text-white overflow-hidden">
        {/* Top Header Bar */}
        <div className="h-14 bg-[#1E1E1E] border-b border-white/10 px-3 sm:px-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 truncate">
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-600/30 text-rose-400 border border-rose-500/40 text-[10px] sm:text-xs font-extrabold animate-pulse shrink-0">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span>REC</span>
            </div>
            <h2 className="text-xs sm:text-sm font-bold text-white truncate max-w-[180px] sm:max-w-xl">
              {activeRoom.topic}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden md:flex items-center gap-1.5 text-xs font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-3 py-1 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Stay Time: {formatStayTime(stayTimeSecs)} (Attendance Tracked)</span>
            </span>

            <button
              onClick={handleExitRoom}
              className="p-1.5 rounded-full bg-white dark:bg-[#131C31]/10 hover:bg-white/20 text-slate-300 hover:text-white"
              title="Exit Class"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Content Area (LiveKit WebRTC Classroom + Synchronized Content/Whiteboard) */}
        <div className="flex-1 flex overflow-hidden relative">
          {/* Left Studio Stage View with Real LiveKit Media Feeds or Synchronized Whiteboard/Content */}
          <div className="flex-1 bg-[#121212] p-2 sm:p-4 flex flex-col justify-between relative overflow-hidden w-full">
            {/* Floating Animated Emojis Streamed from Classmates */}
            <div className="absolute inset-0 pointer-events-none z-40 overflow-hidden">
              {floatingEmojis.map((item) => (
                <div
                  key={item.id}
                  style={{ left: `${item.left}%` }}
                  className="absolute bottom-16 flex flex-col items-center animate-float-fade"
                >
                  <span className="text-3xl filter drop-shadow-lg">{item.emoji}</span>
                  <span className="text-[10px] font-bold text-white/90 bg-black/60 px-1.5 py-0.2 rounded-full whitespace-nowrap mt-0.5">
                    {item.studentName}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex-1 relative rounded-2xl overflow-hidden bg-[#1E1E1E] border border-white/10 flex flex-col">
              {studentContent && studentContent.type === 'WHITEBOARD' ? (
                <InteractiveWhiteboard
                  classId={activeRoom.id}
                  isHost={false}
                />
              ) : studentContent && studentContent.type !== 'NONE' ? (
                <SharedContentStage
                  content={studentContent}
                  isHost={false}
                  classId={activeRoom.id}
                />
              ) : (
                <RealLiveKitStage
                  classId={activeRoom.id}
                  identity={activeStudent.name.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'student_learner'}
                  name={activeStudent.name}
                  role="student"
                  onDisconnect={handleExitRoom}
                  hideControls={true}
                  externalMicOn={micOn}
                  externalVideoOn={videoOn}
                  canUnmute={canStudentUnmute}
                  canShareVideo={canStudentShareVideo}
                  admittedLearners={participantsList.filter((p) => !p.isHost)}
                />
              )}
            </div>

            {/* 🎛 FLOATING GOOGLE MEET CONTROL DOCK BAR */}
            <div className="mt-2 p-2 bg-[#1E1E1E] rounded-2xl border border-white/10 flex items-center justify-between max-w-3xl mx-auto w-full shadow-2xl z-20">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    if (!canStudentUnmute && !micOn) {
                      soundNotification.playNoticeTone();
                      alert('🔒 Microphone is locked by the Lead Tutor. Please raise your hand if you want to speak.');
                      return;
                    }
                    setMicOn(!micOn);
                  }}
                  className={`p-2.5 sm:p-3 rounded-full border transition-all cursor-pointer relative ${micOn
                    ? 'bg-emerald-600 border-emerald-500 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/30'
                    : !canStudentUnmute
                      ? 'bg-slate-800/80 border-slate-700/60 text-slate-500 dark:text-slate-400 hover:text-slate-400'
                      : 'bg-rose-600/20 border-rose-500/40 text-rose-400 hover:bg-rose-600/30'
                    }`}
                  title={
                    !canStudentUnmute
                      ? 'Microphone locked by Lead Tutor (Click to request)'
                      : micOn
                        ? 'Mute Microphone'
                        : 'Unmute Microphone'
                  }
                >
                  {micOn ? <Mic className="w-4 h-4 sm:w-5 sm:h-5" /> : <MicOff className="w-4 h-4 sm:w-5 sm:h-5" />}
                  {!canStudentUnmute && (
                    <span className="absolute -top-1 -right-1 bg-amber-500 text-slate-950 p-0.5 rounded-full ring-2 ring-[#1E1E1E]">
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  )}
                </button>

                <button
                  onClick={() => {
                    if (!canStudentShareVideo && !videoOn) {
                      soundNotification.playNoticeTone();
                      alert('🔒 Camera access is locked by the Lead Tutor.');
                      return;
                    }
                    setVideoOn(!videoOn);
                  }}
                  className={`p-2.5 sm:p-3 rounded-full border transition-all cursor-pointer relative ${videoOn
                    ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-600/30 ring-2 ring-blue-400/30'
                    : !canStudentShareVideo
                      ? 'bg-slate-800/80 border-slate-700/60 text-slate-500 dark:text-slate-400 hover:text-slate-400'
                      : 'bg-slate-800 border-white/10 text-slate-400 hover:text-slate-300'
                    }`}
                  title={
                    !canStudentShareVideo
                      ? 'Camera locked by Lead Tutor'
                      : videoOn
                        ? 'Turn Off Camera'
                        : 'Turn On Camera'
                  }
                >
                  {videoOn ? <Video className="w-4 h-4 sm:w-5 sm:h-5" /> : <VideoOff className="w-4 h-4 sm:w-5 sm:h-5" />}
                  {!canStudentShareVideo && (
                    <span className="absolute -top-1 -right-1 bg-amber-500 text-slate-950 p-0.5 rounded-full ring-2 ring-[#1E1E1E]">
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  )}
                </button>

                {/* Hand Raise */}
                <button
                  onClick={handleToggleHandRaise}
                  className={`p-2.5 sm:p-3 rounded-full border transition-all cursor-pointer ${handRaised ? 'bg-amber-500 border-amber-400 text-slate-950 animate-bounce' : 'bg-slate-800 border-white/10 text-white'
                    }`}
                  title={handRaised ? 'Lower Hand' : 'Raise Hand to Tutor'}
                >
                  <Hand className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>

                {/* Emoji Quick Reactions */}
                <div className="hidden md:flex items-center gap-1 bg-slate-800/80 p-1 rounded-full border border-white/10">
                  {['👏', '👍', '❤️', '❓'].map((emoji) => (
                    <button key={emoji} onClick={() => handleSendReaction(emoji)} className="p-1 hover:bg-white dark:bg-[#131C31]/10 rounded-full text-sm">
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Drawer Controls */}
                <button
                  onClick={() => { setRightDrawerTab('CHAT'); setMobileDrawerOpen(true); }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 border transition-all ${rightDrawerTab === 'CHAT' ? 'bg-[#0052CC] border-cyan-400 text-white' : 'bg-slate-800 border-white/10 text-slate-300'
                    }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span className="hidden sm:inline">Chat</span>
                </button>

                <button
                  onClick={() => { setRightDrawerTab('PEOPLE'); setMobileDrawerOpen(true); }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 border transition-all ${rightDrawerTab === 'PEOPLE' ? 'bg-[#0052CC] border-cyan-400 text-white' : 'bg-slate-800 border-white/10 text-slate-300'
                    }`}
                >
                  <Users className="w-4 h-4" />
                  <span className="hidden sm:inline">People</span>
                </button>

                {/* Red Leave Class Button */}
                <button
                  onClick={handleExitRoom}
                  className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold rounded-full flex items-center gap-1 shadow-lg shadow-rose-900/50 cursor-pointer shrink-0"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>Leave</span>
                </button>
              </div>
            </div>
          </div>

          {/* Desktop Side Drawer Panel (hidden on mobile, visible lg:flex) */}
          <div className="hidden lg:flex w-96 bg-[#1E1E1E] border-l border-white/10 flex-col h-full shrink-0">
            <div className="p-3 bg-[#181818] border-b border-white/10 flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-300 flex items-center gap-2">
                {rightDrawerTab === 'CHAT' && <><MessageSquare className="w-4 h-4" /> In-Class Live Chat</>}
                {rightDrawerTab === 'PEOPLE' && <><Users className="w-4 h-4" /> Connected Learners ({participantsList.length})</>}
                {rightDrawerTab === 'POLLS' && <><BarChart2 className="w-4 h-4" /> Live In-Class Polls</>}
              </span>
              <div className="flex items-center gap-1 bg-[#121212] p-1 rounded-lg">
                <button
                  onClick={() => setRightDrawerTab('CHAT')}
                  className={`p-1.5 rounded-md text-xs font-bold ${rightDrawerTab === 'CHAT' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400 hover:text-white'}`}
                >
                  Chat
                </button>
                <button
                  onClick={() => setRightDrawerTab('PEOPLE')}
                  className={`p-1.5 rounded-md text-xs font-bold ${rightDrawerTab === 'PEOPLE' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400 hover:text-white'}`}
                >
                  People
                </button>
              </div>
            </div>

            {rightDrawerTab === 'CHAT' && (
              <div className="flex-1 flex flex-col h-full overflow-hidden">
                <div className="px-3 py-1.5 bg-blue-950/40 border-b border-blue-500/20 text-[10px] text-cyan-300 flex items-center justify-between">
                  <span>Doubt Solver Moderation Desk Active</span>
                  <span className="text-emerald-400 font-bold">Live Q&A Desk</span>
                </div>
                <div className="flex-1 p-4 overflow-y-auto space-y-3 text-xs">
                  {messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center p-6 text-slate-500 dark:text-slate-400 space-y-2">
                      <div className="w-10 h-10 rounded-full bg-white dark:bg-[#131C31]/5 flex items-center justify-center text-slate-400">
                        <MessageSquare className="w-5 h-5" />
                      </div>
                      <p className="font-semibold text-slate-400 text-xs">No chat messages yet</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Ask any question! Your doubts are answered by the assigned Doubt Solver Tutor or escalated to the Lead Trainer.
                      </p>
                    </div>
                  ) : (
                    messages.map((m, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-[#1E293B] border border-[#334155] space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-extrabold text-[#F59E0B]">{m.sender}</span>
                          <span className="text-slate-400">{m.time}</span>
                        </div>
                        <p className="text-xs text-slate-100 leading-relaxed">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="p-3 border-t border-white/10 flex flex-col gap-1.5 bg-[#181818]">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask a doubt or send a message..."
                      className="flex-1 bg-[#252525] border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                    />
                    <button type="submit" className="p-2 bg-[#0052CC] hover:bg-blue-600 text-white rounded-xl">
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                  <span className="text-[9.5px] text-slate-400 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block"></span>
                    <span>Student questions are received by the dedicated Doubt Solving Tutor.</span>
                  </span>
                </form>
              </div>
            )}

            {rightDrawerTab === 'PEOPLE' && (
              <div className="flex-1 p-4 overflow-y-auto space-y-2 text-xs">
                {participantsList.length === 0 ? (
                  <div className="text-center p-6 text-slate-500 dark:text-slate-400">
                    <p className="text-xs">No learners connected yet.</p>
                  </div>
                ) : (
                  participantsList.map((p) => (
                    <div key={p.id} className="p-2.5 bg-white dark:bg-[#131C31]/5 border border-white/10 rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${p.isHost ? 'bg-cyan-600 text-white' : 'bg-blue-600/30 text-blue-300'}`}>
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-slate-100 flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {p.isHost && (
                              <span className="text-[9px] bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 px-1.5 py-0.2 rounded-full font-bold">
                                Host
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {p.role} {p.regNo ? `• ${p.regNo}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-xs shadow-emerald-500" title="Connected & Active" />
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Mobile Bottom Sheet Drawer */}
          {mobileDrawerOpen && (
            <div className="fixed inset-0 z-50 bg-black/60 lg:hidden flex flex-col justify-end">
              <div className="bg-[#1E1E1E] rounded-t-3xl h-[70vh] flex flex-col border-t border-white/10">
                <div className="p-3 bg-[#181818] border-b border-white/10 flex items-center justify-between rounded-t-3xl">
                  <span className="text-xs font-bold text-cyan-300">{rightDrawerTab}</span>
                  <button onClick={() => setMobileDrawerOpen(false)} className="p-1.5 bg-white dark:bg-[#131C31]/10 rounded-lg text-slate-300">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {rightDrawerTab === 'CHAT' && (
                  <div className="flex-1 flex flex-col h-full overflow-hidden">
                    <div className="flex-1 p-3 overflow-y-auto space-y-3 text-xs">
                      {messages.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-center p-6 text-slate-500 dark:text-slate-400 space-y-2">
                          <div className="w-10 h-10 rounded-full bg-white dark:bg-[#131C31]/5 flex items-center justify-center text-slate-400">
                            <MessageSquare className="w-5 h-5" />
                          </div>
                          <p className="font-semibold text-slate-400 text-xs">No chat messages yet</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Live conversation between tutor & classmates will appear here.</p>
                        </div>
                      ) : (
                        messages.map((m, idx) => (
                          <div key={idx} className="p-2.5 rounded-xl bg-[#1E293B] border border-[#334155] space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="font-extrabold text-[#F59E0B]">{m.sender}</span>
                              <span className="text-slate-400">{m.time}</span>
                            </div>
                            <p className="text-xs text-slate-100 leading-relaxed">{m.text}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handleSendMessage} className="p-3 border-t border-white/10 flex items-center gap-2 bg-[#181818]">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Send a message to everyone..."
                        className="flex-1 bg-[#252525] border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                      />
                      <button type="submit" className="p-2 bg-[#0052CC] text-white rounded-xl">
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                )}

                {rightDrawerTab === 'PEOPLE' && (
                  <div className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
                    {participantsList.length === 0 ? (
                      <div className="text-center p-6 text-slate-500 dark:text-slate-400">
                        <p className="text-xs">No learners connected yet.</p>
                      </div>
                    ) : (
                      participantsList.map((p) => (
                        <div key={p.id} className="p-2.5 bg-white dark:bg-[#131C31]/5 border border-white/10 rounded-xl flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${p.isHost ? 'bg-cyan-600 text-white' : 'bg-blue-600/30 text-blue-300'}`}>
                              {p.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-bold text-slate-100 flex items-center gap-1.5">
                                <span>{p.name}</span>
                                {p.isHost && (
                                  <span className="text-[9px] bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 px-1.5 py-0.2 rounded-full font-bold">
                                    Host
                                  </span>
                                )}
                              </p>
                              <p className="text-[10px] text-slate-400 font-mono">
                                {p.role} {p.regNo ? `• ${p.regNo}` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-xs shadow-emerald-500" title="Connected & Active" />
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-[#FFFBEB] text-[#0D1B3E] min-w-0 overflow-x-hidden px-3 sm:px-6 py-4 sm:py-6 space-y-5 pb-10 font-sans">
      {/* Top Neo-Brutalist Pastel Header */}
      <div className="bg-[#FEF3C7] text-[#0D1B3E] rounded-2xl p-4 sm:p-6 border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#0D1B3E]/80">
            <ShieldCheck className="w-4 h-4 text-[#0D1B3E] shrink-0" />
            <span className="truncate">
              {activeStudent.batchName ? `Enrolled Batch • ${activeStudent.batchName}` : "Live Classes & Academic Calendar"}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0D1B3E]">
            Dynamic Live Classes &amp; Events Calendar
          </h1>
          <p className="text-xs font-medium text-[#0D1B3E]/75">
            Real-time schedule of live classes, academic events, exams, and attendance.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {liveNowClass && (
            <button
              onClick={() => handleStudentJoinClick(liveNowClass)}
              className="bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-extrabold shrink-0 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-[#0D1B3E] animate-pulse" />
              <Video className="w-3.5 h-3.5" />
              <span>Join Now</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Calendar Card + Selected Date Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Calendar Card */}
        <div className="lg:col-span-7 min-w-0 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-3.5 sm:p-5 space-y-3 sm:space-y-4">
          {/* Month Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-[#0D1B3E]" />
              <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E]">
                {currentCalendarMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentCalendarMonth(new Date(calYear, calMonth - 1, 1))}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] cursor-pointer transition-colors"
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
                className="min-h-[44px] px-3.5 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] text-xs font-extrabold text-[#0D1B3E] cursor-pointer transition-colors"
              >
                Today
              </button>
              <button
                onClick={() => setCurrentCalendarMonth(new Date(calYear, calMonth + 1, 1))}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] cursor-pointer transition-colors"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Status Color Legend */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-[#0D1B3E]/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-[#0D1B3E]" /> Live
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-violet-500 border border-[#0D1B3E]" /> Upcoming
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500 border border-[#0D1B3E]" /> Completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-[#0D1B3E]" /> Absent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 border border-[#0D1B3E]" /> Exam
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0D1B3E] border border-[#0D1B3E]" /> Today
            </span>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-extrabold text-[#0D1B3E]/70 uppercase tracking-wider">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarMonthDays.map((cell) => {
              const isSelected = selectedCalendarDate === cell.dateStr;
              const primaryEv =
                cell.events.find((e) => e.category === "LIVE_UPCOMING") ||
                cell.events.find((e) => e.category === "EXAM") ||
                cell.events.find((e) => e.category === "COMPLETED") ||
                cell.events[0];

              const resolvedCategory = primaryEv
                ? primaryEv.category === "LIVE_UPCOMING" ||
                  primaryEv.category === "EXAM" ||
                  primaryEv.category === "COMPLETED"
                  ? primaryEv.category
                  : cell.dateStr < todayYmd
                  ? "COMPLETED"
                  : "LIVE_UPCOMING"
                : null;

              const isLiveNow = cell.events.some(
                (e: any) => ['LIVE', 'LIVE_NOW'].includes(String(e?.status || '').toUpperCase())
              );
              const isPresent = cell.events.some(
                (e: any) => ['PRESENT', 'LATE'].includes(String(e?.status || '').toUpperCase())
              );
              const isAbsent =
                cell.events.some((e: any) => String(e?.status || '').toUpperCase() === 'ABSENT') ||
                (resolvedCategory === "COMPLETED" && !isPresent);
              const eventBoxClass = resolvedCategory
                ? isLiveNow
                  ? "bg-[#D1FAE5] border-emerald-500 text-emerald-900 hover:bg-emerald-200/70"
                  : resolvedCategory === "LIVE_UPCOMING"
                  ? "bg-[#EDE9FE] border-violet-400 text-violet-900 hover:bg-violet-200/70"
                  : resolvedCategory === "COMPLETED"
                  ? isAbsent
                    ? "bg-[#FEE2E2] border-rose-400 text-rose-800 hover:bg-rose-200/70"
                    : "bg-[#E0F2FE] border-sky-400 text-sky-800 hover:bg-sky-200/70"
                  : "bg-[#FEF3C7] border-amber-400 text-amber-800 hover:bg-amber-200/70"
                : cell.isToday
                ? "bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E]"
                : cell.isCurrentMonth
                ? "bg-[#FFFBEB] border-[#0D1B3E]/25 text-[#0D1B3E] hover:border-[#0D1B3E]"
                : "bg-[#FEF9E7]/50 border-[#0D1B3E]/15 text-[#0D1B3E]/40";

              const dayTextClass = cell.isToday
                ? "inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#0D1B3E] text-white text-xs font-extrabold leading-none"
                : resolvedCategory === "LIVE_UPCOMING"
                ? "text-xs font-extrabold leading-none text-emerald-800"
                : resolvedCategory === "COMPLETED"
                ? isAbsent
                  ? "text-xs font-extrabold leading-none text-rose-800"
                  : "text-xs font-extrabold leading-none text-sky-800"
                : resolvedCategory === "EXAM"
                ? "text-xs font-extrabold leading-none text-amber-800"
                : cell.isCurrentMonth
                ? "text-xs font-extrabold leading-none text-[#0D1B3E]"
                : "text-xs font-extrabold leading-none text-[#0D1B3E]/40";

              return (
                <button
                  key={cell.dateStr}
                  onClick={() => setSelectedCalendarDate(cell.dateStr)}
                  className={`min-h-[48px] sm:min-h-[72px] min-w-0 p-1 sm:p-1.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${eventBoxClass} ${
                    cell.isToday ? "border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]" : ""
                  } ${
                    isSelected ? "ring-2 ring-[#0D1B3E] ring-offset-1 border-[#0D1B3E]" : ""
                  }`}
                >
                  <span className={dayTextClass}>
                    {cell.dayNumber}
                  </span>

                  {cell.events.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {cell.events.slice(0, 3).map((ev) => {
                        const dotColor =
                          ev.category === "LIVE_UPCOMING"
                            ? "bg-emerald-500"
                            : ev.category === "COMPLETED"
                            ? "bg-rose-500"
                            : ev.category === "EXAM"
                            ? "bg-amber-500"
                            : cell.dateStr < todayYmd
                            ? "bg-rose-500"
                            : "bg-emerald-500";
                        return (
                          <span
                            key={ev.id}
                            className={`w-2 h-2 rounded-full ${dotColor}`}
                            title={ev.title}
                          />
                        );
                      })}
                      {cell.events.length > 3 && (
                        <span className="text-[9px] font-bold leading-none opacity-75">
                          +{cell.events.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Schedule & Events Panel */}
        <div className="lg:col-span-5 min-w-0 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[#0D1B3E]">
                Selected Date Schedule &amp; Events
              </h2>
              <p className="text-xs font-medium text-[#0D1B3E]/70">
                {selectedCalendarDate === "ALL"
                  ? "All scheduled dates"
                  : new Date(`${selectedCalendarDate}T00:00:00`).toLocaleDateString("en-US", {
                      weekday: "long",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter schedule..."
                className="pl-8 pr-3 py-2 min-h-[44px] rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-medium text-[#0D1B3E] placeholder:text-[#0D1B3E]/50 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] w-full sm:w-44"
              />
            </div>
          </div>

          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {(() => {
              const rawDayEvents =
                selectedCalendarDate === "ALL"
                  ? Object.values(eventsByDate).flat()
                  : eventsByDate[selectedCalendarDate] || [];
              const q = searchQuery.trim().toLowerCase();
              const filteredEvents = q
                ? rawDayEvents.filter(
                    (ev) =>
                      ev.title.toLowerCase().includes(q) ||
                      ev.subtitle.toLowerCase().includes(q)
                  )
                : rawDayEvents;

              if (filteredEvents.length === 0) {
                return (
                  <div className="text-center py-8 px-4 rounded-xl bg-[#FEF9E7] border-2 border-dashed border-[#0D1B3E]/30 text-xs font-semibold text-[#0D1B3E]/70">
                    No classes or events scheduled for this date.
                  </div>
                );
              }

              return filteredEvents.map((ev) => {
                const badgeStyle =
                  ev.category === "LIVE_UPCOMING"
                    ? "bg-[#D1FAE5] text-emerald-800 border-emerald-400"
                    : ev.category === "COMPLETED"
                    ? "bg-[#FCE7F3] text-rose-800 border-rose-400"
                    : ev.category === "EXAM"
                    ? "bg-[#FEF3C7] text-amber-800 border-amber-400"
                    : ev.dateYmd < todayYmd
                    ? "bg-[#FCE7F3] text-rose-800 border-rose-400"
                    : "bg-[#D1FAE5] text-emerald-800 border-emerald-400";

                const badgeLabel =
                  ev.category === "LIVE_UPCOMING"
                    ? ev.status === "LIVE_NOW" || ev.status === "LIVE"
                      ? "Live Now"
                      : "Upcoming"
                    : ev.category === "COMPLETED"
                    ? "Completed"
                    : ev.category === "EXAM"
                    ? "Exam"
                    : ev.category === "ATTENDANCE"
                    ? "Attendance"
                    : "Event";

                return (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl border-2 border-[#0D1B3E]/25 bg-[#FEF9E7] hover:bg-[#FEF3C7]/60 transition-colors flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold border mb-1 ${badgeStyle}`}
                        >
                          {badgeLabel}
                        </span>
                        <h3 className="text-sm font-extrabold text-[#0D1B3E] truncate">
                          {ev.title}
                        </h3>
                        <p className="text-xs font-medium text-[#0D1B3E]/70 truncate">{ev.subtitle}</p>
                      </div>
                      {ev.liveClass && (ev.category === "LIVE_UPCOMING" || isClassJoinableNow(ev.liveClass)) && (() => {
                        const joinable = isClassJoinableNow(ev.liveClass!);
                        return (
                          <button
                            disabled={!joinable}
                            onClick={() => joinable && handleStudentJoinClick(ev.liveClass!)}
                            className={`shrink-0 px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 ${
                              joinable
                                ? "bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] cursor-pointer"
                                : "bg-[#FFFBEB] text-[#0D1B3E]/40 border border-[#0D1B3E]/20 cursor-not-allowed"
                            }`}
                          >
                            <Video className="w-3.5 h-3.5" />
                            <span>{joinable ? "Join Class" : getDisabledJoinLabel(ev.liveClass!)}</span>
                          </button>
                        );
                      })()}
                    </div>
                    {ev.timeSlot && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0D1B3E]/70">
                        <Clock className="w-3.5 h-3.5 text-[#0D1B3E]/60" />
                        <span>{ev.timeSlot}</span>
                      </div>
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>

      {/* 🎬 MY RECORDINGS SECTION */}
      <div id="my-recordings" className="min-w-0 scroll-mt-20 bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] rounded-2xl p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E0F2FE] text-[#0D1B3E] flex items-center justify-center border-2 border-[#0D1B3E]">
              <Film className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#0D1B3E]">My Recordings</h2>
              <p className="text-xs font-medium text-[#0D1B3E]/70">Watch past class recordings and review session materials</p>
            </div>
          </div>
          <span className="self-start sm:self-auto text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E]">
            {filteredRecordings.length} {filteredRecordings.length === 1 ? 'Recording' : 'Recordings'}
          </span>
        </div>

        {/* Search & Session Filter Pills */}
        <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={recSearch}
              onChange={(e) => setRecSearch(e.target.value)}
              placeholder="Search by session, topic, or tutor..."
              className="w-full pl-8 pr-3 py-2 min-h-[44px] text-xs font-medium bg-[#FFFBEB] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] placeholder:text-[#0D1B3E]/50 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setRecSessionFilter('ALL')}
              className={`px-3 py-2 min-h-[44px] rounded-full text-[11px] font-extrabold transition-colors cursor-pointer border-2 border-[#0D1B3E] ${
                recSessionFilter === 'ALL'
                  ? 'bg-[#F59E0B] text-[#0D1B3E]'
                  : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7]'
              }`}
            >
              All Sessions
            </button>
            {recordingSessions.map((sessionLabel) => (
              <button
                key={sessionLabel}
                type="button"
                onClick={() => setRecSessionFilter(sessionLabel)}
                className={`px-3 py-2 min-h-[44px] rounded-full text-[11px] font-extrabold transition-colors cursor-pointer border-2 border-[#0D1B3E] ${
                  recSessionFilter === sessionLabel
                    ? 'bg-[#F59E0B] text-[#0D1B3E]'
                    : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                }`}
              >
                {sessionLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Recordings Grid */}
        {recordingsLoading ? (
          <div className="min-h-screen bg-[#FFFBEB] p-4 sm:p-6 space-y-5 animate-pulse rounded-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((idx) => (
                <div key={idx} className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
                  <div className="h-32 w-full rounded-xl bg-[#E0F2FE]" />
                  <div className="h-4 w-3/4 rounded bg-[#0D1B3E]/10" />
                  <div className="flex items-center justify-between">
                    <div className="h-3 w-24 rounded bg-[#FEF3C7]" />
                    <div className="h-4 w-14 rounded bg-[#FEF9E7] blur-[1px]" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : filteredRecordings.length === 0 ? (
          <div className="py-8 text-center bg-[#FEF9E7] rounded-xl border-2 border-dashed border-[#0D1B3E]/30 text-xs font-semibold text-[#0D1B3E]/70">
            No recordings found matching your filter.
          </div>
        ) : (
          <>
            {/* Mobile Compact List View */}
            <div className="sm:hidden bg-[#FFFBEB] rounded-xl border-2 border-[#0D1B3E] divide-y divide-[#0D1B3E]/15 overflow-hidden">
              {filteredRecordings.map((rec, idx) => {
                const sessionLabel =
                  rec.session ||
                  rec.sessionName ||
                  rec.sessionLabel ||
                  (rec.sessionNumber ? `Session ${rec.sessionNumber}` : `Session ${idx + 1}`);
                const title = rec.topic || rec.title || rec.subject || 'Recorded Class Session';
                const rawDt = rec.recordedAt || rec.createdAt;
                const formattedDt = rawDt && !isNaN(new Date(rawDt).getTime())
                  ? `${new Date(rawDt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • ${new Date(rawDt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`
                  : '';
                const dateTime = [rec.date, rec.timeSlot || rec.time].filter(Boolean).join(' • ') || formattedDt || 'Recorded';
                const tutorName = rec.tutorName || rec.tutor || 'Faculty Tutor';
                const recUrl = rec.recordingUrl || rec.videoUrl || rec.playbackUrl || rec.storageUrl || rec.fileUrl || rec.url || rec.recordingFiles?.[0]?.fileUrl || rec.recordingFiles?.[0]?.cdnUrl || rec.recordingFiles?.[0]?.streamUrl || rec.recordingFiles?.[0]?.signedUrl || rec.recordingFiles?.[0]?.url || rec.recordingFiles?.[0]?.storageUrl || '';

                return (
                  <div key={rec.id || `${sessionLabel}-${idx}`} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-block text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E] mb-1">
                          {sessionLabel}
                        </span>
                        <h3 className="text-xs font-extrabold text-[#0D1B3E] truncate">{title}</h3>
                        <p className="text-[11px] font-medium text-[#0D1B3E]/70 truncate mt-0.5">
                          {dateTime}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {recUrl ? (
                        <button
                          type="button"
                          onClick={() => setActiveRecording({ title, subtitle: dateTime, url: recUrl })}
                          className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl text-[11px] font-extrabold bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Video className="w-3 h-3 shrink-0" />
                          <span>View Recording</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl text-[11px] font-bold bg-[#FEF9E7] text-[#0D1B3E]/40 border border-[#0D1B3E]/20 inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                        >
                          <Video className="w-3 h-3 shrink-0" />
                          <span>View Recording</span>
                        </button>
                      )}
                      <Link
                        href="/student/curriculum"
                        className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl text-[11px] font-extrabold bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#0D1B3E] border-2 border-[#0D1B3E] inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <BookOpen className="w-3 h-3 shrink-0" />
                        <span>View Materials</span>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Clean Table View */}
            <div className="hidden sm:block bg-[#FFFBEB] rounded-xl border-2 border-[#0D1B3E] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#0D1B3E] bg-[#FEF3C7] text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]">
                    <th className="py-2.5 px-3.5">Session</th>
                    <th className="py-2.5 px-3.5">Topic</th>
                    <th className="py-2.5 px-3.5">Date &amp; Time</th>
                    <th className="py-2.5 px-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredRecordings.map((rec, idx) => {
                    const sessionLabel =
                      rec.session ||
                      rec.sessionName ||
                      rec.sessionLabel ||
                      (rec.sessionNumber ? `Session ${rec.sessionNumber}` : `Session ${idx + 1}`);
                    const title = rec.topic || rec.title || rec.subject || 'Recorded Class Session';
                    const rawDt = rec.recordedAt || rec.createdAt;
                const formattedDt = rawDt && !isNaN(new Date(rawDt).getTime())
                  ? `${new Date(rawDt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • ${new Date(rawDt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`
                  : '';
                const dateTime = [rec.date, rec.timeSlot || rec.time].filter(Boolean).join(' • ') || formattedDt || 'Recorded';
                    const tutorName = rec.tutorName || rec.tutor || 'Faculty Tutor';
                    const recUrl = rec.recordingUrl || rec.videoUrl || rec.playbackUrl || rec.storageUrl || rec.fileUrl || rec.url || rec.recordingFiles?.[0]?.fileUrl || rec.recordingFiles?.[0]?.cdnUrl || rec.recordingFiles?.[0]?.streamUrl || rec.recordingFiles?.[0]?.signedUrl || rec.recordingFiles?.[0]?.url || rec.recordingFiles?.[0]?.storageUrl || '';

                    return (
                      <tr key={rec.id || `${sessionLabel}-${idx}`} className="hover:bg-[#FEF9E7] transition-colors">
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          <span className="inline-block text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]">
                            {sessionLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 font-extrabold text-[#0D1B3E]">{title}</td>
                        <td className="py-2.5 px-3.5 font-medium text-[#0D1B3E]/75 whitespace-nowrap">{dateTime}</td>
                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {recUrl ? (
                              <button
                                type="button"
                                onClick={() => setActiveRecording({ title, subtitle: dateTime, url: recUrl })}
                                className="px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-extrabold bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Video className="w-3 h-3" />
                                <span>View Recording</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled
                                className="px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-bold bg-[#FEF9E7] text-[#0D1B3E]/40 border border-[#0D1B3E]/20 inline-flex items-center gap-1.5 cursor-not-allowed"
                              >
                                <Video className="w-3 h-3" />
                                <span>View Recording</span>
                              </button>
                            )}
                            <Link
                              href="/student/curriculum"
                              className="px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-extrabold bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#0D1B3E] border-2 border-[#0D1B3E] inline-flex items-center gap-1.5 transition-colors"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>View Materials</span>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {waitingRoomStatus === 'WAITING' && (
        <div className="fixed inset-0 z-50 bg-[#0D1B3E]/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#FFFDF5] rounded-3xl p-6 sm:p-8 max-w-md w-full text-center space-y-4 border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] animate-in zoom-in-95">
            <div className="w-16 h-16 rounded-full bg-[#E0F2FE] text-[#0D1B3E] mx-auto flex items-center justify-center border-2 border-[#0D1B3E]">
              <Clock className="w-8 h-8 animate-spin" />
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-[#0D1B3E] bg-[#FEF3C7] px-2.5 py-1 rounded-full border border-[#0D1B3E]">
                Waiting Room
              </span>
              <h3 className="text-lg font-black text-[#0D1B3E] mt-2">Waiting for Tutor Approval...</h3>
              <p className="text-xs font-medium text-[#0D1B3E]/75 max-w-sm mx-auto">
                Your entry request has been sent to <strong>{requestingClass?.tutorName || 'the Faculty Tutor'}</strong>. You will be admitted into the classroom immediately upon tutor authorization.
              </p>
            </div>

            <div className="p-3 bg-[#D1FAE5] rounded-2xl border-2 border-[#0D1B3E] text-xs font-bold text-[#0D1B3E] flex items-center justify-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0D1B3E]" />
              <span>Identity Verified: {activeStudent.name}{activeStudent.rollNo ? ` (${activeStudent.rollNo})` : ''}</span>
            </div>

            <button
              onClick={handleCancelJoinRequest}
              className="min-h-[44px] px-4 py-2 text-xs text-[#0D1B3E]/75 hover:text-[#0D1B3E] font-extrabold cursor-pointer underline pt-2"
            >
              Cancel Request & Go Back
            </button>
          </div>
        </div>
      )}

      {/* ❌ DECLINED MODAL */}
      {waitingRoomStatus === 'DECLINED' && (
        <div className="fixed inset-0 z-50 bg-[#0D1B3E]/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#FFFDF5] rounded-3xl p-6 sm:p-8 max-w-md w-full text-center space-y-4 border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
            <div className="w-16 h-16 rounded-full bg-[#FCE7F3] text-[#0D1B3E] mx-auto flex items-center justify-center border-2 border-[#0D1B3E]">
              <X className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-black text-[#0D1B3E]">Admission Request Declined</h3>
            <p className="text-xs font-medium text-[#0D1B3E]/75">
              The tutor was unable to admit you to this session right now. Please reach out via Doubt Support or try again later.
            </p>
            <button
              onClick={() => { setWaitingRoomStatus('IDLE'); setRequestingClass(null); }}
              className="min-h-[44px] px-6 py-2.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
      <RecordingPlayerModal
        isOpen={Boolean(activeRecording)}
        onClose={() => setActiveRecording(null)}
        title={activeRecording?.title || ''}
        subtitle={activeRecording?.subtitle}
        videoUrl={activeRecording?.url || ''}
      />
    </div>
  );
}
