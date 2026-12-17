"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { fastFetch, resilientFetch } from '@/lib/fastCache';
import { useToast } from '@/context/ToastContext';
import AiLanguageTutorPanel from '@/components/doubts/AiLanguageTutorPanel';

interface RagCitation {
  id: string;
  sessionNumber?: number | null;
  title?: string;
  similarity?: number | null;
  excerpt?: string;
}

interface RagAnswerState {
  question: string;
  answer: string;
  citations: RagCitation[];
  contextUsedTokens?: number;
  pgvectorActive?: boolean;
  semanticCacheHit?: boolean;
}

function normalizeCitations(raw: any): RagCitation[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((c: any, idx: number) => {
    const rawScore = c?.similarity ?? c?.score ?? c?.rrfScore ?? c?.vectorScore ?? null;
    const numScore = typeof rawScore === 'number' && Number.isFinite(rawScore) ? rawScore : null;
    const rawSession = c?.sessionNumber ?? c?.session_number ?? null;
    const numSession = typeof rawSession === 'number' && Number.isFinite(rawSession) ? rawSession : null;
    return {
      id: String(c?.chunkId || c?.id || (c?.sourceId ? `${c.sourceId}-${idx}` : `cit-${idx}`)),
      sessionNumber: numSession,
      title: typeof c?.title === 'string' && c.title.trim() ? c.title.trim() : undefined,
      similarity: numScore,
      excerpt:
        typeof (c?.excerpt || c?.snippet || c?.chunkText) === 'string'
          ? String(c?.excerpt || c?.snippet || c?.chunkText).trim()
          : undefined,
    };
  });
}

interface ChatMessage {
  id: string;
  senderRole: 'STUDENT' | 'TUTOR';
  senderName: string;
  text: string;
  createdAt: string;
  status: 'SENT' | 'READ';
}

interface TutorContact {
  id: string;
  conversationId?: string;
  tutorName: string;
  courseName: string;
  batchName: string;
  isOtherTyping?: boolean;
  messages: ChatMessage[];
}

export default function StudentDoubtsMessengerPage() {
  const { showError, showSuccess } = useToast();
  const [activeTab, setActiveTab] = useState<'tutor' | 'ai'>('tutor');
  const [contacts, setContacts] = useState<TutorContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string>('');
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [studentCourseId, setStudentCourseId] = useState<string | undefined>(undefined);
  const [isRagOpen, setIsRagOpen] = useState(false);
  const [ragQuestion, setRagQuestion] = useState('');
  const [ragLoading, setRagLoading] = useState(false);
  const [ragError, setRagError] = useState<string | null>(null);
  const [ragResult, setRagResult] = useState<RagAnswerState | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadChats = () => {
    Promise.all([
      fetch('/api/portals/doubts', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/portals/student/learning').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/live-classes').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([doubtsRes, learningRes, liveRes]) => {
      if (!doubtsRes) {
        setLoading(false);
        return;
      }
      const doubtsList = Array.isArray(doubtsRes?.data) ? doubtsRes.data : [];
      const tutorMap = new Map<string, TutorContact>();

      // Seed assigned batch tutor(s) from student learning context or live classes
      const learningData = learningRes?.data || learningRes || {};
      const resolvedCourseId = learningData?.courseId || learningData?.course?.id;
      if (typeof resolvedCourseId === 'string' && resolvedCourseId.trim()) {
        setStudentCourseId(resolvedCourseId.trim());
      }
      const liveList = Array.isArray(liveRes?.data) ? liveRes.data : [];
      const liveTutor = liveList.find((lc: any) => lc.tutorName)?.tutorName;
      const assignedTutor = learningData?.tutorName || learningData?.facultyName || learningData?.batch?.tutorName || learningData?.batches?.[0]?.tutorName || liveTutor;
      const courseName = learningData?.courseName || learningData?.course?.name || 'Enrolled Course';
      const batchName = learningData?.batchName || learningData?.batch?.name || 'Active Batch';
      if (assignedTutor) {
        const key = String(assignedTutor).toLowerCase();
        tutorMap.set(key, {
          id: `tutor-${key}`,
          tutorName: assignedTutor,
          courseName,
          batchName,
          messages: [],
        });
      }

      // Group real doubt messages by tutor (merge generic 'Assigned Tutor' into the real assignedTutor if known)
      doubtsList.forEach((d: any) => {
        const rawTName = d.tutorName && d.tutorName !== 'Assigned Tutor' ? d.tutorName : null;
        const tName = rawTName || assignedTutor || d.answeredBy || 'Assigned Tutor';
        const key = String(tName).toLowerCase();
        if (!tutorMap.has(key)) {
          tutorMap.set(key, {
            id: `tutor-${key}`,
            tutorName: tName,
            courseName: d.courseName || courseName,
            batchName: d.batchName || batchName,
            messages: [],
          });
        }
        const contact = tutorMap.get(key)!;
        if (d.id) contact.conversationId = d.id;
        if (d.isOtherTyping) contact.isOtherTyping = true;
        if (Array.isArray(d.messages) && d.messages.length > 0) {
          d.messages.forEach((m: any) => {
            contact.messages.push({
              id: m.id,
              senderRole: m.senderRole === 'TUTOR' ? 'TUTOR' : 'STUDENT',
              senderName: m.senderName || (m.senderRole === 'TUTOR' ? tName : 'You'),
              text: m.text || m.messageText || '',
              createdAt: m.createdAt || new Date().toISOString(),
              status: 'READ',
            });
          });
        } else {
          contact.messages.push({
            id: `${d.id}-q`,
            senderRole: 'STUDENT',
            senderName: 'You',
            text: d.question || d.description || d.subject || '',
            createdAt: d.createdAt || new Date().toISOString(),
            status: d.answer || d.reply ? 'READ' : 'SENT',
          });
          if (d.answer || d.reply) {
            contact.messages.push({
              id: `${d.id}-a`,
              senderRole: 'TUTOR',
              senderName: tName,
              text: d.answer || d.reply,
              createdAt: d.updatedAt || d.createdAt || new Date().toISOString(),
              status: 'READ',
            });
          }
        }
      });

      const list = Array.from(tutorMap.values()).map((c) => ({
        ...c,
        messages: c.messages.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        ),
      }));

      if (list.length === 0) {
        list.push({
          id: 'tutor-default',
          tutorName: 'Assigned Batch Tutor',
          courseName,
          batchName,
          messages: [],
        });
      }

      setContacts(list);
      try { localStorage.setItem('isml_doubts_cache', JSON.stringify(list)); } catch {}
      setActiveId((prev) => prev || list[0].id);
      setLoading(false);
    });
  };

  useLayoutEffect(() => {
    try {
      const savedTab = localStorage.getItem('isml_doubts_active_tab');
      if (savedTab === 'tutor' || savedTab === 'ai') {
        setActiveTab(savedTab);
      }
      const cached = localStorage.getItem('isml_doubts_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setContacts(parsed);
          setActiveId((prev) => prev || parsed[0].id);
          setLoading(false);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadChats();
    const onSync = () => loadChats();
    window.addEventListener('isml:realtime-sync', onSync);
    const poll = setInterval(loadChats, 10000);
    return () => {
      window.removeEventListener('isml:realtime-sync', onSync);
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeId, contacts]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.tutorName.toLowerCase().includes(q) ||
        c.courseName.toLowerCase().includes(q) ||
        c.batchName.toLowerCase().includes(q),
    );
  }, [contacts, search]);

  const activeContact = useMemo(
    () => contacts.find((c) => c.id === activeId) || contacts[0] || null,
    [contacts, activeId],
  );

  const handleSendMessage = async () => {
    const text = composer.trim();
    if (!text || !activeContact) return;
    const tempId = `msg-${Date.now()}`;
    const newMsg: ChatMessage = {
      id: tempId,
      senderRole: 'STUDENT',
      senderName: 'You',
      text,
      createdAt: new Date().toISOString(),
      status: 'SENT',
    };
    setContacts((prev) => {
      const next = prev.map((c) =>
        c.id === activeContact.id ? { ...c, messages: [...c.messages, newMsg] } : c,
      );
      try { localStorage.setItem('isml_doubts_cache', JSON.stringify(next)); } catch {}
      return next;
    });
    setComposer('');
    setIsTyping(false);
    setIsSending(true);
    try {
      const res = await fetch('/api/portals/doubts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: `${activeContact.courseName} — Direct Doubt`,
          question: text,
          tutorName: activeContact.tutorName,
        }),
      });
      if (!res.ok) throw new Error('Failed to send');
    } catch {
      setContacts((prev) =>
        prev.map((c) =>
          c.id === activeContact.id
            ? { ...c, messages: c.messages.filter((m) => m.id !== tempId) }
            : c,
        ),
      );
      setComposer(text);
      showError('Could not send message. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleAskRag = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = ragQuestion.trim();
    if (!q || ragLoading) return;
    setRagLoading(true);
    setRagError(null);
    try {
      const res = await resilientFetch('/api/portals/rag/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          ...(studentCourseId ? { courseId: studentCourseId } : {}),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.message || 'Unable to query syllabus assistant right now.');
      }
      const payload = json?.data && typeof json.data === 'object' ? json.data : json;
      const semanticCacheHit = Boolean(
        payload?.semanticCacheHit ?? payload?.cacheHit ?? json?.semanticCacheHit ?? json?.cacheHit,
      );
      setRagResult({
        question: q,
        answer: String(payload?.answer || 'No grounded answer returned.'),
        citations: normalizeCitations(payload?.citations),
        contextUsedTokens:
          typeof payload?.contextUsedTokens === 'number' ? payload.contextUsedTokens : undefined,
        pgvectorActive:
          typeof payload?.pgvectorActive === 'boolean' ? payload.pgvectorActive : undefined,
        semanticCacheHit,
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to query syllabus assistant right now.';
      setRagError(msg);
      showError(msg);
    } finally {
      setRagLoading(false);
    }
  };

  const handleCopyRagToTutorChat = () => {
    if (!ragResult) return;
    const sessionRefs = ragResult.citations
      .map((c) => (c.sessionNumber != null ? `Session ${c.sessionNumber}` : c.title))
      .filter(Boolean)
      .slice(0, 3)
      .join(', ');
    const snippet = ragResult.answer.length > 240 ? `${ragResult.answer.slice(0, 240)}...` : ragResult.answer;
    const formatted = `[Syllabus Question]: ${ragResult.question}\n[AI Guide${sessionRefs ? ` (${sessionRefs})` : ''}]: ${snippet}\n\nCould you clarify this further?`;
    setComposer(formatted);
    showSuccess('Copied to tutor chat composer.');
  };

  const handleTabChange = (tab: 'tutor' | 'ai') => {
    setActiveTab(tab);
    try {
      localStorage.setItem('isml_doubts_active_tab', tab);
    } catch {}
  };

  return (
    <div className="w-full h-[calc(100vh-5.5rem)] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Top Bar + Responsive 2-Tab Switcher */}
      <div className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center shadow-xs transition-colors ${
                activeTab === 'ai'
                  ? 'bg-gradient-to-br from-indigo-600 to-violet-600'
                  : 'bg-[#0084FF]'
              }`}
            >
              {activeTab === 'ai' ? (
                <Bot className="w-4 h-4 text-white" />
              ) : (
                <MessageSquare className="w-4 h-4 text-white" />
              )}
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">
                Doubt Support
              </h1>
              <p className="text-[11px] text-slate-500">
                {activeTab === 'ai'
                  ? '24/7 instant language-learning help powered by Gemini AI'
                  : '1-on-1 chat with your batch tutor'}
              </p>
            </div>
          </div>

          <div className="flex lg:hidden items-center gap-2 shrink-0">
            {activeTab === 'tutor' ? (
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 whitespace-nowrap shrink-0 inline-flex items-center">
                ● Live
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-700 whitespace-nowrap shrink-0 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                24/7 AI
              </span>
            )}
          </div>
        </div>

        {/* 2-Tab Switcher */}
        <div className="flex items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Doubt support mode"
            className="w-full lg:w-auto grid grid-cols-2 lg:inline-flex p-1 rounded-xl bg-slate-100/90 border border-slate-200/80 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tutor'}
              onClick={() => handleTabChange('tutor')}
              className={`px-2 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 cursor-pointer ${
                activeTab === 'tutor'
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/70'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <MessageSquare
                  className={`w-3.5 h-3.5 ${
                    activeTab === 'tutor' ? 'text-[#0084FF]' : 'text-slate-400'
                  }`}
                />
                <span>1-on-1 Tutor Support</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                  activeTab === 'tutor'
                    ? 'bg-blue-50 text-[#0052CC] border border-blue-200/80'
                    : 'bg-slate-200/70 text-slate-600'
                }`}
              >
                <Clock className="w-2.5 h-2.5" />
                9:00 AM – 5:00 PM
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ai'}
              onClick={() => handleTabChange('ai')}
              className={`px-2 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 cursor-pointer ${
                activeTab === 'ai'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Sparkles
                  className={`w-3.5 h-3.5 ${
                    activeTab === 'ai' ? 'text-amber-200' : 'text-indigo-500'
                  }`}
                />
                <span>AI Language Tutor</span>
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                  activeTab === 'ai'
                    ? 'bg-white/20 text-white border border-white/25'
                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200/80'
                }`}
              >
                24/7 Instant • Gemini AI
              </span>
            </button>
          </div>

          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {activeTab === 'tutor' ? (
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 whitespace-nowrap shrink-0 inline-flex items-center">
                ● Live
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-700 whitespace-nowrap shrink-0 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                Always Online
              </span>
            )}
          </div>
        </div>
      </div>

      {activeTab === 'ai' ? (
        <AiLanguageTutorPanel />
      ) : (
      <>
      {/* Messenger Split Body */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Tutor Contact List */}
        <div
          className={`${
            mobileShowChat ? 'hidden md:flex' : 'flex'
          } w-full md:w-80 border-r border-slate-200 flex-col bg-slate-50/50 shrink-0`}
        >
          <div className="p-3 border-b border-slate-200 bg-white">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tutor or batch..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0052CC]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-400">Loading chats...</div>
            ) : (
              filteredContacts.map((c) => {
                const isActive = activeContact?.id === c.id;
                const lastMsg = c.messages[c.messages.length - 1];
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setActiveId(c.id);
                      setMobileShowChat(true);
                    }}
                    className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                      isActive ? 'bg-blue-50/80 border-l-4 border-l-[#0052CC]' : 'hover:bg-white'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-full bg-[#0052CC]/10 text-[#0052CC] font-extrabold text-xs flex items-center justify-center shrink-0">
                      {c.tutorName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 truncate">{c.tutorName}</span>
                        <span className="text-[10px] text-emerald-600 font-bold shrink-0">Tutor</span>
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 truncate">
                        {c.courseName} • {c.batchName}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {lastMsg ? lastMsg.text : 'Start chatting with your tutor...'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right 1-on-1 Chat Window */}
        <div
          className={`${
            mobileShowChat ? 'flex' : 'hidden md:flex'
          } flex-1 flex-col bg-slate-50/80 min-w-0`}
        >
          {activeContact && (
            <>
              {/* Sticky Chat Header */}
              <div className="sticky top-0 z-10 px-3 sm:px-5 py-3 bg-white/95 backdrop-blur-xs border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    aria-label="Back to threads"
                    className="md:hidden p-1.5 -ml-1 rounded-full text-slate-600 hover:bg-slate-100 transition-colors shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="relative shrink-0">
                    <div className="w-9 h-9 rounded-full bg-[#0084FF] text-white font-bold text-xs flex items-center justify-center shadow-2xs">
                      {activeContact.tutorName.charAt(0).toUpperCase()}
                    </div>
                    <span
                      title="Online"
                      className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5 truncate">
                        <span className="truncate">{activeContact.tutorName}</span>
                        <UserCheck className="w-3.5 h-3.5 text-[#0052CC] shrink-0" />
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          activeContact.messages[activeContact.messages.length - 1]?.senderRole === 'TUTOR'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {activeContact.messages[activeContact.messages.length - 1]?.senderRole === 'TUTOR'
                          ? 'Resolved'
                          : 'Open'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {activeContact.courseName} • {activeContact.batchName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeContact.isOtherTyping && (
                    <span className="hidden sm:inline text-[11px] font-semibold text-emerald-600 animate-pulse shrink-0">
                      {activeContact.tutorName} is typing...
                    </span>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div
                className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#F0F4F8]"
                style={{
                  backgroundImage: 'radial-gradient(rgba(15, 23, 42, 0.045) 1px, transparent 1px)',
                  backgroundSize: '18px 18px',
                }}
              >
                {activeContact.messages.length > 0 && (
                  <div className="flex justify-center pb-1">
                    <span className="px-3 py-1 rounded-full bg-white/90 border border-slate-200/80 shadow-2xs text-[10px] font-bold text-slate-500 tracking-wide">
                      Today
                    </span>
                  </div>
                )}
                {activeContact.messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-slate-400">
                    <MessageSquare className="w-9 h-9 mb-2 text-slate-300" />
                    <p className="text-xs font-bold text-slate-600">
                      Say hi to {activeContact.tutorName}
                    </p>
                    <p className="text-[11px] mt-0.5">
                      Type your doubt below — your tutor will reply right here.
                    </p>
                  </div>
                ) : (
                  activeContact.messages.map((m) => {
                    const isMe = m.senderRole === 'STUDENT';
                    return (
                      <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[80%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                            isMe
                              ? 'bg-[#0084FF] text-white shadow-xs rounded-br-sm'
                              : 'bg-white text-slate-800 border border-slate-200/70 shadow-2xs rounded-bl-sm'
                          }`}
                        >
                          <p
                            className={`text-[10px] font-bold mb-0.5 ${
                              isMe ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {m.senderName}
                          </p>
                          <p className="whitespace-pre-wrap">{m.text}</p>
                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                              isMe ? 'text-blue-100' : 'text-slate-400'
                            }`}
                          >
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMe &&
                              (m.status === 'READ' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-emerald-300" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-blue-200" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                {activeContact.isOtherTyping && (
                  <div className="flex justify-start">
                    <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-2xs flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" />
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Sticky Bottom Composer */}
              <div className="sticky bottom-0 z-10 p-3 bg-white border-t border-slate-200 flex items-center gap-2.5 shrink-0">
                <input
                  type="text"
                  value={composer}
                  onChange={(e) => {
                    setComposer(e.target.value);
                    setIsTyping(e.target.value.trim().length > 0);
                    if (activeContact?.conversationId && e.target.value.trim().length > 0) {
                      fetch('/api/portals/doubts', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ typing: true, conversationId: activeContact.conversationId }),
                      }).catch(() => null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder={`Message ${activeContact.tutorName}...`}
                  className="flex-1 px-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:border-[#0052CC] focus:bg-white focus:ring-2 focus:ring-[#0052CC]/15 transition-all"
                />
                <button
                  onClick={handleSendMessage}
                  disabled={!composer.trim() || isSending}
                  aria-label="Send message"
                  className="w-10 h-10 bg-gradient-to-br from-[#0052CC] to-[#0044AA] hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 text-white rounded-full flex items-center justify-center shrink-0 transition-all shadow-xs cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Toggleable AI Syllabus Assistant (RAG) Right Panel */}
        {isRagOpen && (
          <aside className="absolute inset-y-0 right-0 z-20 lg:static w-full sm:w-96 border-l border-slate-200 bg-white flex flex-col shadow-lg lg:shadow-none shrink-0">
            <div className="px-4 py-3 border-b border-slate-200 bg-gradient-to-r from-blue-50/80 to-indigo-50/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#0052CC] text-white flex items-center justify-center shrink-0">
                  <BookOpen className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs font-extrabold text-slate-900 truncate">
                    AI Syllabus Assistant (RAG)
                  </h2>
                  <p className="text-[10px] text-slate-500 truncate">
                    Instant answers grounded in course sessions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRagOpen(false)}
                aria-label="Close AI Syllabus Guide"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white/80 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAskRag} className="p-3.5 border-b border-slate-200 space-y-2.5 bg-slate-50/50">
              <textarea
                rows={3}
                value={ragQuestion}
                onChange={(e) => setRagQuestion(e.target.value)}
                placeholder="Ask a question about grammar, vocabulary, or any lesson..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#0052CC] resize-none"
              />
              <button
                type="submit"
                disabled={!ragQuestion.trim() || ragLoading}
                className="w-full py-2 px-3 bg-[#0052CC] hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                {ragLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Searching Syllabus...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ask Syllabus Guide</span>
                  </>
                )}
              </button>
            </form>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {ragError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {ragError}
                </div>
              )}

              {!ragResult && !ragLoading && !ragError && (
                <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 px-3 py-8">
                  <BookOpen className="w-8 h-8 mb-2 text-blue-200" />
                  <p className="text-xs font-bold text-slate-600">Grounded Syllabus Help</p>
                  <p className="text-[11px] mt-1 leading-relaxed">
                    Get instant explanations backed by your course sessions, or copy the answer to your human tutor chat.
                  </p>
                </div>
              )}

              {ragResult && (
                <>
                  <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-100 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0052CC]">
                        Syllabus Answer
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ragResult.semanticCacheHit && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                            Semantic Cache • Instant (₹0)
                          </span>
                        )}
                        {typeof ragResult.contextUsedTokens === 'number' && (
                          <span className="text-[10px] text-slate-500">
                            {ragResult.contextUsedTokens} tokens
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {ragResult.answer}
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyRagToTutorChat}
                      className="w-full py-2 px-3 bg-white hover:bg-slate-50 border border-blue-200 text-[#0052CC] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy to Tutor Chat</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Session Citations ({ragResult.citations.length})
                    </h3>
                    {ragResult.citations.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        No direct curriculum session chunks matched this query.
                      </p>
                    ) : (
                      ragResult.citations.map((c) => {
                        const pct =
                          c.similarity != null
                            ? c.similarity <= 1
                              ? Math.round(c.similarity * 100)
                              : Math.round(c.similarity)
                            : null;
                        return (
                          <div
                            key={c.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-blue-100 text-[#0052CC] text-[10px] font-bold">
                                {c.sessionNumber != null ? `Session ${c.sessionNumber}` : 'Syllabus'}
                              </span>
                              {pct != null && (
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                                  {pct}% match
                                </span>
                              )}
                            </div>
                            {c.title && (
                              <p className="text-[11px] font-bold text-slate-800">{c.title}</p>
                            )}
                            {c.excerpt && (
                              <p className="text-[11px] text-slate-600 line-clamp-3 leading-relaxed">
                                {c.excerpt}
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>
        )}
      </div>
      </>
      )}
    </div>
  );
}
