"use client";

import React, { useState } from "react";
import {
  Award,
  Briefcase,
  Keyboard,
  MessageSquare,
  Mic,
  Radio,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

export interface AuthShowcasePanelProps {
  mode: "register" | "login";
}

const FEATURES = [
  {
    title: "AI Speaking Agent",
    desc: "20 mins/day real-time conversation",
    icon: Mic,
    bg: "bg-[#FEF3C7]",
  },
  {
    title: "Kivi AI Doubt Solver",
    desc: "24/7 instant grammar & vocab help",
    icon: MessageSquare,
    bg: "bg-[#EDE9FE]",
  },
  {
    title: "LSRW Studio + Virtual Keyboard",
    desc: "Audio drills, MCQs & built-in keycaps",
    icon: Keyboard,
    bg: "bg-[#FCE7F3]",
  },
  {
    title: "Live Classes + Parent Portal",
    desc: "Recordings, live polls & U18 tracking",
    icon: Radio,
    bg: "bg-[#D1FAE5]",
  },
];

const LANGUAGES = [
  { flag: "🇫🇷", name: "French", level: "A1–C2" },
  { flag: "🇩🇪", name: "German", level: "A1–C2" },
  { flag: "🇪🇸", name: "Spanish", level: "A1–C2" },
  { flag: "🇯🇵", name: "Japanese", level: "JLPT N5–N1" },
  { flag: "🇰🇷", name: "Korean", level: "TOPIK I & II" },
];

export default function AuthShowcasePanel({ mode }: AuthShowcasePanelProps) {
  const isRegister = mode === "register";
  const [showModal, setShowModal] = useState(false);

  return (
    <div className="w-full max-w-full space-y-5 text-[#0D1B3E]">
      {/* Top Brand Pill */}
      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-xs font-extrabold text-[#0D1B3E]">
        <Sparkles className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
        <span>
          {isRegister
            ? "1st Live Class Free • Instant Portal Access"
            : "AiYpan Global Language Portal"}
        </span>
      </div>

      {/* Bold, Concise Headline + 1-line Subtitle */}
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-black tracking-tight leading-[1.1] text-[#0D1B3E]">
          {isRegister ? (
            <>
              Speak Globally with{" "}
              <span className="inline-block bg-[#FEF3C7] px-2.5 py-0.5 rounded-xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
                AiYpan
              </span>
            </>
          ) : (
            <>
              Welcome Back to{" "}
              <span className="inline-block bg-[#FEF3C7] px-2.5 py-0.5 rounded-xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
                AiYpan
              </span>
            </>
          )}
        </h1>
        <p className="text-sm sm:text-base font-medium text-[#0D1B3E]/80 leading-relaxed">
          {isRegister
            ? "Structured live batches, AI speaking practice, and internationally recognized proficiency levels."
            : "Access your live classes, LSRW labs, AI tutor, and batch progress."}
        </p>
      </div>

      {/* Clean, Open 2x2 Feature Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {FEATURES.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className={`p-4 rounded-2xl ${item.bg} border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] flex items-start gap-3`}
            >
              <div className="w-9 h-9 rounded-xl bg-white border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4 text-[#0D1B3E]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#0D1B3E] leading-snug">
                  {item.title}
                </p>
                <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5 leading-snug">
                  {item.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Read More + Language Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0px_#0D1B3E] transition-all text-xs font-extrabold text-[#0D1B3E] cursor-pointer"
        >
          Read More →
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {LANGUAGES.map((lang) => (
            <span
              key={lang.name}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E]"
            >
              <span>{lang.flag}</span>
              <span>{lang.name}</span>
              <span className="text-[10px] font-bold text-[#0D1B3E]/70">({lang.level})</span>
            </span>
          ))}
        </div>
      </div>

      {/* Neo-Brutalist Platform Highlights Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0D1B3E]/55 backdrop-blur-xs"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full max-w-lg bg-[#FFFBEB] border-2 border-[#0D1B3E] rounded-3xl p-5 sm:p-6 shadow-[8px_8px_0px_#0D1B3E] space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] border-2 border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E]">
                  <Sparkles className="w-3 h-3 text-[#F59E0B]" />
                  AiYpan Platform Highlights
                </span>
                <h2 className="text-xl font-black text-[#0D1B3E] mt-2">
                  Everything You Need to Master a Language
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowModal(false)}
                className="w-9 h-9 rounded-xl bg-white border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0 hover:bg-[#FEF3C7] cursor-pointer"
              >
                <X className="w-4 h-4 text-[#0D1B3E]" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  title: "1st Free Live Class",
                  desc: "Try a live trainer-led batch with interactive polls & HD recordings.",
                  icon: Radio,
                  bg: "bg-[#FEF3C7]",
                },
                {
                  title: "20 Mins/Day AI Speaking",
                  desc: "Real-time pronunciation, fluency scoring & guided speaking drills.",
                  icon: Mic,
                  bg: "bg-[#D1FAE5]",
                },
                {
                  title: "24/7 Kivi AI",
                  desc: "Instant grammar, vocabulary & homework doubt solving anytime.",
                  icon: MessageSquare,
                  bg: "bg-[#EDE9FE]",
                },
                {
                  title: "LSRW + Virtual Keyboard",
                  desc: "Audio drills, MCQs & built-in diacritic keycaps (ä ö ü ß é ç).",
                  icon: Keyboard,
                  bg: "bg-[#FCE7F3]",
                },
                {
                  title: "Under-18 Parent Portal",
                  desc: "Live attendance, progress reports & safe parent visibility.",
                  icon: ShieldCheck,
                  bg: "bg-[#E0F2FE]",
                },
                {
                  title: "Career & Certificates",
                  desc: "Verified proficiency certificates (A1–C2, JLPT N5–N1, TOPIK I & II) & career skill mapping.",
                  icon: Briefcase,
                  bg: "bg-[#FEF3C7]",
                },
              ].map((highlight) => {
                const Icon = highlight.icon;
                return (
                  <div
                    key={highlight.title}
                    className={`p-3.5 rounded-2xl ${highlight.bg} border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex items-start gap-2.5`}
                  >
                    <div className="w-8 h-8 rounded-lg bg-white border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-[#0D1B3E]" />
                    </div>
                    <div>
                      <p className="text-xs font-extrabold text-[#0D1B3E]">
                        {highlight.title}
                      </p>
                      <p className="text-[11px] font-medium text-[#0D1B3E]/75 mt-0.5 leading-snug">
                        {highlight.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0D1B3E]">
                <Award className="w-4 h-4 text-[#F59E0B]" />
                5 Global Languages • A1–C2 • JLPT • TOPIK
              </span>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl bg-[#0D1B3E] text-white text-xs font-extrabold border-2 border-[#0D1B3E] cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
