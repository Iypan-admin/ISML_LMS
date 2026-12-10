"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FileText,
  Plus,
  Upload,
  Trash2,
  CheckCircle2,
  Headphones,
  BookOpenCheck,
  PenTool,
  Mic,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  X,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Heading1,
  Heading2,
  Highlighter,
  Lightbulb,
  Image as ImageIcon,
  Video,
  Eye,
  Edit3,
  ExternalLink,
  ArrowUp,
  ArrowDown,
  Copy,
  BookMarked,
  HelpCircle,
  FileAudio,
  Layers,
} from 'lucide-react';
import { useCollege } from '@/context/CollegeContext';
import { fastFetch } from '@/lib/fastCache';

type LsrwSkillType = 'LISTENING' | 'READING' | 'WRITING' | 'SPEAKING';
type SkillType = 'CONCEPT' | LsrwSkillType;

type BlockKind =
  | 'KEY_CONCEPT'
  | 'GRAMMAR'
  | 'VOCABULARY'
  | 'PRACTICE_Q'
  | 'TEXT_NOTE'
  | 'IMAGE'
  | 'VIDEO'
  | 'PDF_AUDIO'
  | LsrwSkillType;

interface SessionBlock {
  localKey: string;
  dbId?: string;
  kind: BlockKind;
  title: string;
  content: string;
  fileName: string;
  fileUrl: string;
  uploading?: boolean;
  videoUrl: string;
  assignmentLink: string;
  speakingPrompt: string;
}

interface CurriculumSessionItem {
  id: string;
  courseId?: string | null;
  tenantId?: string | null;
  cefrLevel: string;
  sessionNumber: number;
  sessionTitle: string;
  skillType: SkillType;
  content?: string | null;
  fileUrl?: string | null;
  assignmentLink?: string | null;
  speakingPrompt?: string | null;
  isActive?: boolean;
  createdAt?: string;
}

interface CourseItem {
  id: string;
  code: string;
  name: string;
  status?: string;
  tenantId?: string | null;
  collegeId?: string | null;
  language?: { name?: string | null; code?: string | null } | null;
}

const LSRW_KINDS: LsrwSkillType[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING'];

const BLOCK_CATALOG: Array<{
  kind: BlockKind;
  label: string;
  category: 'CONCEPT' | 'MEDIA' | 'LSRW';
  icon: React.ComponentType<{ className?: string }>;
  chipClass: string;
  cardClass: string;
  badgeClass: string;
}> = [
  {
    kind: 'KEY_CONCEPT',
    label: 'Key Concept',
    category: 'CONCEPT',
    icon: Lightbulb,
    chipClass: 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100',
    cardClass: 'border-blue-200 bg-blue-50/35',
    badgeClass: 'bg-blue-100 text-blue-800',
  },
  {
    kind: 'GRAMMAR',
    label: 'Grammar / Rule',
    category: 'CONCEPT',
    icon: BookMarked,
    chipClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100',
    cardClass: 'border-indigo-200 bg-indigo-50/35',
    badgeClass: 'bg-indigo-100 text-indigo-800',
  },
  {
    kind: 'VOCABULARY',
    label: 'Vocabulary / Example',
    category: 'CONCEPT',
    icon: Sparkles,
    chipClass: 'bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100',
    cardClass: 'border-teal-200 bg-teal-50/35',
    badgeClass: 'bg-teal-100 text-teal-800',
  },
  {
    kind: 'PRACTICE_Q',
    label: 'Practice Q',
    category: 'CONCEPT',
    icon: HelpCircle,
    chipClass: 'bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100',
    cardClass: 'border-orange-200 bg-orange-50/35',
    badgeClass: 'bg-orange-100 text-orange-800',
  },
  {
    kind: 'TEXT_NOTE',
    label: 'Text Note',
    category: 'CONCEPT',
    icon: FileText,
    chipClass: 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200',
    cardClass: 'border-slate-200 bg-slate-50/60',
    badgeClass: 'bg-slate-200 text-slate-800',
  },
  {
    kind: 'IMAGE',
    label: 'Image',
    category: 'MEDIA',
    icon: ImageIcon,
    chipClass: 'bg-pink-50 text-pink-700 border-pink-200 hover:bg-pink-100',
    cardClass: 'border-pink-200 bg-pink-50/35',
    badgeClass: 'bg-pink-100 text-pink-800',
  },
  {
    kind: 'VIDEO',
    label: 'Video',
    category: 'MEDIA',
    icon: Video,
    chipClass: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
    cardClass: 'border-rose-200 bg-rose-50/35',
    badgeClass: 'bg-rose-100 text-rose-800',
  },
  {
    kind: 'PDF_AUDIO',
    label: 'PDF / Audio',
    category: 'MEDIA',
    icon: FileAudio,
    chipClass: 'bg-cyan-50 text-cyan-700 border-cyan-200 hover:bg-cyan-100',
    cardClass: 'border-cyan-200 bg-cyan-50/35',
    badgeClass: 'bg-cyan-100 text-cyan-800',
  },
  {
    kind: 'LISTENING',
    label: 'Listening',
    category: 'LSRW',
    icon: Headphones,
    chipClass: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100',
    cardClass: 'border-sky-200 bg-sky-50/40',
    badgeClass: 'bg-sky-100 text-sky-800',
  },
  {
    kind: 'READING',
    label: 'Reading',
    category: 'LSRW',
    icon: BookOpenCheck,
    chipClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
    cardClass: 'border-emerald-200 bg-emerald-50/40',
    badgeClass: 'bg-emerald-100 text-emerald-800',
  },
  {
    kind: 'WRITING',
    label: 'Writing',
    category: 'LSRW',
    icon: PenTool,
    chipClass: 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100',
    cardClass: 'border-amber-200 bg-amber-50/40',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
  {
    kind: 'SPEAKING',
    label: 'Speaking',
    category: 'LSRW',
    icon: Mic,
    chipClass: 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100',
    cardClass: 'border-violet-200 bg-violet-50/40',
    badgeClass: 'bg-violet-100 text-violet-800',
  },
];

const CONCEPT_AND_MEDIA_CATALOG = BLOCK_CATALOG.filter((b) => b.category !== 'LSRW');

interface LsrwDraftItem {
  localKey: string;
  dbId?: string;
  content: string;
  fileName: string;
  fileUrl: string;
  uploading?: boolean;
  assignmentLink: string;
  speakingPrompt: string;
}

function emptyLsrwDraft(): LsrwDraftItem {
  return {
    localKey: makeLocalKey(),
    content: '',
    fileName: '',
    fileUrl: '',
    uploading: false,
    assignmentLink: '',
    speakingPrompt: '',
  };
}

function emptyAllLsrwDrafts(): Record<LsrwSkillType, LsrwDraftItem[]> {
  return {
    LISTENING: [emptyLsrwDraft()],
    READING: [emptyLsrwDraft()],
    WRITING: [emptyLsrwDraft()],
    SPEAKING: [emptyLsrwDraft()],
  };
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
}

function isLsrwPopulated(draft: LsrwDraftItem): boolean {
  return Boolean(
    stripHtml(draft.content) ||
      draft.fileUrl.trim() ||
      draft.assignmentLink.trim() ||
      draft.speakingPrompt.trim()
  );
}

const ACCEPTED_MEDIA_DOCS =
  '.mp3,.wav,.m4a,.ogg,.mp4,.webm,.pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp';

function renderSmartFilePreview(url: string, fileName: string, onRemove?: () => void) {
  const lower = `${url} ${fileName}`.toLowerCase();
  const isAudio = /\.(mp3|wav|m4a|ogg)(\?|$)/.test(lower);
  const isImage = /\.(png|jpg|jpeg|webp|gif)(\?|$)/.test(lower);
  const isVideo = /\.(mp4|webm)(\?|$)/.test(lower);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0052CC] hover:underline truncate"
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span className="truncate">{fileName || 'Open / Download'}</span>
        </a>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="px-2 py-0.5 rounded-lg text-[11px] font-bold text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
          >
            Remove
          </button>
        )}
      </div>
      {isAudio && <audio controls src={url} className="w-full h-8" />}
      {isImage && <img src={url} alt={fileName || 'Uploaded image'} className="max-h-36 rounded-lg object-cover" />}
      {isVideo && <video controls src={url} className="max-h-40 rounded-lg w-full" />}
    </div>
  );
}
function getBlockMeta(kind: BlockKind) {
  return BLOCK_CATALOG.find((b) => b.kind === kind) || BLOCK_CATALOG[0];
}

function isLsrwKind(kind: BlockKind): kind is LsrwSkillType {
  return (LSRW_KINDS as string[]).includes(kind);
}

function getCourseLevels(course: CourseItem | null): string[] {
  const hint = `${course?.language?.name || ''} ${course?.language?.code || ''} ${course?.name || ''} ${course?.code || ''}`.toLowerCase();
  if (hint.includes('japanese') || /\bjpn?\b/.test(hint)) {
    return ['N5', 'N4', 'N3', 'N2', 'N1'];
  }
  if (hint.includes('korean') || /\bkor\b/.test(hint)) {
    return ['TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6'];
  }
  if (hint.includes('chinese') || hint.includes('mandarin') || /\b(zho|chn|zh)\b/.test(hint)) {
    return ['HSK 1', 'HSK 2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6'];
  }
  return ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
}

function makeLocalKey(): string {
  return `blk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createBlock(kind: BlockKind): SessionBlock {
  return {
    localKey: makeLocalKey(),
    kind,
    title: '',
    content: '',
    fileName: '',
    fileUrl: '',
    uploading: false,
    videoUrl: '',
    assignmentLink: '',
    speakingPrompt: '',
  };
}

function RichTextEditor({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder: string;
}) {
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || '';
    }
  }, [value]);

  const exec = (cmd: string, arg?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, arg);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  return (
    <div className="rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:border-[#0052CC]">
      <div className="flex items-center gap-0.5 px-2 py-1 bg-slate-50 border-b border-slate-200 flex-wrap">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec('formatBlock', 'H1');
          }}
          className="p-1 rounded text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          title="Heading 1"
        >
          <Heading1 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec('formatBlock', 'H2');
          }}
          className="p-1 rounded text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          title="Heading 2"
        >
          <Heading2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec('bold');
          }}
          className="p-1 rounded text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          title="Bold"
        >
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec('italic');
          }}
          className="p-1 rounded text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          title="Italic"
        >
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec('underline');
          }}
          className="p-1 rounded text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          title="Underline"
        >
          <Underline className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec('hiliteColor', '#FEF08A');
          }}
          className="p-1 rounded text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          title="Highlight"
        >
          <Highlighter className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec('insertUnorderedList');
          }}
          className="p-1 rounded text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          title="Bullet List"
        >
          <List className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec('insertOrderedList');
          }}
          className="p-1 rounded text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          title="Numbered List"
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </button>
      </div>
      <div
        ref={editorRef}
        contentEditable
        onInput={(e) => onChange((e.target as HTMLDivElement).innerHTML)}
        data-placeholder={placeholder}
        className="min-h-[72px] max-h-[220px] overflow-y-auto px-3 py-2 text-xs text-slate-800 focus:outline-none [&_h1]:text-base [&_h1]:font-black [&_h2]:text-sm [&_h2]:font-extrabold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
      />
    </div>
  );
}

export default function AcademicManagerCurriculumPage() {
  const { selectedCollegeId, isOverall } = useCollege();
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [sessions, setSessions] = useState<CurriculumSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  const [selectedLevel, setSelectedLevel] = useState<string>('');
  const [activeSessionNumber, setActiveSessionNumber] = useState<number>(1);
  const [sessionTitle, setSessionTitle] = useState<string>('');
  const [blocks, setBlocks] = useState<SessionBlock[]>([]);
  const [lsrwDrafts, setLsrwDrafts] = useState<Record<LsrwSkillType, LsrwDraftItem[]>>(emptyAllLsrwDrafts);
  const [conceptDbId, setConceptDbId] = useState<string | undefined>(undefined);
  const [deletedLsrwIds, setDeletedLsrwIds] = useState<string[]>([]);
  const [previewMode, setPreviewMode] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedToast, setSavedToast] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState<string>('');
  const [extraSessionNumbers, setExtraSessionNumbers] = useState<number[]>([]);
  const hydratedRef = useRef<boolean>(false);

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
  }, [selectedCourseId]);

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

  const courseLevels = useMemo(() => getCourseLevels(activeCourse), [activeCourse]);

  useEffect(() => {
    setSelectedLevel('');
    setActiveSessionNumber(1);
  }, [activeCourse?.id]);

  const fetchSessions = useCallback(async (courseId: string) => {
    setSessionsLoading(true);
    try {
      const res = await fetch(`/api/portals/curriculum-sessions?courseId=${encodeURIComponent(courseId)}`);
      const json = await res.json();
      if (res.ok && json?.status === 'success' && Array.isArray(json.data)) {
        setSessions(json.data);
      } else {
        setSessions([]);
      }
    } catch {
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeCourse?.id) {
      fetchSessions(activeCourse.id);
    }
  }, [activeCourse?.id, fetchSessions]);

  const levelSessions = useMemo(
    () => sessions.filter((s) => s.cefrLevel === selectedLevel),
    [sessions, selectedLevel]
  );

  const draftStorageKey = activeCourse?.id
    ? `isml_curriculum_draft_${activeCourse.id}_${selectedLevel}`
    : '';

  const sessionNumbers = useMemo(() => {
    const set = new Set<number>(levelSessions.map((s) => s.sessionNumber));
    set.add(1);
    set.add(activeSessionNumber);
    for (const n of extraSessionNumbers) set.add(n);
    if (draftStorageKey) {
      try {
        const raw = localStorage.getItem(draftStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          for (const k of Object.keys(parsed || {})) {
            const n = Number(k);
            if (!Number.isNaN(n) && n > 0) set.add(n);
          }
        }
      } catch {}
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [levelSessions, activeSessionNumber, extraSessionNumbers, draftStorageKey]);

  // Hydrate blocks for active (level, sessionNumber) — prefer localStorage draft if present
  useEffect(() => {
    hydratedRef.current = false;
    const items = levelSessions.filter((s) => s.sessionNumber === activeSessionNumber);
    const nextBlocks: SessionBlock[] = [];
    const nextLsrw: Record<LsrwSkillType, LsrwDraftItem[]> = {
      LISTENING: [],
      READING: [],
      WRITING: [],
      SPEAKING: [],
    };
    let title = '';
    let foundConceptId: string | undefined;

    for (const item of items) {
      if (!title && item.sessionTitle) title = item.sessionTitle;
      if (item.skillType === 'CONCEPT') {
        foundConceptId = item.id;
        if (item.content) {
          try {
            const parsed = JSON.parse(item.content);
            if (Array.isArray(parsed?.blocks)) {
              for (const b of parsed.blocks) {
                nextBlocks.push({
                  localKey: b.localKey || makeLocalKey(),
                  kind: b.kind || 'KEY_CONCEPT',
                  title: b.title || '',
                  content: b.content || '',
                  fileName: b.fileName || '',
                  fileUrl: b.fileUrl || '',
                  videoUrl: b.videoUrl || '',
                  assignmentLink: b.assignmentLink || '',
                  speakingPrompt: b.speakingPrompt || '',
                });
              }
              continue;
            }
          } catch {}
          nextBlocks.push({
            ...createBlock('KEY_CONCEPT'),
            content: item.content,
            fileUrl: item.fileUrl || '',
            fileName: item.fileUrl ? item.fileUrl.split('/').pop() || 'Attached file' : '',
          });
        }
      } else {
        nextLsrw[item.skillType].push({
          localKey: item.id,
          dbId: item.id,
          content: item.content || '',
          fileUrl: item.fileUrl || '',
          fileName: item.fileUrl ? item.fileUrl.split('/').pop() || 'Attached file' : '',
          uploading: false,
          assignmentLink: item.assignmentLink || '',
          speakingPrompt: item.speakingPrompt || '',
        });
      }
    }

    for (const sk of LSRW_KINDS) {
      if (nextLsrw[sk].length === 0) {
        nextLsrw[sk].push(emptyLsrwDraft());
      }
    }

    let restoredFromDraft = false;
    if (draftStorageKey) {
      try {
        const raw = localStorage.getItem(draftStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          const draft = parsed?.[String(activeSessionNumber)];
          if (draft) {
            setSessionTitle(draft.sessionTitle ?? title);
            setBlocks(Array.isArray(draft.blocks) ? draft.blocks : nextBlocks);
            setLsrwDrafts(draft.lsrwDrafts || nextLsrw);
            restoredFromDraft = true;
          }
        }
      } catch {}
    }

    if (!restoredFromDraft) {
      setSessionTitle(title);
      setBlocks(nextBlocks);
      setLsrwDrafts(nextLsrw);
    }

    setConceptDbId(foundConceptId);
    setDeletedLsrwIds([]);
    setErrorMsg('');
    hydratedRef.current = true;
  }, [levelSessions, activeSessionNumber, draftStorageKey]);

  // Auto-save drafts to localStorage
  useEffect(() => {
    if (!hydratedRef.current || !draftStorageKey) return;
    try {
      const raw = localStorage.getItem(draftStorageKey);
      const existing = raw ? JSON.parse(raw) : {};
      existing[String(activeSessionNumber)] = {
        sessionTitle,
        blocks,
        lsrwDrafts,
      };
      localStorage.setItem(draftStorageKey, JSON.stringify(existing));
      setDraftSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch {}
  }, [draftStorageKey, activeSessionNumber, sessionTitle, blocks, lsrwDrafts]);

  const addBlock = (kind: BlockKind) => {
    setBlocks((prev) => [...prev, createBlock(kind)]);
  };

  const updateBlock = (localKey: string, patch: Partial<SessionBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.localKey === localKey ? { ...b, ...patch } : b)));
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    setBlocks((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const duplicateBlock = (index: number) => {
    setBlocks((prev) => {
      const orig = prev[index];
      const copy: SessionBlock = { ...orig, localKey: makeLocalKey(), dbId: undefined };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const deleteBlock = (localKey: string) => {
    setBlocks((prev) => {
      const target = prev.find((b) => b.localKey === localKey);
      if (target?.dbId && isLsrwKind(target.kind)) {
        setDeletedLsrwIds((d) => [...d, target.dbId!]);
      }
      return prev.filter((b) => b.localKey !== localKey);
    });
  };

  const handleFileUpload = async (localKey: string, file: File) => {
    if (!activeCourse) return;
    updateBlock(localKey, { fileName: file.name, uploading: true });
    setErrorMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('courseId', activeCourse.id || 'general');
      const res = await fetch('/api/portals/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (res.ok && json.url) {
        updateBlock(localKey, { fileName: file.name, fileUrl: json.url, uploading: false });
      } else {
        updateBlock(localKey, { fileName: '', fileUrl: '', uploading: false });
        setErrorMsg(`Failed to upload ${file.name}.`);
      }
    } catch {
      updateBlock(localKey, { fileName: '', fileUrl: '', uploading: false });
      setErrorMsg(`Network error uploading ${file.name}.`);
    }
  };

  const updateLsrwItem = (skill: LsrwSkillType, localKey: string, patch: Partial<LsrwDraftItem>) => {
    setLsrwDrafts((prev) => ({
      ...prev,
      [skill]: prev[skill].map((item) => (item.localKey === localKey ? { ...item, ...patch } : item)),
    }));
  };

  const addLsrwItem = (skill: LsrwSkillType) => {
    setLsrwDrafts((prev) => ({
      ...prev,
      [skill]: [...prev[skill], emptyLsrwDraft()],
    }));
  };

  const removeLsrwItem = (skill: LsrwSkillType, localKey: string) => {
    setLsrwDrafts((prev) => {
      const target = prev[skill].find((i) => i.localKey === localKey);
      if (target?.dbId) {
        setDeletedLsrwIds((d) => [...d, target.dbId!]);
      }
      const remaining = prev[skill].filter((i) => i.localKey !== localKey);
      return {
        ...prev,
        [skill]: remaining.length > 0 ? remaining : [emptyLsrwDraft()],
      };
    });
  };

  const handleLsrwFileUpload = async (skill: LsrwSkillType, localKey: string, file: File) => {
    if (!activeCourse) return;
    updateLsrwItem(skill, localKey, { fileName: file.name, uploading: true });
    setErrorMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('courseId', activeCourse.id || 'general');
      const res = await fetch('/api/portals/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (res.ok && json.url) {
        updateLsrwItem(skill, localKey, { fileName: file.name, fileUrl: json.url, uploading: false });
      } else {
        updateLsrwItem(skill, localKey, { fileName: '', fileUrl: '', uploading: false });
        setErrorMsg(`Failed to upload ${file.name}.`);
      }
    } catch {
      updateLsrwItem(skill, localKey, { fileName: '', fileUrl: '', uploading: false });
      setErrorMsg(`Network error uploading ${file.name}.`);
    }
  };

  const saveCurrentSession = async (advanceToNext: boolean) => {
    if (!activeCourse) return;
    if (!selectedLevel) {
      setErrorMsg('Please select a level before saving.');
      return;
    }
    const title = sessionTitle.trim() || `Session ${activeSessionNumber}`;
    const conceptBlocks = blocks.filter((b) => !isLsrwKind(b.kind));

    setSubmitting(true);
    setErrorMsg('');
    try {
      const requests: Promise<boolean>[] = [];

      // 1. Delete removed LSRW items
      for (const id of deletedLsrwIds) {
        requests.push(
          fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) => r.ok)
        );
      }

      // 2. Save or delete CONCEPT block bundle
      if (conceptBlocks.length > 0) {
        const payload = {
          courseId: activeCourse.id,
          tenantId: !isOverall && selectedCollegeId ? selectedCollegeId : undefined,
          cefrLevel: selectedLevel,
          sessionNumber: activeSessionNumber,
          sessionTitle: title,
          skillType: 'CONCEPT' as SkillType,
          content: JSON.stringify({ blocks: conceptBlocks }),
        };
        const url = conceptDbId
          ? `/api/portals/curriculum-sessions/${encodeURIComponent(conceptDbId)}`
          : '/api/portals/curriculum-sessions';
        requests.push(
          fetch(url, {
            method: conceptDbId ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => r.ok)
        );
      } else if (conceptDbId) {
        requests.push(
          fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(conceptDbId)}`, { method: 'DELETE' }).then(
            (r) => r.ok
          )
        );
      }

      // 3. Save each LSRW practice item
      for (const sk of LSRW_KINDS) {
        for (const item of lsrwDrafts[sk]) {
          const populated = isLsrwPopulated(item);
          if (item.dbId && !populated) {
            requests.push(
              fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(item.dbId)}`, {
                method: 'DELETE',
              }).then((r) => r.ok)
            );
            continue;
          }
          if (!populated && !item.dbId) continue;

          const payload = {
            courseId: activeCourse.id,
            tenantId: !isOverall && selectedCollegeId ? selectedCollegeId : undefined,
            cefrLevel: selectedLevel,
            sessionNumber: activeSessionNumber,
            sessionTitle: title,
            skillType: sk as SkillType,
            content: stripHtml(item.content) ? item.content : undefined,
            fileUrl: item.fileUrl.trim() || undefined,
            assignmentLink: item.assignmentLink.trim() || undefined,
            speakingPrompt: sk === 'SPEAKING' ? item.speakingPrompt.trim() || undefined : undefined,
          };
          const url = item.dbId
            ? `/api/portals/curriculum-sessions/${encodeURIComponent(item.dbId)}`
            : '/api/portals/curriculum-sessions';
          requests.push(
            fetch(url, {
              method: item.dbId ? 'PATCH' : 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            }).then((r) => r.ok)
          );
        }
      }

      const results = await Promise.all(requests);
      if (results.some((ok) => !ok)) {
        setErrorMsg('Some blocks failed to save. Please try again.');
        setSubmitting(false);
        return;
      }

      if (draftStorageKey) {
        try {
          const raw = localStorage.getItem(draftStorageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            delete parsed[String(activeSessionNumber)];
            localStorage.setItem(draftStorageKey, JSON.stringify(parsed));
          }
        } catch {}
      }

      await fetchSessions(activeCourse.id);
      setSavedToast(`Session ${activeSessionNumber} (${selectedLevel}) saved!`);
      setTimeout(() => setSavedToast(''), 2500);

      if (advanceToNext) {
        setActiveSessionNumber(activeSessionNumber + 1);
      }
    } catch {
      setErrorMsg('Network error while saving session.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddSession = () => {
    const maxNum = sessionNumbers.reduce((max, n) => Math.max(max, n), 0);
    const nextNum = maxNum + 1;
    setExtraSessionNumbers((prev) => (prev.includes(nextNum) ? prev : [...prev, nextNum]));
    setActiveSessionNumber(nextNum);
  };

  return (
    <div className="bg-[#F7F6FB] -m-4 sm:-m-6 p-4 sm:p-5 min-h-screen space-y-4 pb-16 font-sans">
      {/* 1. Top Studio Header */}
      <header className="bg-white px-4 py-3 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#0052CC]" />
            <span className="text-sm font-black text-[#0B2447]">Curriculum Studio</span>
          </div>
          {!loading && filteredCourses.length > 0 && (
            <>
              <select
                value={activeCourse?.id || ''}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="w-full sm:w-auto px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
              >
                {filteredCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              <select
                value={selectedLevel}
                onChange={(e) => {
                  setSelectedLevel(e.target.value);
                  setActiveSessionNumber(1);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-extrabold text-[#0052CC] focus:outline-none focus:border-[#0052CC]"
              >
                <option value="">Select Your Level</option>
                <optgroup label="English / French / German / Spanish">
                  <option value="A1">Level A1 — Beginner</option>
                  <option value="A2">Level A2 — Elementary</option>
                  <option value="B1">Level B1 — Intermediate</option>
                  <option value="B2">Level B2 — Upper Intermediate</option>
                  <option value="C1">Level C1 — Advanced</option>
                  <option value="C2">Level C2 — Mastery</option>
                </optgroup>
                <optgroup label="Japanese (JLPT)">
                  <option value="N5">Japanese N5 — Beginner</option>
                  <option value="N4">Japanese N4 — Elementary</option>
                  <option value="N3">Japanese N3 — Intermediate</option>
                  <option value="N2">Japanese N2 — Pre-Advanced</option>
                  <option value="N1">Japanese N1 — Advanced</option>
                </optgroup>
                <optgroup label="Korean (TOPIK)">
                  <option value="TOPIK 1">Korean TOPIK 1 — Beginner</option>
                  <option value="TOPIK 2">Korean TOPIK 2 — Elementary</option>
                  <option value="TOPIK 3">Korean TOPIK 3 — Intermediate</option>
                  <option value="TOPIK 4">Korean TOPIK 4 — Upper Intermediate</option>
                  <option value="TOPIK 5">Korean TOPIK 5 — Advanced</option>
                  <option value="TOPIK 6">Korean TOPIK 6 — Mastery</option>
                </optgroup>
              </select>
              <select
                value={activeSessionNumber}
                onChange={(e) => setActiveSessionNumber(Number(e.target.value))}
                disabled={sessionsLoading}
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-extrabold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
              >
                {sessionNumbers.map((num) => (
                  <option key={num} value={num}>
                    Session {num}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddSession}
                className="px-2.5 py-1.5 rounded-xl border border-dashed border-[#0052CC] bg-blue-50/60 hover:bg-blue-100 text-[#0052CC] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Session</span>
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {draftSavedAt && !savedToast && (
            <span className="text-[11px] font-semibold text-slate-400">
              Draft auto-saved ({draftSavedAt})
            </span>
          )}
          {savedToast && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savedToast}
            </span>
          )}
          {errorMsg && <span className="text-xs font-bold text-rose-600">{errorMsg}</span>}
          <button
            type="button"
            onClick={() => setPreviewMode(!previewMode)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
              previewMode
                ? 'bg-[#0B2447] text-white border-[#0B2447]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {previewMode ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{previewMode ? 'Back to Editor' : 'Preview Session'}</span>
          </button>
          <button
            type="button"
            disabled={submitting || !activeCourse}
            onClick={() => saveCurrentSession(false)}
            className="px-3.5 py-1.5 rounded-xl bg-[#0052CC] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer shadow-xs"
          >
            {submitting ? 'Saving...' : 'Save Session'}
          </button>
        </div>
      </header>

      {loading ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs font-semibold text-slate-500">
          Loading courses...
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs font-semibold text-slate-500">
          No published courses found for this campus scope.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Part 1: Full-Width Block Builder Canvas + Right + Blocks Palette */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Center Canvas (Full 9 cols) */}
            <main className="lg:col-span-9 space-y-4">
            {/* Mild-pastel header banner */}
            <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-50/80 via-indigo-50/60 to-violet-50/60 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-[#0052CC] text-white text-[11px] font-extrabold">
                    {selectedLevel}
                  </span>
                  <span className="text-xs font-extrabold text-[#0B2447]">
                    Session {activeSessionNumber} · {blocks.length} {blocks.length === 1 ? 'Block' : 'Blocks'}
                  </span>
                </div>
                {!previewMode && blocks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      for (const b of blocks) {
                        if (b.dbId && isLsrwKind(b.kind)) {
                          setDeletedLsrwIds((d) => [...d, b.dbId!]);
                        }
                      }
                      setBlocks([]);
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>
              {previewMode ? (
                <h2 className="text-lg font-black text-[#0B2447]">
                  {sessionTitle.trim() || `Session ${activeSessionNumber}`}
                </h2>
              ) : (
                <input
                  type="text"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder={`Session ${activeSessionNumber}: e.g. Greetings & Introductions`}
                  className="w-full px-3.5 py-2 rounded-xl border border-blue-200 bg-white/90 text-sm font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
                />
              )}
            </div>

            {/* Quick Add Block Chip Bar */}
            {!previewMode && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-3 space-y-2">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Quick Add Block
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CONCEPT_AND_MEDIA_CATALOG.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => addBlock(item.kind)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${item.chipClass}`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Blocks Canvas */}
            {blocks.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
                <Layers className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-700">This session canvas is empty</p>
                <p className="text-[11px] text-slate-500">
                  Click any block in <strong>Quick Add Block</strong> above or the <strong>Right Palette</strong> to
                  start building.
                </p>
              </div>
            ) : previewMode ? (
              /* Student Preview */
              <div className="space-y-3">
                {blocks.map((blk) => {
                  const meta = getBlockMeta(blk.kind);
                  const Icon = meta.icon;
                  return (
                    <div key={blk.localKey} className={`rounded-2xl border p-4 space-y-2 ${meta.cardClass}`}>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold ${meta.badgeClass}`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{meta.label}</span>
                        </span>
                        {blk.title && <h3 className="text-xs font-extrabold text-[#0B2447]">{blk.title}</h3>}
                      </div>
                      {blk.content && (
                        <div
                          className="text-xs text-slate-800 bg-white/80 p-3 rounded-xl border border-slate-200/70 [&_h1]:text-base [&_h1]:font-black [&_h2]:text-sm [&_h2]:font-extrabold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                          dangerouslySetInnerHTML={{ __html: blk.content }}
                        />
                      )}
                      {blk.fileUrl && blk.kind === 'IMAGE' && (
                        <img src={blk.fileUrl} alt={blk.fileName || 'Lesson image'} className="rounded-xl max-h-72" />
                      )}
                      {blk.fileUrl && blk.kind !== 'IMAGE' && (
                        <a
                          href={blk.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0052CC] hover:underline"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{blk.fileName || 'Open Resource'}</span>
                        </a>
                      )}
                      {blk.videoUrl && (
                        <a
                          href={blk.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 hover:underline"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>Watch Video: {blk.videoUrl}</span>
                        </a>
                      )}
                      {blk.speakingPrompt && (
                        <div className="p-2.5 rounded-xl bg-violet-100/70 text-xs text-violet-900">
                          <strong>AI Speaking Prompt:</strong> {blk.speakingPrompt}
                        </div>
                      )}
                      {blk.assignmentLink && (
                        <a
                          href={blk.assignmentLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-xs font-bold text-[#0052CC]"
                        >
                          <span>Open Assignment</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Reorderable Block Cards */
              <div className="space-y-3">
                {blocks.map((blk, idx) => {
                  const meta = getBlockMeta(blk.kind);
                  const Icon = meta.icon;
                  const showFileUpload =
                    blk.kind === 'IMAGE' ||
                    blk.kind === 'VIDEO' ||
                    blk.kind === 'PDF_AUDIO' ||
                    isLsrwKind(blk.kind);

                  return (
                    <div key={blk.localKey} className={`rounded-2xl border p-4 space-y-3 ${meta.cardClass}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold ${meta.badgeClass}`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{meta.label}</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveBlock(idx, -1)}
                            className="p-1 rounded-lg text-slate-500 hover:bg-white disabled:opacity-30 cursor-pointer"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === blocks.length - 1}
                            onClick={() => moveBlock(idx, 1)}
                            className="p-1 rounded-lg text-slate-500 hover:bg-white disabled:opacity-30 cursor-pointer"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateBlock(idx)}
                            className="p-1 rounded-lg text-slate-500 hover:bg-white cursor-pointer"
                            title="Duplicate"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteBlock(blk.localKey)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {!isLsrwKind(blk.kind) && (
                        <input
                          type="text"
                          value={blk.title}
                          onChange={(e) => updateBlock(blk.localKey, { title: e.target.value })}
                          placeholder={`${meta.label} title (optional)...`}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
                        />
                      )}

                      {showFileUpload && (
                        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-2.5">
                          {blk.fileUrl ? (
                            renderSmartFilePreview(blk.fileUrl, blk.fileName, () =>
                              updateBlock(blk.localKey, { fileName: '', fileUrl: '' })
                            )
                          ) : (
                            <label className="flex items-center justify-between gap-2 cursor-pointer text-xs text-slate-600">
                              <span className="truncate font-medium">
                                {blk.uploading
                                  ? `Uploading ${blk.fileName}...`
                                  : `Upload ${meta.label} file (Audio, Video, PDF, or Image)`}
                              </span>
                              <Upload className="w-4 h-4 text-[#0052CC] shrink-0" />
                              <input
                                type="file"
                                accept={ACCEPTED_MEDIA_DOCS}
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleFileUpload(blk.localKey, f);
                                }}
                              />
                            </label>
                          )}
                        </div>
                      )}

                      {blk.kind === 'VIDEO' && (
                        <input
                          type="url"
                          value={blk.videoUrl}
                          onChange={(e) => updateBlock(blk.localKey, { videoUrl: e.target.value })}
                          placeholder="Or paste external Video URL (optional): https://..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                        />
                      )}

                      <RichTextEditor
                        value={blk.content}
                        onChange={(html) => updateBlock(blk.localKey, { content: html })}
                        placeholder={`Write ${meta.label.toLowerCase()} content, notes, or instructions...`}
                      />

                      {isLsrwKind(blk.kind) && (
                        <input
                          type="url"
                          value={blk.assignmentLink}
                          onChange={(e) => updateBlock(blk.localKey, { assignmentLink: e.target.value })}
                          placeholder="Assignment Link (optional): https://... or /assignments/..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                        />
                      )}

                      {blk.kind === 'SPEAKING' && (
                        <textarea
                          rows={2}
                          value={blk.speakingPrompt}
                          onChange={(e) => updateBlock(blk.localKey, { speakingPrompt: e.target.value })}
                          placeholder="AI Speaking Agent Prompt / Topic..."
                          className="w-full px-3 py-2 rounded-xl border border-violet-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC] resize-y"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </main>

          {/* 4. Right Palette (+ Blocks) */}
          <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-4">
            <h2 className="text-[11px] font-black text-slate-500 uppercase tracking-wider">+ Blocks Palette</h2>

            {(
              [
                { key: 'CONCEPT', title: 'Concept Blocks' },
                { key: 'MEDIA', title: 'Media & Resources' },
              ] as const
            ).map((group) => (
              <div key={group.key} className="space-y-1.5">
                <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">{group.title}</p>
                <div className="grid grid-cols-1 gap-1.5">
                  {CONCEPT_AND_MEDIA_CATALOG.filter((b) => b.category === group.key).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.kind}
                        type="button"
                        disabled={previewMode}
                        onClick={() => addBlock(item.kind)}
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-45 ${item.chipClass}`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon className="w-3.5 h-3.5" />
                          <span>{item.label}</span>
                        </span>
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </aside>
        </div>

        {/* Part 2: Dedicated 4-Card LSRW Practice Section */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-black text-[#0B2447] uppercase tracking-wider">
                Part 2 — LSRW Practice &amp; Application
              </h2>
              <p className="text-xs text-slate-500">
                Add multiple Listening, Reading, Writing &amp; Speaking practices for Session {activeSessionNumber}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {LSRW_KINDS.map((sk) => {
              const meta = getBlockMeta(sk);
              const Icon = meta.icon;
              const items = lsrwDrafts[sk];
              const populatedCount = items.filter(isLsrwPopulated).length;

              return (
                <div key={sk} className={`rounded-2xl border p-4 space-y-3 ${meta.cardClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold ${meta.badgeClass}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{meta.label}</span>
                      </span>
                      {populatedCount > 0 && (
                        <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                          {populatedCount} Ready
                        </span>
                      )}
                    </div>
                    {!previewMode && (
                      <button
                        type="button"
                        onClick={() => addLsrwItem(sk)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0052CC] text-[#0052CC] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add {meta.label} Practice</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {items.map((draft, idx) => (
                      <div key={draft.localKey} className="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                            {meta.label} #{idx + 1}
                          </span>
                          {!previewMode && (items.length > 1 || isLsrwPopulated(draft) || draft.dbId) && (
                            <button
                              type="button"
                              onClick={() => removeLsrwItem(sk, draft.localKey)}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {previewMode ? (
                          <div className="space-y-2">
                            {draft.content && (
                              <div
                                className="text-xs text-slate-800 [&_h1]:text-base [&_h1]:font-black [&_h2]:text-sm [&_h2]:font-extrabold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                                dangerouslySetInnerHTML={{ __html: draft.content }}
                              />
                            )}
                            {draft.speakingPrompt && (
                              <div className="p-2 rounded-lg bg-violet-50 border border-violet-200 text-xs text-violet-900">
                                <strong>AI Speaking Prompt:</strong> {draft.speakingPrompt}
                              </div>
                            )}
                            <div className="flex items-center gap-3 flex-wrap">
                              {draft.fileUrl && renderSmartFilePreview(draft.fileUrl, draft.fileName)}
                              {draft.assignmentLink && (
                                <a
                                  href={draft.assignmentLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-[#0052CC] text-xs font-bold"
                                >
                                  <span>Open Assignment</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-2.5">
                              {draft.fileUrl ? (
                                renderSmartFilePreview(draft.fileUrl, draft.fileName, () =>
                                  updateLsrwItem(sk, draft.localKey, { fileName: '', fileUrl: '' })
                                )
                              ) : (
                                <label className="flex items-center justify-between gap-2 cursor-pointer text-xs text-slate-600">
                                  <span className="truncate font-medium">
                                    {draft.uploading
                                      ? `Uploading ${draft.fileName}...`
                                      : `Drop or click to upload ${meta.label} file (Audio, Video, PDF, Docs, Image)`}
                                  </span>
                                  <Upload className="w-4 h-4 text-[#0052CC] shrink-0" />
                                  <input
                                    type="file"
                                    accept={ACCEPTED_MEDIA_DOCS}
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleLsrwFileUpload(sk, draft.localKey, f);
                                    }}
                                  />
                                </label>
                              )}
                            </div>

                            <RichTextEditor
                              value={draft.content}
                              onChange={(html) => updateLsrwItem(sk, draft.localKey, { content: html })}
                              placeholder={`Add ${meta.label.toLowerCase()} instructions, transcript, or passage...`}
                            />

                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                {sk === 'WRITING'
                                  ? 'Student Submission / Assignment Link'
                                  : 'Assignment Link (Optional)'}
                              </label>
                              <input
                                type="url"
                                value={draft.assignmentLink}
                                onChange={(e) =>
                                  updateLsrwItem(sk, draft.localKey, { assignmentLink: e.target.value })
                                }
                                placeholder={
                                  sk === 'WRITING'
                                    ? 'https://... or /assignments/writing-submission'
                                    : 'https://... or /assignments/...'
                                }
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                              />
                            </div>

                            {sk === 'SPEAKING' && (
                              <textarea
                                rows={2}
                                value={draft.speakingPrompt}
                                onChange={(e) =>
                                  updateLsrwItem('SPEAKING', draft.localKey, { speakingPrompt: e.target.value })
                                }
                                placeholder="AI Speaking Agent Prompt / Topic..."
                                className="w-full px-3 py-2 rounded-xl border border-violet-300 bg-white text-xs font-medium focus:outline-none focus:border-[#0052CC] resize-y"
                              />
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom Action Bar */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-5 py-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <button
            type="button"
            disabled={activeSessionNumber <= 1 || !activeCourse}
            onClick={() => setActiveSessionNumber((n) => Math.max(1, n - 1))}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-bold text-[#0B2447] inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Previous Session</span>
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={submitting || !activeCourse}
              onClick={() => saveCurrentSession(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-extrabold text-[#0B2447] cursor-pointer"
            >
              {submitting ? 'Saving...' : `Save Session ${activeSessionNumber}`}
            </button>
            <button
              type="button"
              disabled={submitting || !activeCourse}
              onClick={() => saveCurrentSession(true)}
              className="px-5 py-2 rounded-xl bg-[#0052CC] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <span>Save &amp; Next Session</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
