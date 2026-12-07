"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { fastFetch } from '@/lib/fastCache';
import ProtectedPdfViewer from '@/components/ProtectedPdfViewer';
import { BookOpen, Layers, FileText, ChevronRight, Eye, ShieldCheck, X, ZoomIn, ZoomOut, Maximize2, Minimize2 } from 'lucide-react';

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
}

const STORAGE_KEY = 'isml_course_materials_v1';

export default function TutorResourcesPage() {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewingMat, setViewingMat] = useState<MaterialItem | null>(null);
  const [zoom, setZoom] = useState<number>(100);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setMaterials(JSON.parse(raw));
    } catch {}

    fastFetch('/api/portals/courses', (json) => {
      if (json?.status === 'success' && Array.isArray(json.data)) {
        const published = json.data.filter((c: any) => !c.status || c.status === 'PUBLISHED');
        setCourses(published);
        if (published.length > 0 && !selectedCourseId) setSelectedCourseId(published[0].id);
      }
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) || courses[0] || null,
    [courses, selectedCourseId]
  );

  const courseMaterials = useMemo(
    () => materials.filter((m) => m.courseId === activeCourse?.id),
    [materials, activeCourse]
  );

  return (
    <div className="bg-[#F7F6FB] -m-4 sm:-m-6 p-4 sm:p-6 min-h-screen space-y-5 pb-12 font-sans">
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#0052CC]" />
            <span>Teaching Materials</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Select a course to view syllabus modules, study files, and teaching notes published by Academic Manager.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-full bg-blue-50 text-[#0052CC] border border-blue-100 text-xs font-extrabold self-start sm:self-auto">
          {courses.length} {courses.length === 1 ? 'Course' : 'Courses'}
        </span>
      </div>

      {loading ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs font-semibold text-slate-500">
          Loading courses & teaching materials...
        </div>
      ) : courses.length === 0 ? (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">No Courses Available</p>
          <p className="text-xs text-slate-500">Published courses will appear here once approved.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Courses */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-2.5">
            <h2 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider px-1">
              Select Course ({courses.length})
            </h2>
            <div className="space-y-2">
              {courses.map((course) => {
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

          {/* Right: Modules & Materials */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
            {activeCourse && (
              <>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0052CC]">
                      {activeCourse.code}
                    </span>
                    <h2 className="text-base font-black text-[#0B2447]">{activeCourse.name}</h2>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold uppercase">
                    {courseMaterials.length} Materials
                  </span>
                </div>

                {courseMaterials.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <Layers className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-xs font-bold text-slate-700">No Teaching Materials Uploaded Yet</p>
                    <p className="text-[11px] text-slate-500">
                      Materials added by Academic Manager for {activeCourse.name} will appear here.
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
                          <span className="text-[11px] font-bold text-slate-500">
                            {items.length} {items.length === 1 ? 'Item' : 'Items'}
                          </span>
                        </div>
                        <div className="p-3 space-y-2">
                          {items.map((mat) => (
                            <div
                              key={mat.id}
                              className="p-3 rounded-xl border border-slate-200 bg-white space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#0052CC] text-[10px] font-bold">
                                    {mat.materialType}
                                  </span>
                                  <p className="text-xs font-bold text-slate-900">{mat.topicTitle}</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setViewingMat(mat);
                                    setIsFullscreen(true);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0052CC] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>View</span>
                                </button>
                              </div>
                              {mat.fileName && (
                                <p className="text-[11px] text-slate-600 flex items-center gap-1">
                                  <FileText className="w-3.5 h-3.5 text-[#0052CC]" />
                                  <span>{mat.fileName}</span>
                                </p>
                              )}
                              {mat.notes && <p className="text-[11px] text-slate-500">{mat.notes}</p>}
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

      {viewingMat && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className={`bg-white shadow-sm border border-slate-200 overflow-hidden flex flex-col select-none ${
            isFullscreen ? 'fixed inset-0 z-50 rounded-none' : 'rounded-3xl'
          }`}
        >
          <style>{`@media print { body { display: none !important; } }`}</style>
          <div className="px-4 sm:px-5 py-3.5 bg-[#0B2447] text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs sm:text-sm font-bold truncate">{viewingMat.topicTitle} (Protected View-Only)</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {viewingMat.materialType !== 'AUDIO' && viewingMat.materialType !== 'VIDEO' && viewingMat.fileUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(50, z - 15))}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-bold px-2 min-w-[44px] text-center">{zoom}%</span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(200, z + 15))}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFullscreen((f) => !f)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer ml-1"
                    title={isFullscreen ? 'Exit Full View' : 'Full View'}
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setViewingMat(null);
                  setIsFullscreen(false);
                  setZoom(100);
                }}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/80 text-white text-xs font-bold flex items-center gap-1 cursor-pointer ml-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>
          <div className="p-0 relative">
            {viewingMat.fileUrl ? (
              viewingMat.materialType === 'AUDIO' ? (
                <div className="p-6 sm:p-10 space-y-4">
                  {viewingMat.notes && <p className="text-xs text-slate-600">{viewingMat.notes}</p>}
                  <audio controls controlsList="nodownload noplaybackrate" onContextMenu={(e) => e.preventDefault()} className="w-full">
                    <source src={viewingMat.fileUrl} />
                  </audio>
                </div>
              ) : viewingMat.materialType === 'VIDEO' ? (
                <div className="p-4 sm:p-8 bg-slate-950 flex flex-col items-center justify-center gap-3">
                  <video
                    controls
                    controlsList="nodownload"
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-full max-w-5xl max-h-[75vh] rounded-xl bg-black shadow-lg"
                  >
                    <source src={viewingMat.fileUrl} />
                  </video>
                  {viewingMat.notes && <p className="text-xs text-slate-300">{viewingMat.notes}</p>}
                </div>
              ) : (
                <div className={`relative w-full overflow-auto bg-slate-100 ${isFullscreen ? 'h-[calc(100vh-56px)]' : 'h-[82vh]'}`}>
                  <ProtectedPdfViewer fileUrl={viewingMat.fileUrl} zoom={zoom} />
                  <div className="pointer-events-none fixed inset-0 flex items-center justify-center opacity-10 select-none">
                    <p className="text-slate-900 font-black text-xl sm:text-3xl -rotate-12 tracking-widest">
                      AiYpan PROTECTED VIEW
                    </p>
                  </div>
                </div>
              )
            ) : (
              <div className="p-10 text-center text-xs text-slate-500">
                File: <strong className="text-slate-800">{viewingMat.fileName || 'Attached Material'}</strong>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
