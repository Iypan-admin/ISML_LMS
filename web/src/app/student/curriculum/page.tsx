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

export default function StudentCurriculumPage() {
  const [sessions, setSessions] = useState<CurriculumSession[]>([]);
  const [meta, setMeta] = useState<CurriculumMeta>({
    courseName: "Language Mastery",
    batchName: "Active Batch",
    language: "English",
    level: "A1",
    unlockedUpTo: 1,
  });
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<LsrwKey>("listening");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadCurriculum() {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch("/api/portals/curriculum-sessions", {
          credentials: "include",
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
            payload.unlockedUpTo ??
              payload.completedLiveClasses ??
              payload.completedClasses ??
              payload.currentDay ??
              1
          )
        );

        // Group all rows by sessionNumber so each session appears ONCE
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
        }
        setMeta({
          courseName: String(payload.courseName ?? payload.course ?? "Language Mastery"),
          batchName: String(payload.batchName ?? payload.batch ?? "Active Batch"),
          language: String(payload.language ?? "English"),
          level: String(payload.level ?? "A1"),
          unlockedUpTo,
        });
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || "Unable to load curriculum sessions.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadCurriculum();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null,
    [sessions, selectedSessionId]
  );

  const activeSkills = activeSession?.lsrw?.[activeTab] ?? [];
  const activeSkill = activeSkills[0];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* 1. Top Session Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-[1600px] px-4 py-3.5 sm:px-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  LSRW Learning Workspace
                </h1>
                <p className="text-xs text-slate-500">
                  Unlocked up to Session {meta.unlockedUpTo}
                </p>
              </div>
            </div>

            {/* Course, Batch, Language, Level Badges */}
            <div
              className="flex flex-wrap items-center gap-2"
              aria-label="Course, Batch, Language and Level"
            >
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                {meta.courseName}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                <Users className="h-3.5 w-3.5 text-indigo-600" />
                {meta.batchName}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                <Globe className="h-3.5 w-3.5 text-indigo-600" />
                {meta.language}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white">
                <Layers className="h-3.5 w-3.5" />
                Level {meta.level}
              </span>
            </div>
          </div>

          {/* Session Pills (one per sessionNumber) */}
          {!loading && !error && sessions.length > 0 && (
            <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
              {sessions.map((s) => {
                const unlocked = Boolean(s.isUnlocked);
                const isSelected = activeSession?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      if (unlocked) {
                        setSelectedSessionId(s.id);
                      }
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      !unlocked
                        ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400"
                        : isSelected
                        ? "bg-slate-900 text-white shadow-sm"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {unlocked ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    <span>Session {s.sessionNumber}</span>
                    {!unlocked && <span className="text-[10px] opacity-75">(Locked)</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* Main Split-Pane Workspace */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6">
        {loading && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-16 text-sm text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            <span>Loading your curriculum workspace...</span>
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Could not load curriculum</p>
              <p className="mt-0.5 text-amber-800">{error}</p>
            </div>
          </div>
        )}

        {!loading && !error && !activeSession && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            No curriculum sessions available yet.
          </div>
        )}

        {!loading && !error && activeSession && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* 2. Left Pane: Concept & Questions */}
            <section
              aria-label="Concept and Questions"
              className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto lg:p-6"
            >
              <div className="border-b border-slate-100 pb-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  Session {activeSession.sessionNumber} • Concept &amp; Questions
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  {activeSession.title}
                </h2>
              </div>

              {/* Core Concept Callout */}
              {activeSession.coreConcept && (
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-800">
                    <Lightbulb className="h-4 w-4 text-indigo-600" />
                    Key Concept
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-indigo-950">
                    {activeSession.coreConcept}
                  </p>
                </div>
              )}

              {/* Structured CONCEPT blocks (KEY_CONCEPT, GRAMMAR_RULE, PRACTICE_Q, IMAGE, TEXT_NOTE, etc.) */}
              {activeSession.conceptBlocks.length > 0 && (
                <div className="space-y-4">
                  {activeSession.conceptBlocks.map((block, idx) => {
                    const blockType = String(block.type ?? "").toUpperCase();
                    const imgSrc = block.mediaUrl || block.url;
                    const bodyText = block.text || block.content || "";

                    const cardStyle =
                      blockType === "KEY_CONCEPT"
                        ? "border-indigo-200 bg-indigo-50/60"
                        : blockType === "GRAMMAR_RULE"
                        ? "border-emerald-200 bg-emerald-50/50"
                        : blockType === "PRACTICE_Q"
                        ? "border-amber-200 bg-amber-50/60"
                        : "border-slate-200 bg-slate-50/60";

                    return (
                      <div
                        key={block.id ?? idx}
                        className={`rounded-xl border p-4 ${cardStyle}`}
                      >
                        {(block.title || blockType) && (
                          <h4 className="text-sm font-bold text-slate-900">
                            {block.title ||
                              blockType
                                .replace(/_/g, " ")
                                .replace(/\b\w/g, (c) => c.toUpperCase())}
                          </h4>
                        )}
                        {bodyText && (
                          <div
                            className="prose prose-sm mt-2 max-w-none text-slate-700 [&_strong]:font-bold [&_strong]:text-slate-900 [&_ul]:list-disc [&_ul]:pl-5"
                            dangerouslySetInnerHTML={{ __html: bodyText }}
                          />
                        )}
                        {block.contentHtml && (
                          <div
                            className="prose prose-sm mt-2 max-w-none text-slate-700 [&_strong]:font-bold [&_strong]:text-slate-900 [&_ul]:list-disc [&_ul]:pl-5"
                            dangerouslySetInnerHTML={{ __html: block.contentHtml }}
                          />
                        )}
                        {imgSrc && (
                          <div className="mt-3">
                            {blockType === "IMAGE" || block.mediaType === "image" ? (
                              <img
                                src={imgSrc}
                                alt={block.title || "Lesson visual"}
                                draggable={false}
                                onContextMenu={(e) => e.preventDefault()}
                                className="max-h-72 rounded-lg border border-slate-200 object-cover select-none"
                              />
                            ) : block.mediaType === "audio" ? (
                              <audio
                                controls
                                controlsList="nodownload"
                                onContextMenu={(e) => e.preventDefault()}
                                className="w-full"
                                src={imgSrc}
                              />
                            ) : (
                              <video
                                controls
                                controlsList="nodownload"
                                onContextMenu={(e) => e.preventDefault()}
                                className="max-h-72 w-full rounded-lg border border-slate-200 bg-black"
                                src={imgSrc}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Grammar / Rules */}
              {activeSession.grammarRules && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
                    Grammar &amp; Rules
                  </h3>
                  <div
                    className="prose prose-sm mt-2 max-w-none text-slate-700"
                    dangerouslySetInnerHTML={{ __html: activeSession.grammarRules }}
                  />
                </div>
              )}

              {/* Vocabulary */}
              {activeSession.vocabulary && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Vocabulary
                  </h3>
                  <div
                    className="prose prose-sm mt-2 max-w-none text-slate-700"
                    dangerouslySetInnerHTML={{ __html: activeSession.vocabulary }}
                  />
                </div>
              )}

              {/* Formatted Lesson HTML */}
              {activeSession.contentHtml && (
                <div
                  className="prose prose-sm max-w-none text-slate-700"
                  dangerouslySetInnerHTML={{ __html: activeSession.contentHtml }}
                />
              )}

              {/* Practice Questions */}
              {activeSession.practiceQuestions && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-900">
                    <HelpCircle className="h-4 w-4 text-amber-600" />
                    Practice Questions
                  </h3>
                  <div
                    className="prose prose-sm mt-2 max-w-none text-amber-950"
                    dangerouslySetInnerHTML={{ __html: activeSession.practiceQuestions }}
                  />
                </div>
              )}

              {/* Session Media & PDF/Doc Downloads */}
              {activeSession.mediaUrl && (
                <div>
                  {activeSession.mediaType === "image" ? (
                    <img
                      src={activeSession.mediaUrl}
                      alt={activeSession.title}
                      draggable={false}
                      onContextMenu={(e) => e.preventDefault()}
                      className="max-h-80 rounded-xl border border-slate-200 object-cover select-none"
                    />
                  ) : activeSession.mediaType === "audio" ? (
                    <audio
                      controls
                      controlsList="nodownload"
                      onContextMenu={(e) => e.preventDefault()}
                      className="w-full"
                      src={activeSession.mediaUrl}
                    />
                  ) : (
                    <video
                      controls
                      controlsList="nodownload"
                      onContextMenu={(e) => e.preventDefault()}
                      className="max-h-80 w-full rounded-xl border border-slate-200 bg-black"
                      src={activeSession.mediaUrl}
                    />
                  )}
                </div>
              )}
            </section>

            {/* 3. Right Pane: Interactive LSRW Practice & Submissions */}
            <section
              aria-label="Interactive LSRW Practice"
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto lg:p-6"
            >
              {/* LSRW Tabs */}
              <div
                className="grid grid-cols-2 gap-2 border-b border-slate-200 pb-4 sm:flex sm:flex-wrap"
                role="tablist"
                aria-label="LSRW Practice Tabs"
              >
                {LSRW_TABS.map(({ key, label, icon: Icon }) => {
                  const isActive = activeTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(key)}
                      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                        isActive
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Active LSRW Content */}
              <div className="mt-5 flex-1 space-y-5">
                {activeSkills.length > 0 ? (
                  <div className="space-y-4">
                    {activeSkills.map((item, idx) => (
                      <div
                        key={idx}
                        className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                      >
                        {item.title && (
                          <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                        )}
                        {(item.instructions || item.description) && (
                          <div
                            className="prose prose-sm max-w-none text-slate-700 [&_strong]:font-bold [&_strong]:text-slate-900 [&_ul]:list-disc [&_ul]:pl-5"
                            dangerouslySetInnerHTML={{
                              __html: item.instructions || item.description || "",
                            }}
                          />
                        )}
                        {item.speakingPrompt && (
                          <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-3 text-sm text-indigo-950">
                            <span className="font-semibold">Speaking Prompt: </span>
                            {item.speakingPrompt}
                          </div>
                        )}
                        {item.contentHtml && (
                          <div
                            className="prose prose-sm max-w-none text-slate-700 [&_strong]:font-bold [&_strong]:text-slate-900 [&_ul]:list-disc [&_ul]:pl-5"
                            dangerouslySetInnerHTML={{ __html: item.contentHtml }}
                          />
                        )}
                        {(item.mediaUrl || item.downloadUrl) && (() => {
                          const url = item.mediaUrl || item.downloadUrl || "";
                          const lower = url.toLowerCase();
                          const isAudio =
                            item.mediaType === "audio" ||
                            activeTab === "listening" ||
                            /\.(mp3|wav|ogg|m4a|aac)(\?|$)/.test(lower);
                          const isImage =
                            item.mediaType === "image" ||
                            /\.(png|jpe?g|gif|webp|svg)(\?|$)/.test(lower);

                          return (
                            <div className="space-y-2 pt-1">
                              {isAudio ? (
                                <audio
                                  controls
                                  controlsList="nodownload"
                                  onContextMenu={(e) => e.preventDefault()}
                                  className="w-full"
                                  src={url}
                                />
                              ) : isImage ? (
                                <img
                                  src={url}
                                  alt={item.title || "Activity visual"}
                                  draggable={false}
                                  onContextMenu={(e) => e.preventDefault()}
                                  className="max-h-72 rounded-lg border border-slate-200 object-cover select-none"
                                />
                              ) : (
                                <iframe
                                  src={`${url}${url.includes("#") ? "&" : "#"}toolbar=0&navpanes=0`}
                                  title={item.title || "Activity Document"}
                                  onContextMenu={(e) => e.preventDefault()}
                                  className="h-72 w-full rounded-xl border border-slate-200 bg-white"
                                />
                              )}
                            </div>
                          );
                        })()}
                        {item.assignmentLink && (
                          <div className="pt-1">
                            <Link
                              href={item.assignmentLink}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                            >
                              Open Assignment
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">
                    Complete the {activeTab} activity for this session.
                  </p>
                )}

                {/* Writing: View-Only Prompt + Go to Assignments */}
                {activeTab === "writing" && (
                  <div className="pt-2">
                    <Link
                      href="/assignments"
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                    >
                      Go to Assignments →
                    </Link>
                  </div>
                )}

                {/* Speaking: AI Speaking Agent Prompt + Practice Button + Go to Assignments */}
                {activeTab === "speaking" && (
                  <div className="space-y-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
                    <p className="text-sm text-slate-700">
                      {activeSkill?.description ||
                        "Practice this session's speaking prompt with the AI Speaking Agent, then submit your speaking assignment."}
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Link
                        href="/speaking-practice"
                        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
                      >
                        <Sparkles className="h-4 w-4" />
                        Practice with AI Speaking Agent
                      </Link>

                      <Link
                        href="/assignments"
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                      >
                        Go to Assignments →
                      </Link>
                    </div>
                  </div>
                )}

                {/* Default Go to Assignments link for Listening & Reading */}
                {(activeTab === "listening" || activeTab === "reading") && (
                  <div className="pt-2">
                    <Link
                      href="/assignments"
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                    >
                      Go to Assignments
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
