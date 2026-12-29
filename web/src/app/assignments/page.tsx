"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import SpeakingPronunciationLab from "@/components/assignments/SpeakingPronunciationLab";
import { getTabToken } from "@/lib/tabSession";
import LanguageVirtualKeyboard, {
  normalizeKeyboardLanguage,
} from "@/components/assignments/LanguageVirtualKeyboard";
import VirtualLanguageKeyboard from "@/components/assignments/VirtualLanguageKeyboard";
import InAppDocumentPreviewModal from "@/components/common/InAppDocumentPreviewModal";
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
  Eye,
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
    cardActive: "border-2 border-[#0D1B3E] bg-[#E0F2FE] shadow-[4px_4px_0px_#0D1B3E]",
    cardIdle: "border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#E0F2FE]/60",
    iconBg: "bg-[#E0F2FE] text-[#0D1B3E] border-2 border-[#0D1B3E]",
  },
  {
    key: "reading",
    label: "Reading Lab",
    subtitle: "Passage & document analysis",
    icon: FileText,
    cardActive: "border-2 border-[#0D1B3E] bg-[#D1FAE5] shadow-[4px_4px_0px_#0D1B3E]",
    cardIdle: "border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#D1FAE5]/60",
    iconBg: "bg-[#D1FAE5] text-[#0D1B3E] border-2 border-[#0D1B3E]",
  },
  {
    key: "writing",
    label: "Writing Lab",
    subtitle: "Essay drafting & file upload",
    icon: PenTool,
    cardActive: "border-2 border-[#0D1B3E] bg-[#FEF3C7] shadow-[4px_4px_0px_#0D1B3E]",
    cardIdle: "border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7]/60",
    iconBg: "bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E]",
  },
  {
    key: "speaking",
    label: "Speaking Lab",
    subtitle: "AI Speaking Agent & notes",
    icon: Mic,
    cardActive: "border-2 border-[#0D1B3E] bg-[#EDE9FE] shadow-[4px_4px_0px_#0D1B3E]",
    cardIdle: "border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#EDE9FE]/60",
    iconBg: "bg-[#EDE9FE] text-[#0D1B3E] border-2 border-[#0D1B3E]",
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
  const [enrolledLanguage, setEnrolledLanguage] = useState<string>("French");
  const [showVirtualKeyboard, setShowVirtualKeyboard] = useState<boolean>(false);
  const answerTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let active = true;
    const token = getTabToken();
    if (!token) return;
    fetch("/api/portals/retail-status", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json) return;
        const data = json?.data || json;
        const rawLang =
          data?.language ||
          data?.enrolledCourse?.language ||
          data?.enrolledCourse?.name ||
          (Array.isArray(data?.enrolledCourses) &&
            (data.enrolledCourses[0]?.language || data.enrolledCourses[0]?.name)) ||
          data?.enrolledBatch?.name ||
          "";
        if (rawLang) {
          setEnrolledLanguage(normalizeKeyboardLanguage(rawLang));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleInsertVirtualChar = (char: string) => {
    const activeEl = document.activeElement;
    const el =
      activeEl instanceof HTMLTextAreaElement || activeEl instanceof HTMLInputElement
        ? activeEl
        : answerTextareaRef.current;
    if (!el) {
      const current = answers[activeLab] ?? "";
      setAnswers((prev) => ({ ...prev, [activeLab]: current + char }));
      return;
    }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const nextVal = el.value.slice(0, start) + char + el.value.slice(end);
    const proto =
      el instanceof HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (nativeSetter) {
      nativeSetter.call(el, nextVal);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      el.value = nextVal;
    }
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + char.length, start + char.length);
    });
  };
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, Record<number, number>>>({});
  const [writtenAnswers, setWrittenAnswers] = useState<Record<string, Record<number, string>>>({});
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, string>>({});
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [submittedKeys, setSubmittedKeys] = useState<Record<string, boolean>>({});
  const [submissionsMeta, setSubmissionsMeta] = useState<
    Record<string, { status: string; score?: number | null; tutorFeedback?: string | null }>
  >({});
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title?: string } | null>(null);
  const [showResultsView, setShowResultsView] = useState(false);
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
        const rawRows: any[] = Array.isArray(json?.sessions)
          ? json.sessions
          : Array.isArray(payload?.sessions)
          ? payload.sessions
          : Array.isArray(json?.data)
          ? json.data
          : Array.isArray(payload)
          ? payload
          : [];

        const unlockedUpTo = Math.max(
          1,
          Number(
            json?.unlockedSessionNumber ??
              payload?.unlockedSessionNumber ??
              payload?.unlockedUpTo ??
              payload?.completedLiveClasses ??
              payload?.completedClasses ??
              payload?.currentDay ??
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

          let displayContent = String(rawContent ?? "");
          let v2Questions: AssessmentQuestion[] = [];
          let v2AudioUrl = "";
          const lsrwMarker = "<!--ISML_LSRW_V2-->";
          if (typeof rawContent === "string") {
            const trimmedRaw = rawContent.trim();
            const jsonCandidate = trimmedRaw.includes(lsrwMarker)
              ? trimmedRaw.slice(trimmedRaw.indexOf(lsrwMarker) + lsrwMarker.length).trim()
              : trimmedRaw.startsWith("{") && trimmedRaw.includes('"questions"')
                ? trimmedRaw
                : "";
            if (jsonCandidate) {
              try {
                const parsedV2 = JSON.parse(jsonCandidate);
                if (parsedV2 && typeof parsedV2 === "object") {
                  if (typeof parsedV2.text === "string") displayContent = parsedV2.text;
                  if (Array.isArray(parsedV2.questions)) v2Questions = parsedV2.questions;
                  if (typeof parsedV2.referenceAudioUrl === "string") {
                    v2AudioUrl = parsedV2.referenceAudioUrl;
                  }
                }
              } catch {
                // ignore malformed V2 JSON
              }
            }
          }

          if (
            (skillKey === "listening" ||
              skillKey === "reading" ||
              skillKey === "writing" ||
              skillKey === "speaking") &&
            !(skillKey === "reading" && isJsonBlockArray(rawContent))
          ) {
            let parsedQuestions: AssessmentQuestion[] = v2Questions;
            if (parsedQuestions.length === 0) {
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
            }

            session.skillItems[skillKey].push({
              id: String(row.id ?? row._id ?? `${sessionNumber}-${skillKey}-${idx}`),
              title: row.title ?? `${skillKey.charAt(0).toUpperCase() + skillKey.slice(1)} Lab`,
              description: row.description ?? row.prompt ?? "",
              instructions: row.instructions ?? "",
              contentHtml: displayContent,
              mediaUrl: v2AudioUrl || row.fileUrl || row.mediaUrl || row.audioUrl || row.videoUrl || "",
              fileUrl: row.fileUrl ?? row.mediaUrl ?? "",
              referenceAudioUrl: v2AudioUrl || row.referenceAudioUrl || "",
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
          const nextMcqAnswers: Record<string, Record<number, number>> = {};
          const nextFiles: Record<string, string> = {};
          const nextMeta: Record<string, { status: string; score?: number | null; tutorFeedback?: string | null }> = {};
          existingSubs.forEach((s: any) => {
            const sNum = Number(s.sessionNumber ?? s.session_number ?? 1);
            const sk = String(s.skillType ?? s.skill ?? s.type ?? "").trim().toLowerCase();
            if (!sk) return;
            const k = `session-${sNum}:${sk}`;
            nextSubmitted[k] = true;
            nextMeta[k] = {
              status: String(s.status ?? (s.score != null || s.tutorFeedback ? "Graded" : "Submitted")),
              score: s.score ?? null,
              tutorFeedback: s.tutorFeedback ?? null,
            };
            const rawSubText = String(s.answerText || s.submittedText || "");
            if (rawSubText) {
              const mcqMatch = rawSubText.match(/\[MCQ_ANSWERS\]:\s*(\{[\s\S]*?\})/);
              if (mcqMatch?.[1]) {
                try {
                  const parsed = JSON.parse(mcqMatch[1]);
                  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                    const mapped: Record<number, number> = {};
                    for (const [qi, oi] of Object.entries(parsed)) {
                      const nq = Number(qi);
                      const no = Number(oi);
                      if (Number.isFinite(nq) && Number.isFinite(no)) mapped[nq] = no;
                    }
                    nextMcqAnswers[k] = mapped;
                  }
                } catch {
                  // ignore malformed JSON
                }
              }
              const cleanedText = rawSubText
                .replace(/MCQ Responses:[^\n]*/g, "")
                .replace(/\[MCQ_ANSWERS\]:\s*\{[\s\S]*?\}/g, "")
                .trim();
              if (cleanedText) {
                nextAnswers[k] = cleanedText;
              }
            }
            if (s.fileUrl) {
              nextFiles[k] = String(s.fileUrl);
            }
          });
          setSubmittedKeys((prev) => ({ ...nextSubmitted, ...prev }));
          setSubmissionsMeta((prev) => ({ ...nextMeta, ...prev }));
          setAnswers((prev) => ({ ...nextAnswers, ...prev }));
          setMcqAnswers((prev) => ({ ...nextMcqAnswers, ...prev }));
          setUploadedFiles((prev) => ({ ...nextFiles, ...prev }));
        }
      };

    const ASSIGNMENTS_CACHE_KEY = "isml_student_assignments_cache_v1";

    const stripHugeDataUrls = (val: any): any => {
      if (typeof val === "string") {
        return val.startsWith("data:") && val.length > 100000 ? "" : val;
      }
      if (Array.isArray(val)) return val.map(stripHugeDataUrls);
      if (val && typeof val === "object") {
        const out: Record<string, any> = {};
        for (const k of Object.keys(val)) {
          out[k] = stripHugeDataUrls(val[k]);
        }
        return out;
      }
      return val;
    };

    const saveCache = (sJson: any, subJson: any) => {
      try {
        if (typeof window !== "undefined" && sJson) {
          window.localStorage.setItem(
            ASSIGNMENTS_CACHE_KEY,
            JSON.stringify({
              sJson: stripHugeDataUrls(sJson),
              subJson: subJson ? stripHugeDataUrls(subJson) : null,
            })
          );
        }
      } catch {
        // ignore storage quota errors
      }
    };

    try {
      const rawCache =
        typeof window !== "undefined" ? window.localStorage.getItem(ASSIGNMENTS_CACHE_KEY) : null;
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (parsed?.sJson) {
          latestSessionsJson = parsed.sJson;
          latestSubJson = parsed.subJson ?? null;
          applyPayload(latestSessionsJson, latestSubJson);
        }
      }
    } catch {
      // ignore invalid cache
    }

    fastFetch("/api/portals/curriculum-sessions", (json) => {
      latestSessionsJson = json;
      saveCache(latestSessionsJson, latestSubJson);
      applyPayload(latestSessionsJson, latestSubJson);
    });

    fastFetch("/api/portals/assignments", (subJson) => {
      latestSubJson = subJson;
      if (latestSessionsJson) {
        saveCache(latestSessionsJson, latestSubJson);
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

    // Require ALL MCQs in this lab to be answered before submitting
    const labItems = activeItems;
    const totalMcqCount = labItems
      .flatMap((it) => it.questions ?? [])
      .filter((q) => q.type === "MCQ" && Array.isArray(q.options)).length;
    if (totalMcqCount > 0 && mcqEntries.length < totalMcqCount) {
      const remaining = totalMcqCount - mcqEntries.length;
      setToast({
        type: "error",
        message: `Please answer all ${totalMcqCount} MCQ question${totalMcqCount > 1 ? "s" : ""} before submitting (${remaining} remaining).`,
      });
      return;
    }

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
          mcqAnswers: mcqEntries.length > 0 ? selectedMcqs : undefined,
        }),
      });

      if (!res.ok) {
        throw new Error(`Submission failed (${res.status})`);
      }

      const resData = await res.json().catch(() => ({}));
      const subData = resData?.data ?? {};
      const evalData = resData?.evaluation ?? null;
      const finalStatus = String(
        subData?.submissionStatus ?? resData?.status ?? "SUBMITTED"
      );
      const finalScore =
        evalData?.score ??
        subData?.obtainedMarks ??
        resData?.score ??
        null;
      const finalMax =
        evalData?.maxScore ??
        (finalScore !== null ? 100 : null);
      const finalPct =
        evalData?.percentage ??
        (finalScore !== null && finalMax && finalMax > 0
          ? Math.round((Number(finalScore) / Number(finalMax)) * 100)
          : null);
      const finalFeedback = String(
        evalData?.summary ??
        subData?.tutorFeedback ??
        resData?.tutorFeedback ??
        "Your response has been saved and sent to your tutor for review."
      );

      setSubmittedKeys((prev) => ({ ...prev, [key]: true }));
      setSubmissionsMeta((prev) => ({
        ...prev,
        [key]: {
          status: finalStatus,
          score: finalScore !== null ? Number(finalScore) : null,
          tutorFeedback: finalFeedback,
        },
      }));
      setToast({
        type: "success",
        message: `Session ${activeSession.sessionNumber} ${skill.toUpperCase()} submitted!${finalScore !== null ? ` Score: ${finalScore}${finalMax ? ` / ${finalMax}` : ""}.` : ""} Open View Results to check all marks.`,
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
    <div className="min-h-screen w-full overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E]">
      {/* 1. Top Studio Bar */}
      <header className="sticky top-0 z-20 w-full border-b-2 border-[#0D1B3E] bg-[#FFFDF5]">
        <div className="w-full px-3 py-3.5 sm:px-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-extrabold tracking-tight text-[#0D1B3E] sm:text-lg">
                  LSRW Practice Studio
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#0D1B3E]/80">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0D1B3E]">
                    <GraduationCap className="h-3.5 w-3.5 text-[#0D1B3E]" />
                    {meta.courseName}
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#0D1B3E] bg-[#EDE9FE] px-2 py-0.5 font-bold text-[#0D1B3E]">
                    <Layers className="h-3 w-3" />
                    Level {meta.level}
                  </span>
                </div>
              </div>
            </div>

            {/* Session Completion Progress */}
            {activeSession && (
              <div className="flex items-center gap-3 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] px-3.5 py-2 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#0D1B3E]/70">
                    Session {activeSession.sessionNumber} Progress
                  </p>
                  <p className="text-xs font-extrabold text-[#0D1B3E]">
                    {completedLabsCount}/4 Labs Completed
                  </p>
                </div>
                <div className="h-2.5 w-24 overflow-hidden rounded-full border border-[#0D1B3E] bg-[#FFFDF5]">
                  <div
                    className="h-full rounded-full bg-[#D1FAE5] transition-all duration-300"
                    style={{ width: `${(completedLabsCount / 4) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Module-wise & Session-wise Pills */}
          {!loading && !error && sessions.length > 0 && (() => {
            const maxSess = Math.max(...sessions.map((s) => s.sessionNumber || 1), 1);
            const totalModules = Math.max(1, Math.ceil(maxSess / 8));
            const currentModuleIdx = Math.floor(((activeSession?.sessionNumber || 1) - 1) / 8);
            const moduleStart = currentModuleIdx * 8 + 1;
            const moduleEnd = moduleStart + 7;
            const moduleSessions = sessions.filter(
              (s) => s.sessionNumber >= moduleStart && s.sessionNumber <= moduleEnd
            );

            return (
              <div className="mt-3 space-y-2.5">
                {totalModules > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]/70 shrink-0 mr-1">
                      Modules:
                    </span>
                    {Array.from({ length: totalModules }, (_, mIdx) => {
                      const mStart = mIdx * 8 + 1;
                      const mEnd = mStart + 7;
                      const inMod = sessions.filter((s) => s.sessionNumber >= mStart && s.sessionNumber <= mEnd);
                      const hasUnlocked = inMod.some((s) => s.isUnlocked);
                      const isActiveMod = currentModuleIdx === mIdx;
                      return (
                        <button
                          key={mIdx}
                          type="button"
                          disabled={!hasUnlocked}
                          onClick={() => {
                            const firstUnlocked = inMod.find((s) => s.isUnlocked);
                            if (firstUnlocked) {
                              setSelectedSessionId(firstUnlocked.id);
                              setToast(null);
                            }
                          }}
                          className={`px-3 py-1 rounded-xl border-2 border-[#0D1B3E] text-xs font-black shrink-0 transition-all ${
                            !hasUnlocked
                              ? "cursor-not-allowed bg-[#FEF9E7] text-[#0D1B3E]/40 opacity-60"
                              : isActiveMod
                              ? "bg-[#0D1B3E] text-[#FEF3C7] shadow-[2px_2px_0px_#F59E0B]"
                              : "bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7] cursor-pointer"
                          }`}
                        >
                          M{mIdx + 1}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]/70 shrink-0 mr-1">
                    M{currentModuleIdx + 1} Sessions:
                  </span>
                  {moduleSessions.map((s) => {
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
                        className={`inline-flex h-9 sm:h-10 shrink-0 items-center gap-1.5 rounded-full border-2 border-[#0D1B3E] px-3 py-1 text-[11px] sm:text-xs font-bold transition-colors ${
                          !unlocked
                            ? "cursor-not-allowed bg-[#FEF9E7] text-[#0D1B3E]/40 opacity-60"
                            : isSelected
                            ? "bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]"
                            : "bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7] cursor-pointer"
                        }`}
                      >
                        {unlocked ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#0D1B3E]" />
                        ) : (
                          <Lock className="h-3.5 w-3.5" />
                        )}
                        <span>S{s.sessionNumber}</span>
                        {!unlocked && <span className="text-[10px] opacity-75">(Locked)</span>}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setShowResultsView((v) => !v);
                      setToast(null);
                    }}
                    className={`ml-auto inline-flex h-9 sm:h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border-2 border-[#0D1B3E] px-3.5 py-1 text-[11px] sm:text-xs font-extrabold transition-colors shadow-[2px_2px_0px_#0D1B3E] ${
                  showResultsView
                    ? "bg-[#0D1B3E] text-[#FFFDF5]"
                    : "bg-[#D1FAE5] text-[#065F46] hover:bg-[#A7F3D0]"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{showResultsView ? "Back to Labs" : "View Results"}</span>
              </button>
                </div>
              </div>
            );
          })()}
        </div>
      </header>

      <main className="w-full px-3 py-6 sm:px-6">
        {toast && (
          <div
            className={`mb-5 flex items-center gap-2 rounded-xl border-2 border-[#0D1B3E] px-4 py-3 text-sm font-bold shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] ${
              toast.type === "success"
                ? "bg-[#D1FAE5] text-[#0D1B3E]"
                : "bg-[#FCE7F3] text-[#0D1B3E]"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D1B3E]" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-[#0D1B3E]" />
            )}
            <span>{toast.message}</span>
          </div>
        )}

        {showResultsView && (
          <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-5 shadow-[4px_4px_0px_#0D1B3E]">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-[#0D1B3E]">
                  Your Marks &amp; Results
                </h2>
                <p className="text-xs sm:text-sm font-semibold text-[#0D1B3E]/70 mt-0.5">
                  Session-by-session LSRW score summary.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowResultsView(false)}
                className="inline-flex min-h-[40px] w-full sm:w-auto cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] px-4 py-2 text-sm font-extrabold text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] hover:bg-[#D97706]"
              >
                <span>Back to Practice Studio</span>
              </button>
            </div>

            {(() => {
              const skillOrder: LsrwKey[] = ["listening", "reading", "writing", "speaking"];
              const skillLabels: Record<LsrwKey, string> = {
                listening: "Listening",
                reading: "Reading",
                writing: "Writing",
                speaking: "Speaking",
              };
              const unlockedSessions = sessions.filter((s) => s.isUnlocked);
              let completedTotal = 0;
              const totalLabs = unlockedSessions.length * 4;
              const scores: number[] = [];

              for (const s of unlockedSessions) {
                for (const sk of skillOrder) {
                  const k = `${s.id}:${sk}`;
                  if (submittedKeys[k]) completedTotal += 1;
                  const sc = submissionsMeta[k]?.score;
                  if (typeof sc === "number" && Number.isFinite(sc)) {
                    scores.push(sc);
                  }
                }
              }
              const avgScore =
                scores.length > 0
                  ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
                  : null;

              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FEF3C7] p-5 shadow-[3px_3px_0px_#0D1B3E]">
                      <div className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                        Sessions Available
                      </div>
                      <div className="mt-1 text-3xl font-black text-[#0D1B3E]">
                        {unlockedSessions.length}
                      </div>
                    </div>
                    <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#E0F2FE] p-5 shadow-[3px_3px_0px_#0D1B3E]">
                      <div className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                        Completed Labs
                      </div>
                      <div className="mt-1 text-3xl font-black text-[#0D1B3E]">
                        {completedTotal} / {totalLabs}
                      </div>
                    </div>
                    <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#D1FAE5] p-5 shadow-[3px_3px_0px_#0D1B3E]">
                      <div className="text-[11px] font-black uppercase tracking-wider text-[#065F46]/80">
                        Average Score
                      </div>
                      <div className="mt-1 text-3xl font-black text-[#065F46]">
                        {avgScore !== null ? `${avgScore}%` : "—"}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {unlockedSessions.map((s) => (
                      <div
                        key={s.id}
                        className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0D1B3E]/15 pb-3">
                          <div className="flex items-center gap-2.5">
                            <span className="inline-flex items-center justify-center rounded-lg border-2 border-[#0D1B3E] bg-[#F59E0B] px-2.5 py-1 text-xs font-black text-[#0D1B3E]">
                              Session {s.sessionNumber}
                            </span>
                            <h3 className="text-base sm:text-lg font-black text-[#0D1B3E]">
                              {s.title}
                            </h3>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          {skillOrder.map((sk) => {
                            const k = `${s.id}:${sk}`;
                            const isDone = Boolean(submittedKeys[k]);
                            const metaRow = submissionsMeta[k];
                            const sc = metaRow?.score ?? null;
                            return (
                              <div
                                key={sk}
                                className={`rounded-xl border-2 border-[#0D1B3E] p-4 space-y-2 ${
                                  isDone ? "bg-[#D1FAE5]/60" : "bg-[#FEF9E7]"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-black uppercase tracking-wider text-[#0D1B3E]">
                                    {skillLabels[sk]}
                                  </span>
                                  <span
                                    className={`rounded-full border border-[#0D1B3E] px-2 py-0.5 text-[10px] font-black uppercase ${
                                      isDone
                                        ? "bg-[#D1FAE5] text-[#065F46]"
                                        : "bg-[#FFFDF5] text-[#0D1B3E]/60"
                                    }`}
                                  >
                                    {isDone ? "Done" : "Pending"}
                                  </span>
                                </div>
                                <div className="text-2xl font-black text-[#0D1B3E]">
                                  {sc !== null ? `${sc}%` : "—"}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        )}

        <div className={showResultsView ? "hidden" : ""}>
        {loading && (
          <div className="min-h-screen bg-[#FFFBEB] p-4 sm:p-6 space-y-5 animate-pulse rounded-2xl">
            <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
              <div className="h-5 w-52 rounded bg-[#0D1B3E]/10" />
              <div className="h-3.5 w-72 rounded bg-[#FEF3C7]" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="h-4 w-36 rounded bg-[#0D1B3E]/10" />
                    <div className="h-5 w-16 rounded-full bg-[#E0F2FE] blur-[1px]" />
                  </div>
                  <div className="h-3 w-full rounded bg-[#FEF9E7]" />
                  <div className="h-9 w-28 rounded-xl bg-[#FEF3C7]" />
                </div>
              ))}
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-3 rounded-2xl border-2 border-[#0D1B3E] bg-[#FEF3C7] p-5 text-sm text-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#0D1B3E]" />
            <div>
              <p className="font-extrabold">Could not load assignments</p>
              <p className="mt-0.5 font-medium text-[#0D1B3E]/85">{error}</p>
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
                    className={`flex min-h-[44px] items-start justify-between rounded-2xl p-4 text-left transition-all ${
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
                        <p className="text-sm font-extrabold text-[#0D1B3E]">{label}</p>
                        <p className="mt-0.5 text-xs font-medium text-[#0D1B3E]/75">{subtitle}</p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-[#0D1B3E] px-2.5 py-0.5 text-[11px] font-bold ${
                        isDone
                          ? "bg-[#D1FAE5] text-[#0D1B3E]"
                          : "bg-[#FEF9E7] text-[#0D1B3E]"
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
                className="space-y-4 rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-5 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] lg:col-span-6 lg:p-6"
              >
                <div className="border-b-2 border-[#0D1B3E]/15 pb-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#0D1B3E]/70">
                    Session {activeSession.sessionNumber} • {activeLab} Activity
                  </p>
                  <h2 className="mt-0.5 text-lg font-extrabold capitalize text-[#0D1B3E]">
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
                        lower.startsWith("data:audio/") ||
                        /\.(mp3|wav|ogg|m4a|aac)(\?|$)/.test(lower);
                      const isImage =
                        item.mediaType === "image" ||
                        /\.(png|jpe?g|gif|webp|svg)(\?|$)/.test(lower);

                      return (
                        <div
                          key={item.id}
                          className="space-y-3 rounded-xl border border-[#0D1B3E]/20 bg-[#FEF9E7] p-4"
                        >
                          {item.title && (
                            <h3 className="text-sm font-extrabold text-[#0D1B3E]">{item.title}</h3>
                          )}
                          {url && isAudio ? (
                            <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#E0F2FE] p-3 shadow-[2px_2px_0px_#0D1B3E]">
                              <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]/75">
                                Audio Player — Press Play to Listen
                              </div>
                              <audio
                                controls
                                preload="metadata"
                                controlsList="nodownload"
                                onContextMenu={(e) => e.preventDefault()}
                                className="w-full"
                                src={url}
                              />
                            </div>
                          ) : activeLab === "listening" ? (
                            <div className="rounded-xl border-2 border-[#0D1B3E]/40 bg-[#E0F2FE]/60 p-3.5 animate-pulse">
                              <div className="flex items-center gap-2.5 text-xs font-extrabold text-[#0D1B3E]/75">
                                <Loader2 className="h-4 w-4 animate-spin text-[#0D1B3E]" />
                                <span>Loading audio player...</span>
                              </div>
                              <div className="mt-2 h-8 w-full rounded-lg bg-[#0D1B3E]/10" />
                            </div>
                          ) : null}
                          {activeLab !== "listening" && (item.instructions || item.description) && (
                            <div
                              className="prose prose-sm max-w-none text-[#0D1B3E]/90 [&_strong]:font-bold [&_strong]:text-[#0D1B3E] [&_ul]:list-disc [&_ul]:pl-5"
                              dangerouslySetInnerHTML={{
                                __html: item.instructions || item.description || "",
                              }}
                            />
                          )}
                          {item.speakingPrompt && (
                            <div className="rounded-lg border border-[#0D1B3E] bg-[#EDE9FE] p-3 text-sm font-medium text-[#0D1B3E]">
                              <span className="font-extrabold">Speaking Task: </span>
                              {item.speakingPrompt}
                            </div>
                          )}
                          {activeLab !== "listening" && item.contentHtml && (() => {
                            const raw = String(item.contentHtml).trim();
                            if (raw.startsWith("{")) {
                              try {
                                const parsed = JSON.parse(raw);
                                const concept = parsed?.coreConcept || parsed?.concept || "";
                                const topics: string[] = Array.isArray(parsed?.subTopics) ? parsed.subTopics : [];
                                return (
                                  <div className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                                    {concept && (
                                      <p className="leading-relaxed text-slate-800 dark:text-slate-100">{concept}</p>
                                    )}
                                    {topics.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {topics.map((t, idx) => (
                                          <span
                                            key={idx}
                                            className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#1E293B] border border-slate-200 dark:border-[#334155] text-xs font-medium text-slate-700 dark:text-slate-300"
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
                                className="prose prose-sm max-w-none text-slate-700 [&_strong]:font-bold [&_strong]:text-slate-900 dark:text-slate-100 [&_ul]:list-disc [&_ul]:pl-5"
                                dangerouslySetInnerHTML={{ __html: item.contentHtml }}
                              />
                            );
                          })()}
                          {url && !isAudio && (
                            <div className="pt-1">
                              {isImage ? (
                                <img
                                  src={url}
                                  alt={item.title || "Lab visual"}
                                  draggable={false}
                                  onContextMenu={(e) => e.preventDefault()}
                                  className="max-h-80 rounded-lg border-2 border-[#0D1B3E] object-cover select-none"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPreviewDoc({ url, title: item.title || "Lab Document" })}
                                  className="inline-flex items-center gap-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] px-4 py-2.5 text-sm font-bold text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] hover:bg-[#FEF3C7]"
                                >
                                  <FileText className="h-4 w-4" />
                                  Preview Document
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border-2 border-dashed border-[#0D1B3E]/40 bg-[#FEF9E7] p-8 text-center text-sm font-medium text-[#0D1B3E]/75">
                    No LSRW assessments available yet. Complete a live class or check back after your Academic Manager publishes session tasks.
                  </div>
                )}
              </section>

              {/* Right Pane: Clean Answer / Submission Workspace */}
              <section
                aria-label="Answer and Submission Workspace"
                className="flex flex-col justify-between space-y-5 rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-5 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] lg:col-span-6 lg:p-6"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b-2 border-[#0D1B3E]/15 pb-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#0D1B3E]/70">
                        Your Workspace
                      </p>
                      <h2 className="mt-0.5 text-lg font-extrabold text-[#0D1B3E]">
                        {activeLab === "listening"
                          ? "Summary & Listening Response"
                          : activeLab === "reading"
                          ? "Comprehension Answer"
                          : activeLab === "writing"
                          ? "Essay & File Submission"
                          : "AI Speaking Practice & Notes"}
                      </h2>
                    </div>
                    {(() => {
                      const subMeta = submissionsMeta[labKey];
                      const statusLabel = subMeta?.status || (submittedKeys[labKey] ? "Submitted" : "Pending");
                      const isGraded = statusLabel.toLowerCase() === "graded";
                      const isSubmitted = statusLabel.toLowerCase() === "submitted" || submittedKeys[labKey];
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0D1B3E] px-3 py-1 text-xs font-extrabold ${
                            isGraded
                              ? "bg-[#D1FAE5] text-[#0D1B3E]"
                              : isSubmitted
                              ? "bg-[#E0F2FE] text-[#0D1B3E]"
                              : "bg-[#FEF3C7] text-[#0D1B3E]"
                          }`}
                        >
                          {statusLabel}
                          {subMeta?.score != null ? ` (${subMeta.score}%)` : ""}
                        </span>
                      );
                    })()}
                  </div>
                  {submissionsMeta[labKey]?.tutorFeedback && (
                    <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#D1FAE5]/60 p-3 text-sm text-[#0D1B3E]">
                      <p className="text-xs font-extrabold uppercase tracking-wider">Tutor Feedback</p>
                      <p className="mt-1 font-medium">{submissionsMeta[labKey].tutorFeedback}</p>
                    </div>
                  )}

                  {/* Speaking Lab: 1-on-1 AI Speaking Coach Launch Card */}
                  {activeLab === "speaking" && (
                    <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FCE7F3] p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h3 className="text-sm font-extrabold text-[#0D1B3E]">
                            1-on-1 AI Speaking Coach
                          </h3>
                          <p className="mt-0.5 text-xs font-medium text-[#0D1B3E]/85">
                            Talk live with your personal AI language coach — practice real-time 1-on-1 conversation, fluency, and confidence.
                          </p>
                        </div>
                        <Link
                          href="/speaking-practice"
                          className="inline-flex h-10 sm:h-11 w-full sm:w-auto shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] px-4 py-2 text-xs sm:text-sm font-extrabold text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] sm:shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] transition-colors hover:bg-[#D97706]"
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
                      onTranscriptChange={(transcript) => {
                        setAnswers((prev) => ({
                          ...prev,
                          [labKey]: transcript,
                        }));
                      }}
                      onResultReady={(summary, recordedAudioUrl) => {
                        setAnswers((prev) => ({
                          ...prev,
                          [labKey]: prev[labKey]?.trim() ? prev[labKey] : summary,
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
                      <div className="space-y-3 rounded-xl border border-[#0D1B3E]/25 bg-[#FEF9E7] p-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]">
                            Assessment Questions ({allQuestions.length})
                          </h3>
                          {mcqQuestions.length > 0 && (
                            <span className="rounded-full border border-[#0D1B3E] bg-[#EDE9FE] px-2.5 py-0.5 text-xs font-bold text-[#0D1B3E]">
                              Answered: {answeredMcqCount} / {mcqQuestions.length}
                            </span>
                          )}
                        </div>
                        <div className="space-y-4">
                          {activeItems
                            .filter((item) => (item.questions?.length ?? 0) > 0)
                            .map((item, itemIdx) => (
                              <div key={item.id || itemIdx} className="space-y-3">
                                {(item.title || item.description) && (
                                  <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] px-3.5 py-2.5 shadow-[2px_2px_0px_#0D1B3E]">
                                    {item.title && (
                                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]">
                                        {item.title}
                                      </h4>
                                    )}
                                    {item.description && (
                                      <p className="mt-1 text-xs font-medium text-[#0D1B3E]/80 leading-relaxed">
                                        {item.description}
                                      </p>
                                    )}
                                  </div>
                                )}
                                <div className="space-y-3">
                                  {(item.questions ?? []).map((q, localIdx) => {
                                    const qIdx = allQuestions.indexOf(q);
                                    if (q.type === "MCQ" && Array.isArray(q.options)) {
                                      const mcqIdx = mcqQuestions.indexOf(q);
                                      const chosen = selectedMap[mcqIdx];
                                      const isAnswered = chosen !== undefined;
                                      const isCorrect = isAnswered && chosen === q.correctIndex;
                                      return (
                                        <div key={q.id || `${itemIdx}-${localIdx}`} className="space-y-2 rounded-lg border border-[#0D1B3E]/20 bg-[#FFFDF5] p-3">
                                          <p className="text-sm font-bold text-[#0D1B3E]">
                                            {qIdx + 1}. {q.prompt}
                                          </p>
                                          <div className="space-y-1.5">
                                              {q.options.map((opt, optIdx) => {
                                                const isSelected = chosen === optIdx;
                                                return (
                                                  <button
                                                    key={optIdx}
                                                    type="button"
                                                    disabled={submittedKeys[labKey]}
                                                    onClick={() =>
                                                      setMcqAnswers((prev) => {
                                                        const current = { ...(prev[labKey] ?? {}) };
                                                        if (current[mcqIdx] === optIdx) {
                                                          delete current[mcqIdx];
                                                        } else {
                                                          current[mcqIdx] = optIdx;
                                                        }
                                                        return { ...prev, [labKey]: current };
                                                      })
                                                    }
                                                    className={`flex min-h-[44px] w-full items-center justify-between rounded-lg border-2 px-3 py-2 text-left text-xs font-bold transition ${
                                                      isSelected
                                                        ? "border-[#0D1B3E] bg-[#FEF3C7] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]"
                                                        : "border-[#0D1B3E]/25 bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]/60"
                                                    }`}
                                                  >
                                                    <span>{opt}</span>
                                                    {isSelected && <CheckCircle2 className="h-4 w-4 text-[#0D1B3E]" />}
                                                  </button>
                                                );
                                              })}
                                          </div>
                                        </div>
                                      );
                                    }
                                    return (
                                      <div key={q.id || `${itemIdx}-${localIdx}`} className="rounded-lg border border-[#0D1B3E] bg-[#FEF3C7] p-3">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <p className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]">
                                            Written Question {qIdx + 1}
                                          </p>
                                          {item.description && (
                                            <span className="inline-flex items-center rounded-full border border-[#0D1B3E] bg-[#FFFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#0D1B3E]">
                                              {item.description}
                                            </span>
                                          )}
                                        </div>
                                        <p className="mt-1 text-sm font-semibold text-[#0D1B3E]">{q.prompt}</p>
                                        <textarea
                                          rows={3}
                                          disabled={submittedKeys[labKey]}
                                          value={writtenAnswers[labKey]?.[qIdx] ?? ""}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setWrittenAnswers((prev) => {
                                              const nextLab = { ...(prev[labKey] ?? {}), [qIdx]: val };
                                              const combined = Object.entries(nextLab)
                                                .sort(([a], [b]) => Number(a) - Number(b))
                                                .map(([idx, text]) => `Q${Number(idx) + 1}: ${text}`)
                                                .filter((s) => s.trim().length > 0)
                                                .join("\n\n");
                                              setAnswers((ansPrev) => ({ ...ansPrev, [labKey]: combined }));
                                              return { ...prev, [labKey]: nextLab };
                                            });
                                          }}
                                          placeholder="Type your answer here..."
                                          className="mt-2.5 w-full rounded-lg border-2 border-[#0D1B3E] bg-[#FFFDF5] p-2.5 text-sm text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/40"
                                        />
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Textarea */}
                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="studio-answer"
                        className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300"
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
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {countWords(answers[labKey] ?? "")} words
                        </span>
                      )}
                    </div>
                    <div className="mt-2">
                      <LanguageVirtualKeyboard
                        language={enrolledLanguage}
                        isOpen={showVirtualKeyboard}
                        onToggle={() => setShowVirtualKeyboard((v) => !v)}
                        onInsertChar={handleInsertVirtualChar}
                      />
                    </div>
                    <textarea
                      ref={answerTextareaRef}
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
                      className="mt-2 w-full rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-3.5 text-sm leading-relaxed text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:border-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/40"
                    />
                  </div>

                  {uploadedFiles[labKey] && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-emerald-700">
                        Attached file: {uploadedFiles[labKey]}
                      </p>
                      {/\.(png|jpe?g|gif|webp)(\?|$)/i.test(uploadedFiles[labKey]) && (
                        <img
                          src={uploadedFiles[labKey]}
                          alt="Uploaded notebook preview"
                          className="max-h-48 rounded-xl border border-slate-200 dark:border-[#334155] object-cover"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Submit Button */}
                <div className="flex items-center justify-end border-t-2 border-[#0D1B3E]/15 pt-4">
                  <button
                    type="button"
                    disabled={submittingKey === labKey || !!submittedKeys[labKey]}
                    onClick={() => handleSubmitLab(activeLab)}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#0D1B3E] px-5 py-2.5 text-sm font-extrabold transition-colors ${
                      submittedKeys[labKey]
                        ? "cursor-not-allowed bg-[#D1FAE5] text-[#0D1B3E] opacity-85"
                        : "cursor-pointer bg-[#F59E0B] text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] hover:bg-[#D97706] disabled:opacity-60"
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
        </div>
      </main>
      <InAppDocumentPreviewModal
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        fileUrl={previewDoc?.url ?? null}
        title={previewDoc?.title}
      />
    </div>
  );
}
