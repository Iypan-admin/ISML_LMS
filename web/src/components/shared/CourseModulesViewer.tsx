'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { BookOpen, FileText, Video, Headphones, Link2, Eye, Layers, FolderOpen, Mic, PenTool, ShieldCheck, X } from 'lucide-react';
import { curriculumStore, CurriculumModule } from '@/services/curriculumStore';

interface Props {
  courseId?: string;
  courseName?: string;
  title?: string;
  subtitle?: string;
}

const TYPE_ICON: Record<string, any> = {
  PDF: FileText,
  DOC: FileText,
  VIDEO: Video,
  AUDIO: Headphones,
  LINK: Link2,
};

export default function CourseModulesViewer({
  courseId,
  courseName,
  title = 'Course Modules & Study Materials',
  subtitle = 'Access module-wise lecture notes, PDFs, videos, and study resources.',
}: Props) {
  const [modules, setModules] = useState<CurriculumModule[]>([]);
  const [viewingMat, setViewingMat] = useState<any | null>(null);
  const [isBlurred, setIsBlurred] = useState(false);
  const [viewerIdentity, setViewerIdentity] = useState('Protected Student');

  useEffect(() => {
    try {
      const raw = localStorage.getItem('isml_user');
      if (raw) {
        const u = JSON.parse(raw);
        setViewerIdentity(`${u.email || u.name || 'Student'} • ${u.studentId || 'VERIFIED'}`);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'PrintScreen' ||
        (e.ctrlKey && ['s', 'p', 'u', 'c'].includes(e.key.toLowerCase())) ||
        (e.ctrlKey && e.shiftKey && ['i', 'j', 'c', 's'].includes(e.key.toLowerCase()))
      ) {
        e.preventDefault();
      }
    };
    const handleVisibility = () => setIsBlurred(document.hidden);
    const handleBlur = () => setIsBlurred(true);
    const handleFocus = () => setIsBlurred(false);

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      setModules(curriculumStore.getModulesForCourse(courseId, courseName));
    };
    sync();
    window.addEventListener('aiypan_curriculum_updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('aiypan_curriculum_updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, [courseId, courseName]);

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      className={`w-full space-y-5 pb-12 font-sans text-slate-900 select-none transition-all ${isBlurred ? 'blur-md' : ''}`}
    >
      <div className="bg-gradient-to-br from-[#0B2447] via-[#133366] to-[#1E3A8A] p-5 sm:p-6 rounded-3xl text-white shadow-lg">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-cyan-200 mb-2">
          <BookOpen className="w-3.5 h-3.5" />
          Curriculum &amp; Materials
        </span>
        <h1 className="text-xl sm:text-2xl font-black tracking-tight">{title}</h1>
        <p className="text-xs sm:text-sm text-blue-100/80 mt-1">{subtitle}</p>
        {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>

      {modules.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-3 shadow-xs">
          <FolderOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-slate-800">No Modules Published Yet</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Course modules and study materials uploaded by the Academic Manager will appear here automatically.
          </p>
          {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
      ) : (
        <div className="space-y-4">
          {modules.map((mod, idx) => (
            <div key={mod.id} className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 text-[#0052CC] font-black text-xs flex items-center justify-center shrink-0">
                    M{idx + 1}
                    {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-[#0B2447]">{mod.title}</h3>
                    {mod.description && <p className="text-xs text-slate-500 mt-0.5">{mod.description}</p>}
                    {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
                  {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold self-start sm:self-auto">
                  <Layers className="w-3 h-3" />
                  {mod.materials.length} Materials
                </span>
                {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>

              {mod.materials.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">No materials uploaded in this module yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {mod.materials.map((mat: any) => {
                    const isAudio = mat.type === 'AUDIO' || mat.url?.toLowerCase().endsWith('.mp3') || mat.url?.toLowerCase().endsWith('.wav');
                    const isSpeaking = mat.type === 'SPEAKING' || mat.lsrw === 'SPEAKING';
                    const isWriting = mat.type === 'WRITING' || mat.lsrw === 'WRITING';
                    const Icon = isSpeaking ? Mic : isWriting ? PenTool : isAudio ? Headphones : TYPE_ICON[mat.type] || FileText;
                    return (
                      <div key={mat.id} className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 hover:border-blue-200 transition-all space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4 text-[#0052CC]" />
                              {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{mat.title}</p>
                              <p className="text-[10px] font-mono text-slate-500">{mat.lsrw || mat.type}</p>
                              {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
                            {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
                          {mat.url && !isAudio && (
                            <button
                              type="button"
                              onClick={() => setViewingMat(mat)}
                              className="p-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0052CC] transition-colors shrink-0 cursor-pointer"
                              title="View Material (Read-Only)"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>

                        {isAudio && mat.url && (
                          <audio controls controlsList="nodownload noplaybackrate" onContextMenu={(e) => e.preventDefault()} className="w-full h-9 rounded-lg">
                            <source src={mat.url} />
                          </audio>
                        )}

                        {isSpeaking && (
                          <Link
                            href="/speaking-practice"
                            className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Mic className="w-3.5 h-3.5" />
                            <span>Start Speaking Practice →</span>
                          </Link>
                        )}

                        {isWriting && (
                          <Link
                            href="/assignments"
                            className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <PenTool className="w-3.5 h-3.5" />
                            <span>Open Writing Task →</span>
                          </Link>
                        )}
                        {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
                    );
                  })}
                  {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
              )}
              {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
          ))}
          {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
      )}
      {/* Print Blackout Protection */}
      <style>{`@media print { body { display: none !important; } }`}</style>

      {/* Protected View-Only Modal (No Download) */}
      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">{viewingMat.title} (Protected View-Only)</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingMat(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 relative min-h-[420px]">
              <iframe
                src={`${viewingMat.url}#toolbar=0&navpanes=0`}
                className="w-full h-[65vh] border-0"
                title={viewingMat.title}
              />
              {/* Dynamic Student Watermark Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15 select-none">
                <p className="text-slate-900 font-black text-lg sm:text-2xl -rotate-12 tracking-widest whitespace-nowrap">
                  {viewerIdentity} • AiYpan PROTECTED
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
