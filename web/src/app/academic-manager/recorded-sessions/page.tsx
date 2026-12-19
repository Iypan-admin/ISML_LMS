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
  Search,
  Download,
  Eye,
  Video,
  FileText,
  Calendar as CalendarIcon,
  X,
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
  const { isSchoolMode } = useCollege();
  const [sessions, setSessions] = useState<RecordedSession[]>([]);
  const [studyMaterials, setStudyMaterials] = useState<
    Array<{ title: string; type: string; url: string; sessionNumber: number; level: string }>
  >([]);

  useEffect(() => {
    fetch('/api/portals/curriculum-sessions', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const rows = Array.isArray(json?.data) ? json.data : [];
        const mats: Array<{ title: string; type: string; url: string; sessionNumber: number; level: string }> = [];
        rows.forEach((row: any) => {
          let parsed: any = null;
          try {
            parsed =
              typeof row.content === 'string' && row.content.trim().startsWith('{')
                ? JSON.parse(row.content)
                : null;
          } catch {}
          const url = row.fileUrl || parsed?.mediaUrl || '';
          if (url) {
            mats.push({
              title: parsed?.downloadLabel || row.sessionTitle || `Session ${row.sessionNumber} Material`,
              type:
                parsed?.mediaType ||
                (url.toLowerCase().endsWith('.ppt') || url.toLowerCase().endsWith('.pptx') ? 'PPT' : 'PDF'),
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

  // Fetch real recordings
  useEffect(() => {
    const fetchRecordings = async () => {
      try {
        const res = await fetch('/api/live-classes/recordings/all', { cache: 'no-store' });
        const json = await res.json();
        const list = Array.isArray(json) ? json : json?.data || [];

        const mapped: RecordedSession[] = list.map((rec: any, idx: number) => {
          const recDate = rec.recordedDate ? new Date(rec.recordedDate) : new Date();
          const validDate = !isNaN(recDate.getTime());
          const dateStr = validDate
            ? recDate.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
            : rec.recordedDate || '13 Nov 2026';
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
            batchName,
            batchCode: isSchool ? 'BAT-SIVA-FR' : batchName.includes('Evening') ? 'BAT-SAMPLE-EVNG' : 'BAT-SAMPLE-MRNG',
            instructorName: rec.instructorName || rec.tutorName || 'Unassigned',
            recordedDate: dateStr,
            recordedDay: dayStr,
            durationMins: rec.durationMins || 90,
            fileResolution: rec.fileResolution || '720p HD',
            viewsCount: rec.viewsCount || 1,
            videoUrl: rec.videoUrl || '',
            campusName,
          };
        });

        setSessions(mapped);
      } catch {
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
    return Array.from(new Set(sessions.map((s) => s.batchName)));
  }, [sessions]);

  const handleOpenVideo = (session: RecordedSession) => {
    setPreviewSession(session);
  };

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 font-sans">
      <div className="space-y-3">
        <Breadcrumbs items={[{ label: 'Teaching & Learning' }, { label: 'Class Recordings' }]} />
        <CollegeFilterBar className="!bg-[#FFFDF5] !border-2 !border-[#0D1B3E] !shadow-[3px_3px_0px_#0D1B3E]" />
      </div>

      {/* Header Banner */}
      <section className="bg-[#FFFDF5] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#EDE9FE] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <FileVideo className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] tracking-tight">
              Class Recordings &amp; Materials
            </h1>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
              Watch previous online class recordings and view class study materials.
            </p>
          </div>
        </div>

        {/* View Switcher: Recordings vs Materials */}
        <div className="bg-[#FEF9E7] p-1 rounded-xl flex items-center border-2 border-[#0D1B3E] text-xs font-extrabold self-start lg:self-auto w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('RECORDINGS')}
            className={`min-h-[36px] flex-1 sm:flex-initial px-3 py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'RECORDINGS'
                ? 'bg-[#0D1B3E] text-[#FFFBEB]'
                : 'text-[#0D1B3E]/75 hover:text-[#0D1B3E]'
            }`}
          >
            <Video className="w-3.5 h-3.5 shrink-0" />
            <span>Recordings ({filteredSessions.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('MATERIALS')}
            className={`min-h-[36px] flex-1 sm:flex-initial px-3 py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'MATERIALS'
                ? 'bg-[#0D1B3E] text-[#FFFBEB]'
                : 'text-[#0D1B3E]/75 hover:text-[#0D1B3E]'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Study Materials ({studyMaterials.length})</span>
          </button>
        </div>
      </section>

      {/* Filter and Search Bar */}
      <section className="bg-[#FEF9E7] p-3 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search classes by topic, batch or tutor..."
            aria-label="Search recorded sessions"
            className="w-full min-h-[38px] pl-9 pr-8 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-[#FEF3C7] text-[#0D1B3E]/70 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Batch Filter Dropdown */}
        <div className="flex items-center gap-1.5 px-3 min-h-[38px] bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold text-[#0D1B3E] w-full sm:w-auto">
          <Users className="w-3.5 h-3.5 text-[#0D1B3E] shrink-0" />
          <span>Batch:</span>
          <select
            value={selectedBatchFilter}
            onChange={(e) => setSelectedBatchFilter(e.target.value)}
            className="bg-transparent border-0 text-xs font-extrabold text-[#0D1B3E] focus:outline-none cursor-pointer pr-1 flex-1 sm:flex-initial"
          >
            <option value="ALL">All Batches</option>
            {batchOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* RECORDINGS VIEW */}
      {activeTab === 'RECORDINGS' ? (
        filteredSessions.length === 0 ? (
          <div className="p-10 text-center bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-2">
            <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] flex items-center justify-center mx-auto mb-2">
              <FileVideo className="w-5 h-5 text-[#0D1B3E]" />
            </div>
            <h3 className="text-sm font-extrabold text-[#0D1B3E]">No recordings found</h3>
            <p className="text-xs text-[#0D1B3E]/70 max-w-sm mx-auto">
              Completed live class recordings will appear here automatically for review.
            </p>
          </div>
        ) : (
          <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
            {/* Mobile Compact List */}
            <div className="sm:hidden divide-y-2 divide-[#0D1B3E]/15">
              {filteredSessions.map((session) => (
                <div
                  key={session.id}
                  className="p-3.5 space-y-2.5 hover:bg-[#FEF9E7]/80 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/50">
                        {session.batchName}
                      </span>
                      <h3 className="text-sm font-extrabold text-[#0D1B3E] line-clamp-2">
                        {session.sessionTitle}
                      </h3>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#0D1B3E]/75">
                    <span className="inline-flex items-center gap-1">
                      <CalendarIcon className="w-3 h-3 shrink-0" />
                      {session.recordedDay}, {session.recordedDate}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 shrink-0" />
                      {session.durationMins} Mins
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenVideo(session)}
                    className="min-h-[38px] w-full px-3 py-1.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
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
                  <tr className="border-b-2 border-[#0D1B3E] bg-[#FEF9E7] text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider">
                    <th className="py-3.5 px-4">Batch / Course</th>
                    <th className="py-3.5 px-4">Topic</th>
                    <th className="py-3.5 px-4">Date &amp; Time</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0D1B3E]/15 text-xs">
                  {filteredSessions.map((session) => (
                    <tr
                      key={session.id}
                      className="hover:bg-[#FEF9E7]/85 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/50">
                          {session.batchName}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-extrabold text-[#0D1B3E] line-clamp-1">
                          {session.sessionTitle}
                        </div>
                        <div className="text-[11px] font-semibold text-[#0D1B3E]/70 mt-0.5">
                          {session.instructorName}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-[#0D1B3E] font-bold">
                        <div className="flex items-center gap-1.5">
                          <CalendarIcon className="w-3.5 h-3.5" />
                          <span>
                            {session.recordedDay}, {session.recordedDate}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#0D1B3E]/65 mt-0.5 flex items-center gap-1 font-semibold">
                          <Clock className="w-3 h-3" />
                          <span>{session.durationMins} Mins</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenVideo(session)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold cursor-pointer transition-all"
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
          </section>
        )
      ) : /* STUDY MATERIALS VIEW (Real DB Data) */
      studyMaterials.length === 0 ? (
        <div className="bg-[#FFFDF5] p-10 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-center text-xs font-bold text-[#0D1B3E]/75">
          No study materials uploaded in Curriculum yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {studyMaterials.map((item, idx) => (
            <div
              key={idx}
              className="p-4 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] hover:-translate-y-0.5 transition-all flex flex-col justify-between space-y-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-[#D1FAE5] text-[#0D1B3E] border border-[#0D1B3E]">
                    {item.type} DOCUMENT
                  </span>
                  <span className="text-[10px] font-extrabold text-[#0D1B3E]/75 font-mono">
                    {item.level} • Session {item.sessionNumber}
                  </span>
                </div>
                <h4 className="text-sm font-extrabold text-[#0D1B3E] line-clamp-2">{item.title}</h4>
              </div>
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold transition-all"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View Material</span>
              </a>
            </div>
          ))}
        </div>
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
        <div className="fixed inset-0 bg-[#0D1B3E]/70 backdrop-blur-sm z-[130] flex items-center justify-center p-4">
          <div className="bg-[#FFFDF5] rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border-2 border-[#0D1B3E] shadow-[6px_6px_0px_#0D1B3E] font-sans">
            <div className="px-5 py-3.5 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-5 h-5 text-[#0D1B3E] shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-xs font-extrabold text-[#0D1B3E] line-clamp-1">{previewMaterial.title}</h3>
                  <p className="text-[11px] font-semibold text-[#0D1B3E]/70">
                    Tutor: {previewMaterial.instructorName} • {previewMaterial.batchName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                className="p-1.5 text-[#0D1B3E] rounded-lg border border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs text-[#0D1B3E] leading-relaxed">
              <div className="p-4 bg-[#D1FAE5] border-2 border-[#0D1B3E] rounded-xl space-y-1">
                <strong className="text-xs text-[#0D1B3E] block font-extrabold">Unit Lesson Overview</strong>
                <p className="text-[#0D1B3E]/80 font-medium">
                  Standard lesson notes and study reference prepared for {previewMaterial.batchName}.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-extrabold text-[#0D1B3E] text-xs">1. Key Phrases &amp; Vocabulary</h4>
                <p className="font-medium text-[#0D1B3E]/80">
                  Essential conversational vocabulary and grammar rules covered in the live session.
                </p>
              </div>
            </div>

            <div className="p-3 bg-[#FEF9E7] border-t-2 border-[#0D1B3E] flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#0D1B3E]/70">{previewMaterial.size}</span>
              <button
                type="button"
                onClick={() => {
                  showSuccess(`Downloaded "${previewMaterial.title}"`);
                  setPreviewMaterial(null);
                }}
                className="min-h-[38px] px-3.5 py-1.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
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
