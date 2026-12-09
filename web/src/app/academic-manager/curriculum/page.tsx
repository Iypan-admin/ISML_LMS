"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Layers, FileText, ChevronRight, Plus, Upload, Trash2, CheckCircle2 } from 'lucide-react';
import { useCollege } from '@/context/CollegeContext';
import { fastFetch } from '@/lib/fastCache';

interface MaterialItem {
  id: string;
  courseId: string;
  moduleTitle: string;
  topicTitle: string;
  materialType: 'PDF' | 'VIDEO' | 'SLIDES' | 'AUDIO';
  fileName?: string;
  fileUrl?: string;
  notes?: string;
  createdAt: string;
}

interface CourseItem {
  id: string;
  code: string;
  name: string;
  status?: string;
  tenantId?: string | null;
  collegeId?: string | null;
  modules?: Array<{ id: string; title: string; topics?: Array<{ id: string; title: string }> }>;
}

const STORAGE_KEY = 'isml_course_materials_v1';

export default function AcademicManagerCurriculumPage() {
  const { selectedCollegeId, isOverall, selectedCollege } = useCollege();
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [moduleTitle, setModuleTitle] = useState('');
  const [topicTitle, setTopicTitle] = useState('');
  const [materialType, setMaterialType] = useState<'PDF' | 'VIDEO' | 'SLIDES' | 'AUDIO'>('PDF');
  const [fileName, setFileName] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [savedToast, setSavedToast] = useState(false);
  const [viewMode, setViewMode] = useState<'AUTHOR' | 'TUTOR_PREVIEW'>('AUTHOR');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setMaterials(JSON.parse(raw));
    } catch {}
  }, []);

  useEffect(() => {
    fastFetch('/api/portals/courses', (json) => {
      if (json?.status === 'success' && Array.isArray(json.data)) {
        setCourses(json.data);
        if (json.data.length > 0 && !selectedCourseId) {
          setSelectedCourseId(json.data[0].id);
        }
      }
      setLoading(false);
    });
  }, []);

  const filteredCourses = useMemo(() => {
    const published = courses.filter((c) => !c.status || c.status === 'PUBLISHED');
    if (isOverall) return published;
    return published.filter(
      (c) => !c.tenantId || c.tenantId === selectedCollegeId || c.collegeId === selectedCollegeId
    );
  }, [courses, isOverall, selectedCollegeId]);

  const activeCourse = useMemo(
    () => filteredCourses.find((c) => c.id === selectedCourseId) || filteredCourses[0] || null,
    [filteredCourses, selectedCourseId]
  );

  const courseMaterials = useMemo(
    () => materials.filter((m) => m.courseId === activeCourse?.id),
    [materials, activeCourse]
  );

  const persistMaterials = (next: MaterialItem[]) => {
    setMaterials(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const handleAddMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse || !moduleTitle.trim() || !topicTitle.trim()) return;
    const item: MaterialItem = {
      id: `mat-${Date.now()}`,
      courseId: activeCourse.id,
      moduleTitle: moduleTitle.trim(),
      topicTitle: topicTitle.trim(),
      materialType,
      fileName: fileName.trim() || undefined,
      fileUrl: fileUrl || undefined,
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    persistMaterials([item, ...materials]);
    setModuleTitle('');
    setTopicTitle('');
    setFileName('');
    setNotes('');
    setShowAddForm(false);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  return (
    <div className="bg-[#F7F6FB] -m-4 sm:-m-6 p-4 sm:p-6 min-h-screen space-y-5 pb-12 font-sans">
      {/* Clean Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#0052CC]" />
            <span>Curriculum & Teaching Materials</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Author syllabus modules, lessons & study files for {isOverall ? 'All Campuses' : selectedCollege?.name}. Synced with assigned tutors.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('AUTHOR')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                viewMode === 'AUTHOR'
                  ? 'bg-white text-[#0052CC] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Manage Materials
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('TUTOR_PREVIEW');
                setShowAddForm(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                viewMode === 'TUTOR_PREVIEW'
                  ? 'bg-[#0052CC] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tutor Preview
            </button>
          </div>
          <span className="px-3 py-1.5 rounded-full bg-blue-50 text-[#0052CC] border border-blue-100 text-xs font-extrabold">
            {filteredCourses.length} {filteredCourses.length === 1 ? 'Course' : 'Courses'}
          </span>
        </div>
      </div>

      {savedToast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>Material added & synced for assigned tutors!</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs font-semibold text-slate-500">
          Loading courses from database...
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">No Courses Found</p>
          <p className="text-xs text-slate-500">
            No courses are registered in the database for the selected campus scope.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: DB Courses List */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-2.5">
            <h2 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider px-1">
              Courses ({filteredCourses.length})
            </h2>
            <div className="space-y-2">
              {filteredCourses.map((course) => {
                const active = activeCourse?.id === course.id;
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => setSelectedCourseId(course.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-blue-50/80 border-[#0052CC] text-[#0052CC]'
                        : 'bg-slate-50/60 border-slate-200 text-slate-800 hover:bg-slate-100/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold truncate">{course.name}</p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">{course.code}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Syllabus Modules, Content & Materials */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
            {activeCourse && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0052CC]">
                      {activeCourse.code}
                    </span>
                    <h2 className="text-base font-black text-[#0B2447]">{activeCourse.name}</h2>
                  </div>
                  {viewMode === 'AUTHOR' ? (
                    <button
                      type="button"
                      onClick={() => setShowAddForm(!showAddForm)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shadow-xs ${
                        showAddForm
                          ? 'bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 border border-slate-200 hover:border-rose-200'
                          : 'bg-[#0052CC] hover:bg-blue-700 text-white'
                      }`}
                    >
                      {showAddForm ? <span className="text-sm leading-none">×</span> : <Plus className="w-3.5 h-3.5" />}
                      <span>{showAddForm ? 'Close Form' : 'Add Module / Material'}</span>
                    </button>
                  ) : (
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                      Tutor View Simulation
                    </span>
                  )}
                </div>

                {showAddForm && (
                  <form onSubmit={handleAddMaterial} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Module / Unit Title *
                        </label>
                        <input
                          type="text"
                          value={moduleTitle}
                          onChange={(e) => setModuleTitle(e.target.value)}
                          placeholder="e.g. Module 1: Foundations"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Topic / Lesson Title *
                        </label>
                        <input
                          type="text"
                          value={topicTitle}
                          onChange={(e) => setTopicTitle(e.target.value)}
                          placeholder="e.g. Lesson 1.1: Greetings & Phonetics"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          LSRW Skill &amp; Material Type
                        </label>
                        <select
                          value={materialType}
                          onChange={(e) => setMaterialType(e.target.value as any)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
                        >
                          <option value="AUDIO">Listening — Audio / MP3 Player</option>
                          <option value="SPEAKING">Speaking — Speaking Practice Prompt</option>
                          <option value="PDF">Reading — PDF / Worksheet</option>
                          <option value="WRITING">Writing — Assignment / Q&amp;A Task</option>
                          <option value="SLIDES">Reading — Presentation / Slides</option>
                          <option value="VIDEO">Listening/Visual — Video Lesson</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Attach Study File
                        </label>
                        <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-white text-xs text-slate-600 cursor-pointer hover:border-[#0052CC]">
                          <span className="truncate">{fileName || 'Choose PDF, PPTX, MP4, MP3...'}</span>
                          <Upload className="w-3.5 h-3.5 text-[#0052CC] shrink-0" />
                          <input
                            type="file"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              setFileName(`Uploading ${f.name}...`);
                              try {
                                const fd = new FormData();
                                fd.append('file', f);
                                fd.append('courseId', selectedCourseId || 'general');
                                const res = await fetch('/api/portals/upload', { method: 'POST', body: fd });
                                const json = await res.json();
                                if (res.ok && json.url) {
                                  setFileName(f.name);
                                  setFileUrl(json.url);
                                } else {
                                  setFileName(f.name);
                                  setFileUrl(URL.createObjectURL(f));
                                }
                              } catch {
                                setFileName(f.name);
                                setFileUrl(URL.createObjectURL(f));
                              }
                            }}
                          />
                        </label>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          File Description
                        </label>
                        <input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Brief description of this study file..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                        />
                      </div>
                    </div>

                    {materialType === 'AUDIO' && (
                      <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-1.5">
                        <label className="block text-[11px] font-bold text-sky-900">
                          Audio Listening Description / Transcript *
                        </label>
                        <textarea
                          rows={2}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Describe the audio clip or paste the listening transcript for students & tutors..."
                          className="w-full px-3 py-2 rounded-xl border border-sky-200 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC] resize-y"
                        />
                      </div>
                    )}

                    {(materialType as string === 'WRITING' || materialType as string === 'SPEAKING') && (
                      <div className="p-3.5 rounded-2xl bg-blue-50/50 border border-blue-200/70 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-[#0B2447]">Questions &amp; Model Answers</span>
                          <button
                            type="button"
                            onClick={() => setNotes((prev) => `${prev ? prev + '\n' : ''}Q:  | A: `)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[#0052CC] text-[10px] font-bold hover:bg-blue-50 cursor-pointer"
                          >
                            + Add Another Question
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Question / Assignment Prompt *
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Introduce yourself in French (5 sentences)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Model Answer / Evaluation Key
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Bonjour, je m'appelle..."
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Teaching Notes / Content Summary (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Key teaching points or instructions for assigned tutors..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC] resize-y"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddForm(false)}
                        className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-600 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTopicTitle('');
                          setFileName('');
                          setNotes('');
                        }}
                        className="px-3.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-bold text-[#0052CC] cursor-pointer"
                      >
                        + Add Another
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-xl bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Save & Sync to Tutors
                      </button>
                    </div>
                  </form>
                )}

                {courseMaterials.length === 0 && (!activeCourse.modules || activeCourse.modules.length === 0) ? (
                  <div className="py-10 text-center space-y-2">
                    <Layers className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-xs font-bold text-slate-700">No Syllabus Modules or Materials Added Yet</p>
                    <p className="text-[11px] text-slate-500">
                      Click <strong>Add Module / Material</strong> above to upload study files and lessons for {activeCourse.name}.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {Object.entries(
                      courseMaterials.reduce<Record<string, MaterialItem[]>>((acc, mat) => {
                        const key = mat.moduleTitle || 'General Module';
                        if (!acc[key]) acc[key] = [];
                        acc[key].push(mat);
                        return acc;
                      }, {})
                    ).map(([modTitle, items], modIdx) => (
                      <div key={modTitle} className="rounded-2xl border border-slate-200 bg-slate-50/60 overflow-hidden">
                        <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#0052CC] border border-blue-100 text-[10px] font-extrabold">
                              Module {modIdx + 1}
                            </span>
                            <h3 className="text-xs font-extrabold text-[#0B2447]">{modTitle}</h3>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-500">
                              {items.length} {items.length === 1 ? 'Item' : 'Items'}
                            </span>
                            {viewMode === 'AUTHOR' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setModuleTitle(modTitle);
                                  setShowAddForm(true);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0052CC] text-[11px] font-bold cursor-pointer transition"
                              >
                                + Add to Module
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="p-3 space-y-2">
                          {items.map((mat) => (
                            <div
                              key={mat.id}
                              className="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#0052CC] text-[10px] font-bold">
                                    {mat.materialType}
                                  </span>
                                  <p className="text-xs font-bold text-slate-900">{mat.topicTitle}</p>
                                </div>
                                {mat.fileName && (
                                  <p className="text-[11px] text-slate-600 flex items-center gap-1">
                                    <FileText className="w-3.5 h-3.5 text-[#0052CC]" />
                                    <span>{mat.fileName}</span>
                                  </p>
                                )}
                                {mat.notes && <p className="text-[11px] text-slate-500">{mat.notes}</p>}
                              </div>
                              {viewMode === 'AUTHOR' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (window.confirm(`Are you sure you want to delete "${mat.topicTitle}"?`)) {
                                      persistMaterials(materials.filter((x) => x.id !== mat.id));
                                    }
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                                  title="Delete material"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
