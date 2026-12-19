// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER: STUDENTS DIRECTORY
// (/academic-manager/students)
// Dedicated Academic Learner Roster, Batch Tracking & Personal Details
// ============================================================================

"use client";

import StudentAdmissionModal from '@/components/shared/StudentAdmissionModal';

import React, { useState, useMemo } from 'react';
import {
  GraduationCap,
  Users,
  Search,
  Mail,
  Phone,
  Layers,
  Clock,
  CheckCircle2,
  Eye,
  HeartHandshake,
  Download,
  X,
  Building2,
  UserCheck,
  Plus
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import { useCollege } from '@/context/CollegeContext';
import StatusBadge from '@/components/common/StatusBadge';
import StatusToggleSwitch from '@/components/common/StatusToggleSwitch';
import { useToast } from '@/context/ToastContext';
import { StudentUser, UserStatus } from '@/types/rbac';
import { fastFetch } from '@/lib/fastCache';

export default function AcademicManagerStudentsPage() {
  const { showSuccess, showInfo } = useToast();
  const { institutions } = useCollege();
  const [students, setStudents] = useState<StudentUser[]>([]);

  React.useEffect(() => {
    fastFetch('/api/portals/students?limit=1000', (json) => {
      if (Array.isArray(json?.data)) {
        setStudents(json.data);
      }
    });
  }, []);

  // Filters
  const [studentTypeFilter, setStudentTypeFilter] = useState<'ALL' | 'RETAIL' | 'INSTITUTION'>('ALL');
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>('ALL');
  const [selectedBatch, setSelectedBatch] = useState<string>('ALL');
  const [selectedProgram, setSelectedProgram] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Student for Quick Slide-Over Inspection
  const [inspectStudent, setInspectStudent] = useState<StudentUser | null>(null);

  const isRetailStudentRecord = (s: StudentUser & Record<string, any>): boolean => {
    if (typeof s.isRetail === 'boolean') return s.isRetail;
    if (String(s.studentType || '').toUpperCase() === 'RETAIL') return true;
    if (String(s.studentType || '').toUpperCase() === 'INSTITUTION') return false;
    const code = String(s.studentId || s.enrollmentNumber || '').toUpperCase();
    if (code.startsWith('RET-')) return true;
    const collegeName = String(s.collegeName || '').toLowerCase();
    return (
      !s.collegeId ||
      s.collegeId === '' ||
      s.enrollmentType === 'INDIVIDUAL' ||
      collegeName.includes('aiypan') ||
      collegeName.includes('retail') ||
      collegeName.includes('individual')
    );
  };

  const { retailCount, institutionCount, institutionOptions } = useMemo(() => {
    let retail = 0;
    let institution = 0;
    const instMap = new Map<string, { id: string; name: string; code?: string }>();

    institutions.forEach((inst) => {
      const lowerName = String(inst.name || '').toLowerCase();
      const lowerCode = String(inst.code || '').toLowerCase();
      if (lowerName.includes('aiypan') || lowerName.includes('retail') || lowerCode === 'aiypan' || lowerCode === 'retail') {
        return;
      }
      instMap.set(inst.id, { id: inst.id, name: inst.name, code: inst.code });
    });

    students.forEach((s) => {
      if (isRetailStudentRecord(s)) {
        retail += 1;
      } else {
        institution += 1;
        if (s.collegeId && s.collegeName && !instMap.has(s.collegeId)) {
          instMap.set(s.collegeId, { id: s.collegeId, name: s.collegeName });
        }
      }
    });

    return {
      retailCount: retail,
      institutionCount: institution,
      institutionOptions: Array.from(instMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, [students, institutions]);

  const handleToggleStudentStatus = (studentId: string, currentStatus: UserStatus) => {
    const nextStatus: UserStatus = currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setStudents((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, status: nextStatus } : s))
    );
    if (nextStatus === 'ACTIVE') {
      showSuccess(`Student account activated.`);
    } else {
      showInfo(`Student account suspended.`);
    }
  };

  // Filtered dataset adhering to All / Retail / Institution & optional Institution scope
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const retail = isRetailStudentRecord(s);

      // 1. All / Retail / Institution Segment Filter
      if (studentTypeFilter === 'RETAIL' && !retail) return false;
      if (studentTypeFilter === 'INSTITUTION' && retail) return false;

      // 2. Specific Institution Dropdown Filter (applicable when Institution or All is selected)
      if (studentTypeFilter !== 'RETAIL' && selectedInstitutionId !== 'ALL') {
        if (retail) return false;
        if (s.collegeId !== selectedInstitutionId && (s as any).tenantId !== selectedInstitutionId) {
          return false;
        }
      }

      // 3. User Dropdown Filters
      if (selectedBatch !== 'ALL' && s.batchId !== selectedBatch && s.batchName !== selectedBatch) return false;
      if (selectedProgram !== 'ALL' && s.programId !== selectedProgram) return false;
      if (selectedStatus !== 'ALL' && s.status !== selectedStatus) return false;

      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        return (
          (s.name || '').toLowerCase().includes(q) ||
          (s.studentId || '').toLowerCase().includes(q) ||
          (s.enrollmentNumber || '').toLowerCase().includes(q) ||
          (s.email || '').toLowerCase().includes(q) ||
          (s.batchName || '').toLowerCase().includes(q) ||
          (s.collegeName || '').toLowerCase().includes(q) ||
          (s.mobile || '').includes(q) ||
          (s.parentName && s.parentName.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [students, studentTypeFilter, selectedInstitutionId, selectedBatch, selectedProgram, selectedStatus, searchQuery]);

  // Summary Metrics based on filtered scope
  const totalEnrolled = filteredStudents.length;
  const activeCount = filteredStudents.filter(s => s.status === 'ACTIVE').length;
  const avgAttendance = filteredStudents.length > 0
    ? (filteredStudents.reduce((acc, s) => acc + Number(s.attendancePercentage ?? 0), 0) / filteredStudents.length).toFixed(1)
    : '0.0';
  const totalParentsLinked = filteredStudents.filter(s => s.parentName).length;
  const [admissionOpen, setAdmissionOpen] = useState(false);

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] space-y-5 pb-12 font-sans">
      <Breadcrumbs items={[{ label: 'People & Faculty' }, { label: 'Students Directory' }]} />

      {/* Header */}
      <div className="bg-[#FFFDF5] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-black text-[#0D1B3E] tracking-tight leading-tight">
              Learners &amp; Student Directory
            </h1>
            <p className="text-xs text-[#0D1B3E]/75 font-medium mt-0.5">
              Complete database of enrolled foreign language students, academic cohorts, attendance rates &amp; linked guardians.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => setAdmissionOpen(true)}
            className="min-h-[38px] px-3.5 py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer flex-1 sm:flex-none"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Register / Bulk Upload</span>
          </button>
          <button
            type="button"
            onClick={() => showSuccess('Exporting student directory CSV report...')}
            className="min-h-[38px] px-3 py-2 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer flex-1 sm:flex-none"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Roster</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 sm:p-4 bg-[#E0F2FE] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center justify-between text-[#0D1B3E] mb-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider">Total Enrolled</span>
            <Users className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <p className="text-2xl font-black text-[#0D1B3E] tabular-nums">{totalEnrolled}</p>
          <p className="text-[10px] font-bold text-[#0D1B3E]/70 mt-0.5">Across all language cohorts</p>
        </div>

        <div className="p-3.5 sm:p-4 bg-[#D1FAE5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center justify-between text-[#0D1B3E] mb-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider">Active Students</span>
            <CheckCircle2 className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <p className="text-2xl font-black text-[#0D1B3E] tabular-nums">{activeCount}</p>
          <p className="text-[10px] font-bold text-[#0D1B3E]/70 mt-0.5">Live portal login enabled</p>
        </div>

        <div className="p-3.5 sm:p-4 bg-[#FEF3C7] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center justify-between text-[#0D1B3E] mb-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider">Avg. Attendance</span>
            <Clock className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <p className="text-2xl font-black text-[#0D1B3E] tabular-nums">{avgAttendance}%</p>
          <p className="text-[10px] font-bold text-[#0D1B3E]/70 mt-0.5">Automated studio sync</p>
        </div>

        <div className="p-3.5 sm:p-4 bg-[#EDE9FE] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
          <div className="flex items-center justify-between text-[#0D1B3E] mb-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider">Parents Linked</span>
            <HeartHandshake className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <p className="text-2xl font-black text-[#0D1B3E] tabular-nums">{totalParentsLinked}</p>
          <p className="text-[10px] font-bold text-[#0D1B3E]/70 mt-0.5">SMS &amp; progress reports</p>
        </div>
      </div>

      {/* All Students / Retail / Institution Filter Pill Bar + Institution Dropdown */}
      <div className="p-3 bg-[#FEF9E7] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 w-full sm:w-fit flex-wrap">
          <button
            type="button"
            onClick={() => setStudentTypeFilter('ALL')}
            className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border-2 border-[#0D1B3E] ${
              studentTypeFilter === 'ALL'
                ? 'bg-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]'
                : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>All Students</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-black border border-[#0D1B3E] ${
                studentTypeFilter === 'ALL' ? 'bg-[#FEF3C7] text-[#0D1B3E]' : 'bg-[#FEF9E7] text-[#0D1B3E]'
              }`}
            >
              {students.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStudentTypeFilter('RETAIL');
              setSelectedInstitutionId('ALL');
            }}
            className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border-2 border-[#0D1B3E] ${
              studentTypeFilter === 'RETAIL'
                ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Retail</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-black border border-[#0D1B3E] ${
                studentTypeFilter === 'RETAIL' ? 'bg-[#FFFDF5] text-[#0D1B3E]' : 'bg-[#FEF3C7] text-[#0D1B3E]'
              }`}
            >
              {retailCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStudentTypeFilter('INSTITUTION')}
            className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border-2 border-[#0D1B3E] ${
              studentTypeFilter === 'INSTITUTION'
                ? 'bg-[#E0F2FE] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Institution</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-black border border-[#0D1B3E] ${
                studentTypeFilter === 'INSTITUTION' ? 'bg-[#FFFDF5] text-[#0D1B3E]' : 'bg-[#E0F2FE] text-[#0D1B3E]'
              }`}
            >
              {institutionCount}
            </span>
          </button>
        </div>

        {(studentTypeFilter === 'ALL' || studentTypeFilter === 'INSTITUTION') && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Building2 className="w-4 h-4 text-[#0D1B3E] shrink-0 hidden sm:block" />
            <select
              aria-label="Filter by institution"
              value={selectedInstitutionId}
              onChange={(e) => setSelectedInstitutionId(e.target.value)}
              className="w-full sm:w-auto sm:min-w-[220px] min-h-[38px] bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-bold rounded-xl px-3 py-1.5 outline-none cursor-pointer focus:ring-2 focus:ring-[#F59E0B]"
            >
              <option value="ALL">All Institutions</option>
              {institutionOptions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.code ? `[${inst.code}] ` : ''}{inst.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3 sm:p-4 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by student name, roll number, mobile, email or parent..."
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Batch Selector */}
          <select
            value={selectedBatch}
            onChange={(e) => setSelectedBatch(e.target.value)}
            className="flex-1 sm:flex-none min-h-[38px] bg-[#FEF9E7] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-bold rounded-xl px-3 py-1.5 outline-none cursor-pointer focus:ring-2 focus:ring-[#F59E0B]"
          >
            <option value="ALL">All Cohorts / Batches</option>
            {Array.from(new Set(students.map((s: any) => s.batchName).filter(Boolean))).map((bName: any) => (
              <option key={bName} value={bName}>
                {bName}
              </option>
            ))}
          </select>

          {/* Status Selector */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="flex-1 sm:flex-none min-h-[38px] bg-[#FEF9E7] border-2 border-[#0D1B3E] text-[#0D1B3E] text-xs font-bold rounded-xl px-3 py-1.5 outline-none cursor-pointer focus:ring-2 focus:ring-[#F59E0B]"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </div>
      </div>

      {/* Students Data Table (Desktop) */}
      <div className="hidden lg:block bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-[#FEF3C7] border-b-2 border-[#0D1B3E] text-[#0D1B3E] uppercase text-[11px] font-black tracking-wider">
                <th className="py-3.5 px-4">Student Info</th>
                <th className="py-3.5 px-4">Enrolled Course &amp; Batch</th>
                <th className="py-3.5 px-4">Parent / Guardian</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0D1B3E]/15 text-xs">
              {filteredStudents.length > 0 ? (
                filteredStudents.map((s) => {
                  const retail = isRetailStudentRecord(s);
                  const initials =
                    (s.name || s.email || 'S')
                      .split(' ')
                      .filter(Boolean)
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase() || 'S';

                  return (
                    <tr key={s.id} className="hover:bg-[#FEF9E7] transition-colors">
                      {/* Student Info */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] text-[#0D1B3E] font-black text-xs flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="font-extrabold text-[#0D1B3E] text-xs leading-snug">{s.name}</p>
                              {retail ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]">
                                  Retail
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]">
                                  Institution
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                              <span className="font-mono font-bold text-[#0D1B3E]/75">{s.studentId || s.enrollmentNumber || 'Pending ID'}</span>
                              {!retail && s.collegeName && (
                                <span className="text-[10px] font-semibold text-[#0D1B3E]/70 truncate max-w-[180px]">
                                  • {s.collegeName}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-[10px] font-medium text-[#0D1B3E]/65">
                              <span>{s.email}</span>
                              {s.mobile && (
                                <>
                                  <span>•</span>
                                  <span>{s.mobile}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Course & Batch */}
                      <td className="py-3.5 px-4">
                        <div>
                          <p className="font-bold text-[#0D1B3E] text-xs leading-snug">
                            {s.enrolledCourseName || s.programName || 'Unassigned Course'}
                          </p>
                          <p className="text-[11px] text-[#0D1B3E] font-extrabold flex items-center gap-1 mt-0.5">
                            <Layers className="w-3 h-3 shrink-0" />
                            <span>{s.batchName || 'Pending Batch'}</span>
                          </p>
                          <span className="text-[10px] font-medium text-[#0D1B3E]/65">
                            {s.semesterNumber ? `Semester ${s.semesterNumber}` : retail ? 'Direct Retail Learner' : 'Institutional Cohort'}
                          </span>
                        </div>
                      </td>

                      {/* Parent Details */}
                      <td className="py-3.5 px-4">
                        {s.parentName ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-[#0D1B3E]">{s.parentName}</span>
                              <span className="text-[9px] px-1.5 py-0.2 rounded font-black bg-[#EDE9FE] text-[#0D1B3E] border border-[#0D1B3E]">
                                {s.parentRelationship || 'PARENT'}
                              </span>
                            </div>
                            <p className="text-[11px] font-medium text-[#0D1B3E]/70 flex items-center gap-1">
                              <Phone className="w-2.5 h-2.5" />
                              <span>{s.parentMobile || 'Not provided'}</span>
                            </p>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#0D1B3E]/50 italic">No parent linked</span>
                        )}
                      </td>

                      {/* Status with Interactive Toggle Switch */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex flex-col items-center justify-center gap-1.5">
                          <StatusToggleSwitch
                            checked={s.status === 'ACTIVE'}
                            onChange={() => handleToggleStudentStatus(s.id, s.status)}
                            activeLabel="Active"
                            inactiveLabel="Inactive"
                            showLabels={false}
                          />
                          <StatusBadge status={s.status} />
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectStudent(s)}
                          className="min-h-[34px] px-3 py-1 bg-[#FEF3C7] hover:bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold transition-all cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Profile</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-[#0D1B3E]/60 text-xs font-bold italic">
                    No student records found matching the active filter criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Students Mobile Cards */}
      <div className="lg:hidden space-y-3">
        {filteredStudents.length > 0 ? (
          filteredStudents.map((s) => {
            const retail = isRetailStudentRecord(s);
            const initials =
              (s.name || s.email || 'S')
                .split(' ')
                .filter(Boolean)
                .map((n) => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase() || 'S';

            return (
              <div
                key={s.id}
                className="p-3.5 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] text-[#0D1B3E] font-black text-xs flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-black text-[#0D1B3E] text-xs leading-snug truncate">{s.name}</p>
                        {retail ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]">
                            Retail
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]">
                            Institution
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono font-bold text-[#0D1B3E]/70 truncate">
                        {s.studentId || s.enrollmentNumber || 'Pending ID'}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={s.status} />
                </div>

                <div className="p-2.5 rounded-xl bg-[#FEF9E7] border border-[#0D1B3E]/25 text-xs space-y-1">
                  <p className="font-bold text-[#0D1B3E] truncate">
                    {s.enrolledCourseName || s.programName || 'Unassigned Course'}
                  </p>
                  <p className="text-[11px] font-bold text-[#0D1B3E]/80 flex items-center gap-1 truncate">
                    <Layers className="w-3 h-3 shrink-0" />
                    <span>{s.batchName || 'Pending Batch'}</span>
                    {!retail && s.collegeName && <span className="truncate">• {s.collegeName}</span>}
                  </p>
                  <p className="text-[10px] font-medium text-[#0D1B3E]/65 truncate">
                    {s.email}{s.mobile ? ` • ${s.mobile}` : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-2">
                    <StatusToggleSwitch
                      checked={s.status === 'ACTIVE'}
                      onChange={() => handleToggleStudentStatus(s.id, s.status)}
                      activeLabel="Active"
                      inactiveLabel="Inactive"
                      showLabels={false}
                    />
                    <span className="text-[11px] font-bold text-[#0D1B3E]/75">
                      {s.parentName ? `Guardian: ${s.parentName}` : 'No parent linked'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectStudent(s)}
                    className="min-h-[34px] px-3 py-1 bg-[#FEF3C7] hover:bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Profile</span>
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-10 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] text-center text-[#0D1B3E]/65 text-xs font-bold italic">
            No student records found matching the active filter criteria.
          </div>
        )}
      </div>

      {/* ─── Student 360 Profile Quick Drawer ─── */}
      {inspectStudent && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#0D1B3E]/55 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-[#FFFDF5] border-l-2 border-[#0D1B3E] h-full shadow-2xl flex flex-col justify-between overflow-y-auto animate-in slide-in-from-right duration-300 text-[#0D1B3E]">
            <div>
              {/* Drawer Header */}
              <div className="p-4 sm:p-5 border-b-2 border-[#0D1B3E] bg-[#FEF3C7] text-[#0D1B3E] flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center font-black text-sm shrink-0">
                    {inspectStudent.name.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-black text-[#0D1B3E] leading-tight truncate">{inspectStudent.name}</h3>
                      {isRetailStudentRecord(inspectStudent) ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E]">
                          Retail
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]">
                          Institution
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#0D1B3E]/75 font-mono font-bold mt-0.5">
                      {inspectStudent.studentId || inspectStudent.enrollmentNumber || 'Pending ID'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectStudent(null)}
                  className="p-1.5 bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FCE7F3] border-2 border-[#0D1B3E] rounded-xl cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Drawer Content */}
              <div className="p-4 sm:p-5 space-y-5 text-xs text-[#0D1B3E]">
                {/* Academic Enrollment Snapshot */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-black text-[#0D1B3E]/70 uppercase tracking-wider">
                    Academic &amp; Enrollment Details
                  </h4>
                  <div className="p-3.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] space-y-2">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Learner Type:</span>
                      <strong className="text-[#0D1B3E]">
                        {isRetailStudentRecord(inspectStudent) ? 'Retail Student' : 'Institution Student'}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Program / Degree:</span>
                      <strong className="text-[#0D1B3E] text-right">{inspectStudent.programName || '—'}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Batch Cohort:</span>
                      <strong className="text-[#0D1B3E]">{inspectStudent.batchName || '—'}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Semester:</span>
                      <strong className="text-[#0D1B3E]">
                        {inspectStudent.semesterNumber ? `Semester ${inspectStudent.semesterNumber}` : '—'}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Academic Year:</span>
                      <strong className="text-[#0D1B3E]">{inspectStudent.academicYear || '—'}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Institution:</span>
                      <strong className="text-[#0D1B3E] truncate max-w-[200px]">{inspectStudent.collegeName || 'AiYpan Retail'}</strong>
                    </div>
                  </div>
                </div>

                {/* Performance & Live Attendance */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-black text-[#0D1B3E]/70 uppercase tracking-wider">
                    LMS Learning Activity &amp; Performance
                  </h4>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-3 rounded-xl bg-[#E0F2FE] border-2 border-[#0D1B3E] text-center">
                      <span className="text-[10px] text-[#0D1B3E]/80 font-extrabold block">Live Attendance</span>
                      <p className="text-lg font-black text-[#0D1B3E] mt-0.5">{inspectStudent.attendancePercentage ?? 0}%</p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#EDE9FE] border-2 border-[#0D1B3E] text-center">
                      <span className="text-[10px] text-[#0D1B3E]/80 font-extrabold block">Enrolled Courses</span>
                      <p className="text-lg font-black text-[#0D1B3E] mt-0.5">{inspectStudent.enrolledCoursesCount}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] text-center">
                      <span className="text-[10px] text-[#0D1B3E]/80 font-extrabold block">CGPA Score</span>
                      <p className="text-lg font-black text-[#0D1B3E] mt-0.5">{inspectStudent.cgpa || '—'}</p>
                    </div>
                  </div>
                </div>

                {/* Parent & Guardian Link Block */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-black text-[#0D1B3E]/70 uppercase tracking-wider">
                    Linked Parent / Guardian Info
                  </h4>
                  {inspectStudent.parentName ? (
                    <div className="p-3.5 rounded-xl bg-[#EDE9FE] border-2 border-[#0D1B3E] space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="font-black text-[#0D1B3E] text-sm">{inspectStudent.parentName}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded font-black bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]">
                          {inspectStudent.parentRelationship || 'GUARDIAN'}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-[#0D1B3E]/80 space-y-1 pt-1.5 border-t border-[#0D1B3E]/20">
                        <p className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5" />
                          <span>{inspectStudent.parentMobile || 'Not registered'}</span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5" />
                          <span>{inspectStudent.parentEmail || 'Not registered'}</span>
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#FEF9E7] border-2 border-dashed border-[#0D1B3E]/40 text-center text-[#0D1B3E]/60 font-semibold italic">
                      No parent profile linked for this student.
                    </div>
                  )}
                </div>

                {/* Contact & Personal Details */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-black text-[#0D1B3E]/70 uppercase tracking-wider">
                    Contact &amp; Portal Access
                  </h4>
                  <div className="p-3.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] space-y-1.5 text-xs">
                    <p className="flex items-center justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Student Email:</span>
                      <strong className="text-[#0D1B3E] truncate">{inspectStudent.email}</strong>
                    </p>
                    <p className="flex items-center justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Mobile Phone:</span>
                      <strong className="text-[#0D1B3E]">{inspectStudent.mobile}</strong>
                    </p>
                    <p className="flex items-center justify-between gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Portal Credentials:</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#D1FAE5] border border-[#0D1B3E] text-[10px] font-black text-[#0D1B3E]">
                        Delivered &amp; Active
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t-2 border-[#0D1B3E] bg-[#FEF9E7] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setInspectStudent(null)}
                className="min-h-[38px] px-4 py-2 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] font-extrabold rounded-xl text-xs cursor-pointer transition-all"
              >
                Close Drawer
              </button>
              <button
                type="button"
                onClick={() => {
                  showSuccess(`Direct notification dispatched to ${inspectStudent.name}'s parent portal.`);
                  setInspectStudent(null);
                }}
                className="min-h-[38px] px-4 py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] font-extrabold rounded-xl text-xs cursor-pointer transition-all"
              >
                Notify Parent
              </button>
            </div>
          </div>
        </div>
      )}
      <StudentAdmissionModal
        isOpen={admissionOpen}
        onClose={() => setAdmissionOpen(false)}
      />
    </div>
  );
}
