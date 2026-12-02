"use client";

import React, { useState, useEffect, useMemo } from 'react';
import {
  ClipboardList,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  X,
  Send,
} from 'lucide-react';
import { useTutor } from '@/context/TutorContext';
import { useToast } from '@/context/ToastContext';
import { fastFetch } from '@/lib/fastCache';

interface AssignmentRow {
  id: string;
  title: string;
  courseName: string;
  batchName: string;
  lsrwSkill: string;
  dueDate?: string;
  maxScore: number;
  approvalStatus?: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  instructions?: string;
  submissions?: any[];
  createdAt?: string;
}

export default function TutorAssignmentsPage() {
  const { currentFaculty, myAllocations } = useTutor();
  const { showSuccess } = useToast();

  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [dbCourses, setDbCourses] = useState<any[]>([]);
  const [dbBatches, setDbBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'>('ALL');

  // Create Assignment Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [batchDropdownOpen, setBatchDropdownOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [title, setTitle] = useState('');
  const [courseName, setCourseName] = useState('');
  const [selectedBatches, setSelectedBatches] = useState<string[]>([]);
  const [lsrwSkill, setLsrwSkill] = useState<'LISTENING' | 'SPEAKING' | 'READING' | 'WRITING'>('WRITING');
  const [moduleTag, setModuleTag] = useState('Module 1: Foundations & Phonetics');
  const [dueDate, setDueDate] = useState('');
  const [deadlineTime, setDeadlineTime] = useState('11:59 PM');
  const [maxScore, setMaxScore] = useState(50);
  const [instructions, setInstructions] = useState('');
  const [answerMode, setAnswerMode] = useState<'TYPED' | 'FILE_UPLOAD' | 'AUDIO_RECORDING' | 'SPEAKING'>('TYPED');
  const [questions, setQuestions] = useState<{ text: string; fileName?: string }[]>([{ text: '' }]);
  const [attachedFileName, setAttachedFileName] = useState('');
  const [permittedFormats, setPermittedFormats] = useState<string[]>(['.pdf', '.mp3', '.jpg']);

  const fetchAssignments = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/portals/assignments');
      const json = await res.json();
      if (json?.status === 'success' && Array.isArray(json.data)) {
        setAssignments(json.data);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignments();
    fastFetch('/api/portals/courses', (j) => {
      if (j?.data && Array.isArray(j.data)) setDbCourses(j.data);
    });
    fastFetch('/api/portals/batches', (j) => {
      if (j?.data && Array.isArray(j.data)) setDbBatches(j.data);
    });
  }, []);

  const courseDropdownOptions = useMemo(() => {
    const names = new Set<string>();
    dbCourses.forEach((c: any) => c?.name && names.add(c.name));
    myAllocations.forEach((a: any) => a?.courseName && names.add(a.courseName));
    return Array.from(names);
  }, [dbCourses, myAllocations]);

  const batchDropdownOptions = useMemo(() => {
    const names = new Set<string>();
    dbBatches.forEach((b: any) => b?.name && names.add(b.name));
    myAllocations.forEach((a: any) => a?.batchName && names.add(a.batchName));
    return Array.from(names);
  }, [dbBatches, myAllocations]);

  useEffect(() => {
    if (myAllocations.length > 0 && selectedBatches.length === 0) {
      setSelectedBatches([myAllocations[0].batchName || 'Morning Batch']);
    }
  }, [myAllocations, selectedBatches.length]);

  const filteredAssignments = useMemo(() => {
    return assignments.filter((a) => {
      const st = a.approvalStatus || 'APPROVED';
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (a.title || '').toLowerCase().includes(q) ||
          (a.courseName || '').toLowerCase().includes(q) ||
          (a.batchName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [assignments, statusFilter, searchQuery]);

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/portals/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          courseName: courseName || 'Sample Course',
          batchName: selectedBatches.join(', ') || 'Morning Batch',
          lsrwSkill,
          moduleName: moduleTag,
          dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
          deadlineTime,
          maxScore: Number(maxScore) || 50,
          instructions: instructions.trim(),
          attachedFile: attachedFileName ? { fileName: attachedFileName } : undefined,
          permittedFormats,
          assignedTutorName: currentFaculty?.name || 'Faculty',
          approvalStatus: 'PENDING_APPROVAL',
        }),
      });
      const json = await res.json();
      if (json?.status === 'success') {
        showSuccess('Assignment created & sent to Super Admin for approval');
        setTitle('');
        setInstructions('');
        setShowCreateModal(false);
        fetchAssignments();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="-m-4 sm:-m-6 min-h-[calc(100dvh-4rem)] bg-[#F7F6FB] text-slate-900 px-3.5 py-4 pb-24 sm:p-6 lg:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Assignments
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Create assignments — visible to students after Super Admin approval
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="self-start sm:self-auto px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition"
          >
            <Plus className="w-4 h-4" />
            <span>Create Assignment</span>
          </button>
        </div>

        {/* Search & Status Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, course, or batch..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200/80 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {(['ALL', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Clean Table View */}
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Assignment</th>
                  <th className="py-3.5 px-4">Course & Batch</th>
                  <th className="py-3.5 px-4">Skill</th>
                  <th className="py-3.5 px-4">Due Date</th>
                  <th className="py-3.5 px-4">Marks</th>
                  <th className="py-3.5 px-4">Approval Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400 font-medium">
                      Loading assignments...
                    </td>
                  </tr>
                ) : filteredAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400 font-medium">
                      No assignments yet. Click &quot;Create Assignment&quot; to add one.
                    </td>
                  </tr>
                ) : (
                  filteredAssignments.map((a) => {
                    const st = a.approvalStatus || 'APPROVED';
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{a.title}</div>
                          {a.instructions && (
                            <div className="text-[11px] text-slate-400 truncate max-w-xs">{a.instructions}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">{a.courseName}</div>
                          <div className="text-[11px] text-slate-400">{a.batchName}</div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-slate-600">{a.lsrwSkill}</td>
                        <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">{a.dueDate || '—'}</td>
                        <td className="py-3.5 px-4 font-bold text-slate-800">{a.maxScore}</td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {st === 'APPROVED' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">
                              <CheckCircle2 className="w-3 h-3" />
                              APPROVED
                            </span>
                          ) : st === 'REJECTED' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold">
                              <XCircle className="w-3 h-3" />
                              REJECTED
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                              <Clock className="w-3 h-3" />
                              PENDING APPROVAL
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right-Side Slide-Over Drawer (Exact Academic Manager #0052CC Theme) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setShowCreateModal(false)}
          />
          <div className="relative z-10 w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col justify-between overflow-y-auto">
            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0052CC] flex items-center justify-center shrink-0">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-[#0B2447]">Create New Assignment</h2>
                    <p className="text-[11px] text-slate-500">Submitted to Super Admin for approval before student release</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form id="create-assignment-form" onSubmit={handleCreateAssignment} className="space-y-6 text-xs">
                {/* STEP 1: Target Language, Course & Batch Cohort */}
                <div className="space-y-3 p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#0052CC] text-white text-[11px] font-black flex items-center justify-center shrink-0">1</span>
                    <div>
                      <h3 className="text-xs font-extrabold text-[#0B2447]">Target Language, Course & Batch Cohort</h3>
                      <p className="text-[11px] text-slate-500">Select which cohort will receive and submit this assignment</p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                      Target Course Curriculum <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#0052CC]"
                    >
                      <option value="">-- Select Course --</option>
                      {courseDropdownOptions.map((cName) => (
                        <option key={cName} value={cName}>{cName}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                      Target Student Batch Cohort <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <button
                        type="button"
                        disabled={!courseName}
                        onClick={() => setBatchDropdownOpen((v) => !v)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 font-semibold flex items-center justify-between focus:outline-none focus:border-[#0052CC] disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <span className="truncate">
                          {!courseName
                            ? '-- Select Course First --'
                            : selectedBatches.length === 0
                            ? '-- Select Batch Cohort(s) --'
                            : selectedBatches.join(', ')}
                        </span>
                        <span className="text-slate-400 text-[10px] ml-2">{batchDropdownOpen ? '▲' : '▼'}</span>
                      </button>

                      {batchDropdownOpen && courseName && (
                        <div className="mt-1.5 max-h-40 overflow-y-auto p-2 bg-white border border-slate-200 rounded-xl shadow-lg space-y-1.5 z-20">
                          {batchDropdownOptions.map((bName) => {
                            const checked = selectedBatches.includes(bName);
                            return (
                              <label
                                key={bName}
                                className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition ${
                                  checked
                                    ? 'bg-blue-50/80 border-[#0052CC] text-blue-950 font-bold'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedBatches((prev) =>
                                      checked ? prev.filter((x) => x !== bName) : [...prev, bName],
                                    )
                                  }
                                  className="w-3.5 h-3.5 text-[#0052CC] rounded cursor-pointer"
                                />
                                <span className="truncate">{bName}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* STEP 2: LSRW Competency & Primary Skill Focus */}
                <div className="space-y-3 p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#0052CC] text-white text-[11px] font-black flex items-center justify-center shrink-0">2</span>
                    <div>
                      <h3 className="text-xs font-extrabold text-[#0B2447]">LSRW Competency & Primary Skill Focus</h3>
                      <p className="text-[11px] text-slate-500">Select primary modality to adapt student upload requirements</p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                      Primary LSRW Skill <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={lsrwSkill}
                      onChange={(e) => setLsrwSkill(e.target.value as any)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#0052CC]"
                    >
                      <option value="LISTENING">Listening (Compréhension)</option>
                      <option value="SPEAKING">Speaking (Production Orale)</option>
                      <option value="READING">Reading (Compréhension Écrite)</option>
                      <option value="WRITING">Writing (Production Écrite)</option>
                    </select>
                  </div>
                </div>

                {/* STEP 3: Task Brief, File Upload & Submission Formats */}
                <div className="space-y-3.5 p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#0052CC] text-white text-[11px] font-black flex items-center justify-center shrink-0">3</span>
                    <div>
                      <h3 className="text-xs font-extrabold text-[#0B2447]">Task Brief & Student Instructions</h3>
                      <p className="text-[11px] text-slate-500">Clear prompt guidelines, worksheet attachment & deadline</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                        Assignment Title <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. FR-101 WRITING Assignment"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#0052CC]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                        Curriculum Module Tag
                      </label>
                      <input
                        type="text"
                        value={moduleTag}
                        onChange={(e) => setModuleTag(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#0052CC]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                      Detailed Student Homework Instructions
                    </label>
                    <textarea
                      rows={3}
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="Provide full instructions, expected length, formatting rules..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-[#0052CC]"
                    />
                  </div>

                  {/* Manual Questions (+ Add Another Question) */}
                  <div className="space-y-2 pt-2 border-t border-slate-200/70">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                        Questions
                      </label>
                      <button
                        type="button"
                        onClick={() => setQuestions((prev) => [...prev, { text: '' }])}
                        className="text-[11px] font-bold text-[#0052CC] hover:underline cursor-pointer"
                      >
                        + Add Another Question
                      </button>
                    </div>
                    <div className="space-y-2">
                      {questions.map((q, idx) => (
                        <div key={idx} className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-400 w-5">{idx + 1}.</span>
                            <input
                              type="text"
                              value={q.text}
                              onChange={(e) => {
                                const next = [...questions];
                                next[idx] = { ...next[idx], text: e.target.value };
                                setQuestions(next);
                              }}
                              placeholder={`Type question ${idx + 1}...`}
                              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#0052CC]"
                            />
                            <label
                              className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-600 cursor-pointer shrink-0"
                              title="Optional file for this question"
                            >
                              {q.fileName ? '✓ File' : '📎'}
                              <input
                                type="file"
                                accept=".pdf,.docx,.mp3,.m4a,.wav,.png,.jpg"
                                className="hidden"
                                onChange={(e) => {
                                  const fName = e.target.files?.[0]?.name || '';
                                  const next = [...questions];
                                  next[idx] = { ...next[idx], fileName: fName };
                                  setQuestions(next);
                                }}
                              />
                            </label>
                            {questions.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                                className="px-2 py-1 text-rose-500 font-bold cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                          </div>
                          {q.fileName && (
                            <p className="text-[10px] text-[#0052CC] font-semibold pl-7 truncate">
                              Attached: {q.fileName}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Answer Format */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1.5">
                      Answer Format <span className="text-rose-500">*</span>
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { id: 'TYPED', label: 'Typed Answer' },
                        { id: 'FILE_UPLOAD', label: 'File Upload' },
                        { id: 'AUDIO_RECORDING', label: 'Audio Upload' },
                        { id: 'SPEAKING', label: 'Live Speaking' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setAnswerMode(m.id as any)}
                          className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                            answerMode === m.id
                              ? 'bg-[#0052CC] text-white border-[#0052CC]'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Teacher Resource / Worksheet Upload */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                      Teacher Resource / Worksheet Attachment
                    </label>
                    <label className="block p-3 rounded-xl border-2 border-dashed border-blue-200 bg-blue-50/40 hover:bg-blue-50 text-center cursor-pointer transition">
                      <input
                        type="file"
                        accept=".pdf,.docx,.mp3,.m4a,.wav,.png,.jpg"
                        className="hidden"
                        onChange={(e) => setAttachedFileName(e.target.files?.[0]?.name || '')}
                      />
                      <span className="font-bold text-[#0052CC]">
                        {attachedFileName ? `Attached: ${attachedFileName}` : 'Click to upload Worksheet / Audio (.pdf, .docx, .mp3)'}
                      </span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                        Submission Deadline <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#0052CC]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                        Deadline Time
                      </label>
                      <input
                        type="text"
                        value={deadlineTime}
                        onChange={(e) => setDeadlineTime(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#0052CC]"
                      />
                    </div>
                  </div>
                </div>
              </form>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2.5 shrink-0">
              <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
                Super Admin approval required
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="create-assignment-form"
                  disabled={isSubmitting || !title.trim()}
                  className="px-5 py-2.5 rounded-xl bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Submitting...' : 'Confirm & Submit'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
