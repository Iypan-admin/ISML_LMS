"use client";

import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Lock,
  Headphones,
  FileText,
  PenTool,
  Mic,
  Sparkles,
  GraduationCap,
  Layers,
  AlertCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  CalendarDays,
  BookMarked,
  Eye,
  X,
  Presentation,
  Search,
  CheckCircle2,
  Volume2,
} from "lucide-react";

type LsrwKey = "listening" | "speaking" | "reading" | "writing";
type StudentTab = "syllabus" | "planner" | "resources";
type MaterialFilter = "all" | "pdf" | "pptx" | "audio";

interface ConceptBlock {
  id?: string;
  type?: string;
  title?: string;
  contentHtml?: string;
  text?: string;
  content?: string;
  mediaUrl?: string;
  url?: string;
  mediaType?: string;
  downloadUrl?: string;
  downloadLabel?: string;
}

interface LsrwQuestion {
  id?: string;
  type?: "MCQ" | "WRITTEN" | string;
  question?: string;
  prompt?: string;
  options?: string[];
  correctAnswer?: string | number;
  answer?: string | number;
  marks?: number;
}

interface LsrwSkillContent {
  title?: string;
  description?: string;
  instructions?: string;
  contentHtml?: string;
  mediaUrl?: string;
  mediaType?: string;
  downloadUrl?: string;
  downloadLabel?: string;
  assignmentLink?: string;
  speakingPrompt?: string;
  referenceAudioUrl?: string;
  questions?: LsrwQuestion[] | string;
}

function parseLsrwQuestions(raw: LsrwSkillContent["questions"]): LsrwQuestion[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

interface CurriculumSession {
  id: string;
  sessionNumber: number;
  title: string;
  coreConcept?: string;
  subTopics?: unknown;
  content?: unknown;
  grammarRules?: string;
  vocabulary?: string;
  practiceQuestions?: string;
  contentHtml?: string;
  mediaUrl?: string;
  mediaType?: string;
  downloadUrl?: string;
  downloadLabel?: string;
  conceptBlocks: ConceptBlock[];
  isUnlocked: boolean;
  lsrw: Partial<Record<LsrwKey, LsrwSkillContent[]>>;
}

interface CurriculumMeta {
  courseName?: string;
  batchName?: string;
  language?: string;
  level?: string;
  unlockedUpTo?: number;
  syllabusUrl?: string;
  syllabusTitle?: string;
}

interface CachedPayload {
  sessions?: CurriculumSession[];
  meta?: CurriculumMeta;
  unlockedSessionNumber?: number;
}

interface MaterialItem {
  id: string;
  sessionNumber: number;
  sessionTitle: string;
  title: string;
  source: string;
  url: string;
  kind: "pdf" | "pptx" | "audio";
}

interface ViewerState {
  url: string;
  title: string;
  kind: "pdf" | "pptx";
}

const CACHE_KEY = "isml_student_curriculum_sessions_cache";

const LSRW_CONFIG: {
  key: LsrwKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeBg: string;
  badgeText: string;
  cardBorder: string;
  cardBg: string;
  iconBg: string;
  iconText: string;
}[] = [
  {
    key: "listening",
    label: "Listening",
    icon: Headphones,
    badgeBg: "bg-sky-100",
    badgeText: "text-sky-800",
    cardBorder: "border-sky-200/80",
    cardBg: "bg-sky-50/50",
    iconBg: "bg-sky-100",
    iconText: "text-sky-700",
  },
  {
    key: "speaking",
    label: "Speaking",
    icon: Mic,
    badgeBg: "bg-amber-100",
    badgeText: "text-amber-800",
    cardBorder: "border-amber-200/80",
    cardBg: "bg-amber-50/50",
    iconBg: "bg-amber-100",
    iconText: "text-amber-700",
  },
  {
    key: "reading",
    label: "Reading",
    icon: FileText,
    badgeBg: "bg-purple-100",
    badgeText: "text-purple-800",
    cardBorder: "border-purple-200/80",
    cardBg: "bg-purple-50/50",
    iconBg: "bg-purple-100",
    iconText: "text-purple-700",
  },
  {
    key: "writing",
    label: "Writing",
    icon: PenTool,
    badgeBg: "bg-emerald-100",
    badgeText: "text-emerald-800",
    cardBorder: "border-emerald-200/80",
    cardBg: "bg-emerald-50/50",
    iconBg: "bg-emerald-100",
    iconText: "text-emerald-700",
  },
];

function detectMaterialKind(url: string, mediaType?: string): "pdf" | "pptx" | "audio" | null {
  const lowerUrl = url.toLowerCase();
  const lowerType = (mediaType || "").toLowerCase();
  if (lowerType.includes("audio") || /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(lowerUrl)) {
    return "audio";
  }
  if (lowerType.includes("ppt") || /\.(ppt|pptx)(\?|$)/i.test(lowerUrl)) {
    return "pptx";
  }
  if (lowerType.includes("pdf") || /\.pdf(\?|$)/i.test(lowerUrl)) {
    return "pdf";
  }
  return null;
}

function getOfficeEmbedUrl(url: string): string {
  const absoluteUrl =
    url.startsWith("http://") || url.startsWith("https://")
      ? url
      : typeof window !== "undefined"
      ? `${window.location.origin}${url.startsWith("/") ? "" : "/"}${url}`
      : url;
  return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(absoluteUrl)}`;
}

function getRestrictedPdfUrl(url: string): string {
  if (url.startsWith("data:")) return url;
  return url.includes("#") ? `${url}&toolbar=0&navpanes=0` : `${url}#toolbar=0&navpanes=0`;
}

function normalizeSessions(raw: CurriculumSession[], unlockedUpTo: number): CurriculumSession[] {
  return raw
    .map((s) => ({
      ...s,
      isUnlocked: typeof s.isUnlocked === "boolean" ? s.isUnlocked : s.sessionNumber <= unlockedUpTo,
      conceptBlocks: Array.isArray(s.conceptBlocks) ? s.conceptBlocks : [],
      lsrw: s.lsrw || {},
    }))
    .sort((a, b) => a.sessionNumber - b.sessionNumber);
}

function extractSessionMaterials(session: CurriculumSession): MaterialItem[] {
  const items: MaterialItem[] = [];
  const seen = new Set<string>();

  const pushIfValid = (url: string | undefined, title: string, source: string, mediaType?: string) => {
    if (!url || seen.has(url)) return;
    const kind = detectMaterialKind(url, mediaType);
    if (!kind) return;
    seen.add(url);
    items.push({
      id: `${session.id}-${items.length}-${url}`,
      sessionNumber: session.sessionNumber,
      sessionTitle: session.title,
      title: title || `Session ${session.sessionNumber} ${kind.toUpperCase()}`,
      source,
      url,
      kind,
    });
  };

  pushIfValid(session.mediaUrl, session.downloadLabel || `${session.title} Media`, "Session", session.mediaType);
  pushIfValid(session.downloadUrl, session.downloadLabel || `${session.title} Handout`, "Session", session.mediaType);

  for (const block of session.conceptBlocks || []) {
    const blockUrl = block.mediaUrl || block.url || block.downloadUrl;
    pushIfValid(
      blockUrl,
      block.title || block.downloadLabel || `Session ${session.sessionNumber} Resource`,
      "Concept",
      block.mediaType || block.type
    );
  }

  for (const cfg of LSRW_CONFIG) {
    const list = session.lsrw?.[cfg.key] || [];
    for (const item of list) {
      pushIfValid(
        item.mediaUrl,
        item.title || `${cfg.label} Media`,
        cfg.label,
        item.mediaType
      );
      pushIfValid(
        item.downloadUrl,
        item.downloadLabel || item.title || `${cfg.label} File`,
        cfg.label,
        item.mediaType
      );
    }
  }

  return items;
}

export default function StudentCurriculumPage() {
  const [sessions, setSessions] = useState<CurriculumSession[]>([]);
  const [meta, setMeta] = useState<CurriculumMeta>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<StudentTab>("syllabus");
  const [selectedSessionNum, setSelectedSessionNum] = useState<number | null>(null);
  const [expandedSessions, setExpandedSessions] = useState<Record<string, boolean>>({});
  const [materialFilter, setMaterialFilter] = useState<MaterialFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [plannerSearch, setPlannerSearch] = useState<string>("");
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [writtenNotes, setWrittenNotes] = useState<Record<string, string>>({});

  // 1. 0ms Synchronous Cache Hydration
  useLayoutEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed: CachedPayload = JSON.parse(raw);
        if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
          const unlockedUpTo = Math.max(
            1,
            Number(parsed.unlockedSessionNumber ?? parsed.meta?.unlockedUpTo ?? 1)
          );
          const normalized = normalizeSessions(parsed.sessions, unlockedUpTo);
          setSessions(normalized);
          if (parsed.meta) setMeta(parsed.meta);
          const firstUnlocked = normalized.find((s) => s.isUnlocked) ?? normalized[0];
          setSelectedSessionNum(firstUnlocked.sessionNumber);
          if (firstUnlocked.isUnlocked) {
            setExpandedSessions({ [firstUnlocked.id]: true });
          }
          setLoading(false);
        }
      }
    } catch {
      // Ignore malformed cache
    }
  }, []);

  // Revalidate from GET /api/portals/curriculum-sessions
  useEffect(() => {
    let active = true;
    async function fetchSessions() {
      try {
        const res = await fetch("/api/portals/curriculum-sessions", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Failed to load curriculum sessions (${res.status})`);
        }
        const data: CachedPayload = await res.json();
        if (!active) return;

        const unlockedUpTo = Math.max(
          1,
          Number(data.unlockedSessionNumber ?? data.meta?.unlockedUpTo ?? 1)
        );
        const normalized = normalizeSessions(
          Array.isArray(data.sessions) ? data.sessions : [],
          unlockedUpTo
        );
        setSessions(normalized);
        if (data.meta) setMeta(data.meta);
        setError(null);

        if (normalized.length > 0) {
          const firstUnlocked = normalized.find((s) => s.isUnlocked) ?? normalized[0];
          setSelectedSessionNum((prev) => prev ?? firstUnlocked.sessionNumber);
          setExpandedSessions((prev) =>
            Object.keys(prev).length === 0 && firstUnlocked.isUnlocked
              ? { [firstUnlocked.id]: true }
              : prev
          );
        }

        try {
          localStorage.setItem(
            CACHE_KEY,
            JSON.stringify({
              sessions: normalized,
              meta: data.meta || {},
              unlockedSessionNumber: unlockedUpTo,
            })
          );
        } catch {
          // Ignore storage quota errors
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load curriculum");
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchSessions();
    return () => {
      active = false;
    };
  }, []);

  // All materials across all sessions (used to detect Syllabus & Master Session Planner regardless of unlock state)
  const allSessionMaterials = useMemo(() => {
    return sessions.flatMap((s) => extractSessionMaterials(s));
  }, [sessions]);

  const courseSyllabus = useMemo(() => {
    if (meta.syllabusUrl) {
      return {
        title: meta.syllabusTitle || "Master Course Syllabus",
        url: meta.syllabusUrl,
      };
    }
    const found = allSessionMaterials.find((m) => /syllabus/i.test(m.title));
    return found ? { title: found.title, url: found.url } : null;
  }, [meta.syllabusUrl, meta.syllabusTitle, allSessionMaterials]);

  const masterSessionPlanner = useMemo(() => {
    const found = allSessionMaterials.find((m) => /master session planner/i.test(m.title));
    return found ? { title: found.title, url: found.url } : null;
  }, [allSessionMaterials]);

  // Only unlocked sessions contribute to Other Resources
  const unlockedMaterials = useMemo(() => {
    const all: MaterialItem[] = [];
    for (const s of sessions) {
      if (!s.isUnlocked) continue;
      all.push(...extractSessionMaterials(s));
    }
    return all;
  }, [sessions]);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unlockedMaterials.filter((m) => {
      if (materialFilter !== "all" && m.kind !== materialFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.sessionTitle.toLowerCase().includes(q) ||
        `session ${m.sessionNumber}`.includes(q) ||
        m.source.toLowerCase().includes(q)
      );
    });
  }, [unlockedMaterials, materialFilter, searchQuery]);

  const unlockedSessions = useMemo(
    () => sessions.filter((s) => s.isUnlocked),
    [sessions]
  );

  const visibleSessions = useMemo(() => {
    const q = plannerSearch.trim().toLowerCase();
    let list = unlockedSessions;
    if (selectedSessionNum !== null) {
      list = list.filter((s) => s.sessionNumber === selectedSessionNum);
    }
    if (q) {
      const numMatch = q.match(/^(?:session\s*)?(\d+)$/i);
      list = list.filter((s) => {
        if (numMatch && s.sessionNumber === Number(numMatch[1])) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          (s.coreConcept || "").toLowerCase().includes(q) ||
          `session ${s.sessionNumber}`.includes(q)
        );
      });
    }
    return list;
  }, [unlockedSessions, selectedSessionNum, plannerSearch]);

  const toggleSessionExpand = (session: CurriculumSession) => {
    if (!session.isUnlocked) return;
    setExpandedSessions((prev) => ({
      ...prev,
      [session.id]: !prev[session.id],
    }));
  };

  const openViewer = (url: string, title: string, kind: "pdf" | "pptx") => {
    setViewer({ url, title, kind });
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-20">
      {/* Mild-Pastel Header Banner */}
      <div className="-mx-4 sm:mx-0 bg-gradient-to-r from-indigo-50 via-sky-50 to-emerald-50 border-y sm:border border-indigo-100/80 rounded-none sm:rounded-2xl p-5 sm:p-6 mb-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-100/80 text-indigo-800">
                <GraduationCap className="w-3.5 h-3.5" />
                Student Curriculum
              </span>
              {meta.language && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-sky-100/80 text-sky-800">
                  <BookOpen className="w-3 h-3" />
                  {meta.language}
                </span>
              )}
              {meta.batchName && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100/80 text-emerald-800">
                  <Layers className="w-3 h-3" />
                  {meta.batchName}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {meta.courseName || "Course Curriculum & LSRW"}
            </h1>
            <p className="text-sm text-slate-600">
              {meta.level ? `(${meta.level})` : ""} — Syllabus, session plans, LSRW practice, and study materials.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600 bg-white/80 px-3.5 py-2.5 rounded-xl border border-slate-200/80 self-start sm:self-auto">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {sessions.filter((s) => s.isUnlocked).length}/{sessions.length} Unlocked
            </span>
            <span className="text-slate-300">•</span>
            <span>{unlockedMaterials.length} Files</span>
          </div>
        </div>
      </div>

      {/* 3 Clean Mild-Pastel Tabs: 1st Syllabus, 2nd Session Planner & LSRW, 3rd Other Resources */}
      <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl p-1.5 mb-5 flex gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab("syllabus")}
          className={`flex-1 min-w-[120px] min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
            activeTab === "syllabus"
              ? "bg-purple-100 text-purple-900 shadow-sm border border-purple-200/80"
              : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <BookMarked className="w-4 h-4 shrink-0" />
          <span>Syllabus</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("planner")}
          className={`flex-1 min-w-[150px] min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
            activeTab === "planner"
              ? "bg-sky-100 text-sky-900 shadow-sm border border-sky-200/80"
              : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span>Session Planner</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("resources")}
          className={`flex-1 min-w-[130px] min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
            activeTab === "resources"
              ? "bg-emerald-100 text-emerald-900 shadow-sm border border-emerald-200/80"
              : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <FolderOpen className="w-4 h-4 shrink-0" />
          <span>Other Materials</span>
        </button>
      </div>

      {/* Loading / Error States */}
      {loading && sessions.length === 0 && (
        <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200 rounded-none sm:rounded-2xl p-10 flex flex-col items-center justify-center text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-500 mb-3" />
          <p className="text-sm font-medium">Loading your curriculum...</p>
        </div>
      )}

      {error && sessions.length === 0 && !loading && (
        <div className="-mx-4 sm:mx-0 bg-rose-50 border-y sm:border border-rose-200 rounded-none sm:rounded-2xl p-6 flex items-start gap-3 text-rose-800">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-sm">Could not load curriculum sessions</h3>
            <p className="text-xs mt-1 text-rose-700">{error}</p>
          </div>
        </div>
      )}

      {/* TAB 1: Syllabus (Always Unlocked, No Download) */}
      {activeTab === "syllabus" && (
        <div className="space-y-4">
          {courseSyllabus ? (
            <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl overflow-hidden shadow-xs">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-purple-700">Course Syllabus</p>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate mt-0.5">
                    {courseSyllabus.title}
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200/70 shrink-0">
                  View Only
                </span>
              </div>
              <div className="w-full h-[70vh] min-h-[480px] bg-slate-50">
                <iframe
                  src={
                    /\.(xlsx|xls|ppt|pptx|doc|docx)(\?|#|$)/i.test(courseSyllabus.url)
                      ? getOfficeEmbedUrl(courseSyllabus.url)
                      : getRestrictedPdfUrl(courseSyllabus.url)
                  }
                  title={courseSyllabus.title}
                  className="w-full h-full border-0"
                  onContextMenu={(e) => e.preventDefault()}
                  allowFullScreen
                />
              </div>
            </div>
          ) : (
            <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl p-8 text-center text-sm text-slate-500">
              No syllabus uploaded yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Session Planner (Always Unlocked, No Download) */}
      {activeTab === "planner" && (
        <div className="space-y-4">
          {masterSessionPlanner ? (
            <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl overflow-hidden shadow-xs">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-sky-700">Master Session Planner</p>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate mt-0.5">
                    {masterSessionPlanner.title}
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200/70 shrink-0">
                  View Only
                </span>
              </div>
              <div className="w-full h-[70vh] min-h-[480px] bg-slate-50">
                <iframe
                  src={
                    /\.(xlsx|xls|ppt|pptx|doc|docx)(\?|#|$)/i.test(masterSessionPlanner.url)
                      ? getOfficeEmbedUrl(masterSessionPlanner.url)
                      : getRestrictedPdfUrl(masterSessionPlanner.url)
                  }
                  title={masterSessionPlanner.title}
                  className="w-full h-full border-0"
                  onContextMenu={(e) => e.preventDefault()}
                  allowFullScreen
                />
              </div>
            </div>
          ) : (
            <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl p-8 text-center text-sm text-slate-500">
              No master session planner uploaded yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Other Materials (Unlocked Sessions Only, No Download) */}
      {activeTab === "resources" && unlockedSessions.length === 0 && (
        <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl p-8 text-center text-sm text-slate-500">
          Materials will appear here after your first live class.
        </div>
      )}

      {activeTab === "resources" && unlockedSessions.length > 0 && (
        <div className="space-y-4">
          {/* Session & Keyword Search Filter */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={plannerSearch}
              onChange={(e) => {
                setPlannerSearch(e.target.value);
                if (e.target.value.trim()) setSelectedSessionNum(null);
              }}
              placeholder="Search e.g. Session 1, Session 2, or topic..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            {plannerSearch && (
              <button
                type="button"
                onClick={() => setPlannerSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Session Selector */}
          <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 shrink-0">
                Jump to Session
              </label>
              <select
                value={selectedSessionNum === null ? "" : String(selectedSessionNum)}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    setSelectedSessionNum(null);
                  } else {
                    const num = Number(val);
                    setSelectedSessionNum(num);
                    const match = sessions.find((s) => s.sessionNumber === num);
                    if (match && match.isUnlocked) {
                      setExpandedSessions((prev) => ({ ...prev, [match.id]: true }));
                    }
                  }
                }}
                className="w-full sm:flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                <option value="">All Unlocked Sessions ({unlockedSessions.length})</option>
                {unlockedSessions.map((s) => (
                  <option key={s.id} value={String(s.sessionNumber)}>
                    Session {s.sessionNumber}: {s.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Expandable Session Cards */}
          <div className="space-y-4">
            {visibleSessions.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                No sessions match &ldquo;{plannerSearch}&rdquo;.
              </div>
            )}
            {visibleSessions.map((session) => {
              const isExpanded = session.isUnlocked && !!expandedSessions[session.id];
              const sessionMaterials = session.isUnlocked
                ? extractSessionMaterials(session).filter(
                    (m) => m.kind === "pdf" || m.kind === "pptx"
                  )
                : [];

              return (
                <div
                  key={session.id}
                  className={`-mx-4 sm:mx-0 bg-white border-y sm:border rounded-none sm:rounded-2xl overflow-hidden shadow-sm ${
                    session.isUnlocked ? "border-slate-200/90" : "border-slate-200/60 opacity-85"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSessionExpand(session)}
                    disabled={!session.isUnlocked}
                    className={`w-full min-h-[60px] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-left transition-colors ${
                      session.isUnlocked ? "hover:bg-slate-50/70 cursor-pointer" : "cursor-not-allowed bg-slate-50/40"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl font-bold text-sm flex items-center justify-center shrink-0 ${
                          session.isUnlocked
                            ? "bg-sky-100 text-sky-800"
                            : "bg-slate-100 text-slate-400"
                        }`}
                      >
                        {session.sessionNumber}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-slate-900 truncate">
                          {session.title}
                        </h2>
                        {session.coreConcept && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {session.coreConcept}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {sessionMaterials.length > 0 && (
                        <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                          {sessionMaterials.length} Docs
                        </span>
                      )}
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isExpanded && session.isUnlocked && (
                    <div className="px-4 sm:px-6 pb-6 pt-2 border-t border-slate-100 space-y-5">
                      {/* Session Materials (PDF / PPTX) */}
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
                          <Presentation className="w-4 h-4 text-indigo-500" />
                          Session Materials (PDF / PPTX)
                        </h3>
                        {sessionMaterials.length === 0 ? (
                          <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3 border border-slate-100">
                            No PDF or PPTX slides attached to this session yet.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {sessionMaterials.map((mat) => (
                              <div
                                key={mat.id}
                                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                      mat.kind === "pptx"
                                        ? "bg-amber-100 text-amber-700"
                                        : "bg-rose-100 text-rose-700"
                                    }`}
                                  >
                                    {mat.kind === "pptx" ? (
                                      <Presentation className="w-4 h-4" />
                                    ) : (
                                      <FileText className="w-4 h-4" />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-slate-800 truncate">
                                      {mat.title}
                                    </p>
                                    <p className="text-[11px] text-slate-500 uppercase">
                                      {mat.kind} • {mat.source}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openViewer(
                                      mat.url,
                                      mat.title,
                                      mat.kind === "pptx" ? "pptx" : "pdf"
                                    )
                                  }
                                  className="min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{mat.kind === "pptx" ? "View PPTX" : "View PDF"}</span>
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* LSRW Content */}
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-sky-500" />
                          LSRW Practice &amp; Activities
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {LSRW_CONFIG.map((cfg) => {
                            const Icon = cfg.icon;
                            const items = session.lsrw?.[cfg.key] || [];
                            return (
                              <div
                                key={cfg.key}
                                className={`rounded-xl border ${cfg.cardBorder} ${cfg.cardBg} p-4 space-y-3`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`w-8 h-8 rounded-lg ${cfg.iconBg} ${cfg.iconText} flex items-center justify-center`}
                                    >
                                      <Icon className="w-4 h-4" />
                                    </span>
                                    <span className="font-bold text-sm text-slate-900">
                                      {cfg.label}
                                    </span>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${cfg.badgeBg} ${cfg.badgeText}`}
                                  >
                                    {items.length} {items.length === 1 ? "item" : "items"}
                                  </span>
                                </div>

                                {items.length === 0 ? (
                                  <p className="text-xs text-slate-500 italic">
                                    No {cfg.label.toLowerCase()} activities for this session.
                                  </p>
                                ) : (
                                  <div className="space-y-3">
                                    {items.map((item, idx) => {
                                      const fileUrl = item.mediaUrl || item.downloadUrl;
                                      const fileKind = fileUrl
                                        ? detectMaterialKind(fileUrl, item.mediaType)
                                        : null;
                                      const questions = parseLsrwQuestions(item.questions);

                                      return (
                                        <div
                                          key={idx}
                                          className="bg-white/90 rounded-xl p-3 border border-white shadow-xs space-y-2.5"
                                        >
                                          {item.title && (
                                            <h4 className="text-sm font-semibold text-slate-800">
                                              {item.title}
                                            </h4>
                                          )}
                                          {(item.instructions || item.description || item.speakingPrompt) && (
                                            <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                                              {item.instructions ||
                                                item.speakingPrompt ||
                                                item.description}
                                            </p>
                                          )}

                                          {/* Inline Audio Player (Download Restricted) */}
                                          {fileUrl && fileKind === "audio" && (
                                            <div className="pt-1">
                                              <audio
                                                controls
                                                controlsList="nodownload"
                                                onContextMenu={(e) => e.preventDefault()}
                                                preload="none"
                                                src={fileUrl}
                                                className="w-full h-10"
                                              />
                                            </div>
                                          )}

                                          {/* Reference Audio (Download Restricted) */}
                                          {item.referenceAudioUrl && (
                                            <div className="rounded-lg bg-sky-50/70 border border-sky-200/70 p-2.5 space-y-1.5">
                                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-800">
                                                <Volume2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                <span>Reference Audio</span>
                                              </div>
                                              <audio
                                                controls
                                                controlsList="nodownload"
                                                onContextMenu={(e) => e.preventDefault()}
                                                preload="none"
                                                src={item.referenceAudioUrl}
                                                className="w-full h-9"
                                              />
                                            </div>
                                          )}

                                          {/* Interactive Questions (MCQ + Written/Speaking prompts) */}
                                          {questions.length > 0 && (
                                            <div className="pt-1 space-y-2">
                                              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                                Practice Questions ({questions.length})
                                              </div>
                                              <div className="space-y-2">
                                                {questions.map((q, qIdx) => {
                                                  const qKey = `${session.id}-${cfg.key}-${idx}-${q.id || qIdx}`;
                                                  const qText = q.question || q.prompt || "";
                                                  const options = Array.isArray(q.options) ? q.options : [];
                                                  const isMcq = q.type === "MCQ" || options.length > 0;
                                                  const correctVal = q.correctAnswer ?? q.answer;
                                                  const selectedIdx = selectedAnswers[qKey];
                                                  const hasAnswered = selectedIdx !== undefined;

                                                  return (
                                                    <div
                                                      key={q.id || qIdx}
                                                      className="rounded-lg bg-slate-50/80 border border-slate-200/80 p-2.5 space-y-2"
                                                    >
                                                      <div className="flex items-start justify-between gap-2">
                                                        <p className="text-xs font-medium text-slate-800 leading-snug">
                                                          <span className="font-bold text-slate-500 mr-1">
                                                            Q{qIdx + 1}.
                                                          </span>
                                                          {qText}
                                                        </p>
                                                        <span
                                                          className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                                            isMcq
                                                              ? "bg-indigo-50 text-indigo-700 border border-indigo-200/70"
                                                              : "bg-amber-50 text-amber-800 border border-amber-200/70"
                                                          }`}
                                                        >
                                                          {isMcq
                                                            ? "MCQ"
                                                            : q.type === "WRITTEN"
                                                            ? "Written"
                                                            : cfg.key === "speaking"
                                                            ? "Speaking"
                                                            : "Prompt"}
                                                        </span>
                                                      </div>

                                                      {isMcq && options.length > 0 ? (
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                                          {options.map((opt, optIdx) => {
                                                            const isCorrectOption =
                                                              correctVal !== undefined &&
                                                              (correctVal === opt ||
                                                                correctVal === optIdx ||
                                                                String(correctVal) === String(optIdx));
                                                            const isSelected = selectedIdx === optIdx;

                                                            let btnStyle =
                                                              "bg-white border-slate-200/80 text-slate-700 hover:bg-indigo-50/60 hover:border-indigo-200";
                                                            if (hasAnswered) {
                                                              if (isSelected && isCorrectOption) {
                                                                btnStyle =
                                                                  "bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold";
                                                              } else if (isSelected && !isCorrectOption) {
                                                                btnStyle =
                                                                  "bg-rose-50 border-rose-300 text-rose-900 font-semibold";
                                                              } else if (isCorrectOption) {
                                                                btnStyle =
                                                                  "bg-emerald-50/60 border-emerald-200 text-emerald-800";
                                                              }
                                                            }

                                                            return (
                                                              <button
                                                                key={optIdx}
                                                                type="button"
                                                                onClick={() =>
                                                                  setSelectedAnswers((prev) => ({
                                                                    ...prev,
                                                                    [qKey]: optIdx,
                                                                  }))
                                                                }
                                                                className={`px-2.5 py-2 rounded-md text-xs text-left flex items-center justify-between gap-2 border transition-colors ${btnStyle}`}
                                                              >
                                                                <span className="min-w-0 break-words">
                                                                  <span className="font-semibold text-slate-400 mr-1.5">
                                                                    {String.fromCharCode(65 + optIdx)}.
                                                                  </span>
                                                                  {opt}
                                                                </span>
                                                                {hasAnswered && isCorrectOption && (
                                                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                                )}
                                                              </button>
                                                            );
                                                          })}
                                                        </div>
                                                      ) : (
                                                        <textarea
                                                          rows={2}
                                                          value={writtenNotes[qKey] || ""}
                                                          onChange={(e) =>
                                                            setWrittenNotes((prev) => ({
                                                              ...prev,
                                                              [qKey]: e.target.value,
                                                            }))
                                                          }
                                                          placeholder="Write your practice response here..."
                                                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                                                        />
                                                      )}
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          )}

                                          {/* Attached PDF / PPTX (View Only, No Download) */}
                                          {fileUrl && (fileKind === "pdf" || fileKind === "pptx") && (
                                            <div className="pt-1 flex flex-wrap gap-2">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openViewer(
                                                    fileUrl,
                                                    item.title || `${cfg.label} Material`,
                                                    fileKind
                                                  )
                                                }
                                                className="min-h-[44px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
                                              >
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>
                                                  {fileKind === "pptx" ? "View PPTX" : "View PDF"}
                                                </span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                    <div className="pt-1">
                                      <Link
                                        href="/assignments"
                                        className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 transition shadow-xs"
                                      >
                                        <span>Go to Assessment Page →</span>
                                      </Link>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Other Resources (Unlocked Sessions Only, No Download) */}
      {activeTab === "resources" && (
        <div className="space-y-4">
          {/* Filter & Search Bar */}
          <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search unlocked PDFs, PPTX decks, or audio files..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-300"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {(
                [
                  { key: "all", label: "All Files" },
                  { key: "pdf", label: "PDFs" },
                  { key: "pptx", label: "PPTX Decks" },
                  { key: "audio", label: "Audio" },
                ] as { key: MaterialFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setMaterialFilter(f.key)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors ${
                    materialFilter === f.key
                      ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Materials List */}
          {filteredMaterials.length === 0 ? (
            <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl p-8 text-center text-slate-500 text-sm">
              No unlocked materials match your filter.
            </div>
          ) : (
            <div className="-mx-4 sm:mx-0 bg-white border-y sm:border border-slate-200/80 rounded-none sm:rounded-2xl divide-y divide-slate-100">
              {filteredMaterials.map((mat) => (
                <div
                  key={mat.id}
                  className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        mat.kind === "audio"
                          ? "bg-sky-100 text-sky-700"
                          : mat.kind === "pptx"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {mat.kind === "audio" ? (
                        <Volume2 className="w-5 h-5" />
                      ) : mat.kind === "pptx" ? (
                        <Presentation className="w-5 h-5" />
                      ) : (
                        <FileText className="w-5 h-5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{mat.title}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        Session {mat.sessionNumber}: {mat.sessionTitle} • {mat.source}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {mat.kind === "audio" ? (
                      <audio
                        controls
                        controlsList="nodownload"
                        onContextMenu={(e) => e.preventDefault()}
                        preload="none"
                        src={mat.url}
                        className="h-10 max-w-full sm:w-64"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          openViewer(
                            mat.url,
                            mat.title,
                            mat.kind === "pptx" ? "pptx" : "pdf"
                          )
                        }
                        className="min-h-[44px] px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-4 h-4" />
                        <span>{mat.kind === "pptx" ? "View PPTX" : "View PDF"}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* In-Portal PDF & PPTX Viewer Modal (100% Download Restricted) */}
      {viewer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={viewer.title}
        >
          <div className="bg-white w-full h-full sm:h-[90vh] sm:max-w-5xl rounded-none sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[11px] font-bold uppercase shrink-0">
                  {viewer.kind}
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {viewer.title}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewer(null)}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-200/70 hover:bg-slate-300/70 text-slate-800 flex items-center justify-center"
                  aria-label="Close viewer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 bg-slate-100 relative">
              <iframe
                src={
                  viewer.kind === "pptx"
                    ? getOfficeEmbedUrl(viewer.url)
                    : getRestrictedPdfUrl(viewer.url)
                }
                title={viewer.title}
                className="w-full h-full border-0"
                onContextMenu={(e) => e.preventDefault()}
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
