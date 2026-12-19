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
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3]?.toUpperCase();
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
  const matches = Array.from(String(slot).matchAll(/(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)/gi));
  if (matches.length < 2) return null;
  const startTime = to24HourTime(matches[0][1]);
  const endTime = to24HourTime(matches[1][1]);
  if (!startTime || !endTime) return null;
  return { startTime, endTime };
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
  const [studentsCount, setStudentsCount] = useState(isSchoolMode ? 35 : 40);
  const [status, setStatus] = useState<'ACTIVE' | 'GRADUATED' | 'INACTIVE' | 'DRAFT'>('ACTIVE');

  // Institution Scope Selection (School vs College vs Individual / Direct Students vs All)
  const [instCategory, setInstCategory] = useState<'ALL' | 'COLLEGE' | 'SCHOOL' | 'INDIVIDUAL'>('ALL');
  const [targetInstitutionId, setTargetInstitutionId] = useState<string>('ALL');

  // Strictly bind batch institute to the selected course's assigned institute
  useEffect(() => {
    if (!selectedCourseId || !coursesList.length) return;
    const course = coursesList.find((c: any) => c.id === selectedCourseId);
    if (course) {
      const courseInstId = (course as any).collegeId || (course as any).institutionId || (course as any).tenantId || 'ALL';
      setTargetInstitutionId(courseInstId);
      if ((course as any).startDate) setScheduleStartDate((course as any).startDate.split('T')[0]);
      if ((course as any).endDate) setScheduleEndDate((course as any).endDate.split('T')[0]);
    }
  }, [selectedCourseId, coursesList]);

  // Real Database Students
  const [availableStudents, setAvailableStudents] = useState<any[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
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
        setSelectedStudentIds(list.map((s: any) => s.id));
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
            setSelectedStudentIds(data.map((s: any) => s.id));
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
          setAvailableFaculty(json.data);
          if (!leadFacultyId) setLeadFacultyId(json.data[0].id);
          if (!substituteFacultyId && json.data.length > 1) setSubstituteFacultyId(json.data[1].id);
          if (!doubtFacultyId && json.data.length > 2) setDoubtFacultyId(json.data[2].id);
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
  const [startTime, setStartTime] = useState(isSchoolMode ? '08:30' : '09:00');
  const [endTime, setEndTime] = useState(isSchoolMode ? '09:10' : '10:30');
  const [selectedDays, setSelectedDays] = useState<string[]>(['MON', 'WED', 'FRI']);
  const [excludedDates, setExcludedDates] = useState<string[]>([]);
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [recurrence, setRecurrence] = useState<'WEEKLY' | 'BIWEEKLY'>('WEEKLY');
  const [scheduleStartDate, setScheduleStartDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [scheduleEndDate, setScheduleEndDate] = useState<string>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 3);
    return d.toISOString().split('T')[0];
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

  const effectiveTiming = isCustomTiming
    ? `${formatTimeSlot(startTime)} – ${formatTimeSlot(endTime)} (Custom Slot)`
    : batchTiming;

  // Selected course object
  const selectedCourse = useMemo(() => {
    return coursesList.find((c) => c.id === selectedCourseId) || coursesList[0];
  }, [coursesList, selectedCourseId]);

  useEffect(() => {
    if (isOpen) {
      if (editBatch) {
        setName(editBatch.name);
        setAcademicYear(editBatch.academicYear || (editBatch.admissionYear ? `${editBatch.admissionYear}–${editBatch.graduationYear}` : '2026–2027'));
        setAdmissionYear(editBatch.admissionYear || 2026);
        setGraduationYear(editBatch.graduationYear || 2027);
        setSectionsCount(editBatch.sectionsCount || 1);
        setStudentsCount(editBatch.studentsCount || 40);
        setSelectedCourseId(editBatch.courseIds?.[0] || editBatch.programId || '');
        setStatus(editBatch.status as any);

        const existingTiming = editBatch.batchTiming || activePresetTimings[1] || PRESET_TIMINGS[1];
        const parsedExisting = parseSlotTimes24(existingTiming);
        if (parsedExisting) {
          setStartTime(parsedExisting.startTime);
          setEndTime(parsedExisting.endTime);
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
          setBatchTiming(existingTiming);
        }

        const normalizedDays = Array.isArray(editBatch.scheduleDays)
          ? editBatch.scheduleDays
              .map((d) => String(d).trim().toUpperCase().slice(0, 3))
              .filter((d) => WEEK_DAYS.some((wd) => wd.id === d))
          : [];
        setSelectedDays(normalizedDays.length > 0 ? normalizedDays : ['MON', 'WED', 'FRI']);
        setAssignedFaculty(editBatch.assignedFacultyName || PRESET_STAFFS[0]);
        setAssignedStaffTutor(editBatch.assignedStaffNames?.[0] || PRESET_STAFFS[5]);
      } else {
        setName('');
        setAcademicYear('2026–2027');
        setAdmissionYear(2026);
        setGraduationYear(2027);
        setSectionsCount(1);
        setStudentsCount(40);
        setStatus('ACTIVE');
        setBatchTiming(PRESET_TIMINGS[1]);
        setIsCustomTiming(false);
        setStartTime('09:00');
        setEndTime('10:30');
        setSelectedDays(['MON', 'WED', 'FRI']);
        setAssignedFaculty(PRESET_STAFFS[0]);
        setAssignedStaffTutor(PRESET_STAFFS[5]);
      }
    }
  }, [isOpen, editBatch]);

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

  const toggleDay = (dayId: string) => {
    setSelectedDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step !== 4 || isSubmitting) return;
    if (!name.trim()) {
      showError('Please provide batch cohort title.');
      return;
    }
    if (!selectedCourseId && coursesList.length > 0) {
      showError('Please select a course for this batch.');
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
      const resolvedTimes = isCustomTiming
        ? { startTime, endTime }
        : parseSlotTimes24(batchTiming) || { startTime, endTime };
      const cleanTimingSlot = `${formatTimeSlot(resolvedTimes.startTime)} – ${formatTimeSlot(resolvedTimes.endTime)}`;
      const maxStudentsVal = Number(studentsCount) > 0 ? Number(studentsCount) : (assignedCount > 0 ? assignedCount : 1);

      const patchPayload = {
        name: name.trim(),
        maxStudents: maxStudentsVal,
        studentsCount: maxStudentsVal,
        startTime: resolvedTimes.startTime,
        endTime: resolvedTimes.endTime,
        timingSlot: cleanTimingSlot,
        batchTiming: effectiveTiming,
        scheduleDays: selectedDays,
        startDate: scheduleStartDate || undefined,
        endDate: scheduleEndDate || undefined,
        academicYear: academicYear.trim(),
        admissionYear: Number(admissionYear),
        graduationYear: Number(graduationYear),
        sectionsCount: Number(sectionsCount),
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
          studentsCount: savedBatchData?.maxStudents ?? maxStudentsVal,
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
          startDate: scheduleStartDate || undefined,
          endDate: scheduleEndDate || undefined,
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
      status: 'DRAFT', // Default to DRAFT awaiting Super Admin authorization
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
    <div className="fixed inset-0 lg:left-64 z-50 flex flex-col bg-slate-50/95 backdrop-blur-sm font-sans overflow-hidden">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200/80 flex items-center justify-center text-indigo-600 shrink-0">
            <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              {isEditMode ? 'Edit Batch Cohort' : 'Create Batch Cohort'}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500">
              4-step cohort setup: curriculum, schedule, roster &amp; review
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      </div>

      {/* Top Stepper Bar */}
      <div className="bg-white/80 border-b border-slate-200/80 px-3 sm:px-6 py-2.5 shrink-0 overflow-x-auto">
        <div className="w-full max-w-none flex items-center gap-1.5 sm:gap-2 min-w-max">
          {[
            { num: 1 as const, label: '1. Course & Batch' },
            { num: 2 as const, label: '2. Timings & Calendar' },
            { num: 3 as const, label: '3. Faculty & Students' },
            { num: 4 as const, label: '4. Review & Create' },
          ].map((item, idx) => {
            const isStep1Valid = Boolean(selectedCourseId && name.trim());
            const isStep2Valid =
              selectedDays.length > 0 && Boolean(scheduleStartDate) && Boolean(scheduleEndDate);
            const isStep3Valid = Boolean(leadFacultyId);
            const canAccessStep =
              item.num === 1 ||
              (item.num === 2 && isStep1Valid) ||
              (item.num === 3 && isStep1Valid && isStep2Valid) ||
              (item.num === 4 && isStep1Valid && isStep2Valid && isStep3Valid);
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    !canAccessStep ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-xs'
                      : isCompleted
                      ? 'bg-emerald-50/80 text-emerald-700 border border-emerald-200/70'
                      : 'bg-slate-100/70 text-slate-500 border border-transparent hover:bg-slate-100'
                  }`}
                >
                  {isCompleted && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                  <span>{item.label}</span>
                </button>
                {idx < 3 && <span className="text-slate-300 text-xs">→</span>}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Form */}
      <form noValidate onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto py-4 sm:py-6">
          <div className="w-full max-w-none px-3 sm:px-6 space-y-6">
            {step === 1 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-5">
            {/* ─── 2. SELECT COURSE CURRICULUM ─── */}
            <div className="pb-4 border-b border-slate-100 space-y-2">
              <label className="block text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-[#0052CC]" />
                <span>Select Course Curriculum *</span>
              </label>

              {coursesList.length === 0 ? (
                <div className="p-3 bg-white rounded-xl border border-dashed border-amber-300 text-amber-800 text-xs">
                  <p className="font-bold">No courses available</p>
                  <p className="text-[11px] text-amber-700 mt-0.5">
                    Please create a course first in Course Builder before creating a batch cohort.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <select
                    value={selectedCourseId}
                    onChange={(e) => handleCourseChange(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 bg-white border border-blue-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-blue-600 outline-none shadow-2xs cursor-pointer"
                  >
                    <option value="" disabled>-- Select Created Course --</option>
                    {coursesList.map((crs) => (
                      <option key={crs.id} value={crs.id}>
                        {crs.name}
                      </option>
                    ))}
                  </select>

                  {selectedCourse && (
                    <div className="flex items-center gap-2 text-[11px] text-blue-900 font-semibold bg-white/80 p-2 rounded-lg border border-blue-100">
                      <span className="font-mono px-1.5 py-0.5 bg-blue-100 text-blue-800 rounded font-bold text-[10px]">
                        {selectedCourse.code}
                      </span>
                      <span className="truncate">{selectedCourse.name}</span>
                      <span className="text-slate-400">•</span>
                      <span className="text-purple-700">{selectedCourse.duration || '90 Days'}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ─── 3. Batch Cohort Title ─── */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Batch Cohort Title *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. French A1 — Morning Cohort Alpha"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>

            {/* Academic Year, Sections, Students Cap */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Academic Year
                </label>
                <input
                  type="text"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Sections
                </label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={sectionsCount}
                  onChange={(e) => setSectionsCount(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Students Cap
                </label>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={studentsCount}
                  onChange={(e) => setStudentsCount(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>
              </div>
            )}

            {step === 2 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-5">
            {/* ─── 3. CLASS TIMINGS & SCHEDULE DAYS ─── */}
            <div className="pb-4 border-b border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5 uppercase tracking-wider">
                  <Clock className="w-3.5 h-3.5 text-[#0052CC]" />
                  <span>Class Timings & Schedule *</span>
                </label>
                <span className="text-[10px] font-bold text-[#0052CC] bg-blue-50 px-2.5 py-0.5 rounded-full">
                  {selectedDays.length} Days/Wk
                </span>
              </div>

              {/* Timing Mode Toggle */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-[11px] font-bold text-slate-700">
                    Session Timing Slot
                  </label>
                  <div className="flex items-center p-0.5 bg-slate-200/80 rounded-lg text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setIsCustomTiming(false)}
                      className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${!isCustomTiming ? 'bg-white text-indigo-900 shadow-2xs font-extrabold' : 'text-slate-600'
                        }`}
                    >
                      Presets
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCustomTiming(true)}
                      className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${isCustomTiming ? 'bg-indigo-600 text-white shadow-2xs font-extrabold' : 'text-slate-600'
                        }`}
                    >
                      Custom Time
                    </button>
                  </div>
                </div>

                {!isCustomTiming ? (
                  <select
                    value={batchTiming}
                    onChange={(e) => setBatchTiming(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-bold text-indigo-950 focus:ring-2 focus:ring-indigo-500 outline-none shadow-2xs"
                  >
                    {activePresetTimings.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="grid grid-cols-2 gap-2 bg-white p-2.5 rounded-xl border border-indigo-200 shadow-2xs">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 block mb-0.5">Start Time</span>
                      <input
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 block mb-0.5">End Time</span>
                      <input
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Day of Week Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                  <label className="block text-[11px] font-bold text-slate-700">
                    Schedule Days
                  </label>
                  <div className="flex items-center gap-1 flex-wrap">
                    {[
                      {
                        label: 'MWF',
                        days: ['MON', 'WED', 'FRI'],
                        activeCls: 'bg-emerald-100 border-emerald-400 text-emerald-800 shadow-2xs',
                        idleCls: 'bg-emerald-50/60 border-emerald-200 text-emerald-700 hover:bg-emerald-100/80',
                      },
                      {
                        label: 'TTS',
                        days: ['TUE', 'THU', 'SAT'],
                        activeCls: 'bg-violet-100 border-violet-400 text-violet-800 shadow-2xs',
                        idleCls: 'bg-violet-50/60 border-violet-200 text-violet-700 hover:bg-violet-100/80',
                      },
                      {
                        label: 'Weekdays',
                        days: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
                        activeCls: 'bg-sky-100 border-sky-400 text-sky-800 shadow-2xs',
                        idleCls: 'bg-sky-50/60 border-sky-200 text-sky-700 hover:bg-sky-100/80',
                      },
                      {
                        label: 'Weekend',
                        days: ['SAT', 'SUN'],
                        activeCls: 'bg-amber-100 border-amber-400 text-amber-800 shadow-2xs',
                        idleCls: 'bg-amber-50/60 border-amber-200 text-amber-700 hover:bg-amber-100/80',
                      },
                    ].map((preset) => {
                      const isPresetActive =
                        preset.days.length === selectedDays.length &&
                        preset.days.every((d) => selectedDays.includes(d));
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setSelectedDays(preset.days)}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-all cursor-pointer ${
                            isPresetActive ? preset.activeCls : preset.idleCls
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                  {WEEK_DAYS.map((d) => {
                    const isSelected = selectedDays.includes(d.id);
                    const isWeekendDay = d.id === 'SAT' || d.id === 'SUN';
                    const isWeekendMode =
                      selectedDays.length > 0 &&
                      selectedDays.every((id) => id === 'SAT' || id === 'SUN');
                    const isWeekdayMode =
                      selectedDays.length === 5 &&
                      ['MON', 'TUE', 'WED', 'THU', 'FRI'].every((id) => selectedDays.includes(id));
                    const isDayDisabled =
                      (isWeekendMode && !isWeekendDay) || (isWeekdayMode && isWeekendDay);
                    const dayColors: Record<string, string> = {
                      MON: 'bg-sky-100 text-sky-800 border-sky-300 shadow-2xs',
                      TUE: 'bg-indigo-100 text-indigo-800 border-indigo-300 shadow-2xs',
                      WED: 'bg-emerald-100 text-emerald-800 border-emerald-300 shadow-2xs',
                      THU: 'bg-violet-100 text-violet-800 border-violet-300 shadow-2xs',
                      FRI: 'bg-teal-100 text-teal-800 border-teal-300 shadow-2xs',
                      SAT: 'bg-amber-100 text-amber-800 border-amber-300 shadow-2xs',
                      SUN: 'bg-orange-100 text-orange-800 border-orange-300 shadow-2xs',
                    };
                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={isDayDisabled}
                        onClick={() => toggleDay(d.id)}
                        className={`py-1.5 rounded-lg text-[11px] font-bold border transition-all text-center ${
                          isDayDisabled
                            ? 'bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed opacity-50'
                            : isSelected
                              ? `${dayColors[d.id] || 'bg-indigo-100 text-indigo-800 border-indigo-300'} cursor-pointer`
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Course Date Range (Read-Only) */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="text-[10px] font-bold text-slate-600 block mb-1">Start Date (From Course)</span>
                  <input
                    type="date"
                    value={scheduleStartDate}
                    disabled
                    className="w-full px-2.5 py-1.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-500 cursor-not-allowed outline-none"
                  />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-600 block mb-1">End Date (From Course)</span>
                  <input
                    type="date"
                    value={scheduleEndDate}
                    disabled
                    className="w-full px-2.5 py-1.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-500 cursor-not-allowed outline-none"
                  />
                </div>
              </div>

              {/* Interactive Monthly Calendar with Academic Holidays */}
              <BatchScheduleCalendar
                selectedDays={selectedDays}
                startDate={scheduleStartDate}
                endDate={scheduleEndDate}
                excludedDates={excludedDates}
                extraDates={extraDates}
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
            </div>

              </div>
            )}

            {step === 3 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-6">
            {/* ─── 4. TUTOR & FACULTY ASSIGNMENT (Lead, Substitute, Doubt Solver) ─── */}
            <div className="pb-5 border-b border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 tracking-tight">Faculty & Tutor Assignment</h3>
                    <p className="text-[11px] text-slate-500">Allocate verified teaching staff for this batch</p>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50/80 px-2.5 py-0.5 rounded-full border border-indigo-100/80">
                  {availableFaculty.length} Available Staff
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* 1. Main / Lead Tutor */}
                <div className="p-3.5 bg-slate-50/90 rounded-xl border border-slate-200/90 transition-all space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5 text-[#0052CC]" />
                      <span>Main / Lead Tutor</span>
                    </span>
                    <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-100 uppercase tracking-wide">
                      Required
                    </span>
                  </div>
                  <select
                    value={leadFacultyId}
                    onChange={(e) => setLeadFacultyId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0052CC]/20 focus:border-[#0052CC] transition-all cursor-pointer shadow-2xs"
                  >
                    <option value="">-- Select Main / Lead Tutor --</option>
                    {availableFaculty.map((fac) => (
                      <option key={fac.id} value={fac.id}>
                        {fac.name} ({fac.primaryLanguage || 'Native'})
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-500 leading-tight">Select the primary tutor for this batch.</p>
                </div>

                {/* 2. Moderator (Single Campus or Per-Institute when Overall) */}
                <div className="p-3.5 bg-slate-50/80 hover:bg-slate-50 rounded-xl border border-slate-200 transition-all space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0052CC]" />
                      <span>{selectedCollegeId === 'ALL' ? 'Moderators (Per Institute)' : 'Moderator'}</span>
                    </span>
                    <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-md bg-blue-100 text-[#0052CC] uppercase tracking-wide">
                      Optional
                    </span>
                  </div>
                  {selectedCollegeId === 'ALL' && filteredInstitutions.length > 0 ? (
                    <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                      {filteredInstitutions.map((inst) => (
                        <div key={inst.id} className="space-y-1">
                          <span className="text-[10px] font-bold text-slate-600 block truncate">
                            {inst.name}
                          </span>
                          <select
                            onChange={(e) => setDoubtFacultyId(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0052CC] cursor-pointer"
                          >
                            <option value="">-- Select Moderator ({inst.code}) --</option>
                            {availableFaculty.map((fac) => (
                              <option key={fac.id} value={fac.id}>
                                {fac.name} ({fac.primaryLanguage || 'Moderator'})
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <select
                      value={doubtFacultyId}
                      onChange={(e) => setDoubtFacultyId(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0052CC]/20 focus:border-[#0052CC] transition-all cursor-pointer shadow-2xs"
                    >
                      <option value="">-- Select Moderator (Optional) --</option>
                      {availableFaculty.map((fac) => (
                        <option key={fac.id} value={fac.id}>
                          {fac.name} ({fac.primaryLanguage || 'Moderator'})
                        </option>
                      ))}
                    </select>
                  )}
                  <p className="text-[10px] text-slate-500 leading-tight">Oversees live sessions & student doubts.</p>
                </div>
              </div>
            </div>

            {/* ─── 5. ENROLLED STUDENTS SELECTION (Directly from Chosen Campus) ─── */}
            <div className="pb-4 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 tracking-tight">Student Enrollment Roster</h3>
                    <p className="text-[11px] text-slate-500">Pick eligible students admitted under this institution scope</p>
                    <p className="text-[11px] text-amber-700 font-semibold mt-0.5">
                      Note: Retail (Individual) learners can also enroll and join this batch anytime directly.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100">
                    {selectedStudentIds.length} / {availableStudents.length} Selected
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={selectAllStudents}
                      className="px-2.5 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 rounded-lg border border-blue-200/80 transition-colors cursor-pointer"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={deselectAllStudents}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                    >
                      None
                    </button>
                  </div>
                </div>
              </div>

              {/* In-Roster Quick Institution Filter Dropdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Filter By Institution / College
                  </label>
                  <select
                    value={targetInstitutionId}
                    onChange={(e) => setTargetInstitutionId(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                  >
                    {(() => {
                      const scopedInsts = institutions;
                      return (
                        <>
                          {scopedInsts.length > 1 && <option value="ALL">🏛️ All Course Institutes</option>}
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
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Quick Search Student
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search name, roll ID..."
                      value={studentSearchTerm}
                      onChange={(e) => setStudentSearchTerm(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Students Roster Picklist */}
              {loadingStudents ? (
                <div className="py-8 text-center text-xs text-slate-500 font-medium bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                  Fetching enrolled students directory...
                </div>
              ) : displayedStudents.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                  No students found matching your criteria under this institution.
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 divide-y divide-slate-100/80 bg-slate-50/50 p-2 rounded-xl border border-slate-200/80">
                  {displayedStudents.map((stu) => {
                    const isSelected = selectedStudentIds.includes(stu.id);
                    const isSchoolStudent = stu.tenantCode?.includes('SIVA') || stu.tenantName?.toLowerCase().includes('school');
                    return (
                      <div
                        key={stu.id}
                        onClick={() => toggleStudent(stu.id)}
                        className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${isSelected
                            ? 'bg-blue-50/60 border-blue-200 shadow-2xs'
                            : 'bg-white border-transparent hover:border-slate-200 hover:bg-white'
                          }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Checkbox Icon */}
                          <div
                            className={`w-4 h-4 rounded-md flex items-center justify-center border transition-colors shrink-0 ${isSelected
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'border-slate-300 bg-white'
                              }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>

                          {/* Student Details */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-slate-900 leading-tight">
                                {stu.name}
                              </span>
                              <span className="text-[10px] font-mono font-medium text-slate-500 px-1.5 py-0.2 bg-slate-100 rounded">
                                {stu.studentId}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 truncate">
                              <span>{isSchoolStudent ? '🏫' : '🎓'}</span>
                              <span className="truncate">{stu.tenantName || stu.collegeName}</span>
                              {stu.email && (
                                <>
                                  <span className="text-slate-300">•</span>
                                  <span className="text-slate-400 truncate">{stu.email}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Status Badge */}
                        <div className="shrink-0 flex items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${isSelected
                                ? 'bg-blue-100/80 text-blue-800 border-blue-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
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
            </div>

              </div>
            )}

            {step === 4 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Review &amp; Confirm Batch Cohort</h3>
                    <p className="text-xs text-slate-500">Verify all cohort details before submitting</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold border border-indigo-200/70">
                    Ready to Submit
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Course Curriculum</span>
                    <p className="font-bold text-slate-800">
                      {coursesList.find((c) => c.id === selectedCourseId)?.name || 'Not selected'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Batch Cohort Title</span>
                    <p className="font-bold text-slate-800">{name || 'Untitled Batch'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Academic Cycle &amp; Capacity</span>
                    <p className="font-semibold text-slate-800">
                      {academicYear} • {sectionsCount} Section(s) • Cap {studentsCount}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Timings &amp; Days</span>
                    <p className="font-semibold text-slate-800">
                      {effectiveTiming} ({selectedDays.join(', ')})
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Schedule Dates</span>
                    <p className="font-semibold text-slate-800">
                      {scheduleStartDate || 'TBD'} → {scheduleEndDate || 'TBD'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Faculty &amp; Students</span>
                    <p className="font-semibold text-slate-800">
                      Lead: {availableFaculty.find((f) => f.id === leadFacultyId)?.name || 'Default'} • {selectedStudentIds.length} Student(s)
                    </p>
                  </div>
                </div>

                <div className="p-3 bg-indigo-50/70 border border-indigo-200/80 rounded-xl text-[11px] text-indigo-800 leading-relaxed flex items-start gap-2">
                  <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <span>
                    Batch will be submitted as <strong>DRAFT</strong> awaiting Super Admin authorization. Scheduled sessions: <strong>{effectiveTiming}</strong> ({selectedDays.join(', ')}).
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4)}
                className="px-4 py-2 border border-slate-200 text-slate-700 bg-slate-50 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Back
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 4 ? (
              (() => {
                const canProceedCurrentStep =
                  (step === 1 && Boolean(selectedCourseId && name.trim())) ||
                  (step === 2 &&
                    selectedDays.length > 0 &&
                    Boolean(scheduleStartDate) &&
                    Boolean(scheduleEndDate)) ||
                  (step === 3 && Boolean(leadFacultyId));
                return (
                  <button
                    type="button"
                    disabled={!canProceedCurrentStep}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!canProceedCurrentStep) return;
                      setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : 4));
                    }}
                    className={`px-5 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold transition-all shadow-sm ${
                      !canProceedCurrentStep
                        ? 'opacity-50 cursor-not-allowed'
                        : 'hover:bg-indigo-700 cursor-pointer'
                    }`}
                  >
                    Next Step →
                  </button>
                );
              })()
            ) : (
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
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
