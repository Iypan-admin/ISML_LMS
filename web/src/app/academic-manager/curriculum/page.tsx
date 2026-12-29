"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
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
  ExternalLink,
  Download,
  FolderArchive,
  Loader2,
  AlertCircle,
  Check,
  GraduationCap,
  Layers,
  Send,
  UserCheck,
  XCircle,
  RefreshCw,
  Search,
  Pencil,
  Library,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import JSZip from 'jszip';
import {
  useCollege } from '@/context/CollegeContext';
import {
  fastFetch } from '@/lib/fastCache';
import InAppDocumentPreviewModal from '@/components/common/InAppDocumentPreviewModal';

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
  audience?: string;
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
  batchScheduleType?: 'WEEKDAY' | 'WEEKEND' | string | null;
  createdAt?: string;
}

interface CourseItem {
  id: string;
  code: string;
  name: string;
  status?: string;
  tenantId?: string | null;
  collegeId?: string | null;
  totalSessions?: number | null;
  sessionsCount?: number | null;
  batches?: Array<{ id?: string; name?: string; totalSessions?: number | null; sessionsCount?: number | null }> | null;
  language?: { name?: string | null; code?: string | null } | null;
}

interface LsrwQuestionItem {
  id: string;
  type: 'MCQ' | 'WRITTEN';
  prompt: string;
  options?: string[];
  correctIndex?: number;
  expectedAnswer?: string;
}

interface LsrwDraftItem {
  localKey: string;
  dbId?: string;
  title: string;
  content: string;
  fileName: string;
  fileUrl: string;
  uploading: boolean;
  convertingDoc?: boolean;
  assignmentLink: string;
  speakingPrompt: string;
  questions: LsrwQuestionItem[];
  referenceAudioUrl: string;
  referenceAudioName: string;
  referenceAudioUploading: boolean;
}

type ZipSlotKey = 'listening' | 'speaking' | 'reading' | 'writing' | 'student_resource' | 'tutor_deck';

interface ZipSlotFile {
  fileName: string;
  isTxt?: boolean;
  isDocx?: boolean;
  isMd?: boolean;
  entry: JSZip.JSZipObject;
}

interface ParsedZipSession {
  sessionNumber: number;
  slots: Partial<Record<ZipSlotKey, ZipSlotFile[]>>;
  questionsBySkill?: Partial<Record<LsrwSkillType, LsrwQuestionItem[]>>;
}

const LSRW_KINDS: LsrwSkillType[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING'];

const LSRW_META: Record<
  LsrwSkillType,
  {
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    cardClass: string;
    badgeClass: string;
    accentText: string;
  }
> = {
  LISTENING: {
    label: 'Listening',
    subtitle: 'Audio MP3 or Text-to-MP3 script',
    icon: Headphones,
    cardClass: 'border-2 border-[#0D1B3E] bg-[#EDE9FE] shadow-[3px_3px_0px_#0D1B3E]',
    badgeClass: 'bg-[#FFFDF5] text-[#0D1B3E] border-2 border-[#0D1B3E]',
    accentText: 'text-[#0D1B3E]',
  },
  READING: {
    label: 'Reading',
    subtitle: 'Passage, comprehension PDF, or text',
    icon: BookOpenCheck,
    cardClass: 'border-2 border-[#0D1B3E] bg-[#D1FAE5] shadow-[3px_3px_0px_#0D1B3E]',
    badgeClass: 'bg-[#FFFDF5] text-[#0D1B3E] border-2 border-[#0D1B3E]',
    accentText: 'text-[#0D1B3E]',
  },
  WRITING: {
    label: 'Writing',
    subtitle: 'Prompt, worksheet, or assignment link',
    icon: PenTool,
    cardClass: 'border-2 border-[#0D1B3E] bg-[#FEF3C7] shadow-[3px_3px_0px_#0D1B3E]',
    badgeClass: 'bg-[#FFFDF5] text-[#0D1B3E] border-2 border-[#0D1B3E]',
    accentText: 'text-[#0D1B3E]',
  },
  SPEAKING: {
    label: 'Speaking',
    subtitle: 'Oral prompt, dialogue, or roleplay',
    icon: Mic,
    cardClass: 'border-2 border-[#0D1B3E] bg-[#FCE7F3] shadow-[3px_3px_0px_#0D1B3E]',
    badgeClass: 'bg-[#FFFDF5] text-[#0D1B3E] border-2 border-[#0D1B3E]',
    accentText: 'text-[#0D1B3E]',
  },
};

const WIZARD_STEPS = [
  { id: 1, title: 'Course & Level', short: 'Course' },
  { id: 2, title: 'Syllabus', short: 'Syllabus' },
  { id: 3, title: 'Session Planner and LSRW', short: 'Sessions' },
  { id: 4, title: 'Review & Publish', short: 'Publish' },
] as const;

const ACCEPTED_MEDIA_DOCS =
  '.mp3,.wav,.m4a,.ogg,.mp4,.webm,.pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp';

const ACCEPTED_LISTENING_FILES =
  '.mp3,.wav,.ogg,.m4a,.aac,.webm,.docx,.txt,.md';

const LISTENING_AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'webm']);
const LISTENING_DOC_EXTS = new Set(['docx', 'txt', 'md']);

function makeLocalKey(): string {
  return `blk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function emptyLsrwDraft(): LsrwDraftItem {
  return {
    localKey: makeLocalKey(),
    title: '',
    content: '',
    fileName: '',
    fileUrl: '',
    uploading: false,
    assignmentLink: '',
    speakingPrompt: '',
    questions: [],
    referenceAudioUrl: '',
    referenceAudioName: '',
    referenceAudioUploading: false,
  };
}

function serializeLsrwContent(
  text: string,
  questions: LsrwQuestionItem[],
  referenceAudioUrl?: string
): string | null {
  const cleanText = text.trim();
  const cleanAudio = (referenceAudioUrl || '').trim();
  if (questions.length > 0 || cleanAudio) {
    return JSON.stringify({
      text: cleanText,
      questions,
      ...(cleanAudio ? { referenceAudioUrl: cleanAudio } : {}),
    });
  }
  return cleanText || null;
}

function deserializeLsrwContent(raw?: string | null): {
  text: string;
  questions: LsrwQuestionItem[];
  referenceAudioUrl: string;
} {
  if (!raw) return { text: '', questions: [], referenceAudioUrl: '' };
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        text?: unknown;
        questions?: unknown;
        referenceAudioUrl?: unknown;
      };
      if (
        parsed &&
        typeof parsed === 'object' &&
        ('questions' in parsed || 'referenceAudioUrl' in parsed || 'text' in parsed)
      ) {
        const questions: LsrwQuestionItem[] = Array.isArray(parsed.questions)
          ? parsed.questions.map((q: unknown) => {
              const item = q as Record<string, unknown>;
              return {
                id: typeof item.id === 'string' && item.id ? item.id : makeLocalKey(),
                type: item.type === 'MCQ' ? 'MCQ' : 'WRITTEN',
                prompt: typeof item.prompt === 'string' ? item.prompt : '',
                options: Array.isArray(item.options)
                  ? item.options.map((o) => (typeof o === 'string' ? o : ''))
                  : undefined,
                correctIndex: typeof item.correctIndex === 'number' ? item.correctIndex : undefined,
                expectedAnswer: typeof item.expectedAnswer === 'string' ? item.expectedAnswer : undefined,
              };
            })
          : [];
        return {
          text: typeof parsed.text === 'string' ? parsed.text : '',
          questions,
          referenceAudioUrl:
            typeof parsed.referenceAudioUrl === 'string' ? parsed.referenceAudioUrl : '',
        };
      }
    } catch {
      // Fall back to plain text
    }
  }
  return { text: raw, questions: [], referenceAudioUrl: '' };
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

function itemTotalQuestions(
  questionsBySkill?: Partial<Record<LsrwSkillType, LsrwQuestionItem[]>>
): number {
  if (!questionsBySkill) return 0;
  return Object.values(questionsBySkill).reduce((sum, list) => sum + (list?.length || 0), 0);
}

function isLsrwPopulated(draft: LsrwDraftItem): boolean {
  return Boolean(
    stripHtml(draft.content) ||
      draft.fileUrl.trim() ||
      draft.assignmentLink.trim() ||
      draft.speakingPrompt.trim() ||
      draft.questions.length > 0 ||
      draft.referenceAudioUrl.trim()
  );
}

const LEVEL_GROUPS = [
  {
    id: 'cefr' as const,
    label: 'English / French / German / Spanish (CEFR)',
    range: 'A1 – C2',
    levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    cardIdle: 'bg-[#E0F2FE]/60 border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#E0F2FE]',
    cardActive: 'bg-[#E0F2FE] border-2 border-[#0D1B3E] text-[#0D1B3E] ring-2 ring-[#F59E0B] shadow-[3px_3px_0px_#0D1B3E]',
    badgeClass: 'bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]',
    pillActive: 'bg-[#0D1B3E] border-2 border-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]',
  },
  {
    id: 'jlpt' as const,
    label: 'Japanese (JLPT)',
    range: 'N5 – N1',
    levels: ['N5', 'N4', 'N3', 'N2', 'N1'],
    cardIdle: 'bg-[#FCE7F3]/60 border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#FCE7F3]',
    cardActive: 'bg-[#FCE7F3] border-2 border-[#0D1B3E] text-[#0D1B3E] ring-2 ring-[#F59E0B] shadow-[3px_3px_0px_#0D1B3E]',
    badgeClass: 'bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]',
    pillActive: 'bg-[#0D1B3E] border-2 border-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]',
  },
  {
    id: 'topik' as const,
    label: 'Korean (TOPIK)',
    range: 'TOPIK 1 – TOPIK 6',
    levels: ['TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6'],
    cardIdle: 'bg-[#D1FAE5]/60 border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#D1FAE5]',
    cardActive: 'bg-[#D1FAE5] border-2 border-[#0D1B3E] text-[#0D1B3E] ring-2 ring-[#F59E0B] shadow-[3px_3px_0px_#0D1B3E]',
    badgeClass: 'bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]',
    pillActive: 'bg-[#0D1B3E] border-2 border-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]',
  },
];

function getCourseLevels(_course: CourseItem | null): string[] {
  return [
    'A1', 'A2', 'B1', 'B2', 'C1', 'C2',
    'N5', 'N4', 'N3', 'N2', 'N1',
    'TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6',
  ];
}

function serializeBlocksToContent(blocks: SessionBlock[]): string {
  const payload = blocks.map((b) => ({
    kind: b.kind,
    title: b.title,
    content: b.content,
    fileName: b.fileName,
    fileUrl: b.fileUrl,
    videoUrl: b.videoUrl,
    assignmentLink: b.assignmentLink,
    speakingPrompt: b.speakingPrompt,
  }));
  return `<!--ISML_BLOCKS_V2-->\n${JSON.stringify(payload)}`;
}

function deserializeContentToBlocks(raw?: string | null, fallbackFileUrl?: string | null): SessionBlock[] {
  if (!raw && !fallbackFileUrl) return [];
  const text = (raw || '').trim();
  if (text.startsWith('<!--ISML_BLOCKS_V2-->')) {
    try {
      const jsonStr = text.replace('<!--ISML_BLOCKS_V2-->', '').trim();
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => ({
          localKey: makeLocalKey(),
          kind: (item.kind || 'KEY_CONCEPT') as BlockKind,
          title: item.title || '',
          content: item.content || '',
          fileName: item.fileName || '',
          fileUrl: item.fileUrl || '',
          uploading: false,
          videoUrl: item.videoUrl || '',
          assignmentLink: item.assignmentLink || '',
          speakingPrompt: item.speakingPrompt || '',
        }));
      }
    } catch {
      // fall through
    }
  }

  const blocks: SessionBlock[] = [];
  if (text) {
    blocks.push({
      localKey: makeLocalKey(),
      kind: 'KEY_CONCEPT',
      title: 'Session Notes',
      content: text,
      fileName: '',
      fileUrl: '',
      uploading: false,
      videoUrl: '',
      assignmentLink: '',
      speakingPrompt: '',
    });
  }
  if (fallbackFileUrl) {
    blocks.push({
      localKey: makeLocalKey(),
      kind: 'PDF_AUDIO',
      title: 'Attached Resource',
      content: '',
      fileName: fallbackFileUrl.split('/').pop() || 'Resource',
      fileUrl: fallbackFileUrl,
      uploading: false,
      videoUrl: '',
      assignmentLink: '',
      speakingPrompt: '',
    });
  }
  return blocks;
}

function renderSmartFilePreview(url: string, fileName: string, onRemove?: () => void, onPreview?: () => void) {
  const lower = `${url} ${fileName}`.toLowerCase();
  const isAudio = /\.(mp3|wav|m4a|ogg|aac)(\?|$)/.test(lower) || url.toLowerCase().startsWith('data:audio/');
  const isImage = /\.(png|jpg|jpeg|webp|gif)(\?|$)/.test(lower);
  const isVideo = /\.(mp4|webm)(\?|$)/.test(lower);

  return (
    <div className="space-y-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-2.5">
      <div className="flex items-center justify-between gap-2">
        {onPreview && !isAudio ? (
          <button
            type="button"
            onClick={onPreview}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0D1B3E] hover:underline truncate cursor-pointer text-left"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span className="truncate">{fileName || 'Preview Document'}</span>
            <Eye className="w-3.5 h-3.5 shrink-0" />
          </button>
        ) : (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0D1B3E] hover:underline truncate"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span className="truncate">{fileName || 'Open / Download'}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="px-2 py-0.5 rounded-lg text-[11px] font-extrabold text-[#0D1B3E] bg-[#FCE7F3] border border-[#0D1B3E] hover:bg-[#F59E0B] cursor-pointer shrink-0"
          >
            Remove
          </button>
        )}
      </div>
      {isAudio && <audio controls src={url} className="w-full h-9" />}
      {isImage && <img src={url} alt={fileName || 'Uploaded image'} className="max-h-36 rounded-lg object-cover border border-[#0D1B3E]" />}
      {isVideo && <video controls src={url} className="max-h-40 rounded-lg w-full border border-[#0D1B3E]" />}
    </div>
  );
}

export default function AcademicManagerCurriculumPage() {
  const { selectedCollegeId, isOverall } = useCollege();

  // Wizard step & top-level tab
  const [activeTab, setActiveTab] = useState<'curriculum' | 'published' | 'approvals'>('curriculum');
  const [step, setStep] = useState<number>(1);
  const [previewDoc, setPreviewDoc] = useState<{ url: string; fileName?: string; title?: string } | null>(null);
  const [openVkSection, setOpenVkSection] = useState<LsrwSkillType | null>(null);

  const renderVirtualKeyboard = (sectionKey: LsrwSkillType) => {
    const vkLang = selectedLanguage || activeCourse?.language?.name || 'Language';
    const l = vkLang.toLowerCase();
    const keys = l.includes('german')
      ? ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü', '€', '„', '“']
      : l.includes('spanish')
      ? ['á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', 'Ñ', '¿', '¡']
      : l.includes('japanese')
      ? ['あ', 'い', 'う', 'え', 'お', 'か', 'き', 'く', 'け', 'こ', '「', '」', '。', '、']
      : l.includes('korean')
      ? ['가', '나', '다', '라', '마', '바', '사', '아', '자', '하', '네', '요']
      : ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'ù', 'û', 'ü', 'ô', 'î', 'ï', 'œ', '«', '»'];
    const isOpen = openVkSection === sectionKey;

    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setOpenVkSection((prev) => (prev === sectionKey ? null : sectionKey))}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border-2 border-[#0D1B3E] text-[11px] font-black transition-all cursor-pointer shadow-[2px_2px_0px_#0D1B3E] ${
            isOpen ? 'bg-[#F59E0B] text-[#0D1B3E]' : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
          }`}
        >
          <span>⌨️ Virtual Keyboard ({vkLang})</span>
          <span className="text-[10px] opacity-75">{isOpen ? 'Hide' : 'Open'}</span>
        </button>

        {isOpen && (
          <div className="bg-[#FFFDF5] rounded-xl border-2 border-[#0D1B3E] p-2 shadow-[2px_2px_0px_#0D1B3E] flex flex-wrap items-center gap-1">
            {keys.map((ch) => (
              <button
                key={ch}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
                  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
                    const start = el.selectionStart ?? el.value.length;
                    const end = el.selectionEnd ?? el.value.length;
                    const next = el.value.slice(0, start) + ch + el.value.slice(end);
                    const nativeSetter = Object.getOwnPropertyDescriptor(
                      el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
                      'value'
                    )?.set;
                    nativeSetter?.call(el, next);
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    requestAnimationFrame(() => {
                      el.setSelectionRange(start + ch.length, start + ch.length);
                    });
                  } else {
                    navigator.clipboard?.writeText(ch).catch(() => {});
                  }
                }}
                className="min-w-[30px] h-7 px-2 rounded-lg border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#F59E0B] text-xs font-black text-[#0D1B3E] cursor-pointer transition-colors shadow-[1px_1px_0px_#0D1B3E]"
              >
                {ch}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };
  const [lsrwPreview, setLsrwPreview] = useState<{
    title: string;
    skill: LsrwSkillType;
    items: Array<{
      id?: string;
      title: string;
      text: string;
      questions: LsrwQuestionItem[];
      speakingPrompt: string;
      assignmentLink: string;
    }>;
  } | null>(null);
  const [tableLevelFilter, setTableLevelFilter] = useState<string>('ALL');
  const [tableLangFilter, setTableLangFilter] = useState<string>('ALL');
  const [tableTrackFilter, setTableTrackFilter] = useState<'ALL' | 'WEEKDAY' | 'WEEKEND'>('ALL');
  const [tableSearch, setTableSearch] = useState<string>('');
  const [tablePage, setTablePage] = useState<number>(1);
  const [deletingSessionKey, setDeletingSessionKey] = useState<string | null>(null);

  const handleDeleteSavedSession = async (group: {
    key: string;
    cefrLevel: string;
    sessionNumber: number;
    sessionTitle: string;
    rowIds: string[];
  }) => {
    const sBadge = `S${String(group.sessionNumber).padStart(2, '0')}`;
    if (
      !window.confirm(
        `Delete ${sBadge} (${group.cefrLevel}) "${group.sessionTitle}" and all its saved materials? This cannot be undone.`
      )
    ) {
      return;
    }
    setDeletingSessionKey(group.key);
    try {
      await Promise.all(
        group.rowIds.map((id) =>
          fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(id)}`, {
            method: 'DELETE',
          })
        )
      );
      const deletedSet = new Set(group.rowIds);
      setSessions((prev) => prev.filter((s) => !deletedSet.has(s.id)));
    } catch {
      // Ignore transient errors; user can refresh if needed
    } finally {
      setDeletingSessionKey(null);
    }
  };

  // Retail Student Approvals
  const [retailApprovals, setRetailApprovals] = useState<Array<{
    id: string;
    title?: string;
    type?: string;
    requesterRole?: string;
    requestedBy?: string;
    studentName?: string;
    name?: string;
    email?: string;
    studentEmail?: string;
    phone?: string;
    mobile?: string;
    studentPhone?: string;
    courseName?: string;
    course?: string | { name?: string };
    batchName?: string;
    batch?: string | { name?: string };
    status?: string;
    currentStatus?: string;
    createdAt?: string;
    details?: Record<string, any>;
    metadata?: Record<string, any>;
  }>>([]);
  const [approvalsLoading, setApprovalsLoading] = useState(false);
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);

  const fetchRetailApprovals = useCallback(async () => {
    setApprovalsLoading(true);
    try {
      const res = await fetch('/api/portals/approvals', { cache: 'no-store' });
      const json = await res.json();
      const raw = Array.isArray(json?.data) ? json.data : [];
      const pendingRetail = raw.filter((item: any) => {
        const typeStr = (item.type || '').toUpperCase();
        const roleStr = (item.requesterRole || '').toUpperCase();
        const titleStr = (item.title || '').toUpperCase();
        const isRetail =
          typeStr === 'RETAIL_STUDENT' ||
          typeStr.includes('RETAIL') ||
          roleStr === 'RETAIL_STUDENT' ||
          titleStr.includes('RETAIL STUDENT');
        const st = (item.currentStatus || item.status || 'PENDING').toUpperCase();
        const isPending = st === 'PENDING' || st === 'PENDING_APPROVAL';
        return isRetail && isPending;
      });
      setRetailApprovals(pendingRetail);
    } catch {
      // ignore
    } finally {
      setApprovalsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRetailApprovals();
  }, [fetchRetailApprovals]);

  const handleRetailApprovalAction = async (id: string, action: 'APPROVED' | 'REJECTED') => {
    setApprovalBusyId(id);
    try {
      const res = await fetch(`/api/portals/approvals/${encodeURIComponent(id)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        throw new Error(`Failed to ${action.toLowerCase()} registration`);
      }
      setSavedToast(
        action === 'APPROVED'
          ? 'Retail student registration approved.'
          : 'Retail student registration rejected.'
      );
      await fetchRetailApprovals();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to process approval action');
    } finally {
      setApprovalBusyId(null);
    }
  };

  // Courses & selection
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLanguage, setSelectedLanguage] = useState<string>('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedLevel, setSelectedLevel] = useState<string>('');
  const [expandedGroupId, setExpandedGroupId] = useState<'cefr' | 'jlpt' | 'topik'>('cefr');
  const [batchScheduleType, setBatchScheduleType] = useState<'WEEKDAY' | 'WEEKEND' | ''>('');
  const [manualSessionTarget, setManualSessionTarget] = useState<number>(80);

  // Syllabus
  const [syllabusOverview, setSyllabusOverview] = useState<string>('');
  const [syllabusPdfUrl, setSyllabusPdfUrl] = useState<string>('');
  const [syllabusPdfName, setSyllabusPdfName] = useState<string>('');
  const [syllabusUploading, setSyllabusUploading] = useState(false);
  const [tutorPlannerUrl, setTutorPlannerUrl] = useState<string>('');
  const [tutorPlannerName, setTutorPlannerName] = useState<string>('');
  const [tutorPlannerUploading, setTutorPlannerUploading] = useState(false);
  const [studentPlannerUrl, setStudentPlannerUrl] = useState<string>('');
  const [studentPlannerName, setStudentPlannerName] = useState<string>('');
  const [studentPlannerUploading, setStudentPlannerUploading] = useState(false);
  const [syllabusModules, setSyllabusModules] = useState<Array<{ id: string; title: string; subTopics: string[] }>>([]);

  // Session Planner and LSRW
  const [sessions, setSessions] = useState<CurriculumSessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionMode, setSessionMode] = useState<'SINGLE' | 'BULK_ZIP'>('SINGLE');
  const [activeModuleNumber, setActiveModuleNumber] = useState<number>(1);
  const [activeSessionNumber, setActiveSessionNumber] = useState<number>(1);
  const [extraSessionNumbers, setExtraSessionNumbers] = useState<number[]>([]);
  const [sessionTitle, setSessionTitle] = useState<string>('');
  const [blocks, setBlocks] = useState<SessionBlock[]>([]);
  const [lsrwDrafts, setLsrwDrafts] = useState<Record<LsrwSkillType, LsrwDraftItem[]>>(emptyAllLsrwDrafts);
  const [conceptDbId, setConceptDbId] = useState<string | undefined>(undefined);
  const [deletedLsrwIds, setDeletedLsrwIds] = useState<string[]>([]);

  // Student & Tutor resource uploading states
  const [studentResUploading, setStudentResUploading] = useState(false);
  const [weekendStudentResUploading, setWeekendStudentResUploading] = useState(false);
  const [tutorResUploading, setTutorResUploading] = useState(false);

  // TTS state
  const [ttsStateByKey, setTtsStateByKey] = useState<
    Record<string, { text: string; generating: boolean; error: string | null }>
  >({});

  // Bulk ZIP Import state
  const [bulkZipParsing, setBulkZipParsing] = useState(false);
  const [bulkZipFileName, setBulkZipFileName] = useState<string | null>(null);
  const [bulkZipSessions, setBulkZipSessions] = useState<ParsedZipSession[]>([]);
  const [unmatchedZipFiles, setUnmatchedZipFiles] = useState<string[]>([]);
  const [bulkZipError, setBulkZipError] = useState<string | null>(null);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkImportProgress, setBulkImportProgress] = useState<{ current: number; total: number } | null>(null);

  // Save & feedback
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedToast, setSavedToast] = useState('');
  const [saveSuccessModal, setSaveSuccessModal] = useState<{ title: string; subtitle: string } | null>(null);
  const [assessmentPreviewModal, setAssessmentPreviewModal] = useState<{
    title: string;
    sessionBadge: string;
    items: Array<{
      skill: LsrwSkillType;
      type: 'MCQ' | 'WRITTEN';
      prompt: string;
      options?: string[];
      correctIndex?: number;
      expectedAnswer?: string;
    }>;
  } | null>(null);
  const hydratedRef = useRef<boolean>(false);

  // Fetch courses
  useEffect(() => {
    fastFetch('/api/portals/courses', (json) => {
      if (json?.status === 'success' && Array.isArray(json.data)) {
        setCourses(json.data);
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

  const availableLanguages = useMemo(() => {
    const base = ['French', 'German', 'Spanish', 'Japanese', 'Korean', 'English'];
    const set = new Set<string>(base);
    filteredCourses.forEach((c) => {
      const lang = c.language?.name?.trim();
      if (lang) set.add(lang);
    });
    return Array.from(set);
  }, [filteredCourses]);

  const activeCourse = useMemo(
    () => (selectedCourseId ? filteredCourses.find((c) => c.id === selectedCourseId) || null : null),
    [filteredCourses, selectedCourseId]
  );

  const courseLevels = useMemo(() => {
    if (activeCourse) return getCourseLevels(activeCourse);
    if (selectedLanguage.toLowerCase() === 'japanese') return ['N5', 'N4', 'N3', 'N2', 'N1'];
    if (selectedLanguage.toLowerCase() === 'korean') {
      return ['TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6'];
    }
    return ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  }, [activeCourse, selectedLanguage]);

  // Auto-match courseId from selectedLanguage + selectedLevel (or fallback to clean language+level key)
  const editingCourseIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedLanguage || !selectedLevel) return;
    if (editingCourseIdRef.current) {
      editingCourseIdRef.current = null;
      return;
    }
    const langLower = selectedLanguage.toLowerCase();
    const levelLower = selectedLevel.toLowerCase();
    const langMatches = filteredCourses.filter((c) => {
      const cLang = (c.language?.name || '').toLowerCase();
      const cName = (c.name || '').toLowerCase();
      const cCode = (c.code || '').toLowerCase();
      return cLang === langLower || cName.includes(langLower) || cCode.includes(langLower);
    });
    const exactMatch =
      langMatches.find(
        (c) => (c.name || '').toLowerCase().includes(levelLower) || (c.code || '').toLowerCase().includes(levelLower)
      ) || langMatches[0];
    const nextCourseId =
      exactMatch?.id || `${langLower.replace(/\s+/g, '-')}-${levelLower.replace(/\s+/g, '-')}`;
    if (nextCourseId !== selectedCourseId) {
      setSelectedCourseId(nextCourseId);
    }
  }, [selectedLanguage, selectedLevel, filteredCourses]);

  // Reset level when language changes if current level not in courseLevels
  useEffect(() => {
    if (!selectedLanguage) return;
    if (!selectedLevel || !courseLevels.includes(selectedLevel)) {
      setSelectedLevel(courseLevels[0] || 'A1');
    }
  }, [selectedLanguage, courseLevels, selectedLevel]);

  // Auto-select the matching language group when selectedLevel changes
  useEffect(() => {
    if (!selectedLevel) return;
    const match = LEVEL_GROUPS.find((g) => g.levels.includes(selectedLevel));
    if (match) {
      setExpandedGroupId(match.id);
    }
  }, [selectedLevel]);

  // Load manual session target from localStorage
  useEffect(() => {
    if (!selectedCourseId || !selectedLevel) {
      setManualSessionTarget(0);
      return;
    }
    try {
      const saved = localStorage.getItem(`isml_session_target_${selectedCourseId}_${selectedLevel}`);
      setManualSessionTarget(saved ? Math.max(1, Number(saved) || 0) : 0);
    } catch {
      setManualSessionTarget(0);
    }
  }, [selectedCourseId, selectedLevel]);

  // Syllabus localStorage persistence
  const effectiveCourseKey = activeCourse?.id || selectedCourseId;
  const syllabusStorageKey = effectiveCourseKey
    ? `isml_syllabus_${effectiveCourseKey}_${selectedLevel || 'default'}`
    : '';
  const syllabusModulesStorageKey = effectiveCourseKey
    ? `isml_syllabus_modules_${effectiveCourseKey}_${selectedLevel || 'default'}`
    : '';

  useEffect(() => {
    if (!syllabusStorageKey) {
      setSyllabusOverview('');
      setSyllabusPdfUrl('');
      setSyllabusPdfName('');
      setTutorPlannerUrl('');
      setTutorPlannerName('');
      setStudentPlannerUrl('');
      setStudentPlannerName('');
      return;
    }
    try {
      const saved = localStorage.getItem(syllabusStorageKey) || '';
      setSyllabusOverview(saved);
      let foundPdfUrl = '';
      let foundPdfName = '';
      let foundTutorPlannerUrl = '';
      let foundTutorPlannerName = '';
      let foundStudentPlannerUrl = '';
      let foundStudentPlannerName = '';

      const match = saved.match(/Syllabus PDF:\s*([^\n(]+)\s*\((https?:\/\/[^)]+|\/[^)]+)\)/);
      if (match) {
        foundPdfName = match[1].trim();
        foundPdfUrl = match[2].trim();
      }
      const tutorMatch = saved.match(/Tutor Session Planner:\s*([^\n(]+)\s*\((https?:\/\/[^)]+|\/[^)]+)\)/);
      if (tutorMatch) {
        foundTutorPlannerName = tutorMatch[1].trim();
        foundTutorPlannerUrl = tutorMatch[2].trim();
      }
      const studentMatch = saved.match(/Student Session Planner:\s*([^\n(]+)\s*\((https?:\/\/[^)]+|\/[^)]+)\)/);
      if (studentMatch) {
        foundStudentPlannerName = studentMatch[1].trim();
        foundStudentPlannerUrl = studentMatch[2].trim();
      }
      if (!foundTutorPlannerUrl && !foundStudentPlannerUrl) {
        const legacyMatch = saved.match(/Master Session Planner:\s*([^\n(]+)\s*\((https?:\/\/[^)]+|\/[^)]+)\)/);
        if (legacyMatch) {
          foundTutorPlannerName = legacyMatch[1].trim();
          foundTutorPlannerUrl = legacyMatch[2].trim();
        }
      }

      // Fallback: hydrate from DB sessions if not in localStorage
      if (!foundPdfUrl || !foundTutorPlannerUrl || !foundStudentPlannerUrl) {
        for (const row of sessions) {
          if (row.skillType !== 'CONCEPT') continue;
          if (selectedLevel && (row.cefrLevel || '').toUpperCase() !== selectedLevel.toUpperCase()) continue;
          const rowCourseMatch =
            row.courseId === selectedCourseId ||
            (activeCourse && row.courseId === activeCourse.id) ||
            (selectedLanguage && String(row.courseId || '').toLowerCase().includes(selectedLanguage.toLowerCase())) ||
            (selectedLanguage && courses.some((c) => c.id === row.courseId && (c.language?.name || '').toLowerCase() === selectedLanguage.toLowerCase()));
          if (!rowCourseMatch) continue;

          const parsedBlocks = deserializeContentToBlocks(row.content, row.fileUrl);
          for (const b of parsedBlocks) {
            const t = (b.title || '').toLowerCase();
            if (!foundPdfUrl && b.fileUrl && t.includes('syllabus')) {
              foundPdfUrl = b.fileUrl;
              foundPdfName = b.fileName || b.title || 'Syllabus.pdf';
            }
            if (!foundTutorPlannerUrl && b.fileUrl && t.includes('tutor session planner')) {
              foundTutorPlannerUrl = b.fileUrl;
              foundTutorPlannerName = b.fileName || b.title || 'Tutor Session Planner';
            }
            if (!foundStudentPlannerUrl && b.fileUrl && t.includes('student session planner')) {
              foundStudentPlannerUrl = b.fileUrl;
              foundStudentPlannerName = b.fileName || b.title || 'Student Session Planner';
            }
            if (!foundTutorPlannerUrl && !foundStudentPlannerUrl && b.fileUrl && (t.includes('master session planner') || t.includes('planner'))) {
              foundTutorPlannerUrl = b.fileUrl;
              foundTutorPlannerName = b.fileName || b.title || 'Master Session Planner';
            }
          }
          if (foundPdfUrl && foundTutorPlannerUrl && foundStudentPlannerUrl) break;
        }
      }

      setSyllabusPdfName(foundPdfName);
      setSyllabusPdfUrl(foundPdfUrl);
      setTutorPlannerName(foundTutorPlannerName);
      setTutorPlannerUrl(foundTutorPlannerUrl);
      setStudentPlannerName(foundStudentPlannerName);
      setStudentPlannerUrl(foundStudentPlannerUrl);
    } catch {
      setSyllabusOverview('');
    }
  }, [syllabusStorageKey, sessions, selectedCourseId, selectedLevel, selectedLanguage, batchScheduleType]);

  useEffect(() => {
    if (!syllabusModulesStorageKey) {
      setSyllabusModules([]);
      return;
    }
    try {
      const saved = localStorage.getItem(syllabusModulesStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setSyllabusModules(parsed);
          return;
        }
      }
      setSyllabusModules([]);
    } catch {
      setSyllabusModules([]);
    }
  }, [syllabusModulesStorageKey]);

  useEffect(() => {
    if (!syllabusStorageKey && !syllabusModulesStorageKey) return;
    try {
      if (syllabusStorageKey) localStorage.setItem(syllabusStorageKey, syllabusOverview);
      if (syllabusModulesStorageKey) {
        localStorage.setItem(syllabusModulesStorageKey, JSON.stringify(syllabusModules));
      }
    } catch {
      // ignore storage errors
    }
  }, [syllabusOverview, syllabusModules, syllabusStorageKey, syllabusModulesStorageKey]);

  // Fetch curriculum sessions for selected course (or all courses when empty)
  const fetchSessions = useCallback(async (courseId: string) => {
    const cacheKey = `isml_am_curriculum_sessions_${courseId || 'all'}`;
    try {
      const cachedRaw = typeof window !== 'undefined' ? window.localStorage.getItem(cacheKey) : null;
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessions((prev) => (prev.length === 0 ? parsed : prev));
        }
      }
    } catch {
      // ignore cache parse errors
    }

    setLoadingSessions(true);
    try {
      const url = courseId
        ? `/api/portals/curriculum-sessions?courseId=${encodeURIComponent(courseId)}`
        : '/api/portals/curriculum-sessions';
      const res = await fetch(url, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.status === 'success' && Array.isArray(json.data)) {
        setSessions(json.data);
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(cacheKey, JSON.stringify(json.data));
          }
        } catch {
          // ignore storage quota errors
        }
      }
    } catch {
      // Keep existing/cached sessions on transient network error
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions(selectedCourseId || '');
  }, [selectedCourseId, fetchSessions]);

  // Sessions for selected level and batch schedule track
  const levelSessions = useMemo(
    () =>
      sessions.filter(
        (s) =>
          (!selectedLevel || s.cefrLevel === selectedLevel) &&
          (s.batchScheduleType || 'WEEKDAY') === batchScheduleType
      ),
    [sessions, selectedLevel, batchScheduleType]
  );

  // Grouped saved sessions & materials for Published Curriculum Library
  const groupedSavedSessions = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        courseId: string;
        cefrLevel: string;
        language: string;
        track: string;
        sessionNumber: number;
        sessionTitle: string;
        rowIds: string[];
        materials: SessionBlock[];
        lsrw: Record<
          LsrwSkillType,
          Array<{
            id: string;
            title: string;
            fileUrl: string;
            fileName: string;
            text: string;
            questions: LsrwQuestionItem[];
            referenceAudioUrl: string;
            speakingPrompt: string;
            assignmentLink: string;
          }>
        >;
      }
    >();

    sessions.forEach((row) => {
      if (tableTrackFilter !== 'ALL' && (row.batchScheduleType || 'WEEKDAY') !== tableTrackFilter) {
        return;
      }
      if (tableLangFilter !== 'ALL') {
        const cid = String(row.courseId || '').toLowerCase();
        const langMatch = cid.includes(tableLangFilter.toLowerCase()) ||
          courses.some((c) => c.id === row.courseId && (c.language?.name || '').toLowerCase() === tableLangFilter.toLowerCase());
        if (!langMatch) return;
      }
      const matchedCourse = courses.find((c) => c.id === row.courseId);
      const langName =
        matchedCourse?.language?.name ||
        availableLanguages.find((l) => String(row.courseId || '').toLowerCase().includes(l.toLowerCase())) ||
        '';
      const level = row.cefrLevel || (matchedCourse as any)?.level || '—';
      const track = (row.batchScheduleType || 'WEEKDAY').toUpperCase();
      const num = row.sessionNumber || 1;
      const key = `${langName}::${level}::${track}::${num}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          courseId: row.courseId || '',
          cefrLevel: level,
          language: langName,
          track,
          sessionNumber: num,
          sessionTitle: row.sessionTitle || `Session ${num}`,
          rowIds: [],
          materials: [],
          lsrw: {
            LISTENING: [],
            READING: [],
            WRITING: [],
            SPEAKING: [],
          },
        });
      }
      const group = map.get(key)!;
      if (row.id) group.rowIds.push(row.id);
      if (row.skillType === 'CONCEPT') {
        if (row.sessionTitle) group.sessionTitle = row.sessionTitle;
        const parsedBlocks = deserializeContentToBlocks(row.content, row.fileUrl);
        parsedBlocks.forEach((b) => {
          if (b.fileUrl || stripHtml(b.content) || b.videoUrl || b.assignmentLink) {
            group.materials.push(b);
          }
        });
      } else if (LSRW_KINDS.includes(row.skillType)) {
        const parsed = deserializeLsrwContent(row.content);
        group.lsrw[row.skillType].push({
          id: row.id,
          title: row.sessionTitle || '',
          fileUrl: row.fileUrl || '',
          fileName: row.fileUrl ? row.fileUrl.split('/').pop() || 'File' : '',
          text: parsed.text,
          questions: parsed.questions,
          referenceAudioUrl: parsed.referenceAudioUrl,
          speakingPrompt: row.speakingPrompt || '',
          assignmentLink: row.assignmentLink || '',
        });
      }
    });

    const levelOrder = getCourseLevels(activeCourse);
    return Array.from(map.values()).sort((a, b) => {
      const idxA = levelOrder.indexOf(a.cefrLevel);
      const idxB = levelOrder.indexOf(b.cefrLevel);
      if (idxA !== idxB) {
        if (idxA === -1) return 1;
        if (idxB === -1) return -1;
        return idxA - idxB;
      }
      return a.sessionNumber - b.sessionNumber;
    });
  }, [sessions, activeCourse, tableTrackFilter, tableLangFilter, courses]);

  const savedSessionLevels = useMemo(() => {
    const seen = new Set<string>();
    groupedSavedSessions.forEach((g) => seen.add(g.cefrLevel));
    return Array.from(seen);
  }, [groupedSavedSessions]);

  const filteredSavedSessions = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return groupedSavedSessions.filter((g) => {
      if (tableLevelFilter !== 'ALL' && g.cefrLevel !== tableLevelFilter) return false;
      if (!q) return true;
      const sBadge = `s${String(g.sessionNumber).padStart(2, '0')}`;
      return (
        g.sessionTitle.toLowerCase().includes(q) ||
        String(g.sessionNumber).includes(q) ||
        sBadge.includes(q) ||
        g.cefrLevel.toLowerCase().includes(q)
      );
    });
  }, [groupedSavedSessions, tableLevelFilter, tableSearch]);

  const SAVED_TABLE_PAGE_SIZE = 10;
  const savedTableTotalPages = Math.max(1, Math.ceil(filteredSavedSessions.length / SAVED_TABLE_PAGE_SIZE));
  const paginatedSavedSessions = useMemo(() => {
    const safePage = Math.min(tablePage, savedTableTotalPages);
    const start = (safePage - 1) * SAVED_TABLE_PAGE_SIZE;
    return filteredSavedSessions.slice(start, start + SAVED_TABLE_PAGE_SIZE);
  }, [filteredSavedSessions, tablePage, savedTableTotalPages]);

  useEffect(() => {
    setTablePage(1);
  }, [selectedCourseId, tableLevelFilter, tableSearch]);

  // Compute available session numbers
  const sessionNumbers = useMemo(() => {
    const nums = new Set<number>();
    const target = manualSessionTarget > 0 ? manualSessionTarget : activeCourse?.totalSessions || 1;
    for (let i = 1; i <= Math.max(1, target); i++) nums.add(i);
    levelSessions.forEach((s) => nums.add(s.sessionNumber));
    extraSessionNumbers.forEach((n) => nums.add(n));
    return Array.from(nums).sort((a, b) => a - b);
  }, [manualSessionTarget, activeCourse, levelSessions, extraSessionNumbers]);

  // Hydrate active session into editor state
  useEffect(() => {
    if (!selectedCourseId || !selectedLevel) return;
    const forSession = levelSessions.filter((s) => s.sessionNumber === activeSessionNumber);
    const conceptRow = forSession.find((s) => s.skillType === 'CONCEPT');
    const lsrwRows = forSession.filter((s) => s.skillType !== 'CONCEPT');

    setConceptDbId(conceptRow?.id);
    setSessionTitle(conceptRow?.sessionTitle || forSession[0]?.sessionTitle || `Session ${activeSessionNumber}`);
    setBlocks(deserializeContentToBlocks(conceptRow?.content, conceptRow?.fileUrl));

    const nextLsrw = emptyAllLsrwDrafts();
    LSRW_KINDS.forEach((skill) => {
      const matches = lsrwRows.filter((r) => r.skillType === skill);
      if (matches.length > 0) {
        nextLsrw[skill] = matches.map((m) => {
          const parsedContent = deserializeLsrwContent(m.content);
          return {
            localKey: makeLocalKey(),
            dbId: m.id,
            title: m.sessionTitle || '',
            content: parsedContent.text,
            fileName: m.fileUrl ? m.fileUrl.split('/').pop() || 'File' : '',
            fileUrl: m.fileUrl || '',
            uploading: false,
            assignmentLink: m.assignmentLink || '',
            speakingPrompt: m.speakingPrompt || '',
            questions: parsedContent.questions,
            referenceAudioUrl: parsedContent.referenceAudioUrl,
            referenceAudioName: parsedContent.referenceAudioUrl
              ? parsedContent.referenceAudioUrl.split('/').pop() || 'Reference Audio'
              : '',
            referenceAudioUploading: false,
          };
        });
      }
    });
    setLsrwDrafts(nextLsrw);
    setDeletedLsrwIds([]);
    hydratedRef.current = true;
  }, [selectedCourseId, selectedLevel, activeSessionNumber, levelSessions]);

  // Generic file upload helper
  const uploadFileToPortal = async (file: File): Promise<{ url: string; fileName: string } | null> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/portals/upload', { method: 'POST', body: fd });
    const json = await res.json();
    if (!res.ok || json.status !== 'success' || !json.url) {
      throw new Error(json.message || 'Upload failed');
    }
    return { url: json.url as string, fileName: file.name };
  };

  // Syllabus PDF upload
  const handleSyllabusPdfUpload = async (file: File) => {
    setSyllabusUploading(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadFileToPortal(file);
      if (uploaded) {
        setSyllabusPdfUrl(uploaded.url);
        setSyllabusPdfName(uploaded.fileName);
        setSyllabusOverview((prev) => {
          const line = `Syllabus PDF: ${uploaded.fileName} (${uploaded.url})`;
          return prev ? `${prev}\n\n${line}` : line;
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Syllabus PDF upload failed');
    } finally {
      setSyllabusUploading(false);
    }
  };

  // Tutor & Student Session Planner upload
  const handlePlannerUpload = async (file: File, role: 'TUTOR' | 'STUDENT') => {
    const isTutor = role === 'TUTOR';
    const label = isTutor ? 'Tutor Session Planner' : 'Student Session Planner';
    if (isTutor) setTutorPlannerUploading(true);
    else setStudentPlannerUploading(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadFileToPortal(file);
      if (uploaded) {
        if (isTutor) {
          setTutorPlannerUrl(uploaded.url);
          setTutorPlannerName(uploaded.fileName);
        } else {
          setStudentPlannerUrl(uploaded.url);
          setStudentPlannerName(uploaded.fileName);
        }
        setSyllabusOverview((prev) => {
          const line = `${label}: ${uploaded.fileName} (${uploaded.url})`;
          return prev ? `${prev}\n\n${line}` : line;
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `${label} upload failed`);
    } finally {
      if (isTutor) setTutorPlannerUploading(false);
      else setStudentPlannerUploading(false);
    }
  };

  // Student (Weekday / Weekend) / Tutor resource upload
  const handleSessionResourceUpload = async (
    role: 'STUDENT_WEEKDAY' | 'STUDENT_WEEKEND' | 'TUTOR',
    file: File
  ) => {
    const setter =
      role === 'STUDENT_WEEKDAY'
        ? setStudentResUploading
        : role === 'STUDENT_WEEKEND'
          ? setWeekendStudentResUploading
          : setTutorResUploading;
    const kind: BlockKind = role === 'TUTOR' ? 'GRAMMAR' : 'KEY_CONCEPT';
    const label =
      role === 'STUDENT_WEEKDAY'
        ? 'Weekday Student PDF'
        : role === 'STUDENT_WEEKEND'
          ? 'Weekend Student PDF'
          : 'Tutor Deck';
    setter(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadFileToPortal(file);
      if (uploaded) {
        setBlocks((prev) => {
          const filtered = prev.filter((b) =>
            role === 'STUDENT_WEEKDAY'
              ? b.title !== label && b.title !== 'Student Resource'
              : b.title !== label
          );
          return [
            ...filtered,
            {
              localKey: makeLocalKey(),
              kind,
              title: label,
              content: '',
              fileName: uploaded.fileName,
              fileUrl: uploaded.url,
              uploading: false,
              videoUrl: '',
              assignmentLink: '',
              speakingPrompt: '',
            },
          ];
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `${label} upload failed`);
    } finally {
      setter(false);
    }
  };

  // LSRW file upload
  const handleLsrwFileUpload = async (skill: LsrwSkillType, localKey: string, file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const isListeningDoc = skill === 'LISTENING' && LISTENING_DOC_EXTS.has(ext);
    const isListeningAudio = skill === 'LISTENING' && LISTENING_AUDIO_EXTS.has(ext);

    if (skill === 'LISTENING' && !isListeningDoc && !isListeningAudio) {
      setTtsStateByKey((prev) => ({
        ...prev,
        [localKey]: {
          ...(prev[localKey] || { text: '', generating: false, error: null }),
          error:
            'Unsupported file type. Upload an audio file (.mp3, .wav, .ogg, .m4a, .aac, .webm) or a script document (.docx, .txt, .md).',
        },
      }));
      return;
    }

    setLsrwDrafts((prev) => ({
      ...prev,
      [skill]: prev[skill].map((item) =>
        item.localKey === localKey ? { ...item, uploading: true, convertingDoc: isListeningDoc } : item
      ),
    }));

    if (skill === 'LISTENING') {
      setTtsStateByKey((prev) => ({
        ...prev,
        [localKey]: {
          ...(prev[localKey] || { text: '', generating: false, error: null }),
          generating: isListeningDoc ? true : Boolean(prev[localKey]?.generating),
          error: null,
        },
      }));
    }

    try {
      if (isListeningDoc) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('language', selectedLanguage || activeCourse?.language?.code || activeCourse?.language?.name || 'en');
        const res = await fetch('/api/portals/tts-listening-from-file', {
          method: 'POST',
          body: fd,
        });
        const json = await res.json();
        if (!res.ok || json.status !== 'success' || !json.url) {
          throw new Error(json.message || 'Failed to convert document to MP3');
        }

        const baseName = file.name.replace(/\.[^.]+$/, '') || 'listening-tts';
        const mp3FileName = json.fileName || `${baseName}.mp3`;
        const extractedText = typeof json.extractedText === 'string' ? json.extractedText : '';

        setLsrwDrafts((prev) => ({
          ...prev,
          LISTENING: prev.LISTENING.map((item) =>
            item.localKey === localKey
              ? {
                  ...item,
                  uploading: false,
                  convertingDoc: false,
                  fileUrl: json.url,
                  fileName: mp3FileName,
                  content: extractedText || item.content,
                }
              : item
          ),
        }));

        setTtsStateByKey((prev) => ({
          ...prev,
          [localKey]: {
            text: extractedText,
            generating: false,
            error: null,
          },
        }));
        return;
      }

      const uploaded = await uploadFileToPortal(file);
      if (uploaded) {
        setLsrwDrafts((prev) => ({
          ...prev,
          [skill]: prev[skill].map((item) =>
            item.localKey === localKey
              ? { ...item, uploading: false, convertingDoc: false, fileUrl: uploaded.url, fileName: uploaded.fileName }
              : item
          ),
        }));
      }
    } catch (err) {
      const errMessage = err instanceof Error ? err.message : 'File upload failed';
      if (skill === 'LISTENING') {
        setTtsStateByKey((prev) => ({
          ...prev,
          [localKey]: {
            ...(prev[localKey] || { text: '', generating: false, error: null }),
            generating: false,
            error: errMessage,
          },
        }));
      } else {
        setErrorMsg(errMessage);
      }
      setLsrwDrafts((prev) => ({
        ...prev,
        [skill]: prev[skill].map((item) =>
          item.localKey === localKey ? { ...item, uploading: false, convertingDoc: false } : item
        ),
      }));
    }
  };

  // Text-to-MP3 for Listening
  const handleGenerateListeningTts = async (localKey: string) => {
    const current = ttsStateByKey[localKey] || { text: '', generating: false, error: null };
    const text = current.text.trim();
    if (!text) {
      setTtsStateByKey((prev) => ({
        ...prev,
        [localKey]: { ...current, error: 'Please paste a listening script or dialogue first.' },
      }));
      return;
    }

    setTtsStateByKey((prev) => ({
      ...prev,
      [localKey]: { ...current, generating: true, error: null },
    }));

    try {
      const res = await fetch('/api/portals/tts-listening', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          language: selectedLanguage || activeCourse?.language?.code || activeCourse?.language?.name || 'en',
        }),
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success' || !json.url) {
        throw new Error(json.message || 'Failed to generate MP3');
      }

      setLsrwDrafts((prev) => ({
        ...prev,
        LISTENING: prev.LISTENING.map((item) =>
          item.localKey === localKey
            ? {
                ...item,
                fileUrl: json.url,
                fileName: 'listening-tts.mp3',
                content: item.content?.trim() ? item.content : text,
              }
            : item
        ),
      }));

      setTtsStateByKey((prev) => ({
        ...prev,
        [localKey]: { ...current, generating: false, error: null },
      }));
    } catch (err) {
      setTtsStateByKey((prev) => ({
        ...prev,
        [localKey]: {
          ...current,
          generating: false,
          error: err instanceof Error ? err.message : 'TTS generation failed',
        },
      }));
    }
  };

  // Bulk ZIP: Download Sample Template
  const handleDownloadSampleZip = async () => {
    const zip = new JSZip();
    const readmeContent = [
      'ISML Curriculum Bulk ZIP Import - Strict Naming Convention',
      '==========================================================',
      '',
      'Folder structure: S01/, S02/, ... S80/',
      '',
      'Required / Supported files inside each SXX/ folder:',
      '  - S01_student_resource.pdf',
      '  - S01_listening.mp3  (or S01_listening.txt for Auto-TTS)',
      '  - S01_speaking.pdf',
      '  - S01_reading.pdf',
      '  - S01_writing.pdf',
      '  - S01_listening_questions.csv  (or S01_speaking_questions.csv, S01_reading_questions.csv, S01_writing_questions.csv, or S01_lsrw_questions.csv)',
      '  - S01_tutor_deck.pptx  (optional)',
      '',
      'Replace S01 with the matching 2-digit session number (S02, S03, etc.).',
    ].join('\n');

    const sampleListeningCsv = (greetingPrompt: string) =>
      [
        'type,prompt,option_a,option_b,option_c,option_d,correct_answer',
        `MCQ,"${greetingPrompt.replace(/"/g, '""')}",Bonjour,Bonsoir,Salut,Au revoir,A`,
        'WRITTEN,"Write a short sentence summarizing what you heard.",,,,,',
      ].join('\n');

    const sampleWritingCsv = () =>
      [
        'type,prompt,option_a,option_b,option_c,option_d,correct_answer',
        'WRITTEN,"Write 5 sentences introducing yourself.",,,,,',
        'MCQ,"Which closing is formal in French?",Salut,Cordialement,Coucou,Bisous,B',
      ].join('\n');

    zip.file('README_NAMING_RULES.txt', readmeContent);

    const s1 = zip.folder('S01');
    s1?.file(
      'S01_listening.txt',
      'Bonjour! Je m appelle Marie. Comment allez-vous aujourd hui?\nTres bien, merci!'
    );
    s1?.file('S01_listening_questions.csv', sampleListeningCsv("What is Marie's greeting?"));
    s1?.file('S01_writing_questions.csv', sampleWritingCsv());
    s1?.file('README_NAMING_RULES.txt', readmeContent);

    const s2 = zip.folder('S02');
    s2?.file('S02_listening.txt', 'Ou est la gare? Elle est tout droit, a gauche.');
    s2?.file('S02_listening_questions.csv', sampleListeningCsv('Where is the train station?'));
    s2?.file('S02_writing_questions.csv', sampleWritingCsv());
    s2?.file('README_NAMING_RULES.txt', readmeContent);

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeCourse?.code || 'curriculum'}-${selectedLevel || 'A1'}-template.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Bulk ZIP: Parse uploaded ZIP
  const handleBulkZipFile = async (file: File) => {
    setBulkZipParsing(true);
    setBulkZipError(null);
    setBulkZipFileName(file.name);
    setBulkZipSessions([]);
    setUnmatchedZipFiles([]);

    try {
      const zip = await JSZip.loadAsync(file);
      const map = new Map<number, Partial<Record<ZipSlotKey, ZipSlotFile[]>>>();
      const questionEntries: Array<{
        sessionNumber: number;
        skill: LsrwSkillType | null;
        entry: JSZip.JSZipObject;
      }> = [];
      const unmatched: string[] = [];

      zip.forEach((relativePath, entry) => {
        if (entry.dir) return;
        if (relativePath.startsWith('__MACOSX/') || relativePath.endsWith('.DS_Store')) return;
        const parts = relativePath.split('/').filter(Boolean);
        const fileName = parts[parts.length - 1];
        const lower = fileName.toLowerCase();
        if (lower === 'readme_naming_rules.txt') return;

        if (parts.length < 2) {
          unmatched.push(relativePath);
          return;
        }
        const folderName = parts[parts.length - 2];
        const numMatch = folderName.match(/(\d+)/);
        if (!numMatch) {
          unmatched.push(relativePath);
          return;
        }
        const sessionNumber = parseInt(numMatch[1], 10);
        if (!sessionNumber || sessionNumber < 1) {
          unmatched.push(relativePath);
          return;
        }

        if (lower.endsWith('.csv')) {
          let csvSkill: LsrwSkillType | null = null;
          if (lower.includes('listening')) csvSkill = 'LISTENING';
          else if (lower.includes('speaking')) csvSkill = 'SPEAKING';
          else if (lower.includes('reading')) csvSkill = 'READING';
          else if (lower.includes('writing')) csvSkill = 'WRITING';

          if (
            csvSkill ||
            lower === 'lsrw_questions.csv' ||
            lower.endsWith('_lsrw_questions.csv')
          ) {
            questionEntries.push({ sessionNumber, skill: csvSkill, entry });
            if (!map.has(sessionNumber)) map.set(sessionNumber, {});
            return;
          }
        }

        let slot: ZipSlotKey | null = null;
        if (lower.includes('listening')) slot = 'listening';
        else if (lower.includes('speaking')) slot = 'speaking';
        else if (lower.includes('reading')) slot = 'reading';
        else if (lower.includes('writing')) slot = 'writing';
        else if (lower.includes('student')) slot = 'student_resource';
        else if (lower.includes('tutor')) slot = 'tutor_deck';

        if (!slot) {
          unmatched.push(relativePath);
          return;
        }
        const existing = map.get(sessionNumber) || {};
        const list = existing[slot] || [];
        list.push({
          fileName,
          isTxt: lower.endsWith('.txt'),
          isDocx: lower.endsWith('.docx'),
          isMd: lower.endsWith('.md'),
          entry,
        });
        existing[slot] = list;
        map.set(sessionNumber, existing);
      });

      const parseCsvRows = (text: string): string[][] => {
        const rows: string[][] = [];
        let row: string[] = [];
        let field = '';
        let inQuotes = false;

        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (inQuotes) {
            if (ch === '"') {
              if (text[i + 1] === '"') {
                field += '"';
                i++;
              } else {
                inQuotes = false;
              }
            } else {
              field += ch;
            }
          } else if (ch === '"') {
            inQuotes = true;
          } else if (ch === ',') {
            row.push(field.trim());
            field = '';
          } else if (ch === '\r' || ch === '\n') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(field.trim());
            if (row.some((cell) => cell !== '')) rows.push(row);
            row = [];
            field = '';
          } else {
            field += ch;
          }
        }
        row.push(field.trim());
        if (row.some((cell) => cell !== '')) rows.push(row);
        return rows;
      };

      const parseCorrectIndex = (raw: string): number => {
        const val = raw.trim().toUpperCase();
        if (val === 'A' || val === '1') return 0;
        if (val === 'B' || val === '2') return 1;
        if (val === 'C' || val === '3') return 2;
        if (val === 'D' || val === '4') return 3;
        return 0;
      };

      const questionsMap = new Map<number, Partial<Record<LsrwSkillType, LsrwQuestionItem[]>>>();
      for (const qEntry of questionEntries) {
        try {
          const rawCsv = await qEntry.entry.async('string');
          const rows = parseCsvRows(rawCsv.replace(/^\uFEFF/, ''));
          if (rows.length < 2) continue;

          const headers = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
          const col = (name: string) => headers.indexOf(name);
          const skillIdx = col('skill');
          const typeIdx = col('type');
          const promptIdx = col('prompt');
          const optAIdx = col('option_a');
          const optBIdx = col('option_b');
          const optCIdx = col('option_c');
          const optDIdx = col('option_d');
          const ansIdx = col('correct_answer');

          if (promptIdx === -1) continue;

          const bySkill = questionsMap.get(qEntry.sessionNumber) || {};
          for (let r = 1; r < rows.length; r++) {
            const cells = rows[r];
            const prompt = (cells[promptIdx] || '').trim();
            if (!prompt) continue;

            const rowSkillRaw = skillIdx !== -1 ? (cells[skillIdx] || '').trim().toUpperCase() : '';
            const targetSkill = (
              LSRW_KINDS.includes(rowSkillRaw as LsrwSkillType)
                ? rowSkillRaw
                : qEntry.skill
            ) as LsrwSkillType | null;
            if (!targetSkill || !LSRW_KINDS.includes(targetSkill)) continue;

            const rawType = typeIdx !== -1 ? (cells[typeIdx] || '').trim().toUpperCase() : 'WRITTEN';
            const qType: 'MCQ' | 'WRITTEN' = rawType === 'MCQ' ? 'MCQ' : 'WRITTEN';
            const item: LsrwQuestionItem =
              qType === 'MCQ'
                ? {
                    id: makeLocalKey(),
                    type: 'MCQ',
                    prompt,
                    options: [
                      optAIdx !== -1 ? cells[optAIdx] || '' : '',
                      optBIdx !== -1 ? cells[optBIdx] || '' : '',
                      optCIdx !== -1 ? cells[optCIdx] || '' : '',
                      optDIdx !== -1 ? cells[optDIdx] || '' : '',
                    ],
                    correctIndex: ansIdx !== -1 ? parseCorrectIndex(cells[ansIdx] || '') : 0,
                  }
                : {
                    id: makeLocalKey(),
                    type: 'WRITTEN',
                    prompt,
                  };

            bySkill[targetSkill] = [...(bySkill[targetSkill] || []), item];
          }
          questionsMap.set(qEntry.sessionNumber, bySkill);
        } catch {
          // Ignore malformed CSV in ZIP
        }
      }

      const parsed: ParsedZipSession[] = Array.from(map.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([sessionNumber, slots]) => ({
          sessionNumber,
          slots,
          questionsBySkill: questionsMap.get(sessionNumber),
        }));

      setUnmatchedZipFiles(unmatched);
      if (parsed.length === 0) {
        setBulkZipError('No valid S01/..S80/ folders with LSRW/resource files found in ZIP.');
      } else {
        setBulkZipSessions(parsed);
      }
    } catch (err) {
      setBulkZipError(err instanceof Error ? err.message : 'Failed to parse ZIP file');
    } finally {
      setBulkZipParsing(false);
    }
  };

  // Bulk ZIP: Confirm & Import with Auto-TTS
  const handleConfirmBulkZipImport = async () => {
    if (!selectedCourseId || !selectedLevel || bulkZipSessions.length === 0) return;
    setBulkImporting(true);
    setBulkImportProgress({ current: 0, total: bulkZipSessions.length });
    setErrorMsg('');

    try {
      for (let idx = 0; idx < bulkZipSessions.length; idx++) {
        const item = bulkZipSessions[idx];
        setBulkImportProgress({ current: idx + 1, total: bulkZipSessions.length });

        const conceptBlocks: SessionBlock[] = [];
        const slots = item.slots;
        const savedSkillsWithQuestions = new Set<LsrwSkillType>();

        for (const [slotKey, slotFiles] of Object.entries(slots) as Array<[ZipSlotKey, ZipSlotFile[]]>) {
          if (!slotFiles || slotFiles.length === 0) continue;
          for (const slotFile of slotFiles) {

          if (slotKey === 'listening' && (slotFile.isTxt || slotFile.isDocx || slotFile.isMd)) {
            let textContent = '';
            let mp3Url = '';
            if (slotFile.isTxt) {
              textContent = (await slotFile.entry.async('string')).trim();
              if (textContent) {
                const ttsRes = await fetch('/api/portals/tts-listening', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    text: textContent,
                    language: selectedLanguage || activeCourse?.language?.code || activeCourse?.language?.name || 'en',
                  }),
                });
                const ttsJson = await ttsRes.json();
                if (ttsRes.ok && ttsJson.status === 'success' && ttsJson.url) {
                  mp3Url = ttsJson.url;
                }
              }
            } else {
              const blob = await slotFile.entry.async('blob');
              const fileObj = new File([blob], slotFile.fileName);
              const fd = new FormData();
              fd.append('file', fileObj);
              fd.append('language', selectedLanguage || activeCourse?.language?.code || activeCourse?.language?.name || 'en');
              const ttsRes = await fetch('/api/portals/tts-listening-from-file', {
                method: 'POST',
                body: fd,
              });
              const ttsJson = await ttsRes.json();
              if (ttsRes.ok && ttsJson.status === 'success' && ttsJson.url) {
                mp3Url = ttsJson.url;
                if (typeof ttsJson.extractedText === 'string') {
                  textContent = ttsJson.extractedText.trim();
                }
              }
            }
            const skillQuestions = !savedSkillsWithQuestions.has('LISTENING')
              ? item.questionsBySkill?.LISTENING || []
              : [];
            savedSkillsWithQuestions.add('LISTENING');
            await fetch('/api/portals/curriculum-sessions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                courseId: selectedCourseId,
                cefrLevel: selectedLevel,
                sessionNumber: item.sessionNumber,
                sessionTitle: `Session ${item.sessionNumber}`,
                skillType: 'LISTENING',
                content: serializeLsrwContent(textContent, skillQuestions),
                fileUrl: mp3Url || null,
              }),
            });
          } else if (
            slotKey === 'listening' ||
            slotKey === 'reading' ||
            slotKey === 'writing' ||
            slotKey === 'speaking'
          ) {
            const skillType = slotKey.toUpperCase() as LsrwSkillType;
            let fileUrl = '';
            let textContent = '';
            if (slotFile.isTxt) {
              textContent = (await slotFile.entry.async('string')).trim();
            } else {
              const blob = await slotFile.entry.async('blob');
              const fileObj = new File([blob], slotFile.fileName);
              const fd = new FormData();
              fd.append('file', fileObj);
              const res = await fetch('/api/portals/upload', { method: 'POST', body: fd });
              const json = await res.json();
              if (res.ok && json.status === 'success' && json.url) {
                fileUrl = json.url;
              }
            }
            const skillQuestions = !savedSkillsWithQuestions.has(skillType)
              ? item.questionsBySkill?.[skillType] || []
              : [];
            savedSkillsWithQuestions.add(skillType);
            await fetch('/api/portals/curriculum-sessions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                courseId: selectedCourseId,
                cefrLevel: selectedLevel,
                sessionNumber: item.sessionNumber,
                sessionTitle: `Session ${item.sessionNumber}`,
                skillType,
                content: serializeLsrwContent(textContent, skillQuestions),
                fileUrl: fileUrl || null,
              }),
            });
          } else if (slotKey === 'student_resource' || slotKey === 'tutor_deck') {
            const blob = await slotFile.entry.async('blob');
            const fileObj = new File([blob], slotFile.fileName);
            const fd = new FormData();
            fd.append('file', fileObj);
            const res = await fetch('/api/portals/upload', { method: 'POST', body: fd });
            const json = await res.json();
            if (res.ok && json.status === 'success' && json.url) {
              conceptBlocks.push({
                localKey: makeLocalKey(),
                kind: slotKey === 'student_resource' ? 'KEY_CONCEPT' : 'GRAMMAR',
                title: slotKey === 'student_resource' ? 'Student Resource' : 'Tutor Deck',
                content: '',
                fileName: slotFile.fileName,
                fileUrl: json.url,
                uploading: false,
                videoUrl: '',
                assignmentLink: '',
                speakingPrompt: '',
              });
            }
          }
          }
        }

        // Save any LSRW skills that only had questions in lsrw_questions.json without a separate file
        if (item.questionsBySkill) {
          for (const skillType of LSRW_KINDS) {
            const qs = item.questionsBySkill[skillType];
            if (qs && qs.length > 0 && !savedSkillsWithQuestions.has(skillType)) {
              await fetch('/api/portals/curriculum-sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  courseId: selectedCourseId,
                  cefrLevel: selectedLevel,
                  sessionNumber: item.sessionNumber,
                  sessionTitle: `Session ${item.sessionNumber}`,
                  skillType,
                  content: serializeLsrwContent('', qs),
                  fileUrl: null,
                }),
              });
            }
          }
        }

        if (conceptBlocks.length > 0) {
          await fetch('/api/portals/curriculum-sessions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              courseId: selectedCourseId,
              cefrLevel: selectedLevel,
              sessionNumber: item.sessionNumber,
              sessionTitle: `Session ${item.sessionNumber}`,
              skillType: 'CONCEPT',
              content: serializeBlocksToContent(conceptBlocks),
            }),
          });
        }
      }

      await fetchSessions(selectedCourseId);
      setSavedToast(`Imported ${bulkZipSessions.length} sessions from ZIP!`);
      setSaveSuccessModal({
        title: 'Bulk Curriculum Imported & Saved!',
        subtitle: `${bulkZipSessions.length} session(s) for ${activeCourse?.name || activeCourse?.code || 'Course'} (${selectedLevel}) are now live for Tutors & Students.`,
      });
      setTimeout(() => setSavedToast(''), 4000);
      setBulkZipSessions([]);
      setBulkZipFileName(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk ZIP import failed');
    } finally {
      setBulkImporting(false);
      setBulkImportProgress(null);
    }
  };

  // Save current session & LSRW
  const handleSaveAndPublish = async () => {
    if (!selectedCourseId || !selectedLevel) {
      setErrorMsg('Please select a Course and Level first.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');

    try {
      const blocksToSave = [...blocks];
      if (activeSessionNumber === 1) {
        const plannerEntries = [
          { url: tutorPlannerUrl, name: tutorPlannerName, title: 'Tutor Session Planner', audience: 'TUTOR' },
          { url: studentPlannerUrl, name: studentPlannerName, title: 'Student Session Planner', audience: 'STUDENT' },
        ];
        for (const entry of plannerEntries) {
          if (!entry.url) continue;
          const existingIdx = blocksToSave.findIndex((b) => b.title === entry.title);
          const plannerBlock: SessionBlock = {
            localKey: existingIdx >= 0 ? blocksToSave[existingIdx].localKey : makeLocalKey(),
            kind: 'KEY_CONCEPT',
            title: entry.title,
            audience: entry.audience,
            content: '',
            fileName: entry.name || entry.title,
            fileUrl: entry.url,
            uploading: false,
            videoUrl: '',
            assignmentLink: '',
            speakingPrompt: '',
          };
          if (existingIdx >= 0) {
            blocksToSave[existingIdx] = plannerBlock;
          } else {
            blocksToSave.push(plannerBlock);
          }
        }
      }

      const deletedIdSet = new Set<string>(deletedLsrwIds);
      const savedRows: CurriculumSessionItem[] = [];

      const tasks: Promise<void>[] = [];

      // 1. Delete removed LSRW items in parallel
      for (const id of deletedLsrwIds) {
        tasks.push(
          fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(() => undefined)
        );
      }

      // 2. Save or delete CONCEPT row in parallel
      const hasConcept = blocksToSave.length > 0 || sessionTitle.trim().length > 0;
      if (hasConcept) {
        const url = conceptDbId
          ? `/api/portals/curriculum-sessions/${encodeURIComponent(conceptDbId)}`
          : '/api/portals/curriculum-sessions';
        const method = conceptDbId ? 'PUT' : 'POST';
        tasks.push(
          (async () => {
            const res = await fetch(url, {
              method,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                courseId: selectedCourseId,
                cefrLevel: selectedLevel,
                batchScheduleType,
                sessionNumber: activeSessionNumber,
                sessionTitle: sessionTitle.trim() || `Session ${activeSessionNumber}`,
                skillType: 'CONCEPT',
                content: serializeBlocksToContent(blocksToSave),
              }),
            });
            const j = await res.json().catch(() => ({}));
            if (!res.ok) {
              throw new Error(j.message || 'Failed to save session resources');
            }
            if (j?.data?.id) savedRows.push(j.data);
          })()
        );
      } else if (conceptDbId) {
        deletedIdSet.add(conceptDbId);
        tasks.push(
          fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(conceptDbId)}`, {
            method: 'DELETE',
          }).then(() => undefined)
        );
      }

      // 3. Save/delete all LSRW items in parallel
      for (const skill of LSRW_KINDS) {
        for (const item of lsrwDrafts[skill]) {
          const populated = isLsrwPopulated(item);
          if (!populated && item.dbId) {
            const delId = item.dbId;
            deletedIdSet.add(delId);
            tasks.push(
              fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(delId)}`, {
                method: 'DELETE',
              }).then(() => undefined)
            );
            continue;
          }
          if (!populated) continue;

          const url = item.dbId
            ? `/api/portals/curriculum-sessions/${encodeURIComponent(item.dbId)}`
            : '/api/portals/curriculum-sessions';
          const method = item.dbId ? 'PUT' : 'POST';
          tasks.push(
            (async () => {
              const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  courseId: selectedCourseId,
                  cefrLevel: selectedLevel,
                  batchScheduleType,
                  sessionNumber: activeSessionNumber,
                  sessionTitle: item.title.trim() || sessionTitle.trim() || `Session ${activeSessionNumber}`,
                  skillType: skill,
                  content: serializeLsrwContent(item.content, item.questions, item.referenceAudioUrl),
                  fileUrl: item.fileUrl || null,
                  assignmentLink: item.assignmentLink || null,
                  speakingPrompt: item.speakingPrompt || null,
                }),
              });
              const j = await res.json().catch(() => ({}));
              if (!res.ok) {
                throw new Error(j.message || `Failed to save ${skill}`);
              }
              if (j?.data?.id) savedRows.push(j.data);
            })()
          );
        }
      }

      await Promise.all(tasks);
      setDeletedLsrwIds([]);
      if (savedRows.length > 0 || deletedIdSet.size > 0) {
        setSessions((prev) => {
          const byId = new Map<string, CurriculumSessionItem>();
          for (const row of prev) {
            if (!deletedIdSet.has(row.id)) byId.set(row.id, row);
          }
          for (const row of savedRows) {
            byId.set(row.id, row);
          }
          const next = Array.from(byId.values());
          try {
            if (typeof window !== 'undefined') {
              window.localStorage.setItem(
                `isml_am_curriculum_sessions_${selectedCourseId}`,
                JSON.stringify(next)
              );
            }
          } catch {
            // ignore storage quota errors
          }
          return next;
        });
      }
      void fetchSessions(selectedCourseId);

      const publishedLabel = sessionTitle.trim() || `Session ${activeSessionNumber}`;
      setSavedToast(`Session ${activeSessionNumber} (${selectedLevel}) saved & published!`);
      setSaveSuccessModal({
        title: 'Session Saved & Published!',
        subtitle: `${publishedLabel} (${selectedLevel}) is now live for Tutors & Students.`,
      });
      setTimeout(() => setSavedToast(''), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save curriculum');
    } finally {
      setSubmitting(false);
    }
  };

  const weekdayStudentResourceBlock = blocks.find(
    (b) => b.title === 'Weekday Student PDF' || b.title === 'Student Resource'
  );
  const weekendStudentResourceBlock = blocks.find((b) => b.title === 'Weekend Student PDF');
  const tutorResourceBlock = blocks.find((b) => b.title === 'Tutor Deck');

  const isAudioUrl = (url?: string, name?: string) =>
    Boolean(url && (url.startsWith('data:audio') || /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(name || url)));

  const openMaterialPreview = (b: SessionBlock, sessionLabel: string) => {
    if (b.fileUrl) {
      setPreviewDoc({
        url: b.fileUrl,
        fileName: b.fileName || b.title,
        title: `${sessionLabel} — ${b.title || b.fileName || 'Material'}`,
      });
      return;
    }
    const textBody = stripHtml(b.content) || b.videoUrl || b.assignmentLink || '';
    setPreviewDoc({
      url: `data:text/plain;charset=utf-8,${encodeURIComponent(textBody || 'No preview content available.')}`,
      fileName: `${(b.title || 'material').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
      title: `${sessionLabel} — ${b.title || 'Material'}`,
    });
  };

  const openLsrwPreview = (
    skill: LsrwSkillType,
    items: Array<{
      title: string;
      fileUrl: string;
      fileName: string;
      text: string;
      questions: LsrwQuestionItem[];
      referenceAudioUrl: string;
      speakingPrompt: string;
      assignmentLink: string;
    }>,
    sessionLabel: string
  ) => {
    const docItem = items.find((it) => it.fileUrl && !isAudioUrl(it.fileUrl, it.fileName));
    if (docItem) {
      setPreviewDoc({
        url: docItem.fileUrl,
        fileName: docItem.fileName || `${skill.toLowerCase()}`,
        title: `${sessionLabel} — ${LSRW_META[skill].label}`,
      });
      return;
    }

    const lines: string[] = [];
    items.forEach((it, idx) => {
      if (items.length > 1) lines.push(`=== ${LSRW_META[skill].label} #${idx + 1} ===`);
      if (it.title) lines.push(`Title: ${it.title}`);
      if (it.speakingPrompt) lines.push(`Speaking Prompt:\n${it.speakingPrompt}`);
      if (it.text) lines.push(stripHtml(it.text));
      if (it.assignmentLink) lines.push(`Assignment Link: ${it.assignmentLink}`);
      if (it.questions.length > 0) {
        lines.push('\nQuestions:');
        it.questions.forEach((q, qIdx) => {
          lines.push(`${qIdx + 1}. [${q.type}] ${q.prompt}`);
          if (q.options && q.options.length > 0) {
            q.options.forEach((opt, oIdx) => {
              const mark = q.correctIndex === oIdx ? ' (Correct)' : '';
              lines.push(`   ${String.fromCharCode(65 + oIdx)}. ${opt}${mark}`);
            });
          }
        });
      }
      lines.push('');
    });

    const fallbackAudio = items.find((it) => it.fileUrl)?.fileUrl || items.find((it) => it.referenceAudioUrl)?.referenceAudioUrl;
    if (lines.join('').trim() === '' && fallbackAudio) {
      setPreviewDoc({
        url: fallbackAudio,
        fileName: items.find((it) => it.fileUrl)?.fileName || 'audio.mp3',
        title: `${sessionLabel} — ${LSRW_META[skill].label}`,
      });
      return;
    }

    setLsrwPreview({
      title: `${sessionLabel} — ${LSRW_META[skill].label}`,
      skill,
      items,
    });
  };

  const canGoNext =
    (step === 1 && Boolean(selectedLanguage && selectedLevel && batchScheduleType)) ||
    (step === 2 && Boolean(syllabusPdfUrl && (tutorPlannerUrl || studentPlannerUrl))) ||
    (step === 3 && sessions.length > 0);

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] min-h-screen pb-24 space-y-4 sm:space-y-5 font-sans">
      {/* Compact Header */}
      <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (activeTab !== 'curriculum') {
                setActiveTab('curriculum');
              } else if (step > 1) {
                setStep((s) => Math.max(1, s - 1));
              } else {
                window.location.href = '/academic-manager/dashboard';
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-black text-[#0D1B3E] tracking-tight">
              Curriculum Builder
            </h1>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
              4-step guided setup for courses, syllabus, sessions &amp; LSRW.
            </p>
          </div>
        </div>
        {activeCourse && selectedLevel && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black text-[#0D1B3E] self-start sm:self-auto shrink-0">
            <span>{activeCourse.code}</span>
            <span className="text-[#0D1B3E]/50">•</span>
            <span>{selectedLevel}</span>
          </div>
        )}
      </div>

      {/* Top-Level Tab Switcher (only on Step 1 / Home or Published tab) */}
      {(activeTab !== 'curriculum' || step === 1) && (
        <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('curriculum')}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border-2 border-[#0D1B3E] text-xs sm:text-sm font-black transition-all cursor-pointer ${
            activeTab === 'curriculum'
              ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]'
              : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E]'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Curriculum Builder</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('published')}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border-2 border-[#0D1B3E] text-xs sm:text-sm font-black transition-all cursor-pointer ${
            activeTab === 'published'
              ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]'
              : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E]'
          }`}
        >
          <Library className="w-4 h-4" />
          <span>Saved Sessions &amp; Materials</span>
          {groupedSavedSessions.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]">
              {groupedSavedSessions.length}
            </span>
          )}
        </button>
        </div>
      )}

      {activeTab === 'published' && (
        <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
          {/* Header & Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-xl font-black text-[#0D1B3E]">
                Published Curriculum Library
              </h2>
              <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
                View all saved sessions, preview uploaded materials in-app, and play Listening audio directly.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={tableLangFilter}
                onChange={(e) => setTableLangFilter(e.target.value)}
                aria-label="Filter by language"
                className="min-h-[38px] px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] text-xs font-extrabold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              >
                <option value="ALL">All Languages</option>
                {availableLanguages.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
              <div className="inline-flex rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-1 gap-1 shrink-0">
                {(['ALL', 'WEEKDAY', 'WEEKEND'] as const).map((trk) => (
                  <button
                    key={trk}
                    type="button"
                    onClick={() => setTableTrackFilter(trk)}
                    className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                      tableTrackFilter === trk
                        ? 'bg-[#0D1B3E] text-[#FEF3C7]'
                        : 'text-[#0D1B3E] hover:bg-[#FEF3C7]'
                    }`}
                  >
                    {trk === 'ALL' ? 'All Tracks' : trk === 'WEEKDAY' ? 'Weekday' : 'Weekend'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => fetchSessions('')}
                disabled={loadingSessions}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold text-[#0D1B3E] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSessions ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* Filters: Level Pills + Search */}
          {(
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTableLevelFilter('ALL')}
                  className={`px-3 py-1 rounded-full border-2 border-[#0D1B3E] text-xs font-black cursor-pointer transition-colors ${
                    tableLevelFilter === 'ALL'
                      ? 'bg-[#0D1B3E] text-[#FFFDF5]'
                      : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  All Levels ({groupedSavedSessions.length})
                </button>
                {savedSessionLevels.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setTableLevelFilter(lvl)}
                    className={`px-3 py-1 rounded-full border-2 border-[#0D1B3E] text-xs font-black cursor-pointer transition-colors ${
                      tableLevelFilter === lvl
                        ? 'bg-[#F59E0B] text-[#0D1B3E]'
                        : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Search S01 or title..."
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] text-xs sm:text-sm font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>
                <span className="inline-flex items-center px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF3C7] text-xs font-black text-[#0D1B3E] whitespace-nowrap shadow-[2px_2px_0px_#0D1B3E]">
                  {filteredSavedSessions.length} {filteredSavedSessions.length === 1 ? 'session' : 'sessions'}
                </span>
              </div>
            </div>
          )}

          {/* Content States */}
          {loadingSessions && sessions.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-[#0D1B3E]/75">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading saved sessions &amp; materials...</span>
            </div>
          ) : filteredSavedSessions.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-[#0D1B3E]/40 bg-[#FEF9E7] py-12 px-4 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-[#0D1B3E]/50 mx-auto" />
              <p className="text-sm font-black text-[#0D1B3E]">
                {groupedSavedSessions.length === 0
                  ? 'No saved sessions yet for this course'
                  : 'No sessions match your current filter'}
              </p>
              <p className="text-xs font-medium text-[#0D1B3E]/70">
                {groupedSavedSessions.length === 0
                  ? 'Use the Curriculum Builder to create and publish sessions, and they will appear here.'
                  : 'Try clearing your search or switching back to All Levels.'}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#FEF3C7] border-b-2 border-[#0D1B3E] text-[#0D1B3E] font-black uppercase text-[11px] tracking-wider">
                      <th className="py-3.5 px-4">Session</th>
                      <th className="py-3.5 px-4">Session Materials</th>
                      <th className="py-3.5 px-4">Listening Audio</th>
                      <th className="py-3.5 px-4">R / W / S</th>
                      <th className="py-3.5 px-4">Assessments</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0D1B3E]/15 bg-[#FFFDF5]">
                    {paginatedSavedSessions.map((group) => {
                      const sBadge = `S${String(group.sessionNumber).padStart(2, '0')}`;
                      const sessionLabel = `${sBadge} (${group.cefrLevel}): ${group.sessionTitle}`;
                      const listeningItems = group.lsrw.LISTENING;
                      const audioUrl =
                        listeningItems.find((it) => isAudioUrl(it.fileUrl, it.fileName))?.fileUrl ||
                        listeningItems.find((it) => Boolean(it.referenceAudioUrl))?.referenceAudioUrl ||
                        '';
                      const hasListeningDocOrScript = listeningItems.some(
                        (it) =>
                          (it.fileUrl && !isAudioUrl(it.fileUrl, it.fileName)) ||
                          Boolean(stripHtml(it.text)) ||
                          it.questions.length > 0
                      );
                      const seenMat = new Set<string>();
                      const uniqueMaterials = group.materials.filter((m) => {
                        const key = `${m.title || ''}|${m.fileName || ''}|${m.fileUrl || ''}`;
                        if (seenMat.has(key)) return false;
                        seenMat.add(key);
                        return true;
                      });
                      const isDeleting = deletingSessionKey === group.key;

                      return (
                        <tr key={group.key} className="hover:bg-[#FEF9E7]/80 transition-colors align-middle">
                          <td className="py-4 px-4">
                            <div className="flex items-start gap-3 min-w-[210px]">
                              <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#F59E0B] border-2 border-[#0D1B3E] text-xs font-black text-[#0D1B3E] shrink-0 shadow-[1px_1px_0px_#0D1B3E]">
                                {sBadge}
                              </span>
                              <div className="space-y-1 min-w-0">
                                <div className="font-black text-[#0D1B3E] leading-snug">{group.sessionTitle}</div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {group.language && (
                                    <span className="inline-block px-2 py-0.5 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[10px] font-black text-[#0D1B3E]">
                                      {group.language}
                                    </span>
                                  )}
                                  <span className="inline-block px-2 py-0.5 rounded-full bg-[#E0F2FE] border border-[#0D1B3E] text-[10px] font-black text-[#0D1B3E]">
                                    {group.cefrLevel}
                                  </span>
                                  {group.track && (
                                    <span className="inline-block px-2 py-0.5 rounded-full bg-[#D1FAE5] border border-[#0D1B3E] text-[10px] font-black text-[#0D1B3E]">
                                      {group.track === 'WEEKEND' ? 'Weekend' : 'Weekday'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-4 px-4">
                            {uniqueMaterials.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5 max-w-[280px]">
                                {uniqueMaterials.map((m) => {
                                  const label = m.title || m.fileName || 'Material';
                                  return (
                                    <button
                                      key={m.localKey}
                                      type="button"
                                      onClick={() => openMaterialPreview(m, sessionLabel)}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FEF9E7] hover:bg-[#FEF3C7] border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] cursor-pointer transition-colors"
                                    >
                                      <Eye className="w-3 h-3 shrink-0" />
                                      <span className="truncate max-w-[160px]">{label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-[#0D1B3E]/40">—</span>
                            )}
                          </td>

                          <td className="py-4 px-4">
                            {audioUrl || hasListeningDocOrScript ? (
                              <div className="flex flex-col gap-1.5">
                                {audioUrl && <audio controls src={audioUrl} className="h-8 w-44" />}
                                {hasListeningDocOrScript && (
                                  <button
                                    type="button"
                                    onClick={() => openLsrwPreview('LISTENING', listeningItems, sessionLabel)}
                                    className="self-start inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDE9FE] hover:bg-[#F59E0B] border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] cursor-pointer transition-colors"
                                  >
                                    <Headphones className="w-3 h-3" />
                                    <span>Script</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-[#0D1B3E]/40">—</span>
                            )}
                          </td>

                          <td className="py-4 px-4">
                            <div className="flex flex-wrap gap-1.5">
                              {(['READING', 'WRITING', 'SPEAKING'] as const).map((skill) => {
                                const items = group.lsrw[skill];
                                if (items.length === 0) return null;
                                const qCount = items.reduce((sum, it) => sum + it.questions.length, 0);
                                const Icon = LSRW_META[skill].icon;
                                return (
                                  <button
                                    key={skill}
                                    type="button"
                                    onClick={() => openLsrwPreview(skill, items, sessionLabel)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] cursor-pointer transition-colors"
                                  >
                                    <Icon className="w-3 h-3 shrink-0" />
                                    <span>{LSRW_META[skill].label}</span>
                                    <span className="px-1.5 py-0.2 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[10px] font-black">
                                      {qCount > 0 ? `${qCount} Q` : items.length}
                                    </span>
                                  </button>
                                );
                              })}
                              {group.lsrw.READING.length === 0 &&
                                group.lsrw.WRITING.length === 0 &&
                                group.lsrw.SPEAKING.length === 0 && (
                                  <span className="text-xs font-semibold text-[#0D1B3E]/40">—</span>
                                )}
                            </div>
                          </td>

                          <td className="py-4 px-4">
                            {(() => {
                              const allSkills: LsrwSkillType[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING'];
                              const modalItems: Array<{
                                skill: LsrwSkillType;
                                type: 'MCQ' | 'WRITTEN';
                                prompt: string;
                                options?: string[];
                                correctIndex?: number;
                                expectedAnswer?: string;
                              }> = [];
                              let mcqCount = 0;
                              let writtenCount = 0;
                              for (const sk of allSkills) {
                                for (const it of group.lsrw[sk]) {
                                  for (const q of it.questions) {
                                    if (q.type === 'MCQ') {
                                      mcqCount += 1;
                                      modalItems.push({
                                        skill: sk,
                                        type: 'MCQ',
                                        prompt: q.prompt,
                                        options: q.options || [],
                                        correctIndex: q.correctIndex,
                                      });
                                    } else {
                                      writtenCount += 1;
                                      modalItems.push({
                                        skill: sk,
                                        type: 'WRITTEN',
                                        prompt: q.prompt,
                                        expectedAnswer: q.expectedAnswer,
                                      });
                                    }
                                  }
                                }
                              }
                              const totalQ = mcqCount + writtenCount;
                              if (totalQ === 0) {
                                return <span className="text-xs font-semibold text-[#0D1B3E]/40">—</span>;
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAssessmentPreviewModal({
                                      title: sessionLabel,
                                      sessionBadge: sBadge,
                                      items: modalItems,
                                    })
                                  }
                                  className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#D1FAE5] hover:bg-[#A7F3D0] border border-[#0D1B3E] text-[11px] font-black text-[#0D1B3E] cursor-pointer transition-colors"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                                  <span>
                                    {mcqCount > 0 ? `${mcqCount} MCQ${mcqCount > 1 ? 's' : ''}` : ''}
                                    {mcqCount > 0 && writtenCount > 0 ? ' • ' : ''}
                                    {writtenCount > 0 ? `${writtenCount} Written` : ''}
                                  </span>
                                </button>
                              );
                            })()}
                          </td>

                          <td className="py-4 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (group.courseId) {
                                    if (
                                      (group.language && group.language !== selectedLanguage) ||
                                      group.cefrLevel !== selectedLevel
                                    ) {
                                      editingCourseIdRef.current = group.courseId;
                                    }
                                    setSelectedCourseId(group.courseId);
                                  }
                                  setSelectedLevel(group.cefrLevel);
                                  setActiveSessionNumber(group.sessionNumber);
                                  if (group.language) setSelectedLanguage(group.language);
                                  if (group.track === 'WEEKDAY' || group.track === 'WEEKEND') {
                                    setBatchScheduleType(group.track);
                                  }
                                  if (group.sessionTitle) setSessionTitle(group.sessionTitle);
                                  if (group.materials && group.materials.length > 0) {
                                    setBlocks(group.materials);
                                  }
                                  setActiveTab('curriculum');
                                  setStep(2);
                                }}
                                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteSavedSession(group)}
                                aria-label={`Delete ${sBadge}`}
                                className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#FEE2E2] hover:bg-[#FECACA] text-[#991B1B] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black cursor-pointer disabled:opacity-50"
                              >
                                {isDeleting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {paginatedSavedSessions.map((group) => {
                  const sBadge = `S${String(group.sessionNumber).padStart(2, '0')}`;
                  const sessionLabel = `${sBadge} (${group.cefrLevel}): ${group.sessionTitle}`;
                  const listeningItems = group.lsrw.LISTENING;
                  const audioUrl =
                    listeningItems.find((it) => isAudioUrl(it.fileUrl, it.fileName))?.fileUrl ||
                    listeningItems.find((it) => Boolean(it.referenceAudioUrl))?.referenceAudioUrl ||
                    '';
                  const hasListeningDocOrScript = listeningItems.some(
                    (it) =>
                      (it.fileUrl && !isAudioUrl(it.fileUrl, it.fileName)) ||
                      Boolean(stripHtml(it.text)) ||
                      it.questions.length > 0
                  );
                  const seenMat = new Set<string>();
                  const uniqueMaterials = group.materials.filter((m) => {
                    const key = `${m.title || ''}|${m.fileName || ''}|${m.fileUrl || ''}`;
                    if (seenMat.has(key)) return false;
                    seenMat.add(key);
                    return true;
                  });
                  const isDeleting = deletingSessionKey === group.key;

                  return (
                    <div
                      key={group.key}
                      className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="px-2.5 py-1 rounded-lg bg-[#F59E0B] border-2 border-[#0D1B3E] text-xs font-black text-[#0D1B3E] shrink-0">
                            {sBadge}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-black text-[#0D1B3E] leading-snug">
                              {group.sessionTitle}
                            </div>
                            <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#E0F2FE] border border-[#0D1B3E] text-[10px] font-black text-[#0D1B3E]">
                              {group.cefrLevel}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (group.courseId) {
                                if (
                                  (group.language && group.language !== selectedLanguage) ||
                                  group.cefrLevel !== selectedLevel
                                ) {
                                  editingCourseIdRef.current = group.courseId;
                                }
                                setSelectedCourseId(group.courseId);
                              }
                              setSelectedLevel(group.cefrLevel);
                              setActiveSessionNumber(group.sessionNumber);
                              if (group.language) setSelectedLanguage(group.language);
                              if (group.track === 'WEEKDAY' || group.track === 'WEEKEND') {
                                setBatchScheduleType(group.track);
                              }
                              if (group.sessionTitle) setSessionTitle(group.sessionTitle);
                              if (group.materials && group.materials.length > 0) {
                                setBlocks(group.materials);
                              }
                              setActiveTab('curriculum');
                              setStep(2);
                            }}
                            className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeleteSavedSession(group)}
                            aria-label={`Delete ${sBadge}`}
                            className="min-h-[34px] inline-flex items-center justify-center px-2.5 py-1 rounded-xl bg-[#FEE2E2] hover:bg-[#FECACA] text-[#991B1B] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black cursor-pointer disabled:opacity-50"
                          >
                            {isDeleting ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {uniqueMaterials.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                            Session Materials
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {uniqueMaterials.map((m) => (
                              <button
                                key={m.localKey}
                                type="button"
                                onClick={() => openMaterialPreview(m, sessionLabel)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FEF9E7] hover:bg-[#FEF3C7] border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] cursor-pointer"
                              >
                                <Eye className="w-3 h-3 shrink-0" />
                                <span>{m.title || m.fileName || 'Material'}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {(audioUrl || hasListeningDocOrScript) && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                            Listening Audio
                          </div>
                          {audioUrl && <audio controls src={audioUrl} className="h-8 w-full max-w-xs" />}
                          {hasListeningDocOrScript && (
                            <button
                              type="button"
                              onClick={() => openLsrwPreview('LISTENING', listeningItems, sessionLabel)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDE9FE] hover:bg-[#F59E0B] border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] cursor-pointer"
                            >
                              <Headphones className="w-3 h-3" />
                              <span>Script</span>
                            </button>
                          )}
                        </div>
                      )}

                      {(group.lsrw.READING.length > 0 ||
                        group.lsrw.WRITING.length > 0 ||
                        group.lsrw.SPEAKING.length > 0) && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                            R / W / S
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {(['READING', 'WRITING', 'SPEAKING'] as const).map((skill) => {
                              const items = group.lsrw[skill];
                              if (items.length === 0) return null;
                              const qCount = items.reduce((sum, it) => sum + it.questions.length, 0);
                              const Icon = LSRW_META[skill].icon;
                              return (
                                <button
                                  key={skill}
                                  type="button"
                                  onClick={() => openLsrwPreview(skill, items, sessionLabel)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] cursor-pointer"
                                >
                                  <Icon className="w-3 h-3 shrink-0" />
                                  <span>{LSRW_META[skill].label}</span>
                                  <span className="px-1.5 py-0.2 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[10px] font-black">
                                    {qCount > 0 ? `${qCount} Q` : items.length}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Pagination */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2">
                <div className="text-xs font-bold text-[#0D1B3E]/75">
                  Showing {(Math.min(tablePage, savedTableTotalPages) - 1) * SAVED_TABLE_PAGE_SIZE + 1}–
                  {Math.min(Math.min(tablePage, savedTableTotalPages) * SAVED_TABLE_PAGE_SIZE, filteredSavedSessions.length)} of{' '}
                  {filteredSavedSessions.length} saved sessions
                </div>
                {savedTableTotalPages > 1 && (
                  <div className="inline-flex items-center gap-2 self-end sm:self-auto">
                    <button
                      type="button"
                      disabled={tablePage <= 1}
                      onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                      className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7] text-xs font-extrabold text-[#0D1B3E] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <span className="text-xs font-black text-[#0D1B3E]">
                      Page {Math.min(tablePage, savedTableTotalPages)} / {savedTableTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={tablePage >= savedTableTotalPages}
                      onClick={() => setTablePage((p) => Math.min(savedTableTotalPages, p + 1))}
                      className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7] text-xs font-extrabold text-[#0D1B3E] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'approvals' && (
        <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#0D1B3E]">
                Pending Retail Student Registrations
              </h2>
              <p className="text-xs text-[#0D1B3E]/75 font-medium mt-0.5">
                Review and approve or reject incoming retail student registration requests.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchRetailApprovals}
              disabled={approvalsLoading}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold text-[#0D1B3E] cursor-pointer disabled:opacity-50 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${approvalsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {approvalsLoading && retailApprovals.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-[#0D1B3E]/70">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading pending retail student registrations...</span>
            </div>
          ) : retailApprovals.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-[#0D1B3E]/40 bg-[#FEF9E7] py-12 px-4 text-center space-y-1.5">
              <UserCheck className="w-8 h-8 text-[#0D1B3E]/50 mx-auto" />
              <p className="text-sm font-black text-[#0D1B3E]">No pending retail student registrations</p>
              <p className="text-xs font-medium text-[#0D1B3E]/70">All retail student requests have been processed.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border-2 border-[#0D1B3E]">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#FEF3C7] border-b-2 border-[#0D1B3E] text-[#0D1B3E] font-black uppercase text-[11px] tracking-wider">
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Course</th>
                    <th className="py-3 px-4">Batch</th>
                    <th className="py-3 px-4">Requested At</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0D1B3E]/15">
                  {retailApprovals.map((item) => {
                    const name = item.studentName || item.name || item.requestedBy || item.title || '—';
                    const email = item.email || item.studentEmail || item.details?.email || item.metadata?.email || '—';
                    const phone = item.phone || item.mobile || item.studentPhone || item.details?.phone || item.metadata?.phone || '—';
                    const course =
                      item.courseName ||
                      (typeof item.course === 'string' ? item.course : item.course?.name) ||
                      item.details?.courseName ||
                      item.metadata?.courseName ||
                      '—';
                    const batch =
                      item.batchName ||
                      (typeof item.batch === 'string' ? item.batch : item.batch?.name) ||
                      item.details?.batchName ||
                      item.metadata?.batchName ||
                      '—';
                    const requestedAt = item.createdAt ? new Date(item.createdAt).toLocaleString() : '—';
                    const isBusy = approvalBusyId === item.id;

                    return (
                      <tr key={item.id} className="hover:bg-[#FEF9E7] transition-colors">
                        <td className="py-3 px-4 font-extrabold text-[#0D1B3E] whitespace-nowrap">{name}</td>
                        <td className="py-3 px-4 text-[#0D1B3E]/80 whitespace-nowrap">{email}</td>
                        <td className="py-3 px-4 text-[#0D1B3E]/80 whitespace-nowrap">{phone}</td>
                        <td className="py-3 px-4 font-semibold text-[#0D1B3E] whitespace-nowrap">{course}</td>
                        <td className="py-3 px-4 font-semibold text-[#0D1B3E] whitespace-nowrap">{batch}</td>
                        <td className="py-3 px-4 text-[#0D1B3E]/70 whitespace-nowrap">{requestedAt}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRetailApprovalAction(item.id, 'APPROVED')}
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#D1FAE5] hover:bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRetailApprovalAction(item.id, 'REJECTED')}
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border-2 border-[#0D1B3E] bg-[#FCE7F3] hover:bg-[#F59E0B] text-[#0D1B3E] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5" />
                              )}
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'curriculum' && (
        <>
          {/* Top Stepper Bar */}
          <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3 sm:p-4 shadow-[3px_3px_0px_#0D1B3E]">
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
              {WIZARD_STEPS.map((s) => {
                const isActive = step === s.id;
                const isCompleted = step > s.id;
                const step1Done = Boolean(selectedLanguage && selectedLevel && batchScheduleType);
                const step2Done = step1Done && Boolean(syllabusPdfUrl && (tutorPlannerUrl || studentPlannerUrl));
                const step3Done = step2Done && sessions.length > 0;
                const clickable =
                  s.id <= step ||
                  (s.id === 2 && step1Done) ||
                  (s.id === 3 && step2Done) ||
                  (s.id === 4 && step3Done);
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={!clickable}
                    onClick={() => clickable && setStep(s.id)}
                    className={`min-h-[44px] min-w-0 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-2.5 px-1.5 sm:px-3 py-2 rounded-xl border-2 border-[#0D1B3E] text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      isActive
                        ? 'bg-[#FEF3C7] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                        : isCompleted
                          ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                          : 'bg-[#FEF9E7] text-[#0D1B3E]/70 hover:bg-[#FEF3C7]/60'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full border border-[#0D1B3E] flex items-center justify-center text-xs font-black shrink-0 ${
                        isActive
                          ? 'bg-[#F59E0B] text-[#0D1B3E]'
                          : isCompleted
                            ? 'bg-[#0D1B3E] text-[#FFFDF5]'
                            : 'bg-[#FFFDF5] text-[#0D1B3E]'
                      }`}
                    >
                      {isCompleted ? <Check className="w-3.5 h-3.5" /> : s.id}
                    </span>
                    <span className="text-[11px] sm:text-xs font-extrabold leading-tight text-center sm:text-left">
                      <span className="sm:hidden">{s.short}</span>
                      <span className="hidden sm:inline">{s.title}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Alerts */}
          {errorMsg && (
            <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#0D1B3E] bg-[#FCE7F3] shadow-[2px_2px_0px_#0D1B3E] px-4 py-3 text-xs sm:text-sm font-bold text-[#0D1B3E]">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button type="button" onClick={() => setErrorMsg('')} className="p-1 hover:bg-[#FFFDF5] rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {savedToast && (
            <div className="flex items-center gap-2 rounded-xl border-2 border-[#0D1B3E] bg-[#D1FAE5] shadow-[2px_2px_0px_#0D1B3E] px-4 py-3 text-xs sm:text-sm font-extrabold text-[#0D1B3E]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedToast}</span>
            </div>
          )}

          {/* STEP 1: Course & Level */}
          {step === 1 && (
            <div className="space-y-4 sm:space-y-5">
              <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-base font-black text-[#0D1B3E]">1. Choose Language</h2>
                    <p className="text-xs font-medium text-[#0D1B3E]/70 mt-0.5">
                      Pick the language you want to build or edit.
                    </p>
                  </div>
                  {selectedLanguage && selectedLevel && activeCourse && (
                    <span className="self-start sm:self-auto text-[11px] font-black text-[#0D1B3E] bg-[#D1FAE5] border-2 border-[#0D1B3E] px-2.5 py-1 rounded-full">
                      Linked: {activeCourse.code || activeCourse.name}
                    </span>
                  )}
                </div>

                {loading ? (
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0D1B3E]/70 py-8 justify-center">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading languages...
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {availableLanguages.map((lang) => {
                      const selected = selectedLanguage === lang;
                      return (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => {
                            setSelectedLanguage(lang);
                            const l = lang.toLowerCase();
                            if (l.includes('japanese')) {
                              setExpandedGroupId('jlpt');
                            } else if (l.includes('korean')) {
                              setExpandedGroupId('topik');
                            } else {
                              setExpandedGroupId('cefr');
                            }
                            setSelectedLevel('');
                          }}
                          className={`min-h-[44px] min-w-0 w-full text-left p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                            selected
                              ? 'bg-[#FEF3C7] ring-2 ring-[#F59E0B] shadow-[3px_3px_0px_#0D1B3E]'
                              : 'bg-[#FEF9E7] hover:bg-[#FEF3C7]/60 shadow-[2px_2px_0px_#0D1B3E]'
                          }`}
                        >
                          <div className="font-extrabold text-sm text-[#0D1B3E]">{lang}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedLanguage && (
                <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-5">
                  <div>
                    <h2 className="text-base font-black text-[#0D1B3E]">2. Select Level</h2>
                    <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">Choose the proficiency level for {selectedLanguage}.</p>
                  </div>

                  {(() => {
                    const l = selectedLanguage.toLowerCase();
                    const targetGroupId = l.includes('japanese') ? 'jlpt' : l.includes('korean') ? 'topik' : 'cefr';
                    const activeGroup = LEVEL_GROUPS.find((g) => g.id === targetGroupId) || LEVEL_GROUPS[0];
                    const visibleLevels = activeGroup.levels.filter((lvl) => courseLevels.includes(lvl));
                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-[#0D1B3E]">{activeGroup.label}</span>
                          <span className="text-[11px] font-bold text-[#0D1B3E]/60">({activeGroup.range})</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {visibleLevels.map((lvl) => {
                            const active = selectedLevel === lvl;
                            return (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => setSelectedLevel(lvl)}
                                className={`min-h-[40px] min-w-[54px] px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                                  active
                                    ? activeGroup.pillActive
                                    : 'bg-[#FEF9E7] border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                                }`}
                              >
                                {lvl}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* 3. Select Batch Schedule Track (Weekday vs Weekend) */}
                  <div className="pt-4 border-t-2 border-[#0D1B3E]/15 space-y-2.5">
                    <div>
                      <h3 className="text-sm font-black text-[#0D1B3E]">3. Select Batch Schedule Track</h3>
                      <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">
                        Choose whether you are configuring the Weekday or Weekend syllabus &amp; materials for {selectedLanguage} ({selectedLevel}).
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setBatchScheduleType('WEEKDAY')}
                        className={`text-left p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                          batchScheduleType === 'WEEKDAY'
                            ? 'bg-[#E0F2FE] ring-2 ring-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]'
                            : 'bg-[#FEF9E7] hover:bg-[#FEF3C7]/60 shadow-[2px_2px_0px_#0D1B3E]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-sm text-[#0D1B3E]">Weekday (Mon–Fri)</span>
                          {batchScheduleType === 'WEEKDAY' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#0D1B3E] text-[#FEF3C7]">Selected</span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-[#0D1B3E]/70 mt-1">1 hr/day • Separate Weekday Syllabus &amp; Student PDF</p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setBatchScheduleType('WEEKEND')}
                        className={`text-left p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                          batchScheduleType === 'WEEKEND'
                            ? 'bg-[#FCE7F3] ring-2 ring-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]'
                            : 'bg-[#FEF9E7] hover:bg-[#FEF3C7]/60 shadow-[2px_2px_0px_#0D1B3E]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-sm text-[#0D1B3E]">Weekend (Sat–Sun)</span>
                          {batchScheduleType === 'WEEKEND' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#0D1B3E] text-[#FEF3C7]">Selected</span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-[#0D1B3E]/70 mt-1">2.5 hrs/day • Separate Weekend Syllabus &amp; Student PDF</p>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Syllabus */}
          {step === 2 && (
            <div className="space-y-4 sm:space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
                  <div>
                    <h2 className="text-base font-black text-[#0D1B3E]">Master Syllabus</h2>
                    <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">
                      Upload the official syllabus PDF for {activeCourse?.code} ({selectedLevel}).
                    </p>
                  </div>

                  <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] p-6 cursor-pointer transition-colors">
                    <input
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleSyllabusPdfUpload(f);
                      }}
                    />
                    {syllabusUploading ? (
                      <Loader2 className="w-7 h-7 text-[#0D1B3E] animate-spin mb-2" />
                    ) : (
                      <Upload className="w-7 h-7 text-[#0D1B3E] mb-2" />
                    )}
                    <span className="text-sm font-extrabold text-[#0D1B3E]">
                      {syllabusUploading ? 'Uploading Syllabus PDF...' : 'Click to upload Syllabus PDF'}
                    </span>
                    <span className="text-xs font-semibold text-[#0D1B3E]/70 mt-0.5">PDF up to 25MB</span>
                  </label>

                  {syllabusPdfUrl && renderSmartFilePreview(
                    syllabusPdfUrl,
                    syllabusPdfName || 'Syllabus.pdf',
                    () => {
                      setSyllabusPdfUrl('');
                      setSyllabusPdfName('');
                    },
                    () => setPreviewDoc({
                      url: syllabusPdfUrl,
                      fileName: syllabusPdfName || 'Syllabus.pdf',
                      title: syllabusPdfName || 'Syllabus PDF',
                    })
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    {
                      role: 'TUTOR' as const,
                      title: 'Tutor Session Planner (PDF / XLSX)',
                      subtitle: `Upload the tutor session planner for ${activeCourse?.code} (${selectedLevel}).`,
                      url: tutorPlannerUrl,
                      name: tutorPlannerName,
                      uploading: tutorPlannerUploading,
                      defaultName: 'Tutor Session Planner',
                      onClear: () => {
                        setTutorPlannerUrl('');
                        setTutorPlannerName('');
                      },
                    },
                    {
                      role: 'STUDENT' as const,
                      title: 'Student Session Planner (PDF / XLSX)',
                      subtitle: `Upload the student session planner for ${activeCourse?.code} (${selectedLevel}).`,
                      url: studentPlannerUrl,
                      name: studentPlannerName,
                      uploading: studentPlannerUploading,
                      defaultName: 'Student Session Planner',
                      onClear: () => {
                        setStudentPlannerUrl('');
                        setStudentPlannerName('');
                      },
                    },
                  ].map((planner) => (
                    <div key={planner.role} className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
                      <div>
                        <h2 className="text-base font-black text-[#0D1B3E]">{planner.title}</h2>
                        <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">{planner.subtitle}</p>
                      </div>

                      <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] p-6 cursor-pointer transition-colors">
                        <input
                          type="file"
                          accept=".pdf,.xlsx,.xls"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handlePlannerUpload(f, planner.role);
                          }}
                        />
                        {planner.uploading ? (
                          <Loader2 className="w-7 h-7 text-[#0D1B3E] animate-spin mb-2" />
                        ) : (
                          <Upload className="w-7 h-7 text-[#0D1B3E] mb-2" />
                        )}
                        <span className="text-sm font-extrabold text-[#0D1B3E] text-center">
                          {planner.uploading ? `Uploading ${planner.defaultName}...` : `Click to upload ${planner.defaultName}`}
                        </span>
                        <span className="text-xs font-semibold text-[#0D1B3E]/70 mt-0.5">PDF or XLSX up to 25MB</span>
                      </label>

                      {planner.url && renderSmartFilePreview(
                        planner.url,
                        planner.name || planner.defaultName,
                        planner.onClear,
                        () => setPreviewDoc({
                          url: planner.url,
                          fileName: planner.name || planner.defaultName,
                          title: planner.name || planner.defaultName,
                        })
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Session Planner and LSRW */}
          {step === 3 && (
            <div className="space-y-4 sm:space-y-5">
              {false ? (
                <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h2 className="text-base font-black text-[#0D1B3E]">Bulk ZIP Import with Auto-TTS</h2>
                      <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">
                        Upload a ZIP with <code className="bg-[#FEF3C7] border border-[#0D1B3E]/30 px-1 rounded">Session_01/</code> folders.{' '}
                        <code className="bg-[#FEF3C7] border border-[#0D1B3E]/30 px-1 rounded">listening.txt</code> auto-converts to MP3.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadSampleZip}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold text-[#0D1B3E] cursor-pointer self-start"
                    >
                      <Download className="w-4 h-4" /> Download Sample Template (.zip)
                    </button>
                  </div>

                  <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-3 text-xs text-[#0D1B3E] space-y-1.5">
                    <div className="font-black text-[#0D1B3E]">Strict Naming Convention</div>
                    <div>
                      <span className="font-extrabold">Folders:</span>{' '}
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01/</code>,{' '}
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S02/</code>, ...{' '}
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S80/</code>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-extrabold">Files:</span>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_student_resource.pdf</code>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_listening.mp3</code>
                      <span className="text-[#0D1B3E]/70">(or</span>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_listening.txt</code>
                      <span className="text-[#0D1B3E]/70">)</span>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_speaking.pdf</code>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_reading.pdf</code>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_writing.pdf</code>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_listening_questions.csv</code>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_speaking_questions.csv</code>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_reading_questions.csv</code>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_writing_questions.csv</code>
                      <span className="text-[#0D1B3E]/70">(Excel/Google Sheets; or</span>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_lsrw_questions.csv</code>
                      <span className="text-[#0D1B3E]/70">, plus optional</span>
                      <code className="bg-[#FFFDF5] border border-[#0D1B3E]/40 px-1.5 py-0.5 rounded">S01_tutor_deck.pptx</code>
                      <span className="text-[#0D1B3E]/70">)</span>
                    </div>
                  </div>

                  <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#0D1B3E] bg-[#EDE9FE]/60 hover:bg-[#EDE9FE] p-6 cursor-pointer transition-colors">
                    <input
                      type="file"
                      accept=".zip"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleBulkZipFile(f);
                      }}
                    />
                    {bulkZipParsing ? (
                      <Loader2 className="w-7 h-7 text-[#0D1B3E] animate-spin mb-2" />
                    ) : (
                      <FolderArchive className="w-7 h-7 text-[#0D1B3E] mb-2" />
                    )}
                    <span className="text-sm font-extrabold text-[#0D1B3E]">
                      {bulkZipFileName || 'Click to select Curriculum .zip'}
                    </span>
                  </label>

                  {bulkZipError && (
                    <div className="text-xs font-bold text-[#0D1B3E] bg-[#FCE7F3] border-2 border-[#0D1B3E] rounded-xl p-3">
                      {bulkZipError}
                    </div>
                  )}

                  {unmatchedZipFiles.length > 0 && (
                    <div className="text-xs text-[#0D1B3E] bg-[#FEF3C7] border-2 border-[#0D1B3E] rounded-xl p-3 space-y-1.5">
                      <div className="font-black">
                        Skipped {unmatchedZipFiles.length} unmatched file{unmatchedZipFiles.length === 1 ? '' : 's'} (check folder/file naming):
                      </div>
                      <ul className="list-disc list-inside max-h-32 overflow-y-auto space-y-0.5 font-mono text-[11px]">
                        {unmatchedZipFiles.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {bulkZipSessions.length > 0 && (
                    <div className="space-y-3">
                      <div className="text-xs font-black text-[#0D1B3E]">
                        Preview Checklist ({bulkZipSessions.length} sessions detected)
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                        {bulkZipSessions.map((s) => (
                          <div
                            key={s.sessionNumber}
                            className="min-h-[42px] min-w-0 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] px-3 py-2 text-xs"
                          >
                            <span className="font-black text-[#0D1B3E] shrink-0">Session {s.sessionNumber}</span>
                            <div className="flex flex-wrap gap-1.5 min-w-0">
                              {(Object.entries(s.slots) as Array<[ZipSlotKey, ZipSlotFile[]]>).map(([slot, files]) => {
                                if (!files || files.length === 0) return null;
                                const shortLabel: Record<ZipSlotKey, string> = {
                                  listening: 'L',
                                  speaking: 'S',
                                  reading: 'R',
                                  writing: 'W',
                                  student_resource: 'Student',
                                  tutor_deck: 'Tutor',
                                };
                                return (
                                  <span
                                    key={slot}
                                    title={files.map((f) => f.fileName).join(', ')}
                                    className="px-2 py-0.5 rounded-md bg-[#FFFDF5] border border-[#0D1B3E] text-[#0D1B3E] font-bold"
                                  >
                                    {shortLabel[slot]}×{files.length}
                                  </span>
                                );
                              })}
                              {(() => {
                                const totalQs = itemTotalQuestions(s.questionsBySkill);
                                if (totalQs === 0) return null;
                                return (
                                  <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] border border-[#0D1B3E] text-[#0D1B3E] font-extrabold">
                                    {totalQs} Qs
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={bulkImporting}
                        onClick={handleConfirmBulkZipImport}
                        className="min-h-[40px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        {bulkImporting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Importing {bulkImportProgress?.current}/{bulkImportProgress?.total}...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" /> Confirm &amp; Import with Auto-TTS
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4 sm:space-y-5">
                  {/* Weekday / Weekend Separate Syllabus Selector */}
                  <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs sm:text-sm font-black text-[#0D1B3E]">Batch Schedule Track</h3>
                      <p className="text-[11px] font-medium text-[#0D1B3E]/70">
                        Select Weekday or Weekend to upload separate syllabus &amp; student materials.
                      </p>
                    </div>
                    <div className="inline-flex rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-1 gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setBatchScheduleType('WEEKDAY')}
                        className={`px-4 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                          batchScheduleType === 'WEEKDAY'
                            ? 'bg-[#0D1B3E] text-[#FEF3C7] shadow-sm'
                            : 'text-[#0D1B3E] hover:bg-[#FEF3C7]'
                        }`}
                      >
                        Weekday (Mon–Fri)
                      </button>
                      <button
                        type="button"
                        onClick={() => setBatchScheduleType('WEEKEND')}
                        className={`px-4 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                          batchScheduleType === 'WEEKEND'
                            ? 'bg-[#0D1B3E] text-[#FEF3C7] shadow-sm'
                            : 'text-[#0D1B3E] hover:bg-[#FEF3C7]'
                        }`}
                      >
                        Weekend (Sat–Sun)
                      </button>
                    </div>
                  </div>

                  {/* Module (M1-M10) & Session (S1-S8) Selector */}
                  <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-[#0D1B3E]/75">
                        Modules (M1–M10) &amp; Sessions (S1–S8) {loadingSessions && '(Loading...)'}
                      </span>
                      <span className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#FEF3C7] border border-[#0D1B3E] px-2.5 py-0.5 rounded-full">
                        M{activeModuleNumber} · S{((activeSessionNumber - 1) % 8) + 1} (Session {activeSessionNumber}/80)
                      </span>
                    </div>

                    {/* 10 Module Tabs */}
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                      {Array.from({ length: 10 }, (_, idx) => idx + 1).map((modNum) => {
                        const modStart = (modNum - 1) * 8 + 1;
                        const modEnd = modNum * 8;
                        const isModActive = activeModuleNumber === modNum;
                        const savedCount = Array.from({ length: 8 }, (_, sIdx) => modStart + sIdx).filter((gNum) =>
                          levelSessions.some((s) => s.sessionNumber === gNum)
                        ).length;
                        return (
                          <button
                            key={modNum}
                            type="button"
                            onClick={() => {
                              setActiveModuleNumber(modNum);
                              if (activeSessionNumber < modStart || activeSessionNumber > modEnd) {
                                setActiveSessionNumber(modStart);
                              }
                            }}
                            className={`min-h-[38px] px-2 py-1.5 rounded-xl border-2 border-[#0D1B3E] text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                              isModActive
                                ? 'bg-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]'
                                : savedCount > 0
                                  ? 'bg-[#D1FAE5] text-[#0D1B3E] hover:bg-[#A7F3D0]'
                                  : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                            }`}
                          >
                            <span>M{modNum}</span>
                            {savedCount > 0 && (
                              <span className={`text-[10px] font-black ${isModActive ? 'text-[#FDE68A]' : 'text-[#065F46]'}`}>
                                ({savedCount})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* 8 Sessions (S1-S8) for Active Module */}
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 pt-1">
                      {Array.from({ length: 8 }, (_, sIdx) => {
                        const globalNum = (activeModuleNumber - 1) * 8 + sIdx + 1;
                        const active = activeSessionNumber === globalNum;
                        const hasSaved = levelSessions.some((s) => s.sessionNumber === globalNum);
                        return (
                          <button
                            key={globalNum}
                            type="button"
                            onClick={() => setActiveSessionNumber(globalNum)}
                            className={`min-h-[38px] min-w-0 px-2.5 py-1.5 rounded-xl border-2 border-[#0D1B3E] text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                              active
                                ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                                : hasSaved
                                  ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                                  : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                            }`}
                          >
                            <span>S{sIdx + 1}</span>
                            {hasSaved && !active && <Check className="w-3 h-3" />}
                          </button>
                        );
                      })}
                    </div>



                    <div>
                      <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1">Session Title</label>
                      <input
                        type="text"
                        value={sessionTitle}
                        onChange={(e) => setSessionTitle(e.target.value)}
                        placeholder={`Session ${activeSessionNumber} Title`}
                        className="w-full rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] px-3.5 py-2 text-sm font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                      />
                    </div>
                  </div>

                  {/* Session Resource PDF/PPTX (Track-specific Student PDF & Shared Tutor Deck) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Weekday Student PDF */}
                    {batchScheduleType === 'WEEKDAY' && (
                    <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3 min-w-0">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-black text-[#0D1B3E]">Weekday Student PDF</h3>
                          <p className="text-xs font-medium text-[#0D1B3E]/70">Handout/workbook for weekday batch</p>
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-[#E0F2FE] border border-[#0D1B3E] flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4 text-[#0D1B3E]" />
                        </div>
                      </div>
                      <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] p-3 cursor-pointer text-xs font-extrabold text-[#0D1B3E]">
                        <input
                          type="file"
                          accept=".pdf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSessionResourceUpload('STUDENT_WEEKDAY', f);
                          }}
                        />
                        {studentResUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {studentResUploading ? 'Uploading...' : 'Upload Weekday PDF'}
                      </label>
                      {weekdayStudentResourceBlock?.fileUrl &&
                        renderSmartFilePreview(
                          weekdayStudentResourceBlock.fileUrl,
                          weekdayStudentResourceBlock.fileName,
                          () => setBlocks((prev) => prev.filter((b) => b.localKey !== weekdayStudentResourceBlock.localKey)),
                          () => setPreviewDoc({
                            url: weekdayStudentResourceBlock.fileUrl,
                            fileName: weekdayStudentResourceBlock.fileName,
                            title: weekdayStudentResourceBlock.title || weekdayStudentResourceBlock.fileName || 'Weekday Student PDF',
                          })
                        )}
                    </div>
                    )}

                    {/* Weekend Student PDF */}
                    <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3 min-w-0">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-black text-[#0D1B3E]">
                            {batchScheduleType === 'WEEKEND' ? 'Weekend Student PDF' : 'Weekday Student PDF'}
                          </h3>
                          <p className="text-xs font-medium text-[#0D1B3E]/70">
                            Handout/workbook for {batchScheduleType === 'WEEKEND' ? 'weekend' : 'weekday'} batch
                          </p>
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-[#FCE7F3] border border-[#0D1B3E] flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4 text-[#0D1B3E]" />
                        </div>
                      </div>
                      <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] p-3 cursor-pointer text-xs font-extrabold text-[#0D1B3E]">
                        <input
                          type="file"
                          accept=".pdf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSessionResourceUpload('STUDENT_WEEKEND', f);
                          }}
                        />
                        {weekendStudentResUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {weekendStudentResUploading ? 'Uploading...' : 'Upload Weekend PDF'}
                      </label>
                      {weekendStudentResourceBlock?.fileUrl &&
                        renderSmartFilePreview(
                          weekendStudentResourceBlock.fileUrl,
                          weekendStudentResourceBlock.fileName,
                          () => setBlocks((prev) => prev.filter((b) => b.localKey !== weekendStudentResourceBlock.localKey)),
                          () => setPreviewDoc({
                            url: weekendStudentResourceBlock.fileUrl,
                            fileName: weekendStudentResourceBlock.fileName,
                            title: weekendStudentResourceBlock.title || weekendStudentResourceBlock.fileName || 'Weekend Student PDF',
                          })
                        )}
                    </div>

                    {/* Tutor Deck */}
                    <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3 min-w-0">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-black text-[#0D1B3E]">Tutor Deck (PDF/PPTX)</h3>
                          <p className="text-xs font-medium text-[#0D1B3E]/70">Lesson slides or teaching guide</p>
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-[#EDE9FE] border border-[#0D1B3E] flex items-center justify-center shrink-0">
                          <Layers className="w-4 h-4 text-[#0D1B3E]" />
                        </div>
                      </div>
                      <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] p-3 cursor-pointer text-xs font-extrabold text-[#0D1B3E]">
                        <input
                          type="file"
                          accept=".pdf,.ppt,.pptx,.doc,.docx"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSessionResourceUpload('TUTOR', f);
                          }}
                        />
                        {tutorResUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {tutorResUploading ? 'Uploading...' : 'Upload Tutor PDF/PPTX'}
                      </label>
                      {tutorResourceBlock?.fileUrl &&
                        renderSmartFilePreview(
                          tutorResourceBlock.fileUrl,
                          tutorResourceBlock.fileName,
                          () => setBlocks((prev) => prev.filter((b) => b.localKey !== tutorResourceBlock.localKey)),
                          () => setPreviewDoc({
                            url: tutorResourceBlock.fileUrl,
                            fileName: tutorResourceBlock.fileName,
                            title: tutorResourceBlock.title || tutorResourceBlock.fileName || 'Tutor Deck',
                          })
                        )}
                    </div>
                  </div>

                  {/* 4 LSRW Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {LSRW_KINDS.map((skill) => {
                      const meta = LSRW_META[skill];
                      const Icon = meta.icon;
                      const drafts = lsrwDrafts[skill].length > 0 ? lsrwDrafts[skill] : [emptyLsrwDraft()];

                      return (
                        <div key={skill} className={`rounded-2xl p-3.5 sm:p-4 space-y-3 min-w-0 ${meta.cardClass}`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className={`p-2 rounded-xl ${meta.badgeClass}`}>
                                <Icon className="w-4 h-4" />
                              </span>
                              <div>
                                <h3 className={`text-sm font-black ${meta.accentText}`}>{meta.label}</h3>
                                <p className="text-[11px] font-semibold text-[#0D1B3E]/75">{meta.subtitle}</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setLsrwDrafts((prev) => ({
                                  ...prev,
                                  [skill]: [...prev[skill], emptyLsrwDraft()],
                                }))
                              }
                              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#FFFDF5] hover:bg-[#F59E0B] border-2 border-[#0D1B3E] text-xs font-extrabold text-[#0D1B3E] cursor-pointer shrink-0 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add {meta.label}
                            </button>
                          </div>

                          {renderVirtualKeyboard(skill)}

                          <div className="space-y-3">
                            {drafts.map((draft, idx) => {
                              const tts = ttsStateByKey[draft.localKey] || { text: '', generating: false, error: null };
                              const canRemove = drafts.length > 1 || isLsrwPopulated(draft);

                              return (
                                <div
                                  key={draft.localKey}
                                  className="rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-2.5 space-y-2.5"
                                >
                                  {(drafts.length > 1 || canRemove) && (
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-black text-[#0D1B3E]">
                                        {meta.label} #{idx + 1}
                                      </span>
                                      {canRemove && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (draft.dbId) {
                                              setDeletedLsrwIds((prev) =>
                                                prev.includes(draft.dbId!) ? prev : [...prev, draft.dbId!]
                                              );
                                            }
                                            setLsrwDrafts((prev) => {
                                              const remaining = prev[skill].filter((item) => item.localKey !== draft.localKey);
                                              return {
                                                ...prev,
                                                [skill]: remaining.length > 0 ? remaining : [emptyLsrwDraft()],
                                              };
                                            });
                                          }}
                                          className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0D1B3E] bg-[#FCE7F3] px-2 py-0.5 rounded-lg border border-[#0D1B3E] cursor-pointer"
                                          title={`Remove ${meta.label} #${idx + 1}`}
                                        >
                                          <Trash2 className="w-3 h-3" /> Remove
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  {/* Text-to-MP3 for Listening */}
                                  {skill === 'LISTENING' && (
                                    <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-3 space-y-2">
                                      <div className="flex items-center justify-between">
                                        <span className="text-xs font-black text-[#0D1B3E] flex items-center gap-1">
                                          <Sparkles className="w-3.5 h-3.5" /> Text-to-MP3 Generator
                                        </span>
                                      </div>
                                      <textarea
                                        rows={2}
                                        value={tts.text}
                                        onChange={(e) =>
                                          setTtsStateByKey((prev) => ({
                                            ...prev,
                                            [draft.localKey]: { ...tts, text: e.target.value, error: null },
                                          }))
                                        }
                                        placeholder="Paste dialogue or script to generate MP3..."
                                        className="w-full rounded-lg border-2 border-[#0D1B3E] bg-[#FFFDF5] px-2.5 py-1.5 text-xs font-medium text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                                      />
                                      {tts.error && <p className="text-[11px] font-bold text-[#0D1B3E] bg-[#FCE7F3] px-2 py-1 rounded border border-[#0D1B3E]">{tts.error}</p>}
                                      <button
                                        type="button"
                                        disabled={tts.generating}
                                        onClick={() => handleGenerateListeningTts(draft.localKey)}
                                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                                      >
                                        {tts.generating ? (
                                          <>
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Generating MP3...
                                          </>
                                        ) : (
                                          <>
                                            <Sparkles className="w-3.5 h-3.5" /> Generate MP3
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  )}

                                  {/* File Upload */}
                                  <label className="min-h-[40px] flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] p-2.5 cursor-pointer text-xs font-extrabold text-[#0D1B3E]">
                                    <input
                                      type="file"
                                      accept={skill === 'LISTENING' ? ACCEPTED_LISTENING_FILES : ACCEPTED_MEDIA_DOCS}
                                      disabled={draft.uploading}
                                      className="hidden"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        e.target.value = '';
                                        if (f) handleLsrwFileUpload(skill, draft.localKey, f);
                                      }}
                                    />
                                    {draft.uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                                    {draft.uploading
                                      ? draft.convertingDoc
                                        ? 'Converting document to MP3 audio...'
                                        : 'Uploading...'
                                      : `Upload ${meta.label} File`}
                                  </label>

                                  {draft.fileUrl &&
                                    renderSmartFilePreview(
                                      draft.fileUrl,
                                      draft.fileName,
                                      () =>
                                        setLsrwDrafts((prev) => ({
                                          ...prev,
                                          [skill]: prev[skill].map((item) =>
                                            item.localKey === draft.localKey ? { ...item, fileUrl: '', fileName: '' } : item
                                          ),
                                        })),
                                      () =>
                                        setPreviewDoc({
                                          url: draft.fileUrl,
                                          fileName: draft.fileName,
                                          title: `${meta.label} — ${draft.fileName || draft.title || 'Material'}`,
                                        })
                                    )}

                                  {/* Notes / Prompt */}
                                  <textarea
                                    rows={2}
                                    value={skill === 'SPEAKING' ? draft.speakingPrompt : draft.content}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setLsrwDrafts((prev) => ({
                                        ...prev,
                                        [skill]: prev[skill].map((item) =>
                                          item.localKey === draft.localKey
                                            ? skill === 'SPEAKING'
                                              ? { ...item, speakingPrompt: val }
                                              : { ...item, content: val }
                                            : item
                                        ),
                                      }));
                                    }}
                                    placeholder={
                                      skill === 'SPEAKING'
                                        ? 'Speaking prompt or roleplay instructions...'
                                        : `${meta.label} instructions or text...`
                                    }
                                    className="w-full rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] px-3 py-2 text-xs font-medium text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                                  />

                                  {/* Reference Audio (for Reading & Speaking) */}
                                  {(skill === 'READING' || skill === 'SPEAKING') && (
                                    <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-2.5 space-y-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-black text-[#0D1B3E]">
                                          Reference Audio (Optional)
                                        </span>
                                        <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] border border-[#0D1B3E] text-[#0D1B3E] text-[11px] font-extrabold cursor-pointer">
                                          <input
                                            type="file"
                                            accept="audio/*"
                                            className="hidden"
                                            onChange={async (e) => {
                                              const f = e.target.files?.[0];
                                              if (!f) return;
                                              setLsrwDrafts((prev) => ({
                                                ...prev,
                                                [skill]: prev[skill].map((item) =>
                                                  item.localKey === draft.localKey
                                                    ? { ...item, referenceAudioUploading: true }
                                                    : item
                                                ),
                                              }));
                                              try {
                                                const uploaded = await uploadFileToPortal(f);
                                                if (uploaded) {
                                                  setLsrwDrafts((prev) => ({
                                                    ...prev,
                                                    [skill]: prev[skill].map((item) =>
                                                      item.localKey === draft.localKey
                                                        ? {
                                                            ...item,
                                                            referenceAudioUrl: uploaded.url,
                                                            referenceAudioName: uploaded.fileName,
                                                            referenceAudioUploading: false,
                                                          }
                                                        : item
                                                    ),
                                                  }));
                                                }
                                              } catch (err) {
                                                setErrorMsg(
                                                  err instanceof Error ? err.message : 'Reference audio upload failed'
                                                );
                                                setLsrwDrafts((prev) => ({
                                                  ...prev,
                                                  [skill]: prev[skill].map((item) =>
                                                    item.localKey === draft.localKey
                                                      ? { ...item, referenceAudioUploading: false }
                                                      : item
                                                  ),
                                                }));
                                              }
                                            }}
                                          />
                                          {draft.referenceAudioUploading ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : (
                                            <Upload className="w-3 h-3" />
                                          )}
                                          {draft.referenceAudioUploading ? 'Uploading...' : 'Attach Audio'}
                                        </label>
                                      </div>
                                      {draft.referenceAudioUrl &&
                                        renderSmartFilePreview(
                                          draft.referenceAudioUrl,
                                          draft.referenceAudioName || 'Reference Audio',
                                          () =>
                                            setLsrwDrafts((prev) => ({
                                              ...prev,
                                              [skill]: prev[skill].map((item) =>
                                                item.localKey === draft.localKey
                                                  ? { ...item, referenceAudioUrl: '', referenceAudioName: '' }
                                                  : item
                                              ),
                                            }))
                                        )}
                                    </div>
                                  )}

                                  {/* Assessments & Activities Builder */}
                                  <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-2.5 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-[11px] font-black text-[#0D1B3E]">
                                        Assessments &amp; Activities ({draft.questions.length})
                                      </span>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLsrwDrafts((prev) => ({
                                              ...prev,
                                              [skill]: prev[skill].map((item) =>
                                                item.localKey === draft.localKey
                                                  ? {
                                                      ...item,
                                                      questions: [
                                                        ...item.questions,
                                                        {
                                                          id: makeLocalKey(),
                                                          type: 'MCQ',
                                                          prompt: '',
                                                          options: ['', '', '', ''],
                                                          correctIndex: undefined,
                                                        },
                                                      ],
                                                    }
                                                  : item
                                              ),
                                            }))
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E0F2FE] hover:bg-[#F59E0B] text-[#0D1B3E] text-[11px] font-extrabold border border-[#0D1B3E] cursor-pointer transition-colors"
                                        >
                                          <Plus className="w-3 h-3" /> Add MCQ
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLsrwDrafts((prev) => ({
                                              ...prev,
                                              [skill]: prev[skill].map((item) =>
                                                item.localKey === draft.localKey
                                                  ? {
                                                      ...item,
                                                      questions: [
                                                        ...item.questions,
                                                        {
                                                          id: makeLocalKey(),
                                                          type: 'WRITTEN',
                                                          prompt: '',
                                                        },
                                                      ],
                                                    }
                                                  : item
                                              ),
                                            }))
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D1FAE5] hover:bg-[#F59E0B] text-[#0D1B3E] text-[11px] font-extrabold border border-[#0D1B3E] cursor-pointer transition-colors"
                                        >
                                          <Plus className="w-3 h-3" /> Add Written Activity
                                        </button>
                                      </div>
                                    </div>

                                    {draft.questions.map((q, qIdx) => (
                                      <div
                                        key={q.id}
                                        className="rounded-lg border-2 border-[#0D1B3E]/40 bg-[#FFFDF5] p-2 space-y-2"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-[11px] font-black text-[#0D1B3E]">
                                            Q{qIdx + 1} • {q.type === 'MCQ' ? 'MCQ' : 'Written / Speaking'}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setLsrwDrafts((prev) => ({
                                                ...prev,
                                                [skill]: prev[skill].map((item) =>
                                                  item.localKey === draft.localKey
                                                    ? {
                                                        ...item,
                                                        questions: item.questions.filter((x) => x.id !== q.id),
                                                      }
                                                    : item
                                                ),
                                              }))
                                            }
                                            className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#FCE7F3] px-2 py-0.5 rounded border border-[#0D1B3E] cursor-pointer"
                                          >
                                            Remove
                                          </button>
                                        </div>

                                        <input
                                          type="text"
                                          value={q.prompt}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setLsrwDrafts((prev) => ({
                                              ...prev,
                                              [skill]: prev[skill].map((item) =>
                                                item.localKey === draft.localKey
                                                  ? {
                                                      ...item,
                                                      questions: item.questions.map((x) =>
                                                        x.id === q.id ? { ...x, prompt: val } : x
                                                      ),
                                                    }
                                                  : item
                                              ),
                                            }));
                                          }}
                                          placeholder={
                                            q.type === 'MCQ'
                                              ? 'Enter MCQ question prompt...'
                                              : 'Enter written or speaking activity prompt...'
                                          }
                                          className="w-full rounded-lg border-2 border-[#0D1B3E]/40 bg-[#FEF9E7] px-2.5 py-1.5 text-xs font-medium text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                                        />

                                        {q.type === 'WRITTEN' && (
                                          <div className="space-y-1">
                                            <label className="block text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                                              Expected / Model Answer Paragraph (Auto-Evaluation)
                                            </label>
                                            <textarea
                                              rows={3}
                                              value={q.expectedAnswer || ''}
                                              onChange={(e) => {
                                                const val = e.target.value;
                                                setLsrwDrafts((prev) => ({
                                                  ...prev,
                                                  [skill]: prev[skill].map((item) =>
                                                    item.localKey === draft.localKey
                                                      ? {
                                                          ...item,
                                                          questions: item.questions.map((x) =>
                                                            x.id === q.id ? { ...x, expectedAnswer: val } : x
                                                          ),
                                                        }
                                                      : item
                                                  ),
                                                }));
                                              }}
                                              placeholder="Enter the exact/expected answer paragraph to compare against student's submission..."
                                              className="w-full rounded-lg border-2 border-[#0D1B3E]/30 bg-[#D1FAE5]/40 px-2.5 py-1.5 text-xs font-medium text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#059669]"
                                            />
                                          </div>
                                        )}

                                        {q.type === 'MCQ' && (
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                            {(['A', 'B', 'C', 'D'] as const).map((letter, optIdx) => {
                                              const opts = q.options || ['', '', '', ''];
                                              const isCorrect = q.correctIndex === optIdx;
                                              return (
                                                <div
                                                  key={letter}
                                                  className={`flex items-center gap-1.5 rounded-lg border-2 px-2 py-1 ${
                                                    isCorrect ? 'border-[#0D1B3E] bg-[#D1FAE5]' : 'border-[#0D1B3E]/30 bg-[#FEF9E7]'
                                                  }`}
                                                >
                                                  <input
                                                    type="radio"
                                                    name={`correct-${q.id}`}
                                                    checked={isCorrect}
                                                    onChange={() =>
                                                      setLsrwDrafts((prev) => ({
                                                        ...prev,
                                                        [skill]: prev[skill].map((item) =>
                                                          item.localKey === draft.localKey
                                                            ? {
                                                                ...item,
                                                                questions: item.questions.map((x) =>
                                                                  x.id === q.id ? { ...x, correctIndex: optIdx } : x
                                                                ),
                                                              }
                                                            : item
                                                        ),
                                                      }))
                                                    }
                                                    title={`Mark ${letter} as correct`}
                                                    className="cursor-pointer accent-[#0D1B3E]"
                                                  />
                                                  <span className="text-[11px] font-black text-[#0D1B3E]">{letter}</span>
                                                  <input
                                                    type="text"
                                                    value={opts[optIdx] || ''}
                                                    onChange={(e) => {
                                                      const val = e.target.value;
                                                      setLsrwDrafts((prev) => ({
                                                        ...prev,
                                                        [skill]: prev[skill].map((item) =>
                                                          item.localKey === draft.localKey
                                                            ? {
                                                                ...item,
                                                                questions: item.questions.map((x) => {
                                                                  if (x.id !== q.id) return x;
                                                                  const nextOpts = [...(x.options || ['', '', '', ''])];
                                                                  nextOpts[optIdx] = val;
                                                                  return { ...x, options: nextOpts };
                                                                }),
                                                              }
                                                            : item
                                                        ),
                                                      }));
                                                    }}
                                                    placeholder={`Option ${letter}`}
                                                    className="w-full text-xs font-medium text-[#0D1B3E] bg-transparent focus:outline-none"
                                                  />
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 4: Review & Publish */}
          {step === 4 && (
            <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-5">
              <div>
                <h2 className="text-base font-black text-[#0D1B3E]">Review &amp; Publish</h2>
                <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">Verify your curriculum details before saving.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#E0F2FE] p-3.5">
                  <div className="text-xs font-extrabold text-[#0D1B3E]/75">Course &amp; Level</div>
                  <div className="font-black text-[#0D1B3E] mt-0.5">
                    {activeCourse?.code} — {activeCourse?.name}
                  </div>
                  <div className="text-xs text-[#0D1B3E] font-extrabold mt-1">
                    Level: {selectedLevel} • Planned Sessions: {manualSessionTarget || activeCourse?.totalSessions || 1}
                  </div>
                </div>

                <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF3C7] p-3.5">
                  <div className="text-xs font-extrabold text-[#0D1B3E]/75">Syllabus</div>
                  <div className="font-black text-[#0D1B3E] mt-0.5 truncate">
                    {syllabusPdfUrl ? syllabusPdfName || 'PDF Attached' : 'No PDF uploaded'}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <span className="text-xs font-bold text-[#0D1B3E]/80">{syllabusModules.length} blueprint module(s)</span>
                    {syllabusPdfUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            url: syllabusPdfUrl,
                            fileName: syllabusPdfName || 'Syllabus.pdf',
                            title: syllabusPdfName || 'Syllabus PDF',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#F59E0B] text-[#0D1B3E] text-xs font-extrabold border border-[#0D1B3E] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview PDF
                      </button>
                    )}
                  </div>
                </div>

                {[
                  { label: 'Tutor Session Planner', url: tutorPlannerUrl, name: tutorPlannerName },
                  { label: 'Student Session Planner', url: studentPlannerUrl, name: studentPlannerName },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-3.5">
                    <div className="text-xs font-extrabold text-[#0D1B3E]/75">{item.label}</div>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <div className="font-black text-[#0D1B3E] truncate">
                        {item.url ? item.name || 'File Attached' : 'No file uploaded'}
                      </div>
                      {item.url && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              url: item.url,
                              fileName: item.name || item.label,
                              title: item.name || item.label,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#F59E0B] text-[#0D1B3E] text-xs font-extrabold border border-[#0D1B3E] shrink-0 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-3.5 sm:col-span-2 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-[#0D1B3E]/75">Student &amp; Tutor Preview — Active Session</div>
                      <div className="font-black text-[#0D1B3E] mt-0.5">
                        Session {activeSessionNumber}: {sessionTitle || `Session ${activeSessionNumber}`}
                      </div>
                    </div>
                  </div>

                  {/* Session Resource PDF / PPTX Preview */}
                  {blocks.filter((b) => b.fileUrl).length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]/75">Session Materials</div>
                      <div className="flex flex-wrap gap-2">
                        {blocks.filter((b) => b.fileUrl).map((b) => (
                          <button
                            key={b.localKey}
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                url: b.fileUrl,
                                fileName: b.fileName,
                                title: b.title || b.fileName,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-extrabold cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{b.fileName || b.title || 'View Material'}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* LSRW Preview Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {LSRW_KINDS.map((skill) => {
                      const items = lsrwDrafts[skill].filter(isLsrwPopulated);
                      return (
                        <div
                          key={skill}
                          className={`rounded-xl border-2 border-[#0D1B3E] p-3 space-y-2 ${
                            items.length > 0 ? 'bg-[#D1FAE5]' : 'bg-[#FFFDF5] opacity-75'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-[#0D1B3E]">{LSRW_META[skill].label}</span>
                            <span className={`text-[11px] font-black px-2 py-0.5 rounded-full border border-[#0D1B3E] ${items.length > 0 ? 'bg-[#FFFDF5] text-[#0D1B3E]' : 'bg-[#FEF9E7] text-[#0D1B3E]/60'}`}>
                              {items.length > 0 ? `${items.length} Ready` : 'Empty'}
                            </span>
                          </div>
                          {items.map((item, idx) => (
                            <div key={item.localKey} className="space-y-1.5 pt-1.5 border-t border-[#0D1B3E]/15">
                              {item.fileUrl && (item.fileUrl.startsWith('data:audio') || /\.(mp3|wav|ogg|m4a)(\?|$)/i.test(item.fileName || item.fileUrl)) ? (
                                <audio controls src={item.fileUrl} className="w-full h-9" />
                              ) : item.fileUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewDoc({
                                      url: item.fileUrl,
                                      fileName: item.fileName,
                                      title: `${LSRW_META[skill].label} — ${item.fileName || `File ${idx + 1}`}`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E] text-xs font-extrabold cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Preview {item.fileName || `File ${idx + 1}`}</span>
                                </button>
                              ) : (
                                <p className="text-xs font-medium text-[#0D1B3E] line-clamp-2">{item.content || item.speakingPrompt || item.title}</p>
                              )}

                              {item.questions && item.questions.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-[#0D1B3E]/15 space-y-1.5">
                                  <div className="text-[11px] font-black text-[#0D1B3E]">
                                    Assessments &amp; Activities ({item.questions.length})
                                  </div>
                                  <div className="space-y-1.5">
                                    {item.questions.map((q, qIdx) => (
                                      <div
                                        key={q.id || `preview-q-${qIdx}`}
                                        className="rounded-lg bg-[#FFFDF5] border border-[#0D1B3E]/25 p-2 space-y-1.5"
                                      >
                                        <div className="flex flex-wrap items-start gap-1.5">
                                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-[#0D1B3E] text-[#FFFDF5] shrink-0">
                                            Q{qIdx + 1}
                                          </span>
                                          <span
                                            className={`text-[10px] font-black px-1.5 py-0.5 rounded border border-[#0D1B3E] shrink-0 ${
                                              q.type === 'MCQ'
                                                ? 'bg-[#FEF3C7] text-[#0D1B3E]'
                                                : 'bg-[#E0F2FE] text-[#0D1B3E]'
                                            }`}
                                          >
                                            {q.type === 'MCQ' ? '[MCQ]' : '[Written]'}
                                          </span>
                                          <p className="text-xs font-semibold text-[#0D1B3E] flex-1 min-w-[140px] leading-snug">
                                            {q.prompt}
                                          </p>
                                        </div>

                                        {q.type === 'MCQ' && q.options && q.options.length > 0 && (
                                          <div className="flex flex-wrap gap-1 pt-0.5">
                                            {q.options.map((opt, optIdx) => {
                                              const isCorrect = q.correctIndex === optIdx;
                                              const letter = String.fromCharCode(65 + optIdx);
                                              return (
                                                <span
                                                  key={optIdx}
                                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                                    isCorrect
                                                      ? 'bg-[#D1FAE5] border-[#0D1B3E] text-[#0D1B3E]'
                                                      : 'bg-[#FFFDF5] border-[#0D1B3E]/25 text-[#0D1B3E]/80'
                                                  }`}
                                                >
                                                  <span>{letter}.</span>
                                                  <span>{opt}</span>
                                                  {isCorrect && <Check className="w-3 h-3 text-[#065F46] shrink-0" />}
                                                </span>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSaveAndPublish}
                  className="min-h-[40px] w-full sm:w-auto justify-center inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {submitting ? 'Saving & Publishing...' : 'Save & Publish'}
                </button>
              </div>
            </div>
          )}

          {/* Bottom Wizard Navigation */}
          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="min-h-[40px] min-w-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] text-xs sm:text-sm font-extrabold text-[#0D1B3E] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>

            {step < 4 && (
              <button
                type="button"
                disabled={!canGoNext}
                onClick={() => setStep((s) => Math.min(4, s + 1))}
                className="min-h-[40px] min-w-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </>
      )}

      <InAppDocumentPreviewModal
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        fileUrl={previewDoc?.url || null}
        fileName={previewDoc?.fileName}
        title={previewDoc?.title}
      />

      {assessmentPreviewModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0D1B3E]/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setAssessmentPreviewModal(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFBEB] shadow-[6px_6px_0px_#0D1B3E] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#FEF3C7] border-b-2 border-[#0D1B3E]">
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#F59E0B] border-2 border-[#0D1B3E] text-xs font-black text-[#0D1B3E] shrink-0 shadow-[1px_1px_0px_#0D1B3E]">
                  {assessmentPreviewModal.sessionBadge}
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-[#0D1B3E] truncate">
                    {assessmentPreviewModal.title}
                  </h3>
                  <p className="text-[11px] font-bold text-[#0D1B3E]/70">
                    {assessmentPreviewModal.items.length} Assessment Question{assessmentPreviewModal.items.length > 1 ? 's' : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssessmentPreviewModal(null)}
                aria-label="Close"
                className="p-1.5 rounded-lg border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#F59E0B]/30 text-[#0D1B3E] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              {assessmentPreviewModal.items.map((item, idx) => (
                <div
                  key={`${item.skill}-${idx}`}
                  className="rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] shadow-[3px_3px_0px_#0D1B3E] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#F59E0B] border border-[#0D1B3E] text-[11px] font-black text-[#0D1B3E]">
                      Q{idx + 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#E0F2FE] border border-[#0D1B3E] text-[10px] font-black uppercase text-[#0D1B3E]">
                      {item.skill}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#EDE9FE] border border-[#0D1B3E] text-[10px] font-black uppercase text-[#0D1B3E]">
                      {item.type === 'MCQ' ? 'MCQ' : 'Written Activity'}
                    </span>
                  </div>

                  <p className="text-sm font-black text-[#0D1B3E] leading-snug">
                    {item.prompt || '(No question text)'}
                  </p>

                  {item.type === 'WRITTEN' && (
                    <div className={`rounded-lg border px-3 py-2.5 text-xs ${item.expectedAnswer ? 'bg-[#D1FAE5]/60 border-2 border-[#059669] text-[#065F46]' : 'bg-[#FEF9E7] border-[#0D1B3E]/20 text-[#0D1B3E]/70'}`}>
                      <div className="text-[10px] font-black uppercase tracking-wider mb-1">
                        {item.expectedAnswer ? 'Expected / Model Answer' : 'No Expected Answer Configured'}
                      </div>
                      <p className="whitespace-pre-wrap font-semibold leading-relaxed">
                        {item.expectedAnswer || 'Tutor will review and grade manually.'}
                      </p>
                    </div>
                  )}

                  {item.type === 'MCQ' && item.options && item.options.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {item.options.map((opt, oi) => {
                        const isCorrect = item.correctIndex === oi;
                        return (
                          <div
                            key={oi}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-bold ${
                              isCorrect
                                ? 'bg-[#D1FAE5] border-2 border-[#059669] text-[#065F46]'
                                : 'bg-white border-[#0D1B3E]/25 text-[#0D1B3E]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`inline-flex items-center justify-center w-5 h-5 rounded-full border text-[10px] font-black shrink-0 ${
                                  isCorrect
                                    ? 'bg-[#059669] border-[#065F46] text-white'
                                    : 'bg-[#FEF9E7] border-[#0D1B3E]/40 text-[#0D1B3E]'
                                }`}
                              >
                                {String.fromCharCode(65 + oi)}
                              </span>
                              <span className="break-words">{opt}</span>
                            </div>
                            {isCorrect && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#059669] text-white text-[9px] font-black uppercase shrink-0">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                Correct
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {saveSuccessModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0D1B3E]/55 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSaveSuccessModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] shadow-[6px_6px_0px_#0D1B3E] p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] text-[#0D1B3E] shrink-0">
                <CheckCircle2 className="w-6 h-6 text-[#059669]" />
              </div>
              <button
                type="button"
                onClick={() => setSaveSuccessModal(null)}
                aria-label="Close"
                className="p-1.5 rounded-lg border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="text-lg sm:text-xl font-black text-[#0D1B3E]">{saveSuccessModal.title}</h3>
              <p className="text-xs sm:text-sm font-semibold text-[#0D1B3E]/80 leading-relaxed">
                {saveSuccessModal.subtitle}
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSaveSuccessModal(null)}
                className="min-h-[40px] w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setSaveSuccessModal(null);
                  setActiveTab('published');
                }}
                className="min-h-[40px] w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#0D1B3E] text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                <Library className="w-4 h-4" />
                View Saved Table
              </button>
              {activeSessionNumber < (sessionNumbers[sessionNumbers.length - 1] || 1) && (
                <button
                  type="button"
                  onClick={() => {
                    setSaveSuccessModal(null);
                    const nextMax = sessionNumbers[sessionNumbers.length - 1] || 1;
                    setActiveSessionNumber((n) => Math.min(nextMax, n + 1));
                    setStep(3);
                  }}
                  className="min-h-[40px] w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs sm:text-sm font-extrabold cursor-pointer"
                >
                  Next Session ({activeSessionNumber + 1}) <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {lsrwPreview && (
        <div className="fixed inset-0 z-50 bg-[#0D1B3E]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-3xl max-h-[85dvh] bg-[#FFFDF5] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-2xl shadow-[6px_6px_0px_#0D1B3E] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-[#FEF3C7] border-b-2 border-[#0D1B3E] shrink-0">
              <div className="min-w-0">
                <h3 className="font-black text-sm sm:text-base truncate">{lsrwPreview.title}</h3>
                <p className="text-[11px] font-bold text-[#0D1B3E]/70">
                  {lsrwPreview.items.length} {lsrwPreview.items.length === 1 ? 'Activity' : 'Activities'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLsrwPreview(null)}
                className="p-1.5 rounded-xl border-2 border-[#0D1B3E] bg-white hover:bg-rose-100 cursor-pointer shrink-0"
                aria-label="Close Preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              {lsrwPreview.items.map((it, idx) => (
                <div
                  key={it.id || idx}
                  className="bg-white rounded-xl border-2 border-[#0D1B3E] p-4 space-y-3 shadow-[2px_2px_0px_#0D1B3E]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[11px] font-black">
                      {LSRW_META[lsrwPreview.skill].label} #{idx + 1}
                    </span>
                    {it.title && <span className="font-black text-sm text-[#0D1B3E]">{it.title}</span>}
                  </div>
                  {it.speakingPrompt && (
                    <div className="p-3 rounded-xl bg-[#FEF9E7] border border-[#0D1B3E]/30 text-xs sm:text-sm font-medium whitespace-pre-wrap">
                      {it.speakingPrompt}
                    </div>
                  )}
                  {it.text && (
                    <div className="p-3 rounded-xl bg-[#FFFDF5] border border-[#0D1B3E]/20 text-xs sm:text-sm font-medium whitespace-pre-wrap">
                      {stripHtml(it.text)}
                    </div>
                  )}
                  {it.questions.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      <p className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]/70">
                        Questions ({it.questions.length})
                      </p>
                      {it.questions.map((q, qIdx) => (
                        <div
                          key={qIdx}
                          className="p-3 rounded-xl bg-[#FEF9E7]/60 border border-[#0D1B3E]/30 space-y-2"
                        >
                          <div className="flex items-start gap-2 text-xs sm:text-sm font-extrabold">
                            <span className="px-2 py-0.5 rounded bg-[#0D1B3E] text-[#FEF3C7] text-[10px] font-black shrink-0">
                              {q.type}
                            </span>
                            <span>
                              {qIdx + 1}. {q.prompt}
                            </span>
                          </div>
                          {q.options && q.options.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-1">
                              {q.options.map((opt, oIdx) => {
                                const isCorrect = q.correctIndex === oIdx;
                                return (
                                  <div
                                    key={oIdx}
                                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between gap-2 ${
                                      isCorrect
                                        ? 'bg-[#D1FAE5] border-emerald-700 text-emerald-950'
                                        : 'bg-white border-[#0D1B3E]/25 text-[#0D1B3E]'
                                    }`}
                                  >
                                    <span>
                                      {String.fromCharCode(65 + oIdx)}. {opt}
                                    </span>
                                    {isCorrect && (
                                      <span className="text-[10px] font-black uppercase text-emerald-800 shrink-0">
                                        ✓ Correct
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
