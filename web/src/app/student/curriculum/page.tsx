"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Lock,
  Headphones,
  FileText,
  PenTool,
  Mic,
  ArrowRight,
  Sparkles,
  GraduationCap,
  Globe,
  Layers,
  Users,
  CheckCircle2,
  AlertCircle,
  Loader2,
  HelpCircle,
  Lightbulb,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  ExternalLink,
  CalendarDays,
  BookMarked,
  PlayCircle,
  Eye,
  X,
} from "lucide-react";

type LsrwKey = "listening" | "speaking" | "reading" | "writing";
type PortalTab = "planner" | "syllabus" | "resources";

interface ConceptBlock {
  id?: string;
  type?: string;
  title?: string;
  contentHtml?: string;
  text?: string;
  content?: string;
  mediaUrl?: string;
  url?: string;
  mediaType?: "audio" | "video" | "image" | "pdf" | string;
  downloadUrl?: string;
  downloadLabel?: string;
}

interface LsrwSkillContent {
  title?: string;
  description?: string;
  instructions?: string;
  contentHtml?: string;
  mediaUrl?: string;
  mediaType?: "audio" | "video" | "image" | "pdf" | string;
  downloadUrl?: string;
  downloadLabel?: string;
  assignmentLink?: string;
  speakingPrompt?: string;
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
  mediaType?: "audio" | "video" | "image" | "pdf" | string;
  downloadUrl?: string;
  downloadLabel?: string;
  conceptBlocks: ConceptBlock[];
  isUnlocked: boolean;
  lsrw: Partial<Record<LsrwKey, LsrwSkillContent[]>>;
}

interface CurriculumMeta {
  courseName: string;
  batchName: string;
  language: string;
  level: string;
  unlockedUpTo: number;
}

interface ResourceItem {
  id: string;
  sessionNumber: number;
  sessionTitle: string;
  title: string;
  source: string;
  url: string;
  mediaType: "audio" | "video" | "image" | "pdf";
  isUnlocked: boolean;
}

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
    cardBg: "bg-sky-50/40",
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
    cardBg: "bg-amber-50/40",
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
    cardBg: "bg-purple-50/40",
    iconBg: "bg-purple-100",
    iconText: "text-purple-700",
  },
  {
    key: "writing",
    label: "Writing",
    icon: PenTool,
    badgeBg: "bg-rose-100",
    badgeText: "text-rose-800",
    cardBorder: "border-rose-200/80",
    cardBg: "bg-rose-50/40",
    iconBg: "bg-rose-100",
    iconText: "text-rose-700",
  },
];

function tryParseJsonBlocks(raw: unknown): ConceptBlock[] | null {
  if (Array.isArray(raw)) {
    return raw as ConceptBlock[];
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed as ConceptBlock[];
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function inferMediaType(
  url: string,
  explicitType?: string,
  fallbackSkill?: LsrwKey
): "audio" | "video" | "image" | "pdf" {
  const lower = url.toLowerCase();
  if (explicitType === "audio" || fallbackSkill === "listening" || /\.(mp3|wav|ogg|m4a|aac)(\?|$)/.test(lower)) {
    return "audio";
  }
  if (explicitType === "image" || /\.(png|jpe?g|gif|webp|svg)(\?|$)/.test(lower)) {
    return "image";
  }
  if (explicitType === "video" || /\.(mp4|webm|mov|m3u8)(\?|$)/.test(lower)) {
    return "video";
  }
  return "pdf";
}

function ProtectedMediaViewer({
  url,
  mediaType,
  title,
}: {
  url: string;
  mediaType: "audio" | "video" | "image" | "pdf";
  title: string;
}) {
  if (mediaType === "audio") {
    return (
      <audio
        controls
        controlsList="nodownload"
        onContextMenu={(e) => e.preventDefault()}
        className="w-full"
        src={url}
      />
    );
  }
  if (mediaType === "image") {
    return (
      <img
        src={url}
        alt={title}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        className="max-h-72 w-full rounded-xl border border-slate-200 object-contain bg-slate-50 select-none"
      />
    );
  }
  if (mediaType === "video") {
    return (
      <video
        controls
        controlsList="nodownload"
        onContextMenu={(e) => e.preventDefault()}
        className="max-h-72 w-full rounded-xl border border-slate-200 bg-black"
        src={url}
      />
    );
  }
  return (
    <iframe
      src={`${url}${url.includes("#") ? "&" : "#"}toolbar=0&navpanes=0`}
      title={title}
      onContextMenu={(e) => e.preventDefault()}
      className="h-72 w-full rounded-xl border border-slate-200 bg-white"
    />
  );
}

export default function StudentCurriculumPage() {
  const [sessions, setSessions] = useState<CurriculumSession[]>([]);
  const [meta, setMeta] = useState<CurriculumMeta>({
    courseName: "",
    batchName: "",
    language: "English",
    level: "A1",
    unlockedUpTo: 1,
  });
  const [portalTab, setPortalTab] = useState<PortalTab>("planner");
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [expandedSessionId, setExpandedSessionId] = useState<string>("");
  const [expandedSyllabusIdx, setExpandedSyllabusIdx] = useState<number | null>(0);
  const [previewResource, setPreviewResource] = useState<ResourceItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    async function loadCurriculum() {
      let hasCache = false;
      try {
        const cached = localStorage.getItem("isml_curriculum_sessions_cache");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed?.sessions)) {
            setSessions(parsed.sessions);
            const firstUnlocked =
              parsed.sessions.find((s: any) => s.isUnlocked) ?? parsed.sessions[0];
            if (firstUnlocked?.id) {
              setSelectedSessionId((prev) => prev || firstUnlocked.id);
              setExpandedSessionId((prev) => prev || firstUnlocked.id);
            }
            if (parsed.meta) setMeta(parsed.meta);
            setLoading(false);
            hasCache = true;
          }
        }
      } catch {}

      try {
        if (!hasCache) setLoading(true);
        setError(null);
        const res = await fetch("/api/portals/curriculum-sessions", {
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Failed to load curriculum (${res.status})`);
        }
        const json = await res.json();
        if (cancelled) return;

        const payload = json?.data ?? json ?? {};
        const rawRows: any[] = Array.isArray(payload)
          ? payload
          : Array.isArray(payload.sessions)
          ? payload.sessions
          : [];

        const unlockedUpTo = Math.max(
          1,
          Number(
            json?.unlockedSessionNumber ??
              payload.unlockedUpTo ??
              payload.completedLiveClasses ??
              payload.completedClasses ??
              payload.currentDay ??
              1
          )
        );

        const grouped = new Map<number, CurriculumSession>();

        rawRows.forEach((row, idx) => {
          const sessionNumber = Number(row.sessionNumber ?? row.day ?? idx + 1);
          const isRowUnlocked =
            typeof row.isUnlocked === "boolean"
              ? row.isUnlocked
              : sessionNumber <= unlockedUpTo;

          if (!grouped.has(sessionNumber)) {
            grouped.set(sessionNumber, {
              id: `session-${sessionNumber}`,
              sessionNumber,
              title: String(row.sessionTitle ?? row.title ?? `Session ${sessionNumber}`),
              subTopics: row.subTopics,
              content: row.content,
              conceptBlocks: [],
              isUnlocked: isRowUnlocked,
              lsrw: {},
            });
          }

          const session = grouped.get(sessionNumber)!;
          if (typeof row.isUnlocked === "boolean") {
            session.isUnlocked = session.isUnlocked || row.isUnlocked;
          }

          const rawSkill = String(
            row.skillType ?? row.skill ?? row.type ?? row.lsrwType ?? row.category ?? ""
          )
            .trim()
            .toUpperCase();

          const rawContent =
            row.contentHtml ?? row.lessonContent ?? row.content ?? row.html ?? "";
          const parsedBlocks =
            tryParseJsonBlocks(row.conceptBlocks) ??
            tryParseJsonBlocks(row.blocks) ??
            tryParseJsonBlocks(rawContent);

          const isConceptRow =
            rawSkill === "CONCEPT" ||
            (rawSkill === "READING" && parsedBlocks !== null && parsedBlocks.length > 0);

          if (isConceptRow || !rawSkill) {
            if (row.coreConcept || row.concept) {
              session.coreConcept = row.coreConcept ?? row.concept;
            }
            if (row.grammarRules || row.grammar) {
              session.grammarRules = row.grammarRules ?? row.grammar;
            }
            if (row.vocabulary) {
              session.vocabulary = row.vocabulary;
            }
            if (row.practiceQuestions || row.questions) {
              session.practiceQuestions = row.practiceQuestions ?? row.questions;
            }
            if (parsedBlocks && parsedBlocks.length > 0) {
              session.conceptBlocks.push(...parsedBlocks);
            } else if (typeof rawContent === "string" && rawContent.trim()) {
              session.contentHtml = session.contentHtml
                ? `${session.contentHtml}\n${rawContent}`
                : rawContent;
            }
            if (row.mediaUrl || row.videoUrl || row.audioUrl) {
              session.mediaUrl = row.mediaUrl ?? row.videoUrl ?? row.audioUrl;
              session.mediaType = row.mediaType ?? "";
            }
            if (row.downloadUrl || row.attachmentUrl) {
              session.downloadUrl = row.downloadUrl ?? row.attachmentUrl;
              session.downloadLabel = row.downloadLabel ?? "Download PDF / Resource";
            }
          }

          const skillKey = rawSkill.toLowerCase() as LsrwKey;
          if (
            (skillKey === "listening" ||
              skillKey === "reading" ||
              skillKey === "writing" ||
              skillKey === "speaking") &&
            !(skillKey === "reading" && parsedBlocks !== null && parsedBlocks.length > 0)
          ) {
            const skillContent: LsrwSkillContent = {
              title: row.title ?? `${skillKey.charAt(0).toUpperCase() + skillKey.slice(1)} Practice`,
              description: row.description ?? row.prompt ?? "",
              instructions: row.instructions ?? "",
              contentHtml: String(rawContent ?? ""),
              mediaUrl: row.fileUrl ?? row.mediaUrl ?? row.audioUrl ?? row.videoUrl ?? "",
              mediaType: row.mediaType ?? (skillKey === "listening" ? "audio" : ""),
              downloadUrl: row.downloadUrl ?? row.attachmentUrl ?? row.fileUrl ?? "",
              downloadLabel: row.downloadLabel ?? "",
              assignmentLink: row.assignmentLink ?? "",
              speakingPrompt: row.speakingPrompt ?? "",
            };
            const existing = session.lsrw[skillKey] ?? [];
            existing.push(skillContent);
            session.lsrw[skillKey] = existing;
          } else if (row.lsrw && typeof row.lsrw === "object") {
            const merged = { ...session.lsrw };
            for (const k of ["listening", "reading", "writing", "speaking"] as LsrwKey[]) {
              const val = row.lsrw[k];
              if (Array.isArray(val)) {
                merged[k] = [...(merged[k] ?? []), ...val];
              } else if (val && typeof val === "object") {
                merged[k] = [...(merged[k] ?? []), val];
              }
            }
            session.lsrw = merged;
          }
        });

        const normalized = Array.from(grouped.values()).sort(
          (a, b) => a.sessionNumber - b.sessionNumber
        );

        setSessions(normalized);
        const firstUnlocked = normalized.find((s) => s.isUnlocked) ?? normalized[0];
        if (firstUnlocked) {
          setSelectedSessionId(firstUnlocked.id);
          setExpandedSessionId(firstUnlocked.id);
        }
        const nextMeta = {
          courseName: String(payload.courseName ?? payload.course ?? ""),
          batchName: String(payload.batchName ?? payload.batch ?? ""),
          language: String(payload.language ?? "English"),
          level: String(payload.level ?? "A1"),
          unlockedUpTo,
        };
        setMeta(nextMeta);
        try {
          localStorage.setItem(
            "isml_curriculum_sessions_cache",
            JSON.stringify({ sessions: normalized, meta: nextMeta })
          );
        } catch {}
      } catch (err: any) {
        if (!cancelled && !hasCache) {
          setError(
            err?.name === "AbortError"
              ? "Curriculum request timed out. Please refresh to try again."
              : err?.message || "Unable to load curriculum sessions."
          );
        }
      } finally {
        clearTimeout(timeoutId);
        setLoading(false);
      }
    }

    loadCurriculum();
    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null,
    [sessions, selectedSessionId]
  );

  const unlockedCount = useMemo(
    () => sessions.filter((s) => s.isUnlocked).length,
    [sessions]
  );

  const allResources = useMemo<ResourceItem[]>(() => {
    const list: ResourceItem[] = [];
    const seen = new Set<string>();

    const pushResource = (
      session: CurriculumSession,
      title: string,
      source: string,
      url?: string,
      explicitType?: string,
      fallbackSkill?: LsrwKey
    ) => {
      if (!url || !url.trim()) return;
      const cleanUrl = url.trim();
      const key = `${session.sessionNumber}-${cleanUrl}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push({
        id: key,
        sessionNumber: session.sessionNumber,
        sessionTitle: session.title,
        title: title || `Session ${session.sessionNumber} Resource`,
        source,
        url: cleanUrl,
        mediaType: inferMediaType(cleanUrl, explicitType, fallbackSkill),
        isUnlocked: session.isUnlocked,
      });
    };

    for (const session of sessions) {
      if (session.downloadUrl) {
        pushResource(
          session,
          session.downloadLabel || `${session.title} — Study Material`,
          "Session Material",
          session.downloadUrl,
          "pdf"
        );
      }
      if (session.mediaUrl) {
        pushResource(
          session,
          `${session.title} — Session Media`,
          "Session Media",
          session.mediaUrl,
          session.mediaType
        );
      }
      session.conceptBlocks.forEach((block, idx) => {
        const blockUrl = block.downloadUrl || block.mediaUrl || block.url;
        if (blockUrl) {
          pushResource(
            session,
            block.downloadLabel || block.title || `Concept Resource ${idx + 1}`,
            "Concept Block",
            blockUrl,
            block.mediaType
          );
        }
      });
      (["listening", "speaking", "reading", "writing"] as LsrwKey[]).forEach((skill) => {
        const items = session.lsrw?.[skill] ?? [];
        items.forEach((item, idx) => {
          const itemUrl = item.downloadUrl || item.mediaUrl;
          if (itemUrl) {
            pushResource(
              session,
              item.downloadLabel ||
                item.title ||
                `${skill.charAt(0).toUpperCase() + skill.slice(1)} Material ${idx + 1}`,
              skill.charAt(0).toUpperCase() + skill.slice(1),
              itemUrl,
              item.mediaType,
              skill
            );
          }
        });
      });
    }

    return list;
  }, [sessions]);

  const getSessionResources = (sessionNumber: number) =>
    allResources.filter((r) => r.sessionNumber === sessionNumber);

  const getSessionStatus = (session: CurriculumSession) => {
    if (!session.isUnlocked) {
      return {
        label: "Locked",
        badgeClass: "bg-slate-100 text-slate-500 border-slate-200",
        icon: Lock,
      };
    }
    if (session.sessionNumber < meta.unlockedUpTo) {
      return {
        label: "Completed",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: CheckCircle2,
      };
    }
    return {
      label: "Unlocked",
      badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
      icon: PlayCircle,
    };
  };

  return (
    <div className="-m-4 sm:m-0 min-h-screen w-[calc(100%+2rem)] sm:w-full overflow-x-hidden bg-slate-50 text-slate-900">
      {/* Compact Royal-Navy Header */}
      <header className="w-full bg-gradient-to-r from-[#071730] via-[#0B2447] to-[#0044AA] text-white shadow-sm">
        <div className="w-full px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
                <BookOpen className="h-5 w-5 text-sky-200" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-sky-200/90">
                  Curriculum Portal
                </p>
                <h1 className="truncate text-lg font-bold tracking-tight text-white sm:text-xl">
                  {meta.courseName}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-200">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-sky-300" />
                    {meta.batchName}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Globe className="h-3.5 w-3.5 text-sky-300" />
                    {meta.language}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5 text-sky-300" />
                    Level {meta.level}
                  </span>
                </div>
              </div>
            </div>

            {/* Progress Summary Pill */}
            <div className="flex items-center justify-between gap-3 rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-sm sm:justify-end">
              <div>
                <p className="text-xs text-sky-200/90">Progress</p>
                <p className="text-sm font-semibold tabular-nums text-white">
                  {unlockedCount} / {sessions.length || 0} Sessions
                </p>
              </div>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <GraduationCap className="h-4 w-4 text-sky-200" />
              </div>
            </div>
          </div>

          {/* Mobile-First Segmented Tabs */}
          <nav
            aria-label="Curriculum sections"
            className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-white/10 p-1 backdrop-blur-sm sm:inline-grid sm:w-auto"
          >
            <button
              type="button"
              onClick={() => setPortalTab("planner")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:px-4 ${
                portalTab === "planner"
                  ? "bg-white text-[#071730] shadow-sm"
                  : "text-slate-200 hover:bg-white/10 hover:text-white"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5 shrink-0" />
              <span>Planner</span>
            </button>
            <button
              type="button"
              onClick={() => setPortalTab("syllabus")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:px-4 ${
                portalTab === "syllabus"
                  ? "bg-white text-[#071730] shadow-sm"
                  : "text-slate-200 hover:bg-white/10 hover:text-white"
              }`}
            >
              <BookMarked className="h-3.5 w-3.5 shrink-0" />
              <span>Syllabus</span>
            </button>
            <button
              type="button"
              onClick={() => setPortalTab("resources")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:px-4 ${
                portalTab === "resources"
                  ? "bg-white text-[#071730] shadow-sm"
                  : "text-slate-200 hover:bg-white/10 hover:text-white"
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span>Resources</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full px-4 py-5 sm:px-6 lg:px-8">
        {loading && (
          <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-600 shadow-sm">
            <Loader2 className="h-5 w-5 animate-spin text-[#0044AA]" />
            <span>Loading your curriculum...</span>
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Could not load curriculum</p>
              <p className="mt-0.5 text-xs text-amber-800">{error}</p>
            </div>
          </div>
        )}

        {!loading && !error && sessions.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No curriculum sessions available yet.
          </div>
        )}

        {/* TAB 1: SESSION PLANNER */}
        {!loading && !error && sessions.length > 0 && portalTab === "planner" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800 sm:text-base">
                Course Timeline
              </h2>
              <span className="text-xs font-medium tabular-nums text-slate-500">
                {sessions.length} {sessions.length === 1 ? "Session" : "Sessions"}
              </span>
            </div>

            <div className="space-y-3">
              {sessions.map((session) => {
                const status = getSessionStatus(session);
                const StatusIcon = status.icon;
                const isExpanded = expandedSessionId === session.id;
                const sessionResources = getSessionResources(session.sessionNumber);
                const summaryText = session.coreConcept
                  ? session.coreConcept.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
                  : "";
                const activeSkills = LSRW_CONFIG.filter(
                  (skill) => (session.lsrw?.[skill.key]?.length ?? 0) > 0
                );

                return (
                  <div
                    key={session.id}
                    className={`overflow-hidden rounded-2xl border transition-colors ${
                      session.isUnlocked
                        ? "border-slate-200 bg-white shadow-sm"
                        : "border-slate-200/80 bg-slate-100/70"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!session.isUnlocked}
                      onClick={() => {
                        if (!session.isUnlocked) return;
                        setSelectedSessionId(session.id);
                        setExpandedSessionId(isExpanded ? "" : session.id);
                      }}
                      className={`flex w-full items-center justify-between gap-3 p-4 text-left transition-colors ${
                        session.isUnlocked
                          ? "hover:bg-slate-50/80"
                          : "cursor-not-allowed opacity-75"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold tabular-nums ${
                            session.isUnlocked
                              ? "bg-[#0B2447] text-white"
                              : "bg-slate-200 text-slate-500"
                          }`}
                        >
                          {session.sessionNumber}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-500 tabular-nums">
                              Session {session.sessionNumber}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${status.badgeClass}`}
                            >
                              <StatusIcon className="h-3 w-3" />
                              {status.label}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                            {session.title}
                          </p>
                          {summaryText && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                              {summaryText}
                            </p>
                          )}
                          {(activeSkills.length > 0 || sessionResources.length > 0) && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {activeSkills.map((skill) => {
                                const count = session.lsrw?.[skill.key]?.length ?? 0;
                                return (
                                  <span
                                    key={skill.key}
                                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${skill.badgeBg} ${skill.badgeText}`}
                                  >
                                    {skill.label} ({count})
                                  </span>
                                );
                              })}
                              {sessionResources.length > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                                  <FolderOpen className="h-3 w-3 text-[#0044AA]" />
                                  {sessionResources.length}{" "}
                                  {sessionResources.length === 1 ? "Material" : "Materials"}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {session.isUnlocked && (
                        <div className="shrink-0 text-slate-400">
                          {isExpanded ? (
                            <ChevronUp className="h-5 w-5" />
                          ) : (
                            <ChevronDown className="h-5 w-5" />
                          )}
                        </div>
                      )}
                    </button>

                    {/* Expanded Session Details */}
                    {session.isUnlocked && isExpanded && (
                      <div className="space-y-4 border-t border-slate-100 bg-slate-50/50 p-4">
                        {/* Quick Actions */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSessionId(session.id);
                              setPortalTab("syllabus");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B2447] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0044AA]"
                          >
                            <BookMarked className="h-3.5 w-3.5" />
                            Open LSRW Syllabus
                          </button>
                          {sessionResources.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setPortalTab("resources")}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                            >
                              <FolderOpen className="h-3.5 w-3.5 text-[#0044AA]" />
                              View Materials ({sessionResources.length})
                            </button>
                          )}
                        </div>

                        {/* Core Concept */}
                        {session.coreConcept && (
                          <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3.5">
                            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sky-900">
                              <Lightbulb className="h-4 w-4 text-sky-600" />
                              Key Concept
                            </h3>
                            <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                              {session.coreConcept}
                            </p>
                          </div>
                        )}

                        {/* Concept Blocks */}
                        {session.conceptBlocks.length > 0 && (
                          <div className="space-y-3">
                            {session.conceptBlocks.map((block, idx) => {
                              const blockType = String(block.type ?? "").toUpperCase();
                              const mediaSrc = block.mediaUrl || block.url;
                              const bodyText = block.text || block.content || "";
                              const cardStyle =
                                blockType === "KEY_CONCEPT"
                                  ? "border-sky-200/80 bg-sky-50/40"
                                  : blockType === "GRAMMAR_RULE"
                                  ? "border-emerald-200/80 bg-emerald-50/40"
                                  : blockType === "PRACTICE_Q"
                                  ? "border-amber-200/80 bg-amber-50/40"
                                  : "border-slate-200 bg-white";

                              return (
                                <div
                                  key={block.id ?? idx}
                                  className={`rounded-xl border p-3.5 ${cardStyle}`}
                                >
                                  {(block.title || blockType) && (
                                    <h4 className="text-sm font-semibold text-slate-900">
                                      {block.title ||
                                        blockType
                                          .replace(/_/g, " ")
                                          .replace(/\b\w/g, (c) => c.toUpperCase())}
                                    </h4>
                                  )}
                                  {bodyText && (
                                    <div
                                      className="prose prose-sm mt-1.5 max-w-none text-slate-700"
                                      dangerouslySetInnerHTML={{ __html: bodyText }}
                                    />
                                  )}
                                  {block.contentHtml && (
                                    <div
                                      className="prose prose-sm mt-1.5 max-w-none text-slate-700"
                                      dangerouslySetInnerHTML={{ __html: block.contentHtml }}
                                    />
                                  )}
                                  {mediaSrc && (
                                    <div className="mt-3">
                                      <ProtectedMediaViewer
                                        url={mediaSrc}
                                        mediaType={inferMediaType(mediaSrc, block.mediaType)}
                                        title={block.title || "Lesson visual"}
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Grammar & Rules */}
                        {session.grammarRules && (
                          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
                              Grammar &amp; Rules
                            </h3>
                            <div
                              className="prose prose-sm mt-1.5 max-w-none text-slate-700"
                              dangerouslySetInnerHTML={{ __html: session.grammarRules }}
                            />
                          </div>
                        )}

                        {/* Vocabulary */}
                        {session.vocabulary && (
                          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                              Vocabulary
                            </h3>
                            <div
                              className="prose prose-sm mt-1.5 max-w-none text-slate-700"
                              dangerouslySetInnerHTML={{ __html: session.vocabulary }}
                            />
                          </div>
                        )}

                        {/* Lesson HTML */}
                        {session.contentHtml && (
                          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                            <div
                              className="prose prose-sm max-w-none text-slate-700"
                              dangerouslySetInnerHTML={{ __html: session.contentHtml }}
                            />
                          </div>
                        )}

                        {/* Practice Questions */}
                        {session.practiceQuestions && (
                          <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5">
                            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
                              <HelpCircle className="h-4 w-4 text-amber-600" />
                              Practice Questions
                            </h3>
                            <div
                              className="prose prose-sm mt-1.5 max-w-none text-slate-800"
                              dangerouslySetInnerHTML={{ __html: session.practiceQuestions }}
                            />
                          </div>
                        )}

                        {/* Session Media */}
                        {session.mediaUrl && (
                          <ProtectedMediaViewer
                            url={session.mediaUrl}
                            mediaType={inferMediaType(session.mediaUrl, session.mediaType)}
                            title={session.title}
                          />
                        )}

                        {/* Inline Other Resources / Materials for this Session */}
                        {sessionResources.length > 0 && (
                          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                              <FolderOpen className="h-4 w-4 text-[#0044AA]" />
                              Session Materials
                            </h3>
                            <div className="mt-2.5 space-y-2">
                              {sessionResources.map((res) => (
                                <div
                                  key={res.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-slate-800">
                                      {res.title}
                                    </p>
                                    <p className="text-xs text-slate-500">
                                      {res.source} • {res.mediaType.toUpperCase()}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setPreviewResource(res)}
                                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0B2447] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0044AA]"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    View
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: SYLLABUS */}
        {!loading && !error && portalTab === "syllabus" && (
          <div className="space-y-3 sm:space-y-4">
            <div className="rounded-none sm:rounded-2xl border-y sm:border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0044AA]">Course Syllabus Blueprint</p>
              <h2 className="text-base sm:text-lg font-black text-slate-900 mt-0.5">{meta?.courseName || "Course Curriculum"}</h2>
            </div>

            {sessions.length === 0 ? (
              <div className="rounded-none sm:rounded-2xl border-y sm:border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 shadow-xs">
                No syllabus topics published yet.
              </div>
            ) : (
              <div className="space-y-2.5 sm:space-y-3">
                {sessions.map((s, idx) => {
                  const stripHtml = (v: string) => v.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
                  const isExpanded = expandedSyllabusIdx === idx;
                  const pastelAccents = [
                    {
                      card: "bg-indigo-50/55 border-indigo-200/80",
                      headerHover: "hover:bg-indigo-50/90",
                      badge: "bg-indigo-100 text-indigo-800 border-indigo-200",
                      pill: "bg-indigo-100/80 text-indigo-700 border-indigo-200/70",
                      bullet: "text-indigo-600",
                      divider: "border-indigo-200/60",
                    },
                    {
                      card: "bg-sky-50/55 border-sky-200/80",
                      headerHover: "hover:bg-sky-50/90",
                      badge: "bg-sky-100 text-sky-800 border-sky-200",
                      pill: "bg-sky-100/80 text-sky-700 border-sky-200/70",
                      bullet: "text-sky-600",
                      divider: "border-sky-200/60",
                    },
                    {
                      card: "bg-emerald-50/55 border-emerald-200/80",
                      headerHover: "hover:bg-emerald-50/90",
                      badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
                      pill: "bg-emerald-100/80 text-emerald-700 border-emerald-200/70",
                      bullet: "text-emerald-600",
                      divider: "border-emerald-200/60",
                    },
                    {
                      card: "bg-amber-50/55 border-amber-200/80",
                      headerHover: "hover:bg-amber-50/90",
                      badge: "bg-amber-100 text-amber-800 border-amber-200",
                      pill: "bg-amber-100/80 text-amber-700 border-amber-200/70",
                      bullet: "text-amber-600",
                      divider: "border-amber-200/60",
                    },
                    {
                      card: "bg-rose-50/55 border-rose-200/80",
                      headerHover: "hover:bg-rose-50/90",
                      badge: "bg-rose-100 text-rose-800 border-rose-200",
                      pill: "bg-rose-100/80 text-rose-700 border-rose-200/70",
                      bullet: "text-rose-600",
                      divider: "border-rose-200/60",
                    },
                  ];
                  const accent = pastelAccents[idx % pastelAccents.length];

                  const normalizeTopicList = (raw: unknown): string[] => {
                    if (!raw) return [];
                    if (Array.isArray(raw)) {
                      return raw
                        .map((item) => {
                          if (typeof item === "string") return stripHtml(item).trim();
                          if (item && typeof item === "object") {
                            const obj = item as Record<string, unknown>;
                            const val = obj.title ?? obj.name ?? obj.topic ?? obj.label ?? obj.text;
                            return typeof val === "string" ? stripHtml(val).trim() : "";
                          }
                          return "";
                        })
                        .filter(Boolean);
                    }
                    if (typeof raw === "string") {
                      const trimmed = raw.trim();
                      if (!trimmed) return [];
                      if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
                        try {
                          const parsed = JSON.parse(trimmed);
                          if (Array.isArray(parsed)) return normalizeTopicList(parsed);
                          if (parsed && typeof parsed === "object") {
                            const p = parsed as Record<string, unknown>;
                            return normalizeTopicList(p.subTopics ?? p.topics ?? p.items);
                          }
                        } catch {
                          return [];
                        }
                      }
                      return trimmed
                        .split(/\r?\n|,|;/)
                        .map((part) => stripHtml(part).trim())
                        .filter(Boolean);
                    }
                    return [];
                  };

                  let parsedContentObj: Record<string, unknown> | null = null;
                  if (s.content && typeof s.content === "object" && !Array.isArray(s.content)) {
                    parsedContentObj = s.content as Record<string, unknown>;
                  } else if (typeof s.content === "string" && s.content.trim().startsWith("{")) {
                    try {
                      parsedContentObj = JSON.parse(s.content) as Record<string, unknown>;
                    } catch {
                      parsedContentObj = null;
                    }
                  }

                  const subTopics = Array.from(
                    new Set([
                      ...normalizeTopicList(s.subTopics),
                      ...normalizeTopicList(parsedContentObj?.subTopics ?? parsedContentObj?.topics),
                      ...normalizeTopicList(
                        typeof s.coreConcept === "string" && s.coreConcept.trim().startsWith("{")
                          ? s.coreConcept
                          : null
                      ),
                    ])
                  );

                  let conceptSummary = "";
                  if (typeof s.coreConcept === "string") {
                    const trimmedConcept = s.coreConcept.trim();
                    if (trimmedConcept && !trimmedConcept.startsWith("{") && !trimmedConcept.startsWith("[")) {
                      conceptSummary = stripHtml(trimmedConcept);
                    } else if (trimmedConcept.startsWith("{")) {
                      try {
                        const parsed = JSON.parse(trimmedConcept) as Record<string, unknown>;
                        const candidate = parsed.summary ?? parsed.description ?? parsed.coreConcept ?? parsed.concept;
                        if (typeof candidate === "string") conceptSummary = stripHtml(candidate).trim();
                      } catch {
                        conceptSummary = "";
                      }
                    }
                  }

                  return (
                    <div
                      key={s.id || idx}
                      className={`rounded-none sm:rounded-2xl border-y sm:border overflow-hidden shadow-xs transition-colors ${accent.card}`}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedSyllabusIdx(isExpanded ? null : idx)}
                        aria-expanded={isExpanded}
                        className={`w-full px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3 text-left transition-colors ${accent.headerHover}`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className={`w-7 h-7 rounded-lg border text-xs font-black flex items-center justify-center shrink-0 tabular-nums ${accent.badge}`}
                          >
                            {idx + 1}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 truncate">{s.title}</h3>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${accent.pill}`}
                          >
                            {subTopics.length} {subTopics.length === 1 ? "Topic" : "Topics"}
                          </span>
                          <span className="text-slate-500">
                            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className={`px-4 pb-4 pt-3 sm:px-5 sm:pb-5 border-t bg-white/75 space-y-2.5 ${accent.divider}`}>
                          {conceptSummary && (
                            <p className="text-xs text-slate-600 line-clamp-1">{conceptSummary}</p>
                          )}

                          {subTopics.length > 0 ? (
                            <ul className="space-y-1.5">
                              {subTopics.map((topic, tIdx) => (
                                <li key={tIdx} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                                  <span className={`mt-0.5 font-bold shrink-0 ${accent.bullet}`} aria-hidden="true">
                                    ✓
                                  </span>
                                  <span>{topic}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            !conceptSummary && (
                              <p className="text-xs text-slate-500 italic">No sub-topics listed for this module yet.</p>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

{/* TAB 3: OTHER RESOURCES */}
        {!loading && !error && portalTab === "resources" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-800 sm:text-base">
                  Study Materials &amp; Notes
                </h2>
                <p className="text-xs text-slate-500">
                  PDFs, audio tracks, and visual notes linked to your sessions
                </p>
              </div>
              <span className="text-xs font-medium tabular-nums text-slate-500">
                {allResources.length} {allResources.length === 1 ? "File" : "Files"}
              </span>
            </div>

            {allResources.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                No study materials attached to sessions yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {allResources.map((res) => (
                  <div
                    key={res.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 ${
                      res.isUnlocked
                        ? "border-slate-200 bg-white shadow-sm"
                        : "border-slate-200/80 bg-slate-100/70 opacity-75"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 tabular-nums">
                          Session {res.sessionNumber}
                        </span>
                        <span className="text-xs font-medium text-slate-500">
                          {res.mediaType.toUpperCase()}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 break-words">
                        {res.title}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {res.sessionTitle} • {res.source}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                      {res.isUnlocked ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setPreviewResource(res)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0B2447] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0044AA]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View Material
                          </button>
                          <a
                            href={res.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-700 hover:bg-slate-100"
                            aria-label={`Open ${res.title} in new tab`}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </>
                      ) : (
                        <span className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-500">
                          <Lock className="h-3.5 w-3.5" />
                          Locked
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Material Preview Modal */}
      {previewResource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={previewResource.title}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0044AA] tabular-nums">
                  Session {previewResource.sessionNumber} • {previewResource.source}
                </p>
                <h3 className="truncate text-sm font-bold text-slate-900">
                  {previewResource.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewResource(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Close material preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4">
              <ProtectedMediaViewer
                url={previewResource.url}
                mediaType={previewResource.mediaType}
                title={previewResource.title}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
