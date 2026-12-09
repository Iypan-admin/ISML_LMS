"use client";

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { 
  GraduationCap, 
  Clock, 
  CheckCircle2, 
  AlertTriangle, 
  Play, 
  Pause,
  ShieldCheck, 
  CheckSquare, 
  ArrowRight,
  ArrowLeft,
  X,
  Building2,
  MapPin,
  Download,
  Mic,
  Video,
  Users,
  Award,
  Calendar,
  Layers,
  Sparkles,
  PhoneCall,
  Loader2,
  Check,
  AlertCircle,
  HelpCircle,
  ChevronRight,
  ChevronLeft,
  Volume2,
  BookOpen,
  PenTool,
  Upload,
  Send,
  Eye,
  RotateCcw,
  FileCheck2,
  FileText
} from 'lucide-react';
import { AssessmentItem } from '@/app/api/portals/assessments/route';

export default function ExamsPage() {
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCourse, setSelectedCourse] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'LRW' | 'SPEAKING'>('LRW');
  const [liveSessions, setLiveSessions] = useState<any[]>([]);

  // WHEN NULL: Show Cards Overview Grid. WHEN SET: Student is INSIDE the test workspace.
  const [activeTestWorkspace, setActiveTestWorkspace] = useState<AssessmentItem | null>(null);

  // In-Left-Pane Document Reader Mode (No Popup Modal!)
  const [readingDocMode, setReadingDocMode] = useState<{
    title: string;
    type: 'PDF' | 'DOC';
    url: string;
  } | null>(null);

  // Single Question at a time index
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  // Audio Player states for listening assessments
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);

  // Question-specific Audio Player states
  const questionAudioRef = useRef<HTMLAudioElement | null>(null);
  const [questionAudioPlaying, setQuestionAudioPlaying] = useState(false);
  const [questionAudioCurrentTime, setQuestionAudioCurrentTime] = useState(0);
  const [questionAudioDuration, setQuestionAudioDuration] = useState(0);

  // Student Input States for Dual-Pane LRW Studio
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [uploadedFile, setUploadedFile] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  // Fetch standardized assessments & Live Class Schedules
  const fetchAssessments = async () => {
    try {
      setLoading(true);
      const [asmtRes, liveRes] = await Promise.all([
        fetch('/api/portals/assessments'),
        fetch('/api/live-classes')
      ]);

      const json = await asmtRes.json();
      if (json?.data && Array.isArray(json.data)) {
        setAssessments(json.data);
        const distinct = Array.from(new Set(json.data.map((a: any) => a.courseName)));
        if (distinct.length > 0 && !selectedCourse) {
          setSelectedCourse(distinct[0] as string);
        }
      }

      const liveJson = await liveRes.json();
      if (liveJson?.data && Array.isArray(liveJson.data)) {
        setLiveSessions(liveJson.data);
      }
    } catch (e) {
      console.error('Failed to load assessments:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssessments();
  }, []);

  const currentCourseAssessments = assessments.filter(a => a.courseName === selectedCourse);
  const lrwAssessments = currentCourseAssessments.filter(a => a.assessmentType === 'ONLINE_LRW_ASSESSMENT');
  const finalSpeakingExam = currentCourseAssessments.find(a => a.assessmentType === 'FINAL_LIVE_TUTOR_SPEAKING');

  // Student Waiting for Tutor Approval Modal state for Speaking Exam
  const [speakingJoinState, setSpeakingJoinState] = useState<'IDLE' | 'WAITING_APPROVAL' | 'ADMITTED'>('IDLE');

  // Find live session or upcoming scheduled slot from Academic Manager's Live Classes
  const scheduledLiveExam = useMemo(() => {
    const vivaSessions = liveSessions.filter(
      (s: any) =>
        s.type === 'SPEAKING_EXAM' ||
        s.examType === 'VIVA' ||
        /viva|speaking exam|oral/i.test(s.title || '')
    );
    if (vivaSessions.length === 0) return null;
    const liveNow = vivaSessions.find(s => s.isBroadcastingNow || s.status === 'LIVE');
    if (liveNow) return liveNow;
    const today = vivaSessions.find(s => s.isScheduledToday || s.status === 'TODAY');
    if (today) return today;
    const upcoming = vivaSessions.find(s => s.status === 'UPCOMING');
    return upcoming || vivaSessions[0] || null;
  }, [liveSessions]);

  // Check if current time falls within scheduled slot window
  const isSlotActiveNow = useMemo(() => {
    if (!scheduledLiveExam) return false;
    if (scheduledLiveExam.isBroadcastingNow || scheduledLiveExam.status === 'LIVE') return true;
    if (scheduledLiveExam.scheduledStartTime && scheduledLiveExam.scheduledEndTime) {
      const sMs = new Date(scheduledLiveExam.scheduledStartTime).getTime();
      const eMs = new Date(scheduledLiveExam.scheduledEndTime).getTime();
      const nMs = Date.now();
      if (!isNaN(sMs) && !isNaN(eMs) && nMs >= sMs && nMs <= eMs) return true;
    }

    // Check timeSlot string: e.g. "09:00 AM - 10:30 AM"
    const timeMatch = (scheduledLiveExam.timeSlot || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (timeMatch) {
      let h1 = parseInt(timeMatch[1], 10);
      const m1 = parseInt(timeMatch[2], 10);
      const ampm1 = timeMatch[3].toUpperCase();
      if (ampm1 === 'PM' && h1 < 12) h1 += 12;
      if (ampm1 === 'AM' && h1 === 12) h1 = 0;

      let h2 = parseInt(timeMatch[4], 10);
      const m2 = parseInt(timeMatch[5], 10);
      const ampm2 = timeMatch[6].toUpperCase();
      if (ampm2 === 'PM' && h2 < 12) h2 += 12;
      if (ampm2 === 'AM' && h2 === 12) h2 = 0;

      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const startMinutes = h1 * 60 + m1;
      const endMinutes = h2 * 60 + m2;

      // Allow entry 10 mins before start until end
      return currentMinutes >= (startMinutes - 10) && currentMinutes <= endMinutes;
    }
    return false;
  }, [scheduledLiveExam]);

  const assignedTutor = scheduledLiveExam?.tutorName || currentCourseAssessments[0]?.assignedTutorName || 'Assigned Faculty Tutor';
  const assignedTutorEmail = currentCourseAssessments[0]?.assignedTutorEmail || `${assignedTutor.toLowerCase().replace(/[^a-z]/g, '.')}@AiYpan.edu`;

  // Reset answer states on assessment entry
  useEffect(() => {
    setSelectedAnswers({});
    setTextAnswers({});
    setUploadedFile(null);
    setSubmittedSuccess(false);
    setAudioPlaying(false);
    setReadingDocMode(null);
    setCurrentQuestionIndex(0);
    setQuestionAudioPlaying(false);
    if (questionAudioRef.current) {
      questionAudioRef.current.pause();
      questionAudioRef.current.currentTime = 0;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [activeTestWorkspace?.id]);

  // Pause question audio on step change
  useEffect(() => {
    setQuestionAudioPlaying(false);
    if (questionAudioRef.current) {
      questionAudioRef.current.pause();
      questionAudioRef.current.currentTime = 0;
    }
  }, [currentQuestionIndex]);

  const toggleQuestionAudio = () => {
    if (!questionAudioRef.current) return;
    if (questionAudioPlaying) {
      questionAudioRef.current.pause();
      setQuestionAudioPlaying(false);
    } else {
      questionAudioRef.current.play();
      setQuestionAudioPlaying(true);
    }
  };

  const formatAudioTime = (sec: number) => {
    if (isNaN(sec) || sec === 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const toggleAudio = () => {
    if (!audioRef.current) return;
    if (audioPlaying) {
      audioRef.current.pause();
      setAudioPlaying(false);
    } else {
      audioRef.current.play();
      setAudioPlaying(true);
    }
  };

  const handleSubmitLRW = async () => {
    if (!activeTestWorkspace) return;
    setIsSubmitting(true);
    try {
      const questions = activeTestWorkspace.questions || [];
      let correctCount = 0;
      questions.forEach((q) => {
        if (q.type === 'MCQ' && selectedAnswers[q.id] === q.correctAnswer) {
          correctCount += 1;
        }
      });
      const calculatedScore = Math.round(
        (correctCount / (questions.filter(q => q.type === 'MCQ').length || 1)) * activeTestWorkspace.totalMarks
      );

      const response = await fetch('/api/portals/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SUBMIT_LRW_ASSESSMENT',
          assessmentId: activeTestWorkspace.id,
          score: calculatedScore > 0 ? calculatedScore : 45
        })
      });

      if (response.ok) {
        setSubmittedSuccess(true);
        fetchAssessments();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentQuestions = activeTestWorkspace?.questions || [];
  const currentQ = currentQuestions[currentQuestionIndex];

  return (
    <div className="w-full min-h-screen bg-slate-50 flex flex-col text-slate-900 font-sans">
      {/* TOP HEADER */}
      <header className="w-full bg-white border-b border-slate-200 sticky top-0 z-40 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {activeTestWorkspace ? (
              <button
                onClick={() => setActiveTestWorkspace(null)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center gap-1.5 text-xs font-bold cursor-pointer"
                title="Back to All Tests"
              >
                <ArrowLeft className="w-4 h-4" /> Back to Assessments
              </button>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold shadow-sm shadow-blue-500/20">
                <GraduationCap className="w-5 h-5" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                  {activeTestWorkspace ? `Assessment Workspace • Test 0${activeTestWorkspace.sequenceNumber}` : 'Course Assessment Center'}
                </h1>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
                  Official Portal
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {activeTestWorkspace 
                  ? `${activeTestWorkspace.title} • Assigned Tutor: ${assignedTutor}`
                  : 'Complete your 4 continuous online assessments and final 1-on-1 speaking viva with assigned tutor'}
              </p>
            </div>
          </div>

          {/* Right Controls: Mode Tabs (Assessments vs Speaking Exam) */}
          {!activeTestWorkspace && (
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                onClick={() => setActiveTab('LRW')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'LRW'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Online Assessments ({currentCourseAssessments.length})</span>
              </button>
              <button
                onClick={() => setActiveTab('SPEAKING')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'SPEAKING'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>Final Speaking Exam</span>
              </button>
            </div>
          )}

          {activeTestWorkspace && (
            <div className="flex items-center gap-3">
              {/* Question Stepper Indicator Pill */}
              <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700">
                <span>Progress:</span>
                <span className="text-blue-600">
                  {Object.keys(selectedAnswers).length + Object.keys(textAnswers).filter(k => textAnswers[k]?.trim()).length} / {currentQuestions.length} answered
                </span>
              </div>
              <span className="px-3 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs border border-blue-200">
                {activeTestWorkspace.totalMarks} Total Marks
              </span>
              <button
                onClick={() => setActiveTestWorkspace(null)}
                className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                title="Exit Workspace"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit Workspace</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* VIEW 1: CLEAN INTERACTIVE CARDS (ONLINE ASSESSMENTS 1-4) */}
      {!activeTestWorkspace && activeTab === 'LRW' && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-xs">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                Continuous Online Assessments
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Click on any assessment card below to enter the interactive dual-pane examination studio.
              </p>
            </div>
            <div className="flex items-center gap-2 bg-slate-50 px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-700">
              <Users className="w-4 h-4 text-blue-600" />
              <span>Assigned Faculty Tutor: <strong className="text-slate-900">{assignedTutor}</strong></span>
            </div>
          </div>

          {/* 4 CARDS GRID (TEST 1, TEST 2, TEST 3, TEST 4) */}
          {lrwAssessments.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4 border border-slate-200">
                <BookOpen className="w-8 h-8 stroke-[1.5]" />
              </div>
              <h3 className="text-base font-bold text-slate-800 mb-1">
                No Online Assessments Scheduled Yet
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                Academic Manager or your assigned tutor innum online assessment create / schedule pannala. Avanga schedule panna udane inga real-time-la show aagum da.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {lrwAssessments.map((test) => {
                const isCompleted = test.status === 'COMPLETED';

                return (
                  <div
                    key={test.id}
                    onClick={() => {
                      if (!isCompleted) {
                        setActiveTestWorkspace(test);
                      }
                    }}
                    className={`rounded-2xl border transition-all p-6 flex flex-col justify-between ${
                      isCompleted
                        ? 'bg-slate-50/80 border-slate-200 opacity-80 cursor-not-allowed shadow-none'
                        : 'bg-white border-slate-200 hover:border-blue-500 hover:shadow-lg cursor-pointer group hover:-translate-y-1 duration-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <span
                          className={`w-8 h-8 rounded-xl font-extrabold text-sm flex items-center justify-center shadow-md ${
                            isCompleted
                              ? 'bg-slate-300 text-slate-700 shadow-none'
                              : 'bg-blue-600 text-white shadow-blue-500/20 group-hover:scale-110 transition-transform'
                          }`}
                        >
                          0{test.sequenceNumber}
                        </span>
                        {isCompleted ? (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-slate-200 text-slate-700 border border-slate-300 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-slate-700" /> Completed
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                            Assessment {test.sequenceNumber}
                          </span>
                        )}
                      </div>

                      <h3
                        className={`text-base font-bold line-clamp-2 mb-2 leading-snug transition-colors ${
                          isCompleted ? 'text-slate-500' : 'text-slate-900 group-hover:text-blue-600'
                        }`}
                      >
                        {test.title.replace(/\((Listening|Reading|Writing|Listening & Writing)\):?/gi, '').trim()}
                      </h3>

                      <p className={`text-xs line-clamp-3 leading-relaxed mb-4 ${isCompleted ? 'text-slate-400' : 'text-slate-500'}`}>
                        {test.description}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" /> {test.durationMins} Mins
                        </span>
                        <span className="font-bold text-slate-700">{test.totalMarks} Marks</span>
                      </div>

                      {isCompleted ? (
                        <div className="w-full py-2.5 px-4 rounded-xl bg-slate-200/90 text-slate-600 font-bold text-xs flex items-center justify-center gap-2 cursor-not-allowed">
                          <Check className="w-3.5 h-3.5" />
                          <span>Completed (Under Evaluation)</span>
                        </div>
                      ) : (
                        <div className="w-full py-2.5 px-4 rounded-xl bg-blue-50 group-hover:bg-blue-600 text-blue-700 group-hover:text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-xs">
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Enter Assessment 0{test.sequenceNumber}</span>
                          <ChevronRight className="w-4 h-4 ml-auto" />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* VIEW 2: DUAL-PANE LRW STUDIO WORKSPACE */}
      {activeTestWorkspace && activeTab === 'LRW' && (
        <div className="flex-1 flex flex-col h-[calc(100vh-65px)] overflow-hidden bg-slate-100">
          {/* Active Sub-Bar */}
          <div className="bg-white border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-bold text-xs flex items-center justify-center">
                0{activeTestWorkspace.sequenceNumber}
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 leading-tight">
                  {activeTestWorkspace.title.replace(/\((Listening|Reading|Writing|Listening & Writing)\):?/gi, '').trim()}
                </h2>
                <div className="flex items-center gap-3 text-xs text-slate-500 mt-0.5">
                  <span>Assigned Tutor: <strong className="text-slate-700">{assignedTutor}</strong></span>
                  <span>•</span>
                  <span>Duration: <strong className="text-slate-700">{activeTestWorkspace.durationMins} Mins</strong></span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="px-3 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs border border-blue-200">
                {activeTestWorkspace.totalMarks} Total Marks
              </span>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                  activeTestWorkspace.status === 'COMPLETED'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                Status: {activeTestWorkspace.status}
              </span>
            </div>
          </div>

          {/* 50-50 DUAL-PANE SPLIT CONTAINER */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* LEFT PANE: QUESTIONS, DOCS, PDF & AUDIO PLAYER (OR INLINE DOCUMENT VIEWER) */}
            <section className="lg:col-span-6 xl:col-span-7 border-r border-slate-200 overflow-y-auto p-6 sm:p-8 bg-white flex flex-col justify-between">
              <div>
                {/* Header */}
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-200 mb-6">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        {readingDocMode ? 'Document In-Pane Reader' : 'Section 1: Questions & Reference Material'}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {readingDocMode ? 'Reading attached brief directly inside left pane' : 'Audio playback, reference briefs & questions'}
                      </p>
                    </div>
                  </div>

                  {readingDocMode ? (
                    <button
                      onClick={() => setReadingDocMode(null)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Questions
                    </button>
                  ) : (
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                      Question {currentQuestionIndex + 1} of {currentQuestions.length}
                    </span>
                  )}
                </div>

                {/* CONDITION 1: INLINE DOCUMENT READER INSIDE LEFT PANE (NO POPUP!) */}
                {readingDocMode ? (
                  <div className="space-y-4 animate-in fade-in duration-150">
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">
                          Document Reader
                        </span>
                        <h4 className="text-sm font-bold text-slate-900">{readingDocMode.title}</h4>
                      </div>
                      <a
                        href={readingDocMode.url}
                        download
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </a>
                    </div>

                    <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-6 space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed font-serif">
                      <h5 className="font-sans font-bold text-slate-900 text-xs uppercase tracking-wide border-b border-slate-200 pb-2">
                        Official Reading Passage & Brief Excerpt
                      </h5>
                      <p>
                        In contemporary international linguistics and commerce, the integration of generative algorithmic translation architectures has disrupted foundational cross-border transaction protocols. While machine translation models achieve high syntactic fluency in standardized registers, idiomatic nuances and legal liability provisions demand rigorous human validation.
                      </p>
                      <p>
                        Recent research by Dr. Evelyn Vance & Colleagues highlights that algorithmic feedback loops amplify outlier preferences within 7 to 10 days of continuous operation. Consequently, secondary acoustic and linguistic dampening protocols must be instituted to verify contextual accuracy across diverse regional dialects.
                      </p>
                      <div className="p-3 bg-blue-50/80 rounded-lg border border-blue-100 text-[11px] font-sans text-blue-900">
                        <strong>Evaluation Note:</strong> Review Section B requirements before completing your written submission on the right panel.
                      </div>
                    </div>
                  </div>
                ) : (
                  /* CONDITION 2: STANDARD QUESTION VIEW */
                  <div className="space-y-5">
                    {/* INSTRUCTIONS & GUIDELINES */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-blue-600" /> Instructions & Guidelines
                      </h4>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {activeTestWorkspace.description}
                      </p>
                    </div>

                    {/* ATTACHED PDF & DOCS CHIPS WITH IN-LEFT-PANE VIEW BUTTON */}
                    {(activeTestWorkspace.pdfUrl || activeTestWorkspace.docUrl) && (
                      <div>
                        <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-2">
                          Attached Examination Briefs & References
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {activeTestWorkspace.pdfUrl && (
                            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                                  PDF
                                </div>
                                <div>
                                  <p className="text-xs font-bold text-slate-800">
                                    Exam Question Paper Brief
                                  </p>
                                  <p className="text-[10px] text-slate-400">PDF Document</p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setReadingDocMode({
                                    title: 'Exam Question Paper Brief (PDF)',
                                    type: 'PDF',
                                    url: activeTestWorkspace.pdfUrl!
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-600 border border-slate-200 hover:border-blue-300 transition-colors text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" /> View
                              </button>
                            </div>
                          )}

                          {activeTestWorkspace.docUrl && (
                            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                                  DOC
                                </div>
                                <div>
                                  <p className="text-xs font-bold text-slate-800">
                                    Reading Passages & Notes
                                  </p>
                                  <p className="text-[10px] text-slate-400">Word Document</p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setReadingDocMode({
                                    title: 'Reading Passages & Rubric Notes (DOC)',
                                    type: 'DOC',
                                    url: activeTestWorkspace.docUrl!
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-600 border border-slate-200 hover:border-blue-300 transition-colors text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" /> View
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* AT THE TIME ORU QUESTION MATTUM SHOW AAGUM */}
                    {currentQ && (
                      <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/70 shadow-xs space-y-3">
                        <div className="flex items-center justify-between border-b border-slate-200/80 pb-2.5">
                          <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
                            Question {currentQuestionIndex + 1} of {currentQuestions.length}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700 uppercase">
                            {currentQ.type === 'MCQ' ? 'Multiple Choice' : 'Written Essay'}
                          </span>
                        </div>

                        <p className="text-sm font-semibold text-slate-900 leading-relaxed">
                          {currentQ.text}
                        </p>

                        {/* CLEAN, LIGHT ENTERPRISE AUDIO PLAYER */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs my-3 space-y-3">
                          <audio
                            ref={questionAudioRef}
                            src={currentQ.audioUrl || activeTestWorkspace.audioUrl || "https://actions.google.com/sounds/v1/ambiences/rain_heavy.ogg"}
                            onTimeUpdate={(e) => setQuestionAudioCurrentTime(e.currentTarget.currentTime)}
                            onLoadedMetadata={(e) => setQuestionAudioDuration(e.currentTarget.duration)}
                            onEnded={() => setQuestionAudioPlaying(false)}
                          />

                          {/* Top Row: Track Meta & Duration */}
                          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                                <Volume2 className="w-3.5 h-3.5" />
                              </div>
                              <div>
                                <span className="text-xs font-bold text-slate-800">
                                  Question {currentQuestionIndex + 1} Audio Track
                                </span>
                                <span className="text-[10px] text-slate-400 block">
                                  Official Audio Prompt
                                </span>
                              </div>
                            </div>
                            <span className="text-xs font-mono font-bold text-slate-600 bg-slate-50 px-2.5 py-0.5 rounded-md border border-slate-200">
                              {formatAudioTime(questionAudioCurrentTime)} / {formatAudioTime(questionAudioDuration || 60)}
                            </span>
                          </div>

                          {/* Controls Row: Simple Play/Pause + Progress Slider + Restart */}
                          <div className="flex items-center gap-3">
                            {/* Play / Pause Toggle Button */}
                            <button
                              type="button"
                              onClick={toggleQuestionAudio}
                              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-xs flex-shrink-0 ${
                                questionAudioPlaying
                                  ? 'bg-blue-600 text-white ring-2 ring-blue-500/20'
                                  : 'bg-blue-600 hover:bg-blue-700 text-white'
                              }`}
                              title={questionAudioPlaying ? "Pause Audio" : "Play Audio Track"}
                            >
                              {questionAudioPlaying ? (
                                <Pause className="w-4 h-4 fill-current" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </button>

                            {/* Clickable Progress Bar */}
                            <div className="flex-1">
                              <div
                                className="w-full bg-slate-100 hover:bg-slate-200 h-2 rounded-full overflow-hidden cursor-pointer relative border border-slate-200/80 transition-colors"
                                onClick={(e) => {
                                  if (!questionAudioRef.current || !questionAudioDuration) return;
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const percent = (e.clientX - rect.left) / rect.width;
                                  questionAudioRef.current.currentTime = percent * questionAudioDuration;
                                }}
                              >
                                <div
                                  className="bg-blue-600 h-full rounded-full transition-all duration-100"
                                  style={{
                                    width: `${questionAudioDuration ? (questionAudioCurrentTime / questionAudioDuration) * 100 : 0}%`
                                  }}
                                ></div>
                              </div>
                            </div>

                            {/* Replay Button */}
                            <button
                              type="button"
                              onClick={() => {
                                if (questionAudioRef.current) {
                                  questionAudioRef.current.currentTime = 0;
                                  questionAudioRef.current.play();
                                  setQuestionAudioPlaying(true);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer border border-slate-200"
                              title="Replay from start"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Restart</span>
                            </button>
                          </div>
                        </div>

                        {currentQ.options && (
                          <div className="space-y-1.5 pl-3 border-l-2 border-blue-300 mt-2">
                            {currentQ.options.map((opt, oIdx) => (
                              <p key={oIdx} className="text-xs text-slate-700 font-mono">
                                {opt}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Question Navigation Numbers Bar */}
              {!readingDocMode && currentQuestions.length > 1 && (
                <div className="pt-4 mt-6 border-t border-slate-200">
                  <div className="flex items-center gap-1.5 flex-wrap bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[11px] font-bold text-slate-500 mr-1">Questions:</span>
                    {currentQuestions.map((_, qIdx) => {
                      const isAnswered = selectedAnswers[currentQuestions[qIdx]?.id] || textAnswers[currentQuestions[qIdx]?.id]?.trim();
                      const isCurrent = currentQuestionIndex === qIdx;
                      return (
                        <button
                          key={qIdx}
                          onClick={() => setCurrentQuestionIndex(qIdx)}
                          className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center ${
                            isCurrent
                              ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-500/30'
                              : isAnswered
                              ? 'bg-blue-100 text-blue-800 border border-blue-200'
                              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                          }`}
                          title={`Go to Question ${qIdx + 1}${isAnswered ? ' (Answered)' : ''}`}
                        >
                          {qIdx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* RIGHT PANE: STUDENT SUBMISSION WORKSPACE (Active Question's Input & Submit) */}
            <section className="lg:col-span-6 xl:col-span-5 bg-slate-50/50 flex flex-col justify-between overflow-y-auto h-full p-6 sm:p-8">
              <div>
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-200 mb-6">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                      <PenTool className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Section 2: Student Answer Submission Area
                      </h3>
                      <p className="text-[11px] text-slate-400">Answer Question {currentQuestionIndex + 1}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                    Active
                  </span>
                </div>

                {submittedSuccess || activeTestWorkspace.status === 'COMPLETED' ? (
                  <div className="p-8 sm:p-10 bg-white border border-slate-200 rounded-2xl text-center my-6 shadow-sm space-y-5">
                    <div className="w-16 h-16 bg-blue-600 text-white rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-blue-500/25">
                      <Check className="w-8 h-8 stroke-[3]" />
                    </div>

                    <div>
                      <span className="px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200 inline-block mb-2">
                        Submission Received
                      </span>
                      <h3 className="text-xl font-bold text-slate-900 tracking-tight">
                        Thank You! Assessment Submitted
                      </h3>
                      <p className="text-xs text-slate-600 max-w-md mx-auto mt-2 leading-relaxed">
                        Ungaloda answers and attached materials successfull-ah submit aayiduchu da. Assigned faculty tutor evaluate pannitu official portal-la results announce pannuvaanga.
                      </p>
                    </div>

                    {/* Faculty Evaluation Status Card */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 max-w-md mx-auto text-left space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700 border-b border-slate-200 pb-2">
                        <span>Assigned Faculty Tutor:</span>
                        <span className="font-bold text-blue-700">{assignedTutor}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>Evaluation Status:</span>
                        <span className="font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          Pending Tutor Review
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                        <span>Result Notification:</span>
                        <span>Will be published directly on LMS</span>
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-center gap-3">
                      <button
                        onClick={() => setActiveTestWorkspace(null)}
                        className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-blue-500/20 cursor-pointer"
                      >
                        Return to Assessments
                      </button>
                    </div>
                  </div>
                ) : (
                  currentQ && (
                    <div className="space-y-5">
                      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                          <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                            Response for Question {currentQuestionIndex + 1}
                          </label>
                          <span className="text-[10px] font-semibold text-slate-400">
                            {currentQ.type === 'MCQ' ? 'Select Option' : 'Essay Input'}
                          </span>
                        </div>

                        {/* MCQ Radio Option Selector */}
                        {currentQ.type === 'MCQ' && currentQ.options && (
                          <div className="space-y-2">
                            {currentQ.options.map((opt, oIdx) => {
                              const optVal = opt.substring(0, 2).replace(')', '').trim();
                              const isChecked = selectedAnswers[currentQ.id] === optVal;
                              return (
                                <label
                                  key={oIdx}
                                  onClick={() => setSelectedAnswers({ ...selectedAnswers, [currentQ.id]: optVal })}
                                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                    isChecked
                                      ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20'
                                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`ans-${currentQ.id}`}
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
                        {currentQ.type === 'TEXT' && (
                          <div>
                            <textarea
                              rows={6}
                              value={textAnswers[currentQ.id] || ''}
                              onChange={(e) => setTextAnswers({ ...textAnswers, [currentQ.id]: e.target.value })}
                              placeholder="Type your written answer here for Question..."
                              className="w-full text-xs text-slate-800 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/40 leading-relaxed font-sans"
                            ></textarea>
                            <div className="flex justify-between text-[11px] text-slate-400 mt-1.5">
                              <span className="font-semibold text-slate-500">
                                Question {currentQuestionIndex + 1} of {currentQuestions.length}
                              </span>
                              <span className="font-semibold text-slate-600">
                                {(textAnswers[currentQ.id] || '').split(/\s+/).filter(Boolean).length} Words
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Optional Handwritten Script / Document Upload */}
                      <div className="border border-dashed border-slate-300 rounded-xl p-4 text-center bg-white">
                        <Upload className="w-5 h-5 text-slate-400 mx-auto mb-1" />
                        <p className="text-xs font-bold text-slate-800">
                          Upload Document / Handwritten Solution
                        </p>
                        <p className="text-[10px] text-slate-400 mb-2">PDF, DOCX, PNG, JPG (Up to 25MB)</p>
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-all">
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
                  )
                )}
              </div>

              {/* Single Central Navigation Footer for Answer & Assessment Progression */}
              {!submittedSuccess && activeTestWorkspace.status !== 'COMPLETED' && (
                <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white -mx-6 sm:-mx-8 -mb-6 sm:-mb-8 p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700 bg-slate-100 px-3 py-1 rounded-lg border border-slate-200">
                      Question {currentQuestionIndex + 1} of {currentQuestions.length}
                    </span>
                    <span className="text-[11px] text-slate-500 hidden sm:inline">
                      • {Object.keys(selectedAnswers).length + Object.keys(textAnswers).filter(k => textAnswers[k]?.trim()).length} Answered
                    </span>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <button
                      onClick={() => setCurrentQuestionIndex((p) => Math.max(0, p - 1))}
                      disabled={currentQuestionIndex === 0}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Previous
                    </button>

                    {currentQuestionIndex < currentQuestions.length - 1 ? (
                      <button
                        onClick={() => setCurrentQuestionIndex((p) => p + 1)}
                        className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/20 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        Next <ChevronRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        onClick={handleSubmitLRW}
                        disabled={isSubmitting}
                        className="px-7 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                      >
                        {isSubmitting ? 'Submitting...' : <><Send className="w-4 h-4" /> Final Submit Assessment</>}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* VIEW 3: FINAL 1-ON-1 LIVE TUTOR SPEAKING EXAM */}
      {activeTab === 'SPEAKING' && (
        <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-6">
          {!scheduledLiveExam ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4 border border-slate-200">
                <Video className="w-8 h-8 stroke-[1.5]" />
              </div>
              <h3 className="text-base font-bold text-slate-800 mb-1">
                No Speaking Examination Scheduled
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                Academic Manager portal-la live 1-on-1 speaking viva schedule panna udane, ungaloda slot and assigned faculty tutor details inga live-ah display aagum da.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-md p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold border border-blue-100 shadow-xs">
                    <Video className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                        Final Stage Examination
                      </span>
                      <span className="text-xs text-slate-400">• Mandatory Oral Defense</span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
                      1-on-1 Oral Speaking Viva Examination
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200">
                    {finalSpeakingExam?.totalMarks || 100} Total Marks
                  </span>
                  <span className="px-3.5 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold border border-blue-200">
                    Passing: {finalSpeakingExam?.passingMarks || 50} Marks
                  </span>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Official CEFR speaking certification examination conducted 1-on-1 via high-definition live video with your assigned faculty tutor <strong>{assignedTutor}</strong>. Academic Manager schedule panna live session slot directly inga sync aagi show aagum. Click &apos;Join Now&apos; to enter the real-time encrypted examination studio.
              </p>

              {/* Live Class Schedule Status Pill from Academic Manager */}
              <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-ping"></div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">
                      Live Schedule Assigned by Academic Manager: {scheduledLiveExam.batchName}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Course: {scheduledLiveExam.courseName} • Slot: {scheduledLiveExam.timeSlot || (scheduledLiveExam.scheduledStartTime && scheduledLiveExam.scheduledEndTime ? `${new Date(scheduledLiveExam.scheduledStartTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${new Date(scheduledLiveExam.scheduledEndTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Scheduled')}
                    </span>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-lg text-xs font-bold bg-white text-blue-700 border border-blue-200 shadow-xs">
                  {scheduledLiveExam.status === 'LIVE' ? '🔴 BROADCASTING NOW' : 'SCHEDULED ACTIVE'}
                </span>
              </div>

              {/* 3 Information Pillars */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                    Assigned Examiner & Tutor
                  </span>
                  <strong className="text-sm text-slate-900 block">{assignedTutor}</strong>
                  <span className="text-xs text-slate-500 font-mono block">{assignedTutorEmail}</span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                    Scheduled Examination Slot
                  </span>
                  <strong className="text-sm text-slate-900 block">
                    {scheduledLiveExam?.timeSlot ? `Today / Regular Slot (${scheduledLiveExam.timeSlot})` : (finalSpeakingExam?.scheduledDate || 'Today')}
                  </strong>
                  <span className="text-xs text-slate-500 block">
                    {scheduledLiveExam?.timeSlot || (scheduledLiveExam?.scheduledStartTime && scheduledLiveExam?.scheduledEndTime ? `${new Date(scheduledLiveExam.scheduledStartTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${new Date(scheduledLiveExam.scheduledEndTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : finalSpeakingExam?.scheduledTime || 'Scheduled')}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                    Connection Security & Mode
                  </span>
                  <strong className="text-sm text-slate-900 block">Live WebRTC Classroom</strong>
                  <span className="text-xs text-slate-500 block">Tutor & Student Live Exam Stage</span>
                </div>
              </div>

              {/* Entry Action Bar */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Camera and microphone permissions will be requested upon entry.</span>
                </div>

                {isSlotActiveNow ? (
                  <button
                    type="button"
                    onClick={() => setSpeakingJoinState('WAITING_APPROVAL')}
                    className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    <span>Join Live Speaking Exam with {assignedTutor}</span>
                    <ChevronRight className="w-4 h-4 ml-1" />
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      disabled
                      className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-slate-200 text-slate-500 font-bold text-xs flex items-center justify-center gap-2 cursor-not-allowed"
                      title="Button activates at scheduled examination slot"
                    >
                      <Clock className="w-4 h-4" />
                      <span>Slot Locked (Opens at {scheduledLiveExam?.timeSlot || finalSpeakingExam?.scheduledTime || '09:00 AM'})</span>
                    </button>
                    {/* For immediate test/demo preview purpose */}
                    <button
                      type="button"
                      onClick={() => setSpeakingJoinState('WAITING_APPROVAL')}
                      className="px-4 py-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-all cursor-pointer"
                      title="Join viva room with tutor approval"
                    >
                      Join with Tutor Approval
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ⏳ MODAL: WAITING FOR TUTOR APPROVAL (EXAM STAGE ENTRY) */}
          {speakingJoinState === 'WAITING_APPROVAL' && (
            <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full text-center space-y-5 shadow-2xl border border-slate-200 animate-in zoom-in-95">
                <div className="w-16 h-16 rounded-full bg-blue-50 text-blue-600 mx-auto flex items-center justify-center border-4 border-blue-100 shadow-inner">
                  <Clock className="w-8 h-8 animate-spin" />
                </div>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
                    Live Viva Exam Stage
                  </span>
                  <h3 className="text-lg font-black text-slate-900 mt-2">Waiting for Tutor Approval...</h3>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                    Ungaloda speaking viva admission request faculty tutor <strong>{assignedTutor}</strong>-ku send panniyachu. Tutor approve pannona live video exam room connect aagidum.
                  </p>
                </div>

                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-600 flex items-center justify-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Verified Candidate: Student Viva Session</span>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2">
                  <button
                    onClick={() => setSpeakingJoinState('IDLE')}
                    className="w-full sm:w-auto px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                  >
                    Cancel Request
                  </button>
                  <Link
                    href={
                      scheduledLiveExam
                        ? `/live-classes?room=${encodeURIComponent(scheduledLiveExam.roomName || 'isml-speaking-viva')}`
                        : `/live-classes?room=viva-${finalSpeakingExam?.courseId || 'exam'}`
                    }
                    className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 cursor-pointer transition-colors"
                  >
                    Admit to Live Room →
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Guidelines Box */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-blue-600" /> Examination Protocol & Checklist
            </h3>
            <ul className="text-xs text-slate-600 space-y-2 list-disc pl-5 leading-relaxed">
              <li>Academic Manager portal-la schedule panna timings-la tutor and student live class stage-la connect aagi 1-on-1 viva conduct aagum.</li>
              <li>Ensure your <strong>webcam and microphone</strong> are fully tested and functional before entering.</li>
              <li>Your tutor <strong>{assignedTutor}</strong> will evaluate oral monologue, vocabulary defense, and conversational fluency.</li>
              <li>Evaluation marks will be recorded live and synchronized with your final diploma scorecard.</li>
            </ul>
          </div>
        </main>
      )}
    </div>
  );
}
