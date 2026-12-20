"use client";

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneOff,
  Sparkles,
  BookOpen,
  MessageSquare,
  Award,
  Clock,
  ChevronRight,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  BarChart3,
  Globe2,
  Play,
  RotateCcw,
  Sliders,
  User,
  History,
  Info,
  Send,
} from 'lucide-react';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useLocalParticipant,
  useConnectionState,
} from '@livekit/components-react';
import { ConnectionState } from 'livekit-client';

interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
  framework: 'CEFR' | 'JLPT' | 'TOPIK';
  levels: string[];
}

const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', flag: '🇬🇧', framework: 'CEFR', levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
  { code: 'de', name: 'German', nativeName: 'Deutsch', flag: '🇩🇪', framework: 'CEFR', levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
  { code: 'fr', name: 'French', nativeName: 'Français', flag: '🇫🇷', framework: 'CEFR', levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
  { code: 'es', name: 'Spanish', nativeName: 'Español', flag: '🇪🇸', framework: 'CEFR', levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', flag: '🇯🇵', framework: 'JLPT', levels: ['N5', 'N4', 'N3', 'N2', 'N1'] },
  { code: 'ko', name: 'Korean', nativeName: '한국어', flag: '🇰🇷', framework: 'TOPIK', levels: ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6'] },
];

const LEARNING_CATEGORIES = [
  { id: 'VOCABULARY', name: 'Vocabulary & Word Usage', icon: 'ðŸ“š', desc: 'Core vocabulary, contextual usage, example sentences, synonyms' },
  { id: 'GRAMMAR', name: 'Grammar & Sentence Structure', icon: 'ðŸ“', desc: 'Rules, verb tenses, particles, word order, structural formulas' },
  { id: 'SENTENCE_FORMATION', name: 'Sentence Formation & Expressions', icon: 'âœï¸', desc: 'Building compound sentences, connecting clauses, daily patterns' },
  { id: 'PRONUNCIATION', name: 'Pronunciation & Phonetics', icon: 'ðŸ—£ï¸', desc: 'Phonetic drills, intonation contours, pitch accent, minimal pairs' },
  { id: 'CONVERSATIONAL_FLUENCY', name: 'Conversational Fluency', icon: 'ðŸ’¬', desc: 'Natural dialogue flow, active listening, conversational fillers' },
  { id: 'REAL_LIFE_SITUATIONS', name: 'Real-life Situations & Roleplay', icon: 'ðŸŽ­', desc: 'Ordering food, airport check-in, shopping, medical emergencies' },
  { id: 'WORKPLACE_PROFESSIONAL', name: 'Workplace & Business Speaking', icon: 'ðŸ’¼', desc: 'Formal register, meeting interactions, presentations, emails' },
  { id: 'ACADEMIC_EXAM_PREP', name: 'Academic & Exam Preparation', icon: 'ðŸ“', desc: 'CEFR, JLPT, TOPIK official speaking format simulations' },
  { id: 'LISTENING_ACCURACY', name: 'Listening & Response Accuracy', icon: 'ðŸ‘‚', desc: 'Aural comprehension, rapid response drills, question answering' },
  { id: 'IDIOMS_COLLOQUIALISMS', name: 'Idioms, Slang & Colloquialisms', icon: 'âœ¨', desc: 'Native idioms, common expressions, modern conversational phrases' },
  { id: 'CULTURAL_ETIQUETTE', name: 'Cultural Context & Etiquette', icon: 'ðŸ›ï¸', desc: 'Honorifics, politeness levels (Keigo, Jondaetmal), cultural norms' },
  { id: 'LEVEL_ASSESSMENT', name: 'Level Assessment & Milestone Test', icon: 'ðŸ†', desc: 'Comprehensive multi-skill diagnostic evaluation & benchmarking' },
];

const EXPLANATION_LANGUAGES = [
  { code: 'en', label: 'English', desc: 'Full explanations & translations in English' },
  { code: 'ta', label: 'à®¤à®®à®¿à®´à¯ / Tanglish', desc: 'Explanations in Tamil & Tanglish with code-switching' },
];

const SCENARIOS = [
  { id: 'FREE_CONVERSATION', name: 'Free Conversation', icon: 'ðŸ’¬', desc: 'Natural dialogue with AI mentor, open-ended discussion' },
  { id: 'ROLEPLAY', name: 'Roleplay Simulation', icon: 'ðŸŽ­', desc: 'Realistic situations: Restaurant, Hotel, Airport, Doctor' },
  { id: 'TOPIC_SPEAKING', name: 'Topic Discussion', icon: 'ðŸŽ¯', desc: 'Deep-dive conversation on culture, hobbies, tech, or work' },
  { id: 'PRONUNCIATION_DRILL', name: 'Pronunciation Drill', icon: 'ðŸ—£ï¸', desc: 'Targeted phonetic accuracy, minimal pairs, and intonation' },
  { id: 'INTERVIEW_PREP', name: 'Interview Preparation', icon: 'ðŸ’¼', desc: 'Formal introduction, academic interview, and job scenarios' },
  { id: 'MOCK_EXAM', name: 'Mock Speaking Exam', icon: 'ðŸ“', desc: 'Official CEFR / JLPT speaking assessment simulation' },
];

interface SpeakingSessionData {
  sessionId: string;
  roomName: string;
  token: string;
  livekitUrl: string;
  language: string;
  proficiencyLevel: string;
  learningMode: string;
  scenario: string;
  maxDurationSeconds: number;
}

interface EvaluationResult {
  sessionId: string;
  overallScorePct: number;
  pronunciationScorePct: number;
  fluencyScorePct: number;
  grammarScorePct: number;
  vocabularyScorePct: number;
  accuracyScorePct: number;
  totalTurns: number;
  aiFeedbackText: string;
  endedAt?: string;
}

export default function SpeakingPracticePage() {
  // Navigation & Mode
  const [activeTab, setActiveTab] = useState<'practice' | 'history'>('practice');
  const [learningMode, setLearningMode] = useState<'PERSONAL_PRACTICE' | 'STRUCTURED'>('PERSONAL_PRACTICE');

  // Configuration
  const [selectedLanguage, setSelectedLanguage] = useState<string>('de');
  const [selectedLevel, setSelectedLevel] = useState<string>('A1');
  const [selectedScenario, setSelectedScenario] = useState<string>('FREE_CONVERSATION');
  const [selectedCategory, setSelectedCategory] = useState<string>('VOCABULARY');
  const [selectedExplanationLanguage, setSelectedExplanationLanguage] = useState<string>('en');
  const [customTopic, setCustomTopic] = useState<string>('');
  const [maxDurationMinutes, setMaxDurationMinutes] = useState<number>(15);

  // Structured Mode Context
  const [curriculumCourses, setCurriculumCourses] = useState<any[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');

  // Session State
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [activeSession, setActiveSession] = useState<SpeakingSessionData | null>(null);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [showEvaluationModal, setShowEvaluationModal] = useState<boolean>(false);

  // Student Profile
  const [student, setStudent] = useState({
    id: 'user-student',
    name: 'Aarav Sharma',
    tenantId: 'inst-01',
    campusName: 'Loyola College of Arts & Science',
  });

  // History List
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

  // Load student profile & curriculum context on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('isml_user');
      if (stored) {
        const u = JSON.parse(stored);
        setStudent({
          id: u.id || u.studentId || 'user-student',
          name: u.name || 'Aarav Sharma',
          tenantId: u.campusId || u.tenantId || 'inst-01',
          campusName: u.campusName || u.tenantName || 'Loyola College of Arts & Science',
        });
      }
    } catch {}

    fetchCurriculum();
    fetchHistory();
  }, []);

  // Update selected level when language changes
  useEffect(() => {
    const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === selectedLanguage);
    if (langObj && !langObj.levels.includes(selectedLevel)) {
      setSelectedLevel(langObj.levels[0]);
    }
  }, [selectedLanguage]);

  const fetchCurriculum = async () => {
    try {
      const res = await fetch('/api/speaking/curriculum-context');
      const data = await res.json();
      if (data.status === 'success' && data.courses) {
        setCurriculumCourses(data.courses);
        if (data.courses.length > 0) {
          setSelectedCourseId(data.courses[0].id);
          if (data.courses[0].lessons && data.courses[0].lessons.length > 0) {
            setSelectedLessonId(data.courses[0].lessons[0].id);
          }
        }
      }
    } catch (e) {
      console.warn('Failed to load curriculum context:', e);
    }
  };

  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch(`/api/speaking/history?studentId=${student.id}`);
      const data = await res.json();
      if (data.status === 'success' && data.data) {
        setHistoryList(data.data);
      }
    } catch (e) {
      console.warn('Failed to load history:', e);
    } finally {
      setLoadingHistory(false);
    }
  };

  const startSpeakingSession = async () => {
    setIsStarting(true);
    try {
      const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === selectedLanguage);
      const payload = {
        studentId: student.id,
        studentName: student.name,
        tenantId: student.tenantId,
        language: selectedLanguage,
        framework: langObj?.framework || 'CEFR',
        proficiencyLevel: selectedLevel,
        learningMode: learningMode,
        scenario: selectedScenario,
        explanationLanguage: selectedExplanationLanguage,
        learningCategory: selectedCategory,
        topic: customTopic || undefined,
        courseId: learningMode === 'STRUCTURED' ? selectedCourseId : undefined,
        lessonId: learningMode === 'STRUCTURED' ? selectedLessonId : undefined,
        maxDurationSeconds: maxDurationMinutes * 60,
      };

      const res = await fetch('/api/speaking/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.status === 'success' && json.data) {
        setActiveSession(json.data);
      } else {
        alert(json.message || 'Failed to start speaking session');
      }
    } catch (e: any) {
      alert(`Connection Error: ${e?.message || 'Check backend status'}`);
    } finally {
      setIsStarting(false);
    }
  };

  const handleEndSession = async () => {
    if (!activeSession) return;
    const sessId = activeSession.sessionId;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setActiveSession(null);

    // End session cleanly in background (no evaluation modal)
    void fetch(`/api/speaking/session/${sessId}/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'COMPLETED' }),
    }).catch(() => {});

    fetchHistory();
  };

  const currentLang = SUPPORTED_LANGUAGES.find((l) => l.code === selectedLanguage) || SUPPORTED_LANGUAGES[0];

  return (
    <div className="min-h-[calc(100dvh-7.5rem)] sm:min-h-[calc(100dvh-4rem)] bg-[#FFFBEB] text-[#0D1B3E] flex flex-col font-sans overflow-x-hidden w-full">
      {/* Top Header Bar (only shown on launcher/history, hidden during active voice call) */}
      {!activeSession && (
        <header className="border-b-2 border-[#0D1B3E] bg-[#FEF9E7] px-3 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-30 w-full">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-center shrink-0">
            <Mic className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] tracking-tight truncate">AI Speaking Practice</h1>
            <p className="hidden sm:block text-xs font-medium text-[#0D1B3E]/70 truncate">
              {student.name} • {student.campusName}
            </p>
          </div>
        </div>
      </header>
      )}

      {/* Main Content Area (Edge-to-Edge) */}
      <main className="flex-1 w-full px-3 sm:px-6 py-4 flex flex-col">
        {/* ACTIVE LIVEKIT WEBRTC SPEAKING ARENA */}
        {activeSession ? (
          <LiveKitRoom
            serverUrl={activeSession.livekitUrl}
            token={activeSession.token}
            connect={true}
            audio={false}
            video={false}
            onDisconnected={handleEndSession}
            className="flex-1 flex flex-col w-full"
          >
            <RoomAudioRenderer />
            <SpeakingArenaInner
              session={activeSession}
              onEnd={handleEndSession}
              languageInfo={currentLang}
            />
          </LiveKitRoom>
        ) : activeTab === 'practice' ? (
          /* MINIMALIST VOICE AGENT LAUNCHER */
          <div className="flex-1 flex flex-col justify-start sm:justify-center pt-2 pb-24 sm:py-6 w-full">
            <div className="w-full bg-[#FFFDF5] rounded-none border-0 shadow-none sm:rounded-3xl sm:border-2 sm:border-[#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-4 sm:p-8 flex flex-col items-center text-center space-y-4 sm:space-y-6">
              {/* Voice Agent Icon */}
              <div className="relative flex items-center justify-center w-20 h-20 sm:w-24 sm:h-24">
                <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-[#D1FAE5] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-center">
                  <Mic className="w-7 h-7 sm:w-10 sm:h-10 text-[#0D1B3E]" />
                </div>
              </div>

              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#0D1B3E] tracking-tight">
                  AiYpan AI Voice Coach
                </h2>
                <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium">
                  Speak naturally — ask any doubt, practice conversation, or get instant feedback.
                </p>
              </div>

              {/* Compact Language Selector */}
              <div className="w-full space-y-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                  Language
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => setSelectedLanguage(lang.code)}
                      className={`min-h-[44px] py-2.5 px-2 rounded-xl border-2 text-center transition cursor-pointer ${
                        selectedLanguage === lang.code
                          ? 'bg-[#FEF3C7] border-[#0D1B3E] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] font-bold'
                          : 'bg-[#FFFBEB] border-[#0D1B3E]/30 text-[#0D1B3E]/75 hover:border-[#0D1B3E] hover:bg-[#FEF9E7]'
                      }`}
                    >
                      <div className="text-lg">{lang.flag}</div>
                      <div className="text-[11px] font-bold mt-0.5 truncate">{lang.name}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Compact Level Selector */}
              <div className="w-full space-y-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                  Level
                </span>
                <div className="flex flex-wrap justify-center gap-2">
                  {currentLang.levels.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSelectedLevel(lvl)}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-extrabold border-2 transition cursor-pointer ${
                        selectedLevel === lvl
                          ? 'bg-[#E0F2FE] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]'
                          : 'bg-[#FFFBEB] text-[#0D1B3E]/75 border-[#0D1B3E]/30 hover:border-[#0D1B3E]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Start Voice Session Button */}
              <button
                type="button"
                onClick={startSpeakingSession}
                disabled={isStarting}
                className="w-full min-h-[48px] py-4 rounded-2xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none font-extrabold text-base flex items-center justify-center space-x-2.5 transition-all cursor-pointer disabled:opacity-50"
              >
                {isStarting ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    <span>Connecting Voice Agent...</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-5 h-5" />
                    <span>Start Voice Session</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          /* PRACTICE HISTORY VIEW */
          <div className="space-y-4 flex-1 w-full">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-[#0D1B3E]">Your Speaking Practice History</h2>
                <p className="text-xs font-medium text-[#0D1B3E]/70">Past sessions, turn evaluations, and AI feedback.</p>
              </div>
              <button
                type="button"
                onClick={fetchHistory}
                className="min-h-[44px] px-4 py-2 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-xs font-bold text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] rounded-xl flex items-center space-x-1.5 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {loadingHistory ? (
              <div className="min-h-screen bg-[#FFFBEB] p-4 sm:p-6 space-y-5 animate-pulse rounded-2xl">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-between gap-4">
                    <div className="space-y-2.5 flex-1">
                      <div className="h-4 w-48 rounded bg-[#0D1B3E]/10" />
                      <div className="h-3 w-32 rounded bg-[#FEF3C7]" />
                    </div>
                    <div className="h-8 w-16 rounded-xl bg-[#E0F2FE] blur-[1px]" />
                  </div>
                ))}
              </div>
            ) : historyList.length === 0 ? (
              <div className="p-8 sm:p-12 text-center bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] rounded-2xl text-[#0D1B3E] text-sm space-y-2">
                <History className="w-8 h-8 text-[#0D1B3E]/50 mx-auto" />
                <p className="font-extrabold text-[#0D1B3E]">No speaking practice sessions yet.</p>
                <p className="text-xs text-[#0D1B3E]/70">
                  Complete your first practice in the Speaking Arena to see your scores here.
                </p>
                <button
                  onClick={() => setActiveTab('practice')}
                  className="mt-3 min-h-[44px] px-5 py-2.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] text-xs font-extrabold rounded-xl transition cursor-pointer"
                >
                  Start First Practice
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {historyList.map((item) => {
                  const lang = SUPPORTED_LANGUAGES.find((l) => l.code === item.language);
                  const overallScore = Number(item.overallScorePct) || 0;
                  return (
                    <div
                      key={item.id}
                      className="bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] rounded-2xl p-5 transition space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="text-xl">{lang?.flag || 'ðŸŒ'}</span>
                          <div>
                            <span className="text-sm font-extrabold text-[#0D1B3E]">{lang?.name || item.language}</span>
                            <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]">
                              {item.proficiencyLevel}
                            </span>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-base font-extrabold text-[#0D1B3E]">{overallScore}%</span>
                          <span className="block text-[10px] font-semibold text-[#0D1B3E]/65">Overall Score</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2 text-center bg-[#FEF9E7] p-2.5 rounded-xl border border-[#0D1B3E]/25 text-[10px]">
                        <div>
                          <span className="block text-[#0D1B3E]/65 font-semibold">Pronun.</span>
                          <span className="font-extrabold text-[#0D1B3E]">{Number(item.pronunciationScorePct) || 0}%</span>
                        </div>
                        <div>
                          <span className="block text-[#0D1B3E]/65 font-semibold">Fluency</span>
                          <span className="font-extrabold text-[#0D1B3E]">{Number(item.fluencyScorePct) || 0}%</span>
                        </div>
                        <div>
                          <span className="block text-[#0D1B3E]/65 font-semibold">Grammar</span>
                          <span className="font-extrabold text-[#0D1B3E]">{Number(item.grammarScorePct) || 0}%</span>
                        </div>
                        <div>
                          <span className="block text-[#0D1B3E]/65 font-semibold">Turns</span>
                          <span className="font-extrabold text-[#0D1B3E]">{item.totalTurns || 0}</span>
                        </div>
                      </div>

                      {item.aiFeedbackText && (
                        <p className="text-xs text-[#0D1B3E]/85 bg-[#EDE9FE]/60 p-3 rounded-xl border border-[#0D1B3E]/20 italic leading-relaxed">
                          "{item.aiFeedbackText}"
                        </p>
                      )}

                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#0D1B3E]/65 pt-1 border-t border-[#0D1B3E]/15">
                        <span>{new Date(item.startedAt).toLocaleDateString()}</span>
                        <span className="capitalize">{item.scenario ? item.scenario.toLowerCase().replace('_', ' ') : 'Conversation'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function ScoreBar({ label, score }: { label: string; score: number }) {
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-[#0D1B3E]/75 font-semibold">{label}</span>
        <span className="text-[#0D1B3E] font-extrabold">{score}%</span>
      </div>
      <div className="w-full bg-[#FEF3C7] border border-[#0D1B3E] rounded-full h-2.5 overflow-hidden">
        <div
          className="bg-[#F59E0B] h-2.5 rounded-full transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
        />
      </div>
    </div>
  );
}

interface TurnMessage {
  id: string;
  sender: 'student' | 'ai';
  text: string;
  timestamp: string;
}

const LANGUAGE_SPEECH_MAP: Record<
  string,
  { bcp47: string; initialGreeting: string }
> = {
  en: {
    bcp47: 'en-IN',
    initialGreeting:
      'Hello! I am your AI Coach. What would you like to learn today?',
  },
  de: {
    bcp47: 'de-DE',
    initialGreeting:
      'Guten Tag! Willkommen in der Sprecharena. Wie geht es dir heute und worÃ¼ber mÃ¶chtest du sprechen?',
  },
  fr: {
    bcp47: 'fr-FR',
    initialGreeting:
      'Bonjour ! Bienvenue Ã  votre sÃ©ance d\'expression orale. Comment allez-vous aujourdâ€™hui ?',
  },
  es: {
    bcp47: 'es-ES',
    initialGreeting:
      'Â¡Hola! Bienvenido a tu sesiÃ³n de conversaciÃ³n. Â¿CÃ³mo estÃ¡s hoy y de quÃ© te gustarÃ­a hablar?',
  },
  ja: {
    bcp47: 'ja-JP',
    initialGreeting:
      'ã“ã‚“ã«ã¡ã¯ï¼ã‚¹ãƒ”ãƒ¼ã‚­ãƒ³ã‚°ç·´ç¿’ã¸ã‚ˆã†ã“ãã€‚ä»Šæ—¥ã®æ°—åˆ†ã¯ã„ã‹ãŒã§ã™ã‹ï¼Ÿ',
  },
  ko: {
    bcp47: 'ko-KR',
    initialGreeting:
      'ì•ˆë…•í•˜ì„¸ìš”! í•œêµ­ì–´ ë§í•˜ê¸° ì—°ìŠµì— ì˜¤ì‹  ê²ƒì„ í™˜ì˜í•©ë‹ˆë‹¤. ë¬´ì—‡ì„ ë°°ìš°ê³  ì‹¶ìœ¼ì‹ ê°€ìš”?',
  },
};

const SUGGESTED_PRACTICE_PROMPTS: Record<string, string[]> = {
  en: [
    "Hello Coach! I'm feeling great today, how about you?",
    "Teach me 5 daily useful English vocabulary words.",
    "Can you correct this sentence: I goed to market yesterday.",
    "Can we practice a job interview in English?",
  ],
  de: [
    "Guten Tag! Mir geht es sehr gut, und Ihnen?",
    "KÃ¶nnen Sie mir 5 nÃ¼tzliche AlltagswÃ¶rter beibringen?",
    "KÃ¶nnen wir eine Unterhaltung im Restaurant Ã¼ben?",
  ],
  fr: [
    "Bonjour! Je vais trÃ¨s bien aujourd'hui, et vous?",
    "Pouvez-vous m'apprendre 5 mots de vocabulaire utiles?",
    "Pouvons-nous nous entraÃ®ner Ã  commander dans un restaurant?",
  ],
  es: [
    "Â¡Hola! Me siento muy bien hoy, Â¿y tÃº?",
    "Â¿Puedes enseÃ±arme 5 palabras Ãºtiles para el dÃ­a a dÃ­a?",
    "Â¿Podemos practicar una conversaciÃ³n en un restaurante?",
  ],
  ja: [
    "ã“ã‚“ã«ã¡ã¯ï¼ä»Šæ—¥ã®æ°—åˆ†ã¯ã¨ã¦ã‚‚è‰¯ã„ã§ã™ã€‚",
    "æ—¥å¸¸ç”Ÿæ´»ã§å½¹ç«‹ã¤æ—¥æœ¬èªžã®å˜èªžã‚’æ•™ãˆã¦ãã ã•ã„ã€‚",
    "ãƒ¬ã‚¹ãƒˆãƒ©ãƒ³ã§ã®æ³¨æ–‡ã®ç·´ç¿’ã‚’ã—ãŸã„ã§ã™ã€‚",
  ],
  ko: [
    "ì•ˆë…•í•˜ì„¸ìš”! ì˜¤ëŠ˜ ê¸°ë¶„ì´ ì•„ì£¼ ì¢‹ìŠµë‹ˆë‹¤.",
    "ì¼ìƒì—ì„œ ìžì£¼ ì“°ëŠ” í•œêµ­ì–´ ë‹¨ì–´ë¥¼ ê°€ë¥´ì³ ì£¼ì„¸ìš”.",
    "ì‹ë‹¹ì—ì„œ ì£¼ë¬¸í•˜ëŠ” ì—°ìŠµì„ í•˜ê³  ì‹¶ìŠµë‹ˆë‹¤.",
  ],
};

/**
 * Interactive Speaking Arena Component
 * Coordinates live speech recognition (STT), continuous multi-sentence accumulation,
 * silence detection / VAD debounce, Gemini/AI conversational turn dispatch,
 * real-time written transcript feed, native speech synthesis (TTS), and audio visualizer.
 */
function SpeakingArenaInner({
  session,
  onEnd,
  languageInfo,
}: {
  session: SpeakingSessionData;
  onEnd: () => void;
  languageInfo: LanguageOption;
}) {
  const { isMicrophoneEnabled, localParticipant } = useLocalParticipant();
  const connectionState = useConnectionState();
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [micActive, setMicActive] = useState<boolean>(true);
  const [micPermission, setMicPermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  const [micVolume, setMicVolume] = useState<number>(0);
  const [speechError, setSpeechError] = useState<string | null>(null);

  // Conversation & Speech States
  const [messages, setMessages] = useState<TurnMessage[]>([]);
  const [accumulatedSpeech, setAccumulatedSpeech] = useState<string>('');
  const [interimText, setInterimText] = useState<string>('');
  const [inputText, setInputText] = useState<string>('');
  const [isListening, setIsListening] = useState<boolean>(true);
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [isCapturingVoice, setIsCapturingVoice] = useState<boolean>(false);
  const [isSpeechMuted, setIsSpeechMuted] = useState<boolean>(false);
  const [wrongLangNotice, setWrongLangNotice] = useState<string | null>(null);
  const [showMobileTranscript, setShowMobileTranscript] = useState<boolean>(false);

  const recognitionRef = useRef<any>(null);
  const accumulatedSpeechRef = useRef<string>('');
  const interimTextRef = useRef<string>('');
  const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isSpeakingRef = useRef<boolean>(false);
  const isThinkingRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const hasSpokenRef = useRef<boolean>(false);
  const audioSilenceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recordingStartTimeRef = useRef<number>(0);
  // Web Speech API real-time text — used as fast-path to skip Deepgram STT
  const webSpeechFinalRef = useRef<string>('');

  isSpeakingRef.current = isSpeaking;
  isThinkingRef.current = isThinking;
  isMutedRef.current = isSpeechMuted;

  const speechConfig =
    LANGUAGE_SPEECH_MAP[session.language] || LANGUAGE_SPEECH_MAP.en;

  // Elapsed Timer
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Hardware Mic Permission & Audio Level Meter via Web Audio API
  useEffect(() => {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;

    let audioCtx: AudioContext | null = null;
    let stream: MediaStream | null = null;
    let animId: number;
    let isDisposed = false;
    let resumeAudioOnGesture: (() => void) | null = null;

    const startRecorderOnStream = (s: MediaStream) => {
      if (isDisposed || typeof MediaRecorder === 'undefined') return;
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.ondataavailable = null;
          mediaRecorderRef.current.onstop = null;
          try {
            mediaRecorderRef.current.stop();
          } catch {}
        }
        const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
        let recorder: MediaRecorder;
        try {
          recorder = preferredMime
            ? new MediaRecorder(s, { mimeType: preferredMime })
            : new MediaRecorder(s);
        } catch {
          recorder = new MediaRecorder(s);
        }
        audioChunksRef.current = [];
        hasSpokenRef.current = false;
        setIsCapturingVoice(false);
        recordingStartTimeRef.current = Date.now();
        recorder.ondataavailable = (ev: BlobEvent) => {
          // Always preserve Chunk #0 (WebM EBML header) and subsequent chunks intact
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
          // Rotate idle silent buffer every ~6s so we don't upload long leading silence
          if (
            !hasSpokenRef.current &&
            !isSpeakingRef.current &&
            !isThinkingRef.current &&
            audioChunksRef.current.length > 24
          ) {
            setTimeout(() => {
              if (!hasSpokenRef.current && !isSpeakingRef.current && !isThinkingRef.current) {
                startRecorderOnStream(s);
              }
            }, 0);
          }
        };
        recorder.start(250);
        mediaRecorderRef.current = recorder;
      } catch (recErr) {
        console.warn('MediaRecorder init notice:', recErr);
      }
    };

    navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      .then((s) => {
        if (isDisposed) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        mediaStreamRef.current = s;
        setMicPermission('granted');
        setIsListening(true);
        startRecorderOnStream(s);

        try {
          const AudioContextClass =
            window.AudioContext || (window as any).webkitAudioContext;
          audioCtx = new AudioContextClass();
          if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
          }
          resumeAudioOnGesture = () => {
            if (audioCtx && audioCtx.state === 'suspended') {
              audioCtx.resume().catch(() => {});
            }
          };
          document.addEventListener('pointerdown', resumeAudioOnGesture);
          document.addEventListener('keydown', resumeAudioOnGesture);

          const source = audioCtx.createMediaStreamSource(s);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);

          const bufferLength = analyser.fftSize;
          const dataArray = new Uint8Array(bufferLength);

          let speechFrames = 0;
          let calFrames = 0;
          let calSum = 0;
          let noiseFloor = 3;
          let calibrated = false;
          const updateMeter = () => {
            if (audioCtx && audioCtx.state === 'suspended') {
              audioCtx.resume().catch(() => {});
            }
            if (isMutedRef.current || !micActive) {
              setMicVolume(0);
              speechFrames = 0;
            } else {
              // Time-domain RMS gives strong, accurate speech energy across all vocal frequencies
              analyser.getByteTimeDomainData(dataArray);
              let sumSq = 0;
              for (let i = 0; i < bufferLength; i++) {
                const centered = dataArray[i] - 128;
                sumSq += centered * centered;
              }
              const rms = Math.sqrt(sumSq / bufferLength);
              const pct = Math.min(100, Math.round((rms / 32) * 100));
              setMicVolume(pct);

              // Calibrate ambient noise floor once over first ~15 frames (~250ms), capped safely at 8
              if (!calibrated) {
                calSum += pct;
                calFrames += 1;
                if (calFrames >= 15) {
                  noiseFloor = Math.min(8, calSum / calFrames);
                  calibrated = true;
                }
              }

              // During AI speech: ignore VAD entirely — prevent echo/interrupt
              // Only allow barge-in via orb click (handleOrbClick)
              const speechThreshold = Math.max(14, noiseFloor + 8);
              if (
                calibrated &&
                !document.hidden &&
                !isSpeakingRef.current &&   // ← NEVER trigger VAD while AI is speaking
                !isThinkingRef.current &&
                pct > speechThreshold
              ) {
                speechFrames += 1;
                if (speechFrames >= 3) {
                  if (!hasSpokenRef.current) {
                    hasSpokenRef.current = true;
                    setIsCapturingVoice(true);
                    setIsListening(true);
                  }
                  if (audioSilenceTimerRef.current) {
                    clearTimeout(audioSilenceTimerRef.current);
                  }
                  audioSilenceTimerRef.current = setTimeout(() => {
                    flushAndSendAudio(true);
                  }, 700);
                }
              } else if (isSpeakingRef.current) {
                // AI is speaking — reset frame counter, don't accumulate
                speechFrames = 0;
              } else {
                speechFrames = 0;
              }
            }
            animId = requestAnimationFrame(updateMeter);
          };
          updateMeter();
        } catch (e) {
          console.warn('Mic meter notice:', e);
        }
      })
      .catch((err) => {
        console.warn('Microphone permission denied or blocked:', err);
        setMicPermission('denied');
      });

    return () => {
      isDisposed = true;
      if (resumeAudioOnGesture) {
        document.removeEventListener('pointerdown', resumeAudioOnGesture);
        document.removeEventListener('keydown', resumeAudioOnGesture);
      }
      if (animId) cancelAnimationFrame(animId);
      if (audioSilenceTimerRef.current) clearTimeout(audioSilenceTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (audioCtx) {
        try {
          audioCtx.close();
        } catch {}
      }
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      mediaStreamRef.current = null;
    };
  }, [micActive]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, interimText, accumulatedSpeech, isThinking]);

  // Initial greeting from AI Coach on entry
  useEffect(() => {
    const greetingText = speechConfig.initialGreeting;
    const initialMsg: TurnMessage = {
      id: `initial-greeting-${Date.now()}`,
      sender: 'ai',
      text: greetingText,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    setMessages([initialMsg]);
  }, [session.sessionId]);

  // Flush recorded audio buffer and send speech directly to Deepgram + Gemini
  const flushAndSendAudio = (forceSend = false) => {
    if (audioSilenceTimerRef.current) {
      clearTimeout(audioSilenceTimerRef.current);
      audioSilenceTimerRef.current = null;
    }
    if ((!forceSend && !hasSpokenRef.current) || isThinkingRef.current) return;

    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;

    hasSpokenRef.current = false;
    setIsCapturingVoice(false);

    const rawMime = recorder.mimeType || 'audio/webm';
    const cleanMime = rawMime.split(';')[0] || 'audio/webm';
    const durationSec = Math.max(1, Math.round((Date.now() - recordingStartTimeRef.current) / 1000));

    recorder.onstop = () => {
      const chunks = [...audioChunksRef.current];
      audioChunksRef.current = [];

      // Start fresh recorder only if AI is NOT speaking right now
      if (mediaStreamRef.current && micActive && !isSpeakingRef.current) {
        try {
          const nextRec = new MediaRecorder(mediaStreamRef.current, { mimeType: rawMime });
          recordingStartTimeRef.current = Date.now();
          nextRec.ondataavailable = (ev: BlobEvent) => {
            if (ev.data && ev.data.size > 0) {
              audioChunksRef.current.push(ev.data);
            }
            if (
              !hasSpokenRef.current &&
              !isSpeakingRef.current &&
              !isThinkingRef.current &&
              audioChunksRef.current.length > 24
            ) {
              setTimeout(() => {
                if (!hasSpokenRef.current && !isSpeakingRef.current && !isThinkingRef.current) {
                  ensureFreshRecorder();
                }
              }, 0);
            }
          };
          nextRec.start(250);
          mediaRecorderRef.current = nextRec;
        } catch {}
      }

      if (chunks.length === 0) return;
      const blob = new Blob(chunks, { type: cleanMime });
      if (blob.size < 1200) return;

      const reader = new FileReader();
      reader.onloadend = () => {
        const resultStr = String(reader.result || '');
        const base64 = resultStr.includes(',') ? resultStr.split(',')[1] : resultStr;
        if (base64) {
          handleSendTurn('', base64, cleanMime, durationSec);
        }
      };
      reader.readAsDataURL(blob);
    };

    try {
      recorder.stop();
    } catch {}
  };

  // Submit current accumulated speech (manual trigger)
  const submitCurrentSpeech = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      flushAndSendAudio(true);
      return;
    }
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    const fullUtterance = (
      accumulatedSpeechRef.current +
      ' ' +
      interimTextRef.current
    )
      .replace(/\s+/g, ' ')
      .trim();

    if (!fullUtterance || isThinkingRef.current) return;

    // Reset speech buffers
    accumulatedSpeechRef.current = '';
    interimTextRef.current = '';
    setAccumulatedSpeech('');
    setInterimText('');

    handleSendTurn(fullUtterance);
  };

  // Browser Web Speech API disabled — pure MediaRecorder + Deepgram STT avoids Windows Chrome mic conflict
  useEffect(() => {
    setIsListening(micActive);
  }, [micActive]);

  // Start or restart a clean MediaRecorder with an intact WebM EBML header at chunk 0
  // NEVER call this while AI is speaking — only call after onend/onerror settle
  const ensureFreshRecorder = () => {
    if (!mediaStreamRef.current || !micActive || typeof MediaRecorder === 'undefined') return;
    if (isSpeakingRef.current) return; // Guard: don't start while AI TTS is active
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      let freshRec: MediaRecorder;
      try {
        freshRec = preferredMime
          ? new MediaRecorder(mediaStreamRef.current, { mimeType: preferredMime })
          : new MediaRecorder(mediaStreamRef.current);
      } catch {
        freshRec = new MediaRecorder(mediaStreamRef.current);
      }
      audioChunksRef.current = [];
      hasSpokenRef.current = false;
      setIsCapturingVoice(false);
      recordingStartTimeRef.current = Date.now();
      freshRec.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
        if (
          !hasSpokenRef.current &&
          !isSpeakingRef.current &&
          !isThinkingRef.current &&
          audioChunksRef.current.length > 24
        ) {
          setTimeout(() => {
            if (!hasSpokenRef.current && !isSpeakingRef.current && !isThinkingRef.current) {
              ensureFreshRecorder();
            }
          }, 0);
        }
      };
      freshRec.start(250);
      mediaRecorderRef.current = freshRec;
    } catch {}
  };

  // Speech Synthesis helper with 30s watchdog to ensure mic is never blocked
  const speakAudio = (text: string) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (isMutedRef.current) return;

    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    const cleanSpokenText = text
      .replace(/[*_`#~â€¢ðŸŽ¯ðŸŽ™ï¸âœ¨]/g, '')
      .replace(/\/[^/\s]+\//g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const utterance = new SpeechSynthesisUtterance(cleanSpokenText);
    utterance.lang = speechConfig.bcp47;
    utterance.rate = 0.95;

    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find(
      (v) =>
        v.lang.startsWith(session.language) ||
        v.lang.replace('_', '-').startsWith(speechConfig.bcp47),
    );
    if (voice) {
      utterance.voice = voice;
    }

    // Smart dynamic watchdog based on word count so Turn 2+ never hangs 30s if Chrome drops onend
    const wordCount = cleanSpokenText.split(/\s+/).filter(Boolean).length;
    const watchdogMs = Math.min(18000, Math.max(2500, wordCount * 430 + 1500));
    const watchdog = setTimeout(() => {
      setIsSpeaking(false);
      isSpeakingRef.current = false;
      ensureFreshRecorder();
    }, watchdogMs);

    utterance.onstart = () => {
      setIsSpeaking(true);
      isSpeakingRef.current = true;
      hasSpokenRef.current = false;
      setIsCapturingVoice(false);
      // Clear any accumulated text — it was from before AI spoke
      webSpeechFinalRef.current = '';
      accumulatedSpeechRef.current = '';
      interimTextRef.current = '';
      try { recognitionRef.current?.stop(); } catch {}
      // Cancel any pending silence submit
      if (audioSilenceTimerRef.current) {
        clearTimeout(audioSilenceTimerRef.current);
        audioSilenceTimerRef.current = null;
      }
      // FULLY stop & kill the recorder while AI is speaking.
      // This prevents AI echo from being captured and re-sent as a "turn".
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        rec.ondataavailable = null;  // drop any pending data — it's echo
        rec.onstop = null;
        try { rec.stop(); } catch {}
      }
      mediaRecorderRef.current = null;
      audioChunksRef.current = [];
    };

    utterance.onend = () => {
      clearTimeout(watchdog);
      // Wait 500ms for echo to fully settle, then spin up a fresh recorder
      setTimeout(() => {
        hasSpokenRef.current = false;
        setIsCapturingVoice(false);
        setIsSpeaking(false);
        isSpeakingRef.current = false;
        webSpeechFinalRef.current = ''; // fresh slate for next student turn
        // Now it's safe to start listening again
        ensureFreshRecorder();
        try { recognitionRef.current?.start(); } catch {}
      }, 500);
    };

    utterance.onerror = () => {
      clearTimeout(watchdog);
      hasSpokenRef.current = false;
      setIsCapturingVoice(false);
      setIsSpeaking(false);
      isSpeakingRef.current = false;
      ensureFreshRecorder();
      try { recognitionRef.current?.start(); } catch {}
    };

    // 50ms micro-delay after cancel() prevents Windows Chrome from dropping onend on Turn 2+
    setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch {}
    }, 50);
  };

  // Turn dispatcher (supports full multimodal audio OR typed text)
  const handleSendTurn = async (
    textToSend: string,
    audioBase64?: string,
    audioMimeType?: string,
    audioDurationSeconds?: number,
  ) => {
    const cleanText = textToSend.trim();
    if ((!cleanText && !audioBase64) || isThinkingRef.current) return;

    const tempMsgId = `std-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const studentTurnMsg: TurnMessage = {
      id: tempMsgId,
      sender: 'student',
      text: cleanText || '🎤 Transcribing your voice...',
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    setMessages((prev) => [...prev, studentTurnMsg]);
    isThinkingRef.current = true;
    setIsThinking(true);
    setInputText('');
    setInterimText('');

    try {
      const res = await fetch(`/api/speaking/session/${session.sessionId}/turn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText || undefined,
          audioBase64: audioBase64 || undefined,
          audioMimeType: audioMimeType || undefined,
          audioDurationSeconds: audioDurationSeconds || undefined,
        }),
      });

      const json = await res.json();
      if (json.status === 'ignored') {
        setMessages((prev) => prev.filter((m) => m.id !== tempMsgId));
        isThinkingRef.current = false;
        setIsThinking(false);
        return;
      }
      if (json.status === 'success' && json.data?.aiText) {
        const verifiedStudentText = json.data.studentText || cleanText || '[Voice]';
        const aiResponseText = json.data.aiText;
        const aiTurnMsg: TurnMessage = {
          id: `ai-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          sender: 'ai',
          text: aiResponseText,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };

        setMessages((prev) =>
          prev
            .map((m) => (m.id === tempMsgId ? { ...m, text: verifiedStudentText } : m))
            .concat(aiTurnMsg),
        );
        isThinkingRef.current = false;
        setIsThinking(false);
        if (json.data.wrongLanguage) {
          setWrongLangNotice(
            `Please speak in ${languageInfo.name} (${languageInfo.nativeName}) — I'm here to help you practice!`,
          );
          setTimeout(() => setWrongLangNotice(null), 6500);
        } else {
          setWrongLangNotice(null);
        }
        speakAudio(aiResponseText);
      } else {
        throw new Error(json.message || 'Turn error');
      }
    } catch (err: any) {
      console.warn('Backend turn notice:', err);
      setMessages((prev) => prev.filter((m) => m.id !== tempMsgId));
      isThinkingRef.current = false;
      setIsThinking(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputText.trim()) {
      handleSendTurn(inputText.trim());
    }
  };

  const formatTimer = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const toggleMic = async () => {
    const nextMic = !micActive;
    setMicActive(nextMic);
    if (localParticipant) {
      try {
        await localParticipant.setMicrophoneEnabled(nextMic);
      } catch {}
    }
    if (!nextMic) {
      setIsListening(false);
      try {
        recognitionRef.current?.stop();
      } catch {}
    } else {
      setIsListening(true);
      try {
        recognitionRef.current?.start();
      } catch {}
    }
  };

  const requestMicPermission = async () => {
    try {
      if (typeof window !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        await navigator.mediaDevices.getUserMedia({ audio: true });
        setMicPermission('granted');
        setSpeechError(null);
        setMicActive(true);
        if (recognitionRef.current) {
          try {
            recognitionRef.current.start();
          } catch {}
        }
      }
    } catch (err: any) {
      console.warn('Microphone permission request error:', err);
      setMicPermission('denied');
      setSpeechError('Microphone permission denied. Please click the lock/settings icon in your browser address bar.');
    }
  };

  const handleOrbClick = () => {
    if (isSpeakingRef.current && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      isSpeakingRef.current = false;
      ensureFreshRecorder();
      return;
    }
    if (hasSpokenRef.current || accumulatedSpeechRef.current.trim() || interimTextRef.current.trim()) {
      submitCurrentSpeech();
      return;
    }
    if (micPermission !== 'granted') {
      requestMicPermission();
      return;
    }
    toggleMic();
  };

  const isConnected = connectionState === ConnectionState.Connected;

  return (
    <div className="flex-1 flex flex-col w-full gap-3">
      {/* Wrong Language Friendly Banner */}
      {wrongLangNotice && (
        <div className="bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] rounded-2xl px-4 py-2.5 flex items-center justify-between text-xs text-[#0D1B3E]">
          <div className="flex items-center space-x-2.5">
            <Globe2 className="w-4 h-4 text-[#0D1B3E] shrink-0" />
            <span className="font-bold">{wrongLangNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setWrongLangNotice(null)}
            className="min-h-[44px] px-2 text-[#0D1B3E] hover:underline font-extrabold ml-3 shrink-0 cursor-pointer"
          >
            Got it
          </button>
        </div>
      )}

      {/* Mic Permission Alert Banner */}
      {micPermission === 'denied' && (
        <div className="bg-[#FCE7F3] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] rounded-2xl p-4 flex items-center justify-between text-xs text-[#0D1B3E]">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] flex items-center justify-center text-[#0D1B3E] shrink-0">
              <MicOff className="w-5 h-5" />
            </div>
            <div>
              <p className="font-extrabold text-[#0D1B3E] text-sm">Microphone Access is Blocked</p>
              <p className="text-[#0D1B3E]/75 text-xs mt-0.5 font-medium">
                Allow Microphone in your browser address bar, then click Retry.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestMicPermission}
            className="min-h-[44px] px-4 py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] font-extrabold text-xs rounded-xl transition shrink-0 ml-3 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {speechError && micPermission !== 'denied' && (
        <div className="bg-[#FEF3C7] border-2 border-[#0D1B3E] rounded-xl px-4 py-2 flex items-center justify-between text-xs text-[#0D1B3E] font-medium">
          <span>{speechError}</span>
          <button
            type="button"
            onClick={() => setSpeechError(null)}
            className="min-h-[44px] px-2 text-[#0D1B3E] font-extrabold hover:underline ml-2 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Responsive Call Stage: Mobile-first 1-col, Tablet/Desktop 12-col */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 flex-1 min-h-0">
        {/* AI Voice Call Stage (Mobile full-screen native call, Desktop 5 cols) */}
        <div
          className={`${
            showMobileTranscript ? 'hidden lg:flex' : 'flex'
          } lg:col-span-5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl sm:rounded-3xl p-4 sm:p-6 flex-col justify-between items-center shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] relative overflow-hidden min-h-[calc(100dvh-1.5rem)] lg:min-h-0 lg:h-[calc(100dvh-2rem)]`}
        >
          {/* Top Minimal Pill */}
          <div className="w-full flex items-center justify-between text-xs text-[#0D1B3E] z-10">
            <div className="flex items-center space-x-2">
              <span>{languageInfo.flag}</span>
              <span className="font-extrabold text-[#0D1B3E]">{languageInfo.name}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]">
                {session.proficiencyLevel}
              </span>
            </div>
            <div className="flex items-center space-x-1.5">
              <button
                type="button"
                onClick={() => {
                  const lastAi = [...messages].reverse().find((m) => m.sender === 'ai');
                  if (lastAi) speakAudio(lastAi.text);
                }}
                className="min-h-[44px] px-3 py-1.5 rounded-full bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] text-[11px] font-bold flex items-center space-x-1 transition border-2 border-[#0D1B3E] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#0D1B3E]" />
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextMuted = !isSpeechMuted;
                  setIsSpeechMuted(nextMuted);
                  if (nextMuted && typeof window !== 'undefined') {
                    window.speechSynthesis?.cancel();
                  }
                }}
                className="min-h-[44px] min-w-[44px] p-2 rounded-full bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] transition border-2 border-[#0D1B3E] flex items-center justify-center cursor-pointer"
                title={isSpeechMuted ? 'Unmute AI Voice' : 'Mute AI Voice'}
              >
                {isSpeechMuted ? <VolumeX className="w-4 h-4 text-[#0D1B3E]" /> : <Volume2 className="w-4 h-4 text-[#0D1B3E]" />}
              </button>
            </div>
          </div>

          {/* Center AI Agent Orb + Reactive Waveform + Timer */}
          <div className="flex flex-col items-center justify-center my-auto py-4 relative z-10 w-full">
            <div className="relative flex items-center justify-center w-48 h-48 sm:w-52 sm:h-52">
              {/* Outer Dashed Orbital Ring */}
              <div
                className={`absolute inset-1 rounded-full border-2 border-dashed transition-all duration-500 ${
                  isSpeaking
                    ? 'border-[#0D1B3E] animate-[spin_6s_linear_infinite]'
                    : isThinking
                    ? 'border-[#F59E0B] animate-[spin_2.5s_linear_infinite]'
                    : micActive
                    ? 'border-[#0D1B3E]/40 animate-[spin_12s_linear_infinite]'
                    : 'border-[#0D1B3E]/25'
                }`}
              />

              {/* Clickable AI Agent Core Orb (Reacts to Voice Volume) */}
              <button
                type="button"
                onClick={handleOrbClick}
                title={isSpeaking ? 'Tap to interrupt' : 'Tap to mute/unmute'}
                style={{
                  transform:
                    micActive && !isSpeaking && !isThinking
                      ? `scale(${1 + Math.min(0.14, (micVolume / 100) * 0.14)})`
                      : undefined,
                }}
                className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-full flex items-center justify-center border-2 border-[#0D1B3E] cursor-pointer transition-all duration-150 hover:scale-105 active:scale-95 focus:outline-none shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] ${
                  isSpeaking
                    ? 'bg-[#EDE9FE] animate-pulse'
                    : isThinking
                    ? 'bg-[#FEF3C7]'
                    : isCapturingVoice
                    ? 'bg-[#D1FAE5]'
                    : micActive
                    ? 'bg-[#E0F2FE]'
                    : 'bg-[#FCE7F3]'
                }`}
              >
                {isSpeaking ? (
                  <Volume2 className="w-12 h-12 text-[#0D1B3E] animate-pulse relative z-10" />
                ) : isThinking ? (
                  <RefreshCw className="w-11 h-11 text-[#0D1B3E] animate-spin relative z-10" />
                ) : micActive ? (
                  <Mic className="w-12 h-12 text-[#0D1B3E] relative z-10" />
                ) : (
                  <MicOff className="w-12 h-12 text-[#0D1B3E] relative z-10" />
                )}
              </button>
            </div>

            {/* Dynamic Multi-Bar Audio Waveform */}
            <div className="flex items-center justify-center space-x-1 mt-4 h-10 px-4">
              {[0.25, 0.45, 0.7, 0.9, 1, 0.75, 0.95, 0.65, 0.85, 0.55, 0.9, 0.7, 0.45, 0.3].map((factor, idx) => {
                const h = isSpeaking
                  ? 10 + Math.round(factor * 26)
                  : micActive
                  ? Math.max(4, Math.min(36, Math.round((micVolume / 100) * 36 * factor + 4)))
                  : 4;
                return (
                  <span
                    key={idx}
                    className={`w-1.5 rounded-full bg-[#0D1B3E] transition-all duration-75 ${
                      isSpeaking ? 'animate-pulse' : ''
                    }`}
                    style={{ height: `${h}px` }}
                  />
                );
              })}
            </div>

            {/* Call Timer & Live Status */}
            <div className="mt-2 text-center space-y-1">
              <div className="text-sm font-mono font-extrabold text-[#0D1B3E] tracking-widest">
                {formatTimer(elapsedSeconds)}
              </div>
              <p className="text-xs font-bold text-[#0D1B3E]/75">
                {isSpeaking
                  ? 'AI Coach Speaking...'
                  : isThinking
                  ? 'Thinking...'
                  : isCapturingVoice
                  ? 'Hearing You...'
                  : micActive
                  ? `Listening in ${languageInfo.name}...`
                  : 'Microphone Muted'}
              </p>
            </div>

            {/* Latest Live Caption Preview on Mobile */}
            {messages.length > 0 && (
              <div className="lg:hidden mt-3 text-xs font-medium text-[#0D1B3E] text-center max-w-xs max-h-24 overflow-y-auto px-3.5 py-2 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] leading-relaxed">
                {messages[messages.length - 1].text}
              </div>
            )}
          </div>

          {/* 3 Circular Call Controls (Mute | Transcript | End Call) */}
          <div className="flex items-center justify-center space-x-6 pt-2 z-10">
            <button
              type="button"
              onClick={toggleMic}
              className={`w-12 h-12 rounded-full flex items-center justify-center border-2 border-[#0D1B3E] transition shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] cursor-pointer ${
                micActive
                  ? 'bg-[#D1FAE5] text-[#0D1B3E] hover:bg-[#A7F3D0]'
                  : 'bg-[#FCE7F3] text-[#0D1B3E]'
              }`}
              title={micActive ? 'Mute Mic' : 'Unmute Mic'}
            >
              {micActive ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => setShowMobileTranscript((v) => !v)}
              className="w-12 h-12 rounded-full flex items-center justify-center bg-[#E0F2FE] border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#BAE6FD] transition shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] lg:hidden cursor-pointer"
              title="Toggle Live Transcript"
            >
              <MessageSquare className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onEnd}
              className="w-14 h-14 rounded-full flex items-center justify-center bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] transition transform hover:scale-105 active:scale-95 cursor-pointer"
              title="End Call"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        </div>

        {/* Right Live Conversation Transcript Panel (Mobile full-height toggleable, Desktop 7 cols) */}
        <div
          className={`${
            showMobileTranscript ? 'flex' : 'hidden lg:flex'
          } lg:col-span-7 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 flex-col justify-between shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] min-h-[calc(100dvh-1.5rem)] lg:min-h-0 lg:h-[calc(100dvh-2rem)]`}
        >
          {/* Transcript Header */}
          <div className="flex items-center justify-between pb-3 border-b-2 border-[#0D1B3E]/15">
            <div className="flex items-center space-x-2">
              <MessageSquare className="w-4 h-4 text-[#0D1B3E]" />
              <h2 className="text-sm font-extrabold text-[#0D1B3E]">Live Call Transcript</h2>
              <span className="text-xs font-bold text-[#0D1B3E]/65">({messages.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setShowMobileTranscript(false)}
              className="lg:hidden min-h-[44px] px-3 py-1 rounded-full bg-[#E0F2FE] text-[#0D1B3E] text-xs font-extrabold border-2 border-[#0D1B3E] cursor-pointer"
            >
              Back to Call
            </button>
            <span className="hidden lg:inline text-[11px] font-semibold text-[#0D1B3E]/60">Synchronized</span>
          </div>

          {/* Scrollable Dialogue History */}
          <div className="flex-1 overflow-y-auto space-y-3.5 py-4 pr-1 max-h-[380px] scrollbar-thin">
            {messages.map((m) => {
              const isAi = m.sender === 'ai';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isAi ? 'items-start' : 'items-end'}`}
                >
                  <div className="flex items-center space-x-1.5 mb-1 px-1">
                    <span className="text-[10px] font-extrabold text-[#0D1B3E]/75">
                      {isAi ? `AI Coach (${languageInfo.name})` : 'You'}
                    </span>
                    <span className="text-[9px] font-semibold text-[#0D1B3E]/50">• {m.timestamp}</span>
                  </div>

                  <div
                    className={`max-w-[85%] rounded-2xl p-3.5 text-xs font-medium leading-relaxed border-2 border-[#0D1B3E] flex items-start space-x-2.5 ${
                      isAi
                        ? 'bg-[#EDE9FE] text-[#0D1B3E] rounded-tl-sm'
                        : 'bg-[#FEF3C7] text-[#0D1B3E] rounded-tr-sm'
                    }`}
                  >
                    <div className="flex-1 whitespace-pre-wrap">{m.text}</div>
                    {isAi && (
                      <button
                        type="button"
                        onClick={() => speakAudio(m.text)}
                        className="text-[#0D1B3E] p-1.5 rounded-lg hover:bg-[#0D1B3E]/10 transition cursor-pointer shrink-0"
                        title="Listen"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {isThinking && (
              <div className="flex flex-col items-start">
                <div className="text-[10px] font-extrabold text-[#0D1B3E]/70 mb-1 px-1">AI Coach is thinking...</div>
                <div className="bg-[#EDE9FE] border-2 border-[#0D1B3E] rounded-2xl rounded-tl-sm p-3.5 flex items-center space-x-2 text-xs text-[#0D1B3E]">
                  <span className="w-2 h-2 rounded-full bg-[#0D1B3E] animate-bounce" />
                  <span className="w-2 h-2 rounded-full bg-[#F59E0B] animate-bounce [animation-delay:0.2s]" />
                  <span className="w-2 h-2 rounded-full bg-[#0D1B3E] animate-bounce [animation-delay:0.4s]" />
                </div>
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>

          {/* Bottom Manual Text Input Bar */}
          <form onSubmit={handleManualSubmit} className="pt-2 flex items-center space-x-2">
            <input
              type="text"
              placeholder={`Speak or type in ${languageInfo.name}...`}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isThinking}
              className="flex-1 min-h-[44px] bg-[#FFFBEB] border-2 border-[#0D1B3E] rounded-xl px-4 py-2.5 text-xs font-medium text-[#0D1B3E] placeholder-[#0D1B3E]/50 focus:outline-none focus:bg-[#FEF9E7] transition disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isThinking}
              className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] transition disabled:opacity-40 flex items-center justify-center cursor-pointer"
              title="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

