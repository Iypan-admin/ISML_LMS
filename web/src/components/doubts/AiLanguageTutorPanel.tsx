"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Globe2,
  GraduationCap,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getTabToken } from '@/lib/tabSession';
import { useToast } from '@/context/ToastContext';

export type TutorLanguage = 'French' | 'German' | 'Japanese' | 'Korean' | 'Spanish';
export type TutorLevel = 'A1/N5' | 'A2/N4' | 'B1/N3' | 'B2/N2' | 'C1/N1';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: TutorLanguage;
  level: TutorLevel;
  intent?: string;
  guardrailTriggered?: boolean;
  model?: string | null;
  isError?: boolean;
  createdAt: string;
}

interface PersistedAiChatState {
  language: TutorLanguage;
  level: TutorLevel;
  messages: AiChatMessage[];
}

const STORAGE_KEY = 'isml_ai_tutor_chat_v1';
const CHAT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours auto-expiry

const LANGUAGES: { value: TutorLanguage; code: string; accent: string }[] = [
  { value: 'French', code: 'FR', accent: 'bg-[#E0F2FE] text-[#0D1B3E] border-[#0D1B3E]/20' },
  { value: 'German', code: 'DE', accent: 'bg-[#FEF3C7] text-[#0D1B3E] border-[#0D1B3E]/20' },
  { value: 'Japanese', code: 'JP', accent: 'bg-[#FCE7F3] text-[#0D1B3E] border-[#0D1B3E]/20' },
  { value: 'Korean', code: 'KR', accent: 'bg-[#EDE9FE] text-[#0D1B3E] border-[#0D1B3E]/20' },
  { value: 'Spanish', code: 'ES', accent: 'bg-[#D1FAE5] text-[#0D1B3E] border-[#0D1B3E]/20' },
];

const LEVELS: { value: TutorLevel; label: string }[] = [
  { value: 'A1/N5', label: 'A1 / N5 • Beginner' },
  { value: 'A2/N4', label: 'A2 / N4 • Elementary' },
  { value: 'B1/N3', label: 'B1 / N3 • Intermediate' },
  { value: 'B2/N2', label: 'B2 / N2 • Upper Int.' },
  { value: 'C1/N1', label: 'C1 / N1 • Advanced' },
];

const STARTER_CHIPS: Record<TutorLanguage, string[]> = {
  French: [
    'Explain passé composé vs imparfait with examples',
    "How do I use 'y' and 'en' pronouns?",
    'DELF speaking tips for self-introduction',
    'Common false friends between French and English',
  ],
  German: [
    'Explain der, die, das and Akkusativ vs Dativ',
    'Word order in German subordinate clauses (weil, dass)',
    'Goethe-Zertifikat email writing structure',
    'Separable vs inseparable verbs with examples',
  ],
  Japanese: [
    'Difference between は (wa) and が (ga) particles',
    'How to conjugate verbs into て-form (te-form)',
    'Polite (です/ます) vs casual form usage',
    'When to use に (ni) vs で (de) for locations',
  ],
  Korean: [
    'Difference between 은/는 and 이/가 particles',
    'Polite (-아/어요) vs formal (-습니다) endings',
    'TOPIK essential grammar connectors',
    'How to use 안 vs -지 않다 for negation',
  ],
  Spanish: [
    'Por vs Para: when to use each with examples',
    'Ser vs Estar: key rules and tricky cases',
    'Preterite vs Imperfect past tense usage',
    'DELE subjunctive mood starter guide',
  ],
};

function isValidLanguage(val: unknown): val is TutorLanguage {
  return (
    val === 'French' ||
    val === 'German' ||
    val === 'Japanese' ||
    val === 'Korean' ||
    val === 'Spanish'
  );
}

function isValidLevel(val: unknown): val is TutorLevel {
  return (
    val === 'A1/N5' ||
    val === 'A2/N4' ||
    val === 'B1/N3' ||
    val === 'B2/N2' ||
    val === 'C1/N1'
  );
}

/**
 * SWR-style persisted chat state hook backed by localStorage so refreshing
 * preserves the student's AI Language Tutor conversation and selections.
 */
function usePersistedAiTutorChat() {
  const [language, setLanguage] = useState<TutorLanguage>('French');
  const [level, setLevel] = useState<TutorLevel>('A1/N5');
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useLayoutEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedAiChatState> & { expiresAt?: number };
        if (typeof parsed.expiresAt === 'number' && Date.now() > parsed.expiresAt) {
          localStorage.removeItem(STORAGE_KEY);
        } else {
          if (isValidLanguage(parsed.language)) setLanguage(parsed.language);
          if (isValidLevel(parsed.level)) setLevel(parsed.level);
          if (Array.isArray(parsed.messages)) {
            setMessages(
              parsed.messages.filter(
                (m): m is AiChatMessage =>
                  Boolean(m && typeof m.id === 'string' && typeof m.content === 'string')
              )
            );
          }
        }
      }
    } catch {
      // Ignore malformed localStorage cache
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const state = { language, level, messages, expiresAt: Date.now() + CHAT_TTL_MS };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [language, level, messages, hydrated]);

  const clearMessages = () => {
    setMessages([]);
    try {
      const state: PersistedAiChatState = { language, level, messages: [] };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore
    }
  };

  return {
    language,
    setLanguage,
    level,
    setLevel,
    messages,
    setMessages,
    clearMessages,
    hydrated,
  };
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  // Split by **bold** and `code` segments cleanly
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#0D1B3E]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-[#FEF3C7] text-[#0D1B3E] font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function StructuredTutorContent({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);

  return (
    <div className="space-y-1.5 text-xs sm:text-[13px] text-[#0D1B3E]/85 leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" />;
        }

        // Markdown headings (## or ###)
        const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
        if (headingMatch) {
          return (
            <h4
              key={idx}
              className="text-xs font-extrabold text-[#0D1B3E] pt-1.5 pb-0.5 flex items-center gap-1.5"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
              <span>{renderInlineFormatting(headingMatch[1])}</span>
            </h4>
          );
        }

        // Bullet points (- or * or •)
        const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#0D1B3E]/50 shrink-0" />
              <p className="flex-1">{renderInlineFormatting(bulletMatch[1])}</p>
            </div>
          );
        }

        // Numbered list (1. 2. etc.)
        const numMatch = line.match(/^(\d+)\.\s+(.+)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-[11px] font-extrabold text-[#0D1B3E] min-w-[1.1rem] pt-0.5">
                {numMatch[1]}.
              </span>
              <p className="flex-1">{renderInlineFormatting(numMatch[2])}</p>
            </div>
          );
        }

        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

export default function AiLanguageTutorPanel() {
  const { showError, showSuccess } = useToast();
  const {
    language,
    setLanguage,
    level,
    setLevel,
    messages,
    setMessages,
    clearMessages,
  } = usePersistedAiTutorChat();

  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const [enrolledLanguages, setEnrolledLanguages] = useState<TutorLanguage[]>([]);
  const [enrolledLevels, setEnrolledLevels] = useState<TutorLevel[]>([]);

  useEffect(() => {
    let active = true;
    const token = getTabToken();
    if (!token) return;
    fetch('/api/portals/retail-status', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json) return;
        const data = json?.data || json;
        const courses: any[] = [];
        if (Array.isArray(data?.enrolledCourses)) courses.push(...data.enrolledCourses);
        if (data?.enrolledCourse) courses.push(data.enrolledCourse);

        const matchedLangs = new Set<TutorLanguage>();
        const matchedLvls = new Set<TutorLevel>();

        const tryMatchLang = (raw?: string) => {
          if (!raw) return;
          const lower = String(raw).toLowerCase();
          for (const l of LANGUAGES) {
            if (lower.includes(l.value.toLowerCase())) {
              matchedLangs.add(l.value);
            }
          }
        };

        const tryMatchLvl = (raw?: string) => {
          if (!raw) return;
          const upper = String(raw).toUpperCase();
          if (upper.includes('A1') || upper.includes('N5')) matchedLvls.add('A1/N5');
          if (upper.includes('A2') || upper.includes('N4')) matchedLvls.add('A2/N4');
          if (upper.includes('B1') || upper.includes('N3')) matchedLvls.add('B1/N3');
          if (upper.includes('B2') || upper.includes('N2')) matchedLvls.add('B2/N2');
          if (upper.includes('C1') || upper.includes('N1')) matchedLvls.add('C1/N1');
        };

        tryMatchLang(data?.language);
        tryMatchLang(data?.enrolledBatch?.name);
        tryMatchLvl(data?.level);
        tryMatchLvl(data?.enrolledBatch?.name);

        for (const c of courses) {
          tryMatchLang(c?.language || c?.name || c?.title);
          tryMatchLvl(c?.level || c?.subLevel || c?.name || c?.title);
        }

        const langsArr = Array.from(matchedLangs);
        const lvlsArr = Array.from(matchedLvls);
        if (langsArr.length > 0) {
          setEnrolledLanguages(langsArr);
          setLanguage(langsArr[0]);
        }
        if (lvlsArr.length > 0) {
          setEnrolledLevels(lvlsArr);
          setLevel(lvlsArr[0]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [setLanguage, setLevel]);

  const visibleLanguages =
    enrolledLanguages.length > 0
      ? LANGUAGES.filter((l) => enrolledLanguages.includes(l.value))
      : LANGUAGES;

  const visibleLevels =
    enrolledLevels.length > 0
      ? LEVELS.filter((lvl) => enrolledLevels.includes(lvl.value))
      : LEVELS;

  const activeLangMeta =
    visibleLanguages.find((l) => l.value === language) || visibleLanguages[0] || LANGUAGES[0];
  const starterChips = STARTER_CHIPS[language];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showSuccess('Response copied to clipboard.');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showError('Could not copy text.');
    }
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isSending) return;

    const userMsg: AiChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      language,
      level,
      createdAt: new Date().toISOString(),
    };

    const recentHistory = messages
      .filter((m) => !m.isError)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setInput('');
    setIsSending(true);

    try {
      const token = getTabToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/portals/ai-chatbot', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: text,
          language,
          level,
          history: recentHistory,
        }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok || json?.status === 'error') {
        const errMsg =
          json?.message ||
          'The AI Language Tutor could not respond right now. Please try again.';
        throw new Error(errMsg);
      }

      const data = json?.data && typeof json.data === 'object' ? json.data : json;
      const replyText =
        typeof data?.reply === 'string' && data.reply.trim()
          ? data.reply.trim()
          : 'I could not generate an explanation for that. Please rephrase your language question.';

      const aiMsg: AiChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: replyText,
        language,
        level,
        intent: typeof data?.intent === 'string' ? data.intent : undefined,
        guardrailTriggered: Boolean(data?.guardrailTriggered),
        model: typeof data?.model === 'string' ? data.model : null,
        createdAt: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch (err: unknown) {
      const errMessage =
        err instanceof Error
          ? err.message
          : 'Unable to reach the AI Language Tutor right now.';
      showError(errMessage);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: errMessage,
          language,
          level,
          isError: true,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#FFFBEB] overflow-x-hidden">
      {/* Controls Bar: Language Selector, Level Selector & Clear Chat */}
      <div className="px-3 sm:px-6 py-2.5 sm:py-3 bg-[#FFFDF5] border-b border-[#0D1B3E]/15 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3" />

        {/* Right Status & Clear Chat */}
        <div className="flex items-center gap-2">
          <span
            className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${activeLangMeta.accent}`}
          >
            {activeLangMeta.code} • {level}
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Are you sure you want to clear this AI Language Tutor chat?')) {
                  clearMessages();
                }
                showSuccess('AI Tutor chat cleared.');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#0D1B3E]/20 bg-[#FEF9E7] hover:bg-[#FCE7F3] text-[#0D1B3E] text-[11px] font-bold transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Chat Messages Area */}
      <div
        className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4"
        style={{
          backgroundImage: 'radial-gradient(rgba(13, 27, 62, 0.06) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-4 sm:py-8 flex flex-col items-center text-center">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#FEF9E7] border-2 border-[#0D1B3E] flex items-center justify-center shadow-[4px_4px_0px_#0D1B3E] overflow-hidden mb-3">
              <img
                src="/kivi-mascot.png"
                alt="Kivi AI Doubt Assistant"
                className="w-full h-full object-cover object-top"
              />
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] border border-[#0D1B3E]/25 text-[10px] sm:text-[11px] font-extrabold text-[#0D1B3E] mb-2">
              Kivi • 24/7 AI Doubt Assistant
            </span>
            <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] tracking-tight">
              Ask Kivi anything in {language} ({level})
            </h2>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 mt-1.5 max-w-lg leading-relaxed">
              Ask any {language} grammar, vocabulary, pronunciation, translation, or exam-prep
              question anytime—day or night—and get structured examples tailored to{' '}
              <span className="font-bold text-[#0D1B3E]">{level}</span>.
            </p>

            {/* Quick-ask Starter Chips */}
            <div className="w-full mt-5 sm:mt-6">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/55 mb-2.5 sm:mb-3">
                Quick-Ask {language} Starters
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5 text-left">
                {starterChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isSending}
                    onClick={() => handleSend(chip)}
                    className="group p-2.5 sm:p-3 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] border border-[#0D1B3E]/20 hover:border-[#0D1B3E] transition-all flex items-start gap-2.5 text-left cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                    <span className="text-xs font-semibold text-[#0D1B3E] leading-snug">
                      {chip}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-4">
            {/* Compact Starter Chips Bar when conversation has started */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/55 shrink-0">
                Try:
              </span>
              {starterChips.slice(0, 3).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={isSending}
                  onClick={() => handleSend(chip)}
                  className="px-2.5 py-1 rounded-full bg-[#FFFDF5] hover:bg-[#FEF3C7] border border-[#0D1B3E]/20 hover:border-[#0D1B3E] text-[11px] font-semibold text-[#0D1B3E] whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {chip}
                </button>
              ))}
            </div>

            {messages.map((m) => {
              if (m.role === 'user') {
                return (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[72%] rounded-2xl rounded-br-sm px-3.5 sm:px-4 py-2.5 sm:py-3 bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                      <div className="flex items-center justify-between gap-3 mb-1">
                        <span className="text-[10px] font-bold text-[#0D1B3E]/70">
                          You • {m.language} ({m.level})
                        </span>
                        <span className="text-[10px] text-[#0D1B3E]/60">
                          {new Date(m.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap">
                        {m.content}
                      </p>
                    </div>
                  </div>
                );
              }

              // Error card
              if (m.isError) {
                return (
                  <div key={m.id} className="flex justify-start">
                    <div className="max-w-[90%] sm:max-w-[78%] rounded-2xl rounded-bl-sm p-3.5 sm:p-4 bg-[#FCE7F3] border border-[#0D1B3E]/25 space-y-1.5">
                      <div className="flex items-center gap-2 text-[#0D1B3E]">
                        <ShieldAlert className="w-4 h-4 shrink-0 text-rose-700" />
                        <span className="text-xs font-extrabold">
                          AI Tutor Temporarily Unavailable
                        </span>
                      </div>
                      <p className="text-xs text-[#0D1B3E]/80 leading-relaxed">{m.content}</p>
                    </div>
                  </div>
                );
              }

              // Guardrail or Structured AI Response Card
              return (
                <div key={m.id} className="flex justify-start">
                  <div
                    className={`max-w-[92%] sm:max-w-[80%] rounded-2xl rounded-bl-sm overflow-hidden border ${
                      m.guardrailTriggered
                        ? 'bg-[#FEF3C7] border-[#0D1B3E]/25'
                        : 'bg-[#FFFDF5] border-[#0D1B3E]/20'
                    }`}
                  >
                    {/* Card Header */}
                    <div
                      className={`px-3.5 sm:px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${
                        m.guardrailTriggered
                          ? 'bg-[#FEF3C7] border-[#0D1B3E]/15'
                          : 'bg-[#FEF9E7] border-[#0D1B3E]/15'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-xl border border-[#0D1B3E]/25 flex items-center justify-center shrink-0 overflow-hidden ${
                            m.guardrailTriggered
                              ? 'bg-[#F59E0B] text-[#0D1B3E]'
                              : 'bg-[#FFFDF5] text-[#0D1B3E]'
                          }`}
                        >
                          {m.guardrailTriggered ? (
                            <ShieldAlert className="w-3.5 h-3.5" />
                          ) : (
                            <img
                              src="/kivi-mascot.png"
                              alt="Kivi"
                              className="w-full h-full object-cover object-top"
                            />
                          )}
                        </div>
                        <span className="text-xs font-extrabold text-[#0D1B3E] truncate">
                          {m.guardrailTriggered
                            ? 'Kivi • Learning Guide'
                            : `Kivi • AI ${m.language} Assistant`}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#FFFDF5] border border-[#0D1B3E]/15 text-[10px] font-bold text-[#0D1B3E]">
                          {m.level}
                        </span>
                        {m.intent && !m.guardrailTriggered && (
                          <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#0D1B3E] text-[10px] font-bold capitalize">
                            {m.intent.replace(/[_-]+/g, ' ')}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-[#0D1B3E]/55">
                          {new Date(m.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(m.id, m.content)}
                          aria-label="Copy AI response"
                          className="p-1 rounded-lg text-[#0D1B3E]/60 hover:text-[#0D1B3E] hover:bg-[#FFFBEB] transition-colors cursor-pointer"
                        >
                          {copiedId === m.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Guardrail Notice Banner if triggered */}
                    {m.guardrailTriggered && (
                      <div className="px-3.5 sm:px-4 py-1.5 bg-[#FEF3C7]/70 border-b border-[#0D1B3E]/15 text-[11px] font-semibold text-[#0D1B3E]">
                        Off-topic or restricted query detected — redirected to {m.language} learning.
                      </div>
                    )}

                    {/* Structured Response Body */}
                    <div className="p-3.5 sm:p-4">
                      <StructuredTutorContent content={m.content} />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Loading / Typing Indicator */}
            {isSending && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm px-4 py-3 bg-[#FFFDF5] border border-[#0D1B3E]/20 flex items-center gap-3 shadow-[2px_2px_0px_#0D1B3E]">
                  <div className="w-7 h-7 rounded-xl bg-[#FEF9E7] border border-[#0D1B3E]/25 flex items-center justify-center shrink-0 overflow-hidden">
                    <img
                      src="/kivi-mascot.png"
                      alt="Kivi"
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/40 animate-bounce [animation-delay:-0.3s]" />
                    <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/40 animate-bounce [animation-delay:-0.15s]" />
                    <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/40 animate-bounce" />
                  </div>
                  <span className="text-[11px] font-semibold text-[#0D1B3E]/70">
                    Kivi is preparing your {language} explanation...
                  </span>
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Bottom Composer */}
      <div className="p-2.5 sm:p-4 bg-[#FFFDF5] border-t border-[#0D1B3E]/15 shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="max-w-4xl mx-auto flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask a ${language} (${level}) question...`}
            className="flex-1 min-w-0 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-[13px] text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 bg-[#FFFBEB] border border-[#0D1B3E]/25 rounded-full focus:outline-none focus:border-[#0D1B3E] transition-all"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending}
            aria-label="Send question to Kivi AI Doubt Assistant"
            className="w-9 h-9 sm:w-10 sm:h-10 bg-[#F59E0B] hover:bg-[#D97706] active:scale-95 disabled:opacity-50 text-[#0D1B3E] border border-[#0D1B3E] rounded-full flex items-center justify-center shrink-0 transition-all shadow-[2px_2px_0px_#0D1B3E] cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
