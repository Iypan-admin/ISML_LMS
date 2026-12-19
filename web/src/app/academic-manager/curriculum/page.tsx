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
} from 'lucide-react';
import JSZip from 'jszip';
import {
  useCollege } from '@/context/CollegeContext';
import {
  fastFetch } from '@/lib/fastCache';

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
}

interface LsrwDraftItem {
  localKey: string;
  dbId?: string;
  title: string;
  content: string;
  fileName: string;
  fileUrl: string;
  uploading: boolean;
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

function renderSmartFilePreview(url: string, fileName: string, onRemove?: () => void) {
  const lower = `${url} ${fileName}`.toLowerCase();
  const isAudio = /\.(mp3|wav|m4a|ogg)(\?|$)/.test(lower);
  const isImage = /\.(png|jpg|jpeg|webp|gif)(\?|$)/.test(lower);
  const isVideo = /\.(mp4|webm)(\?|$)/.test(lower);

  return (
    <div className="space-y-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-2.5">
      <div className="flex items-center justify-between gap-2">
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
  const [activeTab, setActiveTab] = useState<'curriculum' | 'approvals'>('curriculum');
  const [step, setStep] = useState<number>(1);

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
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedLevel, setSelectedLevel] = useState<string>('');
  const [expandedGroupId, setExpandedGroupId] = useState<'cefr' | 'jlpt' | 'topik'>('cefr');
  const [manualSessionTarget, setManualSessionTarget] = useState<number>(0);

  // Syllabus
  const [syllabusOverview, setSyllabusOverview] = useState<string>('');
  const [syllabusPdfUrl, setSyllabusPdfUrl] = useState<string>('');
  const [syllabusPdfName, setSyllabusPdfName] = useState<string>('');
  const [syllabusUploading, setSyllabusUploading] = useState(false);
  const [masterPlannerUrl, setMasterPlannerUrl] = useState<string>('');
  const [masterPlannerName, setMasterPlannerName] = useState<string>('');
  const [masterPlannerUploading, setMasterPlannerUploading] = useState(false);
  const [syllabusModules, setSyllabusModules] = useState<Array<{ id: string; title: string; subTopics: string[] }>>([]);

  // Session Planner and LSRW
  const [sessions, setSessions] = useState<CurriculumSessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionMode, setSessionMode] = useState<'SINGLE' | 'BULK_ZIP'>('SINGLE');
  const [activeSessionNumber, setActiveSessionNumber] = useState<number>(1);
  const [extraSessionNumbers, setExtraSessionNumbers] = useState<number[]>([]);
  const [sessionTitle, setSessionTitle] = useState<string>('');
  const [blocks, setBlocks] = useState<SessionBlock[]>([]);
  const [lsrwDrafts, setLsrwDrafts] = useState<Record<LsrwSkillType, LsrwDraftItem[]>>(emptyAllLsrwDrafts);
  const [conceptDbId, setConceptDbId] = useState<string | undefined>(undefined);
  const [deletedLsrwIds, setDeletedLsrwIds] = useState<string[]>([]);

  // Student & Tutor resource uploading states
  const [studentResUploading, setStudentResUploading] = useState(false);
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

  const activeCourse = useMemo(
    () => (selectedCourseId ? filteredCourses.find((c) => c.id === selectedCourseId) || null : null),
    [filteredCourses, selectedCourseId]
  );

  const courseLevels = useMemo(() => getCourseLevels(activeCourse), [activeCourse]);

  // Reset level when course changes if current level not in courseLevels
  useEffect(() => {
    if (!activeCourse) return;
    if (!selectedLevel || !courseLevels.includes(selectedLevel)) {
      setSelectedLevel(courseLevels[0] || 'A1');
    }
  }, [activeCourse, courseLevels, selectedLevel]);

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
  const syllabusStorageKey = activeCourse?.id
    ? `isml_syllabus_${activeCourse.id}_${selectedLevel || 'default'}`
    : '';
  const syllabusModulesStorageKey = activeCourse?.id
    ? `isml_syllabus_modules_${activeCourse.id}_${selectedLevel || 'default'}`
    : '';

  useEffect(() => {
    if (!syllabusStorageKey) {
      setSyllabusOverview('');
      setSyllabusPdfUrl('');
      setSyllabusPdfName('');
      setMasterPlannerUrl('');
      setMasterPlannerName('');
      return;
    }
    try {
      const saved = localStorage.getItem(syllabusStorageKey) || '';
      setSyllabusOverview(saved);
      const match = saved.match(/Syllabus PDF:\s*([^\n(]+)\s*\((https?:\/\/[^)]+|\/[^)]+)\)/);
      if (match) {
        setSyllabusPdfName(match[1].trim());
        setSyllabusPdfUrl(match[2].trim());
      } else {
        setSyllabusPdfName('');
        setSyllabusPdfUrl('');
      }
      const plannerMatch = saved.match(/Master Session Planner:\s*([^\n(]+)\s*\((https?:\/\/[^)]+|\/[^)]+)\)/);
      if (plannerMatch) {
        setMasterPlannerName(plannerMatch[1].trim());
        setMasterPlannerUrl(plannerMatch[2].trim());
      } else {
        setMasterPlannerName('');
        setMasterPlannerUrl('');
      }
    } catch {
      setSyllabusOverview('');
    }
  }, [syllabusStorageKey]);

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

  // Fetch curriculum sessions for selected course
  const fetchSessions = useCallback(async (courseId: string) => {
    if (!courseId) {
      setSessions([]);
      return;
    }
    setLoadingSessions(true);
    try {
      const res = await fetch(`/api/portals/curriculum-sessions?courseId=${encodeURIComponent(courseId)}`);
      const json = await res.json();
      if (json?.status === 'success' && Array.isArray(json.data)) {
        setSessions(json.data);
      } else {
        setSessions([]);
      }
    } catch {
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    if (selectedCourseId) {
      fetchSessions(selectedCourseId);
    } else {
      setSessions([]);
    }
  }, [selectedCourseId, fetchSessions]);

  // Sessions for selected level
  const levelSessions = useMemo(
    () => sessions.filter((s) => !selectedLevel || s.cefrLevel === selectedLevel),
    [sessions, selectedLevel]
  );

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

  // Master Session Planner upload
  const handleMasterPlannerUpload = async (file: File) => {
    setMasterPlannerUploading(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadFileToPortal(file);
      if (uploaded) {
        setMasterPlannerUrl(uploaded.url);
        setMasterPlannerName(uploaded.fileName);
        setSyllabusOverview((prev) => {
          const line = `Master Session Planner: ${uploaded.fileName} (${uploaded.url})`;
          return prev ? `${prev}\n\n${line}` : line;
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Master Session Planner upload failed');
    } finally {
      setMasterPlannerUploading(false);
    }
  };

  // Student / Tutor resource upload
  const handleSessionResourceUpload = async (role: 'STUDENT' | 'TUTOR', file: File) => {
    const setter = role === 'STUDENT' ? setStudentResUploading : setTutorResUploading;
    const kind: BlockKind = role === 'STUDENT' ? 'KEY_CONCEPT' : 'GRAMMAR';
    const label = role === 'STUDENT' ? 'Student Resource' : 'Tutor Deck';
    setter(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadFileToPortal(file);
      if (uploaded) {
        setBlocks((prev) => {
          const filtered = prev.filter((b) => b.title !== label);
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
    setLsrwDrafts((prev) => ({
      ...prev,
      [skill]: prev[skill].map((item) => (item.localKey === localKey ? { ...item, uploading: true } : item)),
    }));
    try {
      const uploaded = await uploadFileToPortal(file);
      if (uploaded) {
        setLsrwDrafts((prev) => ({
          ...prev,
          [skill]: prev[skill].map((item) =>
            item.localKey === localKey
              ? { ...item, uploading: false, fileUrl: uploaded.url, fileName: uploaded.fileName }
              : item
          ),
        }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File upload failed');
      setLsrwDrafts((prev) => ({
        ...prev,
        [skill]: prev[skill].map((item) => (item.localKey === localKey ? { ...item, uploading: false } : item)),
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
          language: activeCourse?.language?.code || activeCourse?.language?.name || 'en',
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

          if (slotKey === 'listening' && slotFile.isTxt) {
            const textContent = (await slotFile.entry.async('string')).trim();
            let mp3Url = '';
            if (textContent) {
              const ttsRes = await fetch('/api/portals/tts-listening', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  text: textContent,
                  language: activeCourse?.language?.code || activeCourse?.language?.name || 'en',
                }),
              });
              const ttsJson = await ttsRes.json();
              if (ttsRes.ok && ttsJson.status === 'success' && ttsJson.url) {
                mp3Url = ttsJson.url;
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
      // 1. Delete removed LSRW items
      for (const id of deletedLsrwIds) {
        await fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      }

      // 2. Save or delete CONCEPT row
      const blocksToSave = [...blocks];
      if (activeSessionNumber === 1 && masterPlannerUrl) {
        const existingIdx = blocksToSave.findIndex((b) => b.title === 'Master Session Planner');
        const plannerBlock: SessionBlock = {
          localKey: existingIdx >= 0 ? blocksToSave[existingIdx].localKey : makeLocalKey(),
          kind: 'KEY_CONCEPT',
          title: 'Master Session Planner',
          content: '',
          fileName: masterPlannerName || 'Master Session Planner',
          fileUrl: masterPlannerUrl,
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
      const hasConcept = blocksToSave.length > 0 || sessionTitle.trim().length > 0;
      if (hasConcept) {
        const url = conceptDbId
          ? `/api/portals/curriculum-sessions/${encodeURIComponent(conceptDbId)}`
          : '/api/portals/curriculum-sessions';
        const method = conceptDbId ? 'PUT' : 'POST';
        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseId: selectedCourseId,
            cefrLevel: selectedLevel,
            sessionNumber: activeSessionNumber,
            sessionTitle: sessionTitle.trim() || `Session ${activeSessionNumber}`,
            skillType: 'CONCEPT',
            content: serializeBlocksToContent(blocksToSave),
          }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.message || 'Failed to save session resources');
        }
      } else if (conceptDbId) {
        await fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(conceptDbId)}`, {
          method: 'DELETE',
        });
      }

      // 3. Save LSRW items
      for (const skill of LSRW_KINDS) {
        for (const item of lsrwDrafts[skill]) {
          const populated = isLsrwPopulated(item);
          if (!populated && item.dbId) {
            await fetch(`/api/portals/curriculum-sessions/${encodeURIComponent(item.dbId)}`, {
              method: 'DELETE',
            });
            continue;
          }
          if (!populated) continue;

          const url = item.dbId
            ? `/api/portals/curriculum-sessions/${encodeURIComponent(item.dbId)}`
            : '/api/portals/curriculum-sessions';
          const method = item.dbId ? 'PUT' : 'POST';
          const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              courseId: selectedCourseId,
              cefrLevel: selectedLevel,
              sessionNumber: activeSessionNumber,
              sessionTitle: item.title.trim() || sessionTitle.trim() || `Session ${activeSessionNumber}`,
              skillType: skill,
              content: serializeLsrwContent(item.content, item.questions, item.referenceAudioUrl),
              fileUrl: item.fileUrl || null,
              assignmentLink: item.assignmentLink || null,
              speakingPrompt: item.speakingPrompt || null,
            }),
          });
          if (!res.ok) {
            const j = await res.json().catch(() => ({}));
            throw new Error(j.message || `Failed to save ${skill}`);
          }
        }
      }

      await fetchSessions(selectedCourseId);
      setSavedToast(`Session ${activeSessionNumber} (${selectedLevel}) saved & published!`);
      setTimeout(() => setSavedToast(''), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save curriculum');
    } finally {
      setSubmitting(false);
    }
  };

  const studentResourceBlock = blocks.find((b) => b.title === 'Student Resource');
  const tutorResourceBlock = blocks.find((b) => b.title === 'Tutor Deck');

  const canGoNext =
    (step === 1 && Boolean(selectedCourseId && selectedLevel)) ||
    step === 2 ||
    step === 3;

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] min-h-screen pb-24 space-y-4 sm:space-y-5 font-sans">
      {/* Compact Header */}
      <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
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

      {/* Top-Level Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('curriculum')}
          className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold border-2 border-[#0D1B3E] transition-all cursor-pointer ${
            activeTab === 'curriculum'
              ? 'bg-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]'
              : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Curriculum Builder</span>
        </button>
      </div>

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
                const clickable = s.id === 1 || (Boolean(selectedCourseId && selectedLevel) && s.id <= 4);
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
                <div>
                  <h2 className="text-base font-black text-[#0D1B3E]">1. Select Course</h2>
                  <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">Tap a course card to configure its curriculum.</p>
                </div>

                {loading ? (
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0D1B3E]/70 py-8 justify-center">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading courses...
                  </div>
                ) : filteredCourses.length === 0 ? (
                  <div className="text-sm font-bold text-[#0D1B3E]/65 py-8 text-center">No published courses found.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredCourses.map((course) => {
                      const selected = selectedCourseId === course.id;
                      return (
                        <button
                          key={course.id}
                          type="button"
                          onClick={() => setSelectedCourseId(course.id)}
                          className={`min-h-[44px] min-w-0 w-full text-left p-3.5 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                            selected
                              ? 'bg-[#FEF3C7] ring-2 ring-[#F59E0B] shadow-[3px_3px_0px_#0D1B3E]'
                              : 'bg-[#FEF9E7] hover:bg-[#FEF3C7]/60 shadow-[2px_2px_0px_#0D1B3E]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E] bg-[#E0F2FE] border border-[#0D1B3E] px-2 py-0.5 rounded-lg">
                              {course.code}
                            </span>
                            {course.language?.name && (
                              <span className="text-[11px] font-bold text-[#0D1B3E] bg-[#FFFDF5] border border-[#0D1B3E] px-2 py-0.5 rounded-full">
                                {course.language.name}
                              </span>
                            )}
                          </div>
                          <div className="font-extrabold text-sm text-[#0D1B3E] line-clamp-2">{course.name}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {activeCourse && (
                <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-5">
                  <div>
                    <h2 className="text-base font-black text-[#0D1B3E]">2. Select Level &amp; Total Sessions</h2>
                    <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">Choose the proficiency level and planned session count.</p>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {LEVEL_GROUPS.map((group) => {
                        const isGroupExpanded = expandedGroupId === group.id;
                        const hasSelectedLevel = group.levels.includes(selectedLevel);
                        return (
                          <button
                            key={group.id}
                            type="button"
                            onClick={() => setExpandedGroupId(group.id)}
                            className={`min-h-[44px] text-left px-3.5 py-3 rounded-xl transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                              isGroupExpanded || hasSelectedLevel ? group.cardActive : group.cardIdle
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span className="text-xs font-extrabold leading-snug">{group.label}</span>
                              {hasSelectedLevel && (
                                <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-black ${group.badgeClass}`}>
                                  {selectedLevel}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-bold opacity-80">{group.range}</span>
                          </button>
                        );
                      })}
                    </div>

                    {(() => {
                      const activeGroup = LEVEL_GROUPS.find((g) => g.id === expandedGroupId) || LEVEL_GROUPS[0];
                      const visibleLevels = activeGroup.levels.filter((lvl) => courseLevels.includes(lvl));
                      return (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {visibleLevels.map((lvl) => {
                            const active = selectedLevel === lvl;
                            return (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => setSelectedLevel(lvl)}
                                className={`min-h-[38px] min-w-0 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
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
                      );
                    })()}
                  </div>

                  <div className="w-full sm:max-w-xs">
                    <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1.5">
                      Total Planned Sessions
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={manualSessionTarget || activeCourse.totalSessions || 1}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1);
                        setManualSessionTarget(val);
                        if (selectedCourseId && selectedLevel) {
                          try {
                            localStorage.setItem(`isml_session_target_${selectedCourseId}_${selectedLevel}`, String(val));
                          } catch {
                            // ignore
                          }
                        }
                      }}
                      className="w-full rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] px-3.5 py-2 text-sm font-extrabold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                    />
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

                  {syllabusPdfUrl && renderSmartFilePreview(syllabusPdfUrl, syllabusPdfName || 'Syllabus.pdf', () => {
                    setSyllabusPdfUrl('');
                    setSyllabusPdfName('');
                  })}
                </div>

                <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-4">
                  <div>
                    <h2 className="text-base font-black text-[#0D1B3E]">Master Session Planner (80-Session Overview — PDF / XLSX)</h2>
                    <p className="text-xs font-medium text-[#0D1B3E]/75 mt-0.5">
                      Upload the master session planner for {activeCourse?.code} ({selectedLevel}).
                    </p>
                  </div>

                  <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] p-6 cursor-pointer transition-colors">
                    <input
                      type="file"
                      accept=".pdf,.xlsx,.xls"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleMasterPlannerUpload(f);
                      }}
                    />
                    {masterPlannerUploading ? (
                      <Loader2 className="w-7 h-7 text-[#0D1B3E] animate-spin mb-2" />
                    ) : (
                      <Upload className="w-7 h-7 text-[#0D1B3E] mb-2" />
                    )}
                    <span className="text-sm font-extrabold text-[#0D1B3E]">
                      {masterPlannerUploading ? 'Uploading Master Session Planner...' : 'Click to upload Master Session Planner'}
                    </span>
                    <span className="text-xs font-semibold text-[#0D1B3E]/70 mt-0.5">PDF or XLSX up to 25MB</span>
                  </label>

                  {masterPlannerUrl && renderSmartFilePreview(masterPlannerUrl, masterPlannerName || 'Master Session Planner', () => {
                    setMasterPlannerUrl('');
                    setMasterPlannerName('');
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Session Planner and LSRW */}
          {step === 3 && (
            <div className="space-y-4 sm:space-y-5">
              {/* Mode Toggle */}
              <div className="bg-[#FEF9E7] rounded-2xl border-2 border-[#0D1B3E] p-1.5 flex sm:inline-flex gap-1.5 shadow-[2px_2px_0px_#0D1B3E] w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setSessionMode('SINGLE')}
                  className={`min-h-[38px] min-w-0 flex-1 sm:flex-none px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer border-2 ${
                    sessionMode === 'SINGLE'
                      ? 'bg-[#0D1B3E] text-[#FFFDF5] border-[#0D1B3E] shadow-[2px_2px_0px_#F59E0B]'
                      : 'bg-[#FFFDF5] text-[#0D1B3E] border-transparent hover:bg-[#FEF3C7]'
                  }`}
                >
                  Single Session Upload
                </button>
                <button
                  type="button"
                  onClick={() => setSessionMode('BULK_ZIP')}
                  className={`min-h-[38px] min-w-0 flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer border-2 ${
                    sessionMode === 'BULK_ZIP'
                      ? 'bg-[#0D1B3E] text-[#FFFDF5] border-[#0D1B3E] shadow-[2px_2px_0px_#F59E0B]'
                      : 'bg-[#FFFDF5] text-[#0D1B3E] border-transparent hover:bg-[#FEF3C7]'
                  }`}
                >
                  <FolderArchive className="w-4 h-4" /> Bulk ZIP Import
                </button>
              </div>

              {sessionMode === 'BULK_ZIP' ? (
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
                  {/* Session Pill Selector */}
                  <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-[#0D1B3E]/75">
                        Select Session {loadingSessions && '(Loading...)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = (sessionNumbers[sessionNumbers.length - 1] || 0) + 1;
                          setExtraSessionNumbers((prev) => [...prev, next]);
                          setActiveSessionNumber(next);
                        }}
                        className="min-h-[36px] shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FEF3C7] hover:bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Session
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {sessionNumbers.map((num) => {
                        const active = activeSessionNumber === num;
                        const hasSaved = levelSessions.some((s) => s.sessionNumber === num);
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setActiveSessionNumber(num)}
                            className={`min-h-[38px] min-w-0 px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                              active
                                ? 'bg-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]'
                                : hasSaved
                                  ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                                  : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                            }`}
                          >
                            <span>S{num}</span>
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

                  {/* Session Resource PDF/PPTX (Student & Tutor) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Student Resource */}
                    <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3 min-w-0">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-black text-[#0D1B3E]">Student Resource (PDF/PPTX)</h3>
                          <p className="text-xs font-medium text-[#0D1B3E]/70">Handout or workbook for students</p>
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-[#E0F2FE] border border-[#0D1B3E] flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4 text-[#0D1B3E]" />
                        </div>
                      </div>
                      <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] p-3 cursor-pointer text-xs font-extrabold text-[#0D1B3E]">
                        <input
                          type="file"
                          accept=".pdf,.ppt,.pptx,.doc,.docx"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSessionResourceUpload('STUDENT', f);
                          }}
                        />
                        {studentResUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {studentResUploading ? 'Uploading...' : 'Upload Student PDF/PPTX'}
                      </label>
                      {studentResourceBlock?.fileUrl &&
                        renderSmartFilePreview(studentResourceBlock.fileUrl, studentResourceBlock.fileName, () =>
                          setBlocks((prev) => prev.filter((b) => b.localKey !== studentResourceBlock.localKey))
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
                        renderSmartFilePreview(tutorResourceBlock.fileUrl, tutorResourceBlock.fileName, () =>
                          setBlocks((prev) => prev.filter((b) => b.localKey !== tutorResourceBlock.localKey))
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
                                      accept={ACCEPTED_MEDIA_DOCS}
                                      className="hidden"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleLsrwFileUpload(skill, draft.localKey, f);
                                      }}
                                    />
                                    {draft.uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                                    {draft.uploading ? 'Uploading...' : `Upload ${meta.label} File`}
                                  </label>

                                  {draft.fileUrl &&
                                    renderSmartFilePreview(draft.fileUrl, draft.fileName, () =>
                                      setLsrwDrafts((prev) => ({
                                        ...prev,
                                        [skill]: prev[skill].map((item) =>
                                          item.localKey === draft.localKey ? { ...item, fileUrl: '', fileName: '' } : item
                                        ),
                                      }))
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

                                  {/* Reference Audio (e.g. for Reading) */}
                                  {skill === 'READING' && (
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
                                                          correctIndex: 0,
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

                                        {q.type === 'MCQ' && (
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                            {(['A', 'B', 'C', 'D'] as const).map((letter, optIdx) => {
                                              const opts = q.options || ['', '', '', ''];
                                              const isCorrect = (q.correctIndex ?? 0) === optIdx;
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
                      <a
                        href={syllabusPdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#F59E0B] text-[#0D1B3E] text-xs font-extrabold border border-[#0D1B3E]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview PDF
                      </a>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-3.5 sm:col-span-2">
                  <div className="text-xs font-extrabold text-[#0D1B3E]/75">Master Session Planner</div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <div className="font-black text-[#0D1B3E] truncate">
                      {masterPlannerUrl ? masterPlannerName || 'File Attached' : 'No file uploaded'}
                    </div>
                    {masterPlannerUrl && (
                      <a
                        href={masterPlannerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#F59E0B] text-[#0D1B3E] text-xs font-extrabold border border-[#0D1B3E] shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview
                      </a>
                    )}
                  </div>
                </div>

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
                        {blocks.filter((b) => b.fileUrl).map((b) => {
                          const isPpt = /\.(ppt|pptx)(\?|$)/i.test(b.fileName || b.fileUrl || '');
                          const viewerUrl = isPpt
                            ? `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(b.fileUrl || '')}`
                            : b.fileUrl;
                          return (
                            <a
                              key={b.localKey}
                              href={viewerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-extrabold"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{b.fileName || b.title || 'View Material'}</span>
                            </a>
                          );
                        })}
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
                                <a
                                  href={/\.(ppt|pptx)(\?|$)/i.test(item.fileName || item.fileUrl) ? `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(item.fileUrl)}` : item.fileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E] text-xs font-extrabold"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Preview {item.fileName || `File ${idx + 1}`}</span>
                                </a>
                              ) : (
                                <p className="text-xs font-medium text-[#0D1B3E] line-clamp-2">{item.content || item.speakingPrompt || item.title}</p>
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
    </div>
  );
}
