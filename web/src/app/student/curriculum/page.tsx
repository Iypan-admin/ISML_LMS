"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Lock,
  Unlock,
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
  Download,
} from "lucide-react";

type LsrwKey = "listening" | "reading" | "writing" | "speaking";

interface LsrwSkillContent {
  title?: string;
  description?: string;
  contentHtml?: string;
  mediaUrl?: string;
  mediaType?: "audio" | "video" | "image" | string;
  downloadUrl?: string;
  downloadLabel?: string;
}

interface CurriculumSession {
  id: string;
  sessionNumber: number;
  title: string;
  coreConcept?: string;
  contentHtml?: string;
  mediaUrl?: string;
  mediaType?: "audio" | "video" | "image" | string;
  downloadUrl?: string;
  downloadLabel?: string;
  isUnlocked?: boolean;
  lsrw?: Partial<Record<LsrwKey, LsrwSkillContent>>;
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

export default function StudentCurriculumPage() {
  const [sessions, setSessions] = useState<CurriculumSession[]>([]);
  const [meta, setMeta] = useState<CurriculumMeta>({
    courseName: "Language Mastery",
    batchName: "Active Batch",
    language: "English",
    level: "A1",
    unlockedUpTo: 1,
  });
  const [activeTabBySession, setActiveTabBySession] = useState<Record<string, LsrwKey>>({});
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
        const rawSessions: any[] = Array.isArray(payload)
          ? payload
          : Array.isArray(payload.sessions)
          ? payload.sessions
          : [];

        const unlockedUpTo = Number(
          payload.unlockedUpTo ??
            payload.completedLiveClasses ??
            payload.completedClasses ??
            payload.currentDay ??
            1
        );

        const normalized: CurriculumSession[] = rawSessions.map((s, idx) => {
          const sessionNumber = Number(s.sessionNumber ?? s.day ?? idx + 1);
          const isUnlocked =
            typeof s.isUnlocked === "boolean"
              ? s.isUnlocked
              : sessionNumber <= Math.max(1, unlockedUpTo);

          return {
            id: String(s.id ?? s._id ?? `session-${sessionNumber}`),
            sessionNumber,
            title: String(s.title ?? `Session ${sessionNumber}`),
            coreConcept: s.coreConcept ?? s.concept ?? "",
            contentHtml: s.contentHtml ?? s.lessonContent ?? s.html ?? "",
            mediaUrl: s.mediaUrl ?? s.videoUrl ?? s.audioUrl ?? "",
            mediaType: s.mediaType ?? "",
            downloadUrl: s.downloadUrl ?? s.attachmentUrl ?? "",
            downloadLabel: s.downloadLabel ?? "Download Lesson Resource",
            isUnlocked,
            lsrw: s.lsrw ?? {
              listening: s.listening,
              reading: s.reading,
              writing: s.writing,
              speaking: s.speaking,
            },
          };
        });

        setSessions(normalized);
        setMeta({
          courseName: String(payload.courseName ?? payload.course ?? "Language Mastery"),
          batchName: String(payload.batchName ?? payload.batch ?? "Active Batch"),
          language: String(payload.language ?? "English"),
          level: String(payload.level ?? "A1"),
          unlockedUpTo: Math.max(1, unlockedUpTo),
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

  const getActiveTab = (sessionId: string): LsrwKey =>
    activeTabBySession[sessionId] ?? "listening";

  const setActiveTab = (sessionId: string, tab: LsrwKey) => {
    setActiveTabBySession((prev) => ({ ...prev, [sessionId]: tab }));
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Header: Course, Batch, Language & Level */}
        <header className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                My Curriculum
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Session-based LSRW Curriculum
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Sessions unlock progressively based on your batch progress and completed live classes.
              </p>
            </div>

            <div
              className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center"
              aria-label="Course, Batch, Language and Level"
            >
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 sm:text-sm">
                <GraduationCap className="h-4 w-4 shrink-0 text-indigo-600" />
                <span className="truncate">{meta.courseName}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 sm:text-sm">
                <Users className="h-4 w-4 shrink-0 text-indigo-600" />
                <span className="truncate">{meta.batchName}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 sm:text-sm">
                <Globe className="h-4 w-4 shrink-0 text-indigo-600" />
                <span>{meta.language}</span>
              </span>
              <span className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white sm:text-sm">
                <Layers className="h-4 w-4 shrink-0" />
                <span>Level {meta.level}</span>
              </span>
            </div>
          </div>
        </header>

        {/* Curriculum Sessions */}
        <section aria-labelledby="curriculum-sessions-heading" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="curriculum-sessions-heading"
              className="flex items-center gap-2 text-base font-semibold text-slate-900 sm:text-lg"
            >
              <BookOpen className="h-5 w-5 text-indigo-600" />
              Learning Sessions
            </h2>
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
              Unlocked up to Session {meta.unlockedUpTo}
            </span>
          </div>

          {loading && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-600">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              <span>Loading your curriculum sessions...</span>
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

          {!loading && !error && sessions.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No curriculum sessions available yet.
            </div>
          )}

          {!loading &&
            !error &&
            sessions.map((session) => {
              const unlocked = Boolean(session.isUnlocked);
              const activeTab = getActiveTab(session.id);
              const activeSkill = session.lsrw?.[activeTab];

              if (!unlocked) {
                return (
                  <article
                    key={session.id}
                    className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-100/80 p-5 opacity-80 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-500">
                        <Lock className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Session {session.sessionNumber}
                        </p>
                        <h3 className="text-base font-semibold text-slate-700">
                          {session.title}
                        </h3>
                      </div>
                    </div>
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-600">
                      <Lock className="h-3.5 w-3.5" />
                      Locked
                    </span>
                  </article>
                );
              }

              return (
                <article
                  key={session.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                >
                  {/* Session Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                        <Unlock className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                          Session {session.sessionNumber}
                        </p>
                        <h3 className="text-base font-bold text-slate-900 sm:text-lg">
                          {session.title}
                        </h3>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Unlocked
                    </span>
                  </div>

                  <div className="space-y-6 p-5 sm:p-6">
                    {/* Core Concept & Lesson Content */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700 sm:text-sm">
                        Core Concept &amp; Lesson Content
                      </h4>
                      {session.coreConcept && (
                        <p className="mt-2 text-sm font-medium text-slate-800">
                          {session.coreConcept}
                        </p>
                      )}
                      {session.contentHtml && (
                        <div
                          className="prose prose-sm mt-3 max-w-none text-slate-700"
                          dangerouslySetInnerHTML={{ __html: session.contentHtml }}
                        />
                      )}
                      {session.mediaUrl && (
                        <div className="mt-4">
                          {session.mediaType === "audio" ? (
                            <audio controls className="w-full" src={session.mediaUrl} />
                          ) : session.mediaType === "image" ? (
                            <img
                              src={session.mediaUrl}
                              alt={session.title}
                              className="max-h-72 rounded-lg border border-slate-200 object-cover"
                            />
                          ) : (
                            <video
                              controls
                              className="max-h-80 w-full rounded-lg border border-slate-200 bg-black"
                              src={session.mediaUrl}
                            />
                          )}
                        </div>
                      )}
                      {session.downloadUrl && (
                        <div className="mt-4">
                          <a
                            href={session.downloadUrl}
                            download
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 sm:text-sm"
                          >
                            <Download className="h-4 w-4 text-indigo-600" />
                            {session.downloadLabel || "Download Resource"}
                          </a>
                        </div>
                      )}
                    </div>

                    {/* LSRW Tabs */}
                    <div>
                      <div
                        className="grid grid-cols-2 gap-2 border-b border-slate-200 pb-3 sm:flex sm:flex-wrap"
                        role="tablist"
                        aria-label={`LSRW skills for ${session.title}`}
                      >
                        {LSRW_TABS.map(({ key, label, icon: Icon }) => {
                          const isActive = activeTab === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              onClick={() => setActiveTab(session.id, key)}
                              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors sm:text-sm ${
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

                      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
                        <h5 className="text-base font-semibold capitalize text-slate-900">
                          {activeSkill?.title ?? `${activeTab} Practice`}
                        </h5>
                        {activeSkill?.description && (
                          <p className="mt-1.5 text-sm text-slate-600">
                            {activeSkill.description}
                          </p>
                        )}
                        {activeSkill?.contentHtml && (
                          <div
                            className="prose prose-sm mt-3 max-w-none text-slate-700"
                            dangerouslySetInnerHTML={{ __html: activeSkill.contentHtml }}
                          />
                        )}
                        {activeSkill?.mediaUrl && (
                          <div className="mt-4">
                            {activeSkill.mediaType === "audio" ? (
                              <audio controls className="w-full" src={activeSkill.mediaUrl} />
                            ) : (
                              <video
                                controls
                                className="max-h-72 w-full rounded-lg border border-slate-200 bg-black"
                                src={activeSkill.mediaUrl}
                              />
                            )}
                          </div>
                        )}
                        {activeSkill?.downloadUrl && (
                          <div className="mt-4">
                            <a
                              href={activeSkill.downloadUrl}
                              download
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 sm:text-sm"
                            >
                              <Download className="h-4 w-4 text-indigo-600" />
                              {activeSkill.downloadLabel || "Download Activity"}
                            </a>
                          </div>
                        )}
                        {!activeSkill?.description &&
                          !activeSkill?.contentHtml &&
                          !activeSkill?.mediaUrl && (
                            <p className="mt-2 text-sm text-slate-500">
                              Complete the {activeTab} activity for this session.
                            </p>
                          )}

                        {/* Action Buttons */}
                        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                          <Link
                            href="/assignments"
                            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                          >
                            Go to Assignment
                            <ArrowRight className="h-4 w-4" />
                          </Link>

                          {activeTab === "speaking" && (
                            <Link
                              href="/speaking-practice"
                              className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
                            >
                              <Sparkles className="h-4 w-4" />
                              Practice with AI Speaking Agent
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
        </section>
      </div>
    </div>
  );
}
