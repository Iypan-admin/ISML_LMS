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

function getIsTutorOnlineIST(): boolean {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hour12: false,
    }).format(new Date());
    const hour = Number.parseInt(hourStr, 10) % 24;
    return hour >= 9 && hour < 17;
  } catch {
    return true;
  }
}

export default function StudentDoubtsMessengerPage() {
  const { showError, showSuccess } = useToast();
  const [activeTab, setActiveTab] = useState<'tutor' | 'ai'>('ai');
  const [isTutorOnline, setIsTutorOnline] = useState<boolean>(() => getIsTutorOnlineIST());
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

  useEffect(() => {
    setIsTutorOnline(getIsTutorOnlineIST());
    const interval = setInterval(() => {
      setIsTutorOnline(getIsTutorOnlineIST());
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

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
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      if (urlTab === 'ai' || urlTab === 'tutor') {
        setActiveTab(urlTab);
        return;
      }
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
    <div className="w-full overflow-x-hidden h-[calc(100vh-5.5rem)] flex flex-col bg-[#FFFBEB] dark:bg-[#0B1221] dark:text-slate-100 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] overflow-hidden">
      {/* Top Bar + Responsive 2-Tab Switcher */}
      <div className="px-3 sm:px-6 py-2.5 sm:py-3 bg-[#FFFDF5] dark:bg-[#131C31] border-b border-[#0D1B3E]/15 dark:border-[#334155] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 sm:gap-3 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-[#0D1B3E] flex items-center justify-center shadow-[2px_2px_0px_#0D1B3E] transition-colors overflow-hidden ${
                activeTab === 'ai'
                  ? 'bg-[#FEF9E7] text-[#0D1B3E]'
                  : 'bg-[#FEF3C7] text-[#0D1B3E]'
              }`}
            >
              {activeTab === 'ai' ? (
                <img
                  src="/kivi-mascot.png"
                  alt="Kivi AI Doubt Assistant"
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <MessageSquare className="w-4 h-4" />
              )}
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold text-[#0D1B3E] dark:text-slate-100 tracking-tight">
                {activeTab === 'ai' ? 'Kivi, AI Doubt Assistant' : 'Doubt Support'}
              </h1>
              <p className="text-[11px] text-[#0D1B3E]/70 dark:text-slate-300">
                {activeTab === 'ai'
                  ? 'Kivi • 24/7 AI Doubt Assistant'
                  : '1-on-1 chat with your batch tutor'}
              </p>
            </div>
          </div>

          <div className="flex lg:hidden items-center gap-2 shrink-0">
            {activeTab === 'tutor' ? (
              <span className="px-2 py-0.5 rounded-full bg-[#D1FAE5] border border-[#0D1B3E]/20 text-[10px] font-bold text-[#0D1B3E] whitespace-nowrap shrink-0 inline-flex items-center">
                ● Live
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-[#FEF9E7] border border-[#0D1B3E]/25 text-[10px] font-bold text-[#0D1B3E] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
                <img
                  src="/kivi-mascot.png"
                  alt="Kivi"
                  className="w-3.5 h-3.5 rounded-full object-cover border border-[#0D1B3E]/20"
                />
                Kivi 24/7
              </span>
            )}
          </div>
        </div>

        {/* 2-Tab Switcher */}
        <div className="flex items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Doubt support mode"
            className="w-full lg:w-auto grid grid-cols-2 lg:inline-flex p-1 rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B] border border-[#0D1B3E]/20 dark:border-[#334155] gap-1"
          >
            {false && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tutor'}
              onClick={() => handleTabChange('tutor')}
              className={`px-2 py-1.5 text-[11px] sm:text-xs sm:px-3.5 rounded-lg font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 cursor-pointer ${
                activeTab === 'tutor'
                  ? 'bg-[#FEF3C7] dark:bg-[#131C31] text-[#0D1B3E] dark:text-slate-100 border border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]'
                  : 'text-[#0D1B3E]/70 dark:text-slate-300 hover:text-[#0D1B3E] dark:hover:text-slate-100 hover:bg-[#FFFDF5] dark:hover:bg-[#131C31]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <MessageSquare
                  className={`w-3.5 h-3.5 ${
                    activeTab === 'tutor' ? 'text-[#0D1B3E] dark:text-slate-100' : 'text-[#0D1B3E]/50 dark:text-slate-400'
                  }`}
                />
                <span>1-on-1 Tutor</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold whitespace-nowrap border ${
                  isTutorOnline
                    ? 'bg-[#D1FAE5] text-[#065F46] border-[#059669]/30'
                    : 'bg-[#FEF3C7] text-[#92400E] border-[#D97706]/30'
                }`}
              >
                <Clock className="w-2.5 h-2.5" />
                {isTutorOnline ? 'Online • 9 AM–5 PM' : 'Offline • 9 AM–5 PM'}
              </span>
            </button>
            )}

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ai'}
              onClick={() => handleTabChange('ai')}
              className={`px-2 py-1.5 text-[11px] sm:text-xs sm:px-3.5 rounded-lg font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 cursor-pointer ${
                activeTab === 'ai'
                  ? 'bg-[#F59E0B] text-[#0D1B3E] dark:text-[#0D1B3E] border border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]'
                  : 'text-[#0D1B3E]/70 dark:text-slate-300 hover:text-[#0D1B3E] dark:hover:text-slate-100 hover:bg-[#FFFDF5] dark:hover:bg-[#131C31]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <img
                  src="/kivi-mascot.png"
                  alt="Kivi"
                  className="w-4 h-4 rounded-full object-cover object-top border border-[#0D1B3E]/30 bg-[#FFFDF5] shrink-0"
                />
                <span>Kivi, AI Doubt Assistant</span>
              </span>
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold whitespace-nowrap ${
                  activeTab === 'ai'
                    ? 'bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]/20'
                    : 'bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]/15'
                }`}
              >
                24/7 Instant Help
              </span>
            </button>
          </div>

          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {activeTab === 'tutor' ? (
              <span
                className={`px-2.5 py-1 rounded-full border text-[11px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  isTutorOnline
                    ? 'bg-[#D1FAE5] text-[#065F46] border-[#059669]/30'
                    : 'bg-[#FEF3C7] text-[#92400E] border-[#D97706]/30'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isTutorOnline ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {isTutorOnline ? 'Online • 9 AM–5 PM' : 'Offline • 9 AM–5 PM'}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-[#FEF9E7] border border-[#0D1B3E]/25 text-[11px] font-bold text-[#0D1B3E] whitespace-nowrap shrink-0 inline-flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-[#F59E0B]" />
                Kivi • Always Online
              </span>
            )}
          </div>
        </div>
      </div>

      {activeTab === 'ai' ? (
        <AiLanguageTutorPanel />
      ) : (
      <>
      {!isTutorOnline && (
        <div className="px-3 sm:px-5 py-2.5 bg-[#FEF3C7] dark:bg-[#131C31] border-b-2 border-[#0D1B3E] dark:border-[#334155] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <p className="text-xs font-bold text-[#0D1B3E] dark:text-slate-100">
            Human tutors are online 9:00 AM – 5:00 PM IST. Need help right now? Ask Kivi, your 24/7 AI Doubt Assistant!
          </p>
          <button
            type="button"
            onClick={() => handleTabChange('ai')}
            className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] text-xs font-extrabold border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] transition-all whitespace-nowrap cursor-pointer"
          >
            Ask Kivi Now →
          </button>
        </div>
      )}
      {/* Messenger Split Body */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Tutor Contact List */}
        <div
          className={`${
            mobileShowChat ? 'hidden md:flex' : 'flex'
          } w-full md:w-80 border-r border-[#0D1B3E]/15 dark:border-[#334155] flex-col bg-[#FEF9E7] dark:bg-[#131C31] shrink-0`}
        >
          <div className="p-3 border-b border-[#0D1B3E]/15 dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#0D1B3E]/50 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tutor or batch..."
                className="w-full pl-9 pr-3 py-2 text-xs text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/45 dark:placeholder:text-slate-400 bg-[#FFFBEB] dark:bg-[#1E293B] border border-[#0D1B3E]/20 dark:border-[#334155] rounded-xl focus:outline-none focus:border-[#0D1B3E] dark:focus:border-slate-400"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#0D1B3E]/10 dark:divide-[#334155]">
            {loading ? (
              <div className="p-3 space-y-3 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-3 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center gap-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] dark:bg-[#1E293B] shrink-0" />
                    <div className="flex-1 space-y-2 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="h-3.5 w-28 rounded bg-[#0D1B3E]/10 dark:bg-slate-700" />
                        <div className="h-3 w-10 rounded bg-[#E0F2FE] dark:bg-[#1E293B] blur-[1px]" />
                      </div>
                      <div className="h-3 w-4/5 rounded bg-[#FEF9E7] dark:bg-[#1E293B]" />
                    </div>
                  </div>
                ))}
              </div>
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
                    className={`w-full text-left p-3 sm:p-3.5 transition-colors flex items-start gap-3 cursor-pointer ${
                      isActive
                        ? 'bg-[#FEF3C7] dark:bg-[#1E293B] border-l-4 border-l-[#0D1B3E] dark:border-l-[#F59E0B]'
                        : 'hover:bg-[#FFFDF5] dark:hover:bg-[#1E293B]/60'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-full bg-[#E0F2FE] dark:bg-[#1E293B] border border-[#0D1B3E]/20 dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 font-extrabold text-xs flex items-center justify-center shrink-0">
                      {c.tutorName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 truncate">{c.tutorName}</span>
                        <span className="text-[10px] text-[#0D1B3E] bg-[#D1FAE5] px-1.5 py-0.5 rounded-full font-bold shrink-0">
                          Tutor
                        </span>
                      </div>
                      <div className="text-[10px] font-semibold text-[#0D1B3E]/65 dark:text-slate-300 truncate">
                        {c.courseName} • {c.batchName}
                      </div>
                      <p className="text-[11px] text-[#0D1B3E]/70 dark:text-slate-400 truncate mt-0.5">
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
          } flex-1 flex-col bg-[#FFFBEB] dark:bg-[#0B1221] min-w-0`}
        >
          {activeContact && (
            <>
              {/* Sticky Chat Header */}
              <div className="sticky top-0 z-10 px-3 sm:px-5 py-2.5 sm:py-3 bg-[#FFFDF5] dark:bg-[#131C31] border-b border-[#0D1B3E]/15 dark:border-[#334155] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    aria-label="Back to threads"
                    className="md:hidden p-1.5 -ml-1 rounded-full text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="relative shrink-0">
                    <div className="w-9 h-9 rounded-full bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 font-bold text-xs flex items-center justify-center">
                      {activeContact.tutorName.charAt(0).toUpperCase()}
                    </div>
                    <span
                      title={isTutorOnline ? 'Online' : 'Offline'}
                      className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#FFFDF5] dark:ring-[#131C31] ${
                        isTutorOnline ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 flex items-center gap-1.5 truncate">
                        <span className="truncate">{activeContact.tutorName}</span>
                        <UserCheck className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 border border-[#0D1B3E]/15 ${
                          activeContact.messages[activeContact.messages.length - 1]?.senderRole === 'TUTOR'
                            ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                            : 'bg-[#FEF3C7] text-[#0D1B3E]'
                        }`}
                      >
                        {activeContact.messages[activeContact.messages.length - 1]?.senderRole === 'TUTOR'
                          ? 'Resolved'
                          : 'Open'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#0D1B3E]/65 dark:text-slate-300 truncate">
                      {activeContact.courseName} • {activeContact.batchName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeContact.isOtherTyping && (
                    <span className="hidden sm:inline text-[11px] font-semibold text-[#0D1B3E] dark:text-slate-100 animate-pulse shrink-0">
                      {activeContact.tutorName} is typing...
                    </span>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div
                className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 bg-[#FFFBEB] dark:bg-[#0B1221]"
                style={{
                  backgroundImage: 'radial-gradient(rgba(13, 27, 62, 0.06) 1px, transparent 1px)',
                  backgroundSize: '18px 18px',
                }}
              >
                {activeContact.messages.length > 0 && (
                  <div className="flex justify-center pb-1">
                    <span className="px-3 py-1 rounded-full bg-[#FFFDF5] dark:bg-[#131C31] border border-[#0D1B3E]/15 dark:border-[#334155] text-[10px] font-bold text-[#0D1B3E]/70 dark:text-slate-300 tracking-wide">
                      Today
                    </span>
                  </div>
                )}
                {activeContact.messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-[#0D1B3E]/60 dark:text-slate-300">
                    <MessageSquare className="w-9 h-9 mb-2 text-[#0D1B3E]/30 dark:text-slate-500" />
                    <p className="text-xs font-bold text-[#0D1B3E] dark:text-slate-100">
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
                          className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-3.5 sm:px-4 py-2.5 text-xs leading-relaxed border ${
                            isMe
                              ? 'bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] rounded-br-sm'
                              : 'bg-[#FFFDF5] dark:bg-[#131C31] text-[#0D1B3E] dark:text-slate-100 border-[#0D1B3E]/20 dark:border-[#334155] rounded-bl-sm'
                          }`}
                        >
                          <p className="text-[10px] font-bold mb-0.5 text-[#0D1B3E]/65 dark:text-slate-300">
                            {m.senderName}
                          </p>
                          <p className="whitespace-pre-wrap">{m.text}</p>
                          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#0D1B3E]/60 dark:text-slate-400">
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMe &&
                              (m.status === 'READ' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-[#0D1B3E]/60" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                {activeContact.isOtherTyping && (
                  <div className="flex justify-start">
                    <div className="bg-[#FFFDF5] border border-[#0D1B3E]/20 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/40 animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/40 animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/40 animate-bounce" />
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Sticky Bottom Composer */}
              <div className="sticky bottom-0 z-10 p-2.5 sm:p-3 bg-[#FFFDF5] dark:bg-[#131C31] border-t border-[#0D1B3E]/15 dark:border-[#334155] flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  value={composer}
                  disabled={!isTutorOnline}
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
                      if (isTutorOnline) {
                        handleSendMessage();
                      }
                    }
                  }}
                  placeholder={
                    isTutorOnline
                      ? `Message ${activeContact.tutorName}...`
                      : 'Tutors are offline (9 AM – 5 PM IST). Ask Kivi instead!'
                  }
                  className="flex-1 min-w-0 px-3.5 py-2 text-xs text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/45 dark:placeholder:text-slate-400 bg-[#FFFBEB] dark:bg-[#1E293B] border border-[#0D1B3E]/25 dark:border-[#334155] rounded-full focus:outline-none focus:border-[#0D1B3E] dark:focus:border-slate-400 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <button
                  onClick={handleSendMessage}
                  disabled={!isTutorOnline || !composer.trim() || isSending}
                  aria-label="Send message"
                  className="w-9 h-9 sm:w-10 sm:h-10 bg-[#F59E0B] hover:bg-[#D97706] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed text-[#0D1B3E] dark:text-[#0D1B3E] border border-[#0D1B3E] dark:border-[#334155] rounded-full flex items-center justify-center shrink-0 transition-all shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Toggleable AI Syllabus Assistant (RAG) Right Panel */}
        {isRagOpen && (
          <aside className="absolute inset-y-0 right-0 z-20 lg:static w-full sm:w-96 border-l border-[#0D1B3E]/15 dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] flex flex-col shadow-lg lg:shadow-none shrink-0">
            <div className="px-4 py-3 border-b border-[#0D1B3E]/15 dark:border-[#334155] bg-[#FEF3C7]/60 dark:bg-[#1E293B] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#F59E0B] border border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] flex items-center justify-center shrink-0">
                  <BookOpen className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 truncate">
                    AI Syllabus Assistant (RAG)
                  </h2>
                  <p className="text-[10px] text-[#0D1B3E]/65 dark:text-slate-300 truncate">
                    Instant answers grounded in course sessions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRagOpen(false)}
                aria-label="Close AI Syllabus Guide"
                className="p-1.5 rounded-lg text-[#0D1B3E]/70 dark:text-slate-300 hover:text-[#0D1B3E] dark:hover:text-slate-100 hover:bg-[#FFFBEB] dark:hover:bg-[#131C31] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAskRag} className="p-3.5 border-b border-[#0D1B3E]/15 dark:border-[#334155] space-y-2.5 bg-[#FEF9E7] dark:bg-[#131C31]">
              <textarea
                rows={3}
                value={ragQuestion}
                onChange={(e) => setRagQuestion(e.target.value)}
                placeholder="Ask a question about grammar, vocabulary, or any lesson..."
                className="w-full px-3 py-2 text-xs text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/45 dark:placeholder:text-slate-400 bg-[#FFFDF5] dark:bg-[#1E293B] border border-[#0D1B3E]/20 dark:border-[#334155] rounded-xl focus:outline-none focus:border-[#0D1B3E] dark:focus:border-slate-400 resize-none"
              />
              <button
                type="submit"
                disabled={!ragQuestion.trim() || ragLoading}
                className="w-full py-2 px-3 bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0D1B3E] dark:text-[#0D1B3E] border border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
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
                <div className="p-3 rounded-xl bg-[#FCE7F3] border border-[#0D1B3E]/20 text-[#0D1B3E] text-xs">
                  {ragError}
                </div>
              )}

              {!ragResult && !ragLoading && !ragError && (
                <div className="h-full flex flex-col items-center justify-center text-center text-[#0D1B3E]/60 px-3 py-8">
                  <BookOpen className="w-8 h-8 mb-2 text-[#0D1B3E]/30" />
                  <p className="text-xs font-bold text-[#0D1B3E]">Grounded Syllabus Help</p>
                  <p className="text-[11px] mt-1 leading-relaxed">
                    Get instant explanations backed by your course sessions, or copy the answer to your human tutor chat.
                  </p>
                </div>
              )}

              {ragResult && (
                <>
                  <div className="p-3.5 rounded-2xl bg-[#E0F2FE]/70 border border-[#0D1B3E]/20 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]">
                        Syllabus Answer
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ragResult.semanticCacheHit && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D1FAE5] border border-[#0D1B3E]/20 text-[#0D1B3E] text-[10px] font-bold">
                            Semantic Cache • Instant (₹0)
                          </span>
                        )}
                        {typeof ragResult.contextUsedTokens === 'number' && (
                          <span className="text-[10px] text-[#0D1B3E]/60">
                            {ragResult.contextUsedTokens} tokens
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[#0D1B3E] leading-relaxed whitespace-pre-wrap">
                      {ragResult.answer}
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyRagToTutorChat}
                      className="w-full py-2 px-3 bg-[#FFFDF5] hover:bg-[#FEF3C7] border border-[#0D1B3E]/25 text-[#0D1B3E] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy to Tutor Chat</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                      Session Citations ({ragResult.citations.length})
                    </h3>
                    {ragResult.citations.length === 0 ? (
                      <p className="text-[11px] text-[#0D1B3E]/50">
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
                            className="p-3 rounded-xl border border-[#0D1B3E]/15 bg-[#FEF9E7] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0D1B3E] text-[10px] font-bold">
                                {c.sessionNumber != null ? `Session ${c.sessionNumber}` : 'Syllabus'}
                              </span>
                              {pct != null && (
                                <span className="text-[10px] font-bold text-[#0D1B3E] bg-[#D1FAE5] border border-[#0D1B3E]/15 px-1.5 py-0.5 rounded-md">
                                  {pct}% match
                                </span>
                              )}
                            </div>
                            {c.title && (
                              <p className="text-[11px] font-bold text-[#0D1B3E]">{c.title}</p>
                            )}
                            {c.excerpt && (
                              <p className="text-[11px] text-[#0D1B3E]/75 line-clamp-3 leading-relaxed">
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
