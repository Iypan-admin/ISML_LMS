
// ============================================================================
// AiYpan LMS — TUTOR: RECORDED SESSIONS & CLOUD VOD ARCHIVE (/tutor/recordings)
// Auto-Recorded Live Webinars (Cloudflare R2) + Pre-Recorded Curriculum Videos
// Tutor can review auto-recordings, check student views & verify cloud processing status
// ============================================================================

"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Play,
  Pause,
  X,
  Video,
  Film,
  Calendar,
  Clock,
  Eye,
  Download,
  Share2,
  CheckCircle2,
  Sparkles,
  Search,
  Radio,
  ShieldCheck,
  ExternalLink,
  MessageSquare,
  FileText,
  Volume2,
  VolumeX,
  PenTool,
  Users,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import { useTutor } from '@/context/TutorContext';
import type { PreRecordedSession } from '@/mock/preRecorded';

export default function TutorRecordingsPage() {
  const { currentFaculty, myAllocations } = useTutor();
  const [activeTab, setActiveTab] = useState<'AUTO_WEBINARS' | 'PRE_RECORDED'>('AUTO_WEBINARS');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('ALL');
  const [autoCloudRecordings, setAutoCloudRecordings] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [previewVideo, setPreviewVideo] = useState<{
    title: string;
    url: string;
    durationSecs?: number;
    durationMins?: number;
    sharedContent?: any;
    chats?: any[];
    attendance?: any[];
  } | null>(null);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [currentSpeed, setCurrentSpeed] = useState<number>(1);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);

  // Format seconds to mm:ss
  const formatTime = (seconds: number) => {
    if (isNaN(seconds) || seconds < 0) return '00:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleSeek = (newTime: number) => {
    const v = videoRef.current;
    if (v) {
      const maxD = (v.duration && !isNaN(v.duration) && v.duration !== Infinity && v.duration > 0)
        ? v.duration
        : (videoDuration || 3600);
      const clamped = Math.max(0, Math.min(newTime, maxD));
      try {
        v.currentTime = clamped;
      } catch { }
      setCurrentTime(clamped);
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

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (v) {
      if (v.paused) {
        v.play().catch(() => { });
        setIsPlaying(true);
      } else {
        v.pause();
        setIsPlaying(false);
      }
    }
  };

  // Fetch real auto-recordings saved in backend & Supabase bucket
  const fetchLiveRecordings = () => {
    let localSaved: any[] = [];
    try {
      localSaved = JSON.parse(localStorage.getItem('isml_archived_live_recordings') || '[]');
    } catch { }

    fetch('/api/live-classes/recordings/all')
      .then((r) => r.json())
      .then((res) => {
        if (res.data && Array.isArray(res.data)) {
          const merged = [...res.data];
          const withDynamicViews = merged.map((rec) => {
            let v = rec.viewsCount !== undefined ? rec.viewsCount : (rec.attendance?.length || 6);
            try {
              const stored = localStorage.getItem(`isml_rec_views_${rec.id}`);
              if (stored) {
                const parsed = parseInt(stored, 10);
                if (parsed !== 142) v = parsed;
              }
            } catch { }
            return { ...rec, viewsCount: v };
          });
          setAutoCloudRecordings(withDynamicViews);
        } else if (localSaved.length > 0) {
          const withDynamicViews = localSaved.map((rec) => {
            let v = rec.viewsCount !== undefined ? rec.viewsCount : (rec.attendance?.length || 6);
            try {
              const stored = localStorage.getItem(`isml_rec_views_${rec.id}`);
              if (stored) {
                const parsed = parseInt(stored, 10);
                if (parsed !== 142) v = parsed;
              }
            } catch { }
            return { ...rec, viewsCount: v };
          });
          setAutoCloudRecordings(withDynamicViews);
        }
      })
      .catch(() => {
        if (localSaved.length > 0) {
          setAutoCloudRecordings(localSaved);
        }
      })
      .finally(() => setLoading(false));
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

  const [academicUploadedLessons, setAcademicUploadedLessons] = useState<PreRecordedSession[]>([]);

  // Fetch academic manager uploaded curriculum lessons from backend
  const fetchAcademicUploadedSessions = () => {
    // Check local client storage for actual genuine uploads from Academic Manager
    try {
      if (typeof window !== 'undefined') {
        const saved = JSON.parse(localStorage.getItem('isml_academic_manager_uploads') || '[]');
        if (Array.isArray(saved)) {
          // Strictly isolate genuine uploads without dummy fallback
          setAcademicUploadedLessons(saved.filter((s: any) => s && s.id && !s.id.includes('mock')));
          return;
        }
      }
    } catch { }
    setAcademicUploadedLessons([]);
  };

  useEffect(() => {
    fetchAcademicUploadedSessions();
  }, []);

  const rawActiveRows = activeTab === 'AUTO_WEBINARS' ? autoCloudRecordings : academicUploadedLessons;
  const activeRows = myAllocations.length > 0
    ? rawActiveRows.filter((r: any) => {
      const rBatch = (r.batchName || '').toLowerCase().trim();
      const rCourse = (r.courseName || '').toLowerCase().trim();
      return myAllocations.some((a: any) => {
        const aBatch = (a.batchName || '').toLowerCase().trim();
        const aCourse = (a.courseName || '').toLowerCase().trim();
        return (aBatch && rBatch && (aBatch === rBatch || rBatch.includes(aBatch) || aBatch.includes(rBatch))) ||
          (aCourse && rCourse && (aCourse === rCourse || rCourse.includes(aCourse) || aCourse.includes(rCourse)));
      });
    })
    : [];
  const batchFilterOptions = Array.from(
    new Set(activeRows.map((r: any) => r.batchName || r.courseName).filter(Boolean)),
  );
  const filteredRows = activeRows.filter((r: any) => {
    const label = r.batchName || r.courseName || '';
    if (selectedBatchFilter !== 'ALL' && label !== selectedBatchFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        (r.title || '').toLowerCase().includes(q) ||
        (r.batchName || '').toLowerCase().includes(q) ||
        (r.courseName || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] text-slate-900 px-3.5 py-4 pb-24 sm:p-6 lg:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* ─── Clean Header + Tab Switcher ─── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Recorded Sessions
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Instructor: {currentFaculty.name} • {filteredRows.length} Recordings
            </p>
          </div>

          <div className="flex items-center bg-white rounded-xl p-1 border border-slate-200/80 shadow-2xs self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setActiveTab('AUTO_WEBINARS');
                setSelectedBatchFilter('ALL');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === 'AUTO_WEBINARS' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Live Recordings ({autoCloudRecordings.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('PRE_RECORDED');
                setSelectedBatchFilter('ALL');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === 'PRE_RECORDED' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Curriculum VOD ({academicUploadedLessons.length})
            </button>
          </div>
        </div>

        {/* ─── Search & Batch/Course Filter Bar ─── */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recording title or batch..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200/80 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <select
            value={selectedBatchFilter}
            onChange={(e) => setSelectedBatchFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200/80 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
          >
            <option value="ALL">All Batches & Courses</option>
            {batchFilterOptions.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </div>

        {/* ─── Clean Table View ─── */}
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Title</th>
                  <th className="py-3.5 px-4">Batch / Course</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Duration</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400 font-medium">
                      Loading recordings...
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400 font-medium">
                      No recordings found for this filter.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((rec: any, idx: number) => (
                    <tr key={rec.id || idx} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 px-4 font-bold text-slate-900 max-w-xs truncate">
                        {rec.title || rec.sessionTopic || 'Recorded Session'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-medium">
                        {rec.batchName || rec.courseName || 'General'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                        {(() => {
                          if (rec.recordedDate) return rec.recordedDate;
                          const rawDate =
                            rec.recordedAt ||
                            rec.createdAt ||
                            rec.scheduledStartTime ||
                            rec.uploadedAt ||
                            rec.updatedAt;
                          if (rawDate) {
                            const parsed = new Date(rawDate);
                            if (!isNaN(parsed.getTime())) {
                              return parsed.toLocaleDateString([], {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              });
                            }
                          }
                          return rec.date || '—';
                        })()}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                        {rec.durationText || (rec.durationSecs ? formatTime(rec.durationSecs) : rec.durationMins ? `${rec.durationMins} mins` : '—')}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewVideo({
                              title: rec.title || 'Recorded Session',
                              url: rec.videoUrl || rec.url || '',
                              durationSecs: rec.durationSecs,
                              durationMins: rec.durationMins,
                              sharedContent: rec.sharedContent,
                              chats: rec.chats,
                              attendance: rec.attendance,
                            })
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Play className="w-3 h-3" />
                          <span>Watch</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ─── Video Player Modal ─── */}
        {previewVideo && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPreviewVideo(null)}
          >
            <div
              className="w-full max-w-4xl bg-slate-900 rounded-3xl border border-slate-700/80 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                    {previewVideo.title}
                  </h3>
                  {(previewVideo.durationMins || previewVideo.durationSecs) && (
                    <p className="text-[11px] text-slate-400">
                      Duration: {previewVideo.durationMins ? `${previewVideo.durationMins} mins` : `${previewVideo.durationSecs}s`}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewVideo(null)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="bg-black aspect-video flex items-center justify-center">
                {previewVideo.url ? (
                  <video
                    src={previewVideo.url}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <p className="text-xs text-slate-400 font-semibold">
                    Recording video URL not available yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
