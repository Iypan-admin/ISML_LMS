"use client";

import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import Link from "next/link";
import InAppDocumentPreviewModal from "@/components/common/InAppDocumentPreviewModal";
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
type MaterialKind = "pdf" | "pptx" | "docx" | "text" | "audio";
type MaterialFilter = "all" | MaterialKind;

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
  batchScheduleType?: string;
  scheduleType?: string;
  language?: string;
  level?: string;
  unlockedUpTo?: number;
  syllabusUrl?: string;
  syllabusTitle?: string;
}

function getStudentTrack(meta: CurriculumMeta): "WEEKDAY" | "WEEKEND" {
  const raw = (meta.batchScheduleType || meta.scheduleType || "").toUpperCase();
  if (raw === "WEEKEND") return "WEEKEND";
  if (raw === "WEEKDAY") return "WEEKDAY";
  if ((meta.batchName || "").toLowerCase().includes("weekend")) return "WEEKEND";
  return "WEEKDAY";
}

function isBlockVisibleForTrack(block: ConceptBlock, track: "WEEKDAY" | "WEEKEND"): boolean {
  const title = (block.title || "").trim().toLowerCase();
  if (track === "WEEKDAY" && title === "weekend student pdf") return false;
  if (track === "WEEKEND" && title === "weekday student pdf") return false;
  return true;
}

interface CachedPayload {
  sessions?: CurriculumSession[];
  meta?: CurriculumMeta;
  unlockedSessionNumber?: number;
  courses?: unknown[];
}

interface MaterialItem {
  id: string;
  sessionNumber: number;
  sessionTitle: string;
  title: string;
  source: string;
  url: string;
  kind: MaterialKind;
}

interface ViewerState {
  url: string;
  title: string;
  fileName?: string;
}

const CACHE_KEY = "isml_student_curriculum_cache_v1";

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
    badgeBg: "bg-[#E0F2FE]",
    badgeText: "text-[#0D1B3E]",
    cardBorder: "border-[#0D1B3E]/20",
    cardBg: "bg-[#E0F2FE]/45",
    iconBg: "bg-[#E0F2FE]",
    iconText: "text-[#0D1B3E]",
  },
  {
    key: "speaking",
    label: "Speaking",
    icon: Mic,
    badgeBg: "bg-[#FEF3C7]",
    badgeText: "text-[#0D1B3E]",
    cardBorder: "border-[#0D1B3E]/20",
    cardBg: "bg-[#FEF3C7]/55",
    iconBg: "bg-[#FEF3C7]",
    iconText: "text-[#0D1B3E]",
  },
  {
    key: "reading",
    label: "Reading",
    icon: FileText,
    badgeBg: "bg-[#EDE9FE]",
    badgeText: "text-[#0D1B3E]",
    cardBorder: "border-[#0D1B3E]/20",
    cardBg: "bg-[#EDE9FE]/55",
    iconBg: "bg-[#EDE9FE]",
    iconText: "text-[#0D1B3E]",
  },
  {
    key: "writing",
    label: "Writing",
    icon: PenTool,
    badgeBg: "bg-[#D1FAE5]",
    badgeText: "text-[#0D1B3E]",
    cardBorder: "border-[#0D1B3E]/20",
    cardBg: "bg-[#D1FAE5]/55",
    iconBg: "bg-[#D1FAE5]",
    iconText: "text-[#0D1B3E]",
  },
];

function detectMaterialKind(url: string, mediaType?: string): MaterialKind | null {
  const lowerUrl = url.toLowerCase();
  const lowerType = (mediaType || "").toLowerCase();
  if (lowerType.includes("audio") || lowerUrl.startsWith("data:audio/") || /\.(mp3|wav|ogg|m4a|aac)(\?|#|$)/i.test(lowerUrl)) {
    return "audio";
  }
  if (lowerType.includes("ppt") || lowerType.includes("presentation") || /\.(ppt|pptx)(\?|#|$)/i.test(lowerUrl)) {
    return "pptx";
  }
  if (lowerType.includes("word") || lowerType.includes("officedocument.wordprocessingml") || /\.(doc|docx)(\?|#|$)/i.test(lowerUrl)) {
    return "docx";
  }
  if (lowerType.includes("pdf") || /\.pdf(\?|#|$)/i.test(lowerUrl)) {
    return "pdf";
  }
  if (lowerType.includes("text/plain") || lowerType.includes("text/markdown") || /\.(txt|md|csv)(\?|#|$)/i.test(lowerUrl)) {
    return "text";
  }
  return null;
}

function getViewButtonLabel(kind: MaterialKind | null): string {
  switch (kind) {
    case "pptx":
      return "View PPTX";
    case "docx":
      return "View DOCX";
    case "pdf":
      return "View PDF";
    case "text":
      return "View Text";
    default:
      return "Preview";
  }
}

function getRestrictedPdfUrl(url: string): string {
  if (url.startsWith("data:")) return url;
  return url.includes("#") ? `${url}&toolbar=0&navpanes=0` : `${url}#toolbar=0&navpanes=0`;
}

function normalizeSessions(raw: unknown[], unlockedUpTo: number): CurriculumSession[] {
  const bySessionNum = new Map<number, CurriculumSession>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const sessionNumber = Number(row.sessionNumber);
    if (!Number.isFinite(sessionNumber)) continue;

    const existing = bySessionNum.get(sessionNumber);
    const title =
      (typeof row.title === "string" && row.title) ||
      (typeof row.sessionTitle === "string" && row.sessionTitle) ||
      `Session ${sessionNumber}`;

    const session: CurriculumSession = existing ?? {
      id: typeof row.id === "string" ? row.id : `session-${sessionNumber}`,
      sessionNumber,
      title,
      coreConcept: typeof row.coreConcept === "string" ? row.coreConcept : undefined,
      subTopics: row.subTopics as CurriculumSession["subTopics"],
      content: row.content as CurriculumSession["content"],
      grammarRules: typeof row.grammarRules === "string" ? row.grammarRules : undefined,
      vocabulary: typeof row.vocabulary === "string" ? row.vocabulary : undefined,
      practiceQuestions: typeof row.practiceQuestions === "string" ? row.practiceQuestions : undefined,
      contentHtml: typeof row.contentHtml === "string" ? row.contentHtml : undefined,
      mediaUrl: typeof row.mediaUrl === "string" ? row.mediaUrl : undefined,
      mediaType: typeof row.mediaType === "string" ? row.mediaType : undefined,
      downloadUrl: typeof row.downloadUrl === "string" ? row.downloadUrl : undefined,
      downloadLabel: typeof row.downloadLabel === "string" ? row.downloadLabel : undefined,
      conceptBlocks: Array.isArray(row.conceptBlocks) ? (row.conceptBlocks as ConceptBlock[]) : [],
      isUnlocked: typeof row.isUnlocked === "boolean" ? row.isUnlocked : sessionNumber <= unlockedUpTo,
      lsrw: (row.lsrw && typeof row.lsrw === "object" ? row.lsrw : {}) as Partial<Record<LsrwKey, LsrwSkillContent[]>>,
    };

    const skillType = typeof row.skillType === "string" ? row.skillType.toUpperCase() : "";
    const fileUrl = typeof row.fileUrl === "string" && row.fileUrl.trim() ? row.fileUrl.trim() : undefined;
    const contentStr = typeof row.content === "string" && row.content.trim() ? row.content.trim() : undefined;

    if (skillType === "LISTENING" || skillType === "READING" || skillType === "WRITING" || skillType === "SPEAKING") {
      const key = skillType.toLowerCase() as LsrwKey;
      const list = session.lsrw[key] ?? [];
      list.push({
        title,
        contentHtml: contentStr,
        mediaUrl: fileUrl,
        downloadUrl: fileUrl,
        assignmentLink: typeof row.assignmentLink === "string" ? row.assignmentLink : undefined,
        speakingPrompt: typeof row.speakingPrompt === "string" ? row.speakingPrompt : undefined,
      });
      session.lsrw[key] = list;
    } else if (skillType === "CONCEPT" || fileUrl) {
      if (fileUrl) {
        session.conceptBlocks.push({
          id: typeof row.id === "string" ? row.id : undefined,
          title,
          contentHtml: contentStr,
          mediaUrl: fileUrl,
          downloadUrl: fileUrl,
        });
      } else if (contentStr && !session.contentHtml) {
        session.contentHtml = contentStr;
      }
    }

    bySessionNum.set(sessionNumber, session);
  }

  return Array.from(bySessionNum.values()).sort((a, b) => a.sessionNumber - b.sessionNumber);
}

function extractSessionMaterials(
  session: CurriculumSession,
  track: "WEEKDAY" | "WEEKEND" = "WEEKDAY"
): MaterialItem[] {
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
    if (!isBlockVisibleForTrack(block, track)) continue;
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
  const [unlockedSessionNumber, setUnlockedSessionNumber] = useState<number>(1);
  const [courses, setCourses] = useState<unknown[]>([]);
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
          setUnlockedSessionNumber(unlockedUpTo);
          if (Array.isArray(parsed.courses)) setCourses(parsed.courses);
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
        const data: CachedPayload & { data?: unknown[] } = await res.json();
        if (!active) return;

        const unlockedUpTo = Math.max(
          1,
          Number(data.unlockedSessionNumber ?? data.meta?.unlockedUpTo ?? 1)
        );
        const rawSessions = Array.isArray(data.sessions)
          ? data.sessions
          : Array.isArray(data.data)
            ? data.data
            : [];
        const normalized = normalizeSessions(rawSessions, unlockedUpTo);
        const nextCourses = Array.isArray(data.courses) ? data.courses : [];
        setSessions(normalized);
        setUnlockedSessionNumber(unlockedUpTo);
        setCourses(nextCourses);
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
              courses: nextCourses,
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
  const studentTrack = useMemo(() => getStudentTrack(meta), [meta]);

  const allSessionMaterials = useMemo(() => {
    return sessions.flatMap((s) => extractSessionMaterials(s, studentTrack));
  }, [sessions, studentTrack]);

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
      all.push(...extractSessionMaterials(s, studentTrack));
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

  const openViewer = (url: string, title: string, fileName?: string) => {
    setViewer({ url, title, fileName: fileName || title });
  };

  return (
    <div className="min-h-screen bg-[#FFFBEB] text-[#0D1B3E] px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-20 overflow-x-hidden">
      {/* AiYpan Neo-Brutalist Pastel Header Banner */}
      <div className="bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-4 sm:p-6 mb-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]/30">
                <GraduationCap className="w-3.5 h-3.5" />
                Student Curriculum
              </span>
              {meta.language && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/30">
                  <BookOpen className="w-3 h-3" />
                  {meta.language}
                </span>
              )}
              {meta.batchName && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#D1FAE5] text-[#0D1B3E] border border-[#0D1B3E]/30">
                  <Layers className="w-3 h-3" />
                  {meta.batchName}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0D1B3E]">
              {meta.courseName || "Course Curriculum & LSRW"}
            </h1>
            <p className="text-sm text-[#0D1B3E]/75">
              {meta.level ? `(${meta.level})` : ""} — Syllabus, session plans, LSRW practice, and study materials.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#0D1B3E] bg-[#FFFDF5] px-3.5 py-2.5 rounded-xl border-2 border-[#0D1B3E] self-start sm:self-auto shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {sessions.filter((s) => s.isUnlocked).length}/{sessions.length} Unlocked
            </span>
            <span className="text-[#0D1B3E]/30">•</span>
            <span>{unlockedMaterials.length} Files</span>
          </div>
        </div>
      </div>

      {/* 3 Clean Flat Pastel Tabs */}
      <div className="bg-[#FEF9E7] border border-[#0D1B3E]/20 rounded-xl p-1 mb-4 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab("syllabus")}
          className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-2 whitespace-nowrap transition-all ${
            activeTab === "syllabus"
              ? "bg-[#EDE9FE] text-[#0D1B3E] border-2 border-[#0D1B3E]"
              : "text-[#0D1B3E]/70 hover:bg-[#FEF9E7] border-2 border-transparent"
          }`}
        >
          <BookMarked className="w-3.5 h-3.5 shrink-0" />
          <span>Syllabus</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("planner")}
          className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-2 whitespace-nowrap transition-all ${
            activeTab === "planner"
              ? "bg-[#E0F2FE] text-[#0D1B3E] border-2 border-[#0D1B3E]"
              : "text-[#0D1B3E]/70 hover:bg-[#FEF9E7] border-2 border-transparent"
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Planner</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("resources")}
          className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-2 whitespace-nowrap transition-all ${
            activeTab === "resources"
              ? "bg-[#D1FAE5] text-[#0D1B3E] border-2 border-[#0D1B3E]"
              : "text-[#0D1B3E]/70 hover:bg-[#FEF9E7] border-2 border-transparent"
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Materials</span>
        </button>
      </div>

      {/* Loading / Error States */}
      {loading && sessions.length === 0 && (
        <div className="min-h-screen bg-[#FFFBEB] p-4 sm:p-6 space-y-5 animate-pulse rounded-2xl">
          <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
            <div className="h-5 w-48 rounded bg-[#0D1B3E]/10" />
            <div className="h-3.5 w-72 rounded bg-[#FEF3C7]" />
          </div>
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="h-4 w-44 rounded bg-[#0D1B3E]/10" />
                <div className="h-6 w-20 rounded-full bg-[#E0F2FE] blur-[1px]" />
              </div>
              <div className="h-3 w-full rounded bg-[#FEF9E7]" />
              <div className="h-3 w-3/4 rounded bg-[#FEF3C7]" />
            </div>
          ))}
        </div>
      )}

      {error && sessions.length === 0 && !loading && (
        <div className="bg-[#FCE7F3] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-6 flex items-start gap-3 text-[#0D1B3E]">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-700" />
          <div>
            <h3 className="font-bold text-sm">Could not load curriculum sessions</h3>
            <p className="text-xs mt-1 text-[#0D1B3E]/80">{error}</p>
          </div>
        </div>
      )}

      {/* TAB 1: Syllabus (Always Unlocked, No Download) */}
      {activeTab === "syllabus" && (
        <div className="space-y-4">
          {courseSyllabus ? (
            <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl overflow-hidden shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
              <div className="px-4 sm:px-6 py-4 border-b-2 border-[#0D1B3E] bg-[#FEF9E7] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">Course Syllabus</p>
                  <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] truncate mt-0.5">
                    {courseSyllabus.title}
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]/30 shrink-0">
                  View Only
                </span>
              </div>
              <div className="w-full h-[70vh] min-h-[480px] bg-[#FFFBEB]">
                {/\.pdf(\?|#|$)/i.test(courseSyllabus.url) || courseSyllabus.url.startsWith("data:application/pdf") ? (
                  <iframe
                    src={getRestrictedPdfUrl(courseSyllabus.url)}
                    title={courseSyllabus.title}
                    className="w-full h-full border-0"
                    onContextMenu={(e) => e.preventDefault()}
                    allowFullScreen
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-4">
                    <FileText className="w-12 h-12 text-[#0D1B3E]/70" />
                    <div className="space-y-1 max-w-md">
                      <p className="text-sm font-extrabold text-[#0D1B3E]">{courseSyllabus.title}</p>
                      <p className="text-xs text-[#0D1B3E]/70">
                        Open this document in the In-App Document Previewer.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openViewer(courseSyllabus.url, courseSyllabus.title, courseSyllabus.title)}
                      className="min-h-[44px] px-5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-extrabold inline-flex items-center gap-2 shadow-[2px_2px_0px_#0D1B3E]"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Open Document Preview</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-8 text-center text-sm font-medium text-[#0D1B3E]/70">
              No syllabus uploaded yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Session Planner (Always Unlocked, No Download) */}
      {activeTab === "planner" && (
        <div className="space-y-4">
          {masterSessionPlanner ? (
            <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl overflow-hidden shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
              <div className="px-4 sm:px-6 py-4 border-b-2 border-[#0D1B3E] bg-[#FEF9E7] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">Master Session Planner</p>
                  <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] truncate mt-0.5">
                    {masterSessionPlanner.title}
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/30 shrink-0">
                  View Only
                </span>
              </div>
              <div className="w-full h-[70vh] min-h-[480px] bg-[#FFFBEB]">
                {/\.pdf(\?|#|$)/i.test(masterSessionPlanner.url) || masterSessionPlanner.url.startsWith("data:application/pdf") ? (
                  <iframe
                    src={getRestrictedPdfUrl(masterSessionPlanner.url)}
                    title={masterSessionPlanner.title}
                    className="w-full h-full border-0"
                    onContextMenu={(e) => e.preventDefault()}
                    allowFullScreen
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-4">
                    <FileText className="w-12 h-12 text-[#0D1B3E]/70" />
                    <div className="space-y-1 max-w-md">
                      <p className="text-sm font-extrabold text-[#0D1B3E]">{masterSessionPlanner.title}</p>
                      <p className="text-xs text-[#0D1B3E]/70">
                        Open this document in the In-App Document Previewer.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openViewer(masterSessionPlanner.url, masterSessionPlanner.title, masterSessionPlanner.title)}
                      className="min-h-[44px] px-5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-extrabold inline-flex items-center gap-2 shadow-[2px_2px_0px_#0D1B3E]"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Open Document Preview</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-8 text-center text-sm font-medium text-[#0D1B3E]/70">
              No master session planner uploaded yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Other Materials (Unlocked Sessions Only, No Download) */}
      {activeTab === "resources" && unlockedSessions.length === 0 && (
        <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-8 text-center text-sm font-medium text-[#0D1B3E]/70">
          Materials will appear here after your first live class.
        </div>
      )}

      {activeTab === "resources" && unlockedSessions.length > 0 && (
        <div className="space-y-4">
          {/* Session & Keyword Search Filter */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0D1B3E]/50" />
            <input
              type="text"
              value={plannerSearch}
              onChange={(e) => {
                setPlannerSearch(e.target.value);
                if (e.target.value.trim()) setSelectedSessionNum(null);
              }}
              placeholder="Search e.g. Session 1, Session 2, or topic..."
              className="w-full min-h-[44px] rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] py-2.5 pl-10 pr-10 text-sm font-medium text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
            {plannerSearch && (
              <button
                type="button"
                onClick={() => setPlannerSearch("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#0D1B3E]/60 hover:bg-[#FEF3C7] hover:text-[#0D1B3E]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Session Selector */}
          <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <label className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]/70 shrink-0">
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
                className="w-full sm:flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] text-xs sm:text-sm font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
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
              <div className="rounded-2xl border-2 border-dashed border-[#0D1B3E]/40 bg-[#FFFDF5] p-8 text-center text-sm font-medium text-[#0D1B3E]/70">
                No sessions match &ldquo;{plannerSearch}&rdquo;.
              </div>
            )}
            {visibleSessions.map((session) => {
              const isExpanded = session.isUnlocked && !!expandedSessions[session.id];
              const sessionMaterials = session.isUnlocked
                ? extractSessionMaterials(session, studentTrack).filter(
                    (m) => m.kind === "pdf" || m.kind === "pptx"
                  )
                : [];

              return (
                <div
                  key={session.id}
                  className={`bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl overflow-hidden shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] ${
                    session.isUnlocked ? "" : "opacity-75"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSessionExpand(session)}
                    disabled={!session.isUnlocked}
                    className={`w-full min-h-[60px] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-left transition-colors ${
                      session.isUnlocked ? "hover:bg-[#FEF9E7] cursor-pointer" : "cursor-not-allowed bg-[#FEF9E7]/50"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl font-extrabold text-sm flex items-center justify-center shrink-0 border border-[#0D1B3E]/30 ${
                          session.isUnlocked
                            ? "bg-[#FEF3C7] text-[#0D1B3E]"
                            : "bg-[#FEF9E7] text-[#0D1B3E]/40"
                        }`}
                      >
                        {session.sessionNumber}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-[#0D1B3E] truncate">
                          {session.title}
                        </h2>
                        {session.coreConcept && (
                          <p className="text-xs text-[#0D1B3E]/70 truncate mt-0.5">
                            {session.coreConcept}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {sessionMaterials.length > 0 && (
                        <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]/25">
                          {sessionMaterials.length} Docs
                        </span>
                      )}
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5 text-[#0D1B3E]" />
                      ) : (
                        <ChevronDown className="w-5 h-5 text-[#0D1B3E]" />
                      )}
                    </div>
                  </button>

                  {isExpanded && session.isUnlocked && (
                    <div className="px-4 sm:px-6 pb-6 pt-3 border-t-2 border-[#0D1B3E]/15 space-y-5">
                      {/* Session Materials (PDF / PPTX) */}
                      <div>
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]/70 mb-2.5 flex items-center gap-1.5">
                          <Presentation className="w-4 h-4 text-[#0D1B3E]" />
                          Session Materials (PDF / PPTX)
                        </h3>
                        {sessionMaterials.length === 0 ? (
                          <p className="text-xs text-[#0D1B3E]/70 bg-[#FEF9E7] rounded-xl p-3 border border-[#0D1B3E]/15">
                            No PDF or PPTX slides attached to this session yet.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {sessionMaterials.map((mat) => (
                              <div
                                key={mat.id}
                                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FEF9E7] border border-[#0D1B3E]/20"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-[#0D1B3E]/20 ${
                                      mat.kind === "pptx"
                                        ? "bg-[#FEF3C7] text-[#0D1B3E]"
                                        : "bg-[#FCE7F3] text-[#0D1B3E]"
                                    }`}
                                  >
                                    {mat.kind === "pptx" ? (
                                      <Presentation className="w-4 h-4" />
                                    ) : (
                                      <FileText className="w-4 h-4" />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="text-sm font-bold text-[#0D1B3E] truncate">
                                      {mat.title}
                                    </p>
                                    <p className="text-[11px] text-[#0D1B3E]/65 uppercase">
                                      {mat.kind} • {mat.source}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openViewer(mat.url, mat.title, mat.title)}
                                  className="min-h-[44px] px-3.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{getViewButtonLabel(mat.kind)}</span>
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* LSRW Content */}
                      <div>
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]/70 mb-2.5 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-[#0D1B3E]" />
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
                                      className={`w-8 h-8 rounded-lg ${cfg.iconBg} ${cfg.iconText} border border-[#0D1B3E]/20 flex items-center justify-center`}
                                    >
                                      <Icon className="w-4 h-4" />
                                    </span>
                                    <span className="font-extrabold text-sm text-[#0D1B3E]">
                                      {cfg.label}
                                    </span>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold border border-[#0D1B3E]/20 ${cfg.badgeBg} ${cfg.badgeText}`}
                                  >
                                    {items.length} {items.length === 1 ? "item" : "items"}
                                  </span>
                                </div>

                                {items.length === 0 ? (
                                  <p className="text-xs text-[#0D1B3E]/65 italic">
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
                                          className="bg-[#FFFDF5] rounded-xl p-3 border border-[#0D1B3E]/15 space-y-2.5"
                                        >
                                          {item.title && (
                                            <h4 className="text-sm font-bold text-[#0D1B3E]">
                                              {item.title}
                                            </h4>
                                          )}
                                          {(item.instructions || item.description || item.speakingPrompt) && (
                                            <p className="text-xs text-[#0D1B3E]/80 leading-relaxed whitespace-pre-line">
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
                                            <div className="rounded-lg bg-[#E0F2FE]/60 border border-[#0D1B3E]/20 p-2.5 space-y-1.5">
                                              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0D1B3E]">
                                                <Volume2 className="w-3.5 h-3.5 text-[#0D1B3E] shrink-0" />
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
                                              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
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
                                                      className="rounded-lg bg-[#FEF9E7] border border-[#0D1B3E]/20 p-2.5 space-y-2"
                                                    >
                                                      <div className="flex items-start justify-between gap-2">
                                                        <p className="text-xs font-semibold text-[#0D1B3E] leading-snug">
                                                          <span className="font-extrabold text-[#0D1B3E]/65 mr-1">
                                                            Q{qIdx + 1}.
                                                          </span>
                                                          {qText}
                                                        </p>
                                                        <span
                                                          className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#0D1B3E]/25 ${
                                                            isMcq
                                                              ? "bg-[#EDE9FE] text-[#0D1B3E]"
                                                              : "bg-[#FEF3C7] text-[#0D1B3E]"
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
                                                              "bg-[#FFFDF5] border-[#0D1B3E]/25 text-[#0D1B3E] hover:bg-[#FEF3C7]";
                                                            if (hasAnswered) {
                                                              if (isSelected && isCorrectOption) {
                                                                btnStyle =
                                                                  "bg-[#D1FAE5] border-[#0D1B3E] text-[#0D1B3E] font-bold";
                                                              } else if (isSelected && !isCorrectOption) {
                                                                btnStyle =
                                                                  "bg-[#FCE7F3] border-[#0D1B3E] text-[#0D1B3E] font-bold";
                                                              } else if (isCorrectOption) {
                                                                btnStyle =
                                                                  "bg-[#D1FAE5]/70 border-[#0D1B3E]/40 text-[#0D1B3E]";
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
                                                                className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs text-left flex items-center justify-between gap-2 border transition-colors ${btnStyle}`}
                                                              >
                                                                <span className="min-w-0 break-words">
                                                                  <span className="font-bold text-[#0D1B3E]/60 mr-1.5">
                                                                    {String.fromCharCode(65 + optIdx)}.
                                                                  </span>
                                                                  {opt}
                                                                </span>
                                                                {hasAnswered && isCorrectOption && (
                                                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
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
                                                          className="w-full rounded-lg border border-[#0D1B3E]/30 bg-[#FFFDF5] px-2.5 py-2 text-xs text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                                                        />
                                                      )}
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          )}

                                          {/* Attached Document (View Only In-App) */}
                                          {fileUrl && fileKind && fileKind !== "audio" && (
                                            <div className="pt-1 flex flex-wrap gap-2">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openViewer(
                                                    fileUrl,
                                                    item.title || `${cfg.label} Material`,
                                                    item.downloadLabel || item.title
                                                  )
                                                }
                                                className="min-h-[44px] px-3.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-bold inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]"
                                              >
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>{getViewButtonLabel(fileKind)}</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                    <div className="pt-1">
                                      <Link
                                        href="/assignments"
                                        className="inline-flex items-center justify-center gap-1.5 w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold bg-[#F59E0B] text-[#0D1B3E] hover:bg-[#D97706] border-2 border-[#0D1B3E] transition shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]"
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
          <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#0D1B3E]/50 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search unlocked PDFs, PPTX decks, or audio files..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] text-sm font-medium text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {(
                [
                  { key: "all", label: "All Files" },
                  { key: "pdf", label: "PDFs" },
                  { key: "pptx", label: "PPTX Decks" },
                  { key: "docx", label: "Word Docs" },
                  { key: "text", label: "Text / MD" },
                  { key: "audio", label: "Audio" },
                ] as { key: MaterialFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setMaterialFilter(f.key)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-bold whitespace-nowrap border-2 transition-colors ${
                    materialFilter === f.key
                      ? "bg-[#D1FAE5] text-[#0D1B3E] border-[#0D1B3E]"
                      : "bg-[#FEF9E7] text-[#0D1B3E]/70 border-[#0D1B3E]/25 hover:border-[#0D1B3E]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Materials List */}
          {filteredMaterials.length === 0 ? (
            <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-8 text-center text-[#0D1B3E]/70 text-sm font-medium">
              No unlocked materials match your filter.
            </div>
          ) : (
            <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] divide-y-2 divide-[#0D1B3E]/15">
              {filteredMaterials.map((mat) => (
                <div
                  key={mat.id}
                  className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span
                      className={`w-10 h-10 rounded-xl border border-[#0D1B3E]/25 flex items-center justify-center shrink-0 ${
                        mat.kind === "audio"
                          ? "bg-[#E0F2FE] text-[#0D1B3E]"
                          : mat.kind === "pptx"
                          ? "bg-[#FEF3C7] text-[#0D1B3E]"
                          : "bg-[#FCE7F3] text-[#0D1B3E]"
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
                      <p className="text-sm font-extrabold text-[#0D1B3E] truncate">{mat.title}</p>
                      <p className="text-xs text-[#0D1B3E]/70 truncate mt-0.5">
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
                        onClick={() => openViewer(mat.url, mat.title, mat.title)}
                        className="min-h-[44px] px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-bold inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]"
                      >
                        <Eye className="w-4 h-4" />
                        <span>{getViewButtonLabel(mat.kind)}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* In-App Document Preview Modal */}
      <InAppDocumentPreviewModal
        isOpen={Boolean(viewer)}
        onClose={() => setViewer(null)}
        fileUrl={viewer?.url || null}
        fileName={viewer?.fileName}
        title={viewer?.title}
      />
    </div>
  );
}
