"use client";

import React, { useState } from 'react';
import Image from 'next/image';
import { Award, Download, QrCode, ShieldCheck, CheckCircle2, X, Star, Check } from 'lucide-react';
const mockCertificates: any[] = [];
const currentStudent = {
  name: 'Student',
  rollNo: '',
  collegeName: 'AiYpan',
  enrolledCourse: '',
};

export default function CertificatePage() {
  const [showQrModal, setShowQrModal] = useState(false);
  const [loading] = useState(false);
  const cert = mockCertificates[0] || null;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] p-4 sm:p-6 space-y-5 animate-pulse">
        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
          <div className="h-6 w-44 rounded-lg bg-[#FEF3C7] dark:bg-[#1E293B]" />
          <div className="h-7 w-72 rounded-lg bg-[#0D1B3E]/10 dark:bg-slate-700" />
          <div className="h-4 w-96 max-w-full rounded-md bg-[#FEF9E7] dark:bg-[#1E293B]" />
        </div>
        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-6 sm:p-10 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-4">
          <div className="h-12 w-12 rounded-xl bg-[#E0F2FE] dark:bg-[#1E293B] mx-auto" />
          <div className="h-5 w-56 rounded-lg bg-[#0D1B3E]/10 dark:bg-slate-700 mx-auto" />
          <div className="h-4 w-80 max-w-full rounded-md bg-[#FEF3C7] dark:bg-[#1E293B] mx-auto blur-[1px]" />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100 px-3 sm:px-6 py-4 sm:py-6 space-y-5 overflow-x-hidden font-sans">
      {/* Top Banner */}
      <div className="w-full bg-[#FEF3C7] dark:bg-[#131C31] text-[#0D1B3E] dark:text-slate-100 p-4 sm:p-6 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-2">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#FFFDF5] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] text-xs font-mono font-bold text-[#0D1B3E] dark:text-slate-100">
          <Award className="w-4 h-4 text-[#F59E0B]" />
          <span>Official Language Certificate</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0D1B3E] dark:text-slate-100">Digital Certificate & Verification</h1>
        <p className="text-xs sm:text-sm text-[#0D1B3E]/80 dark:text-slate-300 font-medium">
          Official CEFR Language Certificates issued under joint authority of AiYpan & Partner Institutions.
        </p>
      </div>

      {!cert ? (
        <div className="w-full bg-[#FFFDF5] dark:bg-[#131C31] p-6 sm:p-10 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#EDE9FE] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] flex items-center justify-center mx-auto">
            <Award className="w-6 h-6 text-[#0D1B3E] dark:text-slate-100" />
          </div>
          <h3 className="text-base font-extrabold text-[#0D1B3E] dark:text-slate-100">No Certificates Issued Yet</h3>
          <p className="text-xs sm:text-sm text-[#0D1B3E]/75 dark:text-slate-300 font-medium">
            Your official CEFR language certificate will be generated and signed here once you complete all course modules and pass your final examination.
          </p>
        </div>
      ) : (
        <>
          {/* 🖼 LIGHT-COLORED WARM CREAM DIPLOMA CERTIFICATE TEMPLATE */}
          <div className="w-full bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border-4 sm:border-[6px] border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-8 md:p-10 relative shadow-[6px_6px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-6 select-none overflow-hidden">
        {/* Inner Gold Foil Corner Accents */}
        <div className="absolute inset-2 sm:inset-3 border-2 border-amber-400/70 rounded-xl pointer-events-none" />

        {/* 🏛️ Faded Background Watermark Layer (Logo + Clear "INDIAN SCHOOL FOR MODERN LANGUAGES" Text) */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none overflow-hidden z-0">
          <div className="relative w-72 h-72 sm:w-96 sm:h-96 opacity-[0.07] shrink-0">
            <Image src="/logo.png" alt="AiYpan Crest Watermark" fill className="object-contain" />
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-2xl sm:text-4xl md:text-5xl font-serif font-black tracking-[0.25em] text-[#0B2447]/[0.06] uppercase text-center rotate-[-15deg] leading-relaxed whitespace-nowrap">
              INDIAN SCHOOL FOR MODERN LANGUAGES
            </span>
          </div>
        </div>

        {/* 1. Header: Crest & University Title */}
        <div className="relative z-10 text-center space-y-2">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0">
              <Image src="/logo.png" alt="AiYpan Crest" fill className="object-contain" />
            </div>
            <div className="text-center sm:text-left">
              <h2 className="text-base sm:text-xl font-serif font-extrabold text-[#0B2447] tracking-tight">
                INDIAN SCHOOL FOR MODERN LANGUAGES
              </h2>
              <p className="text-[10px] sm:text-xs text-[#0052CC] font-mono font-bold uppercase tracking-wider">
                Office of Academic Affairs & CEFR Language Certification Board
              </p>
            </div>
          </div>

          <div className="w-full bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent h-0.5 my-2" />

          {/* Distinction Badge */}
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 bg-[#D1FAE5] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-full font-bold text-xs">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#0D1B3E]" />
            <span>Passed with Distinction (Mention Très Bien - 86.4%)</span>
          </div>
        </div>

        {/* 2. Certificate Body Content */}
        <div className="relative z-10 text-center space-y-3 py-2">
          <p className="text-xs text-[#0D1B3E]/70 font-mono uppercase tracking-widest font-bold">
            This Official Certificate is Awarded to
          </p>

          <h3 className="text-2xl sm:text-4xl font-serif font-extrabold text-[#0D1B3E] tracking-wide underline decoration-[#F59E0B] decoration-2">
            {currentStudent.name}
          </h3>

          <p className="text-xs sm:text-sm text-[#0D1B3E]/80 leading-relaxed font-sans font-medium">
            for successfully completing all coursework, 87.5% attendance requirements, and passing examinations for
          </p>

          <div className="inline-block px-4 py-2 bg-[#E0F2FE] border-2 border-[#0D1B3E] rounded-2xl shadow-[3px_3px_0px_#0D1B3E]">
            <p className="text-sm sm:text-lg font-extrabold text-[#0D1B3E]">
              {cert.courseName} — CEFR {cert.cefrLevel}
            </p>
          </div>

          <p className="text-xs text-[#0D1B3E]/75 font-mono pt-1">
            Roll No: <span className="font-bold text-[#0D1B3E]">{currentStudent.rollNo}</span> • Partner Campus: <span className="font-bold text-[#0D1B3E]">{cert.institutionName}</span>
          </p>
        </div>

        {/* 3. Signatures & QR Code Audit Footer */}
        <div className="relative z-10 pt-6 border-t-2 border-[#0D1B3E]/20 grid grid-cols-1 sm:grid-cols-3 items-end gap-4 text-center">
          {/* Left Signature: Pradeep Kumar M for AiYpan */}
          <div className="space-y-1">
            <p className="font-serif italic text-lg font-bold text-[#0D1B3E] tracking-wide">Pradeep Kumar M</p>
            <div className="w-36 h-0.5 bg-[#0D1B3E]/40 mx-auto my-1" />
            <p className="text-xs font-extrabold text-[#0D1B3E]">Pradeep Kumar M</p>
            <p className="text-[10px] font-semibold text-[#0D1B3E]/70">Academic Director & Founder, AiYpan</p>
          </div>

          {/* Center QR Verification Code */}
          <div className="space-y-1 my-2 sm:my-0">
            <button
              onClick={() => setShowQrModal(true)}
              className="p-2 bg-[#FEF3C7] hover:bg-[#FDE68A] border-2 border-[#0D1B3E] rounded-xl inline-block cursor-pointer shadow-[2px_2px_0px_#0D1B3E] transition-transform active:scale-95"
              title="Click to Verify QR Code"
            >
              <QrCode className="w-8 h-8 text-[#0D1B3E]" />
            </button>
            <p className="text-[10px] font-mono text-[#0D1B3E] font-bold">
              Code: {cert.qrVerificationCode}
            </p>
          </div>

          {/* Right Signature */}
          <div className="space-y-1">
            <p className="font-serif italic text-base text-[#0D1B3E]">Dr. K. Ramanathan</p>
            <div className="w-36 h-0.5 bg-[#0D1B3E]/40 mx-auto my-1" />
            <p className="text-xs font-bold text-[#0D1B3E]">Dr. K. Ramanathan</p>
            <p className="text-[10px] text-[#0D1B3E]/70">Controller of Exams, Anna Univ</p>
          </div>
        </div>
      </div>

      {/* Action Buttons Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        <button
          onClick={() => setShowQrModal(true)}
          className="w-full sm:w-auto px-4 py-2.5 sm:px-6 sm:py-3 bg-[#EDE9FE] dark:bg-[#1E293B] hover:bg-[#DDD6FE] dark:hover:bg-[#334155] text-[#0D1B3E] dark:text-slate-100 border-2 border-[#0D1B3E] dark:border-[#334155] text-xs font-extrabold rounded-xl shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95"
        >
          <QrCode className="w-4 h-4 text-[#0D1B3E] dark:text-slate-100" />
          <span>Verify Certificate QR Code</span>
        </button>

        <button className="w-full sm:w-auto px-4 py-2.5 sm:px-6 sm:py-3 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] text-xs font-extrabold rounded-xl shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95">
          <Download className="w-4 h-4" />
          <span>Download High-Res PDF Certificate</span>
        </button>
      </div>

      {/* QR Code Verification Modal */}
      {showQrModal && (
        <div className="fixed inset-0 bg-[#0D1B3E]/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl w-full max-w-md p-5 sm:p-6 text-center space-y-4 shadow-[6px_6px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] border-2 border-[#0D1B3E] dark:border-[#334155] font-sans">
            <div className="flex items-center justify-between border-b-2 border-[#0D1B3E]/15 dark:border-[#334155] pb-3">
              <span className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0D1B3E] dark:text-slate-100" /> Official Academic QR Verification
              </span>
              <button onClick={() => setShowQrModal(false)} className="p-1 text-[#0D1B3E]/70 dark:text-slate-300 hover:text-[#0D1B3E] dark:hover:text-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-[#FEF9E7] rounded-xl inline-block border-2 border-[#0D1B3E]">
              <div className="w-40 h-40 bg-[#0D1B3E] text-[#FFFBEB] flex flex-col items-center justify-center rounded-lg font-mono text-xs font-bold border-2 border-[#F59E0B] p-2 space-y-1">
                <QrCode className="w-16 h-16 text-[#F59E0B]" />
                <span className="text-[10px] text-[#FEF3C7]">AiYpan VERIFIED SEAL</span>
              </div>
            </div>

            <div className="p-3.5 bg-[#D1FAE5] border-2 border-[#0D1B3E] rounded-xl text-xs text-[#0D1B3E] space-y-1 text-left">
              <p className="font-extrabold flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4 text-[#0D1B3E]" /> Valid Academic Certificate Issued
              </p>
              <p className="font-mono text-[11px]">Issued To: <span className="font-bold">{cert?.studentName || currentStudent.name}</span> ({cert?.studentRollNo || currentStudent.rollNo})</p>
              <p className="font-mono text-[11px]">Verification Code: {cert.qrVerificationCode}</p>
            </div>
          </div>
        </div>
      )}
    </>
    )}
  </div>
);
}
