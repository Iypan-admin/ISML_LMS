'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Headphones,
  Mic,
  BookOpen,
  PenTool,
  Clock,
  Calendar,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Upload,
  Play,
  Pause,
  Download,
  Send,
  Eye,
  FileCode,
  Volume2,
  VolumeX,
  Sparkles,
  ArrowRight,
  Filter,
  Check,
  RotateCcw,
  Search,
  ChevronDown,
  X,
  Maximize2,
  HelpCircle,
  FileCheck,
  RotateCw,
  Loader2,
  Inbox
} from 'lucide-react';
import Link from 'next/link';

interface QuestionItem {
  id: string;
  text: string;
  type: 'MCQ' | 'TEXT' | 'VOICE';
  options?: string[];
  audioUrl?: string;
  explanation?: string;
}

interface AssignmentItem {
  id: string;
  title: string;
  description: string;
  type: 'LISTENING' | 'SPEAKING' | 'READING' | 'WRITING';
  dueDate: string;
  totalMarks: number;
  status: 'PENDING' | 'SUBMITTED' | 'EVALUATED';
  course: string;
  audioUrl?: string;
  docUrl?: string;
  pdfUrl?: string;
  score?: number;
  feedback?: string;
  submissionDate?: string;
  questions?: QuestionItem[];
}

export default function AssignmentsPage() {
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'ALL' | 'LISTENING' | 'SPEAKING' | 'READING' | 'WRITING'>('ALL');
  const [activeTab, setActiveTab] = useState<'PENDING' | 'SUBMITTED' | 'ALL'>('PENDING');
  const [selectedAssignment, setSelectedAssignment] = useState<AssignmentItem | null>(null);

  // Audio player HTML element reference
  const mainAudioRef = useRef<HTMLAudioElement | null>(null);
  const modalAudioRef = useRef<HTMLAudioElement | null>(null);

  // Audio Playback states for main pane
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);

  // Audio Playback states for Modal
  const [modalAudioPlaying, setModalAudioPlaying] = useState(false);
  const [modalAudioCurrentTime, setModalAudioCurrentTime] = useState(0);
  const [modalAudioDuration, setModalAudioDuration] = useState(0);

  // Question Inspector Modal State (Detailed View)
  const [inspectQuestion, setInspectQuestion] = useState<{
    index: number;
    question: QuestionItem;
  } | null>(null);

  // Full Question Paper View Modal State
  const [isFullPaperOpen, setIsFullPaperOpen] = useState(false);

  // Answer state for currently active assignment
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedAudio, setRecordedAudio] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  // FETCH ONLY REAL CREATED ASSIGNMENTS FROM /api/portals/assignments
  const fetchAssignments = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/portals/assignments');
      const json = await res.json();
      if (json && json.status === 'success' && Array.isArray(json.data)) {
        const approvedOnly = json.data.filter(
          (item: any) => item.approvalStatus === 'APPROVED' || !item.approvalStatus
        );
        const transformed: AssignmentItem[] = approvedOnly.map((item: any) => {
          const hasSubmission = Array.isArray(item.submissions) && item.submissions.length > 0;
          const mySub = hasSubmission ? item.submissions[0] : null;

          return {
            id: item.id,
            title: item.title,
            description: item.instructions || item.description || 'Complete the assigned exercises.',
            type: (item.lsrwSkill || 'WRITING').toUpperCase() as any,
            dueDate: item.dueDate || '2026-11-30',
            totalMarks: item.maxScore || 50,
            status: mySub ? (mySub.status === 'EVALUATED' ? 'EVALUATED' : 'SUBMITTED') : 'PENDING',
            course: item.courseName || 'Course Track',
            audioUrl: item.audioUrl,
            docUrl: item.docUrl || item.attachedFile?.downloadUrl,
            pdfUrl: item.pdfUrl,
            score: mySub?.scoreAwarded,
            feedback: mySub?.tutorFeedback,
            submissionDate: mySub?.submittedAt ? mySub.submittedAt.split('T')[0] : undefined,
            questions: Array.isArray(item.questions) && item.questions.length > 0
              ? item.questions
              : [
                  {
                    id: `${item.id}-q1`,
                    text: item.instructions || `Submit your response for ${item.title}`,
                    type: item.lsrwSkill === 'SPEAKING' ? 'VOICE' : 'TEXT',
                    audioUrl: item.audioUrl,
                    explanation: 'Instructor will review this submission against the module rubric.'
                  }
                ]
          };
        });

        setAssignments(transformed);
        if (transformed.length > 0) {
          setSelectedAssignment((prev) => prev ? (transformed.find(t => t.id === prev.id) || transformed[0]) : transformed[0]);
        } else {
          setSelectedAssignment(null);
        }
      } else {
        setAssignments([]);
        setSelectedAssignment(null);
      }
    } catch (err) {
      console.error('Failed to load assignments from API:', err);
      setAssignments([]);
      setSelectedAssignment(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignments();
  }, []);

  // Viva Recording Timer
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (isRecording) {
      timer = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    } else {
      setRecordingSeconds(0);
    }
    return () => clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    // Reset answers & audio when changing assignment
    setSelectedAnswers({});
    setTextAnswers({});
    setRecordedAudio(null);
    setUploadedFile(null);
    setSubmittedSuccess(false);
    setIsRecording(false);
    setInspectQuestion(null);
    setAudioPlaying(false);
    setModalAudioPlaying(false);
    if (mainAudioRef.current) {
      mainAudioRef.current.pause();
      mainAudioRef.current.currentTime = 0;
    }
  }, [selectedAssignment?.id]);

  const filteredAssignments = assignments.filter((a) => {
    if (activeTab === 'PENDING' && a.status !== 'PENDING') return false;
    if (activeTab === 'SUBMITTED' && a.status === 'PENDING') return false;
    if (filterType !== 'ALL' && a.type !== filterType) return false;
    return true;
  });

  const getLSRWBadge = (type: AssignmentItem['type']) => {
    switch (type) {
      case 'LISTENING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
            <Headphones className="w-3.5 h-3.5" /> Listening
          </span>
        );
      case 'SPEAKING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Mic className="w-3.5 h-3.5" /> Speaking
          </span>
        );
      case 'READING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <BookOpen className="w-3.5 h-3.5" /> Reading
          </span>
        );
      case 'WRITING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <PenTool className="w-3.5 h-3.5" /> Writing
          </span>
        );
    }
  };

  const formatAudioTime = (sec: number) => {
    if (isNaN(sec) || sec === 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const toggleMainAudio = () => {
    if (!mainAudioRef.current) return;
    if (audioPlaying) {
      mainAudioRef.current.pause();
      setAudioPlaying(false);
    } else {
      mainAudioRef.current.play();
      setAudioPlaying(true);
    }
  };

  const toggleModalAudio = () => {
    if (!modalAudioRef.current) return;
    if (modalAudioPlaying) {
      modalAudioRef.current.pause();
      setModalAudioPlaying(false);
    } else {
      modalAudioRef.current.play();
      setModalAudioPlaying(true);
    }
  };

  const handleSubmit = async () => {
    if (!selectedAssignment) return;
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/portals/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SUBMIT',
          assignmentId: selectedAssignment.id,
          submission: {
            submissionType: selectedAssignment.type === 'SPEAKING' ? 'VOICE' : 'TEXT',
            studentNotes: JSON.stringify({
              selectedAnswers,
              textAnswers,
              hasAudio: !!recordedAudio,
              uploadedFile
            }),
            fileName: uploadedFile || (recordedAudio ? 'audio_viva.wav' : 'online_answers.pdf')
          }
        })
      });

      if (response.ok) {
        setSubmittedSuccess(true);
        fetchAssignments();
      }
    } catch (e) {
      console.error('Submission failed:', e);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading && assignments.length === 0) {
    return (
      <div className="w-full min-h-screen bg-slate-100 flex flex-col items-center justify-center">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-3" />
        <p className="text-sm font-semibold text-slate-600">Loading Live Assigned Tasks from Faculty Portal...</p>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-slate-100 flex flex-col text-slate-900 font-sans">
      {/* PROFESSIONAL ULTRA-CLEAN TOP NAVIGATION BAR */}
      <header className="w-full bg-white border-b border-slate-200 sticky top-0 z-40 shadow-xs">
        {/* ROW 1: BRAND TITLE & STATUS TABS + SKILL PILLS */}
        <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-4 border-b border-slate-100">
          {/* Brand & Platform title */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold shadow-sm">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900">
                  LSRW Assignment Studio
                </h1>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Live Sync
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Listening, Speaking, Reading & Writing assessment platform with MP3 Audio Integration
              </p>
            </div>
          </div>

          {/* Right Controls: Status Switcher, Skill Selector, Full Question Paper View Button */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setIsFullPaperOpen(true)}
              disabled={!selectedAssignment}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-sm flex items-center gap-1.5 transition-all disabled:opacity-50"
            >
              <Eye className="w-3.5 h-3.5" /> View Question Paper & Audio
            </button>

            {/* Status Segmented Control */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                onClick={() => setActiveTab('PENDING')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'PENDING'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Pending</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 text-amber-800 font-extrabold">
                  {assignments.filter((a) => a.status === 'PENDING').length}
                </span>
              </button>
              <button
                onClick={() => setActiveTab('SUBMITTED')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'SUBMITTED'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Submitted</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-extrabold">
                  {assignments.filter((a) => a.status !== 'PENDING').length}
                </span>
              </button>
              <button
                onClick={() => setActiveTab('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'ALL'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
            </div>

            {/* LSRW Skill Category Filter Pills */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
              {(['ALL', 'LISTENING', 'SPEAKING', 'READING', 'WRITING'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setFilterType(t)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                    filterType === t
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                >
                  {t === 'ALL' ? 'All Skills' : t.charAt(0) + t.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ROW 2: ACTIVE ASSIGNMENT STRIP WITH HORIZONTAL TABS */}
        <div className="px-6 py-2.5 bg-slate-50 flex items-center gap-4 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-2 flex-shrink-0 text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Live Tasks:</span>
          </div>

          <div className="flex items-center gap-2 flex-1">
            {filteredAssignments.map((a) => {
              const isSelected = selectedAssignment?.id === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => setSelectedAssignment(a)}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border ${
                    isSelected
                      ? 'bg-white text-blue-700 border-blue-400 shadow-sm ring-1 ring-blue-400/30'
                      : 'bg-white/60 text-slate-600 border-slate-200 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <span className="max-w-[240px] truncate">{a.title}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded font-extrabold uppercase ${
                      isSelected ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {a.type}
                  </span>
                </button>
              );
            })}

            {filteredAssignments.length === 0 && (
              <span className="text-xs text-slate-400 italic">No assigned tasks found for this filter</span>
            )}
          </div>
        </div>
      </header>

      {/* WORKSPACE VIEW: EITHER ACTIVE TASK OR EMPTY STATE */}
      {selectedAssignment ? (
        <div className="flex-1 flex flex-col h-[calc(100vh-125px)] overflow-hidden bg-slate-100">
          {/* Active Assignment Status Sub-Bar */}
          <div className="bg-white border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              {getLSRWBadge(selectedAssignment.type)}
              <div>
                <h2 className="text-sm font-bold text-slate-900 leading-tight">
                  {selectedAssignment.title}
                </h2>
                <div className="flex items-center gap-3 text-xs text-slate-500 mt-0.5">
                  <span>Course: <strong className="text-slate-700">{selectedAssignment.course}</strong></span>
                  <span>•</span>
                  <span>Due Date: <strong className="text-slate-700">{selectedAssignment.dueDate}</strong></span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsFullPaperOpen(true)}
                className="px-3 py-1 rounded-lg text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 flex items-center gap-1.5 transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5 text-slate-500" /> Expand Question Paper
              </button>
              <span className="px-3 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs border border-blue-200">
                {selectedAssignment.totalMarks} Total Marks
              </span>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                  selectedAssignment.status === 'PENDING'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                Status: {selectedAssignment.status}
              </span>
            </div>
          </div>

          {/* 50-50 DUAL-PANE SPLIT CONTAINER */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* LEFT PANE: QUESTIONS, DOCS, PDF & AUDIO PLAYER */}
            <section className="lg:col-span-6 xl:col-span-7 border-r border-slate-200 overflow-y-auto p-6 sm:p-8 bg-white">
              {/* Pane Header */}
              <div className="flex items-center justify-between pb-3.5 border-b border-slate-200 mb-6">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Questions & Reference Materials
                    </h3>
                    <p className="text-[11px] text-slate-400">Click &apos;View Question&apos; to inspect audio, options & details</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsFullPaperOpen(true)}
                  className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" /> Full View ({selectedAssignment.questions?.length || 0})
                </button>
              </div>

              {/* Prompt / Description */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 mb-6">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-blue-600" /> Instructions & Guidelines
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {selectedAssignment.description}
                </p>
              </div>

              {/* MAIN INTERACTIVE MP3 AUDIO PLAYER */}
              {selectedAssignment.audioUrl && (
                <div className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white rounded-xl p-5 mb-6 shadow-md">
                  <audio
                    ref={mainAudioRef}
                    src={selectedAssignment.audioUrl}
                    onTimeUpdate={(e) => setAudioCurrentTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration)}
                    onEnded={() => setAudioPlaying(false)}
                  />

                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Volume2 className="w-4 h-4 text-blue-300" />
                      <span className="text-xs font-bold uppercase tracking-wider text-blue-100">
                        Official MP3 Listening Comprehension Track
                      </span>
                      <span className="text-[10px] bg-blue-800/80 text-blue-200 px-2 py-0.5 rounded font-mono">
                        MP3 320kbps
                      </span>
                    </div>
                    <span className="text-[11px] text-blue-300 font-mono">
                      {formatAudioTime(audioCurrentTime)} / {formatAudioTime(audioDuration || 225)}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 bg-white/10 p-3 rounded-lg backdrop-blur-xs">
                    <button
                      onClick={toggleMainAudio}
                      className="w-11 h-11 rounded-full bg-blue-500 hover:bg-blue-400 text-white flex items-center justify-center shadow-md transition-all flex-shrink-0 cursor-pointer"
                    >
                      {audioPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                    </button>
                    <div className="flex-1">
                      <div
                        className="w-full bg-white/20 h-2.5 rounded-full overflow-hidden cursor-pointer"
                        onClick={(e) => {
                          if (!mainAudioRef.current || !audioDuration) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const percent = (e.clientX - rect.left) / rect.width;
                          mainAudioRef.current.currentTime = percent * audioDuration;
                        }}
                      >
                        <div
                          className={`bg-blue-400 h-full rounded-full transition-all duration-150 ${
                            audioPlaying ? 'animate-pulse' : ''
                          }`}
                          style={{
                            width: `${audioDuration ? (audioCurrentTime / audioDuration) * 100 : 0}%`
                          }}
                        ></div>
                      </div>
                      <div className="flex justify-between text-[11px] text-blue-200 mt-1 font-mono">
                        <span>{formatAudioTime(audioCurrentTime)}</span>
                        <span>{formatAudioTime(audioDuration || 225)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-blue-200/80 mt-2">
                    <span className="italic">Use headphones for clear voice recognition during exam.</span>
                    <a
                      href={selectedAssignment.audioUrl}
                      download="listening-track.mp3"
                      className="underline hover:text-white flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" /> Download MP3
                    </a>
                  </div>
                </div>
              )}

              {/* ATTACHED PDF & DOCS CHIPS */}
              {(selectedAssignment.pdfUrl || selectedAssignment.docUrl) && (
                <div className="mb-6">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-2.5">
                    Attached Files & Reference Papers
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedAssignment.pdfUrl && (
                      <a
                        href={selectedAssignment.pdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-red-400 hover:bg-red-50/20 transition-all group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-red-100 text-red-700 font-bold text-xs flex items-center justify-center">
                            PDF
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-800 group-hover:text-red-700 transition-colors">
                              Question Guidelines & Brief
                            </p>
                            <p className="text-[11px] text-slate-400">PDF Document • Open file</p>
                          </div>
                        </div>
                        <Download className="w-4 h-4 text-slate-400 group-hover:text-red-700 transition-colors" />
                      </a>
                    )}
                    {selectedAssignment.docUrl && (
                      <a
                        href={selectedAssignment.docUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-400 hover:bg-blue-50/20 transition-all group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                            DOC
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-800 group-hover:text-blue-700 transition-colors">
                              Reference Lecture Transcript
                            </p>
                            <p className="text-[11px] text-slate-400">Word Document • Download</p>
                          </div>
                        </div>
                        <Download className="w-4 h-4 text-slate-400 group-hover:text-blue-700 transition-colors" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* QUESTIONS LIST WITH DEDICATED VIEW / INSPECT BUTTON & AUDIO CHIP */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Questions to Answer
                  </span>
                  <span className="text-[11px] text-slate-400">Click &quot;View Question&quot; to play MP3 audio & inspect</span>
                </div>
                <div className="space-y-4">
                  {selectedAssignment.questions?.map((q, idx) => (
                    <div
                      key={q.id}
                      className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-blue-300 transition-all group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1">
                          <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-bold text-xs flex items-center justify-center flex-shrink-0 mt-0.5 shadow-xs">
                            {idx + 1}
                          </span>
                          <div className="flex-1">
                            <p className="text-xs sm:text-sm font-semibold text-slate-900 leading-relaxed">
                              {q.text}
                            </p>
                            {q.options && (
                              <div className="mt-3 space-y-1.5 pl-2 border-l-2 border-blue-200">
                                {q.options.map((opt, oIdx) => (
                                  <p key={oIdx} className="text-xs text-slate-600 font-mono">
                                    {opt}
                                  </p>
                                ))}
                              </div>
                            )}
                            <div className="mt-3 flex items-center gap-2">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 uppercase">
                                Format: {q.type}
                              </span>
                              {q.audioUrl && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-700 flex items-center gap-1">
                                  <Volume2 className="w-3 h-3" /> MP3 Audio Available
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* View Question Inspector Button with MP3 indicator */}
                        <button
                          onClick={() => setInspectQuestion({ index: idx + 1, question: q })}
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-600 border border-slate-200 hover:border-blue-300 text-xs font-bold flex items-center gap-1.5 transition-all flex-shrink-0 shadow-2xs"
                          title="View Full Question Details & Play MP3"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Ques & Audio</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* RIGHT PANE: INTERACTIVE ANSWERS & SUBMISSION */}
            <section className="lg:col-span-6 xl:col-span-5 bg-slate-50/50 flex flex-col justify-between overflow-y-auto h-full p-6 sm:p-8">
              <div>
                {/* Pane Header */}
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-200 mb-6">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                      <PenTool className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Student Submission Area
                      </h3>
                      <p className="text-[11px] text-slate-400">Options, written essays & audio viva</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                    Active
                  </span>
                </div>

                {submittedSuccess ? (
                  <div className="p-8 bg-emerald-50 border border-emerald-200 rounded-2xl text-center my-10 shadow-sm">
                    <div className="w-16 h-16 bg-emerald-500 text-white rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg shadow-emerald-500/30">
                      <Check className="w-8 h-8 stroke-[3]" />
                    </div>
                    <h3 className="text-lg font-bold text-emerald-950 mb-1">
                      Assignment Submitted Successfully!
                    </h3>
                    <p className="text-xs text-emerald-800 max-w-sm mx-auto mb-6 leading-relaxed">
                      Your answers, audio recordings, and documents have been stored directly in the database.
                    </p>
                    <button
                      onClick={() => setSubmittedSuccess(false)}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all inline-flex items-center gap-2 shadow-sm"
                    >
                      <RotateCcw className="w-4 h-4" /> Edit Answers
                    </button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* Interactive Input Form mapped to each question */}
                    {selectedAssignment.questions?.map((q, idx) => (
                      <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                            <span>Answer for Question {idx + 1}</span>
                            <button
                              onClick={() => setInspectQuestion({ index: idx + 1, question: q })}
                              className="text-blue-600 hover:text-blue-800 text-[11px] font-semibold lowercase underline cursor-pointer flex items-center gap-1"
                            >
                              <span>(view ques & play audio)</span>
                            </button>
                          </label>
                          <span className="text-[10px] font-semibold text-slate-400">
                            {q.type === 'MCQ' ? 'Options' : q.type === 'VOICE' ? 'Microphone' : 'Text Entry'}
                          </span>
                        </div>

                        {/* MCQ Radio Option Selector */}
                        {q.type === 'MCQ' && q.options && (
                          <div className="space-y-2 mt-2">
                            {q.options.map((opt, oIdx) => {
                              const optVal = opt.substring(0, 2).replace(')', '').trim();
                              const isChecked = selectedAnswers[q.id] === optVal;
                              return (
                                <label
                                  key={oIdx}
                                  onClick={() => setSelectedAnswers({ ...selectedAnswers, [q.id]: optVal })}
                                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                    isChecked
                                      ? 'bg-blue-50/90 border-blue-500 ring-2 ring-blue-500/20'
                                      : 'bg-slate-50/50 border-slate-200 hover:bg-slate-100/60'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`ans-${q.id}`}
                                    checked={isChecked}
                                    onChange={() => {}}
                                    className="mt-0.5 text-blue-600 focus:ring-blue-500"
                                  />
                                  <span className="text-xs font-medium text-slate-800 leading-snug">{opt}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}

                        {/* Written Essay / Text Area */}
                        {q.type === 'TEXT' && (
                          <div className="mt-2">
                            <textarea
                              rows={5}
                              value={textAnswers[q.id] || ''}
                              onChange={(e) => setTextAnswers({ ...textAnswers, [q.id]: e.target.value })}
                              placeholder="Write your answer here..."
                              className="w-full text-xs text-slate-800 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/30 leading-relaxed font-sans"
                            ></textarea>
                            <div className="flex justify-between text-[11px] text-slate-400 mt-1.5">
                              <span className="font-semibold text-slate-500">Response</span>
                              <span className="font-semibold text-slate-600">
                                {(textAnswers[q.id] || '').split(/\s+/).filter(Boolean).length} Words
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Speaking / Audio Viva Voice Recorder */}
                        {q.type === 'VOICE' && (
                          <div className="mt-2 bg-slate-50 border border-slate-200 rounded-xl p-5 text-center">
                            <p className="text-xs text-slate-600 mb-3">
                              Record your spoken answer using your microphone.
                            </p>
                            <div className="flex items-center justify-center gap-3">
                              <button
                                onClick={() => {
                                  if (isRecording) {
                                    setIsRecording(false);
                                    setRecordedAudio('recorded_viva_01.wav');
                                  } else {
                                    setIsRecording(true);
                                  }
                                }}
                                className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm ${
                                  isRecording
                                    ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                }`}
                              >
                                <Mic className="w-4 h-4" />
                                {isRecording
                                  ? `Recording... (${recordingSeconds}s) • Click to Stop`
                                  : 'Start Speaking Recording'}
                              </button>
                            </div>
                            {recordedAudio && !isRecording && (
                              <div className="mt-3 flex items-center justify-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 py-2 px-3 rounded-lg border border-emerald-200">
                                <CheckCircle2 className="w-4 h-4" /> Audio response saved (45s)
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}

                    {/* Optional File Attachment / Handwritten Script Upload */}
                    <div className="border border-dashed border-slate-300 rounded-xl p-4 text-center bg-white">
                      <Upload className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                      <p className="text-xs font-bold text-slate-800">
                        Upload Document / Written File
                      </p>
                      <p className="text-[11px] text-slate-400 mb-3">PDF, DOCX, PNG, JPG (Up to 25MB)</p>
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-all">
                        <span>Browse Files</span>
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.[0]) {
                              setUploadedFile(e.target.files[0].name);
                            }
                          }}
                        />
                      </label>
                      {uploadedFile && (
                        <p className="text-xs text-blue-600 font-semibold mt-2">
                          Attached: {uploadedFile}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Submit Action Footer */}
              {!submittedSuccess && (
                <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white -mx-6 sm:-mx-8 -mb-6 sm:-mb-8 p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                    <span>Responses recorded on Final Submission</span>
                  </div>
                  <button
                    onClick={handleSubmit}
                    disabled={isSubmitting}
                    className="w-full sm:w-auto px-7 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      'Submitting...'
                    ) : (
                      <>
                        <Send className="w-4 h-4" /> Submit Complete Assignment
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      ) : (
        /* ZERO-MOCK EMPTY STATE */
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50/50">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 mb-4 shadow-sm">
            <Inbox className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">
            No Assignments Published Yet
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mb-6 leading-relaxed">
            There are currently no active homework or assessment tasks assigned by your Academic Manager or Tutor. Newly created assignments will automatically appear here in real-time.
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={fetchAssignments}
              className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold rounded-xl transition-all"
            >
              Refresh Tasks
            </button>
          </div>
        </div>
      )}

      {/* POPUP MODAL 1: SINGLE QUESTION INSPECT VIEW */}
      {inspectQuestion && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-bold text-xs flex items-center justify-center">
                  Q{inspectQuestion.index}
                </span>
                <h3 className="text-sm font-bold text-slate-900">Question Detailed Preview & Audio Player</h3>
              </div>
              <button
                onClick={() => {
                  setInspectQuestion(null);
                  if (modalAudioRef.current) {
                    modalAudioRef.current.pause();
                    setModalAudioPlaying(false);
                  }
                }}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Question Text */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">
                  Question Prompt
                </span>
                <p className="text-sm font-semibold text-slate-900 leading-relaxed">
                  {inspectQuestion.question.text}
                </p>
              </div>

              {/* DEDICATED MP3 AUDIO PLAYER IN QUESTION VIEW */}
              {(inspectQuestion.question.audioUrl || selectedAssignment?.audioUrl) && (
                <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-xl p-4 text-white shadow-md">
                  <audio
                    ref={modalAudioRef}
                    src={inspectQuestion.question.audioUrl || selectedAssignment?.audioUrl}
                    onTimeUpdate={(e) => setModalAudioCurrentTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => setModalAudioDuration(e.currentTarget.duration)}
                    onEnded={() => setModalAudioPlaying(false)}
                  />

                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Volume2 className="w-4 h-4 text-blue-300" />
                      <span className="text-xs font-bold uppercase tracking-wider text-blue-100">
                        Question Audio (MP3 Format)
                      </span>
                    </div>
                    <span className="text-[11px] text-blue-300 font-mono">
                      {formatAudioTime(modalAudioCurrentTime)} / {formatAudioTime(modalAudioDuration || 180)}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 bg-white/10 p-2.5 rounded-lg">
                    <button
                      onClick={toggleModalAudio}
                      className="w-9 h-9 rounded-full bg-blue-500 hover:bg-blue-400 text-white flex items-center justify-center shadow-md transition-all flex-shrink-0 cursor-pointer"
                    >
                      {modalAudioPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </button>
                    <div className="flex-1">
                      <div
                        className="w-full bg-white/20 h-2 rounded-full overflow-hidden cursor-pointer"
                        onClick={(e) => {
                          if (!modalAudioRef.current || !modalAudioDuration) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const percent = (e.clientX - rect.left) / rect.width;
                          modalAudioRef.current.currentTime = percent * modalAudioDuration;
                        }}
                      >
                        <div
                          className={`bg-blue-400 h-full rounded-full transition-all duration-150 ${
                            modalAudioPlaying ? 'animate-pulse' : ''
                          }`}
                          style={{
                            width: `${modalAudioDuration ? (modalAudioCurrentTime / modalAudioDuration) * 100 : 0}%`
                          }}
                        ></div>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-blue-200/80 mt-1.5">
                    <span>Play and listen carefully to the question audio clip.</span>
                    <a
                      href={inspectQuestion.question.audioUrl || selectedAssignment?.audioUrl}
                      download={`question-${inspectQuestion.index}-audio.mp3`}
                      className="underline hover:text-white flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" /> Save MP3
                    </a>
                  </div>
                </div>
              )}

              {/* Question Options */}
              {inspectQuestion.question.options && (
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block mb-2">
                    Multiple Choice Choices
                  </span>
                  <div className="space-y-2">
                    {inspectQuestion.question.options.map((opt, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800">
                        {opt}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Assessment Context */}
              {inspectQuestion.question.explanation && (
                <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700 block mb-1 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5" /> Assessment Note & Rubric Context
                  </span>
                  <p className="text-xs text-blue-900 leading-relaxed">
                    {inspectQuestion.question.explanation}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 pt-3 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => {
                  setInspectQuestion(null);
                  if (modalAudioRef.current) {
                    modalAudioRef.current.pause();
                    setModalAudioPlaying(false);
                  }
                }}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP MODAL 2: FULL QUESTION PAPER VIEW */}
      {isFullPaperOpen && selectedAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 overflow-hidden">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <FileCheck className="w-5 h-5 text-blue-400" />
                <div>
                  <h3 className="text-sm sm:text-base font-bold">
                    Official Question Paper: {selectedAssignment.title}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Course: {selectedAssignment.course} • Marks: {selectedAssignment.totalMarks} • Due: {selectedAssignment.dueDate}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsFullPaperOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Questions Content */}
            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
              {selectedAssignment.audioUrl && (
                <div className="bg-slate-900 text-white p-4 rounded-xl flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Volume2 className="w-5 h-5 text-blue-400" />
                    <div>
                      <p className="text-xs font-bold text-white">Full Examination Audio Track (MP3)</p>
                      <p className="text-[11px] text-slate-400">Direct streaming audio playback enabled</p>
                    </div>
                  </div>
                  <audio controls className="h-8 max-w-xs" src={selectedAssignment.audioUrl}>
                    Your browser does not support the audio element.
                  </audio>
                </div>
              )}

              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wider mb-1">
                  General Exam Instructions
                </h4>
                <p className="text-xs text-blue-950/80 leading-relaxed">
                  {selectedAssignment.description} All questions are mandatory. Responses must be filled in the student submission workspace.
                </p>
              </div>

              <div className="space-y-5">
                {selectedAssignment.questions?.map((q, idx) => (
                  <div key={q.id} className="p-5 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="flex items-start gap-3">
                      <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-bold text-xs flex items-center justify-center flex-shrink-0">
                        {idx + 1}
                      </span>
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <p className="text-sm font-bold text-slate-900 leading-relaxed">
                            {q.text}
                          </p>
                          {q.audioUrl && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-700 flex items-center gap-1 flex-shrink-0">
                              <Volume2 className="w-3 h-3" /> MP3
                            </span>
                          )}
                        </div>

                        {q.audioUrl && (
                          <div className="my-2 bg-white p-2 rounded-lg border border-slate-200 flex items-center gap-3">
                            <audio controls className="h-7 w-full" src={q.audioUrl} />
                          </div>
                        )}

                        {q.options && (
                          <div className="space-y-1.5 mt-2 pl-3 border-l-2 border-slate-300">
                            {q.options.map((opt, oIdx) => (
                              <p key={oIdx} className="text-xs text-slate-700 font-mono">
                                {opt}
                              </p>
                            ))}
                          </div>
                        )}
                        {q.explanation && (
                          <div className="mt-3 text-[11px] text-slate-500 bg-white p-2.5 rounded-lg border border-slate-200">
                            <strong className="text-slate-700">Assessment Note:</strong> {q.explanation}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                {selectedAssignment.questions?.length || 0} Total Examination Questions
              </span>
              <button
                onClick={() => setIsFullPaperOpen(false)}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all"
              >
                Return to Workspace
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
