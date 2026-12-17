"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import SpeakingPronunciationLab from "@/components/assignments/SpeakingPronunciationLab";
import VirtualLanguageKeyboard from "@/components/assignments/VirtualLanguageKeyboard";
import { fastFetch, resilientFetch } from "@/lib/fastCache";
import {
  Headphones,
  FileText,
  PenTool,
  Mic,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  Upload,
  Send,
  GraduationCap,
  Layers,
  ClipboardCheck,
  Clock,
  Camera,
} from "lucide-react";

type LsrwKey = "listening" | "reading" | "writing" | "speaking";

interface AssessmentQuestion {
  id?: string;
  type: "MCQ" | "WRITTEN";
  prompt: string;
  options?: string[];
  correctIndex?: number;
}

interface LsrwItem {
  id: string;
  title?: string;
  description?: string;
  instructions?: string;
  contentHtml?: string;
  mediaUrl?: string;
  fileUrl?: string;
  referenceAudioUrl?: string;
  mediaType?: string;
  speakingPrompt?: string;
  questions?: AssessmentQuestion[];
}

interface CurriculumSession {
  id: string;
  sessionNumber: number;
  title: string;
  isUnlocked: boolean;
  skillItems: Record<LsrwKey, LsrwItem[]>;
}

interface CurriculumMeta {
  courseName: string;
  batchName: string;
  language: string;
  level: string;
  unlockedUpTo: number;
}

const LSRW_LABS: {
  key: LsrwKey;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  cardActive: string;
  cardIdle: string;
  iconBg: string;
}[] = [
  {
    key: "listening",
    label: "Listening Lab",
    subtitle: "Audio comprehension & summary",
    icon: Headphones,
    cardActive: "border-sky-400 bg-sky-50/90 ring-2 ring-sky-200",
    cardIdle: "border-slate-200 bg-white hover:border-sky-200 hover:bg-sky-50/40",
    iconBg: "bg-sky-100 text-sky-700",
  },
  {
    key: "reading",
    label: "Reading Lab",
    subtitle: "Passage & document analysis",
    icon: FileText,
    cardActive: "border-emerald-400 bg-emerald-50/90 ring-2 ring-emerald-200",
    cardIdle: "border-slate-200 bg-white hover:border-emerald-200 hover:bg-emerald-50/40",
    iconBg: "bg-emerald-100 text-emerald-700",
  },
  {
    key: "writing",
    label: "Writing Lab",
    subtitle: "Essay drafting & file upload",
    icon: PenTool,
    cardActive: "border-amber-400 bg-amber-50/90 ring-2 ring-amber-200",
    cardIdle: "border-slate-200 bg-white hover:border-amber-200 hover:bg-amber-50/40",
    iconBg: "bg-amber-100 text-amber-700",
  },
  {
    key: "speaking",
    label: "Speaking Lab",
    subtitle: "AI Speaking Agent & notes",
    icon: Mic,
    cardActive: "border-violet-400 bg-violet-50/90 ring-2 ring-violet-200",
    cardIdle: "border-slate-200 bg-white hover:border-violet-200 hover:bg-violet-50/40",
    iconBg: "bg-violet-100 text-violet-700",
  },
];

function isJsonBlockArray(raw: unknown): boolean {
  if (Array.isArray(raw)) return true;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        return Array.isArray(JSON.parse(trimmed));
      } catch {
        return false;
      }
    }
  }
  return false;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export default function StudentAssignmentsStudioPage() {
  const [sessions, setSessions] = useState<CurriculumSession[]>([]);
  const [meta, setMeta] = useState<CurriculumMeta>({
    courseName: "Language Mastery",
    batchName: "Active Batch",
    language: "English",
    level: "A1",
    unlockedUpTo: 1,
  });
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [activeLab, setActiveLab] = useState<LsrwKey>("listening");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, Record<number, number>>>({});
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, string>>({});
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [submittedKeys, setSubmittedKeys] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const submitIdemKeyRef = useRef<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;

    let hasHydrated = false;
    let latestSessionsJson: any = null;
    let latestSubJson: any = null;

    const applyPayload = (json: any, subJson: any) => {
      if (cancelled || !json) return;
      hasHydrated = true;
      setLoading(false);
      setError(null);

        const payload = json?.data ?? json ?? {};
        const rawRows: any[] = Array.isArray(payload)
          ? payload
          : Array.isArray(payload.sessions)
          ? payload.sessions
          : [];

        const unlockedUpTo = Math.max(
          1,
          Number(
            payload.unlockedSessionNumber ??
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
              isUnlocked: isRowUnlocked,
              skillItems: {
                listening: [],
                reading: [],
                writing: [],
                speaking: [],
              },
            });
          }

          const session = grouped.get(sessionNumber)!;
          if (typeof row.isUnlocked === "boolean") {
            session.isUnlocked = session.isUnlocked || row.isUnlocked;
          }

          const skillKey = String(
            row.skillType ?? row.skill ?? row.type ?? row.lsrwType ?? ""
          )
            .trim()
            .toLowerCase() as LsrwKey;

          const rawContent =
            row.contentHtml ?? row.lessonContent ?? row.content ?? row.html ?? "";

          if (
            (skillKey === "listening" ||
              skillKey === "reading" ||
              skillKey === "writing" ||
              skillKey === "speaking") &&
            !(skillKey === "reading" && isJsonBlockArray(rawContent))
          ) {
            let parsedQuestions: AssessmentQuestion[] = [];
            if (Array.isArray(row.questions)) {
              parsedQuestions = row.questions;
            } else if (typeof row.questions === "string" && row.questions.trim().startsWith("[")) {
              try {
                const q = JSON.parse(row.questions);
                if (Array.isArray(q)) parsedQuestions = q;
              } catch {
                // ignore invalid JSON
              }
            }

            session.skillItems[skillKey].push({
              id: String(row.id ?? row._id ?? `${sessionNumber}-${skillKey}-${idx}`),
              title: row.title ?? `${skillKey.charAt(0).toUpperCase() + skillKey.slice(1)} Lab`,
              description: row.description ?? row.prompt ?? "",
              instructions: row.instructions ?? "",
              contentHtml: String(rawContent ?? ""),
              mediaUrl: row.fileUrl ?? row.mediaUrl ?? row.audioUrl ?? row.videoUrl ?? "",
              fileUrl: row.fileUrl ?? row.mediaUrl ?? "",
              referenceAudioUrl: row.referenceAudioUrl ?? "",
              mediaType: row.mediaType ?? (skillKey === "listening" ? "audio" : ""),
              speakingPrompt: row.speakingPrompt ?? "",
              questions: parsedQuestions,
            });
          }
        });

        const normalized = Array.from(grouped.values())
          .filter((s) => s.isUnlocked || s.sessionNumber <= unlockedUpTo)
          .sort((a, b) => a.sessionNumber - b.sessionNumber);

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

        // Restore already-submitted LSRW labs from DB so Submit stays disabled
        const existingSubs: any[] = Array.isArray(subJson?.data)
          ? subJson.data
          : Array.isArray(subJson?.submissions)
          ? subJson.submissions
          : Array.isArray(subJson)
          ? subJson
          : [];
        if (existingSubs.length > 0) {
          const nextSubmitted: Record<string, boolean> = {};
          const nextAnswers: Record<string, string> = {};
          const nextFiles: Record<string, string> = {};
          existingSubs.forEach((s: any) => {
            const sNum = Number(s.sessionNumber ?? s.session_number ?? 1);
            const sk = String(s.skillType ?? s.skill ?? s.type ?? "").trim().toLowerCase();
            if (!sk) return;
            const k = `session-${sNum}:${sk}`;
            nextSubmitted[k] = true;
            if (s.answerText || s.submittedText) {
              nextAnswers[k] = String(s.answerText || s.submittedText);
            }
            if (s.fileUrl) {
              nextFiles[k] = String(s.fileUrl);
            }
          });
          setSubmittedKeys((prev) => ({ ...nextSubmitted, ...prev }));
          setAnswers((prev) => ({ ...nextAnswers, ...prev }));
          setUploadedFiles((prev) => ({ ...nextFiles, ...prev }));
        }
      };

    fastFetch("/api/portals/curriculum-sessions", (json) => {
      latestSessionsJson = json;
      applyPayload(latestSessionsJson, latestSubJson);
    });

    fastFetch("/api/portals/assignments", (subJson) => {
      latestSubJson = subJson;
      if (latestSessionsJson) {
        applyPayload(latestSessionsJson, latestSubJson);
      }
    });

    // Fallback: if neither cache nor fastFetch resolved within 10s, stop spinner
    const timeout = setTimeout(() => {
      if (!cancelled && !hasHydrated) {
        setLoading(false);
      }
    }, 10000);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null,
    [sessions, selectedSessionId]
  );

  const completedLabsCount = useMemo(() => {
    if (!activeSession) return 0;
    return LSRW_LABS.filter((l) => submittedKeys[`${activeSession.id}:${l.key}`]).length;
  }, [activeSession, submittedKeys]);

  const labKey = activeSession ? `${activeSession.id}:${activeLab}` : "";
  const activeItems = activeSession ? activeSession.skillItems[activeLab] : [];

  async function uploadFile(file: File, skill: LsrwKey) {
    if (!activeSession) return;
    const key = `${activeSession.id}:${skill}`;

    try {
      setUploadingKey(key);
      setToast(null);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("sessionId", activeSession.id);
      formData.append("sessionNumber", String(activeSession.sessionNumber));
      formData.append("skillType", skill.toUpperCase());

      const res = await fetch("/api/portals/upload", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      if (!res.ok) {
        throw new Error(`Upload failed (${res.status})`);
      }

      const data = await res.json().catch(() => ({}));
      const fileUrl = data?.url ?? data?.fileUrl ?? file.name;
      setUploadedFiles((prev) => ({ ...prev, [key]: String(fileUrl) }));
      setToast({ type: "success", message: `Uploaded "${file.name}" successfully.` });
    } catch (err: any) {
      setToast({
        type: "error",
        message: err?.message || "Failed to upload file.",
      });
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleFileInput(e: React.ChangeEvent<HTMLInputElement>, skill: LsrwKey) {
    const file = e.target.files?.[0];
    if (file) {
      await uploadFile(file, skill);
    }
    e.target.value = "";
  }

  async function handleSubmitLab(skill: LsrwKey) {
    if (!activeSession) return;
    const key = `${activeSession.id}:${skill}`;
    if (submittedKeys[key] || submittingKey === key || submitIdemKeyRef.current[key]) return;
    const rawAnswerText = answers[key] ?? "";
    const fileUrl = uploadedFiles[key] ?? "";
    const selectedMcqs = mcqAnswers[key] ?? {};
    const mcqEntries = Object.entries(selectedMcqs);

    const answerText =
      rawAnswerText.trim() || mcqEntries.length > 0
        ? [
            mcqEntries.length > 0
              ? `MCQ Responses: ${mcqEntries.map(([qIdx, optIdx]) => `Q${Number(qIdx) + 1}=Option ${optIdx + 1}`).join(", ")}`
              : "",
            rawAnswerText.trim(),
          ]
            .filter(Boolean)
            .join("\n\n")
        : "";

    if (!answerText.trim() && !fileUrl) {
      setToast({
        type: "error",
        message: "Please enter your response or upload a file before submitting.",
      });
      return;
    }

    const idemKey = `sub-${activeSession.id}-${skill}-${Date.now()}`;
    submitIdemKeyRef.current[key] = idemKey;

    try {
      setSubmittingKey(key);
      setToast(null);
      const res = await resilientFetch("/api/portals/assignments", {
        method: "POST",
        credentials: "include",
        idempotencyKey: idemKey,
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify({
          sessionId: activeSession.id,
          sessionNumber: activeSession.sessionNumber,
          skillType: skill.toUpperCase(),
          answerText,
          fileUrl: fileUrl || undefined,
        }),
      });

      if (!res.ok) {
        throw new Error(`Submission failed (${res.status})`);
      }

      setSubmittedKeys((prev) => ({ ...prev, [key]: true }));
      setToast({
        type: "success",
        message: `Session ${activeSession.sessionNumber} ${skill.toUpperCase()} lab submitted!`,
      });
    } catch (err: any) {
      setToast({
        type: "error",
        message: err?.message || "Could not submit assignment.",
      });
    } finally {
      delete submitIdemKeyRef.current[key];
      setSubmittingKey(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50/70 text-slate-900">
      {/* 1. Top Studio Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-[1440px] px-4 py-3.5 sm:px-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  LSRW Practice Studio
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                    <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                    {meta.courseName}
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                    <Layers className="h-3 w-3" />
                    Level {meta.level}
                  </span>
                </div>
              </div>
            </div>

            {/* Session Completion Progress */}
            {activeSession && (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
                <div className="text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Session {activeSession.sessionNumber} Progress
                  </p>
                  <p className="text-xs font-bold text-slate-900">
                    {completedLabsCount}/4 Labs Completed
                  </p>
                </div>
                <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${(completedLabsCount / 4) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Session Pills */}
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
                        setToast(null);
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

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {toast && (
          <div
            className={`mb-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
              toast.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            )}
            <span>{toast.message}</span>
          </div>
        )}

        {loading && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-16 text-sm text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            <span>Loading LSRW Practice Studio...</span>
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Could not load assignments</p>
              <p className="mt-0.5 text-amber-800">{error}</p>
            </div>
          </div>
        )}

        {!loading && !error && activeSession && (
          <div className="space-y-6">
            {/* 2. 4 Sleek Lab Selector Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {LSRW_LABS.map(({ key, label, subtitle, icon: Icon, cardActive, cardIdle, iconBg }) => {
                const isActive = activeLab === key;
                const isDone = Boolean(submittedKeys[`${activeSession.id}:${key}`]);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveLab(key)}
                    className={`flex items-start justify-between rounded-2xl border p-4 text-left transition-all ${
                      isActive ? cardActive : cardIdle
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBg}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{label}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isDone
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {isDone ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" />
                          Submitted
                        </>
                      ) : (
                        <>
                          <Clock className="h-3 w-3" />
                          Pending
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 3. Spacious 2-Column Split-Pane Workspace */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Pane: Prompt & View-Only Media */}
              <section
                aria-label="Lab Prompt and Materials"
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6 lg:p-6"
              >
                <div className="border-b border-slate-100 pb-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Session {activeSession.sessionNumber} • {activeLab} Prompt
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold capitalize text-slate-900">
                    {activeLab} Lab Materials
                  </h2>
                </div>

                {activeItems.length > 0 ? (
                  <div className="space-y-4">
                    {activeItems.map((item) => {
                      const url = item.mediaUrl || "";
                      const lower = url.toLowerCase();
                      const isAudio =
                        item.mediaType === "audio" ||
                        activeLab === "listening" ||
                        /\.(mp3|wav|ogg|m4a|aac)(\?|$)/.test(lower);
                      const isImage =
                        item.mediaType === "image" ||
                        /\.(png|jpe?g|gif|webp|svg)(\?|$)/.test(lower);

                      return (
                        <div
                          key={item.id}
                          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                        >
                          {item.title && (
                            <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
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
                            <div className="rounded-lg border border-violet-200 bg-violet-50/70 p-3 text-sm text-violet-950">
                              <span className="font-semibold">Speaking Prompt: </span>
                              {item.speakingPrompt}
                            </div>
                          )}
                          {item.contentHtml && (() => {
                            const raw = String(item.contentHtml).trim();
                            if (raw.startsWith("{")) {
                              try {
                                const parsed = JSON.parse(raw);
                                const concept = parsed?.coreConcept || parsed?.concept || "";
                                const topics: string[] = Array.isArray(parsed?.subTopics) ? parsed.subTopics : [];
                                return (
                                  <div className="space-y-2.5 text-sm text-slate-700">
                                    {concept && (
                                      <p className="leading-relaxed text-slate-800">{concept}</p>
                                    )}
                                    {topics.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {topics.map((t, idx) => (
                                          <span
                                            key={idx}
                                            className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700"
                                          >
                                            {t}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              } catch {
                                // fallback below
                              }
                            }
                            return (
                              <div
                                className="prose prose-sm max-w-none text-slate-700 [&_strong]:font-bold [&_strong]:text-slate-900 [&_ul]:list-disc [&_ul]:pl-5"
                                dangerouslySetInnerHTML={{ __html: item.contentHtml }}
                              />
                            );
                          })()}
                          {url && (
                            <div className="pt-1">
                              {isAudio ? (
                                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3">
                                  <audio
                                    controls
                                    controlsList="nodownload"
                                    onContextMenu={(e) => e.preventDefault()}
                                    className="w-full"
                                    src={url}
                                  />
                                </div>
                              ) : isImage ? (
                                <img
                                  src={url}
                                  alt={item.title || "Lab visual"}
                                  draggable={false}
                                  onContextMenu={(e) => e.preventDefault()}
                                  className="max-h-80 rounded-lg border border-slate-200 object-cover select-none"
                                />
                              ) : (
                                <iframe
                                  src={`${url}${url.includes("#") ? "&" : "#"}toolbar=0&navpanes=0`}
                                  title={item.title || "Lab Document"}
                                  onContextMenu={(e) => e.preventDefault()}
                                  className="h-80 w-full rounded-xl border border-slate-200 bg-white"
                                />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
                    No LSRW assessments available yet. Complete a live class or check back after your Academic Manager publishes session tasks.
                  </div>
                )}
              </section>

              {/* Right Pane: Clean Answer / Submission Workspace */}
              <section
                aria-label="Answer and Submission Workspace"
                className="flex flex-col justify-between space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6 lg:p-6"
              >
                <div className="space-y-4">
                  <div className="border-b border-slate-100 pb-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Your Workspace
                    </p>
                    <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                      {activeLab === "listening"
                        ? "Summary & Listening Response"
                        : activeLab === "reading"
                        ? "Comprehension Answer"
                        : activeLab === "writing"
                        ? "Essay & File Submission"
                        : "AI Speaking Practice & Notes"}
                    </h2>
                  </div>

                  {/* Speaking Lab: 1-on-1 AI Speaking Coach Launch Card */}
                  {activeLab === "speaking" && (
                    <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50/80 via-white to-red-50/60 p-5 shadow-xs">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h3 className="text-sm font-extrabold text-rose-950">
                            1-on-1 AI Speaking Coach
                          </h3>
                          <p className="mt-0.5 text-xs text-rose-800/90">
                            Talk live with your personal AI language coach — practice real-time 1-on-1 conversation, fluency, and confidence.
                          </p>
                        </div>
                        <Link
                          href="/speaking-practice"
                          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-rose-700"
                        >
                          <Sparkles className="h-4 w-4" />
                          Start 1-on-1 AI Coach Session →
                        </Link>
                      </div>
                    </div>
                  )}

                  {activeLab === "speaking" && (
                    <SpeakingPronunciationLab
                      referenceText={
                        activeItems[0]?.speakingPrompt ||
                        (activeItems[0] as any)?.htmlContent ||
                        (activeItems[0] as any)?.content ||
                        ""
                      }
                      referenceAudioUrl={
                        activeItems[0]?.referenceAudioUrl ||
                        activeItems[0]?.mediaUrl ||
                        activeItems[0]?.fileUrl ||
                        null
                      }
                      onResultReady={(summary, recordedAudioUrl) => {
                        setAnswers((prev) => ({
                          ...prev,
                          [labKey]: prev[labKey]?.trim()
                            ? `${prev[labKey]}\n\n${summary}`
                            : summary,
                        }));
                        if (recordedAudioUrl) {
                          setUploadedFiles((prev) => ({
                            ...prev,
                            [labKey]: recordedAudioUrl,
                          }));
                        }
                      }}
                    />
                  )}

                  {/* Session Assessment Questions (MCQ with instant feedback & Written prompts) */}
                  {activeItems.some((item) => (item.questions?.length ?? 0) > 0) && (() => {
                    const allQuestions = activeItems.flatMap((item) => item.questions ?? []);
                    const mcqQuestions = allQuestions.filter((q) => q.type === "MCQ" && Array.isArray(q.options));
                    const selectedMap = mcqAnswers[labKey] ?? {};
                    const answeredMcqCount = mcqQuestions.filter((_, idx) => selectedMap[idx] !== undefined).length;
                    const correctMcqCount = mcqQuestions.filter(
                      (q, idx) => selectedMap[idx] !== undefined && selectedMap[idx] === q.correctIndex
                    ).length;

                    return (
                      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Assessment Questions ({allQuestions.length})
                          </h3>
                          {mcqQuestions.length > 0 && answeredMcqCount > 0 && (
                            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                              MCQ Score: {correctMcqCount} / {mcqQuestions.length}
                            </span>
                          )}
                        </div>
                        <div className="space-y-3">
                          {allQuestions.map((q, qIdx) => {
                            if (q.type === "MCQ" && Array.isArray(q.options)) {
                              const mcqIdx = mcqQuestions.indexOf(q);
                              const chosen = selectedMap[mcqIdx];
                              const isAnswered = chosen !== undefined;
                              const isCorrect = isAnswered && chosen === q.correctIndex;
                              return (
                                <div key={q.id || qIdx} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                                  <p className="text-sm font-semibold text-slate-900">
                                    {qIdx + 1}. {q.prompt}
                                  </p>
                                  <div className="space-y-1.5">
                                    {q.options.map((opt, optIdx) => {
                                      const isSelected = chosen === optIdx;
                                      const showCorrect = isAnswered && optIdx === q.correctIndex;
                                      const showWrong = isSelected && !isCorrect;
                                      return (
                                        <button
                                          key={optIdx}
                                          type="button"
                                          disabled={submittedKeys[labKey]}
                                          onClick={() =>
                                            setMcqAnswers((prev) => ({
                                              ...prev,
                                              [labKey]: { ...(prev[labKey] ?? {}), [mcqIdx]: optIdx },
                                            }))
                                          }
                                          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                                            showCorrect
                                              ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                                              : showWrong
                                              ? "border-rose-400 bg-rose-50 text-rose-900"
                                              : isSelected
                                              ? "border-indigo-400 bg-indigo-50 text-indigo-900"
                                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                          }`}
                                        >
                                          <span>{opt}</span>
                                          {showCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                                          {showWrong && <AlertCircle className="h-4 w-4 text-rose-600" />}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            }
                            return (
                              <div key={q.id || qIdx} className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                                <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                                  Written Prompt {qIdx + 1}
                                </p>
                                <p className="mt-1 text-sm font-medium text-slate-900">{q.prompt}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Textarea */}
                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="studio-answer"
                        className="text-xs font-semibold uppercase tracking-wide text-slate-700"
                      >
                        {activeLab === "listening"
                          ? "Summary / Answer"
                          : activeLab === "reading"
                          ? "Comprehension Answer"
                          : activeLab === "writing"
                          ? "Essay Editor"
                          : "Speaking Notes"}
                      </label>
                      {activeLab === "writing" && (
                        <span className="text-xs font-medium text-slate-500">
                          {countWords(answers[labKey] ?? "")} words
                        </span>
                      )}
                    </div>
                    <textarea
                      id="studio-answer"
                      rows={activeLab === "writing" ? 9 : 6}
                      value={answers[labKey] ?? ""}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [labKey]: e.target.value }))
                      }
                      placeholder={
                        activeLab === "writing"
                          ? "Write your essay or response here..."
                          : `Enter your ${activeLab} response here...`
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    {activeLab === "writing" && (
                      <VirtualLanguageKeyboard
                        courseLanguage={meta.language}
                        onInsert={(text) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [labKey]: (prev[labKey] ?? "") + text,
                          }))
                        }
                        onBackspace={() =>
                          setAnswers((prev) => ({
                            ...prev,
                            [labKey]: (prev[labKey] ?? "").slice(0, -1),
                          }))
                        }
                      />
                    )}
                  </div>

                  {/* Drag-and-Drop File Upload + Take Photo (Camera) — Writing only */}
                  {activeLab === "writing" && (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                      <label
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const file = e.dataTransfer.files?.[0];
                          if (file) uploadFile(file, activeLab);
                        }}
                        className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/30"
                      >
                        {uploadingKey === labKey ? (
                          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                        ) : (
                          <Upload className="h-5 w-5 text-indigo-600" />
                        )}
                        <span className="text-xs font-semibold text-slate-700">
                          {uploadingKey === labKey
                            ? "Uploading..."
                            : "Drag & drop or click to upload Answer File"}
                        </span>
                        <input
                          type="file"
                          className="hidden"
                          disabled={uploadingKey === labKey}
                          onChange={(e) => handleFileInput(e, activeLab)}
                        />
                      </label>

                      {activeLab === "writing" && (
                        <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/60 px-5 py-4 text-center transition-colors hover:border-amber-400 hover:bg-amber-50">
                          <Camera className="h-5 w-5 text-amber-700" />
                          <span className="text-xs font-semibold text-amber-900">
                            Take Photo (Camera)
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            disabled={uploadingKey === labKey}
                            onChange={(e) => handleFileInput(e, activeLab)}
                          />
                        </label>
                      )}
                    </div>
                  )}

                  {uploadedFiles[labKey] && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-emerald-700">
                        Attached file: {uploadedFiles[labKey]}
                      </p>
                      {/\.(png|jpe?g|gif|webp)(\?|$)/i.test(uploadedFiles[labKey]) && (
                        <img
                          src={uploadedFiles[labKey]}
                          alt="Uploaded notebook preview"
                          className="max-h-48 rounded-xl border border-slate-200 object-cover"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Submit Button */}
                <div className="flex items-center justify-end border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    disabled={submittingKey === labKey || !!submittedKeys[labKey]}
                    onClick={() => handleSubmitLab(activeLab)}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors ${
                      submittedKeys[labKey]
                        ? "bg-emerald-600 text-white opacity-80 cursor-not-allowed"
                        : "bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                    }`}
                  >
                    {submittingKey === labKey ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : submittedKeys[labKey] ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span>
                      {submittedKeys[labKey] ? "Submitted" : "Submit Answer"}
                    </span>
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
