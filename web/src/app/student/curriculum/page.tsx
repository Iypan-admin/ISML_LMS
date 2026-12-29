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
type MaterialFilter = "all" | "listening" | "reading" | "writing" | "speaking" | "notes";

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
  correctIndex?: number;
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
  assessmentQuestions?: LsrwQuestion[];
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
  const blockType = (block.type || "").trim().toLowerCase();
  if (title === "tutor deck" || title.includes("tutor deck") || blockType === "tutor_deck") {
    return false;
  }
  if (track === "WEEKDAY" && (title === "weekend student pdf" || title.includes("weekend student"))) {
    return false;
  }
  if (track === "WEEKEND" && (title === "weekday student pdf" || title.includes("weekday student"))) {
    return false;
  }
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
  isActivityOnly?: boolean;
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
    case "pptx":
    case "docx":
    case "text":
      return "View Material";
    case "pdf":
      return "View Notes";
    default:
      return "View Material";
  }
}

function formatStudentMaterialTitle(title: string): string {
  const trimmed = title.trim();
  if (/^(weekday|weekend)\s+student\s+pdf$/i.test(trimmed)) {
    return "Session Study Notes";
  }
  return trimmed;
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

    const rowUnlocked =
      (typeof row.isUnlocked === "boolean" && row.isUnlocked) ||
      sessionNumber <= unlockedUpTo ||
      sessionNumber === 1;

    const rowAssessmentQuestions = parseLsrwQuestions(
      row.assessmentQuestions as LsrwSkillContent["questions"]
    );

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
      assessmentQuestions: rowAssessmentQuestions,
      isUnlocked: rowUnlocked,
      lsrw: (row.lsrw && typeof row.lsrw === "object" ? row.lsrw : {}) as Partial<Record<LsrwKey, LsrwSkillContent[]>>,
    };

    if (existing) {
      session.isUnlocked = existing.isUnlocked || rowUnlocked;
      if (rowAssessmentQuestions.length > 0) {
        session.assessmentQuestions = [
          ...(session.assessmentQuestions || []),
          ...rowAssessmentQuestions,
        ];
      }
    }

    const skillType = typeof row.skillType === "string" ? row.skillType.toUpperCase() : "";
    const fileUrl = typeof row.fileUrl === "string" && row.fileUrl.trim() ? row.fileUrl.trim() : undefined;
    const contentStr = typeof row.content === "string" && row.content.trim() ? row.content.trim() : undefined;

    if (skillType === "LISTENING" || skillType === "READING" || skillType === "WRITING" || skillType === "SPEAKING") {
      const key = skillType.toLowerCase() as LsrwKey;
      const list = session.lsrw[key] ?? [];
      let lsrwText = contentStr;
      let lsrwQuestions = parseLsrwQuestions(row.questions as LsrwSkillContent["questions"]);
      let lsrwRefAudio =
        typeof row.referenceAudioUrl === "string" && row.referenceAudioUrl.trim()
          ? row.referenceAudioUrl.trim()
          : undefined;

      if (contentStr && contentStr.trim().startsWith("{")) {
        try {
          const parsed = JSON.parse(contentStr.trim()) as Record<string, unknown>;
          if (
            parsed &&
            typeof parsed === "object" &&
            ("questions" in parsed || "referenceAudioUrl" in parsed || "text" in parsed)
          ) {
            lsrwText = typeof parsed.text === "string" ? parsed.text : undefined;
            if (Array.isArray(parsed.questions)) {
              lsrwQuestions = parsed.questions as LsrwQuestion[];
            }
            if (typeof parsed.referenceAudioUrl === "string" && parsed.referenceAudioUrl.trim()) {
              lsrwRefAudio = parsed.referenceAudioUrl.trim();
            }
          }
        } catch {
          // Keep plain string content
        }
      }

      list.push({
        title,
        instructions: lsrwText,
        contentHtml: lsrwText,
        mediaUrl: fileUrl,
        downloadUrl: fileUrl,
        assignmentLink: typeof row.assignmentLink === "string" ? row.assignmentLink : undefined,
        speakingPrompt: typeof row.speakingPrompt === "string" ? row.speakingPrompt : undefined,
        referenceAudioUrl: lsrwRefAudio,
        questions: lsrwQuestions,
      });
      session.lsrw[key] = list;
    } else if (skillType === "CONCEPT" || fileUrl) {
      let parsedBlocks = false;
      if (contentStr) {
        try {
          const cleanJsonStr = contentStr.replace(/^<!--ISML_BLOCKS_V\d+-->\s*/i, "").trim();
          const parsed = JSON.parse(cleanJsonStr) as unknown;
          const blockList = Array.isArray(parsed)
            ? parsed
            : parsed && typeof parsed === "object" && Array.isArray((parsed as { blocks?: unknown[] }).blocks)
              ? (parsed as { blocks: unknown[] }).blocks
              : null;
          if (blockList && blockList.length > 0) {
            parsedBlocks = true;
            for (const rawBlock of blockList) {
              if (!rawBlock || typeof rawBlock !== "object") continue;
              const b = rawBlock as Record<string, unknown>;
              const bUrl =
                (typeof b.fileUrl === "string" && b.fileUrl.trim()) ||
                (typeof b.mediaUrl === "string" && b.mediaUrl.trim()) ||
                (typeof b.url === "string" && b.url.trim()) ||
                undefined;
              const bTitle =
                (typeof b.title === "string" && b.title.trim()) ||
                (typeof b.fileName === "string" && b.fileName.trim()) ||
                title;
              const bContent = typeof b.content === "string" ? b.content : undefined;
              const bLocalKey = typeof b.localKey === "string" ? b.localKey : undefined;
              if (bUrl || bContent) {
                session.conceptBlocks.push({
                  id: bLocalKey || (typeof row.id === "string" ? row.id : undefined),
                  type: bLocalKey,
                  title: bTitle,
                  contentHtml: bContent,
                  mediaUrl: bUrl,
                  downloadUrl: bUrl,
                  downloadLabel: typeof b.fileName === "string" ? b.fileName : undefined,
                });
              }
            }
          }
        } catch {
          // Not JSON; fall through to plain contentHtml handling
        }
      }
      if (!parsedBlocks) {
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
      const weekendUrl =
        typeof row.weekendStudentResourceUrl === "string" && row.weekendStudentResourceUrl.trim()
          ? row.weekendStudentResourceUrl.trim()
          : undefined;
      if (weekendUrl && weekendUrl !== fileUrl) {
        session.conceptBlocks.push({
          id: typeof row.id === "string" ? `${row.id}-weekend` : undefined,
          title:
            typeof row.weekendStudentResourceName === "string" && row.weekendStudentResourceName.trim()
              ? row.weekendStudentResourceName.trim()
              : "Weekend Student PDF",
          mediaUrl: weekendUrl,
          downloadUrl: weekendUrl,
        });
      }
    }

    bySessionNum.set(sessionNumber, session);
  }

  return Array.from(bySessionNum.values())
    .map((s) => ({
      ...s,
      isUnlocked: s.isUnlocked || s.sessionNumber <= unlockedUpTo || s.sessionNumber === 1,
    }))
    .sort((a, b) => a.sessionNumber - b.sessionNumber);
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
    const beforeCount = items.length;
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
      pushIfValid(
        item.referenceAudioUrl,
        `${item.title || cfg.label} (Reference Audio)`,
        cfg.label,
        "audio/mpeg"
      );
    }
    const addedFiles = items.length > beforeCount;
    const hasQuestionsOrPrompt = list.some(
      (item) =>
        (item.questions && item.questions.length > 0) ||
        Boolean(
          item.speakingPrompt?.trim() ||
            item.contentHtml?.trim()
        )
    );
    if (!addedFiles && hasQuestionsOrPrompt) {
      items.push({
        id: `${session.id}-${cfg.key}-activity`,
        sessionNumber: session.sessionNumber,
        sessionTitle: session.title,
        title: `${cfg.label} Practice`,
        source: cfg.label,
        url: "",
        kind: "text",
        isActivityOnly: true,
      });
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
  const [selectedModule, setSelectedModule] = useState<number | null>(1);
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
          setSelectedModule(Math.min(10, Math.max(1, Math.ceil(firstUnlocked.sessionNumber / 8))));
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
    const sUrl = meta.syllabusUrl || (meta as any).syllabusPdfUrl;
    if (sUrl) {
      return {
        title: meta.syllabusTitle || (meta as any).syllabusPdfName || "Master Course Syllabus",
        url: sUrl,
      };
    }
    const found = allSessionMaterials.find((m) => /syllabus/i.test(m.title));
    return found ? { title: found.title, url: found.url } : null;
  }, [meta, allSessionMaterials]);

  const masterSessionPlanner = useMemo(() => {
    const studentPlanner = allSessionMaterials.find(
      (m) => /student session planner/i.test(m.title) && !/tutor session planner/i.test(m.title)
    );
    if (studentPlanner) {
      return { title: studentPlanner.title, url: studentPlanner.url };
    }
    const pUrl = (meta as any).masterPlannerUrl;
    const pName = (meta as any).masterPlannerName || "Student Session Planner";
    if (pUrl && !/tutor session planner/i.test(pName)) {
      return { title: pName, url: pUrl };
    }
    const legacyPlanner = allSessionMaterials.find(
      (m) => /master session planner/i.test(m.title) && !/tutor session planner/i.test(m.title)
    );
    return legacyPlanner ? { title: legacyPlanner.title, url: legacyPlanner.url } : null;
  }, [meta, allSessionMaterials]);

  const isSessionUnlocked = (session: CurriculumSession) =>
    session.isUnlocked || session.sessionNumber <= unlockedSessionNumber || session.sessionNumber === 1;

  // Only unlocked sessions contribute to Materials
  const unlockedMaterials = useMemo(() => {
    const all: MaterialItem[] = [];
    for (const s of sessions) {
      if (!(s.isUnlocked || s.sessionNumber <= unlockedSessionNumber || s.sessionNumber === 1)) continue;
      all.push(...extractSessionMaterials(s, studentTrack));
    }
    return all;
  }, [sessions, studentTrack, unlockedSessionNumber]);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unlockedMaterials.filter((m) => {
      if (m.kind === "audio") return false;
      if (selectedModule !== null) {
        const start = (selectedModule - 1) * 8 + 1;
        const end = selectedModule * 8;
        if (m.sessionNumber < start || m.sessionNumber > end) return false;
      }
      if (selectedSessionNum !== null && m.sessionNumber !== selectedSessionNum) return false;
      if (materialFilter !== "all") {
        const src = m.source.toLowerCase();
        if (materialFilter === "notes") {
          if (src === "listening" || src === "reading" || src === "writing" || src === "speaking") return false;
        } else if (src !== materialFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.sessionTitle.toLowerCase().includes(q) ||
        `session ${m.sessionNumber}`.includes(q) ||
        m.source.toLowerCase().includes(q)
      );
    });
  }, [unlockedMaterials, selectedModule, selectedSessionNum, materialFilter, searchQuery]);

  const unlockedSessions = useMemo(
    () =>
      sessions.filter(
        (s) => s.isUnlocked || s.sessionNumber <= unlockedSessionNumber || s.sessionNumber === 1
      ),
    [sessions, unlockedSessionNumber]
  );

  const visibleSessions = useMemo(() => {
    const q = plannerSearch.trim().toLowerCase();
    let list = sessions;
    if (selectedModule !== null) {
      const start = (selectedModule - 1) * 8 + 1;
      const end = selectedModule * 8;
      list = list.filter((s) => s.sessionNumber >= start && s.sessionNumber <= end);
    }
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
  }, [sessions, selectedModule, selectedSessionNum, plannerSearch]);

  const moduleSessionsForSelector = useMemo(() => {
    if (selectedModule === null) return [];
    const start = (selectedModule - 1) * 8 + 1;
    return Array.from({ length: 8 }, (_, idx) => {
      const sessionNumber = start + idx;
      const match = sessions.find((s) => s.sessionNumber === sessionNumber);
      return {
        slotIndex: idx + 1,
        sessionNumber,
        session: match,
        unlocked: match ? isSessionUnlocked(match) : sessionNumber <= unlockedSessionNumber || sessionNumber === 1,
      };
    });
  }, [selectedModule, sessions, unlockedSessionNumber]);

  const toggleSessionExpand = (session: CurriculumSession) => {
    if (!isSessionUnlocked(session)) return;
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
              {unlockedSessions.length}/{sessions.length} Unlocked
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

      {/* TAB 2: Session Planner (Master Session Planner Only) */}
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
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openViewer(masterSessionPlanner.url, masterSessionPlanner.title, masterSessionPlanner.title)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/30">
                    View Only
                  </span>
                </div>
              </div>
              <div className="w-full h-[55vh] min-h-[360px] bg-[#FFFBEB]">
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

      {/* TAB 3: Materials (10 Modules M1-M10 × 8 Sessions S1-S8, Unlocked Sessions Only) */}
      {activeTab === "resources" && (
        <div className="space-y-4">
          {/* 10 Modules (M1–M10) × 8 Sessions (S1–S8) Filter */}
          <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-3 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                Filter by Module (M1–M10) &amp; Session (S1–S8)
              </span>
              <span className="text-xs font-bold text-[#0D1B3E]/70">
                {filteredMaterials.length} {filteredMaterials.length === 1 ? "file" : "files"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedModule(null);
                  setSelectedSessionNum(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border-2 border-[#0D1B3E] cursor-pointer transition-colors ${
                  selectedModule === null ? "bg-[#0D1B3E] text-[#FEF3C7]" : "bg-[#FFFBEB] text-[#0D1B3E] hover:bg-[#FEF3C7]"
                }`}
              >
                All Modules
              </button>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setSelectedModule(m);
                    setSelectedSessionNum(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border-2 border-[#0D1B3E] cursor-pointer transition-colors ${
                    selectedModule === m
                      ? "bg-[#D1FAE5] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]"
                      : "bg-[#FFFBEB] text-[#0D1B3E] hover:bg-[#FEF3C7]"
                  }`}
                >
                  M{m}
                </button>
              ))}
            </div>

            {selectedModule !== null && (
              <div className="pt-2 border-t border-[#0D1B3E]/15 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedSessionNum(null)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border border-[#0D1B3E] cursor-pointer ${
                    selectedSessionNum === null
                      ? "bg-[#0D1B3E] text-[#FEF3C7]"
                      : "bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7]"
                  }`}
                >
                  All S1–S8
                </button>
                {moduleSessionsForSelector.map((slot) => (
                  <button
                    key={slot.sessionNumber}
                    type="button"
                    onClick={() => setSelectedSessionNum(slot.sessionNumber)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border border-[#0D1B3E] cursor-pointer inline-flex items-center gap-1 ${
                      selectedSessionNum === slot.sessionNumber
                        ? "bg-[#F59E0B] text-[#0D1B3E] ring-2 ring-[#0D1B3E]"
                        : slot.unlocked
                        ? "bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]"
                        : "bg-[#FEF9E7]/60 text-[#0D1B3E]/50"
                    }`}
                  >
                    <span>S{slot.slotIndex}</span>
                    {!slot.unlocked && <Lock className="w-3 h-3 opacity-60" />}
                  </button>
                ))}
              </div>
            )}
          </div>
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

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {(
                [
                  { key: "all", label: "All" },
                  { key: "listening", label: "Listening" },
                  { key: "reading", label: "Reading" },
                  { key: "writing", label: "Writing" },
                  { key: "speaking", label: "Speaking" },
                  { key: "notes", label: "Notes / PDFs" },
                ] as { key: MaterialFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setMaterialFilter(f.key)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-extrabold whitespace-nowrap border-2 transition-all cursor-pointer ${
                    materialFilter === f.key
                      ? "bg-[#0D1B3E] text-[#FEF3C7] border-[#0D1B3E] shadow-[2px_2px_0px_#F59E0B]"
                      : "bg-[#FEF9E7] text-[#0D1B3E]/75 border-[#0D1B3E]/25 hover:border-[#0D1B3E] hover:text-[#0D1B3E]"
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
            (() => {
              const grouped = new Map<string, { sessionNumber: number; sessionTitle: string; source: string; items: MaterialItem[] }>();
              for (const mat of filteredMaterials) {
                const key = `${mat.sessionNumber}::${mat.source}`;
                if (!grouped.has(key)) {
                  grouped.set(key, {
                    sessionNumber: mat.sessionNumber,
                    sessionTitle: mat.sessionTitle,
                    source: mat.source,
                    items: [],
                  });
                }
                grouped.get(key)!.items.push(mat);
              }
              const groups = Array.from(grouped.values());

              const getSkillBadge = (source: string) => {
                const lower = source.toLowerCase();
                const cfg = LSRW_CONFIG.find((c) => c.key === lower);
                if (cfg) {
                  const Icon = cfg.icon;
                  const getLsrwQuestionCount = (sessionNumber: number, source: string): number => {
                const lower = source.toLowerCase();
                if (lower !== "listening" && lower !== "reading" && lower !== "writing" && lower !== "speaking") {
                  return 0;
                }
                const sess = unlockedSessions.find((s) => s.sessionNumber === sessionNumber);
                if (!sess?.lsrw) return 0;
                const list = sess.lsrw[lower as LsrwKey] || [];
                return list.reduce((sum, item) => sum + (item.questions?.length || 0), 0);
              };

              return (
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black border border-[#0D1B3E]/30 ${cfg.badgeBg} ${cfg.badgeText}`}>
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{cfg.label}</span>
                    </span>
                  );
                }
                const getLsrwQuestionCount = (sessionNumber: number, source: string): number => {
                const lower = source.toLowerCase();
                if (lower !== "listening" && lower !== "reading" && lower !== "writing" && lower !== "speaking") {
                  return 0;
                }
                const sess = unlockedSessions.find((s) => s.sessionNumber === sessionNumber);
                if (!sess?.lsrw) return 0;
                const list = sess.lsrw[lower as LsrwKey] || [];
                return list.reduce((sum, item) => sum + (item.questions?.length || 0), 0);
              };

              return (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black border border-[#0D1B3E]/30 bg-[#FEF9E7] text-[#0D1B3E]">
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>{source === "Session" || source === "Concept" ? "Notes / PDF" : source}</span>
                  </span>
                );
              };

              const getLsrwQuestionCount = (sessionNumber: number, source: string): number => {
                const lower = source.toLowerCase();
                if (lower !== "listening" && lower !== "reading" && lower !== "writing" && lower !== "speaking") {
                  return 0;
                }
                const sess = unlockedSessions.find((s) => s.sessionNumber === sessionNumber);
                if (!sess?.lsrw) return 0;
                const list = sess.lsrw[lower as LsrwKey] || [];
                return list.reduce((sum, item) => sum + (item.questions?.length || 0), 0);
              };

              return (
                <>
                  {/* Desktop Table (md+) */}
                  <div className="hidden md:block bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#FEF9E7] border-b-2 border-[#0D1B3E] text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]">
                            <th className="py-3 px-4">Session</th>
                            <th className="py-3 px-4">LSRW Skill</th>
                            <th className="py-3 px-4">Materials / Audio</th>
                            <th className="py-3 px-4 text-right">Practice</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#0D1B3E]/15 text-xs">
                          {groups.map((grp) => {
                            const questionCount = getLsrwQuestionCount(grp.sessionNumber, grp.source);
                            return (
                            <tr key={`${grp.sessionNumber}::${grp.source}`} className="hover:bg-[#FEF9E7]/80 transition-colors">
                              <td className="py-3 px-4 whitespace-nowrap align-top">
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-black bg-[#0D1B3E] text-[#FEF3C7]">
                                  S{String(grp.sessionNumber).padStart(2, "0")}
                                </span>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap align-top">
                                <div className="flex flex-col items-start gap-1.5">
                                  {getSkillBadge(grp.source)}
                                  {questionCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]/40">
                                      <Sparkles className="w-3 h-3 text-[#D97706]" />
                                      {questionCount} {questionCount === 1 ? "Question" : "Questions"}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex flex-col gap-2">
                                  {grp.items.map((mat, idx) => (
                                    <div key={mat.id} className="flex flex-wrap items-center gap-2">
                                      {mat.isActivityOnly ? (
                                        <span className="text-xs font-semibold text-[#0D1B3E]/65 italic">
                                          Interactive Questions • Practice in Assessment
                                        </span>
                                      ) : mat.kind === "audio" ? (
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="text-[11px] font-bold text-[#0D1B3E]/70">
                                            #{idx + 1}
                                          </span>
                                          <audio
                                            controls
                                            controlsList="nodownload"
                                            onContextMenu={(e) => e.preventDefault()}
                                            preload="metadata"
                                            src={mat.url}
                                            className="h-8 w-56 lg:w-64"
                                          />
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => openViewer(mat.url, mat.title, mat.title)}
                                          className="min-h-[34px] px-3 py-1 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer"
                                        >
                                          <Eye className="w-3.5 h-3.5 shrink-0" />
                                          <span className="truncate max-w-[260px] lg:max-w-[360px]">
                                            {mat.title || getViewButtonLabel(mat.kind)}
                                          </span>
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap align-top">
                                <Link
                                  href="/assignments"
                                  className="min-h-[34px] px-3.5 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#d97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black inline-flex items-center gap-1 transition-all"
                                >
                                  <span>{questionCount > 0 ? "Go to Assessment →" : "Practice →"}</span>
                                </Link>
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Stacked Cards (< md) */}
                  <div className="md:hidden space-y-3">
                    {groups.map((grp) => {
                      const questionCount = getLsrwQuestionCount(grp.sessionNumber, grp.source);
                      return (
                      <div
                        key={`mobile-${grp.sessionNumber}::${grp.source}`}
                        className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[3px_3px_0px_#0D1B3E] p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-black bg-[#0D1B3E] text-[#FEF3C7]">
                              S{String(grp.sessionNumber).padStart(2, "0")}
                            </span>
                            {getSkillBadge(grp.source)}
                            {questionCount > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]/40">
                                <Sparkles className="w-3 h-3 text-[#D97706]" />
                                {questionCount} {questionCount === 1 ? "Question" : "Questions"}
                              </span>
                            )}
                          </div>
                          <Link
                            href="/assignments"
                            className="min-h-[32px] px-3 py-1 rounded-xl bg-[#F59E0B] hover:bg-[#d97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-black inline-flex items-center gap-1 shrink-0"
                          >
                            <span>{questionCount > 0 ? "Go to Assessment →" : "Practice →"}</span>
                          </Link>
                        </div>

                        <div className="flex flex-col gap-2">
                          {grp.items.map((mat, idx) => (
                            <div key={mat.id} className="w-full">
                              {mat.kind === "audio" ? (
                                <div className="flex items-center gap-2 w-full">
                                  <span className="text-[11px] font-bold text-[#0D1B3E]/70 shrink-0">
                                    #{idx + 1}
                                  </span>
                                  <audio
                                    controls
                                    controlsList="nodownload"
                                    onContextMenu={(e) => e.preventDefault()}
                                    preload="metadata"
                                    src={mat.url}
                                    className="h-9 w-full"
                                  />
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openViewer(mat.url, mat.title, mat.title)}
                                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {mat.title || getViewButtonLabel(mat.kind)}
                                  </span>
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                </>
              );
            })()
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
