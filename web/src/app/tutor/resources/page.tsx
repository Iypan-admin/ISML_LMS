"use client";

import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  BookOpen,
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
  Download,
  Presentation,
  Search,
  CheckCircle2,
  Volume2,
  Users,
  Globe,
  Clock,
} from "lucide-react";
import InAppDocumentPreviewModal from "@/components/common/InAppDocumentPreviewModal";

type LsrwKey = "listening" | "speaking" | "reading" | "writing";
type TutorTab = "planner" | "syllabus" | "materials";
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
  batchScheduleType?: "WEEKDAY" | "WEEKEND";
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
  data?: unknown[];
  unlockedSessionNumber?: number;
  meta?: CurriculumMeta;
}

interface MaterialItem {
  id: string;
  sessionNumber: number;
  sessionTitle: string;
  batchScheduleType?: "WEEKDAY" | "WEEKEND";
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

interface BatchStudentItem {
  id: string;
  name: string;
  email?: string;
  rollNo?: string;
}

interface BatchInfo {
  id: string;
  name: string;
  courseName: string;
  language?: string;
  level?: string;
  scheduleType: "WEEKDAY" | "WEEKEND";
  studentsCount: number;
  students: BatchStudentItem[];
}

const BATCHES_CACHE_KEY = "isml_tutor_batches_cache";

const CACHE_KEY = "isml_tutor_resources_cache";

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

function normalizeSessions(raw: unknown[]): CurriculumSession[] {
  const bySessionNum = new Map<string, CurriculumSession>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const sessionNumber = Number(row.sessionNumber);
    if (!Number.isFinite(sessionNumber)) continue;

    const track: "WEEKDAY" | "WEEKEND" =
      String(row.batchScheduleType || "WEEKDAY").toUpperCase() === "WEEKEND" ? "WEEKEND" : "WEEKDAY";
    const sessionKey = `${track}::${sessionNumber}`;

    const existing = bySessionNum.get(sessionKey);
    const title =
      (typeof row.title === "string" && row.title) ||
      (typeof row.sessionTitle === "string" && row.sessionTitle) ||
      `Session ${sessionNumber}`;

    const session: CurriculumSession = existing ?? {
      id: typeof row.id === "string" ? row.id : `session-${sessionNumber}`,
      sessionNumber,
      batchScheduleType: track,
      title,
      coreConcept: typeof row.coreConcept === "string" ? row.coreConcept : undefined,
      subTopics: row.subTopics,
      content: row.content,
      grammarRules: typeof row.grammarRules === "string" ? row.grammarRules : undefined,
      vocabulary: typeof row.vocabulary === "string" ? row.vocabulary : undefined,
      practiceQuestions: typeof row.practiceQuestions === "string" ? row.practiceQuestions : undefined,
      contentHtml: typeof row.contentHtml === "string" ? row.contentHtml : undefined,
      mediaUrl: typeof row.mediaUrl === "string" ? row.mediaUrl : undefined,
      mediaType: typeof row.mediaType === "string" ? row.mediaType : undefined,
      downloadUrl: typeof row.downloadUrl === "string" ? row.downloadUrl : undefined,
      downloadLabel: typeof row.downloadLabel === "string" ? row.downloadLabel : undefined,
      conceptBlocks: Array.isArray(row.conceptBlocks) ? (row.conceptBlocks as ConceptBlock[]) : [],
      isUnlocked: true,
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
              const bUrl = typeof b.fileUrl === "string" ? b.fileUrl : undefined;
              const bTitle =
                (typeof b.fileName === "string" && b.fileName.trim()) ||
                (typeof b.title === "string" && b.title.trim()) ||
                title;
              const bContent = typeof b.content === "string" ? b.content : undefined;
              if (bUrl || bContent) {
                session.conceptBlocks.push({
                  id: typeof b.localKey === "string" ? b.localKey : typeof row.id === "string" ? row.id : undefined,
                  title: bTitle,
                  contentHtml: bContent,
                  mediaUrl: bUrl,
                  downloadUrl: bUrl,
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
    }

    bySessionNum.set(sessionKey, session);
  }

  return Array.from(bySessionNum.values()).sort((a, b) => a.sessionNumber - b.sessionNumber);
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
      batchScheduleType: session.batchScheduleType,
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

export default function TutorResourcesPage() {
  const [sessions, setSessions] = useState<CurriculumSession[]>([]);
  const [meta, setMeta] = useState<CurriculumMeta>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TutorTab>("planner");
  const [selectedSessionNum, setSelectedSessionNum] = useState<number | null>(null);
  const [selectedTrack, setSelectedTrack] = useState<"ALL" | "WEEKDAY" | "WEEKEND">("ALL");
  const [selectedModule, setSelectedModule] = useState<number | null>(null);
  const [expandedSessions, setExpandedSessions] = useState<Record<string, boolean>>({});
  const [materialFilter, setMaterialFilter] = useState<MaterialFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [plannerSearch, setPlannerSearch] = useState<string>("");
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [batches, setBatches] = useState<BatchInfo[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [showEnrolledStudents, setShowEnrolledStudents] = useState<boolean>(true);

  // 1. 0ms Synchronous Cache Hydration
  useLayoutEffect(() => {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY) || localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed: CachedPayload = JSON.parse(raw);
        if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
          const normalized = normalizeSessions(parsed.sessions);
          setSessions(normalized);
          if (parsed.meta) setMeta(parsed.meta);
          setSelectedSessionNum(normalized[0].sessionNumber);
          setExpandedSessions({ [normalized[0].id]: true });
          setLoading(false);
        }
      }
      const rawBatches = sessionStorage.getItem(BATCHES_CACHE_KEY) || localStorage.getItem(BATCHES_CACHE_KEY);
      if (rawBatches) {
        const parsedBatches = JSON.parse(rawBatches);
        if (Array.isArray(parsedBatches) && parsedBatches.length > 0) {
          setBatches(parsedBatches);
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

        const rawSessions = Array.isArray(data.sessions)
          ? data.sessions
          : Array.isArray(data.data)
            ? data.data
            : [];
        const normalized = normalizeSessions(rawSessions);
        setSessions(normalized);
        if (data.meta) setMeta(data.meta);
        setError(null);

        if (normalized.length > 0) {
          setSelectedSessionNum((prev) => prev ?? normalized[0].sessionNumber);
          setExpandedSessions((prev) =>
            Object.keys(prev).length === 0 ? { [normalized[0].id]: true } : prev
          );
        }

        try {
          const stripHugeData = (val: unknown): unknown => {
            if (typeof val === "string") {
              return val.startsWith("data:") && val.length > 100000 ? "" : val;
            }
            if (Array.isArray(val)) return val.map(stripHugeData);
            if (val && typeof val === "object") {
              const out: Record<string, unknown> = {};
              for (const k of Object.keys(val as Record<string, unknown>)) {
                out[k] = stripHugeData((val as Record<string, unknown>)[k]);
              }
              return out;
            }
            return val;
          };
          const serialized = JSON.stringify({
            sessions: stripHugeData(normalized),
            meta: data.meta || {},
          });
          sessionStorage.setItem(CACHE_KEY, serialized);
          localStorage.setItem(CACHE_KEY, serialized);
        } catch {
          // Ignore storage quota errors
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load teaching resources.");
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchSessions();

    async function fetchBatches() {
      try {
        const res = await fetch("/api/portals/batches", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (!active) return;
        const rawList: unknown[] = Array.isArray(json)
          ? json
          : Array.isArray(json?.batches)
            ? json.batches
            : Array.isArray(json?.data)
              ? json.data
              : [];
        const normalizedBatches: BatchInfo[] = rawList.map((item: unknown, idx: number) => {
          const b = (item || {}) as Record<string, unknown>;
          const rawSched = String(b.scheduleType || b.batchScheduleType || b.schedule || "").toUpperCase();
          const scheduleType: "WEEKDAY" | "WEEKEND" =
            rawSched.includes("WEEKEND") || rawSched.includes("SAT") || rawSched.includes("SUN")
              ? "WEEKEND"
              : "WEEKDAY";
          const rawStudents = Array.isArray(b.students) ? b.students : [];
          const students: BatchStudentItem[] = rawStudents.map((st: unknown, sIdx: number) => {
            const s = (st || {}) as Record<string, unknown>;
            return {
              id: String(s.id || s.studentId || `${idx}-${sIdx}`),
              name: String(s.name || s.fullName || s.studentName || "Student"),
              email: s.email ? String(s.email) : undefined,
              rollNo: s.rollNo ? String(s.rollNo) : undefined,
            };
          });
          const countObj = (b._count || {}) as Record<string, unknown>;
          const studentsCount =
            typeof b.studentsCount === "number"
              ? b.studentsCount
              : typeof countObj.students === "number"
                ? countObj.students
                : students.length;
          const courseLabel = String(
            b.courseName ||
              (b.language && b.level ? `${b.language} ${b.level}` : "") ||
              b.language ||
              "Assigned Course"
          ).trim();
          return {
            id: String(b.id || b.batchId || `batch-${idx}`),
            name: String(b.batchName || b.name || `Batch ${idx + 1}`),
            courseName: courseLabel,
            language: b.language ? String(b.language) : undefined,
            level: b.level ? String(b.level) : undefined,
            scheduleType,
            studentsCount,
            students,
          };
        });
        setBatches(normalizedBatches);
        try {
          const serialized = JSON.stringify(normalizedBatches);
          sessionStorage.setItem(BATCHES_CACHE_KEY, serialized);
          localStorage.setItem(BATCHES_CACHE_KEY, serialized);
        } catch {
          // Ignore storage quota errors
        }
      } catch {
        // Non-blocking: curriculum sessions still work if batches fail
      }
    }
    fetchBatches();

    return () => {
      active = false;
    };
  }, []);

  const allMaterials = useMemo(() => {
    const trackSessions =
      selectedTrack === "ALL"
        ? sessions
        : sessions.filter((s) => (s.batchScheduleType || "WEEKDAY").toUpperCase() === selectedTrack);
    return trackSessions.flatMap((s) => extractSessionMaterials(s));
  }, [sessions, selectedTrack]);

  const courseSyllabus = useMemo(() => {
    if (meta.syllabusUrl) {
      return {
        title: meta.syllabusTitle || "Master Course Syllabus",
        url: meta.syllabusUrl,
      };
    }
    const found = allMaterials.find((m) => /syllabus/i.test(m.title));
    return found ? { title: found.title, url: found.url } : null;
  }, [meta.syllabusUrl, meta.syllabusTitle, allMaterials]);

  const masterSessionPlanner = useMemo(() => {
    const tutorPlanner = allMaterials.find(
      (m) => /tutor session planner/i.test(m.title) && !/student session planner/i.test(m.title)
    );
    if (tutorPlanner) {
      return { title: tutorPlanner.title, url: tutorPlanner.url };
    }
    const legacyPlanner = allMaterials.find(
      (m) => /master session planner/i.test(m.title) && !/student session planner/i.test(m.title)
    );
    return legacyPlanner ? { title: legacyPlanner.title, url: legacyPlanner.url } : null;
  }, [allMaterials]);

  const filteredMaterials = useMemo(() => {
    return allMaterials.filter((m) => {
      if (materialFilter !== "all" && m.kind !== materialFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          m.title.toLowerCase().includes(q) ||
          m.sessionTitle.toLowerCase().includes(q) ||
          m.source.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allMaterials, materialFilter, searchQuery]);

  const visibleSessions = useMemo(() => {
    const trackSessions =
      selectedTrack === "ALL"
        ? sessions
        : sessions.filter((s) => (s.batchScheduleType || "WEEKDAY").toUpperCase() === selectedTrack);

    const q = plannerSearch.trim().toLowerCase();
    if (q) {
      const sessionNumMatch = q.match(/^(?:session\s+|s)(\d+)$/i);
      if (sessionNumMatch) {
        const targetNum = Number(sessionNumMatch[1]);
        return trackSessions.filter((s) => s.sessionNumber === targetNum);
      }

      return trackSessions.filter((s) => {
        const texts = [
          `session ${s.sessionNumber}`,
          `s${s.sessionNumber}`,
          s.title,
          s.coreConcept ?? "",
          (s as { description?: string }).description ?? "",
          s.downloadLabel ?? "",
        ];
        if (texts.some((t) => t && t.toLowerCase().includes(q))) return true;

        for (const block of s.conceptBlocks ?? []) {
          if (block.title?.toLowerCase().includes(q)) return true;
          if (block.downloadLabel?.toLowerCase().includes(q)) return true;
        }

        if (s.lsrw) {
          for (const items of Object.values(s.lsrw)) {
            if (!Array.isArray(items)) continue;
            for (const item of items) {
              if (item.title?.toLowerCase().includes(q)) return true;
              if (item.description?.toLowerCase().includes(q)) return true;
              if (item.downloadLabel?.toLowerCase().includes(q)) return true;
            }
          }
        }

        return false;
      });
    }

    let base = trackSessions;
    if (selectedModule !== null) {
      const start = (selectedModule - 1) * 8 + 1;
      const end = selectedModule * 8;
      base = base.filter((s) => s.sessionNumber >= start && s.sessionNumber <= end);
    }
    if (selectedSessionNum === null) return base;
    return base.filter((s) => s.sessionNumber === selectedSessionNum);
  }, [sessions, selectedSessionNum, plannerSearch, selectedTrack, selectedModule]);

  const toggleSessionExpand = (id: string) => {
    setExpandedSessions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const assignedLanguage = useMemo(() => {
    if (meta.language?.trim()) return meta.language.trim();
    const batchLang = batches.find((b) => b.language?.trim())?.language?.trim();
    if (batchLang) return batchLang;
    return null;
  }, [meta.language, batches]);

  const courseCards = useMemo(() => {
    const map = new Map<string, { name: string; language?: string; batchCount: number; studentCount: number }>();
    for (const b of batches) {
      const key = b.courseName || "Assigned Course";
      const existing = map.get(key) || {
        name: key,
        language: b.language?.trim() || meta.language?.trim(),
        batchCount: 0,
        studentCount: 0,
      };
      if (!existing.language && b.language?.trim()) {
        existing.language = b.language.trim();
      }
      existing.batchCount += 1;
      existing.studentCount += b.studentsCount;
      map.set(key, existing);
    }
    if (map.size === 0) {
      const fallbackName =
        meta.courseName ||
        (meta.language && meta.level ? `${meta.language} ${meta.level}` : meta.language) ||
        "Assigned Curriculum";
      map.set(fallbackName, {
        name: fallbackName,
        language: meta.language?.trim() || undefined,
        batchCount: 0,
        studentCount: 0,
      });
    }
    return Array.from(map.values());
  }, [batches, meta.courseName, meta.language, meta.level]);

  const activeCourse = selectedCourse && courseCards.some((c) => c.name === selectedCourse)
    ? selectedCourse
    : courseCards[0]?.name || null;

  const trackStats = useMemo(() => {
    const scoped = activeCourse && batches.length > 0
      ? batches.filter((b) => b.courseName === activeCourse)
      : batches;
    const weekday = scoped.filter((b) => b.scheduleType === "WEEKDAY");
    const weekend = scoped.filter((b) => b.scheduleType === "WEEKEND");
    const sumStudents = (list: BatchInfo[]) => list.reduce((acc, b) => acc + b.studentsCount, 0);
    return {
      weekdayBatches: weekday,
      weekendBatches: weekend,
      weekdayStudentsCount: sumStudents(weekday),
      weekendStudentsCount: sumStudents(weekend),
    };
  }, [batches, activeCourse]);

  const selectedTrackBatches = useMemo(() => {
    if (selectedTrack === "WEEKDAY") return trackStats.weekdayBatches;
    if (selectedTrack === "WEEKEND") return trackStats.weekendBatches;
    return [];
  }, [selectedTrack, trackStats]);

  const selectedTrackStudents = useMemo(() => {
    const list: (BatchStudentItem & { batchName: string })[] = [];
    for (const b of selectedTrackBatches) {
      for (const s of b.students) {
        list.push({ ...s, batchName: b.name });
      }
    }
    return list;
  }, [selectedTrackBatches]);

  const openViewer = (url: string, title: string, fileName?: string) => {
    setViewer({ url, title, fileName: fileName || title });
  };

  return (
    <div className="min-h-screen bg-[#FFFBEB] pb-16 px-3 sm:px-6 overflow-x-hidden">
      {/* Header Banner */}
      <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl p-5 sm:p-6 mb-5 shadow-[3px_3px_0px_#0D1B3E]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[#0D1B3E] text-xs font-extrabold">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Tutor Teaching Hub • All Sessions Unlocked</span>
              </div>
              {assignedLanguage && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0D1B3E] text-[#FEF3C7] border border-[#0D1B3E] text-xs font-extrabold shadow-[2px_2px_0px_#F59E0B]">
                  <Globe className="w-3.5 h-3.5" />
                  <span>Language: {assignedLanguage}</span>
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0D1B3E] tracking-tight">
              Teaching Resources &amp; Materials
            </h1>
            <p className="text-sm text-[#0D1B3E]/75 mt-1">
              {meta.courseName ? `${meta.courseName} ` : "Curriculum "}
              {meta.level ? `(${meta.level})` : ""} — Session plans, LSRW audio/prompts, and classroom decks.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#0D1B3E]/75 bg-[#FFFDF5]/80 px-3.5 py-2.5 rounded-xl border-2 border-[#0D1B3E] self-start sm:self-auto">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{sessions.length} Sessions</span>
            <span className="text-slate-300">•</span>
            <span>{allMaterials.length} Files</span>
          </div>
        </div>
      </div>

      {/* Step 1: Assigned Language / Course Cards */}
      <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl p-4 sm:p-5 mb-4 shadow-[3px_3px_0px_#0D1B3E]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0D1B3E]" />
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#0D1B3E]">
              1. Assigned Language &amp; Course
            </h2>
          </div>
          <span className="text-[11px] font-bold text-[#0D1B3E]/65">
            {courseCards.length} {courseCards.length === 1 ? "Course" : "Courses"}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {courseCards.map((course) => {
            const isSelected = activeCourse === course.name;
            return (
              <button
                key={course.name}
                type="button"
                onClick={() => {
                  setSelectedCourse(course.name);
                  setSelectedSessionNum(null);
                }}
                className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between gap-3 ${
                  isSelected
                    ? "bg-[#FEF3C7] border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]"
                    : "bg-[#FFFBEB] border-[#0D1B3E]/30 hover:border-[#0D1B3E]"
                }`}
              >
                <div className="min-w-0">
                  {(course.language || assignedLanguage) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0D1B3E] text-[#FEF3C7] text-[10px] font-extrabold mb-1">
                      <Globe className="w-3 h-3" />
                      <span>{course.language || assignedLanguage}</span>
                    </span>
                  )}
                  <p className="text-sm font-extrabold text-[#0D1B3E] truncate">{course.name}</p>
                  <p className="text-xs text-[#0D1B3E]/70 mt-0.5">
                    {course.batchCount > 0
                      ? `${course.batchCount} ${course.batchCount === 1 ? "Batch" : "Batches"} • ${course.studentCount} Students`
                      : `${sessions.length} Curriculum Sessions`}
                  </p>
                </div>
                {isSelected && (
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-[#0D1B3E] text-[#FEF3C7] text-[10px] font-extrabold">
                    Selected
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Step 2: Side-by-Side Weekday vs Weekend Batch Track Cards */}
        <div className="mt-4 pt-4 border-t border-[#0D1B3E]/15">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0D1B3E]" />
              <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#0D1B3E]">
                2. Select Batch Track
              </h2>
            </div>
            {selectedTrack !== "ALL" && (
              <button
                type="button"
                onClick={() => {
                  setSelectedTrack("ALL");
                  setSelectedSessionNum(null);
                }}
                className="text-[11px] font-extrabold text-[#0D1B3E]/75 hover:text-[#0D1B3E] underline cursor-pointer"
              >
                Show All Tracks
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedTrack("WEEKDAY");
                setSelectedSessionNum(null);
                setShowEnrolledStudents(true);
              }}
              className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer ${
                selectedTrack === "WEEKDAY"
                  ? "bg-sky-100 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]"
                  : "bg-[#FFFBEB] border-[#0D1B3E]/30 hover:border-[#0D1B3E]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-[#0D1B3E]">Weekday Batch (Mon–Fri)</span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E]">
                  {trackStats.weekdayStudentsCount} Students
                </span>
              </div>
              <p className="text-xs text-[#0D1B3E]/75 mt-1 truncate">
                {trackStats.weekdayBatches.length > 0
                  ? trackStats.weekdayBatches.map((b) => b.name).join(", ")
                  : "Filter Module (M1–M10) & Session (S1–S8) to Weekday"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedTrack("WEEKEND");
                setSelectedSessionNum(null);
                setShowEnrolledStudents(true);
              }}
              className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer ${
                selectedTrack === "WEEKEND"
                  ? "bg-amber-100 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]"
                  : "bg-[#FFFBEB] border-[#0D1B3E]/30 hover:border-[#0D1B3E]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-[#0D1B3E]">Weekend Batch (Sat–Sun)</span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E]">
                  {trackStats.weekendStudentsCount} Students
                </span>
              </div>
              <p className="text-xs text-[#0D1B3E]/75 mt-1 truncate">
                {trackStats.weekendBatches.length > 0
                  ? trackStats.weekendBatches.map((b) => b.name).join(", ")
                  : "Filter Module (M1–M10) & Session (S1–S8) to Weekend"}
              </p>
            </button>
          </div>
        </div>

        {/* Step 3: Collapsible Inline Enrolled Students List for Selected Track */}
        {selectedTrack !== "ALL" && (
          <div className="mt-4 pt-3 border-t border-[#0D1B3E]/15">
            <button
              type="button"
              onClick={() => setShowEnrolledStudents((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 text-left py-1.5 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0D1B3E]" />
                <span className="text-xs sm:text-sm font-extrabold text-[#0D1B3E]">
                  Enrolled Students — {selectedTrack === "WEEKDAY" ? "Weekday Batch" : "Weekend Batch"} (
                  {selectedTrackStudents.length})
                </span>
              </div>
              {showEnrolledStudents ? (
                <ChevronUp className="w-4 h-4 text-[#0D1B3E]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#0D1B3E]" />
              )}
            </button>
            {showEnrolledStudents && (
              <div className="mt-2.5">
                {selectedTrackStudents.length === 0 ? (
                  <p className="text-xs text-[#0D1B3E]/65 bg-[#FFFBEB] border border-[#0D1B3E]/20 rounded-xl p-3">
                    No enrolled students found for this {selectedTrack === "WEEKDAY" ? "Weekday" : "Weekend"} track.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                    {selectedTrackStudents.map((st) => (
                      <div
                        key={`${st.batchName}-${st.id}`}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FFFBEB] border border-[#0D1B3E]/25"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[#0D1B3E] truncate">{st.name}</p>
                          <p className="text-[11px] text-[#0D1B3E]/65 truncate">
                            {st.batchName}
                            {st.rollNo ? ` • ${st.rollNo}` : ""}
                          </p>
                        </div>
                        {st.email && (
                          <span className="text-[10px] font-medium text-[#0D1B3E]/55 truncate max-w-[110px]">
                            {st.email}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3 Clean Mild-Pastel Tabs */}
      <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl p-1.5 mb-5 flex gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab("syllabus")}
          className={`flex-1 min-w-[120px] min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
            activeTab === "syllabus"
              ? "bg-purple-100 text-purple-900 shadow-[3px_3px_0px_#0D1B3E] border border-purple-200/80"
              : "text-[#0D1B3E]/75 hover:bg-[#FFFBEB]"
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
              ? "bg-sky-100 text-sky-900 shadow-[3px_3px_0px_#0D1B3E] border border-sky-200/80"
              : "text-[#0D1B3E]/75 hover:bg-[#FFFBEB]"
          }`}
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span>Session Planner</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("materials")}
          className={`flex-1 min-w-[130px] min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
            activeTab === "materials"
              ? "bg-emerald-100 text-emerald-900 shadow-[3px_3px_0px_#0D1B3E] border border-emerald-200/80"
              : "text-[#0D1B3E]/75 hover:bg-[#FFFBEB]"
          }`}
        >
          <FolderOpen className="w-4 h-4 shrink-0" />
          <span>All Materials</span>
        </button>
      </div>

      {/* Loading / Error States */}
      {loading && sessions.length === 0 && (
        <div className="space-y-4">
          <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-5 shadow-[3px_3px_0px_#0D1B3E] animate-pulse flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-[#0D1B3E]" />
            <p className="text-sm font-bold text-[#0D1B3E]">Loading teaching resources...</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 shadow-[3px_3px_0px_#0D1B3E] animate-pulse space-y-3">
                <div className="h-4 w-28 bg-[#0D1B3E]/15 rounded" />
                <div className="h-5 w-3/4 bg-[#0D1B3E]/20 rounded" />
                <div className="h-3 w-1/2 bg-[#0D1B3E]/10 rounded" />
              </div>
            ))}
          </div>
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

      {/* TAB 2: Session Planner */}
      {activeTab === "planner" && (
        <div className="space-y-4">
          {masterSessionPlanner ? (
            <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl overflow-hidden shadow-[2px_2px_0px_#0D1B3E]">
              <div className="px-4 sm:px-6 py-4 border-b border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-sky-700">Master Session Planner</p>
                  <h2 className="text-base sm:text-lg font-bold text-[#0D1B3E] truncate mt-0.5">
                    {masterSessionPlanner.title}
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openViewer(masterSessionPlanner.url, masterSessionPlanner.title, masterSessionPlanner.title)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[2px_2px_0px_#0D1B3E] transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Preview</span>
                  </button>
                  <a
                    href={masterSessionPlanner.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[3px_3px_0px_#0D1B3E] transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download</span>
                  </a>
                </div>
              </div>
              <div className="w-full h-[70vh] min-h-[480px] bg-[#FFFBEB]">
                {/\.pdf(\?|#|$)/i.test(masterSessionPlanner.url) || masterSessionPlanner.url.startsWith("data:application/pdf") ? (
                  <iframe
                    src={masterSessionPlanner.url}
                    title={masterSessionPlanner.title}
                    className="w-full h-full border-0"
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
            <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl p-8 text-center text-sm text-[#0D1B3E]/65">
              No master session planner uploaded yet.
            </div>
          )}
        </div>
      )}
      {/* TAB 1: Syllabus */}
      {activeTab === "syllabus" && (
        <div className="space-y-4">
          {courseSyllabus ? (
            <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl overflow-hidden shadow-[2px_2px_0px_#0D1B3E]">
              <div className="px-4 sm:px-6 py-4 border-b border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-purple-700">Course Syllabus</p>
                  <h2 className="text-base sm:text-lg font-bold text-[#0D1B3E] truncate mt-0.5">
                    {courseSyllabus.title}
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openViewer(courseSyllabus.url, courseSyllabus.title, courseSyllabus.title)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[2px_2px_0px_#0D1B3E] transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Preview</span>
                  </button>
                  <a
                    href={courseSyllabus.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[3px_3px_0px_#0D1B3E] transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download</span>
                  </a>
                </div>
              </div>
              <div className="w-full h-[70vh] min-h-[480px] bg-[#FFFBEB]">
                {/\.pdf(\?|#|$)/i.test(courseSyllabus.url) || courseSyllabus.url.startsWith("data:application/pdf") ? (
                  <iframe
                    src={courseSyllabus.url}
                    title={courseSyllabus.title}
                    className="w-full h-full border-0"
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
            <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl p-8 text-center text-sm text-[#0D1B3E]/65">
              No syllabus document uploaded yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: All Materials */}
      {activeTab === "materials" && (
        <div className="space-y-4">
          {sessions.length > 0 && (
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
              className="w-full rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] py-2.5 pl-9 pr-9 text-sm text-[#0D1B3E] placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            {plannerSearch && (
              <button
                type="button"
                onClick={() => setPlannerSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-[#FEF3C7] hover:text-[#0D1B3E]/75"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Session Selector Pills */}
          <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl p-3 sm:p-4 space-y-3">
            {/* Module (M1-M10) Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedModule(null);
                    setSelectedSessionNum(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border border-[#0D1B3E] cursor-pointer ${
                    selectedModule === null ? "bg-[#0D1B3E] text-[#FEF3C7]" : "bg-[#FFFBEB] text-[#0D1B3E]"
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
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border border-[#0D1B3E] cursor-pointer ${
                      selectedModule === m ? "bg-[#F59E0B] text-[#0D1B3E]" : "bg-[#FFFBEB] text-[#0D1B3E]"
                    }`}
                  >
                    M{m}
                  </button>
                ))}
              </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#0D1B3E]/65 shrink-0">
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
                    if (match) {
                      setExpandedSessions((prev) => ({ ...prev, [match.id]: true }));
                    }
                  }
                }}
                className="w-full sm:flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs sm:text-sm font-semibold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                <option value="">All Sessions ({visibleSessions.length})</option>
                {visibleSessions.map((s) => (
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
              <div className="rounded-2xl border border-dashed border-slate-300 bg-[#FFFDF5] p-8 text-center text-sm text-[#0D1B3E]/65">
                No sessions match &ldquo;{plannerSearch}&rdquo;.
              </div>
            )}
            {visibleSessions.map((session) => {
              const isExpanded = !!expandedSessions[session.id];
              const sessionMaterials = extractSessionMaterials(session).filter(
                (m) => m.kind === "pdf" || m.kind === "pptx"
              );

              return (
                <div
                  key={session.id}
                  className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl overflow-hidden shadow-[3px_3px_0px_#0D1B3E]"
                >
                  <button
                    type="button"
                    onClick={() => toggleSessionExpand(session.id)}
                    className="w-full min-h-[60px] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#FFFBEB] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-800 font-bold text-sm flex items-center justify-center shrink-0">
                        {session.sessionNumber}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-[#0D1B3E] truncate">
                          {session.title}
                        </h2>
                        {session.coreConcept && (
                          <p className="text-xs text-[#0D1B3E]/65 truncate mt-0.5">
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

                  {isExpanded && (
                    <div className="px-4 sm:px-6 pb-6 pt-2 border-t border-[#0D1B3E]/20 space-y-5">
                      {/* Session Materials (PDF / PPTX) */}
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#0D1B3E]/65 mb-2.5 flex items-center gap-1.5">
                          <Presentation className="w-4 h-4 text-indigo-500" />
                          Session Materials (PDF / PPTX)
                        </h3>
                        {sessionMaterials.length === 0 ? (
                          <p className="text-xs text-[#0D1B3E]/65 bg-[#FFFBEB] rounded-xl p-3 border border-[#0D1B3E]/20">
                            No PDF or PPTX slides attached to this session yet.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {sessionMaterials.map((mat) => (
                              <div
                                key={mat.id}
                                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FFFBEB] border-2 border-[#0D1B3E]"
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
                                    <p className="text-sm font-semibold text-[#0D1B3E] truncate">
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
                                  className="min-h-[44px] px-3.5 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E]/90 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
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
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#0D1B3E]/65 mb-2.5 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-sky-500" />
                          LSRW Teaching Content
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
                                    <span className="font-bold text-sm text-[#0D1B3E]">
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
                                          className="bg-[#FFFDF5]/90 rounded-xl p-3 border border-white shadow-[2px_2px_0px_#0D1B3E] space-y-2.5"
                                        >
                                          {item.title && (
                                            <h4 className="text-sm font-semibold text-[#0D1B3E]">
                                              {item.title}
                                            </h4>
                                          )}
                                          {(item.instructions || item.description || item.speakingPrompt) && (
                                            <p className="text-xs text-[#0D1B3E]/75 leading-relaxed whitespace-pre-line">
                                              {item.instructions ||
                                                item.speakingPrompt ||
                                                item.description}
                                            </p>
                                          )}

                                          {/* Inline Audio Player for Listening / Media */}
                                          {fileUrl && fileKind === "audio" && (
                                            <div className="pt-1">
                                              <audio
                                                controls
                                                preload="none"
                                                src={fileUrl}
                                                className="w-full h-10"
                                              />
                                            </div>
                                          )}

                                          {/* Reference Audio (e.g. Reading / Speaking pronunciation) */}
                                          {item.referenceAudioUrl && (
                                            <div className="rounded-lg bg-sky-50/70 border border-sky-200/70 p-2.5 space-y-1.5">
                                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-800">
                                                <Volume2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                <span>Reference Audio</span>
                                              </div>
                                              <audio
                                                controls
                                                preload="none"
                                                src={item.referenceAudioUrl}
                                                className="w-full h-9"
                                              />
                                            </div>
                                          )}

                                          {/* Attached Questions (MCQ + Written/Speaking prompts) */}
                                          {questions.length > 0 && (
                                            <div className="pt-1 space-y-2">
                                              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0D1B3E]/65">
                                                Activities &amp; Questions ({questions.length})
                                              </div>
                                              <div className="space-y-2">
                                                {questions.map((q, qIdx) => {
                                                  const qText = q.question || q.prompt || "";
                                                  const options = Array.isArray(q.options) ? q.options : [];
                                                  const isMcq =
                                                    q.type === "MCQ" || options.length > 0;
                                                  const correctVal = q.correctAnswer ?? q.answer;

                                                  return (
                                                    <div
                                                      key={q.id || qIdx}
                                                      className="rounded-lg bg-[#FFFBEB] border-2 border-[#0D1B3E] p-2.5 space-y-2"
                                                    >
                                                      <div className="flex items-start justify-between gap-2">
                                                        <p className="text-xs font-medium text-[#0D1B3E] leading-snug">
                                                          <span className="font-bold text-[#0D1B3E]/65 mr-1">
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

                                                      {isMcq && options.length > 0 && (
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                                          {options.map((opt, optIdx) => {
                                                            const isCorrect =
                                                              correctVal !== undefined &&
                                                              (correctVal === opt ||
                                                                correctVal === optIdx ||
                                                                String(correctVal) === String(optIdx));

                                                            return (
                                                              <div
                                                                key={optIdx}
                                                                className={`px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between gap-2 border ${
                                                                  isCorrect
                                                                    ? "bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold"
                                                                    : "bg-[#FFFDF5] border-[#0D1B3E] text-[#0D1B3E]/90"
                                                                }`}
                                                              >
                                                                <span className="min-w-0 break-words">
                                                                  <span className="font-semibold text-slate-400 mr-1.5">
                                                                    {String.fromCharCode(65 + optIdx)}.
                                                                  </span>
                                                                  {opt}
                                                                </span>
                                                                {isCorrect && (
                                                                  <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded-full">
                                                                    <CheckCircle2 className="w-3 h-3" />
                                                                    <span>Correct</span>
                                                                  </span>
                                                                )}
                                                              </div>
                                                            );
                                                          })}
                                                        </div>
                                                      )}
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          )}

                                          {/* Attached Document */}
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
                                                className="min-h-[44px] px-3 rounded-lg bg-[#FEF3C7] hover:bg-slate-200 text-[#0D1B3E] text-xs font-semibold inline-flex items-center gap-1.5"
                                              >
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>{getViewButtonLabel(fileKind)}</span>
                                              </button>
                                              <a
                                                href={fileUrl}
                                                download
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="min-h-[44px] px-3 rounded-lg bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E]/90 hover:bg-[#FFFBEB] text-xs font-semibold inline-flex items-center gap-1.5"
                                              >
                                                <Download className="w-3.5 h-3.5" />
                                                <span>Download</span>
                                              </a>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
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


          {/* Filter & Search Bar */}
          <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search PDFs, PPTX decks, or audio files..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#FFFBEB] border-2 border-[#0D1B3E] text-sm text-[#0D1B3E] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-300"
              />
            </div>
          </div>

          {/* Materials List */}
          <div className="flex items-center justify-between px-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0D1B3E]/70">
              Showing {filteredMaterials.length} of {allMaterials.length} Materials
            </p>
          </div>
          {filteredMaterials.length === 0 ? (
            <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl p-8 text-center text-[#0D1B3E]/65 text-sm">
              No matching materials found.
            </div>
          ) : (
            <div className="-mx-4 sm:mx-0 bg-[#FFFDF5] border-y sm:border-2 border-[#0D1B3E] rounded-none sm:rounded-2xl divide-y divide-[#0D1B3E]/10 shadow-[3px_3px_0px_#0D1B3E]">
              {filteredMaterials.map((mat) => {
                const typeBadge =
                  mat.kind === "pptx"
                    ? { label: "Tutor Deck", cls: "bg-amber-100 text-amber-900 border-amber-300" }
                    : mat.kind === "pdf"
                    ? { label: "Student PDF", cls: "bg-rose-100 text-rose-900 border-rose-300" }
                    : mat.kind === "audio"
                    ? { label: "Listening Audio", cls: "bg-sky-100 text-sky-900 border-sky-300" }
                    : ["Reading", "Writing", "Speaking", "Listening"].includes(mat.source)
                    ? { label: mat.source, cls: "bg-indigo-100 text-indigo-900 border-indigo-300" }
                    : { label: mat.kind.toUpperCase(), cls: "bg-slate-100 text-slate-800 border-slate-300" };

                const trackLabel =
                  mat.batchScheduleType === "WEEKDAY"
                    ? "Weekday"
                    : mat.batchScheduleType === "WEEKEND"
                    ? "Weekend"
                    : "All Tracks";

                return (
                  <div
                    key={mat.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FFFBEB]/60 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-[#0D1B3E]/15 ${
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
                        <p className="text-sm font-extrabold text-[#0D1B3E] truncate">{mat.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${typeBadge.cls}`}>
                            {typeBadge.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]/25">
                            {trackLabel}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFFBEB] text-[#0D1B3E]/80 border border-[#0D1B3E]/20">
                            Session {mat.sessionNumber}
                          </span>
                          {mat.source && mat.source !== typeBadge.label && (
                            <span className="text-[11px] font-medium text-[#0D1B3E]/65 truncate">
                              • {mat.source}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {mat.kind === "audio" ? (
                        <>
                          <audio controls preload="none" src={mat.url} className="h-10 max-w-full sm:w-56" />
                          <a
                            href={mat.url}
                            download
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#0D1B3E]/90 border-2 border-[#0D1B3E] text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Download className="w-4 h-4" />
                            <span className="hidden sm:inline">Download</span>
                          </a>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openViewer(mat.url, mat.title, mat.title)}
                            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                            <span>{getViewButtonLabel(mat.kind)}</span>
                          </button>
                          <a
                            href={mat.url}
                            download
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3.5 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#0D1B3E]/90 border-2 border-[#0D1B3E] text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Download className="w-4 h-4" />
                            <span className="hidden sm:inline">Download</span>
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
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
