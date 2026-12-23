// ============================================================================
// AiYpan LMS — CREATE / EDIT BATCH DRAWER
// Pure Course-Centric Batch Cohort Initialization:
// - Direct Course Selection (Select created course from dropdown/picker)
// - No College dropdown clutter (automatically bound to current campus scope)
// - Class Timing & Schedule Days configuration (Morning/Evening, Days of week)
// - Lead Faculty & Staff / Tutor assignment
// - Intake capacity & student allocation
// ============================================================================

"use client";

import React, { useState, useEffect, useMemo } from 'react';
import {
  Layers,
  X,
  Plus,
  Sparkles,
  Calendar,
  BookOpen,
  Users,
  Clock,
  UserCheck,
  CheckCircle2,
  Info,
  GraduationCap,
  School,
  Building2,
  Check,
  Search,
  UserPlus,
  ShieldCheck,
  HelpCircle,
  Lock,
  User,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { Batch, CourseSummary } from '@/types/rbac';
import { useToast } from '@/context/ToastContext';
import { useCollege } from '@/context/CollegeContext';
import BatchScheduleCalendar from './BatchScheduleCalendar';
import { notificationStore } from '@/services/notificationStore';
import { getTabToken } from '@/lib/tabSession';
import { fastCache } from '@/lib/fastCache';

interface CreateBatchDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onBatchCreated: (newBatch: Batch) => void;
  editBatch?: Batch | null;
  onBatchUpdated?: (batch: Batch) => void;
}

const COLLEGE_PRESET_TIMINGS = [
  '07:00 AM – 08:30 AM (Early Morning)',
  '09:00 AM – 10:30 AM (Morning Intensive)',
  '11:30 AM – 01:00 PM (Mid-Day Session)',
  '02:00 PM – 03:30 PM (Afternoon Track)',
  '05:00 PM – 06:30 PM (Evening Fast-Track)',
  '07:00 PM – 08:30 PM (Night Professional)',
];

const SCHOOL_PRESET_TIMINGS = [
  '08:30 AM – 09:10 AM (Period 1 • 40m Cat 2)',
  '09:15 AM – 09:55 AM (Period 2 • 40m Cat 2)',
  '10:15 AM – 10:55 AM (Period 3 • 40m Cat 2)',
  '11:00 AM – 11:45 AM (Period 4 • 45m Cat 3)',
  '12:30 PM – 01:10 PM (Period 5 • 40m Cat 2)',
  '01:15 PM – 01:55 PM (Period 6 • 40m Cat 2)',
];

const PRESET_TIMINGS = COLLEGE_PRESET_TIMINGS;

const WEEK_DAYS = [
  { id: 'MON', label: 'Mon' },
  { id: 'TUE', label: 'Tue' },
  { id: 'WED', label: 'Wed' },
  { id: 'THU', label: 'Thu' },
  { id: 'FRI', label: 'Fri' },
  { id: 'SAT', label: 'Sat' },
  { id: 'SUN', label: 'Sun' },
];

type SchedulePreset = 'MWF' | 'TTS' | 'WEEKDAYS' | 'WEEKEND' | 'CUSTOM';

function inferSchedulePreset(days: string[]): SchedulePreset {
  const set = new Set(days.map((d) => d.toUpperCase()));
  if (set.size === 5 && ['MON', 'TUE', 'WED', 'THU', 'FRI'].every((d) => set.has(d))) {
    return 'WEEKDAYS';
  }
  if (set.size > 0 && Array.from(set).every((d) => d === 'SAT' || d === 'SUN')) {
    return 'WEEKEND';
  }
  return 'CUSTOM';
}

const PRESET_STAFFS = [
  'Joy Jk',
  'Mme. Claire Fontaine',
  'Herr Wolfgang Meyer',
  'Sensei Kenji Takahashi',
  'Prof. Rajesh Raman',
  'Ms. Ananya Sharma (TA)',
  'Mr. Karthik Sundaram (TA)',
];

function to24HourTime(raw: string): string | null {
  const match = raw
    .replace(/\u202f|\u00a0/g, ' ')
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM|A\.M\.|P\.M\.))?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3]?.replace(/\./g, '').toUpperCase();
  if (minutes < 0 || minutes > 59) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function parseSlotTimes24(slot: string): { startTime: string; endTime: string } | null {
  if (!slot) return null;
  const normalized = String(slot).replace(/\u202f|\u00a0/g, ' ');
  const matches = Array.from(
    normalized.matchAll(/(\d{1,2}:\d{2}(?:\s*(?:AM|PM|A\.M\.|P\.M\.))?)/gi)
  );
  if (matches.length < 2) return null;
  const startTime = to24HourTime(matches[0][1]);
  const endTime = to24HourTime(matches[1][1]);
  if (!startTime || !endTime) return null;
  return { startTime, endTime };
}

const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

function normalizeScheduleDays(rawDays: unknown): string[] {
  if (!Array.isArray(rawDays)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of rawDays) {
    let code: string | null = null;
    if (typeof item === 'number' || /^\d+$/.test(String(item).trim())) {
      const idx = Number(item);
      if (idx === 7) code = 'SUN';
      else if (idx >= 0 && idx <= 6) code = DAY_CODES[idx];
    } else {
      const candidate = String(item).trim().toUpperCase().slice(0, 3);
      if (WEEK_DAYS.some((wd) => wd.id === candidate)) {
        code = candidate;
      }
    }
    if (code && !seen.has(code)) {
      seen.add(code);
      result.push(code);
    }
  }
  return result;
}

function formatLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCourseTargetSessions(course?: CourseSummary | null): number {
  if (!course) return 0;
  const c = course as CourseSummary & {
    totalSessions?: number | string | null;
    sessionsCount?: number | string | null;
    totalHours?: number | string | null;
  };
  for (const candidate of [c.totalSessions, c.sessionsCount, c.totalHours]) {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return 0;
}

function generateMatchingDates(
  startYmd: string,
  endYmd: string,
  activeDays: string[],
  disabledDays: string[],
  targetCount: number
): string[] {
  if (!startYmd || activeDays.length === 0) return [];
  const [y, m, d] = startYmd.split('-').map(Number);
  if (!y || !m || !d) return [];

  const allowed = new Set(
    activeDays.map((day) => day.toUpperCase()).filter((day) => !disabledDays.includes(day))
  );
  if (allowed.size === 0) return [];

  const results: string[] = [];
  const maxDaysToScan = targetCount > 0 ? Math.max(365 * 4, targetCount * 14) : 730;

  for (let offset = 0; offset < maxDaysToScan; offset++) {
    const cursor = new Date(y, m - 1, d + offset);
    const ymd = formatLocalYmd(cursor);
    if (targetCount === 0 && endYmd && ymd > endYmd) break;
    const dayCode = DAY_CODES[cursor.getDay()];
    if (allowed.has(dayCode)) {
      results.push(ymd);
      if (targetCount > 0 && results.length >= targetCount) break;
    }
  }
  return results;
}

export default function CreateBatchDrawer({
  isOpen,
  onClose,
  onBatchCreated,
  editBatch,
  onBatchUpdated,
}: CreateBatchDrawerProps) {
  const { showSuccess, showError } = useToast();
  const { isSchoolMode, selectedCollegeId, institutions, filteredInstitutions } = useCollege();

  // Active courses from API (direct from database)
  const [coursesList, setCoursesList] = useState<CourseSummary[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');

  const activePresetTimings = isSchoolMode ? SCHOOL_PRESET_TIMINGS : COLLEGE_PRESET_TIMINGS;
  const isEditMode = Boolean(editBatch);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) setStep(1);
  }, [isOpen]);

  // Form states
  const [name, setName] = useState('');
  const [academicYear, setAcademicYear] = useState('2026–2027');
  const [admissionYear, setAdmissionYear] = useState(2026);
  const [graduationYear, setGraduationYear] = useState(2027);
  const [sectionsCount, setSectionsCount] = useState(1);
  const [studentsCount, setStudentsCount] = useState<number | ''>('');
  const [showCustomCalendar, setShowCustomCalendar] = useState(false);
  const [status, setStatus] = useState<'ACTIVE' | 'GRADUATED' | 'INACTIVE' | 'DRAFT'>('ACTIVE');

  // Institution Scope Selection (School vs College vs Individual / Direct Students vs All)
  const [instCategory, setInstCategory] = useState<'ALL' | 'COLLEGE' | 'SCHOOL' | 'INDIVIDUAL'>('ALL');
  const [targetInstitutionId, setTargetInstitutionId] = useState<string>('ALL');

  // Strictly bind batch institute to the selected course's assigned institute
  useEffect(() => {
    if (!selectedCourseId || !coursesList.length) return;
    const course = coursesList.find((c: any) => c.id === selectedCourseId);
    if (course) {
      setTargetInstitutionId('ALL');
      if (!(isEditMode && (editBatch as any)?.startDate)) {
        if ((course as any).startDate) {
          setScheduleStartDate(String((course as any).startDate).split('T')[0]);
        } else {
          setScheduleStartDate(formatLocalYmd(new Date()));
        }
      }
      if (!(isEditMode && (editBatch as any)?.endDate) && (course as any).endDate) {
        setScheduleEndDate(String((course as any).endDate).split('T')[0]);
      }
    }
  }, [selectedCourseId, coursesList, isEditMode, editBatch]);

  // Real Database Students
  const [availableStudents, setAvailableStudents] = useState<any[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [showRoster, setShowRoster] = useState(false);
  const [studentSearchTerm, setStudentSearchTerm] = useState('');
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Real Database Faculty / Tutors
  const [availableFaculty, setAvailableFaculty] = useState<any[]>([]);
  const [leadFacultyId, setLeadFacultyId] = useState<string>('');
  const [substituteFacultyId, setSubstituteFacultyId] = useState<string>('');
  const [doubtFacultyId, setDoubtFacultyId] = useState<string>('');
  const [loadingFaculty, setLoadingFaculty] = useState(false);

  // Filter institutions based on Category
  const filteredInstitutionsList = useMemo(() => {
    if (instCategory === 'ALL' || instCategory === 'INDIVIDUAL') return institutions;
    if (instCategory === 'SCHOOL') {
      return institutions.filter((i) => i.type === 'SCHOOL' || i.name.toLowerCase().includes('school'));
    }
    return institutions.filter((i) => i.type !== 'SCHOOL' && !i.name.toLowerCase().includes('school'));
  }, [institutions, instCategory]);

  // Fetch real students matching institution / category
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoadingStudents(true);
    const instParam = targetInstitutionId !== 'ALL' ? `?collegeId=${encodeURIComponent(targetInstitutionId)}` : '';

    // Resilient student fetching
    const fetchStudents = async () => {
      try {
        let res;
        try {
          res = await fetch(`/api/portals/students${instParam}`);
          if (!res.ok) throw new Error();
        } catch {
          res = await fetch(`/api/portals/students${instParam}`);
        }
        const json = await res.json();
        let list = (json && json.status === 'success' && Array.isArray(json.data)) ? json.data : [];

        if (list.length === 0) {
          const fallbackStudents = ([] as any[]);
          if (Array.isArray(fallbackStudents)) {
            list = fallbackStudents.map((s: any, idx: number) => ({
              id: s.id || s.studentId || `std-${idx + 1}`,
              ...s,
            }));
          }
        }

        // Precise Filtering based on Category and Selected Institution Dropdown
        if (targetInstitutionId !== 'ALL') {
          list = list.filter((s: any) =>
            s.tenantId === targetInstitutionId ||
            s.collegeId === targetInstitutionId ||
            s.tenantCode === targetInstitutionId
          );
        } else if (instCategory === 'COLLEGE') {
          list = list.filter((s: any) =>
            s.tenantCode === 'AMER-COL' ||
            (s.tenantName && /american|college/i.test(s.tenantName))
          );
        } else if (instCategory === 'SCHOOL') {
          list = list.filter((s: any) =>
            s.tenantCode === 'SIVA-LIONS' ||
            (s.tenantName && /lion|siva|school/i.test(s.tenantName))
          );
        } else if (instCategory === 'INDIVIDUAL') {
          list = list.filter((s: any) =>
            s.enrollmentType === 'INDIVIDUAL' ||
            s.tenantCode === 'INDIVIDUAL' ||
            s.status === 'ACTIVE'
          );
        }

        if (cancelled) return;
        setAvailableStudents(list);
        setSelectedStudentIds([]);
      } catch {
        if (cancelled) return;
        try {
          const fallbackStudents = ([] as any[]);
          if (Array.isArray(fallbackStudents)) {
            let data = fallbackStudents.map((s: any, idx: number) => ({
              id: s.id || s.studentId || `std-${idx + 1}`,
              ...s,
            }));
            if (targetInstitutionId !== 'ALL') {
              data = data.filter((s: any) => s.tenantId === targetInstitutionId || s.collegeId === targetInstitutionId);
            } else if (instCategory === 'COLLEGE') {
              data = data.filter((s: any) => s.tenantCode === 'AMER-COL');
            } else if (instCategory === 'SCHOOL') {
              data = data.filter((s: any) => s.tenantCode === 'SIVA-LIONS');
            }
            setAvailableStudents(data);
            setSelectedStudentIds([]);
          }
        } catch {
          setAvailableStudents([]);
          setSelectedStudentIds([]);
        }
      } finally {
        if (!cancelled) setLoadingStudents(false);
      }
    };
    fetchStudents();
    return () => { cancelled = true; };
  }, [isOpen, targetInstitutionId, instCategory]);

  // Fetch real faculty / tutors based on institution
  useEffect(() => {
    if (!isOpen) return;
    setLoadingFaculty(true);
    const instParam = targetInstitutionId !== 'ALL' ? `?collegeId=${encodeURIComponent(targetInstitutionId)}` : '';

    const fetchFaculty = async () => {
      try {
        let res;
        try {
          res = await fetch(`/api/portals/faculty${instParam}`);
          if (!res.ok) throw new Error();
        } catch {
          res = await fetch(`/api/portals/faculty${instParam}`);
        }
        const json = await res.json();
        if (json && json.status === 'success' && Array.isArray(json.data) && json.data.length > 0) {
          const list = json.data;
          setAvailableFaculty(list);
          if (editBatch) {
            const leadMatch = editBatch.assignedFacultyName
              ? list.find((f: any) => String(f.name || '').trim().toLowerCase() === String(editBatch.assignedFacultyName).trim().toLowerCase())
              : null;
            const doubtMatch = editBatch.assignedStaffNames?.[0]
              ? list.find((f: any) => String(f.name || '').trim().toLowerCase() === String(editBatch.assignedStaffNames?.[0] || '').trim().toLowerCase())
              : null;
            const subMatch = editBatch.assignedStaffNames?.[1]
              ? list.find((f: any) => String(f.name || '').trim().toLowerCase() === String(editBatch.assignedStaffNames?.[1] || '').trim().toLowerCase())
              : null;
            setLeadFacultyId(leadMatch?.id || list[0].id);
            setSubstituteFacultyId(subMatch?.id || list[1]?.id || list[0].id);
            setDoubtFacultyId(doubtMatch?.id || list[2]?.id || list[1]?.id || list[0].id);
          } else {
            if (!leadFacultyId) setLeadFacultyId(list[0].id);
            if (!substituteFacultyId) setSubstituteFacultyId(list[1]?.id || list[0].id);
            if (!doubtFacultyId) setDoubtFacultyId(list[2]?.id || list[1]?.id || list[0].id);
          }
        } else {
          throw new Error();
        }
      } catch {
        try {
          const fallback = ([] as any[]);
          if (Array.isArray(fallback) && fallback.length > 0) {
            setAvailableFaculty(fallback);
            if (!leadFacultyId) setLeadFacultyId(fallback[0].id);
            if (!substituteFacultyId && fallback.length > 1) setSubstituteFacultyId(fallback[1].id);
            if (!doubtFacultyId && fallback.length > 2) setDoubtFacultyId(fallback[2].id);
          }
        } catch { }
      } finally {
        setLoadingFaculty(false);
      }
    };
    fetchFaculty();
  }, [isOpen, targetInstitutionId]);

  // Toggle single student selection
  const toggleStudent = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((sId) => sId !== id) : [...prev, id]
    );
  };

  // Select all / Deselect all
  const selectAllStudents = () => {
    setSelectedStudentIds(availableStudents.map((s) => s.id));
  };
  const deselectAllStudents = () => {
    setSelectedStudentIds([]);
  };

  // Filter students by search term
  const displayedStudents = useMemo(() => {
    if (!studentSearchTerm.trim()) return availableStudents;
    const q = studentSearchTerm.toLowerCase().trim();
    return availableStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        (s.email && s.email.toLowerCase().includes(q)) ||
        (s.collegeName && s.collegeName.toLowerCase().includes(q))
    );
  }, [availableStudents, studentSearchTerm]);

  // Schedule & Timing
  const [isCustomTiming, setIsCustomTiming] = useState(false);
  const [batchTiming, setBatchTiming] = useState(() => activePresetTimings[0]);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [selectedDays, setSelectedDays] = useState<string[]>([]);
  const [schedulePreset, setSchedulePreset] = useState<SchedulePreset>('MWF');
  const [excludedDates, setExcludedDates] = useState<string[]>([]);
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [recurrence, setRecurrence] = useState<'WEEKLY' | 'BIWEEKLY'>('WEEKLY');
  const [scheduleStartDate, setScheduleStartDate] = useState<string>(() => formatLocalYmd(new Date()));
  const [scheduleEndDate, setScheduleEndDate] = useState<string>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 3);
    return formatLocalYmd(d);
  });
  const [assignedFaculty, setAssignedFaculty] = useState(PRESET_STAFFS[0]);
  const [assignedStaffTutor, setAssignedStaffTutor] = useState(PRESET_STAFFS[5]);

  // Fetch live courses from API with resilient local route fallback
  useEffect(() => {
    async function loadCourses() {
      try {
        let res;
        try {
          res = await fetch('/api/portals/courses');
          if (!res.ok) throw new Error();
        } catch {
          res = await fetch('/api/portals/courses');
        }
        const json = await res.json();
        if (json?.status === 'success' && Array.isArray(json.data) && json.data.length > 0) {
          const publishedCourses = json.data.filter((c: any) => !c.status || c.status === 'PUBLISHED');
          setCoursesList(publishedCourses);
          if (!selectedCourseId && publishedCourses.length > 0) {
            setSelectedCourseId(publishedCourses[0].id);
          }
        } else {
          // Fallback to realDbCourses directly
          const fallback = ([] as any[]);
          if (Array.isArray(fallback) && fallback.length > 0) {
            setCoursesList(fallback as any);
            if (!selectedCourseId) {
              setSelectedCourseId(fallback[0].id);
            }
          }
        }
      } catch {
        const fallback = ([] as any[]);
        if (Array.isArray(fallback) && fallback.length > 0) {
          setCoursesList(fallback as any);
          if (!selectedCourseId) {
            setSelectedCourseId(fallback[0].id);
          }
        }
      }
    }
    loadCourses();
  }, [isOpen]);

  // Helper to format 24h "HH:MM" to "hh:mm AM/PM"
  const formatTimeSlot = (timeStr: string) => {
    if (!timeStr) return '';
    const [h, m] = timeStr.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 || 12;
    return `${hour12.toString().padStart(2, '0')}:${(m || 0).toString().padStart(2, '0')} ${period}`;
  };

  const effectiveTiming = useMemo(() => {
    if (startTime && endTime) {
      return `${formatTimeSlot(startTime)} – ${formatTimeSlot(endTime)}`;
    }
    return isCustomTiming ? '' : batchTiming;
  }, [startTime, endTime, isCustomTiming, batchTiming]);

  const effectiveScheduleType = useMemo<'Weekday' | 'Weekend' | 'Custom'>(() => {
    if (
      schedulePreset === 'WEEKEND' ||
      (selectedDays.length > 0 && selectedDays.every((d) => d === 'SAT' || d === 'SUN'))
    ) {
      return 'Weekend';
    }
    if (
      schedulePreset === 'WEEKDAYS' ||
      (selectedDays.length > 0 &&
        selectedDays.every((d) => ['MON', 'TUE', 'WED', 'THU', 'FRI'].includes(d)))
    ) {
      return 'Weekday';
    }
    return 'Custom';
  }, [schedulePreset, selectedDays]);

  // Selected course object
  const selectedCourse = useMemo(() => {
    return coursesList.find((c) => c.id === selectedCourseId) || coursesList[0];
  }, [coursesList, selectedCourseId]);

  useEffect(() => {
    if (!isOpen || !coursesList.length) return;
    if (selectedCourseId && coursesList.some((c) => c.id === selectedCourseId)) return;
    if (editBatch) {
      const targetName = (editBatch.courseNames?.[0] || editBatch.programName || '').trim().toLowerCase();
      const matched = targetName
        ? coursesList.find((c) => String(c.name || '').trim().toLowerCase() === targetName)
        : undefined;
      setSelectedCourseId(matched?.id || coursesList[0].id);
    } else {
      setSelectedCourseId(coursesList[0].id);
    }
  }, [isOpen, coursesList, selectedCourseId, editBatch]);

  const [targetSessionsOverride, setTargetSessionsOverride] = useState<number | null>(null);
  const targetSessions = useMemo(
    () => targetSessionsOverride ?? (editBatch ? getCourseTargetSessions(selectedCourse) : 0),
    [targetSessionsOverride, editBatch, selectedCourse]
  );

  const skipNextCalendarResetRef = React.useRef(false);

  useEffect(() => {
    if (isOpen) {
      if (editBatch) {
        const editAny = editBatch as Batch & {
          startTime?: string;
          endTime?: string;
          startDate?: string;
          endDate?: string;
          excludedDates?: string[];
          extraDates?: string[];
        };
        setName(editBatch.name || '');
        setAcademicYear(editBatch.academicYear || (editBatch.admissionYear ? `${editBatch.admissionYear}–${editBatch.graduationYear}` : '2026–2027'));
        setAdmissionYear(editBatch.admissionYear || 2026);
        setGraduationYear(editBatch.graduationYear || 2027);
        setSectionsCount(editBatch.sectionsCount || 1);
        const cap = Number(editBatch.maxStudents ?? editBatch.studentsCount ?? 0);
        setStudentsCount(cap > 0 ? cap : '');
        setSelectedCourseId(editBatch.courseIds?.[0] || editBatch.programId || '');
        setStatus((editBatch.status as 'ACTIVE' | 'GRADUATED' | 'INACTIVE' | 'DRAFT') || 'ACTIVE');

        const existingTiming = editBatch.batchTiming || '';
        const parsedFromSlot = parseSlotTimes24(existingTiming);
        const parsedStartFallback = editAny.startTime ? to24HourTime(editAny.startTime) : null;
        const parsedEndFallback = editAny.endTime ? to24HourTime(editAny.endTime) : null;
        const parsedExisting =
          parsedFromSlot ||
          (parsedStartFallback && parsedEndFallback
            ? { startTime: parsedStartFallback, endTime: parsedEndFallback }
            : null);

        if (parsedExisting) {
          setStartTime(parsedExisting.startTime);
          setEndTime(parsedExisting.endTime);
        } else {
          setStartTime('');
          setEndTime('');
        }

        const matchedPreset = activePresetTimings.find((p) => {
          if (p === existingTiming) return true;
          if (!parsedExisting) return false;
          const pp = parseSlotTimes24(p);
          return pp?.startTime === parsedExisting.startTime && pp?.endTime === parsedExisting.endTime;
        });
        if (matchedPreset) {
          setBatchTiming(matchedPreset);
          setIsCustomTiming(false);
        } else {
          setIsCustomTiming(true);
          setBatchTiming(existingTiming || activePresetTimings[1] || PRESET_TIMINGS[1]);
        }

        const normalizedDays = normalizeScheduleDays(editBatch.scheduleDays);
        const resolvedDays = normalizedDays.length > 0 ? normalizedDays : ['MON', 'WED', 'FRI'];
        setSelectedDays(resolvedDays);
        setSchedulePreset(inferSchedulePreset(resolvedDays));

        if (editAny.startDate) {
          setScheduleStartDate(String(editAny.startDate).split('T')[0]);
        } else {
          setScheduleStartDate(formatLocalYmd(new Date()));
        }
        if (editAny.endDate) {
          setScheduleEndDate(String(editAny.endDate).split('T')[0]);
        } else {
          const fallbackEnd = new Date();
          fallbackEnd.setMonth(fallbackEnd.getMonth() + 3);
          setScheduleEndDate(formatLocalYmd(fallbackEnd));
        }

        const hydratedExcluded = Array.isArray(editAny.excludedDates) ? editAny.excludedDates : [];
        const hydratedExtra = Array.isArray(editAny.extraDates) ? editAny.extraDates : [];
        if (hydratedExcluded.length > 0 || hydratedExtra.length > 0) {
          skipNextCalendarResetRef.current = true;
        }
        setExcludedDates(hydratedExcluded);
        setExtraDates(hydratedExtra);
        setShowCustomCalendar(false);
        setAssignedFaculty(editBatch.assignedFacultyName || PRESET_STAFFS[0]);
        setAssignedStaffTutor(editBatch.assignedStaffNames?.[0] || PRESET_STAFFS[5]);
      } else {
        setName('');
        setAcademicYear('2026–2027');
        setAdmissionYear(2026);
        setGraduationYear(2027);
        setSectionsCount(1);
        setStudentsCount('');
        setStatus('ACTIVE');
        setBatchTiming(PRESET_TIMINGS[1]);
        setIsCustomTiming(false);
        setStartTime('');
        setEndTime('');
        setSelectedDays([]);
        setSchedulePreset('CUSTOM');
        setScheduleStartDate(formatLocalYmd(new Date()));
        const defaultEnd = new Date();
        defaultEnd.setMonth(defaultEnd.getMonth() + 3);
        setScheduleEndDate(formatLocalYmd(defaultEnd));
        setExcludedDates([]);
        setExtraDates([]);
        setShowCustomCalendar(false);
        setSelectedStudentIds([]);
        setAssignedFaculty(PRESET_STAFFS[0]);
        setAssignedStaffTutor(PRESET_STAFFS[5]);
      }
    }
  }, [isOpen, editBatch, activePresetTimings]);

  // Auto-fill batch title when course changes if not custom typed
  const handleCourseChange = (courseId: string) => {
    setSelectedCourseId(courseId);
    const crs = coursesList.find((c) => c.id === courseId);
    if (crs && (!name || name.includes('Cohort') || name.includes('Batch'))) {
      setName(`${crs.name} — Morning Cohort Alpha`);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const disabledDays = useMemo<string[]>(() => {
    if (schedulePreset === 'WEEKDAYS') return ['SAT', 'SUN'];
    if (schedulePreset === 'WEEKEND') return ['MON', 'TUE', 'WED', 'THU', 'FRI'];
    return [];
  }, [schedulePreset]);

  // Reset manual calendar customizations when course, start date, or weekly pattern changes
  useEffect(() => {
    if (skipNextCalendarResetRef.current) {
      skipNextCalendarResetRef.current = false;
      return;
    }
    setExcludedDates([]);
    setExtraDates([]);
  }, [selectedCourseId, scheduleStartDate, selectedDays, schedulePreset]);

  const autoGeneratedDates = useMemo(
    () =>
      generateMatchingDates(
        scheduleStartDate,
        scheduleEndDate,
        selectedDays,
        disabledDays,
        targetSessions
      ),
    [scheduleStartDate, scheduleEndDate, selectedDays, disabledDays, targetSessions]
  );

  const calendarEndDate = useMemo(() => {
    if (targetSessions > 0 && autoGeneratedDates.length > 0) {
      return autoGeneratedDates[autoGeneratedDates.length - 1];
    }
    return scheduleEndDate;
  }, [targetSessions, autoGeneratedDates, scheduleEndDate]);

  const selectedClassDates = useMemo(() => {
    const excludedSet = new Set(excludedDates);
    const disabledSet = new Set(disabledDays);
    const combined = new Set<string>();
    for (const d of autoGeneratedDates) {
      if (!excludedSet.has(d)) combined.add(d);
    }
    for (const d of extraDates) {
      const parsed = new Date(d + 'T00:00:00');
      const dayCode = DAY_CODES[parsed.getDay()];
      if (!disabledSet.has(dayCode)) {
        combined.add(d);
      }
    }
    return Array.from(combined).sort();
  }, [autoGeneratedDates, excludedDates, extraDates, disabledDays]);

  const effectiveEndDate = useMemo(() => {
    if (selectedClassDates.length > 0) {
      return selectedClassDates[selectedClassDates.length - 1];
    }
    return calendarEndDate || scheduleEndDate;
  }, [selectedClassDates, calendarEndDate, scheduleEndDate]);

  const isSessionTargetMet =
    targetSessions <= 0 || selectedClassDates.length === targetSessions;

  const sessionMismatchMessage = useMemo(() => {
    if (targetSessions <= 0 || selectedClassDates.length === targetSessions) return '';
    const diff = targetSessions - selectedClassDates.length;
    if (diff > 0) {
      return `Please select ${diff} more class date${diff === 1 ? '' : 's'} on the calendar to match the course target of ${targetSessions} sessions (currently ${selectedClassDates.length} / ${targetSessions}).`;
    }
    const extra = Math.abs(diff);
    return `You have ${extra} extra class date${extra === 1 ? '' : 's'} selected. Please remove ${extra} date${extra === 1 ? '' : 's'} on the calendar to match the course target of ${targetSessions} sessions (currently ${selectedClassDates.length} / ${targetSessions}).`;
  }, [targetSessions, selectedClassDates.length]);

  const applySchedulePreset = (preset: SchedulePreset) => {
    setSchedulePreset(preset);
    if (preset === 'MWF') {
      setSelectedDays(['MON', 'WED', 'FRI']);
      setExcludedDates([]);
      setExtraDates([]);
    } else if (preset === 'TTS') {
      setSelectedDays(['TUE', 'THU', 'SAT']);
      setExcludedDates([]);
      setExtraDates([]);
    } else if (preset === 'WEEKDAYS') {
      setSelectedDays(['MON', 'TUE', 'WED', 'THU', 'FRI']);
      setExcludedDates([]);
      setExtraDates([]);
    } else if (preset === 'WEEKEND') {
      setSelectedDays(['SAT', 'SUN']);
      setExcludedDates([]);
      setExtraDates([]);
    }
  };

  const toggleDay = (dayId: string) => {
    if (disabledDays.includes(dayId)) return;
    setSelectedDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId]
    );
    if (schedulePreset === 'MWF' || schedulePreset === 'TTS') {
      setSchedulePreset('CUSTOM');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step !== 3 || isSubmitting) return;
    if (!name.trim()) {
      showError('Please provide batch cohort title.');
      return;
    }
    if (!selectedCourseId && coursesList.length > 0) {
      showError('Please select a course for this batch.');
      return;
    }
    if (targetSessions > 0 && selectedClassDates.length !== targetSessions) {
      showError(sessionMismatchMessage);
      setStep(1);
      return;
    }

    const matchedCourse = coursesList.find((c) => c.id === selectedCourseId);
    const courseName = matchedCourse?.name || 'Selected Course';
    const courseCode = matchedCourse?.code || 'CRS';

    const currentInst = institutions.find((i) => i.id === selectedCollegeId) || institutions[0];

    const leadTutorObj = availableFaculty.find((f) => f.id === leadFacultyId) || availableFaculty[0];
    const subTutorObj = availableFaculty.find((f) => f.id === substituteFacultyId) || availableFaculty[1] || availableFaculty[0];
    const doubtTutorObj = availableFaculty.find((f) => f.id === doubtFacultyId) || availableFaculty[2] || availableFaculty[0];

    const leadFac = leadTutorObj?.name || selectedCourse?.facultyName || assignedFaculty || 'Lead Academic Faculty';
    const subFac = subTutorObj?.name || selectedCourse?.substituteTutors?.[0] || 'JK Faculty';
    const doubtFac = doubtTutorObj?.name || selectedCourse?.doubtSupportTutor || assignedStaffTutor || 'Prof. Antoine Martin';

    const assignedInst =
      targetInstitutionId !== 'ALL'
        ? institutions.find((i) => i.id === targetInstitutionId) || currentInst
        : currentInst;

    const assignedCount = selectedStudentIds.length > 0 ? selectedStudentIds.length : Number(studentsCount);

    if (isEditMode && editBatch) {
      const parsedFallback = parseSlotTimes24(batchTiming);
      const resolvedTimes =
        startTime && endTime
          ? { startTime, endTime }
          : parsedFallback || { startTime, endTime };
      const cleanTimingSlot =
        resolvedTimes.startTime && resolvedTimes.endTime
          ? `${formatTimeSlot(resolvedTimes.startTime)} – ${formatTimeSlot(resolvedTimes.endTime)}`
          : effectiveTiming;
      const maxStudentsVal = Number(studentsCount) > 0 ? Number(studentsCount) : (assignedCount > 0 ? assignedCount : 1);

      const patchPayload = {
        name: name.trim(),
        maxStudents: maxStudentsVal,
        studentsCount: maxStudentsVal,
        startTime: resolvedTimes.startTime,
        endTime: resolvedTimes.endTime,
        timingSlot: cleanTimingSlot,
        batchTiming: cleanTimingSlot,
        scheduleDays: selectedDays,
        scheduleType: effectiveScheduleType,
        startDate: scheduleStartDate || undefined,
        endDate: effectiveEndDate || scheduleEndDate || undefined,
        selectedClassDates,
        courseId: selectedCourseId || undefined,
        courseIds: selectedCourseId ? [selectedCourseId] : undefined,
        assignedFacultyName: leadFac,
        assignedStaffNames: [doubtFac, subFac],
      };

      setIsSubmitting(true);
      try {
        const token = getTabToken() || (typeof window !== 'undefined' ? (localStorage.getItem('token') || '') : '');
        const patchRes = await fetch(`/api/portals/batches/${encodeURIComponent(editBatch.id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(patchPayload),
        });

        if (!patchRes.ok) {
          let errorMessage = `Failed to update batch cohort (HTTP ${patchRes.status}).`;
          try {
            const errData = await patchRes.json();
            if (errData?.error || errData?.message) {
              errorMessage = errData.error || errData.message;
            }
          } catch {
            // ignore JSON parse failure
          }
          showError(errorMessage);
          return;
        }

        const savedJson = await patchRes.json().catch(() => null);
        const savedBatchData = savedJson?.data;

        fastCache.clear('/api/portals/batches');
        fastCache.clear('/api/live-classes');
        fastCache.clear('/api/portals/calendar');
        fastCache.clear('/api/portals/students');
        if (typeof window !== 'undefined') {
          const cacheKeysToClear = [
            'isml_batches_cache',
            'isml_live_classes_cache',
            'isml_student_live_classes_cache',
            'isml_student_dashboard_cache',
            'isml_student_curriculum_sessions_cache',
            'isml_tutor_batches_cache',
            'isml_tutor_live_classes_cache',
            'isml_tutor_dashboard_cache',
            'isml_tutor_allocations_cache',
          ];
          for (const cacheKey of cacheKeysToClear) {
            try {
              sessionStorage.removeItem(cacheKey);
            } catch {}
            try {
              localStorage.removeItem(cacheKey);
            } catch {}
          }
        }

        const resolvedMaxStudents = savedBatchData?.maxStudents ?? maxStudentsVal;
        const updatedBatch: Batch = {
          ...editBatch,
          institutionId: assignedInst?.id || editBatch.institutionId,
          institutionName: assignedInst?.name || editBatch.institutionName,
          programId: selectedCourseId || editBatch.programId,
          programName: courseName || editBatch.programName,
          departmentName: matchedCourse?.department || editBatch.departmentName || 'Foreign Languages & Linguistics',
          name: savedBatchData?.name || name.trim(),
          academicYear: academicYear.trim(),
          admissionYear: Number(admissionYear),
          graduationYear: Number(graduationYear),
          currentSemesterNumber: editBatch.currentSemesterNumber || 1,
          sectionsCount: Number(sectionsCount),
          studentsCount: resolvedMaxStudents,
          maxStudents: resolvedMaxStudents,
          courseIds: selectedCourseId ? [selectedCourseId] : editBatch.courseIds,
          courseNames: courseName ? [courseName] : editBatch.courseNames,
          batchTiming: cleanTimingSlot,
          scheduleDays: selectedDays,
          assignedFacultyName: leadFac,
          assignedStaffNames: [doubtFac, subFac],
          status: editBatch.status,
        };

        const syncPayload = {
          batchId: editBatch.id,
          batch: updatedBatch,
          startTime: resolvedTimes.startTime,
          endTime: resolvedTimes.endTime,
          timingSlot: cleanTimingSlot,
          scheduleDays: selectedDays,
          scheduleType: effectiveScheduleType,
          selectedClassDates,
          startDate: scheduleStartDate || undefined,
          endDate: effectiveEndDate || scheduleEndDate || undefined,
        };

        if (typeof window !== 'undefined') {
          const eventsToEmit = ['BATCH_UPDATED', 'BATCHES_UPDATED', 'LIVE_CLASS_UPDATED'] as const;
          for (const eventType of eventsToEmit) {
            window.dispatchEvent(
              new CustomEvent('isml-realtime-event', {
                detail: { type: eventType, payload: syncPayload },
              })
            );
          }
          window.dispatchEvent(new CustomEvent('isml_sync'));
          if ('BroadcastChannel' in window) {
            for (const channelName of ['isml-realtime-channel', 'isml_realtime_sync']) {
              try {
                const bc = new BroadcastChannel(channelName);
                bc.postMessage({ type: 'BATCH_UPDATED', payload: syncPayload });
                bc.postMessage({ type: 'BATCHES_UPDATED', payload: syncPayload });
                bc.postMessage({ type: 'LIVE_CLASS_UPDATED', payload: syncPayload });
                bc.close();
              } catch {
                // ignore BroadcastChannel failures
              }
            }
          }
        }

        if (onBatchUpdated) {
          await Promise.resolve(onBatchUpdated(updatedBatch));
        }
        showSuccess(`Batch cohort "${updatedBatch.name}" updated successfully.`);
        onClose();
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Network error while updating batch cohort.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const newBatch: Batch = {
      id: `batch-${Date.now().toString().slice(-4)}`,
      code: `BAT-${courseCode}-${Date.now().toString().slice(-3)}`.toUpperCase(),
      institutionId: assignedInst.id,
      institutionName: assignedInst.name,
      programId: selectedCourseId,
      programName: courseName,
      departmentName: matchedCourse?.department || 'Foreign Languages & Linguistics',
      name: name.trim(),
      academicYear: academicYear.trim(),
      admissionYear: Number(admissionYear),
      graduationYear: Number(graduationYear),
      currentSemesterNumber: 1,
      sectionsCount: Number(sectionsCount),
      studentsCount: assignedCount,
      courseIds: [selectedCourseId],
      courseNames: [courseName],
      batchTiming: effectiveTiming,
      scheduleDays: selectedDays,
      assignedFacultyName: leadFac,
      assignedStaffNames: [doubtFac, subFac],
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };

    // 1. Persist batch to Centralized Local Next.js API & Backend
    const batchPayload = {
      id: newBatch.id,
      name: newBatch.name,
      code: newBatch.code,
      tenantId: targetInstitutionId !== 'ALL' ? targetInstitutionId : newBatch.institutionId,
      institutionId: newBatch.institutionId,
      institutionName: newBatch.institutionName,
      programId: newBatch.programId,
      programName: newBatch.programName,
      departmentName: newBatch.departmentName,
      academicYear: newBatch.academicYear,
      admissionYear: newBatch.admissionYear,
      graduationYear: newBatch.graduationYear,
      studentsCount: newBatch.studentsCount,
      courseId: selectedCourseId,
      courseIds: newBatch.courseIds,
      courseNames: newBatch.courseNames,
      batchTiming: newBatch.batchTiming,
      scheduleDays: newBatch.scheduleDays,
      scheduleType: effectiveScheduleType,
      startDate: scheduleStartDate || undefined,
      endDate: effectiveEndDate || scheduleEndDate || undefined,
      selectedClassDates,
      totalSessions: targetSessions > 0 ? targetSessions : selectedClassDates.length,
      assignedFacultyName: newBatch.assignedFacultyName,
      assignedStaffNames: newBatch.assignedStaffNames,
      leadFacultyId: leadTutorObj?.id || '',
      leadFacultyName: leadFac,
      substituteFacultyId: subTutorObj?.id || '',
      substituteFacultyName: subFac,
      doubtFacultyId: doubtTutorObj?.id || '',
      doubtFacultyName: doubtFac,
      studentIds: selectedStudentIds,
      status: 'DRAFT',
    };

    // Create Faculty Allocations for Tutors so they immediately reflect in Tutor Dashboard
    if (leadTutorObj) {
      fetch('/api/portals/faculty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ASSIGN',
          facultyId: leadTutorObj.id,
          facultyName: leadTutorObj.name,
          tutorRole: 'LEAD_TRAINER',
          institutionType: assignedInst.type || (instCategory === 'SCHOOL' ? 'SCHOOL' : 'COLLEGE'),
          institutionId: assignedInst.id,
          institutionName: assignedInst.name,
          courseId: selectedCourseId,
          courseName: courseName,
          subjectCode: courseCode,
          subjectName: courseName,
          batchId: newBatch.id,
          batchName: newBatch.name,
          languageFamily: 'FRENCH',
          scheduleSlots: [effectiveTiming],
        }),
      }).catch(() => null);
    }
    if (subTutorObj && subTutorObj.id !== leadTutorObj?.id) {
      fetch('/api/portals/faculty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ASSIGN',
          facultyId: subTutorObj.id,
          facultyName: subTutorObj.name,
          tutorRole: 'SUBSTITUTE_TUTOR',
          institutionType: assignedInst.type || (instCategory === 'SCHOOL' ? 'SCHOOL' : 'COLLEGE'),
          institutionId: assignedInst.id,
          institutionName: assignedInst.name,
          courseId: selectedCourseId,
          courseName: courseName,
          subjectCode: courseCode,
          subjectName: courseName,
          batchId: newBatch.id,
          batchName: newBatch.name,
          languageFamily: 'FRENCH',
          scheduleSlots: ['Standby / On-Call Coverage'],
        }),
      }).catch(() => null);
    }
    if (doubtTutorObj && doubtTutorObj.id !== leadTutorObj?.id) {
      fetch('/api/portals/faculty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ASSIGN',
          facultyId: doubtTutorObj.id,
          facultyName: doubtTutorObj.name,
          tutorRole: 'DOUBT_SOLVING_TUTOR',
          institutionType: assignedInst.type || (instCategory === 'SCHOOL' ? 'SCHOOL' : 'COLLEGE'),
          institutionId: assignedInst.id,
          institutionName: assignedInst.name,
          courseId: selectedCourseId,
          courseName: courseName,
          subjectCode: courseCode,
          subjectName: courseName,
          batchId: newBatch.id,
          batchName: newBatch.name,
          languageFamily: 'FRENCH',
          scheduleSlots: ['Doubt Support & 1-on-1 Sessions'],
        }),
      }).catch(() => null);
    }

    setIsSubmitting(true);
    try {
      const token = typeof window !== 'undefined'
        ? (sessionStorage.getItem('isml_token') || localStorage.getItem('isml_token') || localStorage.getItem('token') || '')
        : '';
      const batchRes = await fetch('/api/portals/batches', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(batchPayload),
      });

      if (!batchRes.ok) {
        let errorMessage = `Failed to create batch cohort (HTTP ${batchRes.status}).`;
        try {
          const errData = await batchRes.json();
          if (errData?.error || errData?.message) {
            errorMessage = errData.error || errData.message;
          }
        } catch {
          // ignore JSON parse failure
        }
        showError(errorMessage);
        return;
      }

      // 2. Submit approval request directly to Approval Center API (/api/portals/approvals)
    const approvalPayload = {
      id: `REQ-BAT-${newBatch.id.slice(0, 8)}`,
      requestType: 'BATCH_CREATION',
      module: 'Academic',
      title: `Batch Authorization: ${newBatch.name}`,
      description: `Cohort batch scheduled for live delivery with capacity ${newBatch.studentsCount} students for course ${courseName}.`,
      entityType: 'BATCH',
      entityId: newBatch.id,
      requestedByUserId: 'Academic Operations',
      priority: 'HIGH',
      institutionId: newBatch.institutionId,
      currentStatus: 'PENDING',
      submittedPayload: {
        batchId: newBatch.id,
        batchName: newBatch.name,
        batchCode: newBatch.code,
        courseName,
        institutionName: newBatch.institutionName,
        studentsCount: newBatch.studentsCount,
        batchTiming: newBatch.batchTiming,
        submittedBy: { name: 'Academic Manager', email: 'academics@AiYpan.edu', role: 'Batch Coordinator' },
      },
    };

    fetch('/api/portals/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(approvalPayload),
    }).catch(() => null);

    // 3. Dispatch Professional Live Notification to Super Admin Header Bell & Drawer
    try {
      notificationStore.addNotification({
        title: `Batch Authorization Request: ${newBatch.name}`,
        message: `New batch cohort "${newBatch.name}" created for ${courseName} at ${newBatch.institutionName}. Awaiting Super Admin approval.`,
        type: 'APPROVAL_REQUEST',
        category: 'URGENT',
        sourcePortal: 'Academic Desk',
        targetModule: 'BATCH',
        actionUrl: '/super-admin/approvals',
        institutionName: newBatch.institutionName,
        submittedBy: {
          name: 'Academic Manager',
          role: 'Academic Operations Lead',
        },
        metadata: {
          batchId: newBatch.id,
          batchName: newBatch.name,
          courseName,
        },
      });

      // Dispatch global window event for instant audio / bell pulse across UI
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('isml-realtime-event', {
            detail: {
              type: 'APPROVAL_SUBMITTED',
              payload: approvalPayload,
            },
          })
        );
      }
    } catch (e) {
      console.warn('Could not dispatch notification:', e);
    }

      await Promise.resolve(onBatchCreated(newBatch));
      showSuccess(`Batch cohort "${newBatch.name}" created in DRAFT and submitted to Super Admin for approval.`);
      onClose();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Network error while saving batch cohort.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 lg:left-72 z-40 w-full lg:w-[calc(100%-18rem)] h-full flex flex-col bg-[#FFFBEB] text-[#0D1B3E] font-sans overflow-hidden">
      {/* Header */}
      <div className="bg-[#FEF9E7] border-b-2 border-[#0D1B3E] px-3 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center text-[#0D1B3E] shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-lg font-extrabold text-[#0D1B3E] tracking-tight truncate">
              {isEditMode ? 'Edit Batch Cohort' : 'Create Batch Cohort'}
            </h2>
            <p className="text-[11px] sm:text-xs font-medium text-[#0D1B3E]/70 truncate">
              3-step cohort setup: curriculum, schedule, roster &amp; review
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close batch wizard"
          className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] transition-colors flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      </div>

      {/* Top 3-Step Progress Bar */}
      <div className="bg-[#FFFDF5] border-b-2 border-[#0D1B3E] px-3 sm:px-6 py-2.5 shrink-0">
        <div className="w-full max-w-6xl mx-auto grid grid-cols-2 sm:flex sm:flex-wrap lg:flex-nowrap items-center gap-1.5 sm:gap-2">
          {[
            { num: 1 as const, label: '1. Course & Schedule' },
            { num: 2 as const, label: '2. Faculty & Students' },
            { num: 3 as const, label: isEditMode ? '3. Review & Save' : '3. Review & Create' },
          ].map((item, idx) => {
            const isStep1Valid =
              Boolean(selectedCourseId && name.trim()) &&
              Number(studentsCount) > 0 &&
              Boolean(startTime && endTime) &&
              selectedDays.length > 0 &&
              Boolean(scheduleStartDate) &&
              Boolean(effectiveEndDate) &&
              isSessionTargetMet;
            const isStep2Valid = Boolean(leadFacultyId && doubtFacultyId);
            const canAccessStep =
              item.num === 1 ||
              (item.num === 2 && isStep1Valid) ||
              (item.num === 3 && isStep1Valid && isStep2Valid);
            const isActive = step === item.num;
            const isCompleted = step > item.num;
            return (
              <React.Fragment key={item.num}>
                <button
                  type="button"
                  disabled={!canAccessStep}
                  onClick={() => {
                    if (canAccessStep) setStep(item.num);
                  }}
                  className={`w-full sm:w-auto min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border-2 transition-all flex items-center justify-center sm:justify-start gap-1.5 ${
                    !canAccessStep ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    isActive
                      ? 'bg-[#0D1B3E] text-[#FFFBEB] border-[#0D1B3E] shadow-[2px_2px_0px_#F59E0B]'
                      : isCompleted
                      ? 'bg-[#D1FAE5] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                      : 'bg-[#FEF9E7] text-[#0D1B3E] border-[#0D1B3E]/40 hover:border-[#0D1B3E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  {isCompleted && <Check className="w-3.5 h-3.5 text-[#0D1B3E] stroke-[3] shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </button>
                {idx < 2 && (
                  <span className="hidden sm:inline text-[#0D1B3E]/40 text-xs font-black shrink-0">
                    →
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Form */}
      <form noValidate onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden bg-[#FFFBEB]">
        <div className="flex-1 overflow-y-auto py-4 sm:py-6">
          <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 space-y-5">
            {step === 1 && (
              <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] space-y-5">
                {/* ─── 1. SELECT COURSE CURRICULUM ─── */}
                <div className="pb-4 border-b-2 border-[#0D1B3E]/10 space-y-2.5">
                  <label className="text-xs font-extrabold text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-[#0D1B3E]" />
                    <span>Select Course Curriculum *</span>
                  </label>

                  {coursesList.length === 0 ? (
                    <div className="p-3.5 bg-[#FEF3C7] rounded-xl border-2 border-dashed border-[#0D1B3E] text-[#0D1B3E] text-xs">
                      <p className="font-extrabold">No courses available</p>
                      <p className="text-[11px] text-[#0D1B3E]/80 mt-0.5">
                        Please create a course first in Course Builder before creating a batch cohort.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <select
                        value={selectedCourseId}
                        onChange={(e) => handleCourseChange(e.target.value)}
                        required
                        className="w-full min-h-[42px] px-3 py-2.5 bg-[#FFFBEB] border-2 border-[#0D1B3E] rounded-xl text-xs sm:text-sm font-bold text-[#0D1B3E] focus:ring-2 focus:ring-[#F59E0B] outline-none cursor-pointer"
                      >
                        <option value="" disabled>-- Select Created Course --</option>
                        {coursesList.map((crs) => (
                          <option key={crs.id} value={crs.id}>
                            {crs.name}
                          </option>
                        ))}
                      </select>

                      {selectedCourse && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#0D1B3E] font-bold bg-[#E0F2FE] p-2.5 rounded-xl border-2 border-[#0D1B3E]">
                          <span className="font-mono px-2 py-0.5 bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E] rounded-md font-extrabold text-[10px]">
                            {selectedCourse.code}
                          </span>
                          <span className="truncate font-extrabold">{selectedCourse.name}</span>
                          <span className="text-[#0D1B3E]/40">•</span>
                          <span className="px-2 py-0.5 rounded-md bg-[#EDE9FE] border border-[#0D1B3E]/30 text-[#0D1B3E] font-extrabold">
                            {selectedCourse.duration || '90 Days'}
                          </span>
                          {targetSessions > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] border border-[#0D1B3E] text-[#0D1B3E] font-extrabold">
                              {targetSessions} Sessions
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* ─── 2. Batch Cohort Title & Students Cap ─── */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-extrabold text-[#0D1B3E] uppercase tracking-wider mb-1.5">
                      Batch Cohort Title *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. French A1 — Morning Cohort Alpha"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 py-2 bg-[#FFFBEB] border-2 border-[#0D1B3E] rounded-xl text-xs sm:text-sm font-bold text-[#0D1B3E] placeholder:text-[#0D1B3E]/40 focus:bg-[#FFFDF5] focus:ring-2 focus:ring-[#F59E0B] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-[#0D1B3E] uppercase tracking-wider mb-1.5">
                      Students Cap *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      max="500"
                      placeholder="e.g. 40"
                      value={studentsCount}
                      onChange={(e) => setStudentsCount(e.target.value ? Number(e.target.value) : '')}
                      className="w-full min-h-[42px] px-3 py-2 bg-[#FFFBEB] border-2 border-[#0D1B3E] rounded-xl text-xs sm:text-sm font-bold text-[#0D1B3E] focus:bg-[#FFFDF5] focus:ring-2 focus:ring-[#F59E0B] outline-none"
                    />
                  </div>
                </div>

                {/* ─── CLASS TIMINGS & SCHEDULE DAYS ─── */}
                <div className="space-y-4">
                  {/* Batch Track Selector (Weekday vs Weekend) */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-extrabold text-[#0D1B3E]/80 block uppercase tracking-wider">
                      Batch Track *
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedDays(['MON', 'TUE', 'WED', 'THU', 'FRI'])}
                        className={`px-3.5 py-2.5 rounded-xl border-2 border-[#0D1B3E] text-xs font-extrabold transition-all cursor-pointer text-left ${
                          selectedDays.some((d) => ['MON', 'TUE', 'WED', 'THU', 'FRI'].includes(d)) &&
                          !selectedDays.some((d) => ['SAT', 'SUN'].includes(d))
                            ? 'bg-[#0D1B3E] text-[#FEF3C7] shadow-[2px_2px_0px_#F59E0B]'
                            : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                        }`}
                      >
                        Weekday Batch (Mon–Fri)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDays(['SAT', 'SUN'])}
                        className={`px-3.5 py-2.5 rounded-xl border-2 border-[#0D1B3E] text-xs font-extrabold transition-all cursor-pointer text-left ${
                          selectedDays.every((d) => ['SAT', 'SUN'].includes(d)) && selectedDays.length > 0
                            ? 'bg-[#0D1B3E] text-[#FEF3C7] shadow-[2px_2px_0px_#F59E0B]'
                            : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                        }`}
                      >
                        Weekend Batch (Sat–Sun)
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="text-xs font-extrabold text-[#0D1B3E] flex items-center gap-1.5 uppercase tracking-wider">
                      <Clock className="w-4 h-4 text-[#0D1B3E]" />
                      <span>Class Timings &amp; Schedule *</span>
                    </label>
                    <div className="flex items-center flex-wrap gap-2">
                      {targetSessions > 0 ? (
                        <>
                          <span className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#FEF3C7] border-2 border-[#0D1B3E] px-2.5 py-0.5 rounded-full">
                            Course Target: {targetSessions} Sessions
                          </span>
                          <span
                            className={`text-[11px] font-extrabold text-[#0D1B3E] border-2 border-[#0D1B3E] px-2.5 py-0.5 rounded-full ${
                              isSessionTargetMet ? 'bg-[#D1FAE5]' : 'bg-[#FCE7F3]'
                            }`}
                          >
                            Selected: {selectedClassDates.length} / {targetSessions} Class Dates
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] border-2 border-[#0D1B3E] px-2.5 py-0.5 rounded-full">
                          Selected: {selectedClassDates.length} Class Dates
                        </span>
                      )}
                      <span className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#D1FAE5] border-2 border-[#0D1B3E] px-2.5 py-0.5 rounded-full">
                        {selectedDays.length} Days/Wk
                      </span>
                    </div>
                  </div>

                  {/* Timing Mode Toggle */}
                  <div>
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                      <label className="block text-xs font-extrabold text-[#0D1B3E]">
                        Session Timing Slot
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FEF9E7] p-3 rounded-xl border-2 border-[#0D1B3E]">
                      <div>
                        <span className="text-[11px] font-extrabold text-[#0D1B3E] block mb-1">
                          Start Time *
                        </span>
                        <input
                          type="time"
                          required
                          value={startTime}
                          onChange={(e) => {
                            setIsCustomTiming(true);
                            setStartTime(e.target.value);
                          }}
                          className="w-full min-h-[40px] px-2.5 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E]"
                        />
                      </div>
                      <div>
                        <span className="text-[11px] font-extrabold text-[#0D1B3E] block mb-1">
                          End Time *
                        </span>
                        <input
                          type="time"
                          required
                          value={endTime}
                          onChange={(e) => {
                            setIsCustomTiming(true);
                            setEndTime(e.target.value);
                          }}
                          className="w-full min-h-[40px] px-2.5 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Day of Week Selector + Mutual Lock Presets */}
                  <div className="space-y-2.5 pt-2 border-t-2 border-[#0D1B3E]/10">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="block text-xs font-extrabold text-[#0D1B3E]">
                          Schedule Days
                        </label>
                        {schedulePreset === 'WEEKDAYS' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E0F2FE] border border-[#0D1B3E] text-[10px] font-extrabold text-[#0D1B3E]">
                            <Lock className="w-2.5 h-2.5" />
                            Sat &amp; Sun locked
                          </span>
                        )}
                        {schedulePreset === 'WEEKEND' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[10px] font-extrabold text-[#0D1B3E]">
                            <Lock className="w-2.5 h-2.5" />
                            Mon–Fri locked
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[
                          {
                            id: 'WEEKDAYS' as const,
                            label: 'Weekdays',
                            activeCls: 'bg-[#E0F2FE] border-[#0D1B3E] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                            idleCls: 'bg-[#FFFBEB] border-[#0D1B3E]/40 text-[#0D1B3E] hover:bg-[#E0F2FE]/60 hover:border-[#0D1B3E]',
                          },
                          {
                            id: 'WEEKEND' as const,
                            label: 'Weekend',
                            activeCls: 'bg-[#FEF3C7] border-[#0D1B3E] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                            idleCls: 'bg-[#FFFBEB] border-[#0D1B3E]/40 text-[#0D1B3E] hover:bg-[#FEF3C7]/70 hover:border-[#0D1B3E]',
                          },
                          {
                            id: 'CUSTOM' as const,
                            label: 'Custom',
                            activeCls: 'bg-[#0D1B3E] border-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]',
                            idleCls: 'bg-[#FFFBEB] border-[#0D1B3E]/40 text-[#0D1B3E] hover:bg-[#FEF9E7] hover:border-[#0D1B3E]',
                          },
                        ].map((preset) => {
                          const isPresetActive = schedulePreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => applySchedulePreset(preset.id)}
                              className={`min-h-[30px] px-2.5 py-1 rounded-lg border-2 text-[11px] font-extrabold transition-all cursor-pointer ${
                                isPresetActive ? preset.activeCls : preset.idleCls
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 sm:gap-2">
                      {WEEK_DAYS.map((d) => {
                        const isSelected = selectedDays.includes(d.id);
                        const isDayDisabled = disabledDays.includes(d.id);
                        const dayColors: Record<string, string> = {
                          MON: 'bg-[#E0F2FE] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                          TUE: 'bg-[#EDE9FE] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                          WED: 'bg-[#D1FAE5] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                          THU: 'bg-[#FCE7F3] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                          FRI: 'bg-[#D1FAE5] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                          SAT: 'bg-[#FEF3C7] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                          SUN: 'bg-[#FEF3C7] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                        };
                        return (
                          <button
                            key={d.id}
                            type="button"
                            disabled={isDayDisabled}
                            onClick={() => toggleDay(d.id)}
                            className={`min-h-[38px] py-1.5 rounded-xl text-xs font-extrabold border-2 transition-all text-center flex items-center justify-center gap-1 ${
                              isDayDisabled
                                ? 'bg-[#FEF9E7]/60 text-[#0D1B3E]/40 border-[#0D1B3E]/20 opacity-40 cursor-not-allowed'
                                : isSelected
                                  ? `${dayColors[d.id] || 'bg-[#D1FAE5] text-[#0D1B3E] border-[#0D1B3E]'} cursor-pointer`
                                  : 'bg-[#FFFBEB] text-[#0D1B3E] border-[#0D1B3E]/30 hover:border-[#0D1B3E] hover:bg-[#FEF9E7] cursor-pointer'
                            }`}
                          >
                            <span>{d.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Course Date Range (Read-Only) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <span className="text-[11px] font-extrabold text-[#0D1B3E]/80 block mb-1">
                        Total Sessions
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={targetSessions || ''}
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1);
                          setTargetSessionsOverride(val);
                        }}
                        placeholder="e.g. 80"
                        className="w-full min-h-[40px] px-3 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-extrabold text-[#0D1B3E]/80 block mb-1">
                        Start Date
                      </span>
                      <input
                        type="date"
                        value={scheduleStartDate}
                        onChange={(e) => setScheduleStartDate(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-extrabold text-[#0D1B3E]/80 block mb-1">
                        End Date
                      </span>
                      <input
                        type="date"
                        value={effectiveEndDate}
                        min={scheduleStartDate}
                        onChange={(e) => setScheduleEndDate(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                      />
                    </div>
                  </div>

                  {/* Session Target Enforcement Status & Reset */}
                  {targetSessions > 0 && (
                    <div
                      className={`p-3 rounded-xl border-2 border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        isSessionTargetMet ? 'bg-[#D1FAE5]' : 'bg-[#FCE7F3]'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-2 text-xs font-bold text-[#0D1B3E]">
                        {isSessionTargetMet ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-[#0D1B3E]" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-[#0D1B3E]" />
                        )}
                        <span>
                          {isSessionTargetMet
                            ? `Exact match: ${selectedClassDates.length} / ${targetSessions} class dates scheduled (${scheduleStartDate} → ${effectiveEndDate}). Click any calendar date to customize.`
                            : sessionMismatchMessage}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {(excludedDates.length > 0 || extraDates.length > 0) && (
                          <button
                            type="button"
                            onClick={() => {
                              setExcludedDates([]);
                              setExtraDates([]);
                            }}
                            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset to Auto ({targetSessions})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowCustomCalendar((prev) => !prev)}
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] cursor-pointer"
                        >
                          <Calendar className="w-3 h-3" />
                          <span>{showCustomCalendar || !isSessionTargetMet ? 'Hide Calendar' : 'Customize Dates on Calendar'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Interactive Monthly Calendar with Academic Holidays & Day Locks */}
                  {(showCustomCalendar || !isSessionTargetMet) && (
                    <BatchScheduleCalendar
                    selectedDays={selectedDays}
                    startDate={scheduleStartDate}
                    endDate={calendarEndDate}
                    excludedDates={excludedDates}
                    extraDates={extraDates}
                    disabledDays={disabledDays}
                    onToggleDate={(dateStr, isAuto) => {
                      if (isAuto) {
                        setExcludedDates((prev) =>
                          prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr]
                        );
                      } else {
                        setExtraDates((prev) =>
                          prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr]
                        );
                      }
                    }}
                  />
                  )}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] space-y-6">
                {/* ─── TUTOR & FACULTY ASSIGNMENT ─── */}
                <div className="pb-5 border-b-2 border-[#0D1B3E]/10 space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#EDE9FE] border-2 border-[#0D1B3E] flex items-center justify-center text-[#0D1B3E] shrink-0">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] tracking-tight">
                          Faculty &amp; Tutor Assignment
                        </h3>
                        <p className="text-[11px] font-medium text-[#0D1B3E]/70">
                          Allocate verified teaching staff for this batch
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#EDE9FE] px-2.5 py-0.5 rounded-full border-2 border-[#0D1B3E]">
                      {availableFaculty.length} Available Staff
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {/* 1. Main / Lead Tutor */}
                    <div className="p-3.5 bg-[#FEF9E7] rounded-xl border-2 border-[#0D1B3E] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-[#0D1B3E] flex items-center gap-1.5">
                          <UserPlus className="w-3.5 h-3.5 text-[#0D1B3E]" />
                          <span>Main / Lead Tutor</span>
                        </span>
                        <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-md bg-[#FCE7F3] text-[#0D1B3E] border border-[#0D1B3E] uppercase tracking-wide">
                          Required
                        </span>
                      </div>
                      <select
                        value={leadFacultyId}
                        onChange={(e) => setLeadFacultyId(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] transition-all cursor-pointer"
                      >
                        <option value="">-- Select Main / Lead Tutor --</option>
                        {availableFaculty.map((fac) => (
                          <option key={fac.id} value={fac.id}>
                            {fac.name} ({fac.primaryLanguage || 'Native'})
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] font-medium text-[#0D1B3E]/70 leading-tight">
                        Select the primary tutor for this batch.
                      </p>
                    </div>

                    {/* 2. Batch Moderator (Common for all students in this batch) */}
                    <div className="p-3.5 bg-[#FEF9E7] rounded-xl border-2 border-[#0D1B3E] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-[#0D1B3E] flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#0D1B3E]" />
                          <span>Batch Moderator</span>
                        </span>
                        <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#0D1B3E] border border-[#0D1B3E] uppercase tracking-wide">
                          Required *
                        </span>
                      </div>
                      <select
                        required
                        value={doubtFacultyId}
                        onChange={(e) => setDoubtFacultyId(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] transition-all cursor-pointer"
                      >
                        <option value="">-- Select Batch Moderator * --</option>
                        {availableFaculty.map((fac) => (
                          <option key={fac.id} value={fac.id}>
                            {fac.name} ({fac.primaryLanguage || 'Moderator'})
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] font-medium text-[#0D1B3E]/70 leading-tight">
                        Oversees live sessions &amp; doubts for all College, School &amp; Retail students in this batch.
                      </p>
                    </div>
                  </div>
                </div>

                {/* ─── ENROLLED STUDENTS SELECTION ─── */}
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#E0F2FE] border-2 border-[#0D1B3E] flex items-center justify-center text-[#0D1B3E] shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] tracking-tight">
                          Student Enrollment Roster
                        </h3>
                        <p className="text-[11px] font-medium text-[#0D1B3E]/70">
                          Pick eligible students admitted under this institution scope
                        </p>
                        <p className="text-[11px] text-[#0D1B3E] bg-[#FEF3C7] border border-[#0D1B3E]/40 px-2 py-0.5 rounded-lg font-bold mt-1 inline-block">
                          Note: Retail (Individual) learners can also enroll and join this batch anytime directly.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2.5 py-1 rounded-full border-2 border-[#0D1B3E]">
                        {selectedStudentIds.length} / {availableStudents.length} Selected
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowRoster((v) => !v)}
                        className="px-3 py-1 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] text-xs font-extrabold text-[#0D1B3E] cursor-pointer transition-all"
                      >
                        {showRoster ? 'Hide Students ▲' : 'Select Students ▼'}
                      </button>
                      {showRoster && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={selectAllStudents}
                          className="min-h-[32px] px-3 py-1 text-[11px] font-extrabold text-[#0D1B3E] bg-[#D1FAE5] hover:brightness-95 rounded-lg border-2 border-[#0D1B3E] transition-all cursor-pointer"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={deselectAllStudents}
                          className="min-h-[32px] px-3 py-1 text-[11px] font-extrabold text-[#0D1B3E] bg-[#FFFBEB] hover:bg-[#FEF3C7] rounded-lg border-2 border-[#0D1B3E] transition-all cursor-pointer"
                        >
                          None
                        </button>
                      </div>
                      )}
                    </div>
                  </div>

                  {showRoster && (
                  <>
                  {/* In-Roster Quick Institution Filter Dropdown */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#FEF9E7] rounded-xl border-2 border-[#0D1B3E]">
                    <div>
                      <label className="block text-[10px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider mb-1">
                        Filter By Institution / College
                      </label>
                      <select
                        value={targetInstitutionId}
                        onChange={(e) => setTargetInstitutionId(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
                      >
                        {(() => {
                          const scopedInsts = institutions;
                          return (
                            <>
                              <option value="ALL">All Institutions / Retail</option>
                              {scopedInsts.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.type === 'SCHOOL' ? '🏫' : '🎓'} {inst.name} ({inst.code})
                                </option>
                              ))}
                            </>
                          );
                        })()}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-extrabold text-[#0D1B3E]/75 uppercase tracking-wider mb-1">
                        Quick Search Student
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Search name, roll ID..."
                          value={studentSearchTerm}
                          onChange={(e) => setStudentSearchTerm(e.target.value)}
                          className="w-full min-h-[38px] pl-8 pr-3 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] placeholder:text-[#0D1B3E]/40 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Students Roster Picklist */}
                  {loadingStudents ? (
                    <div className="py-8 text-center text-xs text-[#0D1B3E]/70 font-bold bg-[#FFFBEB] rounded-xl border-2 border-dashed border-[#0D1B3E]/30">
                      Fetching enrolled students directory...
                    </div>
                  ) : displayedStudents.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#0D1B3E]/60 font-bold bg-[#FFFBEB] rounded-xl border-2 border-dashed border-[#0D1B3E]/30">
                      No students found matching your criteria under this institution.
                    </div>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-2 bg-[#FFFBEB] p-2.5 rounded-xl border-2 border-[#0D1B3E]">
                      {displayedStudents.map((stu) => {
                        const isSelected = selectedStudentIds.includes(stu.id);
                        const isSchoolStudent =
                          stu.tenantCode?.includes('SIVA') || stu.tenantName?.toLowerCase().includes('school');
                        return (
                          <div
                            key={stu.id}
                            onClick={() => toggleStudent(stu.id)}
                            className={`p-2.5 rounded-xl border-2 transition-all flex items-center justify-between gap-3 cursor-pointer ${
                              isSelected
                                ? 'bg-[#D1FAE5] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                                : 'bg-[#FFFDF5] border-[#0D1B3E]/20 hover:border-[#0D1B3E]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-4 h-4 rounded-md flex items-center justify-center border-2 transition-colors shrink-0 ${
                                  isSelected
                                    ? 'bg-[#0D1B3E] border-[#0D1B3E] text-[#FFFBEB]'
                                    : 'border-[#0D1B3E]/40 bg-[#FFFBEB]'
                                }`}
                              >
                                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                              </div>

                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-extrabold text-[#0D1B3E] leading-tight">
                                    {stu.name}
                                  </span>
                                  <span className="text-[10px] font-mono font-bold text-[#0D1B3E] px-1.5 py-0.5 bg-[#FEF9E7] border border-[#0D1B3E]/25 rounded">
                                    {stu.studentId}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-medium text-[#0D1B3E]/70 truncate">
                                  <span>{isSchoolStudent ? '🏫' : '🎓'}</span>
                                  <span className="truncate">{stu.tenantName || stu.collegeName}</span>
                                  {stu.email && (
                                    <>
                                      <span className="text-[#0D1B3E]/35">•</span>
                                      <span className="text-[#0D1B3E]/60 truncate">{stu.email}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 flex items-center gap-2">
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                                  isSelected
                                    ? 'bg-[#FFFDF5] text-[#0D1B3E] border-[#0D1B3E]'
                                    : 'bg-[#FEF9E7] text-[#0D1B3E]/70 border-[#0D1B3E]/25'
                                }`}
                              >
                                {isSelected ? 'Enrolled' : 'Available'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  </>
                  )}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] space-y-5">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b-2 border-[#0D1B3E]/10 pb-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-[#0D1B3E]">
                      Review &amp; Confirm Batch Cohort
                    </h3>
                    <p className="text-xs font-medium text-[#0D1B3E]/70">
                      Verify all cohort details before submitting
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#D1FAE5] text-[#0D1B3E] text-[11px] font-extrabold border-2 border-[#0D1B3E]">
                    Ready to Submit
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-[#E0F2FE] border-2 border-[#0D1B3E] space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                      Course Curriculum
                    </span>
                    <p className="font-extrabold text-[#0D1B3E]">
                      {coursesList.find((c) => c.id === selectedCourseId)?.name || 'Not selected'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                      Batch Cohort Title
                    </span>
                    <p className="font-extrabold text-[#0D1B3E]">{name || 'Untitled Batch'}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#EDE9FE] border-2 border-[#0D1B3E] space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                      Intake Capacity
                    </span>
                    <p className="font-bold text-[#0D1B3E]">
                      Students Cap: {studentsCount || 0}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                      Timings &amp; Days
                    </span>
                    <p className="font-bold text-[#0D1B3E]">
                      {effectiveTiming || 'Not set'} ({selectedDays.join(', ')}) • {effectiveScheduleType}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FFFBEB] border-2 border-[#0D1B3E] space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                      Schedule Dates
                    </span>
                    <p className="font-bold text-[#0D1B3E]">
                      {selectedClassDates[0] || scheduleStartDate || 'TBD'} → {effectiveEndDate || 'TBD'}
                      {selectedClassDates.length > 0 && (
                        <span className="ml-2 inline-block px-2 py-0.5 rounded-full bg-[#FEF3C7] border border-[#0D1B3E] text-[10px] font-extrabold">
                          {selectedClassDates.length} Sessions
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FCE7F3] border-2 border-[#0D1B3E] space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D1B3E]/70">
                      Faculty &amp; Students
                    </span>
                    <p className="font-bold text-[#0D1B3E]">
                      Lead: {availableFaculty.find((f) => f.id === leadFacultyId)?.name || 'Default'} •{' '}
                      {selectedStudentIds.length} Student(s)
                    </p>
                  </div>
                </div>

                <div className="p-3.5 bg-[#FEF3C7] border-2 border-[#0D1B3E] rounded-xl text-xs font-medium text-[#0D1B3E] leading-relaxed flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-[#0D1B3E] shrink-0 mt-0.5" />
                  <span>
                    {isEditMode ? (
                      <>
                        Changes will update <strong>{name || 'this batch cohort'}</strong> with schedule{' '}
                        <strong>{effectiveTiming}</strong> ({selectedDays.join(', ')}).
                      </>
                    ) : (
                      <>
                        Batch will be published immediately as <strong>ACTIVE</strong>. Scheduled
                        sessions: <strong>{effectiveTiming}</strong> ({selectedDays.join(', ')}).
                      </>
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="bg-[#FEF9E7] border-t-2 border-[#0D1B3E] px-3 sm:px-6 py-3.5 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-[42px] px-4 py-2 bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E] rounded-xl text-xs font-extrabold hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4)}
                className="w-full sm:w-auto min-h-[42px] px-4 py-2 bg-[#FFFBEB] border-2 border-[#0D1B3E] text-[#0D1B3E] rounded-xl text-xs font-extrabold hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E] transition-colors cursor-pointer"
              >
                ← Back
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {step < 3 ? (
              (() => {
                const canProceedCurrentStep =
                  (step === 1 &&
                    Boolean(selectedCourseId && name.trim()) &&
                    Number(studentsCount) > 0 &&
                    Boolean(startTime && endTime) &&
                    selectedDays.length > 0 &&
                    Boolean(scheduleStartDate) &&
                    Boolean(effectiveEndDate)) ||
                  (step === 2 && Boolean(leadFacultyId && doubtFacultyId));
                const isBlockedBySessionTarget = step === 1 && !isSessionTargetMet;
                return (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto justify-end">
                    {isBlockedBySessionTarget && sessionMismatchMessage && (
                      <span className="text-[11px] font-extrabold text-[#991B1B] bg-[#FEE2E2] border border-[#0D1B3E] px-2.5 py-1 rounded-lg max-w-md">
                        {sessionMismatchMessage}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={!canProceedCurrentStep}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!canProceedCurrentStep) return;
                        if (isBlockedBySessionTarget) {
                          showError(sessionMismatchMessage);
                          return;
                        }
                        setStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : 3));
                      }}
                      className={`w-full sm:w-auto min-h-[42px] px-5 py-2 bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs sm:text-sm font-black shadow-[3px_3px_0px_#0D1B3E] transition-all ${
                        !canProceedCurrentStep || isBlockedBySessionTarget
                          ? 'opacity-55 cursor-not-allowed'
                          : 'hover:bg-[#D97706] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#0D1B3E] cursor-pointer'
                      }`}
                    >
                      Next Step →
                    </button>
                  </div>
                );
              })()
            ) : (
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[42px] px-5 py-2 bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-55 disabled:cursor-not-allowed text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs sm:text-sm font-black shadow-[3px_3px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#0D1B3E] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>
                  {isSubmitting
                    ? isEditMode
                      ? 'Saving...'
                      : 'Creating...'
                    : isEditMode
                    ? 'Save Changes'
                    : 'Create Batch Cohort'}
                </span>
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
