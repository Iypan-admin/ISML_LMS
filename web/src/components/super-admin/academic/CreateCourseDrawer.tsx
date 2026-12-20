// ============================================================================
// AiYpan LMS â€” CREATE / EDIT COURSE SLIDE-OVER DRAWER
// Duration & Days-Based Course Delivery (3 Months, 6 Months, 1 Year, or Custom Days)
// Primary Faculty Incharge, Substitute Tutors & Doubt Resolution Tutors
// Pure Course Creation â€” Batches removed, Fees managed in Finance module
// ============================================================================

"use client";

import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  X,
  IndianRupee,
  GraduationCap,
  Sparkles,
  Users,
  Award,
  Layers,
  Building2,
  Calendar,
  Clock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  UserCheck,
  HelpCircle,
  Plus,
  Trash2,
  School,
} from 'lucide-react';
import { CourseSummary, Institution } from '@/types/rbac';
import { useToast } from '@/context/ToastContext';
import { useCollege } from '@/context/CollegeContext';

type CourseSummaryWithEmi = CourseSummary & {
  emiEnabled?: boolean;
  emiMonths?: number;
  feeType?: string;
};

interface CreateCourseDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onCourseCreated: (newCourse: CourseSummary) => void;
  editCourse?: CourseSummary | null;
  onCourseUpdated?: (course: CourseSummary) => void;
}

const PRESET_TUTORS = [
  'Joy Jk',
  'Mme. Claire Fontaine',
  'Herr Wolfgang Meyer',
  'Sensei Kenji Takahashi',
  'Prof. Rajesh Raman',
  'Ms. Ananya Sharma (TA)',
  'Mr. Karthik Sundaram (TA)',
  'Dr. Priya Subramanian',
];

export default function CreateCourseDrawer({
  isOpen,
  onClose,
  onCourseCreated,
  editCourse,
  onCourseUpdated,
}: CreateCourseDrawerProps) {
  const { showSuccess, showError } = useToast();
  const { institutions: contextInstitutions, isSchoolMode: globalIsSchool } = useCollege();
  const [dbInstitutions, setDbInstitutions] = useState<Institution[]>([]);

  // Fetch all live partner institutions directly from DB
  useEffect(() => {
    fetch('/api/portals/institutions')
      .then((r) => r.json())
      .then((res) => {
        if (res?.data && Array.isArray(res.data) && res.data.length > 0) {
          const mapped: Institution[] = res.data
            .filter((item: any) => item.status === 'ACTIVE' && !item.name.toLowerCase().includes('test'))
            .map((item: any) => ({
              id: item.id,
              code: item.code,
              name: item.name,
              displayName: item.displayName || item.name,
              city: 'Tamil Nadu',
              state: 'TN',
              country: 'India',
              status: item.status || 'ACTIVE',
              type: (item.code.includes('DPS') || item.name.toLowerCase().includes('school')) ? 'SCHOOL' : 'COLLEGE',
              universityAffiliation: 'University of Madras / Anna University',
              naacAccreditation: 'NAAC A++',
              studentsCount: 0,
              facultyCount: 0,
              departmentsCount: 0,
              batchesCount: 0,
              coursesCount: 0,
              activeAcademicYear: '2026-2027',
              logoUrl: '/brand/aiypan-icon.png',
              primaryColor: '#0052CC',
              createdAt: item.createdAt,
              updatedAt: item.updatedAt,
            }));
          setDbInstitutions(mapped);
        }
      })
      .catch(() => {});
  }, []);

  const institutions = useMemo(() => {
    if (dbInstitutions.length > 0) return dbInstitutions;
    return contextInstitutions;
  }, [dbInstitutions, contextInstitutions]);

  const isEditMode = Boolean(editCourse);

  // Institution Track Tab (School vs College)
  const [instTypeFilter, setInstTypeFilter] = useState<'ALL' | 'COLLEGE' | 'SCHOOL' | 'RETAIL'>('ALL');

  // Filtered institutions based on School vs College
  const availableInstitutions = useMemo(() => {
    if (instTypeFilter === 'SCHOOL') {
      return institutions.filter((i) => i.type === 'SCHOOL' || i.code.includes('DPS') || i.name.toLowerCase().includes('school'));
    }
    if (instTypeFilter === 'COLLEGE') {
      return institutions.filter((i) => i.type !== 'SCHOOL' && !i.code.includes('DPS') && !i.name.toLowerCase().includes('school'));
    }
    return institutions;
  }, [institutions, instTypeFilter]);

  const defaultInst = availableInstitutions[0] || institutions[0];

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [collegeId, setCollegeId] = useState(defaultInst?.id || 'inst-01');
  const [collegeName, setCollegeName] = useState(defaultInst?.name || 'Loyola College');
  const [selectedCollegeIds, setSelectedCollegeIds] = useState<string[]>(defaultInst?.id ? [defaultInst.id] : []);
  const [department, setDepartment] = useState('Foreign Languages');
  const [academicYear, setAcademicYear] = useState('2026â€“2027');

  // Real Database Tutors from Backend
  const [dbTutors, setDbTutors] = useState<Array<{ id: string; name: string; designation?: string }>>([]);

  useEffect(() => {
    fetch('/api/portals/faculty')
      .then((r) => r.json())
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.data;
        if (Array.isArray(list) && list.length > 0) {
          const formatted = list.map((f: any) => ({
            id: f.id,
            name: f.name || f.fullName,
            designation: f.designation || 'Language Instructor'
          }));
          setDbTutors(formatted);
          if (!editCourse && formatted[0]?.name) {
            setPrimaryFaculty(formatted[0].name);
            setDoubtSupportTutor(formatted[1]?.name || formatted[0].name + ' (TA)');
            setSubstituteTutors([formatted[1]?.name || formatted[0].name]);
          }
        }
      })
      .catch(() => {});
  }, [editCourse]);

  // Faculty Leads & Substitute Support Tutors
  const [primaryFaculty, setPrimaryFaculty] = useState('');
  const [courseFee, setCourseFee] = useState('');
  const [feeType, setFeeType] = useState('One-Time');
  const [installmentCount, setInstallmentCount] = useState<number>(3);
  const [emiEnabled, setEmiEnabled] = useState(false);
  const [emiMonths, setEmiMonths] = useState('3');
  const [substituteTutors, setSubstituteTutors] = useState<string[]>([]);
  const [doubtSupportTutor, setDoubtSupportTutor] = useState('');
  const [assignedCollegeTutor, setAssignedCollegeTutor] = useState('');
  const [campusTutors, setCampusTutors] = useState<Record<string, string>>({});
  const [newSubTutorInput, setNewSubTutorInput] = useState('');

  const [status, setStatus] = useState<'PUBLISHED' | 'DRAFT'>('PUBLISHED');

  // 3-Step Wizard State
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [audienceSearch, setAudienceSearch] = useState('');
  const [language, setLanguage] = useState('');
  const [proficiencyLevel, setProficiencyLevel] = useState('');
  const [totalSessions, setTotalSessions] = useState('');
  const [scheduleFormat, setScheduleFormat] = useState<'Weekday' | 'Weekend' | 'Both'>('Weekday');
  const [retailAccess, setRetailAccess] = useState<'1st Course Free' | 'Paid'>('Paid');

  // Helper functions for Date manipulation
  const getTodayStr = () => {
    const d = new Date();
    return d.toISOString().split('T')[0];
  };

  const addDaysToStr = (baseDateStr: string, days: number) => {
    try {
      const parts = (baseDateStr || getTodayStr()).split('-');
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      d.setDate(d.getDate() + days);
      return d.toISOString().split('T')[0];
    } catch {
      return '';
    }
  };

  const formatDatePreview = (dateStr: string) => {
    if (!dateStr) return 'Select Date';
    try {
      const parts = dateStr.split('-');
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Course Timeline: Start Date and End Date
  const [startDate, setStartDate] = useState<string>(() => getTodayStr());
  const [endDate, setEndDate] = useState<string>(() => addDaysToStr(getTodayStr(), 90));

  // Computed days count dynamically derived from startDate and endDate
  const effectiveDays = useMemo(() => {
    if (!startDate || !endDate) return 90;
    try {
      const startMs = new Date(startDate).getTime();
      const endMs = new Date(endDate).getTime();
      const diff = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
      return Math.max(1, diff);
    } catch {
      return 90;
    }
  }, [startDate, endDate]);

  const durationType = `${effectiveDays}_DAYS`;

  const isMultiCampus = collegeId === 'ALL_COLLEGES' || collegeId === 'ALL_SCHOOLS' || collegeId === 'ALL_INSTITUTIONS';

  const relevantInstitutions = useMemo(() => {
    if (collegeId === 'ALL_COLLEGES') {
      return availableInstitutions.filter((i) => i.type === 'COLLEGE');
    }
    if (collegeId === 'ALL_SCHOOLS') {
      return availableInstitutions.filter((i) => i.type === 'SCHOOL');
    }
    if (collegeId === 'ALL_INSTITUTIONS') {
      return availableInstitutions;
    }
    return [];
  }, [collegeId, availableInstitutions]);

  const durationLabel = useMemo(() => {
    const weeks = Math.ceil(effectiveDays / 7);
    const months = Math.round(effectiveDays / 30);
    if (months >= 1) {
      return `${effectiveDays} Days (~${months} Month${months > 1 ? 's' : ''} • ${weeks} Wks)`;
    }
    return `${effectiveDays} Days (${weeks} Weeks)`;
  }, [effectiveDays]);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setAudienceSearch('');
      if (editCourse) {
        setName(editCourse.name);
        setCode(editCourse.code);
        setCollegeId(editCourse.collegeId || defaultInst?.id || 'inst-01');
        setCollegeName(editCourse.collegeName || defaultInst?.name || 'Loyola College');
        setSelectedCollegeIds(
          Array.isArray((editCourse as any).collegeIds) && (editCourse as any).collegeIds.length > 0
            ? (editCourse as any).collegeIds
            : editCourse.collegeId
              ? [editCourse.collegeId]
              : []
        );
        setDepartment(editCourse.department);
        setLanguage((editCourse as any).language || editCourse.department || '');
        setProficiencyLevel((editCourse as any).proficiencyLevel || '');
        setTotalSessions(
          (editCourse as any).totalSessions || (editCourse as any).sessionsCount
            ? String((editCourse as any).totalSessions ?? (editCourse as any).sessionsCount)
            : ''
        );
        setCourseFee(editCourse.courseFee !== undefined && editCourse.courseFee !== null ? String(editCourse.courseFee) : '');
        setAcademicYear(editCourse.academicYear || '2026–2027');
        setPrimaryFaculty(editCourse.facultyName || 'Joy Jk');
        setSubstituteTutors(editCourse.substituteTutors || ['Ms. Ananya Sharma (TA)']);
        setDoubtSupportTutor(editCourse.doubtSupportTutor || 'Mr. Karthik Sundaram (TA)');
        setStatus(editCourse.status as 'PUBLISHED' | 'DRAFT');

        // Restore Start Date & End Date
        if (editCourse.startDate) {
          setStartDate(editCourse.startDate);
          setEndDate(editCourse.endDate || addDaysToStr(editCourse.startDate, editCourse.durationDays || 90));
        } else {
          const today = getTodayStr();
          setStartDate(today);
          setEndDate(addDaysToStr(today, editCourse.durationDays || 90));
        }


      } else {
        setName('');
        setCode('');
        setLanguage('');
        setProficiencyLevel('');
        setTotalSessions('');
        setCollegeId('ALL_INSTITUTIONS');
        setCollegeName('All Campuses');
        setSelectedCollegeIds([]);
        setDepartment('');
        setAcademicYear('2026–2027');
        setPrimaryFaculty('');
        setSubstituteTutors([]);
        setDoubtSupportTutor('');
        setAssignedCollegeTutor('');
        setStatus('DRAFT');
        setStartDate('');
        setEndDate('');
      }
    }
  }, [isOpen, editCourse, defaultInst]);

  // Handle ESC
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

  const handleAddSubTutor = () => {
    if (!newSubTutorInput.trim()) return;
    if (!substituteTutors.includes(newSubTutorInput.trim())) {
      setSubstituteTutors((prev) => [...prev, newSubTutorInput.trim()]);
    }
    setNewSubTutorInput('');
  };

  const handleRemoveSubTutor = (index: number) => {
    setSubstituteTutors((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (step !== 2) return;
    if (isSubmitting) return;
    if (!name.trim()) {
      showError('Please enter course title.');
      return;
    }

    const resolvedCode = code.trim()
      ? code.trim().toUpperCase()
      : `CRS-${Date.now().toString(36).toUpperCase().slice(-5)}`;

    setIsSubmitting(true);
    try {
      if (isEditMode && editCourse) {
        const updatedCourse: CourseSummaryWithEmi = {
          ...editCourse,
          code: resolvedCode,
          name,
          collegeId: collegeId === 'ALL_INSTITUTIONS' || collegeId === 'RETAIL' ? undefined : collegeId,
          emiEnabled,
          emiMonths: emiEnabled ? Number(emiMonths) : 0,
          collegeName,
          department,
          academicYear: academicYear.trim(),
          program: durationLabel,
          semester: 1,
          duration: durationLabel,
          durationDays: effectiveDays,
          durationType,
          facultyName: primaryFaculty,
          substituteTutors,
          doubtSupportTutor,
          assignedCollegeTutor,
          campusTutors,
          startDate,
          endDate,
          courseFee: Number(courseFee) || editCourse.courseFee,
          feeType,
          status,
          ...({
            language,
            proficiencyLevel,
            totalSessions: Number(totalSessions) || 36,
          } as any),
        };

        const res = await fetch('/api/portals/courses', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedCourse),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          showError(errData?.error || `Failed to update course (${res.status}).`);
          return;
        }

        if (onCourseUpdated) {
          onCourseUpdated(updatedCourse);
        }
        showSuccess(`Course "${name}" (${durationLabel} • AY ${academicYear}) updated successfully.`);
        onClose();
        return;
      }

      const newCourse: CourseSummaryWithEmi = {
        id: `course-${Date.now().toString().slice(-4)}`,
        code: resolvedCode,
        name,
        collegeId,
        emiEnabled,
        emiMonths: emiEnabled ? Number(emiMonths) : 0,
        collegeName,
        department,
        academicYear: academicYear.trim(),
        program: durationLabel,
        semester: 1,
        duration: durationLabel,
        durationDays: effectiveDays,
        durationType,
        facultyName: primaryFaculty,
        substituteTutors,
        doubtSupportTutor,
        assignedCollegeTutor,
        campusTutors,
        startDate,
        endDate,
        enrolledStudents: 0,
        completionRate: 0,
        courseFee: Number(courseFee) || 0,
        batchIds: [],
        batchNames: [],
        status: 'DRAFT', // Courses start in DRAFT until authorized by Super Admin
      };

      // Persist new course to centralized backend
      const res = await fetch('/api/portals/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: resolvedCode,
          name,
          collegeId: collegeId === 'ALL_INSTITUTIONS' || collegeId === 'RETAIL' ? undefined : collegeId,
          courseFee: Number(courseFee) || 0,
          feeType,
          emiEnabled,
          emiMonths: emiEnabled ? Number(emiMonths) : 0,
          collegeName,
          department,
          academicYear: academicYear.trim(),
          program: durationLabel,
          duration: durationLabel,
          durationDays: effectiveDays,
          durationType,
          facultyName: primaryFaculty,
          substituteTutors,
          doubtSupportTutor,
          assignedCollegeTutor,
          campusTutors,
          startDate,
          endDate,
          language,
          proficiencyLevel,
          totalSessions: Number(totalSessions) || 36,
          scheduleFormat,
          retailAccess,
          status: 'DRAFT',
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        showError(errData?.error || `Failed to create course (${res.status}).`);
        return;
      }

      onCourseCreated(newCourse);
      showSuccess(`Course "${name}" created in DRAFT status and submitted to Super Admin for authorization.`);
      onClose();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Network error while saving course.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredInstitutions = useMemo(() => {
    const q = audienceSearch.trim().toLowerCase();
    if (!q) return availableInstitutions;
    return availableInstitutions.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.code.toLowerCase().includes(q)
    );
  }, [availableInstitutions, audienceSearch]);

  if (!isOpen) return null;

  const handleSelectAudience = (type: 'COLLEGE' | 'SCHOOL' | 'RETAIL' | 'ALL') => {
    setInstTypeFilter(type);
    setAudienceSearch('');
    if (type === 'RETAIL') {
      setCollegeId('RETAIL');
      setCollegeName('Retail (Individual)');
      setSelectedCollegeIds([]);
    } else if (type === 'ALL') {
      setCollegeId('ALL_INSTITUTIONS');
      setCollegeName('All Campuses');
      setSelectedCollegeIds(institutions.map((i) => i.id));
    } else {
      const list = institutions.filter((i) =>
        type === 'SCHOOL'
          ? i.type === 'SCHOOL' || i.code.includes('DPS') || i.name.toLowerCase().includes('school')
          : i.type !== 'SCHOOL' && !i.code.includes('DPS') && !i.name.toLowerCase().includes('school')
      );
      if (list[0]) {
        setCollegeId(list[0].id);
        setCollegeName(list[0].name);
        setSelectedCollegeIds([list[0].id]);
      }
    }
  };

  const canProceedStep1 =
    instTypeFilter === 'RETAIL' ||
    instTypeFilter === 'ALL' ||
    Boolean(collegeId);

  const canProceedStep2 = Boolean(name.trim());

  const steps = [
    { num: 1 as const, label: 'Audience' },
    { num: 2 as const, label: 'Course & Schedule' },
    { num: 3 as const, label: 'Review & Create' },
  ];

  return (
    <div className="fixed inset-0 top-16 lg:left-72 z-30 w-full lg:w-[calc(100%-18rem)] h-[calc(100dvh-4rem)] flex font-sans overflow-hidden bg-[#FFFBEB] text-[#0D1B3E]">
      <div className="relative w-full h-full bg-[#FFFBEB] text-[#0D1B3E] flex flex-col z-10 overflow-hidden rounded-none">
        {/* Header */}
        <div className="px-3 sm:px-6 py-3 sm:py-4 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[#0D1B3E] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-black text-[#0D1B3E] tracking-tight truncate">
                {isEditMode ? 'Edit Course' : 'Create New Course'}
              </h2>
              <p className="text-[11px] sm:text-xs font-semibold text-[#0D1B3E]/70 truncate">
                2-Step Course Wizard • {durationLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-[#0D1B3E] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 active:translate-x-[1px] active:translate-y-[1px]"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>

        {/* Top Stepper Bar */}
        <div className="px-3 sm:px-6 py-2.5 sm:py-3 bg-[#FFFDF5] border-b-2 border-[#0D1B3E] shrink-0">
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            {[
              { num: 1 as const, label: 'Course Details' },
              { num: 2 as const, label: 'Review & Create' },
            ].map((s) => {
              const isActive = step === s.num;
              const isDone = step > s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => {
                    if (s.num === 1) setStep(1);
                    else if (s.num === 2 && canProceedStep2) setStep(2);
                  }}
                  className={`px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-xl border-2 border-[#0D1B3E] text-left text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                    isActive
                      ? 'bg-[#FEF3C7] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                      : isDone
                        ? 'bg-[#D1FAE5] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                        : 'bg-[#FFFBEB] text-[#0D1B3E]/70 hover:bg-[#FEF9E7]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded-lg text-[11px] font-black flex items-center justify-center shrink-0 border border-[#0D1B3E] ${
                      isActive
                        ? 'bg-[#F59E0B] text-[#0D1B3E]'
                        : isDone
                          ? 'bg-[#0D1B3E] text-[#D1FAE5]'
                          : 'bg-[#FEF9E7] text-[#0D1B3E]/70'
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : s.num}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/65">
                      Step {s.num}
                    </div>
                    <div className="text-xs font-bold text-[#0D1B3E] truncate">{s.label}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <form onSubmit={(e) => e.preventDefault()} className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#FFFBEB]">
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-4 sm:py-6 space-y-5">
            {/* STEP 1 (hidden): TARGET AUDIENCE REMOVED - GLOBAL COURSE */}
            {false && (
              <div className="space-y-4">
                <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
                  <h3 className="text-sm sm:text-base font-black text-[#0D1B3E]">Select Target Audience</h3>
                  <p className="text-xs font-medium text-[#0D1B3E]/70 mt-0.5">
                    Choose who this course is designed for.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    {
                      id: 'ALL' as const,
                      title: 'All Campuses',
                      desc: 'Publish across all partner institutions',
                      icon: Layers,
                      pastel: 'bg-[#FFFDF5] hover:bg-[#E0F2FE]/70 text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                      activePastel: 'bg-[#E0F2FE] ring-2 ring-[#F59E0B] text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]',
                      iconBg: 'bg-[#E0F2FE] text-[#0D1B3E] border-2 border-[#0D1B3E]',
                    },
                    {
                      id: 'COLLEGE' as const,
                      title: 'Colleges',
                      desc: 'Higher-ed & university campuses',
                      icon: Building2,
                      pastel: 'bg-[#FFFDF5] hover:bg-[#EDE9FE]/70 text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                      activePastel: 'bg-[#EDE9FE] ring-2 ring-[#F59E0B] text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]',
                      iconBg: 'bg-[#EDE9FE] text-[#0D1B3E] border-2 border-[#0D1B3E]',
                    },
                    {
                      id: 'SCHOOL' as const,
                      title: 'Schools',
                      desc: 'K-12 & partner school campuses',
                      icon: School,
                      pastel: 'bg-[#FFFDF5] hover:bg-[#D1FAE5]/70 text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                      activePastel: 'bg-[#D1FAE5] ring-2 ring-[#F59E0B] text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]',
                      iconBg: 'bg-[#D1FAE5] text-[#0D1B3E] border-2 border-[#0D1B3E]',
                    },
                    {
                      id: 'RETAIL' as const,
                      title: 'Retail (Individual)',
                      desc: 'Direct-to-learner individual enrollments',
                      icon: Users,
                      pastel: 'bg-[#FFFDF5] hover:bg-[#FEF3C7]/70 text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]',
                      activePastel: 'bg-[#FEF3C7] ring-2 ring-[#F59E0B] text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]',
                      iconBg: 'bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E]',
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    const selected = instTypeFilter === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => handleSelectAudience(card.id)}
                        className={`p-3 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] text-left transition-all flex items-center gap-3 cursor-pointer ${
                          selected ? card.activePastel : card.pastel
                        }`}
                      >
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-black text-[#0D1B3E]">{card.title}</div>
                          <div className="text-[11px] font-medium text-[#0D1B3E]/75 truncate">{card.desc}</div>
                        </div>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D1B3E]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Searchable Institution List for Colleges or Schools */}
                {(instTypeFilter === 'COLLEGE' || instTypeFilter === 'SCHOOL') && (
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-black text-[#0D1B3E]">
                        Select {instTypeFilter === 'SCHOOL' ? 'School' : 'College'}
                      </label>
                      <span className="px-2 py-0.5 rounded-lg bg-[#E0F2FE] border border-[#0D1B3E] text-[11px] font-bold text-[#0D1B3E]">
                        {filteredInstitutions.length} available
                      </span>
                    </div>
                    <input
                      type="text"
                      value={audienceSearch}
                      onChange={(e) => setAudienceSearch(e.target.value)}
                      placeholder={`Search ${instTypeFilter === 'SCHOOL' ? 'schools' : 'colleges'} by name or code...`}
                      className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                    />
                    <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                      {filteredInstitutions.length === 0 ? (
                        <div className="sm:col-span-2 p-4 text-center text-xs font-semibold text-[#0D1B3E]/70 bg-[#FEF9E7] rounded-xl border-2 border-[#0D1B3E]">
                          No matching institutions found.
                        </div>
                      ) : (
                        filteredInstitutions.map((inst) => {
                          const isSelected = collegeId === inst.id;
                          return (
                            <button
                              key={inst.id}
                              type="button"
                              onClick={() => {
                                setCollegeId(inst.id);
                                setCollegeName(inst.name);
                                setSelectedCollegeIds([inst.id]);
                              }}
                              className={`w-full px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl border-2 border-[#0D1B3E] text-left text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-[#FEF3C7] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                                  : 'bg-[#FFFBEB] text-[#0D1B3E] hover:bg-[#FEF9E7]'
                              }`}
                            >
                              <span className="truncate">{inst.name}</span>
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-[#E0F2FE] border border-[#0D1B3E] text-[#0D1B3E] shrink-0">
                                {inst.code}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {instTypeFilter === 'RETAIL' && (
                  <div className="p-3 sm:p-3.5 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-bold text-[#0D1B3E] flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#0D1B3E] shrink-0" />
                    <span>
                      <strong>Retail (Individual)</strong> auto-assigned. Institution selection skipped.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: COURSE DETAILS & SCHEDULE */}
            {step === 1 && (
              <div className="space-y-4">
                <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
                  <h3 className="text-sm sm:text-base font-black text-[#0D1B3E]">Course Details & Schedule</h3>
                  <p className="text-xs font-medium text-[#0D1B3E]/70 mt-0.5">
                    Configure course identity, proficiency, schedule format, and retail access.
                  </p>
                </div>

                <div className="p-3.5 sm:p-5 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block text-xs font-black text-[#0D1B3E] mb-1.5">
                        Course Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. French A1 Foundation"
                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-black text-[#0D1B3E] mb-1.5">
                        Language
                      </label>
                      <select
                        value={language}
                        onChange={(e) => {
                          setLanguage(e.target.value);
                          setDepartment(e.target.value);
                        }}
                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                      >
                        <option value="">Select Language</option>
                        {['French', 'German', 'Japanese', 'Spanish', 'Korean', 'English'].map((lang) => (
                          <option key={lang} value={lang}>{lang}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-black text-[#0D1B3E] mb-1.5">
                        Proficiency Level
                      </label>
                      <select
                        value={proficiencyLevel}
                        onChange={(e) => setProficiencyLevel(e.target.value)}
                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                      >
                        <option value="">Select Proficiency Level</option>
                        {[
                          'A1 (Beginner)',
                          'A2 (Elementary)',
                          'B1 (Intermediate)',
                          'B2 (Upper Intermediate)',
                          'C1 (Advanced)',
                          'N5 (JLPT)',
                          'N4 (JLPT)',
                        ].map((lvl) => (
                          <option key={lvl} value={lvl}>{lvl}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-black text-[#0D1B3E] mb-1.5">
                        Total Sessions
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={totalSessions}
                        onChange={(e) => setTotalSessions(e.target.value)}
                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-black text-[#0D1B3E] mb-1.5">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-black text-[#0D1B3E] mb-1.5">
                        End Date
                      </label>
                      <input
                        type="date"
                        value={endDate}
                        min={startDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-black text-[#0D1B3E] mb-1.5">
                        Course Fee (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={courseFee}
                        onChange={(e) => setCourseFee(e.target.value)}
                        placeholder="e.g. 15000"
                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-black text-[#0D1B3E] mb-1.5">
                        Fee Structure
                      </label>
                      <select
                        value={feeType}
                        onChange={(e) => setFeeType(e.target.value)}
                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-[#FFFDF5]"
                      >
                        {['One-Time', 'Installment'].map((ft) => (
                          <option key={ft} value={ft}>{ft}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {feeType === 'Installment' && (
                    <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#EDE9FE] p-3.5 shadow-[2px_2px_0px_#0D1B3E] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black text-[#0D1B3E]">Auto Installment Split</span>
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-bold text-[#0D1B3E]/80">Installments:</label>
                          <input
                            type="number"
                            min={1}
                            max={36}
                            value={installmentCount}
                            onChange={(e) => setInstallmentCount(Math.max(1, Number(e.target.value) || 1))}
                            className="w-16 px-2 py-1 text-xs font-black text-center bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-lg text-[#0D1B3E]"
                          />
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] p-2.5 flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0D1B3E]/80">
                          {installmentCount} × Monthly Installment
                        </span>
                        <span className="font-black text-[#0D1B3E]">
                          ₹{Math.round(Number(courseFee || 0) / Math.max(1, installmentCount)).toLocaleString('en-IN')} / mo
                        </span>
                      </div>
                    </div>
                  )}

                </div>
              </div>
            )}

            {/* STEP 3: REVIEW & CREATE */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
                  <h3 className="text-sm sm:text-base font-black text-[#0D1B3E]">
                    {isEditMode ? 'Review & Save Changes' : 'Review & Create'}
                  </h3>
                  <p className="text-xs font-medium text-[#0D1B3E]/70 mt-0.5">
                    Verify your course configuration before {isEditMode ? 'saving' : 'creating'}.
                  </p>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b-2 border-[#0D1B3E]/15">
                    <div className="min-w-0">
                      <span className="inline-block px-2 py-0.5 rounded-lg bg-[#FEF3C7] border border-[#0D1B3E] text-[11px] font-black text-[#0D1B3E] uppercase tracking-wider mb-1">
                        {code || 'NO-CODE'}
                      </span>
                      <div className="text-base sm:text-xl font-black text-[#0D1B3E] truncate">
                        {name || 'Untitled Course'}
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-xl bg-[#EDE9FE] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-black shrink-0">
                      {language}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[#E0F2FE] border-2 border-[#0D1B3E]">
                      <div className="text-[11px] font-bold text-[#0D1B3E]/70 uppercase tracking-wide">Target Audience</div>
                      <div className="font-black text-[#0D1B3E] mt-0.5 truncate">{collegeName}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#EDE9FE] border-2 border-[#0D1B3E]">
                      <div className="text-[11px] font-bold text-[#0D1B3E]/70 uppercase tracking-wide">Proficiency Level</div>
                      <div className="font-black text-[#0D1B3E] mt-0.5">{proficiencyLevel}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E]">
                      <div className="text-[11px] font-bold text-[#0D1B3E]/70 uppercase tracking-wide">Total Sessions</div>
                      <div className="font-black text-[#0D1B3E] mt-0.5">{totalSessions} Sessions</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E]">
                      <div className="text-[11px] font-bold text-[#0D1B3E]/70 uppercase tracking-wide">Duration</div>
                      <div className="font-black text-[#0D1B3E] mt-0.5">{durationLabel}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#E0F2FE] border-2 border-[#0D1B3E]">
                      <div className="text-[11px] font-bold text-[#0D1B3E]/70 uppercase tracking-wide">Schedule Dates</div>
                      <div className="font-black text-[#0D1B3E] mt-0.5">{startDate} → {endDate}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] sm:col-span-2 lg:col-span-3">
                      <div className="text-[11px] font-bold text-[#0D1B3E]/70 uppercase tracking-wide">Course Fee</div>
                      <div className="font-black text-[#0D1B3E] mt-0.5">
                        {courseFee ? `₹${Number(courseFee).toLocaleString('en-IN')} (${feeType})` : `Free / Not set (${feeType})`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Navigation */}
          <div className="px-3 sm:px-6 py-3 bg-[#FEF9E7] border-t-2 border-[#0D1B3E] flex items-center justify-between gap-3 shrink-0">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] text-xs font-bold shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer"
              >
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] text-xs font-bold shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer"
              >
                Cancel
              </button>
            )}

            {step < 2 ? (
              <button
                key="next-step-btn"
                type="button"
                disabled={!canProceedStep2}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setStep(2);
                }}
                className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 disabled:cursor-not-allowed text-[#0D1B3E] text-xs font-bold shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer"
              >
                Next
              </button>
            ) : (
              <button
                key="submit-course-btn"
                type="button"
                onClick={() => handleSubmit()}
                disabled={isSubmitting}
                className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 disabled:cursor-not-allowed text-[#0D1B3E] text-xs font-bold shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Saving...' : isEditMode ? 'Save Changes' : 'Create Course'}</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
