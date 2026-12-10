"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ClipboardCheck,
  Headphones,
  FileText,
  PenTool,
  Mic,
  CheckCircle2,
  Clock,
  Loader2,
  AlertCircle,
  Send,
  User,
  Filter,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";

type SkillFilter = "ALL" | "LISTENING" | "READING" | "WRITING" | "SPEAKING";

interface SubmissionItem {
  id: string;
  studentName: string;
  studentEmail?: string;
  sessionNumber: number;
  skillType: string;
  title?: string;
  textResponse?: string;
  fileUrl?: string;
  status?: string;
  grade?: string;
  feedback?: string;
  submittedAt?: string;
}

interface BatchStudent {
  id: string;
  name: string;
  email?: string;
  batchName?: string;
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
    cls: "bg-slate-100 text-slate-700 border-slate-200",
    Icon: ClipboardCheck,
  };
}

function renderInlineAttachment(fileUrl?: string) {
  if (!fileUrl) return null;
  const lower = fileUrl.toLowerCase();
  if (/\.(mp3|wav|ogg|m4a|webm)(\?|$)/i.test(lower)) {
    return (
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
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
  if (/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(lower)) {
    return (
      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
        <img
          src={fileUrl}
          alt="Student submission"
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          className="w-full max-h-96 object-contain"
        />
      </div>
    );
  }
  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
      <iframe
        src={`${fileUrl}${fileUrl.includes("#") ? "&" : "#"}toolbar=0&navpanes=0`}
        title="Student Document Submission"
        onContextMenu={(e) => e.preventDefault()}
        className="w-full h-80 border-0"
      />
    </div>
  );
}

export default function TutorAssignmentsPage() {
  const { showSuccess, showInfo } = useToast();
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [students, setStudents] = useState<BatchStudent[]>([]);
  const [curriculumSessions, setCurriculumSessions] = useState<number[]>([1]);
  const [selectedStudent, setSelectedStudent] = useState<string>("ALL");
  const [hubStudent, setHubStudent] = useState<BatchStudent | null>(null);
  const [hubSessionNum, setHubSessionNum] = useState<number>(1);
  const [rosterPage, setRosterPage] = useState<number>(1);
  const pageSize = 10;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [skillFilter, setSkillFilter] = useState<SkillFilter>("ALL");
  const [sessionFilter, setSessionFilter] = useState<string>("ALL");

  const [draftGrades, setDraftGrades] = useState<Record<string, string>>({});
  const [draftFeedback, setDraftFeedback] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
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
          feedback: row.feedback || "",
          submittedAt: row.submittedAt || row.createdAt || undefined,
        }));

        setSubmissions(normalized);
        const gradesInit: Record<string, string> = {};
        const fbInit: Record<string, string> = {};
        normalized.forEach((s) => {
          gradesInit[s.id] = s.grade || "";
          fbInit[s.id] = s.feedback || "";
        });
        setDraftGrades(gradesInit);
        setDraftFeedback(fbInit);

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

        // Extract session numbers from /api/portals/curriculum-sessions
        const rawCurr = Array.isArray(cData?.data)
          ? cData.data
          : Array.isArray(cData?.sessions)
          ? cData.sessions
          : Array.isArray(cData)
          ? cData
          : [];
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

  const handleSaveGrade = async (sub: SubmissionItem) => {
    const grade = (draftGrades[sub.id] || "").trim();
    const feedback = (draftFeedback[sub.id] || "").trim();
    if (!grade && !feedback) {
      showInfo("Please enter a score/grade or feedback before saving.");
      return;
    }

    setSavingId(sub.id);
    try {
      const res = await fetch("/api/portals/assignments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sub.id,
          grade,
          feedback,
          status: "GRADED",
        }),
      });
      if (!res.ok) {
        throw new Error(`Failed to save grade (${res.status})`);
      }
      setSubmissions((prev) =>
        prev.map((item) =>
          item.id === sub.id
            ? { ...item, grade, feedback, status: "GRADED" }
            : item
        )
      );
      showSuccess(`Saved grade & feedback for ${sub.studentName}.`);
    } catch (err: any) {
      showInfo(err?.message || "Could not save grade.");
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] flex items-center justify-center p-6">
        <div className="flex items-center gap-2.5 text-sm font-bold text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          Loading LSRW &amp; Assignment Submissions...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] flex items-center justify-center p-6">
        <div className="w-full bg-white rounded-3xl border border-rose-200 p-6 text-center space-y-2 shadow-2xs">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-sm font-extrabold text-slate-900">
            Could not load submissions
          </h2>
          <p className="text-xs text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  if (hubStudent) {
    const skills: SkillFilter[] = ["LISTENING", "READING", "WRITING", "SPEAKING"];
    const studentAllSubs = submissions.filter(
      (s) =>
        s.studentName.toLowerCase() === hubStudent.name.toLowerCase() ||
        (hubStudent.email && s.studentEmail === hubStudent.email)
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
      .map((s) => parseFloat(String(s.grade || "")))
      .filter((n) => !Number.isNaN(n));
    const avgScore =
      numericGrades.length > 0
        ? (
            numericGrades.reduce((a, b) => a + b, 0) / numericGrades.length
          ).toFixed(1)
        : "—";

    const availableSessions = Array.from(
      new Set([...curriculumSessions, ...sessionOptions])
    ).sort((a, b) => a - b);

    return (
      <div className="-m-4 sm:-m-6 lg:-m-8 min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] text-slate-900 p-0 w-[calc(100%+2rem)] sm:w-[calc(100%+3rem)] lg:w-[calc(100%+4rem)]">
        <div className="w-full space-y-4">
          {/* Back + Analytics Header */}
          <div className="bg-white rounded-none border-x-0 border-y border-slate-200/80 p-4 sm:p-6 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setHubStudent(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                ← Back to Student Roster
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {availableSessions.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setHubSessionNum(num)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      hubSessionNum === num
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    Session {num}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-black text-slate-900">
                    {hubStudent.name}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {hubStudent.email || "No email"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-100">
                  <p className="text-[10px] font-bold text-indigo-700 uppercase">
                    Completion
                  </p>
                  <p className="text-sm font-black text-slate-900">
                    {completionPct}%
                  </p>
                </div>
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-100">
                  <p className="text-[10px] font-bold text-emerald-700 uppercase">
                    Avg Score
                  </p>
                  <p className="text-sm font-black text-slate-900">{avgScore}</p>
                </div>
                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-100">
                  <p className="text-[10px] font-bold text-amber-700 uppercase">
                    Sub / Pend
                  </p>
                  <p className="text-sm font-black text-slate-900">
                    {submittedCount} / {pendingCount}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Separate LSRW Skill Sections */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 px-0">
            {(["LISTENING", "READING", "WRITING", "SPEAKING"] as const).map(
              (sk) => {
                const sub = sessionSubs.find((s) => s.skillType === sk);
                const badge = getSkillBadge(sk);
                const SkillIcon = badge.Icon;

                return (
                  <div
                    key={sk}
                    className="bg-white rounded-none border-x-0 lg:border-x border-y border-slate-200/80 p-5 shadow-2xs space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border ${badge.cls}`}
                      >
                        <SkillIcon className="w-3.5 h-3.5" />
                        {sk}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md ${
                          !sub
                            ? "bg-slate-100 text-slate-500"
                            : sub.status === "GRADED"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {!sub
                          ? "Pending"
                          : sub.status === "GRADED"
                          ? "Graded"
                          : "Submitted"}
                      </span>
                    </div>

                    {!sub ? (
                      <p className="text-xs text-slate-400 py-6 text-center">
                        No submission uploaded for {sk} in Session {hubSessionNum}.
                      </p>
                    ) : (
                      <>
                        {sub.textResponse && (
                          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs text-slate-700 whitespace-pre-line">
                            {sub.textResponse}
                          </div>
                        )}
                        {renderInlineAttachment(sub.fileUrl)}

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-2 border-t border-slate-100">
                          <div className="sm:col-span-4 space-y-1">
                            <label className="text-[10px] font-bold text-slate-600">
                              Score / Grade
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. 9"
                              value={draftGrades[sub.id] || ""}
                              onChange={(e) =>
                                setDraftGrades((prev) => ({
                                  ...prev,
                                  [sub.id]: e.target.value,
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                          <div className="sm:col-span-5 space-y-1">
                            <label className="text-[10px] font-bold text-slate-600">
                              Feedback
                            </label>
                            <input
                              type="text"
                              placeholder="Write feedback..."
                              value={draftFeedback[sub.id] || ""}
                              onChange={(e) =>
                                setDraftFeedback((prev) => ({
                                  ...prev,
                                  [sub.id]: e.target.value,
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <button
                              type="button"
                              disabled={savingId === sub.id}
                              onClick={() => handleSaveGrade(sub)}
                              className="w-full px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              {savingId === sub.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              Save Grade
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              }
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="-m-4 sm:-m-6 lg:-m-8 min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] text-slate-900 p-0 w-[calc(100%+2rem)] sm:w-[calc(100%+3rem)] lg:w-[calc(100%+4rem)]">
      <div className="w-full space-y-4">
        {/* Header */}
        <div className="bg-white rounded-none border-x-0 border-y border-slate-200/80 p-4 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                Tutor LSRW &amp; Assignment Review Desk
              </h1>
              <p className="text-xs text-slate-500 font-medium">
                Review student Listening, Reading, Writing &amp; Speaking submissions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700">
              {filtered.length} Submissions
            </span>
          </div>
        </div>

        {/* Student Roster Table FIRST */}
        <div className="w-full bg-white rounded-none border-x-0 border-y border-slate-200/80 p-4 sm:p-6 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Student Roster &amp; LSRW Status (Session {matrixSessionNum})
              </h2>
              <p className="text-[11px] text-slate-500">
                Click View on any student to open their Student LSRW Hub
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={sessionFilter}
                onChange={(e) => setSessionFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                  <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500">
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
                        (sub.studentName.toLowerCase() ===
                          st.name.toLowerCase() ||
                          (st.email && sub.studentEmail === st.email))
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
                      <tr key={st.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3 pr-3">
                          <p className="font-bold text-slate-800">{st.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {st.email || "—"}
                          </p>
                        </td>
                        <td className="py-3 px-2 text-xs font-medium text-slate-600 whitespace-nowrap">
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
                        <td className="py-3 px-2 text-xs font-medium text-slate-600 whitespace-nowrap">
                          {lastSubmitted}
                        </td>
                        <td className="py-3 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setHubSessionNum(matrixSessionNum);
                              setHubStudent(st);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer"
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
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                <span className="text-slate-500 font-medium">
                  Showing {(rosterPage - 1) * pageSize + 1}–
                  {Math.min(rosterPage * pageSize, students.length)} of{" "}
                  {students.length} students
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={rosterPage === 1}
                    onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold disabled:opacity-40 cursor-pointer"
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
                                ? "bg-indigo-600 text-white"
                                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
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
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold disabled:opacity-40 cursor-pointer"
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
          <div className="bg-white rounded-3xl border border-slate-200/80 p-10 text-center space-y-2">
            <ClipboardCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">
              No submissions match the selected filters
            </p>
            <p className="text-xs text-slate-500">
              Student LSRW &amp; assignment submissions will appear here once submitted.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filtered.map((sub) => {
              const badge = getSkillBadge(sub.skillType);
              const SkillIcon = badge.Icon;
              const isGraded = sub.status === "GRADED";

              return (
                <div
                  key={sub.id}
                  className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-2xs space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-slate-900 truncate">
                          {sub.studentName}
                        </p>
                        {sub.studentEmail && (
                          <p className="text-[11px] text-slate-500 truncate">
                            {sub.studentEmail}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700">
                        Session {sub.sessionNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.cls}`}
                      >
                        <SkillIcon className="w-3.5 h-3.5" />
                        {sub.skillType}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                          isGraded
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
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
                    <p className="text-xs font-extrabold text-slate-800">
                      {sub.title}
                    </p>
                  )}

                  {sub.textResponse && (
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs text-slate-700 whitespace-pre-line">
                      {sub.textResponse}
                    </div>
                  )}

                  {renderInlineAttachment(sub.fileUrl)}

                  {/* Grading Controls */}
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-3 space-y-1">
                      <label className="text-[11px] font-bold text-slate-600">
                        Score / Grade
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 9/10 or A"
                        value={draftGrades[sub.id] || ""}
                        onChange={(e) =>
                          setDraftGrades((prev) => ({
                            ...prev,
                            [sub.id]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-7 space-y-1">
                      <label className="text-[11px] font-bold text-slate-600">
                        Tutor Feedback
                      </label>
                      <input
                        type="text"
                        placeholder="Write constructive feedback..."
                        value={draftFeedback[sub.id] || ""}
                        onChange={(e) =>
                          setDraftFeedback((prev) => ({
                            ...prev,
                            [sub.id]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        disabled={savingId === sub.id}
                        onClick={() => handleSaveGrade(sub)}
                        className="w-full px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        {savingId === sub.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
