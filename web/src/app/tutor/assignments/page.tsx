"use client";

import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  ClipboardCheck,
  Headphones,
  FileText,
  PenTool,
  Mic,
  CheckCircle2,
  Clock,
  AlertCircle,
  User,
  Filter,
  Image as ImageIcon,
  Maximize2,
} from "lucide-react";
import InAppDocumentPreviewModal from "@/components/common/InAppDocumentPreviewModal";

type SkillFilter = "ALL" | "LISTENING" | "READING" | "WRITING" | "SPEAKING";

interface SubmissionItem {
  id: string;
  studentId?: string;
  studentName: string;
  studentEmail?: string;
  sessionNumber: number;
  skillType: string;
  title?: string;
  textResponse?: string;
  fileUrl?: string;
  status?: string;
  grade?: string;
  mcqScore?: string | number | null;
  maxScore?: string | number | null;
  feedback?: string;
  submittedAt?: string;
}

interface BatchStudent {
  id: string;
  name: string;
  email?: string;
  batchName?: string;
}

interface CurriculumQuestion {
  id?: string;
  type?: string;
  prompt?: string;
  options?: string[];
  correctIndex?: number;
  expectedAnswer?: string;
}

function parseCurriculumQuestions(raw: any): CurriculumQuestion[] {
  if (!raw || typeof raw !== "object") return [];
  if (Array.isArray(raw.questions) && raw.questions.length > 0) {
    return raw.questions;
  }
  const candidates = [
    raw.description,
    raw.instructions,
    raw.content,
    raw.prompt,
    raw.body,
    raw.assignmentText,
    typeof raw.lsrwConfig === "string" ? raw.lsrwConfig : undefined,
  ];
  for (const text of candidates) {
    if (typeof text !== "string" || !text.trim()) continue;
    const marker = "<!--ISML_LSRW_V2-->";
    let jsonStr = "";
    const markerIdx = text.indexOf(marker);
    if (markerIdx !== -1) {
      jsonStr = text.slice(markerIdx + marker.length).trim();
    } else if (text.includes('"questions"')) {
      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");
      if (start !== -1 && end > start) {
        jsonStr = text.slice(start, end + 1);
      }
    }
    if (!jsonStr) continue;
    try {
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed?.questions) && parsed.questions.length > 0) {
        return parsed.questions;
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return [];
}

function parseMcqAnswers(textResponse?: string): Record<string, number> | null {
  if (!textResponse) return null;
  const match = textResponse.match(/\[MCQ_ANSWERS\]:\s*(\{[\s\S]*?\})/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, number> = {};
      Object.entries(parsed).forEach(([k, v]) => {
        const num = Number(v);
        if (!Number.isNaN(num)) out[k] = num;
      });
      return out;
    }
  } catch {
    return null;
  }
  return null;
}

function stripMcqTag(textResponse?: string): string {
  if (!textResponse) return "";
  return textResponse
    .replace(/\n*\[MCQ_ANSWERS\]:\s*\{[\s\S]*?\}/g, "")
    .trim();
}

function formatScorePct(raw?: string | number | null): string | null {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).replace(/%/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (Number.isNaN(num)) return `${cleaned}%`;
  return `${Number.isInteger(num) ? num : Math.round(num)}%`;
}

const SKILL_TABS: { key: SkillFilter; label: string }[] = [
  { key: "ALL", label: "All Skills" },
  { key: "LISTENING", label: "Listening" },
  { key: "READING", label: "Reading" },
  { key: "WRITING", label: "Writing" },
  { key: "SPEAKING", label: "Speaking" },
];

function getSkillBadge(skill: string) {
  const s = skill.toUpperCase();
  if (s === "LISTENING")
    return {
      cls: "bg-sky-50 text-sky-700 border-sky-200",
      Icon: Headphones,
    };
  if (s === "READING")
    return {
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      Icon: FileText,
    };
  if (s === "WRITING")
    return {
      cls: "bg-amber-50 text-amber-700 border-amber-200",
      Icon: PenTool,
    };
  if (s === "SPEAKING")
    return {
      cls: "bg-violet-50 text-violet-700 border-violet-200",
      Icon: Mic,
    };
  return {
    cls: "bg-[#FEF3C7] text-[#0D1B3E]/90 border-[#0D1B3E]",
    Icon: ClipboardCheck,
  };
}

function matchesStudent(sub: SubmissionItem, st: BatchStudent): boolean {
  if (sub.studentId && st.id && sub.studentId === st.id) return true;
  if (
    st.email &&
    sub.studentEmail &&
    sub.studentEmail.toLowerCase() === st.email.toLowerCase()
  ) {
    return true;
  }
  return sub.studentName.toLowerCase() === st.name.toLowerCase();
}

function getSkillResponseLabel(skill: string): string {
  switch (skill.toUpperCase()) {
    case "LISTENING":
      return "Listening Response";
    case "READING":
      return "Reading Comprehension Answer";
    case "WRITING":
      return "Writing Essay / Notes";
    case "SPEAKING":
      return "Spoken Transcript & AI Match";
    default:
      return "Student Response";
  }
}

function renderInlineAttachment(
  fileUrl?: string,
  title?: string,
  onExpand?: (att: { url: string; kind: "image" | "pdf"; title?: string }) => void
) {
  if (!fileUrl) return null;
  const lower = fileUrl.toLowerCase();
  if (/\.(mp3|wav|ogg|m4a|webm|aac|opus)(\?|$)/i.test(lower)) {
    return (
      <div className="p-3 rounded-xl bg-[#FFFBEB] border-2 border-[#0D1B3E] space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0D1B3E]/75">
          <Headphones className="w-3.5 h-3.5 text-indigo-600" />
          <span>Voice / Audio Recording</span>
        </div>
        <audio
          controls
          controlsList="nodownload"
          onContextMenu={(e) => e.preventDefault()}
          className="w-full"
          src={fileUrl}
        />
      </div>
    );
  }
  if (
    /\.(png|jpe?g|gif|webp|svg|bmp|heic|avif)(\?|$)/i.test(lower) ||
    lower.startsWith("data:image/")
  ) {
    return (
      <div className="rounded-xl overflow-hidden border-2 border-[#0D1B3E] bg-[#FFFBEB]">
        <div className="flex items-center justify-between px-3 py-2 bg-[#FFFDF5] border-b border-[#0D1B3E]">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0D1B3E]/90">
            <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
            Uploaded Image / Handwritten Sheet
          </span>
          {onExpand && (
            <button
              type="button"
              onClick={() =>
                onExpand({
                  url: fileUrl,
                  kind: "image",
                  title: title || "Student Image Submission",
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold text-[11px] font-bold transition cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              View Full Image
            </button>
          )}
        </div>
        <div className="p-2 bg-[#FEF3C7] flex items-center justify-center">
          <img
            src={fileUrl}
            alt="Student submission"
            draggable={false}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() =>
              onExpand?.({
                url: fileUrl,
                kind: "image",
                title: title || "Student Image Submission",
              })
            }
            className="w-full max-h-80 object-contain rounded-lg bg-[#FFFDF5] cursor-zoom-in"
          />
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-xl overflow-hidden border-2 border-[#0D1B3E] bg-[#FFFBEB]">
      <div className="flex items-center justify-between px-3 py-2 bg-[#FFFDF5] border-b border-[#0D1B3E]">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0D1B3E]/90">
          <FileText className="w-3.5 h-3.5 text-indigo-600" />
          Uploaded Document
        </span>
        {onExpand && (
          <button
            type="button"
            onClick={() =>
              onExpand({
                url: fileUrl,
                kind: "pdf",
                title: title || "Student Document Submission",
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold text-[11px] font-bold transition cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            Expand View
          </button>
        )}
      </div>
      <iframe
        src={`${fileUrl}${fileUrl.includes("#") ? "&" : "#"}toolbar=0&navpanes=0`}
        title="Student Document Submission"
        onContextMenu={(e) => e.preventDefault()}
        className="w-full h-80 border-0 bg-[#FFFDF5]"
      />
    </div>
  );
}

export default function TutorAssignmentsPage() {
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [students, setStudents] = useState<BatchStudent[]>([]);
  const [curriculumSessions, setCurriculumSessions] = useState<number[]>([1]);
  const [curriculumMap, setCurriculumMap] = useState<Record<string, CurriculumQuestion[]>>({});
  const [selectedStudent, setSelectedStudent] = useState<string>("ALL");
  const [hubStudent, setHubStudent] = useState<BatchStudent | null>(null);
  const [hubSessionNum, setHubSessionNum] = useState<number>(1);
  const [rosterPage, setRosterPage] = useState<number>(1);
  const pageSize = 10;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [skillFilter, setSkillFilter] = useState<SkillFilter>("ALL");
  const [sessionFilter, setSessionFilter] = useState<string>("ALL");

  const [lightboxAttachment, setLightboxAttachment] = useState<{
    url: string;
    kind: "image" | "pdf";
    title?: string;
  } | null>(null);

  useEffect(() => {
    if (!lightboxAttachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxAttachment(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxAttachment]);

  const openLightbox = (att: {
    url: string;
    kind: "image" | "pdf";
    title?: string;
  }) => {
    setLightboxAttachment(att);
  };

  const renderLightboxModal = () => (
    <InAppDocumentPreviewModal
      isOpen={Boolean(lightboxAttachment)}
      onClose={() => setLightboxAttachment(null)}
      fileUrl={lightboxAttachment?.url || null}
      title={lightboxAttachment?.title || "Student Submission Preview"}
    />
  );

  useLayoutEffect(() => {
    try {
      const cached =
        sessionStorage.getItem("isml_tutor_assignments_cache") ||
        localStorage.getItem("isml_tutor_assignments_cache");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.submissions)) setSubmissions(parsed.submissions);
        if (Array.isArray(parsed?.students)) setStudents(parsed.students);
        if (Array.isArray(parsed?.curriculumSessions) && parsed.curriculumSessions.length > 0) {
          setCurriculumSessions(parsed.curriculumSessions);
          setHubSessionNum(parsed.curriculumSessions[0]);
        }
        setLoading(false);
      }
    } catch {}
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      fetch("/api/portals/assignments").then((r) => {
        if (!r.ok) throw new Error(`Failed to load submissions (${r.status})`);
        return r.json();
      }),
      fetch("/api/portals/batch-students")
        .then((r) => (r.ok ? r.json() : fetch("/api/portals/batches").then((b) => (b.ok ? b.json() : null))))
        .catch(() => null),
      fetch("/api/portals/curriculum-sessions")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(async ([d, sData, cData]) => {
        if (!mounted) return;
        const raw = Array.isArray(d?.data)
          ? d.data
          : Array.isArray(d?.submissions)
          ? d.submissions
          : Array.isArray(d)
          ? d
          : [];

        const normalized: SubmissionItem[] = raw.map((row: any, idx: number) => ({
          id: String(row.id || `sub-${idx}`),
          studentId: row.studentId ? String(row.studentId) : undefined,
          studentName:
            row.studentName ||
            row.student?.name ||
            row.userName ||
            "Student",
          studentEmail: row.studentEmail || row.student?.email || undefined,
          sessionNumber: Number(row.sessionNumber ?? row.session_number ?? 1),
          skillType: String(
            row.skillType || row.skill || row.type || "WRITING"
          ).toUpperCase(),
          title: row.title || row.assignmentTitle || undefined,
          textResponse:
            row.textResponse ||
            row.answerText ||
            row.submittedText ||
            row.answer ||
            row.content ||
            row.submissionText ||
            undefined,
          fileUrl: row.fileUrl || row.attachmentUrl || undefined,
          status: row.status || (row.grade || row.score ? "GRADED" : "PENDING"),
          grade:
            (row.grade ?? row.score ?? row.obtainedMarks) !== undefined &&
            (row.grade ?? row.score ?? row.obtainedMarks) !== null &&
            Number(row.grade ?? row.score ?? row.obtainedMarks) > 0
              ? String(row.grade ?? row.score ?? row.obtainedMarks)
              : "",
          mcqScore:
            row.mcqScore ??
            row.autoScore ??
            row.mcq_score ??
            row.auto_score ??
            row.quizScore ??
            null,
          maxScore: row.maxScore ?? row.totalMarks ?? row.max_score ?? null,
          feedback: row.tutorFeedback || row.feedback || "",
          submittedAt: row.submittedAt || row.createdAt || undefined,
        }));

        setSubmissions(normalized);

        // Extract actual individual students (never batch objects)
        const studentMap = new Map<string, BatchStudent>();
        const addStudent = (st: any, fallbackIdx: number, batchName?: string) => {
          if (!st || typeof st !== "object") return;
          // Skip if this looks like a batch object rather than a student
          if (Array.isArray(st.students) || Array.isArray(st.enrollments)) return;
          const id = String(st.id || st.studentId || st.userId || `st-${fallbackIdx}`);
          const name = st.name || st.studentName || st.fullName || st.email || "Student";
          const email = st.email || st.studentEmail || undefined;
          const resolvedBatch =
            batchName ||
            st.batchName ||
            st.batch?.name ||
            st.enrollments?.[0]?.batch?.name ||
            st.cohortName ||
            undefined;
          const dedupKey = email ? email.toLowerCase() : id;
          if (!studentMap.has(dedupKey)) {
            studentMap.set(dedupKey, { id, name, email, batchName: resolvedBatch });
          } else if (resolvedBatch && !studentMap.get(dedupKey)?.batchName) {
            studentMap.get(dedupKey)!.batchName = resolvedBatch;
          }
        };

        const rawBatchStudents = Array.isArray(sData?.data)
          ? sData.data
          : Array.isArray(sData?.students)
          ? sData.students
          : Array.isArray(sData)
          ? sData
          : [];

        rawBatchStudents.forEach((item: any, idx: number) => {
          const bName = item?.batchName || item?.name;
          if (Array.isArray(item?.students)) {
            item.students.forEach((nested: any, nIdx: number) => addStudent(nested, idx * 100 + nIdx, bName));
          } else if (Array.isArray(item?.enrollments)) {
            item.enrollments.forEach((enr: any, eIdx: number) => addStudent(enr?.student || enr, idx * 100 + eIdx, bName));
          } else if (item?.student) {
            addStudent(item.student, idx, item?.batchName || item?.batch?.name);
          } else if (item?.email || item?.studentName || item?.fullName) {
            addStudent(item, idx, item?.batchName || item?.batch?.name);
          }
        });

        // Also fetch /api/portals/batches to populate/backfill batchName and any missing students
        try {
          const bRes = await fetch("/api/portals/batches");
          if (bRes.ok) {
            const bJson = await bRes.json();
            const batches = Array.isArray(bJson?.data)
              ? bJson.data
              : Array.isArray(bJson?.batches)
              ? bJson.batches
              : Array.isArray(bJson)
              ? bJson
              : [];
            batches.forEach((b: any, bIdx: number) => {
              const bName = b?.name || b?.batchName || b?.title;
              if (Array.isArray(b?.students)) {
                b.students.forEach((st: any, sIdx: number) => addStudent(st, bIdx * 100 + sIdx, bName));
              }
              if (Array.isArray(b?.enrollments)) {
                b.enrollments.forEach((enr: any, eIdx: number) =>
                  addStudent(enr?.student || enr, bIdx * 100 + eIdx, bName)
                );
              }
            });
          }
        } catch {}

        // Fallback to /api/portals/students?limit=10000 if still empty
        if (studentMap.size === 0) {
          try {
            const stRes = await fetch("/api/portals/students?limit=10000");
            if (stRes.ok) {
              const stJson = await stRes.json();
              const stList = Array.isArray(stJson?.data)
                ? stJson.data
                : Array.isArray(stJson?.students)
                ? stJson.students
                : Array.isArray(stJson)
                ? stJson
                : [];
              stList.forEach((st: any, idx: number) => addStudent(st, idx));
            }
          } catch {}
        }

        // Merge any students from submissions not already in roster
        normalized.forEach((sub, idx) => {
          const key = sub.studentEmail ? sub.studentEmail.toLowerCase() : sub.studentName.toLowerCase();
          if (!studentMap.has(key)) {
            studentMap.set(key, {
              id: `sub-st-${idx}`,
              name: sub.studentName,
              email: sub.studentEmail,
            });
          }
        });

        setStudents(Array.from(studentMap.values()));

        // Extract session numbers & questions map from /api/portals/curriculum-sessions
        const rawCurr = Array.isArray(cData?.sessions)
          ? cData.sessions
          : Array.isArray(cData?.data)
          ? cData.data
          : Array.isArray(cData)
          ? cData
          : [];
        const qMap: Record<string, CurriculumQuestion[]> = {};
        rawCurr.forEach((r: any) => {
          const sNum = Number(r?.sessionNumber ?? r?.session_number ?? 0);
          const sk = String(r?.skillType ?? r?.skill ?? r?.type ?? "").toUpperCase();
          if (sNum > 0 && sk) {
            const qs = parseCurriculumQuestions(r);
            if (qs.length > 0) {
              qMap[`${sNum}:${sk}`] = qs;
            }
          }
        });
        setCurriculumMap(qMap);
        const currNums = Array.from(
          new Set(
            rawCurr
              .map((r: any) => Number(r.sessionNumber ?? r.session_number ?? 0))
              .filter((n: number) => n > 0)
          )
        ).sort((a: any, b: any) => a - b) as number[];
        if (currNums.length > 0) {
          setCurriculumSessions(currNums);
          setHubSessionNum(currNums[0]);
        }
        try {
          const payload = JSON.stringify({
            submissions: normalized,
            students: Array.from(studentMap.values()),
            curriculumSessions: currNums,
          });
          sessionStorage.setItem("isml_tutor_assignments_cache", payload);
          localStorage.setItem("isml_tutor_assignments_cache", payload);
        } catch {}
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err?.message || "Unable to load student submissions.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const sessionOptions = useMemo(() => {
    const nums = Array.from(new Set(submissions.map((s) => s.sessionNumber))).sort(
      (a, b) => a - b
    );
    return nums;
  }, [submissions]);

  const filtered = useMemo(() => {
    return submissions.filter((s) => {
      if (skillFilter !== "ALL" && s.skillType !== skillFilter) return false;
      if (
        sessionFilter !== "ALL" &&
        String(s.sessionNumber) !== sessionFilter
      )
        return false;
      if (
        selectedStudent !== "ALL" &&
        s.studentName.toLowerCase() !== selectedStudent.toLowerCase()
      )
        return false;
      return true;
    });
  }, [submissions, skillFilter, sessionFilter, selectedStudent]);

  const matrixSessionNum = useMemo(() => {
    if (sessionFilter !== "ALL") return Number(sessionFilter);
    return sessionOptions[0] ?? 1;
  }, [sessionFilter, sessionOptions]);

  const groupedBySession = useMemo(() => {
    const groups = new Map<number, SubmissionItem[]>();
    filtered.forEach((sub) => {
      const list = groups.get(sub.sessionNumber) || [];
      list.push(sub);
      groups.set(sub.sessionNumber, list);
    });
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [filtered]);

  if (loading) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] bg-[#FFFBEB] p-4 sm:p-6 space-y-4">
        <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] animate-pulse space-y-3">
          <div className="h-5 w-48 rounded-lg bg-[#FEF3C7] border border-[#0D1B3E]/20" />
          <div className="h-3.5 w-72 rounded-lg bg-[#0D1B3E]/10" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 shadow-[3px_3px_0px_#0D1B3E] animate-pulse space-y-2.5">
              <div className="h-4 w-32 rounded bg-[#E0F2FE]" />
              <div className="h-3 w-full rounded bg-[#0D1B3E]/10" />
              <div className="h-3 w-2/3 rounded bg-[#0D1B3E]/10" />
            </div>
          ))}
        </div>
        {renderLightboxModal()}
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] flex items-center justify-center p-6">
        <div className="w-full bg-[#FFFDF5] rounded-3xl border border-rose-200 p-6 text-center space-y-2 shadow-2xs">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-sm font-extrabold text-[#0D1B3E]">
            Could not load submissions
          </h2>
          <p className="text-xs text-[#0D1B3E]/65">{error}</p>
        </div>
        {renderLightboxModal()}
      </div>
    );
  }

  if (hubStudent) {
    const skills: SkillFilter[] = ["LISTENING", "READING", "WRITING", "SPEAKING"];
    const studentAllSubs = submissions.filter((s) =>
      matchesStudent(s, hubStudent)
    );
    const sessionSubs = studentAllSubs.filter(
      (s) => s.sessionNumber === hubSessionNum
    );
    const submittedCount = skills.filter((sk) =>
      sessionSubs.some((s) => s.skillType === sk)
    ).length;
    const pendingCount = 4 - submittedCount;
    const completionPct = Math.round((submittedCount / 4) * 100);
    const numericGrades = studentAllSubs
      .map((s) => {
        const raw = s.mcqScore !== undefined && s.mcqScore !== null && String(s.mcqScore).trim() !== ""
          ? s.mcqScore
          : s.grade;
        return parseFloat(String(raw ?? "").replace(/%/g, ""));
      })
      .filter((n) => !Number.isNaN(n));
    const avgScore =
      numericGrades.length > 0
        ? `${Math.round(
            numericGrades.reduce((a, b) => a + b, 0) / numericGrades.length
          )}%`
        : "—";

    const availableSessions = Array.from(
      new Set([...curriculumSessions, ...sessionOptions])
    ).sort((a, b) => a - b);

    return (
      <div className="-m-4 sm:-m-6 lg:-m-8 min-h-[calc(100dvh-4rem)] bg-[#FEF9E7] text-[#0D1B3E] p-4 sm:p-6 w-[calc(100%+2rem)] sm:w-[calc(100%+3rem)] lg:w-[calc(100%+4rem)] overflow-x-hidden">
        <div className="max-w-7xl mx-auto space-y-5">
          {/* Back + Analytics Header */}
          <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setHubStudent(null)}
                className="px-3.5 py-1.5 rounded-xl bg-[#FEF9E7] hover:bg-[#F59E0B] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold text-[#0D1B3E] transition cursor-pointer"
              >
                ← Back to Student Roster
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {availableSessions.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setHubSessionNum(num)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] transition cursor-pointer ${
                      hubSessionNum === num
                        ? "bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]"
                        : "bg-[#FFFDF5] text-[#0D1B3E]/75 hover:bg-[#FEF9E7]"
                    }`}
                  >
                    Session {num}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-3 border-t-2 border-[#0D1B3E]/15">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E]">
                    {hubStudent.name}
                  </h1>
                  <p className="text-xs font-semibold text-[#0D1B3E]/65">
                    {hubStudent.email || "No email"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="px-4 py-2.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                  <p className="text-[10px] font-black text-[#0D1B3E]/70 uppercase tracking-wider">
                    Completion
                  </p>
                  <p className="text-base font-black text-[#0D1B3E]">
                    {completionPct}%
                  </p>
                </div>
                <div className="px-4 py-2.5 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                  <p className="text-[10px] font-black text-[#065F46] uppercase tracking-wider">
                    Avg Score
                  </p>
                  <p className="text-base font-black text-[#0D1B3E]">{avgScore}</p>
                </div>
                <div className="px-4 py-2.5 rounded-xl bg-[#F59E0B]/25 border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                  <p className="text-[10px] font-black text-[#0D1B3E]/80 uppercase tracking-wider">
                    Sub / Pend
                  </p>
                  <p className="text-base font-black text-[#0D1B3E]">
                    {submittedCount} / {pendingCount}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Separate LSRW Skill Cards (2x2 Grid, Read-Only Auto-Evaluated) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {(["LISTENING", "READING", "WRITING", "SPEAKING"] as const).map(
              (sk) => {
                const sub = sessionSubs.find((s) => s.skillType === sk);
                const badge = getSkillBadge(sk);
                const SkillIcon = badge.Icon;
                const scoreLabel = sub
                  ? formatScorePct(
                      sub.mcqScore !== undefined &&
                        sub.mcqScore !== null &&
                        String(sub.mcqScore).trim() !== ""
                        ? sub.mcqScore
                        : sub.grade
                    )
                  : null;
                const currQuestions = curriculumMap[`${hubSessionNum}:${sk}`] || [];
                const mcqAnswers = parseMcqAnswers(sub?.textResponse);
                const cleanText = stripMcqTag(sub?.textResponse);
                const isMcqSkill = sk === "LISTENING" || sk === "READING";
                const mcqQuestions = currQuestions.filter(
                  (q) =>
                    String(q.type || "").toUpperCase() === "MCQ" ||
                    (Array.isArray(q.options) && q.options.length > 0)
                );
                const writtenQuestions = currQuestions.filter(
                  (q) =>
                    String(q.type || "").toUpperCase() === "WRITTEN" ||
                    Boolean(q.expectedAnswer)
                );
                const isGraded = sub?.status === "GRADED";

                return (
                  <div
                    key={sk}
                    className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-5 shadow-[4px_4px_0px_#0D1B3E] space-y-4 flex flex-col"
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0D1B3E]/15 pb-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black border-2 border-[#0D1B3E] shadow-[1px_1px_0px_#0D1B3E] ${badge.cls}`}
                      >
                        <SkillIcon className="w-3.5 h-3.5" />
                        {sk}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {sub?.submittedAt && (
                          <span className="text-[11px] text-[#0D1B3E]/60 font-bold">
                            {new Date(sub.submittedAt).toLocaleString("en-US", {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        )}
                        {scoreLabel && (
                          <span className="text-[11px] font-black px-2.5 py-0.5 rounded-lg bg-[#D1FAE5] text-[#065F46] border-2 border-[#0D1B3E] shadow-[1px_1px_0px_#0D1B3E]">
                            Score: {scoreLabel}
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-black px-2.5 py-0.5 rounded-lg border-2 border-[#0D1B3E] ${
                            !sub
                              ? "bg-[#FEF9E7] text-[#0D1B3E]/70"
                              : isGraded
                              ? "bg-[#D1FAE5] text-[#065F46]"
                              : "bg-[#F59E0B]/30 text-[#0D1B3E]"
                          }`}
                        >
                          {!sub
                            ? "Pending"
                            : isGraded
                            ? "Graded"
                            : "Submitted"}
                        </span>
                      </div>
                    </div>

                    {!sub ? (
                      <div className="py-10 text-center rounded-xl bg-[#FEF9E7] border-2 border-dashed border-[#0D1B3E]/25">
                        <p className="text-xs font-bold text-[#0D1B3E]/55">
                          No submission uploaded for {sk} in Session {hubSessionNum}.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {/* MCQ Questions Breakdown (LISTENING / READING) */}
                        {isMcqSkill && mcqQuestions.length > 0 && (
                          <div className="space-y-3">
                            {mcqQuestions.map((q, qIdx) => {
                              const qKey = q.id || `q${qIdx + 1}`;
                              const selectedIdx =
                                mcqAnswers && qKey in mcqAnswers
                                  ? mcqAnswers[qKey]
                                  : mcqAnswers && String(qIdx) in mcqAnswers
                                  ? mcqAnswers[String(qIdx)]
                                  : mcqAnswers && `q${qIdx}` in mcqAnswers
                                  ? mcqAnswers[`q${qIdx}`]
                                  : undefined;
                              const correctIdx =
                                typeof q.correctIndex === "number"
                                  ? q.correctIndex
                                  : -1;
                              const options = Array.isArray(q.options)
                                ? q.options
                                : [];

                              return (
                                <div
                                  key={qKey}
                                  className="p-3.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] space-y-2.5"
                                >
                                  <div className="flex items-start gap-2">
                                    <span className="shrink-0 px-2 py-0.5 rounded-md bg-[#0D1B3E] text-[#FFFDF5] text-[10px] font-black">
                                      Q{qIdx + 1}
                                    </span>
                                    <p className="text-xs font-extrabold text-[#0D1B3E] leading-snug">
                                      {q.prompt || `Question ${qIdx + 1}`}
                                    </p>
                                  </div>
                                  <div className="space-y-1.5">
                                    {options.map((opt, optIdx) => {
                                      const letter = String.fromCharCode(65 + optIdx);
                                      const isSelected = selectedIdx === optIdx;
                                      const isCorrect = correctIdx === optIdx;

                                      let rowCls =
                                        "bg-[#FFFDF5] border-[#0D1B3E]/20 text-[#0D1B3E]/85";
                                      let badgeEl: React.ReactNode = null;

                                      if (isSelected && isCorrect) {
                                        rowCls =
                                          "bg-[#D1FAE5] border-[#059669] text-[#065F46]";
                                        badgeEl = (
                                          <span className="shrink-0 text-[10px] font-black px-2 py-0.5 rounded-md bg-[#059669] text-white">
                                            ✓ Selected (Correct)
                                          </span>
                                        );
                                      } else if (isSelected && !isCorrect) {
                                        rowCls =
                                          "bg-[#FEE2E2] border-[#DC2626] text-[#991B1B]";
                                        badgeEl = (
                                          <span className="shrink-0 text-[10px] font-black px-2 py-0.5 rounded-md bg-[#DC2626] text-white">
                                            ✗ Selected (Wrong)
                                          </span>
                                        );
                                      } else if (!isSelected && isCorrect) {
                                        rowCls =
                                          "bg-[#D1FAE5]/50 border-[#059669] text-[#065F46]";
                                        badgeEl = (
                                          <span className="shrink-0 text-[10px] font-black px-2 py-0.5 rounded-md bg-[#D1FAE5] text-[#065F46] border border-[#059669]">
                                            ✓ Correct Answer
                                          </span>
                                        );
                                      }

                                      return (
                                        <div
                                          key={optIdx}
                                          className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border-2 text-xs font-bold ${rowCls}`}
                                        >
                                          <span className="flex items-center gap-2">
                                            <span className="w-5 h-5 rounded-md border border-current flex items-center justify-center text-[10px] font-black shrink-0">
                                              {letter}
                                            </span>
                                            <span>{opt}</span>
                                          </span>
                                          {badgeEl}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Fallback if MCQ answers exist without curriculum definitions */}
                        {isMcqSkill &&
                          mcqQuestions.length === 0 &&
                          mcqAnswers &&
                          Object.keys(mcqAnswers).length > 0 && (
                            <div className="p-3.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] space-y-2">
                              <p className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                                Selected MCQ Answers
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {Object.entries(mcqAnswers).map(([k, v], i) => (
                                  <span
                                    key={k}
                                    className="px-2.5 py-1 rounded-lg bg-[#FFFDF5] border-2 border-[#0D1B3E] text-xs font-extrabold text-[#0D1B3E]"
                                  >
                                    Q{i + 1}: Option {String.fromCharCode(65 + Number(v))}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                        {/* Clean Student Answer / Spoken Transcript (never raw JSON) */}
                        {cleanText && (
                          <div className="p-3.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] space-y-1.5">
                            <p className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                              {sk === "SPEAKING"
                                ? "Spoken Transcript"
                                : sk === "WRITING"
                                ? "Student Answer"
                                : getSkillResponseLabel(sk)}
                            </p>
                            <p className="text-xs font-semibold text-[#0D1B3E] whitespace-pre-line leading-relaxed">
                              {cleanText}
                            </p>
                          </div>
                        )}

                        {/* Expected / Model Answer for WRITING & SPEAKING */}
                        {(sk === "WRITING" || sk === "SPEAKING") &&
                          writtenQuestions.some((q) => q.expectedAnswer) && (
                            <div className="p-3.5 rounded-xl bg-[#D1FAE5]/40 border-2 border-[#059669] space-y-2">
                              <p className="text-[10px] font-black uppercase tracking-wider text-[#065F46]">
                                Expected / Model Answer
                              </p>
                              {writtenQuestions
                                .filter((q) => q.expectedAnswer)
                                .map((q, idx) => (
                                  <div key={q.id || idx} className="space-y-1">
                                    {q.prompt && (
                                      <p className="text-[11px] font-extrabold text-[#0D1B3E]">
                                        {q.prompt}
                                      </p>
                                    )}
                                    <p className="text-xs font-semibold text-[#065F46] whitespace-pre-line leading-relaxed">
                                      {q.expectedAnswer}
                                    </p>
                                  </div>
                                ))}
                            </div>
                          )}

                        {renderInlineAttachment(
                          sub.fileUrl,
                          `${hubStudent.name} — ${sk} (Session ${hubSessionNum})`,
                          openLightbox
                        )}

                        {/* Evaluation Result Summary */}
                        {sub.feedback && (
                          <div className="p-3.5 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] space-y-1">
                            <p className="text-[10px] font-black text-[#065F46] uppercase tracking-wider">
                              Evaluation Result
                            </p>
                            <p className="text-xs font-bold text-[#065F46] leading-relaxed">
                              {sub.feedback}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>
        </div>
        {renderLightboxModal()}
      </div>
    );
  }

  return (
    <div className="-m-4 sm:-m-6 lg:-m-8 min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] text-[#0D1B3E] p-0 w-[calc(100%+2rem)] sm:w-[calc(100%+3rem)] lg:w-[calc(100%+4rem)]">
      <div className="w-full space-y-4">
        {/* Header */}
        <div className="bg-[#FFFDF5] rounded-none border-x-0 border-y border-[#0D1B3E] p-4 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-[#0D1B3E] tracking-tight">
                Tutor LSRW &amp; Assignment Review Desk
              </h1>
              <p className="text-xs text-[#0D1B3E]/65 font-medium">
                Review student Listening, Reading, Writing &amp; Speaking submissions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="px-3 py-1.5 rounded-xl bg-[#FEF3C7] text-[#0D1B3E]/90">
              {filtered.length} Submissions
            </span>
          </div>
        </div>

        {/* Student Roster Table FIRST */}
        <div className="w-full bg-[#FFFDF5] rounded-none border-x-0 border-y border-[#0D1B3E] p-4 sm:p-6 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs sm:text-sm font-extrabold text-[#0D1B3E]">
                Student Roster &amp; LSRW Status (Session {matrixSessionNum})
              </h2>
              <p className="text-[11px] text-[#0D1B3E]/65">
                Click View on any student to open their Student LSRW Hub
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={sessionFilter}
                onChange={(e) => setSessionFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFBEB] text-xs font-bold text-[#0D1B3E]/90 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">All Sessions</option>
                {sessionOptions.map((num) => (
                  <option key={num} value={String(num)}>
                    Session {num}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {students.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No students found in this batch yet.
            </p>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#0D1B3E] text-[11px] font-bold text-[#0D1B3E]/65">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 px-2">Batch</th>
                    <th className="py-2 px-2">Submissions</th>
                    <th className="py-2 px-2">Last Submitted</th>
                    <th className="py-2 pl-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students
                    .slice((rosterPage - 1) * pageSize, rosterPage * pageSize)
                    .map((st) => {
                    const studentSubs = submissions.filter(
                      (sub) =>
                        (sessionFilter === "ALL" ||
                          sub.sessionNumber === matrixSessionNum) &&
                        matchesStudent(sub, st)
                    );
                    const subCount = studentSubs.length;
                    const latestDateRaw = studentSubs
                      .map((s) => s.submittedAt)
                      .filter(Boolean)
                      .sort()
                      .pop();
                    const lastSubmitted = latestDateRaw
                      ? new Date(latestDateRaw).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })
                      : "—";

                    return (
                      <tr key={st.id} className="hover:bg-[#FFFBEB] transition">
                        <td className="py-3 pr-3">
                          <p className="font-bold text-[#0D1B3E]">{st.name}</p>
                          <p className="text-[11px] text-[#0D1B3E]/65">
                            {st.email || "—"}
                          </p>
                        </td>
                        <td className="py-3 px-2 text-xs font-medium text-[#0D1B3E]/75 whitespace-nowrap">
                          {st.batchName || "Assigned Batch"}
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap">
                          {subCount > 0 ? (
                            <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {subCount} Submitted
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-slate-400">
                              No submissions yet
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-2 text-xs font-medium text-[#0D1B3E]/75 whitespace-nowrap">
                          {lastSubmitted}
                        </td>
                        <td className="py-3 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setHubSessionNum(matrixSessionNum);
                              setHubStudent(st);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-bold transition cursor-pointer"
                          >
                            View Work →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {students.length > pageSize && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#0D1B3E]/20 text-xs">
                <span className="text-[#0D1B3E]/65 font-medium">
                  Showing {(rosterPage - 1) * pageSize + 1}–
                  {Math.min(rosterPage * pageSize, students.length)} of{" "}
                  {students.length} students
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={rosterPage === 1}
                    onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border-2 border-[#0D1B3E] bg-[#FFFDF5] text-[#0D1B3E]/90 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  {Array.from(
                    { length: Math.ceil(students.length / pageSize) },
                    (_, i) => i + 1
                  )
                    .filter((p) => {
                      const totalPages = Math.ceil(students.length / pageSize);
                      return (
                        p === 1 ||
                        p === totalPages ||
                        Math.abs(p - rosterPage) <= 1
                      );
                    })
                    .map((p, idx, arr) => {
                      const prev = arr[idx - 1];
                      return (
                        <React.Fragment key={p}>
                          {prev && p - prev > 1 && (
                            <span className="px-1 text-slate-400">...</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setRosterPage(p)}
                            className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                              rosterPage === p
                                ? "bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold shadow-[2px_2px_0px_#0D1B3E]"
                                : "border-2 border-[#0D1B3E] bg-[#FFFDF5] text-[#0D1B3E]/90 hover:bg-[#FFFBEB]"
                            }`}
                          >
                            {p}
                          </button>
                        </React.Fragment>
                      );
                    })}
                  <button
                    type="button"
                    disabled={
                      rosterPage >= Math.ceil(students.length / pageSize)
                    }
                    onClick={() =>
                      setRosterPage((p) =>
                        Math.min(Math.ceil(students.length / pageSize), p + 1)
                      )
                    }
                    className="px-2.5 py-1 rounded-lg border-2 border-[#0D1B3E] bg-[#FFFDF5] text-[#0D1B3E]/90 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
            </>
          )}
        </div>

        {/* Submissions List */}
        {filtered.length === 0 ? (
          <div className="bg-[#FFFDF5] rounded-3xl border-2 border-[#0D1B3E] p-10 text-center space-y-2">
            <ClipboardCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-[#0D1B3E]/90">
              No submissions match the selected filters
            </p>
            <p className="text-xs text-[#0D1B3E]/65">
              Student LSRW &amp; assignment submissions will appear here once submitted.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedBySession.map(([sessionNum, sessionSubs]) => {
              const pendingInSession = sessionSubs.filter(
                (s) => s.status !== "GRADED"
              ).length;
              return (
                <div key={sessionNum} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-xl bg-[#0D1B3E] text-[#FFFDF5] text-xs font-extrabold">
                        Session {sessionNum}
                      </span>
                      <span className="text-xs font-bold text-[#0D1B3E]/70">
                        {sessionSubs.length} submission{sessionSubs.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    {pendingInSession > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                        {pendingInSession} pending review
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-4">
                    {sessionSubs.map((sub) => {
                      const badge = getSkillBadge(sub.skillType);
                      const SkillIcon = badge.Icon;
                      const isGraded = sub.status === "GRADED";
                      const hasMcqScore =
                        sub.mcqScore !== undefined &&
                        sub.mcqScore !== null &&
                        String(sub.mcqScore).trim() !== "";

                      return (
                        <div
                          key={sub.id}
                          className="bg-[#FFFDF5] rounded-3xl border-2 border-[#0D1B3E] p-5 shadow-2xs space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0D1B3E]/20 pb-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#0D1B3E]/90 flex items-center justify-center shrink-0">
                                <User className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-extrabold text-[#0D1B3E] truncate">
                                  {sub.studentName}
                                </p>
                                {sub.studentEmail && (
                                  <p className="text-[11px] text-[#0D1B3E]/65 truncate">
                                    {sub.studentEmail}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#FEF3C7] text-[#0D1B3E]/90">
                                Session {sub.sessionNumber}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.cls}`}
                              >
                                <SkillIcon className="w-3.5 h-3.5" />
                                {sub.skillType}
                              </span>
                              {hasMcqScore && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-[#E0F2FE] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[1px_1px_0px_#0D1B3E]">
                                  Score: {sub.mcqScore}%
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border-2 border-[#0D1B3E] ${
                                  isGraded
                                    ? "bg-[#D1FAE5] text-[#065F46]"
                                    : "bg-[#FEF3C7] text-[#0D1B3E]"
                                }`}
                              >
                                {isGraded ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5" />
                                )}
                                {isGraded ? "Graded" : "Pending Review"}
                              </span>
                            </div>
                          </div>

                          {sub.title && (
                            <p className="text-xs font-extrabold text-[#0D1B3E]">
                              {sub.title}
                            </p>
                          )}

                          {sub.textResponse && (
                            <div className="p-3.5 rounded-2xl bg-[#FFFBEB] border-2 border-[#0D1B3E] space-y-1">
                              <p className="text-[11px] font-bold text-[#0D1B3E]/70 uppercase tracking-wide">
                                {getSkillResponseLabel(sub.skillType)}
                              </p>
                              <div className="text-xs font-semibold text-[#0D1B3E] whitespace-pre-line">
                                {sub.textResponse.replace(/\n*\[MCQ_ANSWERS\]:\s*\{[\s\S]*?\}/g, "").trim() || sub.textResponse}
                              </div>
                            </div>
                          )}

                  {renderInlineAttachment(
                    sub.fileUrl,
                    `${sub.studentName} — ${sub.skillType} (Session ${sub.sessionNumber})`,
                    openLightbox
                  )}

                  {/* Read-Only Auto-Evaluation Result Summary */}
                  {sub.feedback && (
                    <div className="p-3.5 rounded-2xl bg-[#D1FAE5]/60 border-2 border-[#0D1B3E] space-y-1">
                      <p className="text-[10px] font-black text-[#065F46] uppercase tracking-wider">
                        Evaluation Result
                      </p>
                      <p className="text-xs font-bold text-[#065F46]">
                        {sub.feedback}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {renderLightboxModal()}
    </div>
  );
}
