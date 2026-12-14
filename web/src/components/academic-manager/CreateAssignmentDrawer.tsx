// ============================================================================
// AiYpan LMS — PROFESSIONAL FULL SCREEN ASSIGNMENT CREATOR STUDIO
// Maps Assignments to Courses, Batches, Subjects, and LSRW Skills
// Includes dual attachments: Academic Manager Worksheet / Audio & Student Deliverable Specs
// ============================================================================

"use client";

import React, { useState, useMemo, useEffect } from 'react';
import {
  ClipboardList,
  X,
  Upload,
  Calendar,
  Layers,
  BookOpen,
  Users,
  Headphones,
  Mic,
  FileText,
  PenTool,
  CheckCircle2,
  FileCheck2,
  Music,
  Video,
  Trash2,
  Volume2,
  Sparkles,
  Sliders,
  Send,
  Eye,
  Info,
  Clock,
  Award,
  ChevronRight,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import type { SharedAssignment, AssignmentLsrwSkill } from '@/services/assignmentStore';
import { useToast } from '@/context/ToastContext';
import { useCollege } from '@/context/CollegeContext';

export type CreatedAssignmentPayload = Omit<SharedAssignment, 'submissions' | 'createdAt'>;

interface CreateAssignmentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onAssignmentCreated: (newAssignment: CreatedAssignmentPayload) => void;
}

export default function CreateAssignmentDrawer({
  isOpen,
  onClose,
  onAssignmentCreated,
}: CreateAssignmentDrawerProps) {
  const { showSuccess } = useToast();
  const { selectedCollegeId, isOverall } = useCollege();

  // Real Batches fetched from local API
  const [realBatches, setRealBatches] = useState<any[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLoadingBatches(true);
    fetch('/api/portals/batches')
      .then((res) => res.json())
      .then((json) => {
        if (json?.data && Array.isArray(json.data)) {
          const mapped = json.data.map((b: any) => ({
            id: b.id,
            name: b.name,
            code: b.code || `BAT-${b.id?.slice(-4)}`,
            batchTiming: b.batchTiming || 'Flexible',
            institutionId: b.institutionId,
            courseNames: b.courseNames || [],
            assignedFacultyName: b.assignedFacultyName || b.leadFacultyName || 'Joy JK',
          }));
          setRealBatches(mapped);
          if (mapped.length > 0) {
            setSelectedBatchIds(mapped.map((b: any) => b.id));
          } else {
            setSelectedBatchIds([]);
          }
        } else {
          setRealBatches([]);
          setSelectedBatchIds([]);
        }
      })
      .catch(() => {
        setRealBatches([]);
        setSelectedBatchIds([]);
      })
      .finally(() => setLoadingBatches(false));
  }, [isOpen]);

  const [activeTab, setActiveTab] = useState<'STUDIO' | 'PREVIEW'>('STUDIO');
  const [lsrwSkill, setLsrwSkill] = useState<AssignmentLsrwSkill>('WRITING');
  const toggleSkill = (sk: AssignmentLsrwSkill) => {
    setSelectedSkills((prev) => {
      const next = prev.includes(sk) ? prev.filter((x) => x !== sk) : [...prev, sk];
      if (next.length > 0) setLsrwSkill(next[0]);
      return next.length > 0 ? next : [sk];
    });
  };

  const [selectedSubjectId, setSelectedSubjectId] = useState('subj-fr101');
  const selectedSubject = useMemo<{ code?: string; name?: string } | null>(() => {
    return null;
  }, [selectedSubjectId]);

  // Infer Language Family
  const languageFamily = useMemo<'FRENCH' | 'JAPANESE' | 'KOREAN' | 'SPANISH' | 'GERMAN'>(() => {
    if (!selectedSubject || !selectedSubject?.code || 'FR-101') return 'FRENCH';
    if (selectedSubject?.code || 'FR-101'.startsWith('JA')) return 'JAPANESE';
    if (selectedSubject?.code || 'FR-101'.startsWith('KO')) return 'KOREAN';
    if (selectedSubject?.code || 'FR-101'.startsWith('ES')) return 'SPANISH';
    if (selectedSubject?.code || 'FR-101'.startsWith('DE')) return 'GERMAN';
    return 'FRENCH';
  }, [selectedSubject]);

  const [realCourses, setRealCourses] = useState<any[]>([]);
  const [batchDropdownOpen, setBatchDropdownOpen] = useState(false);
  useEffect(() => {
    fetch('/api/portals/courses')
      .then((r) => r.json())
      .then((j) => {
        if (j?.data && Array.isArray(j.data)) {
          setRealCourses(j.data);
        }
      })
      .catch(() => {});
  }, []);

  // Filter Courses and Batches relevant
  const availableCourses = useMemo(() => {
    return realCourses;
  }, [realCourses]);

  const [selectedCourseId, setSelectedCourseId] = useState('');
  const selectedCourse = useMemo(() => {
    return realCourses.find((c) => c.id === selectedCourseId) || null;
  }, [selectedCourseId, realCourses]);

  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const selectedBatches = useMemo(() => {
    return realBatches.filter(b => selectedBatchIds.includes(b.id));
  }, [selectedBatchIds, realBatches]);

  const selectedBatchSummary = useMemo(() => {
    if (selectedBatches.length === 0) return 'No batches selected';
    if (selectedBatches.length === 1) return selectedBatches[0].name;
    return `${selectedBatches[0].name} (+${selectedBatches.length - 1} more)`;
  }, [selectedBatches]);

  const toggleBatch = (batchId: string) => {
    setSelectedBatchIds(prev => {
      if (prev.includes(batchId)) {
        if (prev.length === 1) return prev; // Keep at least one
        return prev.filter(id => id !== batchId);
      } else {
        return [...prev, batchId];
      }
    });
  };

  const selectAllBatches = () => {
    if (selectedBatchIds.length === realBatches.length) {
      if (realBatches.length > 0) setSelectedBatchIds(realBatches.map(b => b.id));
    } else {
      setSelectedBatchIds(realBatches.map(b => b.id));
    }
  };

  const [selectedSkills, setSelectedSkills] = useState<AssignmentLsrwSkill[]>(['WRITING']);
  const [mcqQuestions, setMcqQuestions] = useState<{ question: string; options: string[]; correctIdx: number }[]>([]);
  const [writtenQuestions, setWrittenQuestions] = useState<string[]>([]);
  const [newWrittenQ, setNewWrittenQ] = useState('');
  const [newMcqQ, setNewMcqQ] = useState('');
  const [newMcqOpts, setNewMcqOpts] = useState(['', '', '', '']);
  const [newMcqCorrect, setNewMcqCorrect] = useState(0);
  const [answerMode, setAnswerMode] = useState<'TYPED' | 'FILE_UPLOAD' | 'AUDIO_RECORDING' | 'SPEAKING'>('TYPED');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [moduleName, setModuleName] = useState('Session 1');
  const [courseSessions, setCourseSessions] = useState<Array<{ id: string; sessionNumber: number; sessionTitle: string }>>([]);

  useEffect(() => {
    if (!selectedCourseId) {
      setCourseSessions([]);
      return;
    }
    fetch(`/api/portals/curriculum-sessions?courseId=${encodeURIComponent(selectedCourseId)}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const rows = Array.isArray(json?.data) ? json.data : [];
        const mapped = rows.map((r: any, idx: number) => ({
          id: r.id || String(idx),
          sessionNumber: Number(r.sessionNumber ?? idx + 1),
          sessionTitle: String(r.sessionTitle || r.title || `Session ${r.sessionNumber ?? idx + 1}`),
        }));
        setCourseSessions(mapped);
        if (mapped.length > 0) {
          setModuleName(`Session ${mapped[0].sessionNumber}: ${mapped[0].sessionTitle}`);
        } else {
          setModuleName('Session 1');
        }
      })
      .catch(() => setCourseSessions([]));
  }, [selectedCourseId]);
  const [maxScore, setMaxScore] = useState(100);
  const [dueDate, setDueDate] = useState('2026-10-30');
  const [dueTime, setDueTime] = useState('23:59');

  // Allowed Student Submission Formats (Checklist)
  const [allowedStudentFormats, setAllowedStudentFormats] = useState<string[]>([
    '.pdf',
    '.docx',
    '.jpg'
  ]);

  // Dynamic File Upload configuration based on LSRW Skill Selection
  const skillFileConfig = useMemo(() => {
    switch (lsrwSkill) {
      case 'LISTENING':
        return {
          label: 'Teacher Audio Resource / Dialogue Clip (.mp3, .wav, .m4a)',
          accept: 'audio/*,.mp3,.wav,.m4a',
          defaultName: `${languageFamily.toLowerCase()}_listening_dialogue_track01.mp3`,
          defaultSize: '4.8 MB',
          badgeText: 'Audio Resource Active',
          iconColor: 'text-blue-600',
          borderColor: 'border-blue-300',
          bgColor: 'bg-blue-50/70',
          hint: 'Students will listen to this audio in their portal before writing/submitting answers',
          fileTypeTag: 'AUDIO RESOURCE'
        };
      case 'SPEAKING':
        return {
          label: 'Pronunciation Reference Video / Audio Prompt',
          accept: 'audio/*,video/*,.mp3,.wav,.mp4',
          defaultName: `${languageFamily.toLowerCase()}_speaking_benchmark_model.mp4`,
          defaultSize: '12.4 MB',
          badgeText: 'Oral Benchmark Active',
          iconColor: 'text-rose-600',
          borderColor: 'border-rose-300',
          bgColor: 'bg-rose-50/70',
          hint: 'Native speaker pronunciation model or speaking situation prompt',
          fileTypeTag: 'ORAL BENCHMARK'
        };
      case 'READING':
        return {
          label: 'Reading Comprehension Article / Dossier Sheet (.pdf, .docx)',
          accept: '.pdf,.docx,.txt',
          defaultName: `${languageFamily.toLowerCase()}_reading_passage_dossier.pdf`,
          defaultSize: '1.6 MB',
          badgeText: 'Passage Attached',
          iconColor: 'text-emerald-600',
          borderColor: 'border-emerald-300',
          bgColor: 'bg-emerald-50/70',
          hint: 'Reading text article or newspaper excerpt students need to analyze',
          fileTypeTag: 'READING DOSSIER'
        };
      case 'WRITING':
      default:
        return {
          label: 'Writing Worksheet Template / Prompt Brief (.pdf, .docx)',
          accept: '.pdf,.docx,.txt',
          defaultName: `${languageFamily.toLowerCase()}_handwriting_worksheet_template.pdf`,
          defaultSize: '1.2 MB',
          badgeText: 'Worksheet Template Attached',
          iconColor: 'text-purple-600',
          borderColor: 'border-purple-300',
          bgColor: 'bg-purple-50/70',
          hint: 'Fillable worksheet, handwriting grid, or prompt rubrics for learners',
          fileTypeTag: 'WORKSHEET TEMPLATE'
        };
    }
  }, [lsrwSkill, languageFamily]);

  // File Upload state (auto-updates dynamically with skill selection)
  const [attachedFile, setAttachedFile] = useState<{ name: string; size: string; type?: string } | null>(null);

  // When LSRW skill changes, set appropriate default formats and presets
  React.useEffect(() => {
    if (lsrwSkill === 'LISTENING') {
      setAllowedStudentFormats(['.pdf', '.docx', '.txt']);
    } else if (lsrwSkill === 'SPEAKING') {
      setAllowedStudentFormats(['.mp3', '.m4a', '.wav', '.mp4']);
    } else if (lsrwSkill === 'READING') {
      setAllowedStudentFormats(['.pdf', '.docx']);
    } else {
      setAllowedStudentFormats(['.pdf', '.docx', '.jpg']);
    }
  }, [skillFileConfig, lsrwSkill]);

  if (!isOpen) return null;

  const toggleStudentFormat = (fmt: string) => {
    if (allowedStudentFormats.includes(fmt)) {
      if (allowedStudentFormats.length > 1) {
        setAllowedStudentFormats(prev => prev.filter(f => f !== fmt));
      }
    } else {
      setAllowedStudentFormats(prev => [...prev, fmt]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const batchNameSummary = selectedBatches.length === 1 
      ? selectedBatches[0].name 
      : `${selectedBatches[0].name} +${selectedBatches.length - 1} other batches`;

    const batchIdSummary = selectedBatches.map(b => b.id).join(',');
    const assignedTutor = selectedBatches[0]?.assignedFacultyName || 'Joy JK';

    const newAssignment: CreatedAssignmentPayload = {
      id: `asg-${Date.now().toString().slice(-4)}`,
      title: title || `${selectedSubject?.code || 'FR-101'} ${lsrwSkill} Assignment: ${selectedCourse?.name || 'Course Track'}`,
      courseId: selectedCourse?.id || 'crs-01',
      courseName: selectedCourse?.name || 'Sample Course',
      batchId: batchIdSummary,
      batchName: batchNameSummary,
      subjectCode: selectedSubject?.code || 'FR-101',
      subjectName: selectedSubject?.name || 'Foreign Language',
      languageFamily,
      lsrwSkill,
      moduleCode: `MOD-${selectedSubject?.code || 'FR-101'}-01`,
      moduleName: moduleName || 'Foundations & Practical Unit 1',
      dueDate: `${dueDate} at ${dueTime}`,
      status: 'ACTIVE',
      instructions: instructions || `Complete the assigned ${lsrwSkill.toLowerCase()} exercises for ${languageFamily} cohort.`,
      attachedFile: attachedFile ? {
        name: attachedFile.name,
        size: attachedFile.size,
        downloadUrl: '#'
      } : undefined,
      maxScore,
      assignedTutorName: assignedTutor
    };

    // 1. Notify parent / store
    onAssignmentCreated(newAssignment);

    // 2. Also save into active DB (/api/portals/assignments) so tutor & students see it immediately
    fetch('/api/portals/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newAssignment,
        status: 'ACTIVE'
      })
    }).catch(e => console.error('Error saving assignment:', e));

    // 3. Submit approval request to Super Admin Approvals API directly
    try {
      fetch('/api/portals/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestType: 'ASSIGNMENT_CREATION',
          module: 'Academic',
          title: `Assignment: ${newAssignment.title}`,
          description: `Assignment created for ${selectedBatches.map(b => b.name).join(', ')} (${newAssignment.lsrwSkill} • Max: ${newAssignment.maxScore} marks). Requires Super Admin review before publishing to students.`,
          entityType: 'ASSIGNMENT',
          entityId: newAssignment.id,
          priority: 'NORMAL',
          institutionId: selectedBatches[0]?.institutionId || 'inst-01',
          submittedBy: {
            name: 'Academic Manager',
            email: 'academics@AiYpan.edu',
            role: 'Academic Coordinator'
          },
          assignmentPayload: newAssignment
        })
      }).then(() => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('isml-realtime-event', {
            detail: { type: 'APPROVAL_SUBMITTED', entity: 'ASSIGNMENT', id: newAssignment.id }
          }));
        }
      }).catch(err => console.error('Failed to submit approval:', err));
    } catch (e) {
      console.error(e);
    }

    showSuccess(`Assignment "${newAssignment.title}" published! Assigned tutors and enrolled students will see it in real-time.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] flex justify-end font-sans bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      {/* Right-Side Slide-Over Drawer Container */}
      <div className="relative w-full max-w-2xl h-full bg-white flex flex-col z-10 shadow-2xl border-l border-slate-200 animate-in slide-in-from-right duration-200">
        
        {/* Clean 2-Line Dark Navy Drawer Header */}
        <div className="px-5 py-4 border-b border-blue-900/50 bg-gradient-to-r from-slate-950 via-[#0B2447] to-[#1E3A8A] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/20 border border-blue-400/30 text-blue-200 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">Create Assignment</h2>
              <p className="text-[11px] text-blue-200">Configure course, batch, skill & deadline</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-white/10 rounded-xl p-0.5 border border-white/15">
              <button
                type="button"
                onClick={() => setActiveTab('STUDIO')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeTab === 'STUDIO' ? 'bg-white text-[#0B2447]' : 'text-blue-100 hover:text-white'
                }`}
              >
                Form
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('PREVIEW')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeTab === 'PREVIEW' ? 'bg-white text-[#0B2447]' : 'text-blue-100 hover:text-white'
                }`}
              >
                Student Preview
              </button>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-xl cursor-pointer transition-colors"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Workspace Form */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col justify-between overflow-hidden">
          
          {activeTab === 'STUDIO' ? (
            <div className="flex-1 overflow-y-auto p-6 lg:p-8 bg-slate-100/60">
              <div className="max-w-6xl mx-auto space-y-6">
                
                {/* SECTION 1: TARGET PROGRAM, COURSE & BATCH COHORT */}
                <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <span className="text-xs font-black text-[#0B2447] uppercase tracking-wider flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-blue-100 text-[#0052CC] flex items-center justify-center text-[11px] font-black">1</span>
                      <span>Course & Batch</span>
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      Choose course and batches
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4">
                    {/* Course */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Course <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={selectedCourseId}
                        onChange={(e) => setSelectedCourseId(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0052CC]"
                      >
                        {availableCourses.length === 0 ? (
                          <option value="">Loading courses...</option>
                        ) : (
                          <>
                            <option value="">-- Select Course --</option>
                            {availableCourses.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                      <p className="text-[10px] text-slate-500 mt-1">
                        Code: {selectedCourse?.code || 'CRS' || 'CRS-AiYpan'}
                      </p>
                    </div>

                    {/* Batch Cohort Multi-Select */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Batch <span className="text-rose-500">*</span>
                      </label>

                      {/* Collapsible Batch Cohort Multi-Select Dropdown */}
                      <div className="relative">
                        <button
                          type="button"
                          disabled={loadingBatches || !selectedCourseId}
                          onClick={() => setBatchDropdownOpen((v) => !v)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 flex items-center justify-between focus:outline-none focus:border-[#0052CC] disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <span className="truncate">
                            {!selectedCourseId
                              ? '-- Select Course First --'
                              : loadingBatches
                              ? 'Loading active cohorts...'
                              : selectedBatchIds.length === 0
                              ? '-- Select Batch Cohort(s) --'
                              : selectedBatchSummary}
                          </span>
                          <span className="text-slate-400 text-[10px] ml-2">{batchDropdownOpen ? '▲' : '▼'}</span>
                        </button>

                        {batchDropdownOpen && selectedCourseId && !loadingBatches && (
                          <div className="mt-1.5 max-h-44 overflow-y-auto p-2 bg-white border border-slate-200 rounded-xl shadow-lg space-y-1.5 z-20">
                            {realBatches.map((b) => {
                              const isChecked = selectedBatchIds.includes(b.id);
                              return (
                                <label
                                  key={b.id}
                                  className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer transition ${
                                    isChecked
                                      ? 'bg-blue-50/80 border-[#0052CC] text-blue-950 font-bold'
                                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => toggleBatch(b.id)}
                                      className="w-3.5 h-3.5 text-[#0052CC] rounded cursor-pointer"
                                    />
                                    <span className="truncate">{b.name}</span>
                                  </div>
                                  {b.batchTiming && (
                                    <span className="text-[10px] font-mono text-slate-500 shrink-0">{b.batchTiming}</span>
                                  )}
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <p className="text-[10px] text-indigo-700 font-semibold mt-1">
                        {realBatches.length > 0
                          ? `Enrolled learners across all ${selectedBatchIds.length} selected cohort(s) will receive this assignment instantly.`
                          : 'Please ensure at least one batch cohort is created before publishing assignments.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* SECTION 2: ASSIGNMENT DETAILS */}

                {/* SECTION 3: ASSIGNMENT TITLE, MODULE & DETAILED INSTRUCTIONS */}
                <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <span className="text-xs font-black text-[#0B2447] uppercase tracking-wider flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-blue-100 text-[#0052CC] flex items-center justify-center text-[11px] font-black">3</span>
                      <span>Assignment Details</span>
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      Title, module & instructions
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Assignment Title <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={`e.g. ${selectedSubject?.code || 'FR-101'} ${lsrwSkill} Assignment: Salutations & Phonetic Accents`}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0052CC]"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Module <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={moduleName}
                        onChange={(e) => setModuleName(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#0052CC]"
                        required
                      >
                        {courseSessions.length === 0 ? (
                          <option value="Session 1">Session 1</option>
                        ) : (
                          courseSessions.map((s) => {
                            const label = `Session ${s.sessionNumber}: ${s.sessionTitle}`;
                            return (
                              <option key={s.id} value={label}>
                                {label}
                              </option>
                            );
                          })
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Instructions <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      rows={4}
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder={`Provide full instructions for students in ${selectedBatchSummary}. Mention expected length, vocabulary guidelines, formatting rules, and whether handwriting or audio recording is mandatory...`}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0052CC]"
                      required
                    />
                  </div>

                  {/* Clean Google-Forms Style Questions Builder */}
                  <div className="space-y-3 pt-3 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
                        Questions ({writtenQuestions.length})
                      </label>
                      <button
                        type="button"
                        onClick={() => setWrittenQuestions((prev) => [...prev, ''])}
                        className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0052CC] text-xs font-bold cursor-pointer transition"
                      >
                        + Add Another Question
                      </button>
                    </div>
                    {writtenQuestions.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => setWrittenQuestions([''])}
                        className="w-full py-4 rounded-2xl border-2 border-dashed border-slate-300 text-xs font-bold text-slate-500 hover:border-[#0052CC] hover:text-[#0052CC] hover:bg-blue-50/30 cursor-pointer transition"
                      >
                        + Click to Add Question 1
                      </button>
                    ) : (
                      <div className="space-y-3">
                        {writtenQuestions.map((q, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-extrabold text-[#0B2447]">
                                Question {idx + 1}
                              </span>
                              <div className="flex items-center gap-2">
                                <select
                                  value={answerMode}
                                  onChange={(e) => setAnswerMode(e.target.value as any)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC] cursor-pointer"
                                >
                                  <option value="TYPED">Answer: Typed Answer</option>
                                  <option value="FILE_UPLOAD">Answer: File Upload</option>
                                  <option value="AUDIO_RECORDING">Answer: Audio Upload</option>
                                  <option value="SPEAKING">Answer: Live Speaking</option>
                                </select>
                                <label className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-600 cursor-pointer transition">
                                  Attach File
                                  <input
                                    type="file"
                                    accept=".pdf,.docx,.mp3,.m4a,.wav,.png,.jpg"
                                    className="hidden"
                                    onChange={(e) => {
                                      const fName = e.target.files?.[0]?.name;
                                      if (fName) {
                                        const next = [...writtenQuestions];
                                        next[idx] = `${next[idx]} [${fName}]`.trim();
                                        setWrittenQuestions(next);
                                      }
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setWrittenQuestions((prev) => prev.filter((_, i) => i !== idx))}
                                  className="px-2 py-1 rounded-lg text-rose-500 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-[11px] font-bold text-slate-500">
                                Question Prompt
                              </label>
                              <textarea
                                rows={3}
                                value={q}
                                onChange={(e) => {
                                  const next = [...writtenQuestions];
                                  next[idx] = e.target.value;
                                  setWrittenQuestions(next);
                                }}
                                placeholder={`Type question ${idx + 1} prompt, instructions, or passage here...`}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 leading-relaxed focus:outline-none focus:border-[#0052CC] focus:ring-2 focus:ring-blue-100 resize-y"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* SECTION 4: QUESTIONS BUILDER */}
                <div className="space-y-4">

                  {/* Written & MCQ Questions Builder */}
                  <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#0B2447] uppercase tracking-wider">
                        Questions (Written / MCQ)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const csv = [
                              'type,question,option_a,option_b,option_c,option_d,correct_answer',
                              'MCQ,"What does Bonjour mean?","Hello / Good morning","Good night","Goodbye","Thank you",A',
                              'MCQ,"Which is a vowel?","B","E","K","T",B',
                              'WRITTEN,"Write 3 sentences introducing yourself.",,,,,',
                            ].join('\n');
                            const blob = new Blob([csv], { type: 'text/csv' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = 'assignment_questions_template.csv';
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          ↓ Sample CSV
                        </button>
                        <label className="px-2.5 py-1 rounded-lg bg-[#0052CC] hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer">
                          ↑ Bulk Upload CSV
                          <input
                            type="file"
                            accept=".csv"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                const text = String(reader.result || '');
                                const lines = text.split(/\r?\n/).slice(1).filter((l) => l.trim());
                                const newWritten: string[] = [];
                                const newMcq: { question: string; options: string[]; correctIdx: number }[] = [];
                                lines.forEach((line) => {
                                  const cols = line.match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g)?.map((c) => c.replace(/^"|"$/g, '').trim()) || line.split(',').map((c) => c.trim());
                                  const qType = (cols[0] || '').toUpperCase();
                                  const qText = cols[1] || '';
                                  if (!qText) return;
                                  if (qType === 'MCQ') {
                                    const ansMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
                                    const ansKey = (cols[6] || 'A').toUpperCase();
                                    newMcq.push({
                                      question: qText,
                                      options: [cols[2] || '', cols[3] || '', cols[4] || '', cols[5] || ''],
                                      correctIdx: ansMap[ansKey] ?? 0,
                                    });
                                  } else {
                                    newWritten.push(qText);
                                  }
                                });
                                if (newWritten.length) setWrittenQuestions((p) => [...p, ...newWritten]);
                                if (newMcq.length) setMcqQuestions((p) => [...p, ...newMcq]);
                              };
                              reader.readAsText(file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {/* Add Written Question */}
                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold text-slate-600">Add Written Question</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newWrittenQ}
                          onChange={(e) => setNewWrittenQ(e.target.value)}
                          placeholder="Type a question for students to answer..."
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#0052CC]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newWrittenQ.trim()) return;
                            setWrittenQuestions((prev) => [...prev, newWrittenQ.trim()]);
                            setNewWrittenQ('');
                          }}
                          className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer shrink-0"
                        >
                          + Add
                        </button>
                      </div>
                      {writtenQuestions.map((q, idx) => (
                        <div key={idx} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs">
                          <span className="truncate">{idx + 1}. {q}</span>
                          <button
                            type="button"
                            onClick={() => setWrittenQuestions((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-rose-500 font-bold ml-2 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Add MCQ Question */}
                    <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3.5 mt-3">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
                          Add MCQ Question ({mcqQuestions.length} added)
                        </label>
                        <span className="text-[11px] font-semibold text-slate-500">
                          Multiple Choice
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-slate-600">
                          Question Prompt
                        </label>
                        <textarea
                          rows={2}
                          value={newMcqQ}
                          onChange={(e) => setNewMcqQ(e.target.value)}
                          placeholder="Type the multiple choice question here..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-[#0052CC] focus:ring-2 focus:ring-blue-100 resize-y"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-slate-600">
                          Answer Options
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {newMcqOpts.map((opt, idx) => {
                            const letter = String.fromCharCode(65 + idx);
                            const isCorrect = newMcqCorrect === idx;
                            return (
                              <div
                                key={idx}
                                className={`flex items-center gap-2 px-3 py-2 rounded-xl border bg-white transition ${
                                  isCorrect
                                    ? 'border-emerald-400 ring-2 ring-emerald-100'
                                    : 'border-slate-200 focus-within:border-[#0052CC]'
                                }`}
                              >
                                <span
                                  className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                                    isCorrect
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {letter}
                                </span>
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => {
                                    const next = [...newMcqOpts];
                                    next[idx] = e.target.value;
                                    setNewMcqOpts(next);
                                  }}
                                  placeholder={`Option ${letter}...`}
                                  className="w-full text-xs font-medium text-slate-900 bg-transparent focus:outline-none"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-600">
                            Correct Answer:
                          </span>
                          <select
                            value={newMcqCorrect}
                            onChange={(e) => setNewMcqCorrect(Number(e.target.value))}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC] cursor-pointer"
                          >
                            <option value={0}>Option A</option>
                            <option value={1}>Option B</option>
                            <option value={2}>Option C</option>
                            <option value={3}>Option D</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (!newMcqQ.trim()) return;
                            setMcqQuestions((prev) => [
                              ...prev,
                              { question: newMcqQ.trim(), options: [...newMcqOpts], correctIdx: newMcqCorrect },
                            ]);
                            setNewMcqQ('');
                            setNewMcqOpts(['', '', '', '']);
                          }}
                          className="px-4 py-2 rounded-xl bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold cursor-pointer transition shadow-xs"
                        >
                          + Add MCQ Question
                        </button>
                      </div>

                      {mcqQuestions.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-200/70">
                          {mcqQuestions.map((m, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-extrabold text-[#0052CC] mr-2">
                                  MCQ {idx + 1}
                                </span>
                                <span className="font-medium text-slate-800 truncate">
                                  {m.question}
                                </span>
                                <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                  Ans: {String.fromCharCode(65 + m.correctIdx)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setMcqQuestions((prev) => prev.filter((_, i) => i !== idx))}
                                className="px-2 py-1 rounded-lg text-rose-500 hover:bg-rose-50 text-xs font-bold cursor-pointer shrink-0"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Due Date & Deadline Time (Inside same card) */}
                  <div className="pt-3 border-t border-slate-200/70">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Due Date <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="date"
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Deadline Time <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="time"
                          value={dueTime}
                          onChange={(e) => setDueTime(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900"
                          required
                        />
                      </div>
                    </div>
                  </div>

                </div>

              </div>
            </div>
          ) : (
            /* PREVIEW TAB: Exact Student View Mockup */
            <div className="flex-1 overflow-y-auto p-6 lg:p-8 bg-slate-50">
              <div className="max-w-4xl mx-auto space-y-5">
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center gap-2">
                  <Info className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>
                    <strong>Student Portal Simulation:</strong> This is exactly how students enrolled in <strong>{selectedBatchSummary}</strong> will see this assignment.
                  </span>
                </div>

                {/* Assignment Student Card */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-6 border-b border-slate-100 bg-gradient-to-r from-slate-900 to-[#0B2447] text-white">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-black bg-blue-500 text-white uppercase">
                        {lsrwSkill} ASSIGNMENT
                      </span>
                      <span className="text-xs text-blue-200 font-medium">
                        {selectedSubject?.code || 'FR-101'} • {selectedCourse?.name || 'Course Track'}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-white">
                      {title || 'French A1 Salutations & Accent Marks Handwriting Drill'}
                    </h3>
                    <p className="text-xs text-slate-300 mt-1">
                      Target Batch: {selectedBatchSummary} • Max Score: {maxScore} Marks
                    </p>
                  </div>

                  <div className="p-6 space-y-5">
                    <div>
                      <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        Instructions from Academic Manager / Tutor:
                      </h4>
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                        {instructions || 'Complete the exercises on accent marks and upload your response as a PDF document.'}
                      </div>
                    </div>

                    {/* Attached Audio or Document Player */}
                    {attachedFile && (
                      <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2">
                        <span className="text-xs font-bold text-amber-950 flex items-center gap-2">
                          {lsrwSkill === 'LISTENING' ? <Volume2 className="w-4 h-4 text-amber-800" /> : <FileText className="w-4 h-4 text-amber-800" />}
                          <span>{lsrwSkill === 'LISTENING' ? 'Audio Resource for Students (Listen & Answer)' : 'Attached Reference Template File'}</span>
                        </span>
                        
                        <div className="p-3 bg-white rounded-lg border border-amber-200 flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            {lsrwSkill === 'LISTENING' ? (
                              <div className="w-8 h-8 rounded-full bg-blue-100 text-[#0052CC] flex items-center justify-center font-bold">
                                ▶
                              </div>
                            ) : (
                              <FileCheck2 className="w-5 h-5 text-emerald-600" />
                            )}
                            <div>
                              <p className="text-xs font-bold text-slate-900">{attachedFile.name}</p>
                              <p className="text-[10px] text-slate-500">{attachedFile.size} • Ready for download / playback</p>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-[#0052CC] underline cursor-pointer">
                            Download File
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Student Questions & Answer Preview (Dynamic based on Form) */}
                    {writtenQuestions.length > 0 && (
                      <div className="space-y-3">
                        <h4 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
                          Questions ({writtenQuestions.length})
                        </h4>
                        {writtenQuestions.map((q, idx) => (
                          <div key={idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-bold text-slate-900 leading-relaxed">
                                <span className="text-[#0052CC] mr-1.5">Q{idx + 1}.</span>
                                {q || `Question ${idx + 1} prompt...`}
                              </p>
                              <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-600 shrink-0">
                                {answerMode === 'TYPED'
                                  ? 'Typed Answer'
                                  : answerMode === 'FILE_UPLOAD'
                                  ? 'File Upload'
                                  : answerMode === 'AUDIO_RECORDING'
                                  ? 'Audio Upload'
                                  : 'Live Speaking'}
                              </span>
                            </div>

                            {answerMode === 'TYPED' && (
                              <textarea
                                rows={2}
                                disabled
                                placeholder="Student will type their answer here..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-400 resize-none cursor-not-allowed"
                              />
                            )}
                            {answerMode === 'FILE_UPLOAD' && (
                              <div className="p-3 border border-dashed border-slate-300 rounded-xl bg-white text-center text-[11px] font-semibold text-slate-500">
                                Student File Upload Area (.PDF, .DOCX, .JPG)
                              </div>
                            )}
                            {answerMode === 'AUDIO_RECORDING' && (
                              <div className="p-3 border border-dashed border-blue-200 rounded-xl bg-blue-50/40 text-center text-[11px] font-semibold text-[#0052CC]">
                                Student Audio Record / Upload (.MP3, .WAV)
                              </div>
                            )}
                            {answerMode === 'SPEAKING' && (
                              <div className="p-3 border border-dashed border-emerald-200 rounded-xl bg-emerald-50/40 text-center text-[11px] font-semibold text-emerald-700">
                                Live Speaking & Pronunciation Assessment
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Student MCQ Preview */}
                    {(mcqQuestions.length > 0 || newMcqQ.trim().length > 0) && (
                      <div className="space-y-3">
                        <h4 className="text-xs font-extrabold text-[#0B2447] uppercase tracking-wider">
                          Multiple Choice Questions ({mcqQuestions.length + (newMcqQ.trim() ? 1 : 0)})
                        </h4>
                        {[
                          ...mcqQuestions,
                          ...(newMcqQ.trim()
                            ? [{ question: newMcqQ.trim(), options: newMcqOpts, correctIdx: newMcqCorrect }]
                            : []),
                        ].map((m, idx) => (
                          <div key={idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                            <p className="text-xs font-bold text-slate-900">
                              <span className="text-[#0052CC] mr-1.5">MCQ {idx + 1}.</span>
                              {m.question}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {m.options.map((opt, oIdx) => (
                                <div
                                  key={oIdx}
                                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-700"
                                >
                                  <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center text-[10px] font-bold shrink-0">
                                    {String.fromCharCode(65 + oIdx)}
                                  </span>
                                  <span className="truncate">{opt || `Option ${String.fromCharCode(65 + oIdx)}`}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Fallback Submission Box when no questions added yet */}
                    {writtenQuestions.length === 0 && mcqQuestions.length === 0 && !newMcqQ.trim() && (
                      <div className="p-5 border-2 border-dashed border-slate-300 rounded-2xl bg-slate-50/70 text-center space-y-2">
                        <div className="w-10 h-10 mx-auto rounded-full bg-blue-100 text-[#0052CC] flex items-center justify-center">
                          <Upload className="w-5 h-5" />
                        </div>
                        <p className="text-xs font-bold text-slate-800">Student Submission Area</p>
                        <p className="text-[11px] text-slate-500">
                          Answer Mode: {answerMode === 'TYPED' ? 'Typed Answer' : answerMode === 'FILE_UPLOAD' ? 'File Upload' : answerMode === 'AUDIO_RECORDING' ? 'Audio Upload' : 'Live Speaking'}
                        </p>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-3">
                      <span className="flex items-center gap-1 font-semibold text-rose-600">
                        <Clock className="w-3.5 h-3.5" />
                        Due Date: {dueDate} at {dueTime}
                      </span>
                      <span className="font-bold text-slate-700">
                        Max Score: {maxScore} Marks
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Action Footer Bar */}
          <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center justify-between shrink-0 shadow-lg">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 font-medium">Publishing to:</span>
              <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-900 border border-indigo-200 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-700" />
                <span>{selectedBatchSummary}</span>
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                className="px-6 py-2.5 bg-gradient-to-r from-[#0052CC] to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-2 cursor-pointer active:scale-95"
              >
                <Send className="w-4 h-4" />
                <span>Publish Assignment to Students</span>
              </button>
            </div>
          </div>

        </form>
      </div>
    </div>
  );
}
