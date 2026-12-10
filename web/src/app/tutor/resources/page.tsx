"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Headphones,
  FileText,
  PenTool,
  Mic,
  Sparkles,
  GraduationCap,
  Globe,
  Layers,
  AlertCircle,
  Loader2,
  HelpCircle,
  Lightbulb,
} from "lucide-react";

type LsrwKey = "listening" | "reading" | "writing" | "speaking";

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
}

interface LsrwSkillContent {
  title?: string;
  description?: string;
  instructions?: string;
  contentHtml?: string;
  mediaUrl?: string;
  mediaType?: "audio" | "video" | "image" | "pdf" | string;
  speakingPrompt?: string;
}

interface CurriculumSession {
  id: string;
  sessionNumber: number;
  title: string;
  coreConcept?: string;
  grammarRules?: string;
  vocabulary?: string;
  practiceQuestions?: string;
  contentHtml?: string;
  mediaUrl?: string;
  mediaType?: "audio" | "video" | "image" | "pdf" | string;
  conceptBlocks: ConceptBlock[];
  lsrw: Partial<Record<LsrwKey, LsrwSkillContent[]>>;
}

interface CurriculumMeta {
  courseName: string;
  language: string;
  level: string;
}

const LSRW_TABS: {
  key: LsrwKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "listening", label: "Listening", icon: Headphones },
  { key: "reading", label: "Reading", icon: FileText },
  { key: "writing", label: "Writing", icon: PenTool },
  { key: "speaking", label: "Speaking", icon: Mic },
];

const PROSE_CLASSES =
  "prose prose-sm max-w-none text-slate-700 [&_strong]:font-bold [&_strong]:text-slate-900 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5";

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

function normalizeSkillItem(raw: any): LsrwSkillContent {
  const mediaUrl =
    raw.fileUrl || raw.mediaUrl || raw.audioUrl || raw.pdfUrl || raw.url || "";
  const mediaType =
    raw.mediaType ||
    (mediaUrl.match(/\.(mp3|wav|ogg|m4a)(\?|$)/i)
      ? "audio"
      : mediaUrl.match(/\.(mp4|webm|mov)(\?|$)/i)
      ? "video"
      : mediaUrl.match(/\.(png|jpe?g|gif|webp|svg)(\?|$)/i)
      ? "image"
      : mediaUrl.match(/\.pdf(\?|$)/i)
      ? "pdf"
      : undefined);

  return {
    title: raw.title || raw.topic || undefined,
    description: raw.description || undefined,
    instructions: raw.instructions || raw.prompt || undefined,
    contentHtml: raw.contentHtml || raw.content || raw.html || undefined,
    mediaUrl: mediaUrl || undefined,
    mediaType,
    speakingPrompt: raw.speakingPrompt || raw.prompt || undefined,
  };
}

function groupRowsBySession(rows: any[]): CurriculumSession[] {
  const map = new Map<number, CurriculumSession>();

  rows.forEach((row: any, idx: number) => {
    const sessionNumber = Number(
      row.sessionNumber ?? row.session_number ?? row.order ?? idx + 1
    );
    if (!map.has(sessionNumber)) {
      map.set(sessionNumber, {
        id: String(row.id || `session-${sessionNumber}`),
        sessionNumber,
        title: row.sessionTitle || row.title || row.topic || `Session ${sessionNumber}`,
        conceptBlocks: [],
        lsrw: {},
      });
    }

    const session = map.get(sessionNumber)!;
    const rawSkill = String(row.skillType || row.skill || row.type || "")
      .trim()
      .toLowerCase();

    const parsedBlocks = tryParseJsonBlocks(row.content ?? row.contentHtml ?? row.blocks);
    if (rawSkill === "concept" || parsedBlocks) {
      if (parsedBlocks && parsedBlocks.length > 0) {
        session.conceptBlocks.push(...parsedBlocks);
      } else {
        session.conceptBlocks.push({
          id: row.id,
          type: "KEY_CONCEPT",
          title: row.title || row.topic,
          contentHtml: row.contentHtml || row.content || row.description,
          mediaUrl: row.fileUrl || row.mediaUrl,
        });
      }
      return;
    }

    if (
      rawSkill === "listening" ||
      rawSkill === "reading" ||
      rawSkill === "writing" ||
      rawSkill === "speaking"
    ) {
      const key = rawSkill as LsrwKey;
      if (!session.lsrw[key]) {
        session.lsrw[key] = [];
      }
      session.lsrw[key]!.push(normalizeSkillItem(row));
    }
  });

  return Array.from(map.values()).sort((a, b) => a.sessionNumber - b.sessionNumber);
}

function renderMediaPreview(mediaUrl?: string, mediaType?: string) {
  if (!mediaUrl) return null;
  const lower = mediaUrl.toLowerCase();
  const isAudio =
    mediaType === "audio" || /\.(mp3|wav|ogg|m4a)(\?|$)/i.test(lower);
  const isVideo =
    mediaType === "video" || /\.(mp4|webm|mov)(\?|$)/i.test(lower);
  const isImage =
    mediaType === "image" || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(lower);
  const isPdf = mediaType === "pdf" || /\.pdf(\?|$)/i.test(lower);

  if (isAudio) {
    return (
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
        <audio controls className="w-full" src={mediaUrl}>
          Your browser does not support the audio element.
        </audio>
      </div>
    );
  }
  if (isVideo) {
    return (
      <div className="rounded-xl overflow-hidden border border-slate-200 bg-black">
        <video controls className="w-full max-h-72" src={mediaUrl} />
      </div>
    );
  }
  if (isImage) {
    return (
      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
        <img
          src={mediaUrl}
          alt="Session resource"
          className="w-full max-h-80 object-contain"
        />
      </div>
    );
  }
  if (isPdf) {
    return (
      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
        <iframe
          src={mediaUrl}
          title="PDF Resource Preview"
          className="w-full h-80 border-0"
        />
      </div>
    );
  }
  return (
    <a
      href={mediaUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline"
    >
      <FileText className="w-3.5 h-3.5" />
      Open Attached Resource
    </a>
  );
}

export default function TutorResourcesPage() {
  const [sessions, setSessions] = useState<CurriculumSession[]>([]);
  const [meta, setMeta] = useState<CurriculumMeta>({
    courseName: "Assigned Course",
    language: "Language",
    level: "Level",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSessionNum, setSelectedSessionNum] = useState<number>(1);
  const [viewMode, setViewMode] = useState<"concept" | "lsrw">("concept");
  const [activeTab, setActiveTab] = useState<LsrwKey>("listening");

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    fetch("/api/portals/curriculum-sessions")
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to load curriculum (${r.status})`);
        return r.json();
      })
      .then((d) => {
        if (!mounted) return;
        const rawRows = Array.isArray(d?.data)
          ? d.data
          : Array.isArray(d?.sessions)
          ? d.sessions
          : Array.isArray(d)
          ? d
          : [];
        const grouped = groupRowsBySession(rawRows);
        setSessions(grouped);
        if (grouped.length > 0) {
          setSelectedSessionNum(grouped[0].sessionNumber);
        }
        const first = rawRows[0] || {};
        setMeta({
          courseName:
            d?.meta?.courseName ||
            first.courseName ||
            first.course ||
            "Assigned Course",
          language: d?.meta?.language || first.language || "Language",
          level: d?.meta?.level || first.level || "Level",
        });
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err?.message || "Unable to load curriculum sessions.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const activeSession = useMemo(
    () =>
      sessions.find((s) => s.sessionNumber === selectedSessionNum) ||
      sessions[0] ||
      null,
    [sessions, selectedSessionNum]
  );

  const activeSkillItems: LsrwSkillContent[] = useMemo(() => {
    if (!activeSession) return [];
    return activeSession.lsrw[activeTab] || [];
  }, [activeSession, activeTab]);

  if (loading) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] flex items-center justify-center p-6">
        <div className="flex items-center gap-2.5 text-sm font-bold text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          Loading Tutor LSRW Curriculum...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 p-6 text-center space-y-2 shadow-2xs">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-sm font-extrabold text-slate-900">
            Could not load curriculum
          </h2>
          <p className="text-xs text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] text-slate-900 flex flex-col">
      {/* ─── TOP SESSION BAR ─── */}
      <div className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-3.5 sticky top-0 z-20">
        <div className="w-full flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h1 className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
                  Tutor LSRW Teaching Resources
                </h1>
                <p className="text-[11px] text-slate-500 font-medium">
                  All sessions unlocked for lesson prep & live instruction
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                <GraduationCap className="w-3.5 h-3.5" />
                {meta.courseName}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Globe className="w-3.5 h-3.5" />
                {meta.language}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                <Layers className="w-3.5 h-3.5" />
                {meta.level}
              </span>
            </div>
          </div>

          {/* Session Pills */}
          {sessions.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {sessions.map((s) => {
                const isActive = s.sessionNumber === activeSession?.sessionNumber;
                return (
                  <button
                    key={s.sessionNumber}
                    type="button"
                    onClick={() => setSelectedSessionNum(s.sessionNumber)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                      isActive
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    Session {s.sessionNumber}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ─── FULL-WIDTH TABBED WORKSPACE ─── */}
      {!activeSession ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center max-w-md space-y-2">
            <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">
              No curriculum sessions found
            </p>
            <p className="text-xs text-slate-500">
              Sessions created in the Course Builder will appear here.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 w-full p-4 sm:p-6 flex flex-col gap-5">
          {/* Top-Level View Tabs */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-1.5 flex items-center gap-1.5 shadow-2xs w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setViewMode("concept")}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-2 ${
                viewMode === "concept"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Lesson Concept &amp; Notes
            </button>
            <button
              type="button"
              onClick={() => setViewMode("lsrw")}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-2 ${
                viewMode === "lsrw"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              LSRW Practice &amp; Materials
            </button>
          </div>

          {viewMode === "concept" ? (
            /* FULL WIDTH: LESSON CONCEPT & NOTES (A4/PDF-STYLE DOCUMENT SHEET) */
            <div className="w-full bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-10 space-y-6">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
                    Session {activeSession.sessionNumber} • {meta.courseName}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-0.5">
                    {activeSession.title}
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600">
                  Lesson Concept &amp; Notes
                </span>
              </div>

              {activeSession.conceptBlocks.length === 0 ? (
                <p className="text-sm text-slate-400 py-10 text-center">
                  No concept blocks added for this session yet.
                </p>
              ) : (
                <div className="space-y-6">
                  {activeSession.conceptBlocks.map((block, bIdx) => {
                    const blockType = String(block.type || "KEY_CONCEPT").toUpperCase();
                    const html = block.contentHtml || block.content || block.text || "";
                    const media = block.mediaUrl || block.url;

                    let borderAccent = "border-l-2 border-slate-300 pl-4";
                    let labelColor = "text-slate-600";
                    let IconComp = Sparkles;

                    if (blockType.includes("KEY_CONCEPT")) {
                      borderAccent = "border-l-4 border-indigo-500 pl-4";
                      labelColor = "text-indigo-700";
                      IconComp = Lightbulb;
                    } else if (blockType.includes("GRAMMAR")) {
                      borderAccent = "border-l-4 border-amber-500 pl-4";
                      labelColor = "text-amber-700";
                      IconComp = BookOpen;
                    } else if (blockType.includes("PRACTICE")) {
                      borderAccent = "border-l-4 border-emerald-500 pl-4";
                      labelColor = "text-emerald-700";
                      IconComp = HelpCircle;
                    }

                    return (
                      <section
                        key={block.id || bIdx}
                        className={`space-y-2 ${borderAccent}`}
                      >
                        <div className="flex items-center gap-2">
                          <IconComp className={`w-3.5 h-3.5 ${labelColor}`} />
                          <span
                            className={`text-[11px] font-black uppercase tracking-wider ${labelColor}`}
                          >
                            {blockType.replace(/_/g, " ")}
                          </span>
                          {block.title && (
                            <span className="text-sm font-bold text-slate-900">
                              — {block.title}
                            </span>
                          )}
                        </div>

                        {html && (
                          <div
                            className={PROSE_CLASSES}
                            dangerouslySetInnerHTML={{ __html: html }}
                          />
                        )}

                        {media &&
                          renderMediaPreview(
                            media,
                            blockType === "IMAGE" ? "image" : block.mediaType
                          )}
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* FULL WIDTH: LSRW PRACTICE & MATERIALS */
            <div className="w-full bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 flex flex-col gap-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-100 p-1.5 rounded-2xl">
                {LSRW_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.key;
                  const count = activeSession.lsrw[tab.key]?.length || 0;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                        isActive
                          ? "bg-white text-indigo-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                      {count > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-indigo-50 text-indigo-700">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-4">
                {activeSkillItems.length === 0 ? (
                  <p className="text-xs text-slate-400 py-10 text-center">
                    No {activeTab} items configured for Session{" "}
                    {activeSession.sessionNumber}.
                  </p>
                ) : (
                  activeSkillItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 bg-slate-50/60 space-y-3"
                    >
                      {item.title && (
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {item.title}
                        </h3>
                      )}

                      {item.contentHtml && (
                        <div
                          className={PROSE_CLASSES}
                          dangerouslySetInnerHTML={{ __html: item.contentHtml }}
                        />
                      )}

                      {!item.contentHtml && item.instructions && (
                        <p className="text-xs text-slate-700 whitespace-pre-line">
                          {item.instructions}
                        </p>
                      )}

                      {item.mediaUrl &&
                        renderMediaPreview(item.mediaUrl, item.mediaType)}

                      {activeTab === "speaking" && item.speakingPrompt && (
                        <div className="p-3.5 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-900 space-y-1">
                          <span className="font-black text-[10px] uppercase tracking-wider text-violet-700">
                            Speaking Prompt
                          </span>
                          <p className="font-medium">{item.speakingPrompt}</p>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
