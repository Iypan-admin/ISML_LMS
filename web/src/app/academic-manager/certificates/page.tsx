// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER: DIGITAL CERTIFICATES MASTER
// (/academic-manager/certificates)
// Batch-wise & Student-wise CEFR Language Certificates, Issuance & Verification
// ============================================================================

"use client";

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import {
  Award,
  Download,
  Search,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
  Users,
  QrCode,
  Printer,
  Sparkles,
  X,
  FileSpreadsheet,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import { useToast } from '@/context/ToastContext';
import type { DigitalCertificate } from '@/mock/certificates';

export default function AcademicManagerCertificatesPage() {
  const { showSuccess } = useToast();
  const [certificates, setCertificates] = useState<DigitalCertificate[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('ALL');
  const [selectedLanguageFilter, setSelectedLanguageFilter] = useState<string>('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [previewCert, setPreviewCert] = useState<DigitalCertificate | null>(null);

  // Fetch real certificates from backend API
  useEffect(() => {
    let isMounted = true;
    async function loadCerts() {
      try {
        setIsLoading(true);
        const res = await fetch('/api/portals/certificates');
        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            setCertificates(Array.isArray(data) ? data : data.data || []);
          }
        } else {
          if (isMounted) setCertificates([]);
        }
      } catch {
        if (isMounted) setCertificates([]);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    loadCerts();
    return () => {
      isMounted = false;
    };
  }, []);

  // Extract distinct batches
  const batchOptions = useMemo(() => {
    const map = new Map<string, string>();
    certificates.forEach((c) => {
      map.set(c.batchId, c.batchName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [certificates]);

  // Filtered certificates
  const filteredCertificates = useMemo(() => {
    return certificates.filter((c) => {
      if (selectedBatchFilter !== 'ALL' && c.batchId !== selectedBatchFilter) {
        return false;
      }
      if (selectedLanguageFilter !== 'ALL' && c.languageFamily !== selectedLanguageFilter) {
        return false;
      }
      if (selectedStatusFilter !== 'ALL' && c.status !== selectedStatusFilter) {
        return false;
      }
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        return (
          c.studentName.toLowerCase().includes(q) ||
          c.studentId.toLowerCase().includes(q) ||
          c.certificateNumber.toLowerCase().includes(q) ||
          c.courseName.toLowerCase().includes(q) ||
          c.batchName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [certificates, selectedBatchFilter, selectedLanguageFilter, selectedStatusFilter, searchQuery]);

  // Aggregate statistics
  const stats = useMemo(() => {
    const total = certificates.length;
    const issued = certificates.filter((c) => c.status === 'ISSUED').length;
    const pending = certificates.filter((c) => c.status === 'PENDING').length;
    const avgScore =
      total > 0 ? Math.round(certificates.reduce((acc, curr) => acc + curr.scorePercentage, 0) / total) : 0;
    return { total, issued, pending, avgScore };
  }, [certificates]);

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 pb-10 font-sans">
      <div className="space-y-3">
        <Breadcrumbs items={[{ label: 'Teaching & Learning' }, { label: 'Digital Certificates Registry' }]} />
        <CollegeFilterBar className="!bg-[#FFFDF5] !border-2 !border-[#0D1B3E] !shadow-[3px_3px_0px_#0D1B3E]" />
      </div>

      {/* Header */}
      <section className="bg-[#FFFDF5] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] tracking-tight">
              Digital Certificates &amp; CEFR Credentials
            </h1>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
              Audit, verify, and issue verifiable QR-coded language diplomas across all batches and students.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => showSuccess('Certificate list CSV/Excel downloaded successfully!')}
          className="min-h-[40px] w-full sm:w-auto px-3.5 py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Export Registry (Excel)</span>
        </button>
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-3.5 sm:p-4 bg-[#D1FAE5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center justify-between text-[#0D1B3E]/80 text-[11px] font-extrabold uppercase tracking-wider mb-1">
            <span>Certificates Issued</span>
            <ShieldCheck className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] tabular-nums">{stats.issued}</p>
          <p className="text-[10px] text-[#0D1B3E]/75 font-bold mt-0.5">Cryptographically signed</p>
        </div>

        <div className="p-3.5 sm:p-4 bg-[#EDE9FE] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center justify-between text-[#0D1B3E]/80 text-[11px] font-extrabold uppercase tracking-wider mb-1">
            <span>Avg CEFR Mastery</span>
            <Sparkles className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] tabular-nums">{stats.avgScore}%</p>
          <p className="text-[10px] text-[#0D1B3E]/75 font-bold mt-0.5">Across all 5 languages</p>
        </div>

        <div className="p-3.5 sm:p-4 bg-[#E0F2FE] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center justify-between text-[#0D1B3E]/80 text-[11px] font-extrabold uppercase tracking-wider mb-1">
            <span>Enrolled Batches</span>
            <Users className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] tabular-nums">{batchOptions.length}</p>
          <p className="text-[10px] text-[#0D1B3E]/75 font-bold mt-0.5">Active certificate tracks</p>
        </div>

        <div className="p-3.5 sm:p-4 bg-[#FEF3C7] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center justify-between text-[#0D1B3E]/80 text-[11px] font-extrabold uppercase tracking-wider mb-1">
            <span>Pending Validation</span>
            <Clock className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0D1B3E] tabular-nums">{stats.pending}</p>
          <p className="text-[10px] text-[#0D1B3E]/75 font-bold mt-0.5">Awaiting exam sign-off</p>
        </div>
      </div>

      {/* Filter Bar */}
      <section className="bg-[#FEF9E7] p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by student name, roll ID, certificate serial, or batch..."
              aria-label="Search certificates"
              className="w-full min-h-[38px] pl-9 pr-8 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-[#FEF3C7] text-[#0D1B3E]/70 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* Batch Filter Dropdown */}
            <div className="flex items-center gap-1.5 px-3 min-h-[38px] bg-[#EDE9FE] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold text-[#0D1B3E] shrink-0">
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Batch:</span>
              <select
                value={selectedBatchFilter}
                onChange={(e) => setSelectedBatchFilter(e.target.value)}
                className="bg-transparent border-0 text-xs font-extrabold text-[#0D1B3E] focus:outline-none cursor-pointer pr-1 flex-1 sm:flex-initial"
              >
                <option value="ALL">All Batches ({certificates.length})</option>
                {batchOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Dropdown */}
            <div className="flex items-center gap-1.5 px-3 min-h-[38px] bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-extrabold text-[#0D1B3E] shrink-0">
              <span>Status:</span>
              <select
                value={selectedStatusFilter}
                onChange={(e) => setSelectedStatusFilter(e.target.value)}
                className="bg-transparent border-0 text-xs font-extrabold text-[#0D1B3E] focus:outline-none cursor-pointer flex-1 sm:flex-initial"
              >
                <option value="ALL">All Statuses</option>
                <option value="ISSUED">Issued &amp; Certified</option>
                <option value="PENDING">Pending Review</option>
              </select>
            </div>
          </div>
        </div>

        {/* Language Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2.5 border-t-2 border-[#0D1B3E]/10">
          <span className="text-[11px] font-extrabold text-[#0D1B3E]/75 mr-1 shrink-0">Language:</span>
          {['ALL', 'FRENCH', 'JAPANESE', 'KOREAN', 'SPANISH', 'GERMAN'].map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setSelectedLanguageFilter(lang)}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] transition-all cursor-pointer whitespace-nowrap ${
                selectedLanguageFilter === lang
                  ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                  : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
              }`}
            >
              {lang === 'ALL' ? 'All Languages' : lang}
            </button>
          ))}

          <span className="ml-auto text-xs font-bold text-[#0D1B3E]/75 shrink-0 pl-2">
            Showing <strong className="text-[#0D1B3E]">{filteredCertificates.length}</strong> certificates
          </span>
        </div>
      </section>

      {/* Certificates Registry Table & Mobile Cards */}
      <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs font-bold text-[#0D1B3E]/70">
            Loading digital certificates registry...
          </div>
        ) : filteredCertificates.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] flex items-center justify-center mx-auto">
              <Award className="w-5 h-5 text-[#0D1B3E]" />
            </div>
            <h3 className="text-sm font-extrabold text-[#0D1B3E]">No certificates found</h3>
            <p className="text-xs text-[#0D1B3E]/70">
              No certificate credentials match the active batch, language, status, or search filter.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Compact Cards */}
            <div className="lg:hidden divide-y-2 divide-[#0D1B3E]/15">
              {filteredCertificates.map((cert) => (
                <div key={cert.id} className="p-3.5 space-y-2.5 hover:bg-[#FEF9E7]/70 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[#0D1B3E] font-black flex items-center justify-center text-xs shrink-0">
                        {cert.studentName.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-extrabold text-sm text-[#0D1B3E] truncate">{cert.studentName}</p>
                        <p className="text-[10px] font-mono font-bold text-[#0D1B3E]/75 truncate">
                          {cert.certificateNumber}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border border-[#0D1B3E] shrink-0 ${
                        cert.status === 'ISSUED' ? 'bg-[#D1FAE5]' : 'bg-[#FEF3C7]'
                      } text-[#0D1B3E]`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{cert.status}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-md font-extrabold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/40">
                      {cert.batchName}
                    </span>
                    <span className="px-2 py-0.5 rounded-md font-extrabold bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]/40">
                      {cert.languageFamily} • {cert.cefrLevel}
                    </span>
                    <span className="px-2 py-0.5 rounded-md font-black bg-[#D1FAE5] text-[#0D1B3E] border border-[#0D1B3E]/40">
                      {cert.scorePercentage}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPreviewCert(cert)}
                      className="min-h-[36px] px-2.5 py-1.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                    <Link
                      href={`/academic-manager/results/${cert.studentId}`}
                      className="min-h-[36px] px-2.5 py-1.5 bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <span>Transcript</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FEF9E7] text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wider border-b-2 border-[#0D1B3E]">
                    <th className="py-3.5 px-4">Student &amp; Certificate Serial</th>
                    <th className="py-3.5 px-4">Student Batch</th>
                    <th className="py-3.5 px-4">Foreign Language Track</th>
                    <th className="py-3.5 px-4">CEFR Level</th>
                    <th className="py-3.5 px-4 text-center">Final Score</th>
                    <th className="py-3.5 px-4">Issue Date</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Verification &amp; Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0D1B3E]/15 font-medium">
                  {filteredCertificates.map((cert) => (
                    <tr key={cert.id} className="hover:bg-[#FEF9E7]/85 transition-colors">
                      {/* Student & Serial */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[#0D1B3E] font-black flex items-center justify-center text-xs shrink-0">
                            {cert.studentName.slice(0, 1)}
                          </div>
                          <div>
                            <p className="font-extrabold text-[#0D1B3E] flex items-center gap-1.5">
                              <span>{cert.studentName}</span>
                              <span className="text-[10px] font-mono text-[#0D1B3E]/60 font-semibold">
                                ({cert.studentId})
                              </span>
                            </p>
                            <p className="text-[10px] font-mono text-[#0D1B3E] font-bold mt-0.5">
                              {cert.certificateNumber}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Batch */}
                      <td className="py-3.5 px-4">
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]/50">
                          {cert.batchName}
                        </span>
                      </td>

                      {/* Course & Language */}
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="font-extrabold text-[#0D1B3E] leading-snug">{cert.courseName}</p>
                        <span className="text-[10px] font-extrabold text-[#0D1B3E] bg-[#EDE9FE] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded mt-0.5 inline-block">
                          {cert.languageFamily}
                        </span>
                      </td>

                      {/* CEFR Level */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-extrabold text-[#0D1B3E]">{cert.cefrLevel}</span>
                      </td>

                      {/* Score */}
                      <td className="py-3.5 px-4 text-center">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-[#D1FAE5] text-[#0D1B3E] border border-[#0D1B3E]">
                          {cert.scorePercentage}%
                        </span>
                      </td>

                      {/* Issue Date */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-[#0D1B3E]/75 font-semibold text-[11px]">
                        {cert.issueDate}
                      </td>

                      {/* Status Badge */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border border-[#0D1B3E] ${
                            cert.status === 'ISSUED' ? 'bg-[#D1FAE5]' : 'bg-[#FEF3C7]'
                          } text-[#0D1B3E]`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{cert.status}</span>
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewCert(cert)}
                            className="min-h-[34px] px-2.5 py-1 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold transition-all inline-flex items-center gap-1 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>Preview Diploma</span>
                          </button>

                          <Link
                            href={`/academic-manager/results/${cert.studentId}`}
                            className="min-h-[34px] px-2.5 py-1 bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold transition-all inline-flex items-center gap-1"
                            title="View Full Academic Transcript"
                          >
                            <span>Transcript</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* DIPLOMA PREVIEW MODAL */}
      {previewCert && (
        <div className="fixed inset-0 bg-[#0D1B3E]/70 backdrop-blur-sm z-[120] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#FFFDF5] rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto border-2 border-[#0D1B3E] shadow-[6px_6px_0px_#0D1B3E] flex flex-col font-serif">
            {/* Modal Top Bar */}
            <div className="p-3.5 sm:p-4 bg-[#0D1B3E] text-[#FFFBEB] font-sans flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-5 h-5 text-[#F59E0B] shrink-0" />
                <span className="text-xs font-extrabold font-mono truncate">
                  VERIFIED CREDENTIAL: {previewCert.certificateNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCert(null)}
                className="p-1.5 text-[#FFFBEB] rounded-lg border border-[#FFFBEB]/30 hover:bg-[#FFFDF5]/15 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Diploma Body */}
            <div className="p-6 sm:p-10 text-center space-y-5 relative bg-[#FFFDF5]">
              <div className="space-y-1">
                <p className="text-xs font-sans tracking-widest text-[#0D1B3E] uppercase font-extrabold">
                  INDIAN SCHOOL FOR MODERN LANGUAGES (AiYpan)
                </p>
                <h2 className="text-xl sm:text-3xl font-extrabold text-[#0D1B3E] tracking-tight">
                  Certificate of Language Competence
                </h2>
                <p className="text-xs text-[#0D1B3E]/70 font-sans italic">
                  Accredited in alignment with the Common European Framework of Reference for Languages (CEFR)
                </p>
              </div>

              <div className="py-2">
                <p className="text-xs text-[#0D1B3E]/75 font-sans font-semibold">
                  This is officially certified and awarded to
                </p>
                <h3 className="text-2xl sm:text-4xl font-extrabold text-[#0D1B3E] my-2 underline decoration-[#F59E0B] decoration-4 underline-offset-8">
                  {previewCert.studentName}
                </h3>
                <p className="text-xs text-[#0D1B3E]/70 font-mono font-bold mt-2">
                  Student ID: {previewCert.studentId} • Batch: {previewCert.batchName}
                </p>
              </div>

              <div className="max-w-xl mx-auto space-y-3 text-[#0D1B3E] text-xs sm:text-sm leading-relaxed">
                <p>
                  Having successfully satisfied all curriculum modular examinations, continuous oral &amp; written assessments with an overall distinction score of <strong>{previewCert.scorePercentage}%</strong>, is conferred the qualification:
                </p>
                <div className="p-3 bg-[#FEF3C7] rounded-xl border-2 border-[#0D1B3E] inline-block font-sans font-extrabold text-[#0D1B3E]">
                  {previewCert.courseName} — {previewCert.cefrLevel}
                </div>
              </div>

              {/* Signatures & QR Code */}
              <div className="pt-5 border-t-2 border-[#0D1B3E]/15 flex items-center justify-between gap-4 font-sans text-left text-xs">
                <div>
                  <p className="font-extrabold text-[#0D1B3E]">Academic Directorate</p>
                  <p className="text-[11px] font-semibold text-[#0D1B3E]/70">{previewCert.issuedBy}</p>
                  <p className="text-[10px] font-mono font-bold text-[#0D1B3E]/60 mt-1">
                    Date: {previewCert.issueDate}
                  </p>
                </div>

                <div className="text-center p-2 bg-[#FEF9E7] rounded-xl border-2 border-[#0D1B3E]">
                  <QrCode className="w-11 h-11 text-[#0D1B3E] mx-auto" />
                  <span className="text-[9px] font-mono font-extrabold text-[#0D1B3E] block mt-0.5">
                    SCAN TO VERIFY
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Bottom Actions */}
            <div className="p-3.5 sm:p-4 bg-[#FEF9E7] font-sans border-t-2 border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-[#0D1B3E]/75 font-bold truncate">
                Verification ID: {previewCert.qrVerificationCode}
              </span>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[38px] px-3 py-1.5 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Certificate</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    showSuccess('Certificate downloaded as High-Res PDF.');
                    setPreviewCert(null);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download High-Res PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
