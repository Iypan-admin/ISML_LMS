'use client';

import React, { useState, useEffect } from 'react';
import { BookOpen, Plus, Headphones, Mic, FileText, PenTool, Layers, Upload } from 'lucide-react';
import { curriculumStore, CurriculumModule } from '@/services/curriculumStore';
import { useToast } from '@/context/ToastContext';

export default function AcademicManagerLsrwMaterialsPage() {
  const { showSuccess } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [modules, setModules] = useState<CurriculumModule[]>([]);

  // New Module
  const [modTitle, setModTitle] = useState('');
  const [modDesc, setModDesc] = useState('');

  // New LSRW Material
  const [targetModuleId, setTargetModuleId] = useState('');
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState<'AUDIO' | 'SPEAKING' | 'PDF' | 'WRITING'>('AUDIO');
  const [matUrl, setMatUrl] = useState('');

  useEffect(() => {
    fetch('/api/portals/courses', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((res) => {
        const list = res?.data || [];
        setCourses(list);
        if (list.length > 0) setSelectedCourseId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const refreshModules = () => {
    const c = courses.find((x) => x.id === selectedCourseId);
    const list = curriculumStore.getModulesForCourse(selectedCourseId, c?.name);
    setModules(list);
    if (list.length > 0 && !targetModuleId) {
      setTargetModuleId(list[0].id);
    }
  };

  useEffect(() => {
    refreshModules();
  }, [selectedCourseId, courses]);

  const handleCreateModule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modTitle.trim() || !selectedCourseId) return;
    const c = courses.find((x) => x.id === selectedCourseId);
    const created = curriculumStore.addModule({
      courseId: selectedCourseId,
      courseName: c?.name || c?.displayName || 'Course',
      title: modTitle.trim(),
      description: modDesc.trim(),
    });
    setModTitle('');
    setModDesc('');
    setTargetModuleId(created.id);
    refreshModules();
    showSuccess(`Module "${created.title}" created.`);
  };

  const handleUploadMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetModuleId || !matTitle.trim()) return;
    curriculumStore.addMaterial(targetModuleId, {
      title: matTitle.trim(),
      type: matType as any,
      url: matUrl.trim() || undefined,
    });
    setMatTitle('');
    setMatUrl('');
    refreshModules();
    showSuccess('LSRW Material uploaded & synced to Tutors and Students.');
  };

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-0 space-y-6 pb-12 font-sans text-slate-900">
      <div className="bg-gradient-to-br from-[#0B2447] via-[#133366] to-[#1E3A8A] p-6 rounded-3xl text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-cyan-200 mb-2">
            <BookOpen className="w-3.5 h-3.5" />
            LSRW Curriculum Studio
          </span>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">Modules &amp; LSRW Materials Upload</h1>
          <p className="text-xs text-blue-100/80 mt-1">
            Create course modules and upload Listening (MP3), Speaking, Reading (PDF), and Writing materials for Tutors &amp; Students.
          </p>
        </div>

        <select
          value={selectedCourseId}
          onChange={(e) => {
            setSelectedCourseId(e.target.value);
            setTargetModuleId('');
          }}
          className="px-4 py-2.5 rounded-xl bg-white text-[#0B2447] text-xs font-bold outline-none cursor-pointer"
        >
          {courses.length === 0 ? (
            <option value="">No courses found</option>
          ) : (
            courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName || c.name}
              </option>
            ))
          )}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Create Module */}
        <form onSubmit={handleCreateModule} className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4">
          <h2 className="text-sm font-black text-[#0B2447] flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <span>1. Create Course Module</span>
          </h2>
          <div className="space-y-3 text-xs">
            <input
              type="text"
              required
              value={modTitle}
              onChange={(e) => setModTitle(e.target.value)}
              placeholder="Module Title (e.g. Module 1: Greetings & Phonetics)"
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#0052CC]"
            />
            <input
              type="text"
              value={modDesc}
              onChange={(e) => setModDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#0052CC]"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#0052CC] hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer">
              <Plus className="w-4 h-4" />
              <span>Add Module</span>
            </button>
          </div>
        </form>

        {/* 2. Upload LSRW Material */}
        <form onSubmit={handleUploadMaterial} className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4">
          <h2 className="text-sm font-black text-[#0B2447] flex items-center gap-2">
            <Upload className="w-4 h-4 text-emerald-600" />
            <span>2. Upload LSRW Material</span>
          </h2>
          <div className="space-y-3 text-xs">
            <select
              required
              value={targetModuleId}
              onChange={(e) => setTargetModuleId(e.target.value)}
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#0052CC] cursor-pointer"
            >
              <option value="">Select Target Module...</option>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>{m.title}</option>
              ))}
            </select>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {([
                { id: 'AUDIO', label: 'Listening (MP3)', icon: Headphones },
                { id: 'SPEAKING', label: 'Speaking', icon: Mic },
                { id: 'PDF', label: 'Reading (PDF)', icon: FileText },
                { id: 'WRITING', label: 'Writing', icon: PenTool },
              ] as const).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMatType(t.id)}
                    className={`p-2 rounded-xl border font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer ${
                      matType === t.id ? 'bg-blue-50 border-[#0052CC] text-[#0052CC]' : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              required
              value={matTitle}
              onChange={(e) => setMatTitle(e.target.value)}
              placeholder="Material Title (e.g. Unit 1 Audio Dialogue.mp3)"
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#0052CC]"
            />

            <input
              type="url"
              value={matUrl}
              onChange={(e) => setMatUrl(e.target.value)}
              placeholder="File / Audio / PDF URL (optional for Speaking/Writing)"
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#0052CC]"
            />

            <button type="submit" disabled={!targetModuleId} className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Upload &amp; Sync to Tutors &amp; Students</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
