// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER: RECORDED CLASS SESSIONS
// (/academic-manager/recorded-sessions)
// Clean, organized video archives of completed live classes and study materials
// ============================================================================

"use client";

import React, { useState, useMemo, useEffect } from 'react';
import {
  FileVideo,
  Play,
  Clock,
  Users,
  BookOpen,
  Search,
  Download,
  Eye,
  CheckCircle2,
  Video,
  FileText,
  Calendar as CalendarIcon,
  X,
  ZoomIn,
  ZoomOut,
  ChevronRight,
  Radio,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import RecordingPlayerModal from '@/components/live/RecordingPlayerModal';
import { useToast } from '@/context/ToastContext';
import { useCollege } from '@/context/CollegeContext';

interface RecordedSession {
  id: string;
  sessionTitle: string;
  courseName: string;
  batchName: string;
  batchCode: string;
  instructorName: string;
  recordedDate: string;
  recordedDay: string;
  durationMins: number;
  fileResolution: string;
  viewsCount: number;
  videoUrl: string;
  campusName: string;
  institutionId?: string;
}

export default function AcademicManagerRecordedSessionsPage() {
  const { showSuccess } = useToast();
  const { isSchoolMode, selectedCollegeId, isOverall } = useCollege();
  const [sessions, setSessions] = useState<RecordedSession[]>([]);
  const [studyMaterials, setStudyMaterials] = useState<Array<{ title: string; type: string; url: string; sessionNumber: number; level: string }>>([]);

  useEffect(() => {
    fetch('/api/portals/curriculum-sessions', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const rows = Array.isArray(json?.data) ? json.data : [];
        const mats: Array<{ title: string; type: string; url: string; sessionNumber: number; level: string }> = [];
        rows.forEach((row: any) => {
          let parsed: any = null;
          try { parsed = typeof row.content === 'string' && row.content.trim().startsWith('{') ? JSON.parse(row.content) : null; } catch {}
          const url = row.fileUrl || parsed?.mediaUrl || '';
          if (url) {
            mats.push({
              title: parsed?.downloadLabel || row.sessionTitle || `Session ${row.sessionNumber} Material`,
              type: parsed?.mediaType || (url.toLowerCase().endsWith('.ppt') || url.toLowerCase().endsWith('.pptx') ? 'PPT' : 'PDF'),
              url,
              sessionNumber: row.sessionNumber || 1,
              level: row.cefrLevel || 'A1',
            });
          }
        });
        setStudyMaterials(mats);
      })
      .catch(() => {});
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<'RECORDINGS' | 'MATERIALS'>('RECORDINGS');
  const [previewSession, setPreviewSession] = useState<RecordedSession | null>(null);
  const [previewMaterial, setPreviewMaterial] = useState<{
    title: string;
    type: 'PDF' | 'PPT' | 'DOC';
    size: string;
    courseName: string;
    batchName: string;
    instructorName: string;
    date: string;
  } | null>(null);
  const [readerZoom, setReaderZoom] = useState(100);

  // Fetch real recordings
  useEffect(() => {
    const fetchRecordings = async () => {
      try {
        const res = await fetch('/api/live-classes/recordings/all', { cache: 'no-store' });
        const json = await res.json();
        const list = Array.isArray(json) ? json : json?.data || [];

        // Map genuine recordings
        const mapped: RecordedSession[] = list.map((rec: any, idx: number) => {
          const recDate = rec.recordedDate ? new Date(rec.recordedDate) : new Date();
          const validDate = !isNaN(recDate.getTime());
          const dateStr = validDate
            ? recDate.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
            : (rec.recordedDate || '13 Nov 2026');
          const dayStr = validDate
            ? recDate.toLocaleDateString('en-US', { weekday: 'long' })
            : 'Friday';

          const batchName = rec.batchName || 'Morning Batch';
          const isSchool = batchName.toLowerCase().includes('school') || batchName.includes('Sivakasi');
          const campusName = isSchool
            ? 'Sivakasi Lions Matriculation Higher Secondary School'
            : 'The American College';

          return {
            id: rec.id || `rec_${idx}`,
            sessionTitle: rec.sessionTopic || 'Sample Course — Live Interactive Studio',
            courseName: 'Sample Course',
            batchName: batchName,
            batchCode: isSchool ? 'BAT-SIVA-FR' : batchName.includes('Evening') ? 'BAT-SAMPLE-EVNG' : 'BAT-SAMPLE-MRNG',
            instructorName: rec.instructorName || rec.tutorName || 'Unassigned',
            recordedDate: dateStr,
            recordedDay: dayStr,
            durationMins: rec.durationMins || 90,
            fileResolution: rec.fileResolution || '720p HD',
            viewsCount: rec.viewsCount || 1,
            videoUrl: rec.videoUrl || '',
            campusName: campusName,
          };
        });

        setSessions(mapped);
      } catch (err) {
        setSessions([]);
      }
    };

    fetchRecordings();
  }, []);

  // Filter based on School vs College and Search
  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const isSchool =
        s.batchName.toLowerCase().includes('school') ||
        s.batchName.includes('Sivakasi') ||
        s.campusName.includes('School');

      if (isSchoolMode && !isSchool) return false;
      if (!isSchoolMode && isSchool) return false;

      if (selectedBatchFilter !== 'ALL' && s.batchName !== selectedBatchFilter) {
        return false;
      }

      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        return (
          s.sessionTitle.toLowerCase().includes(q) ||
          s.batchName.toLowerCase().includes(q) ||
          s.instructorName.toLowerCase().includes(q) ||
          s.recordedDay.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sessions, isSchoolMode, selectedBatchFilter, searchQuery]);

  // Distinct batch list for dropdown
  const batchOptions = useMemo(() => {
    const list = Array.from(new Set(sessions.map((s) => s.batchName)));
    return list;
  }, [sessions]);

  const handleOpenVideo = (session: RecordedSession) => {
    setPreviewSession(session);
  };

  return (
    <div className="space-y-5 pb-8 font-sans">
      <Breadcrumbs items={[{ label: 'Teaching & Learning' }, { label: 'Class Recordings' }]} />

      <CollegeFilterBar />

      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600 border border-purple-100">
            <FileVideo className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0B2447] tracking-tight">
              Class Recordings & Materials
            </h1>
            <p className="text-xs text-slate-500">
              Watch previous online class recordings and view class study materials.
            </p>
          </div>
        </div>

        {/* View Switcher: Recordings vs Materials */}
        <div className="bg-slate-100 p-1 rounded-xl flex items-center border border-slate-200 text-xs font-semibold self-start sm:self-auto">
          <button
            onClick={() => setActiveTab('RECORDINGS')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'RECORDINGS'
                ? 'bg-white text-purple-700 shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Class Recordings ({filteredSessions.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('MATERIALS')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'MATERIALS'
                ? 'bg-white text-emerald-700 shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Study Materials</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search classes by topic, batch or tutor..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
          />
        </div>

        {/* Batch Filter Dropdown */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700">
            <Users className="w-3.5 h-3.5 text-slate-500" />
            <span>Batch:</span>
            <select
              value={selectedBatchFilter}
              onChange={(e) => setSelectedBatchFilter(e.target.value)}
              className="bg-transparent border-0 text-xs font-bold text-slate-900 focus:outline-none cursor-pointer pr-1"
            >
              <option value="ALL">All Batches</option>
              {batchOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* RECORDINGS VIEW */}
      {activeTab === 'RECORDINGS' ? (
        filteredSessions.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 space-y-2">
            <FileVideo className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-800">No recordings found</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Completed live class recordings will appear here automatically for review.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            {/* Mobile Compact List */}
            <div className="sm:hidden divide-y divide-slate-100">
              {filteredSessions.map((session) => (
                <div
                  key={session.id}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <span className="inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      {session.batchName}
                    </span>
                    <h3 className="text-sm font-bold text-[#0B2447] truncate">
                      {session.sessionTitle}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <CalendarIcon className="w-3 h-3 text-purple-600 shrink-0" />
                      <span>
                        {session.recordedDay}, {session.recordedDate}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleOpenVideo(session)}
                    className="shrink-0 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>View Recording</span>
                  </button>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Batch / Course</th>
                    <th className="py-3 px-4">Topic</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSessions.map((session) => (
                    <tr
                      key={session.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          {session.batchName}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#0B2447] line-clamp-1">
                          {session.sessionTitle}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {session.instructorName}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700 font-medium">
                        <div className="flex items-center gap-1.5">
                          <CalendarIcon className="w-3.5 h-3.5 text-purple-600" />
                          <span>
                            {session.recordedDay}, {session.recordedDate}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{session.durationMins} Mins</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <button
                          onClick={() => handleOpenVideo(session)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-2xs"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>View Recording</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        /* STUDY MATERIALS VIEW (Real DB Data) */
        studyMaterials.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            No study materials uploaded in Curriculum yet.
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {studyMaterials.map((item, idx) => (
            <div
              key={idx}
              className="p-4 bg-white rounded-2xl border border-slate-200 hover:border-emerald-300 hover:shadow-md transition-all flex flex-col justify-between space-y-3"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    {item.type} DOCUMENT
                  </span>
                  <span className="text-[10px] font-bold text-slate-500 font-mono">
                    {item.level} • Session {item.sessionNumber}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-slate-900 line-clamp-2">{item.title}</h4>
              </div>
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View Material</span>
              </a>
            </div>
          ))}
        </div>
        )
      )}

      {/* Video Playback Modal */}
      {previewSession && (
        <RecordingPlayerModal
          isOpen={!!previewSession}
          onClose={() => setPreviewSession(null)}
          title={previewSession.sessionTitle}
          subtitle={`${previewSession.batchName} • ${previewSession.instructorName}`}
          videoUrl={previewSession.videoUrl}
        />
      )}

      {/* Document Reader Modal */}
      {previewMaterial && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[130] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 font-sans">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="text-xs font-bold text-slate-900 line-clamp-1">{previewMaterial.title}</h3>
                  <p className="text-[11px] text-slate-500">Tutor: {previewMaterial.instructorName} • {previewMaterial.batchName}</p>
                </div>
              </div>
              <button
                onClick={() => setPreviewMaterial(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs text-slate-700 leading-relaxed">
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1">
                <strong className="text-xs text-emerald-900 block font-bold">Unit Lesson Overview</strong>
                <p className="text-slate-600">Standard lesson notes and study reference prepared for {previewMaterial.batchName}.</p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-900 text-xs">1. Key Phrases & Vocabulary</h4>
                <p>Essential conversational vocabulary and grammar rules covered in the live session.</p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">{previewMaterial.size}</span>
              <button
                onClick={() => {
                  showSuccess(`Downloaded "${previewMaterial.title}"`);
                  setPreviewMaterial(null);
                }}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Document</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
