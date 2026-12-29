"use client";

import React, { Suspense, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AuthShowcasePanel from "@/components/auth/AuthShowcasePanel";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Globe,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  Sparkles,
  User,
  Users,
} from "lucide-react";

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

const LANGUAGES = ["French", "German", "Spanish", "Japanese", "Korean"];

function RetailRegisterContent() {
  const searchParams = useSearchParams();
  const paramLanguage = searchParams.get("language") || "";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [showCountryMenu, setShowCountryMenu] = useState(false);
  const [phone, setPhone] = useState("");
  const [language, setLanguage] = useState(
    LANGUAGES.includes(paramLanguage) ? paramLanguage : ""
  );
  const [isAdult, setIsAdult] = useState<boolean | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [credentials, setCredentials] = useState<{
    loginId?: string;
    password?: string;
  } | null>(null);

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
    if (!language) {
      setError("Please select your preferred language.");
      return;
    }

    const fullPhone = `${countryCode}${phoneDigits}`;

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
          isAdult,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
      }

      const loginId =
        data?.loginId ||
        data?.credentials?.loginId ||
        data?.userId ||
        data?.username ||
        data?.email ||
        trimmedEmail;
      const password =
        data?.password ||
        data?.credentials?.password ||
        data?.tempPassword ||
        undefined;

      setCredentials({ loginId, password });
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
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
        {/* Left Hero / Interactive Showcase */}
        <aside className="order-2 lg:order-1 lg:col-span-6">
          <AuthShowcasePanel mode="register" />
        </aside>

        {/* Right Registration Card */}
        <section className="order-1 lg:order-2 lg:col-span-6 flex justify-center lg:justify-end">
          <div className="max-w-xl w-full bg-white border-2 border-[#0B1B3D] rounded-3xl p-5 sm:p-7 shadow-[6px_6px_0px_#0B1B3D]">
            {submitted ? (
              <div className="p-5 sm:p-6 rounded-2xl bg-[#D1FAE5] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7 text-[#0D1B3E]" />
                </div>
                <div className="space-y-2 max-w-md mx-auto">
                  <h2 className="text-2xl font-black text-[#0D1B3E]">
                    Registration Complete!
                  </h2>
                  <p className="text-sm font-semibold text-[#0D1B3E]/90 leading-relaxed">
                    We have shared your Login ID &amp; Password to your email (
                    <span className="font-black text-[#0D1B3E] underline decoration-2">{email}</span>
                    ). Please check your inbox (or spam folder) and sign in.
                  </p>
                </div>

                {credentials && (credentials.loginId || credentials.password) && (
                  <div className="max-w-sm mx-auto text-left p-4 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E]">
                      <KeyRound className="w-4 h-4 text-[#F59E0B]" />
                      Your Instant Portal Credentials
                    </div>
                    {credentials.loginId && (
                      <div className="flex items-center justify-between gap-2 bg-[#FEF3C7]/60 px-3 py-2 rounded-xl border-2 border-[#0D1B3E]">
                        <span className="text-xs font-bold text-[#0D1B3E]/70">Login ID</span>
                        <span className="text-sm font-extrabold text-[#0D1B3E] select-all">
                          {credentials.loginId}
                        </span>
                      </div>
                    )}
                    {credentials.password && (
                      <div className="flex items-center justify-between gap-2 bg-[#FEF3C7]/60 px-3 py-2 rounded-xl border-2 border-[#0D1B3E]">
                        <span className="text-xs font-bold text-[#0D1B3E]/70">Password</span>
                        <span className="text-sm font-extrabold text-[#0D1B3E] font-mono select-all">
                          {credentials.password}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <Link
                    href="/login"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] text-sm font-extrabold border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] hover:-translate-y-0.5 transition-transform"
                  >
                    Go to Login →
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setCredentials(null);
                      setFullName("");
                      setEmail("");
                      setPhone("");
                      setError(null);
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-3 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] text-sm font-bold border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] transition-colors cursor-pointer"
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
                          required
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                          className="w-full h-11 pl-10 pr-10 appearance-none rounded-xl bg-[#FEF3C7]/75 border-2 border-[#0B1B3D] text-sm font-bold text-[#0B1B3D] shadow-[2px_2px_0px_#0B1B3D] focus:bg-[#FEF3C7] focus:outline-none focus:ring-2 focus:ring-[#FF9500] cursor-pointer"
                        >
                          <option value="" className="bg-white text-slate-400 font-semibold">
                            -- Select Language --
                          </option>
                          {LANGUAGES.map((lang) => (
                            <option key={lang} value={lang} className="bg-white text-[#0B1B3D] font-semibold">
                              {lang}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-[#0B1B3D] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-bold text-[#0B1B3D] mb-1.5">
                        Age Group *
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setIsAdult(true)}
                          className={`h-11 px-3 rounded-xl border-2 border-[#0B1B3D] text-xs font-extrabold transition-all cursor-pointer ${
                            isAdult === true
                              ? "bg-[#DCFCE7] text-[#0B1B3D] shadow-[2px_2px_0px_#0B1B3D]"
                              : "bg-[#FFFDF7] text-[#0B1B3D]/70 hover:bg-[#FEF3C7]/50"
                          }`}
                        >
                          I am 18+
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsAdult(false)}
                          className={`h-11 px-3 rounded-xl border-2 border-[#0B1B3D] text-xs font-extrabold transition-all cursor-pointer ${
                            isAdult === false
                              ? "bg-[#EDE9FE] text-[#0B1B3D] shadow-[2px_2px_0px_#0B1B3D]"
                              : "bg-[#FFFDF7] text-[#0B1B3D]/70 hover:bg-[#FEF3C7]/50"
                          }`}
                        >
                          Under 18
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Submit CTA */}
                <button
                  type="submit"
                  disabled={submitting || !Boolean(fullName.trim() && email.trim() && phone.trim() && language && isAdult !== null)}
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
