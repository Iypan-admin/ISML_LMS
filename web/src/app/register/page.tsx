"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Globe,
  GraduationCap,
  Loader2,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from "lucide-react";

interface CourseOption {
  id: string;
  name: string;
  language?: string;
  level?: string;
}

interface BatchOption {
  id: string;
  name: string;
  courseId?: string;
  schedule?: string;
  maxStudents?: number;
  enrolledCount?: number;
  isFull?: boolean;
}

const COUNTRY_CODES = [
  { code: "+91", iso: "in", name: "India", minDigits: 10, maxDigits: 10 },
  { code: "+1", iso: "us", name: "United States", minDigits: 10, maxDigits: 10 },
  { code: "+44", iso: "gb", name: "United Kingdom", minDigits: 10, maxDigits: 10 },
  { code: "+971", iso: "ae", name: "UAE", minDigits: 9, maxDigits: 9 },
  { code: "+65", iso: "sg", name: "Singapore", minDigits: 8, maxDigits: 8 },
  { code: "+61", iso: "au", name: "Australia", minDigits: 9, maxDigits: 9 },
  { code: "+33", iso: "fr", name: "France", minDigits: 9, maxDigits: 9 },
  { code: "+49", iso: "de", name: "Germany", minDigits: 10, maxDigits: 11 },
  { code: "+81", iso: "jp", name: "Japan", minDigits: 10, maxDigits: 10 },
  { code: "+82", iso: "kr", name: "South Korea", minDigits: 9, maxDigits: 10 },
  { code: "+34", iso: "es", name: "Spain", minDigits: 9, maxDigits: 9 },
];

const FALLBACK_LANGUAGES = ["French", "German", "Japanese", "Korean", "Spanish"];

const LANGUAGE_META: Record<
  string,
  { bg: string; badge: string; tagline: string }
> = {
  French: { bg: "bg-white", badge: "FR", tagline: "CEFR A1–C1" },
  German: { bg: "bg-[#FEF3C7]", badge: "DE", tagline: "Goethe Prep" },
  Japanese: { bg: "bg-[#FFE4EC]", badge: "JP", tagline: "JLPT N5–N1" },
  Korean: { bg: "bg-[#DCFCE7]", badge: "KR", tagline: "TOPIK I–II" },
  Spanish: { bg: "bg-[#EDE9FE]", badge: "ES", tagline: "DELE A1–B2" },
};

const FALLBACK_COURSES: CourseOption[] = [
  { id: "course-fr-a1", name: "French CEFR A1 (Beginner)", language: "French", level: "A1" },
  { id: "course-de-a1", name: "German Goethe A1 Prep", language: "German", level: "A1" },
  { id: "course-jp-n5", name: "Japanese JLPT N5 Elementary", language: "Japanese", level: "N5" },
  { id: "course-ko-1", name: "Korean TOPIK I Beginner", language: "Korean", level: "Level 1" },
  { id: "course-es-a1", name: "Spanish DELE A1 Diploma", language: "Spanish", level: "A1" },
];

const FALLBACK_BATCHES: BatchOption[] = [
  { id: "batch-wd-morn", name: "Weekday Morning", schedule: "07:30 AM – 09:00 AM IST (MON, WED, FRI)" },
  { id: "batch-wd-eve", name: "Weekday Evening", schedule: "06:30 PM – 08:00 PM IST (TUE, THU, SAT)" },
  { id: "batch-we-morn", name: "Weekend Morning", schedule: "10:00 AM – 12:00 PM IST (SAT, SUN)" },
];

function formatBatchLabel(batch: BatchOption): string {
  const base = batch.schedule && batch.schedule.trim()
    ? `${batch.name} • ${batch.schedule.trim()}`
    : batch.name;
  if (batch.isFull) return `${base} (Batch Full)`;
  if (batch.maxStudents && batch.maxStudents > 0) {
    const left = Math.max(0, batch.maxStudents - (batch.enrolledCount ?? 0));
    return `${base} (${left} seats left)`;
  }
  return base;
}

function RetailRegisterContent() {
  const searchParams = useSearchParams();
  const paramLanguage = searchParams.get("language") || "";
  const paramCourseId = searchParams.get("courseId") || "";
  const paramBatchId = searchParams.get("batchId") || "";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [showCountryMenu, setShowCountryMenu] = useState(false);
  const [phone, setPhone] = useState("");
  const [language, setLanguage] = useState(paramLanguage || "French");
  const [courseId, setCourseId] = useState(paramCourseId || "");
  const [batchId, setBatchId] = useState(paramBatchId || "");

  const [courses, setCourses] = useState<CourseOption[]>(FALLBACK_COURSES);
  const [batches, setBatches] = useState<BatchOption[]>(FALLBACK_BATCHES);
  const [loadingOptions, setLoadingOptions] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadOptions() {
      try {
        const res = await fetch("/api/portals/public/retail-catalog").catch(() => null);
        if (!active) return;

        if (res && res.ok) {
          const json = await res.json().catch(() => null);
          const rawCourses = Array.isArray(json?.courses) ? json.courses : [];
          const rawBatches = Array.isArray(json?.batches) ? json.batches : [];

          if (rawCourses.length > 0) {
            const mappedCourses: CourseOption[] = rawCourses.map((c: any) => {
              const langName =
                typeof c.language === "object" && c.language !== null
                  ? c.language.name || c.language.code
                  : c.language;
              return {
                id: String(c.id || c.code || c.name),
                name: String(c.name || c.title || c.courseName || "Course"),
                language: langName ? String(langName) : undefined,
                level: c.level ? String(c.level) : undefined,
              };
            });
            setCourses(mappedCourses);
          }

          if (rawBatches.length > 0) {
            const mappedBatches: BatchOption[] = rawBatches.map((b: any) => ({
              id: String(b.id || b.code || b.name),
              name: String(b.name || b.batchName || b.title || "Batch"),
              courseId: b.courseId ? String(b.courseId) : undefined,
              schedule: b.schedule ? String(b.schedule) : undefined,
              maxStudents: b.maxStudents !== undefined ? Number(b.maxStudents) : undefined,
              enrolledCount: b.enrolledCount !== undefined ? Number(b.enrolledCount) : undefined,
              isFull: Boolean(b.isFull),
            }));
            setBatches(mappedBatches);
          }
        }
      } finally {
        if (active) setLoadingOptions(false);
      }
    }

    loadOptions();
    return () => {
      active = false;
    };
  }, []);

  const languageOptions = useMemo(() => {
    const fromCourses = courses
      .map((c) => c.language)
      .filter((l): l is string => Boolean(l));
    return Array.from(new Set([...FALLBACK_LANGUAGES, ...fromCourses]));
  }, [courses]);

  // Sync URL ?language=... if it matches an available language
  useEffect(() => {
    if (paramLanguage) {
      const match = languageOptions.find(
        (l) => l.toLowerCase() === paramLanguage.trim().toLowerCase()
      );
      if (match) setLanguage(match);
    }
  }, [paramLanguage, languageOptions]);

  const filteredCourses = useMemo(() => {
    const byLang = courses.filter(
      (c) => !c.language || c.language.toLowerCase() === language.toLowerCase()
    );
    return byLang.length > 0 ? byLang : courses;
  }, [courses, language]);

  useEffect(() => {
    if (filteredCourses.length === 0) return;
    if (paramCourseId && filteredCourses.some((c) => c.id === paramCourseId)) {
      setCourseId(paramCourseId);
      return;
    }
    if (!filteredCourses.some((c) => c.id === courseId)) {
      setCourseId(filteredCourses[0].id);
    }
  }, [filteredCourses, courseId, paramCourseId]);

  const filteredBatches = useMemo(() => {
    const byCourse = batches.filter((b) => !b.courseId || b.courseId === courseId);
    return byCourse.length > 0 ? byCourse : batches;
  }, [batches, courseId]);

  useEffect(() => {
    if (filteredBatches.length === 0) return;
    if (paramBatchId && filteredBatches.some((b) => b.id === paramBatchId)) {
      setBatchId(paramBatchId);
      return;
    }
    if (!filteredBatches.some((b) => b.id === batchId)) {
      setBatchId(filteredBatches[0].id);
    }
  }, [filteredBatches, batchId, paramBatchId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const phoneDigits = phone.replace(/[^\d]/g, "");

    const selectedCountry = COUNTRY_CODES.find((c) => c.code === countryCode) || COUNTRY_CODES[0];

    if (trimmedName.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (phoneDigits.length < selectedCountry.minDigits || phoneDigits.length > selectedCountry.maxDigits) {
      const reqText =
        selectedCountry.minDigits === selectedCountry.maxDigits
          ? `${selectedCountry.minDigits}-digit`
          : `${selectedCountry.minDigits}–${selectedCountry.maxDigits} digit`;
      setError(`Please enter a valid ${reqText} mobile number for ${selectedCountry.name} (${selectedCountry.code}).`);
      return;
    }
    if (!language || !courseId || !batchId) {
      setError("Please select your language, course, and batch.");
      return;
    }

    const fullPhone = `${countryCode}${phoneDigits}`;
    const selectedCourse = courses.find((c) => c.id === courseId);
    const selectedBatch = batches.find((b) => b.id === batchId);

    if (selectedBatch?.isFull) {
      setError(`Batch "${selectedBatch.name}" is full. Please select another available batch.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/portals/retail-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          fullName: trimmedName,
          email: trimmedEmail,
          phone: fullPhone,
          language,
          courseId,
          courseName: selectedCourse?.name,
          batchId,
          batchName: selectedBatch?.name,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
      }

      setSubmitted(true);
    } catch (err: any) {
      setError(toFriendlyError(err?.message || ""));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#FFFDF7] text-[#0B1B3D] flex flex-col">
      {/* Top Navigation Bar */}
      <header className="w-full border-b-2 border-[#0B1B3D] bg-[#FFFDF7]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="relative w-10 h-10 rounded-xl bg-white border-2 border-[#0B1B3D] shadow-[3px_3px_0px_#0B1B3D] overflow-hidden transition-transform group-hover:-translate-y-0.5">
              <Image src="/logo.png" alt="AiYpan Logo" fill unoptimized className="object-contain p-1" priority />
            </div>
            <div>
              <p className="text-base font-extrabold tracking-tight text-[#0B1B3D] leading-none">
                AiYpan
              </p>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B1B3D]/70 mt-0.5">
                Language Quest
              </p>
            </div>
          </Link>

          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold px-3.5 py-2 rounded-xl bg-white border-2 border-[#0B1B3D] shadow-[3px_3px_0px_#0B1B3D] hover:-translate-y-0.5 active:translate-y-0 transition-transform text-[#0B1B3D]"
          >
            <ArrowLeft className="w-4 h-4" />
            Sign in
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
        {/* Left Hero / Benefits Panel */}
        <aside className="order-2 lg:order-1 lg:col-span-5 space-y-5 lg:pt-2">
          <div className="bg-gradient-to-br from-[#FEF3C7] via-[#FFE4EC] to-[#EDE9FE] border-2 border-[#0B1B3D] rounded-3xl p-6 sm:p-7 shadow-[5px_5px_0px_#0B1B3D] space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border-2 border-[#0B1B3D] text-xs font-extrabold text-[#0B1B3D] shadow-[2px_2px_0px_#0B1B3D]">
              <Sparkles className="w-3.5 h-3.5 text-[#FF9500]" />
              Live Instructor-Led Batches
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-[1.15] text-[#0B1B3D]">
              Start Your Global Language Quest
            </h1>
            <p className="text-sm sm:text-base font-medium text-[#0B1B3D]/80 leading-relaxed">
              Join structured, interactive AiYpan batches built for real-world fluency and international certifications.
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              {[
                { code: "FR", name: "French", bg: "bg-white" },
                { code: "DE", name: "German", bg: "bg-[#FEF3C7]" },
                { code: "JP", name: "Japanese", bg: "bg-[#FFE4EC]" },
                { code: "KR", name: "Korean", bg: "bg-[#DCFCE7]" },
                { code: "ES", name: "Spanish", bg: "bg-[#EDE9FE]" },
              ].map((item) => (
                <span
                  key={item.code}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${item.bg} border-2 border-[#0B1B3D] text-xs font-extrabold text-[#0B1B3D] shadow-[2px_2px_0px_#0B1B3D]`}
                >
                  <span>{item.code}</span>
                  <span className="font-semibold">{item.name}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#FFE4EC]/65 border-2 border-[#0B1B3D]">
              <div className="w-9 h-9 rounded-xl bg-white border-2 border-[#0B1B3D] flex items-center justify-center shrink-0">
                <Users className="w-4.5 h-4.5 text-[#0B1B3D]" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#0B1B3D]">Small-Group Live Batches</p>
                <p className="text-xs font-medium text-[#0B1B3D]/75">
                  Interactive speaking practice with certified trainers.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#DCFCE7]/65 border-2 border-[#0B1B3D]">
              <div className="w-9 h-9 rounded-xl bg-white border-2 border-[#0B1B3D] flex items-center justify-center shrink-0">
                <Clock className="w-4.5 h-4.5 text-[#0B1B3D]" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#0B1B3D]">Flexible Weekday &amp; Weekend Slots</p>
                <p className="text-xs font-medium text-[#0B1B3D]/75">
                  Pick a batch schedule that fits your routine.
                </p>
              </div>
            </div>
          </div>
        </aside>

        {/* Right Registration Card */}
        <section className="order-1 lg:order-2 lg:col-span-7 flex justify-center lg:justify-end">
          <div className="max-w-xl w-full bg-white border-2 border-[#0B1B3D] rounded-3xl p-5 sm:p-7 shadow-[6px_6px_0px_#0B1B3D]">
            {submitted ? (
              <div className="py-8 text-center space-y-5">
                <div className="w-16 h-16 rounded-2xl bg-[#DCFCE7] border-2 border-[#0B1B3D] shadow-[4px_4px_0px_#0B1B3D] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8 text-[#0B1B3D]" />
                </div>
                <div className="space-y-2 max-w-md mx-auto">
                  <h2 className="text-2xl font-extrabold text-[#0B1B3D]">
                    Registration Submitted!
                  </h2>
                  <p className="text-sm font-medium text-[#0B1B3D]/80 leading-relaxed">
                    Thank you, <span className="font-extrabold text-[#0B1B3D]">{fullName}</span>! Your{" "}
                    <span className="font-extrabold text-[#0B1B3D]">{language}</span> batch registration has been received. Our admissions team will review and email your AiYpan Student Portal credentials shortly.
                  </p>
                </div>
                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <Link
                    href="/login"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#FF9500] hover:bg-[#F59E0B] text-[#0B1B3D] text-sm font-extrabold border-2 border-[#0B1B3D] shadow-[4px_4px_0px_#0B1B3D] hover:-translate-y-0.5 transition-transform"
                  >
                    Go to Student Login
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setFullName("");
                      setEmail("");
                      setPhone("");
                      setError(null);
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-3 rounded-xl bg-[#FFFDF7] hover:bg-[#FEF3C7] text-[#0B1B3D] text-sm font-bold border-2 border-[#0B1B3D] shadow-[3px_3px_0px_#0B1B3D] transition-colors"
                  >
                    Register another student
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="space-y-0.5">
                  <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0B1B3D]">
                    Student Registration
                  </h2>
                  <p className="text-xs sm:text-sm font-medium text-[#0B1B3D]/75">
                    Pick your language quest, choose a live batch, and reserve your seat.
                  </p>
                </div>

                {error && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FFE4EC] border-2 border-[#0B1B3D] text-sm font-bold text-[#0B1B3D] shadow-[3px_3px_0px_#0B1B3D]">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {/* Language, Course & Batch */}
                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="fullName"
                      className="block text-xs font-bold text-[#0B1B3D] mb-1.5"
                    >
                      Full Name *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#0B1B3D]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="fullName"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Aarav Sharma"
                        className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#FFFDF7] border-2 border-[#0B1B3D] text-sm font-semibold text-[#0B1B3D] placeholder:text-[#0B1B3D]/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9500]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="email"
                        className="block text-xs font-bold text-[#0B1B3D] mb-1.5"
                      >
                        Email Address *
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#0B1B3D]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#FFFDF7] border-2 border-[#0B1B3D] text-sm font-semibold text-[#0B1B3D] placeholder:text-[#0B1B3D]/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9500]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="phone"
                        className="block text-xs font-bold text-[#0B1B3D] mb-1.5"
                      >
                        Phone / WhatsApp *
                      </label>
                      <div className="flex gap-2">
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            aria-label="Country Code"
                            onClick={() => setShowCountryMenu((prev) => !prev)}
                            className="h-11 px-2.5 rounded-xl bg-[#FEF3C7]/70 border-2 border-[#0B1B3D] text-xs font-extrabold text-[#0B1B3D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9500] cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <img
                              src={`https://flagcdn.com/w40/${(COUNTRY_CODES.find((c) => c.code === countryCode) || COUNTRY_CODES[0]).iso}.png`}
                              alt={countryCode}
                              className="w-5 h-3.5 object-cover rounded-[2px] border border-[#0B1B3D]/30 shrink-0"
                            />
                            <span>{countryCode}</span>
                            <ChevronDown className="w-3.5 h-3.5 text-[#0B1B3D]" />
                          </button>

                          {showCountryMenu && (
                            <div className="absolute left-0 top-12 z-30 w-48 max-h-56 overflow-y-auto rounded-xl bg-white border-2 border-[#0B1B3D] shadow-[4px_4px_0px_#0B1B3D] py-1">
                              {COUNTRY_CODES.map((c) => (
                                <button
                                  key={c.code}
                                  type="button"
                                  onClick={() => {
                                    setCountryCode(c.code);
                                    setPhone((prev) => prev.replace(/[^\d]/g, "").slice(0, c.maxDigits));
                                    setShowCountryMenu(false);
                                  }}
                                  className={`w-full px-3 py-2 text-left text-xs font-bold flex items-center gap-2.5 hover:bg-[#FEF3C7] transition-colors ${
                                    countryCode === c.code ? "bg-[#FEF3C7]/70 text-[#0B1B3D]" : "text-[#0B1B3D]"
                                  }`}
                                >
                                  <img
                                    src={`https://flagcdn.com/w40/${c.iso}.png`}
                                    alt={c.name}
                                    className="w-5 h-3.5 object-cover rounded-[2px] border border-[#0B1B3D]/30 shrink-0"
                                  />
                                  <span className="flex-1 truncate">{c.name}</span>
                                  <span className="font-extrabold">{c.code}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="relative flex-1 min-w-0">
                          <Phone className="w-4 h-4 text-[#0B1B3D]/60 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="phone"
                            type="tel"
                            inputMode="numeric"
                            required
                            maxLength={(COUNTRY_CODES.find((c) => c.code === countryCode) || COUNTRY_CODES[0]).maxDigits}
                            value={phone}
                            onChange={(e) => {
                              const max = (COUNTRY_CODES.find((c) => c.code === countryCode) || COUNTRY_CODES[0]).maxDigits;
                              setPhone(e.target.value.replace(/[^\d]/g, "").slice(0, max));
                            }}
                            placeholder="9876543210"
                            className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#FFFDF7] border-2 border-[#0B1B3D] text-sm font-semibold text-[#0B1B3D] placeholder:text-[#0B1B3D]/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9500]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="language"
                        className="block text-xs font-bold text-[#0B1B3D] mb-1.5"
                      >
                        Language *
                      </label>
                      <div className="relative">
                        <Globe className="w-4 h-4 text-[#0B1B3D]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          id="language"
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                          className="w-full h-11 pl-10 pr-10 appearance-none rounded-xl bg-[#FEF3C7]/75 border-2 border-[#0B1B3D] text-sm font-bold text-[#0B1B3D] shadow-[2px_2px_0px_#0B1B3D] focus:bg-[#FEF3C7] focus:outline-none focus:ring-2 focus:ring-[#FF9500] cursor-pointer"
                        >
                          {languageOptions.map((lang) => (
                            <option key={lang} value={lang} className="bg-white text-[#0B1B3D] font-semibold">
                              {lang}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-[#0B1B3D] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="course"
                        className="block text-xs font-bold text-[#0B1B3D] mb-1.5"
                      >
                        Course / Level *
                      </label>
                      <div className="relative">
                        <BookOpen className="w-4 h-4 text-[#0B1B3D]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          id="course"
                          value={courseId}
                          onChange={(e) => setCourseId(e.target.value)}
                          disabled={loadingOptions}
                          className="w-full h-11 pl-10 pr-10 appearance-none rounded-xl bg-[#EDE9FE]/75 border-2 border-[#0B1B3D] text-sm font-bold text-[#0B1B3D] shadow-[2px_2px_0px_#0B1B3D] focus:bg-[#EDE9FE] focus:outline-none focus:ring-2 focus:ring-[#FF9500] disabled:opacity-60 cursor-pointer"
                        >
                          {filteredCourses.map((course) => (
                            <option key={course.id} value={course.id} className="bg-white text-[#0B1B3D] font-semibold">
                              {course.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-[#0B1B3D] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="batch"
                        className="block text-xs font-bold text-[#0B1B3D]"
                      >
                        Preferred Batch &amp; Timings *
                      </label>
                      {loadingOptions && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1B3D]/70">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Loading...
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-[#0B1B3D]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        id="batch"
                        value={batchId}
                        onChange={(e) => setBatchId(e.target.value)}
                        disabled={loadingOptions}
                        className="w-full h-11 pl-10 pr-10 appearance-none rounded-xl bg-[#DCFCE7]/75 border-2 border-[#0B1B3D] text-sm font-bold text-[#0B1B3D] shadow-[2px_2px_0px_#0B1B3D] focus:bg-[#DCFCE7] focus:outline-none focus:ring-2 focus:ring-[#FF9500] disabled:opacity-60 cursor-pointer"
                      >
                        {filteredBatches.map((batch) => (
                          <option
                            key={batch.id}
                            value={batch.id}
                            disabled={batch.isFull}
                            className="bg-white text-[#0B1B3D] font-semibold disabled:text-gray-400"
                          >
                            {formatBatchLabel(batch)}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-[#0B1B3D] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                    {filteredBatches.length > 0 && filteredBatches.every((b) => b.isFull) && (
                      <p className="mt-1.5 text-xs font-bold text-[#DC2626]">
                        All batches for this course are currently full. Please choose another course or contact support.
                      </p>
                    )}
                  </div>
                </div>

                {/* Submit CTA */}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[#FF9500] hover:bg-[#F59E0B] text-[#0B1B3D] text-base font-extrabold border-2 border-[#0B1B3D] shadow-[4px_4px_0px_#0B1B3D] hover:-translate-y-0.5 active:translate-y-0 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Submitting Registration...
                    </>
                  ) : (
                    <>
                      Complete Registration
                      <ArrowRight className="w-5 h-5" />
                    </>
                  )}
                </button>

                <p className="text-center text-xs font-medium text-[#0B1B3D]/70">
                  Already registered?{" "}
                  <Link
                    href="/login"
                    className="font-extrabold text-[#0B1B3D] underline decoration-2 underline-offset-2 hover:text-[#FF9500]"
                  >
                    Sign in to AiYpan Portal
                  </Link>
                </p>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

function toFriendlyError(raw: string): string {
  const msg = raw.toLowerCase();
  if (msg.includes("email") && msg.includes("already exists")) {
    return "This email address is already registered. Please sign in or use a different email.";
  }
  if ((msg.includes("mobile") || msg.includes("phone")) && msg.includes("already exists")) {
    return "This mobile number is already registered. Please use a different number.";
  }
  if (
    msg.includes("fetch failed") ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("econnrefused") ||
    msg.includes("502") ||
    msg.includes("503") ||
    msg.includes("bad gateway") ||
    msg.includes("internal server error")
  ) {
    return "We're having trouble connecting to the server right now. Please try again in a moment.";
  }
  return raw || "Something went wrong. Please try again.";
}

export default function RetailRegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[#FFFDF7] flex items-center justify-center">
          <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border-2 border-[#0B1B3D] shadow-[4px_4px_0px_#0B1B3D] text-sm font-extrabold text-[#0B1B3D]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading registration...
          </div>
        </div>
      }
    >
      <RetailRegisterContent />
    </Suspense>
  );
}
