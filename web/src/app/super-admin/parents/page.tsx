// ============================================================================
// ============================================================================
// AiYpan LMS — SUPER ADMIN: PARENTS & GUARDIANS DIRECTORY
// (/super-admin/parents)
// Dedicated Central Parent & Guardian Portal: Multi-Student Linkages, Family Accounts,
// Responsive Course & Batch Filter Cards, Contact Ledger & Attendance Monitoring
// ============================================================================

"use client";

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  HeartHandshake,
  Users,
  Search,
  Filter,
  Mail,
  Phone,
  GraduationCap,
  Layers,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Eye,
  MessageSquare,
  Sparkles,
  Download,
  X,
  Send,
  Building,
  UserCheck,
  UserX,
  AlertTriangle,
  ChevronRight,
  ShieldAlert,
  ArrowLeft,
  Building2,
  Check,
  BookOpen,
  BookMarked,
  SlidersHorizontal,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import StatusBadge from '@/components/common/StatusBadge';
import StatusToggleSwitch from '@/components/common/StatusToggleSwitch';
import { useToast } from '@/context/ToastContext';
import { useCollege } from '@/context/CollegeContext';
import { fastFetch } from '@/lib/fastCache';
import { ParentUser, UserStatus } from '@/types/rbac';
import AddUserDrawer from '@/components/super-admin/users/AddUserDrawer';
import { SuperAdminUser } from '@/types/rbac';

// High-fidelity enriched Parent Dataset strictly scoped to The American College and Sivakasi Lions School
const superAdminMockParents: ParentUser[] = [
  // ─── THE AMERICAN COLLEGE PARENTS ───
  {
    id: 'amer-prt-1',
    name: 'Dr. S. Sundararajan',
    email: 'parent1@americancollege.edu.in',
    mobile: '+91 98421 11001',
    relationship: 'FATHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-10T14:30:00Z',
    createdAt: '2026-06-15T10:00:00Z',
    linkedStudents: [
      {
        studentId: 'AMER-COL-STD-23',
        studentName: 'Muthu Pandian',
        programName: 'French A1 Intensive Certification Program',
        courseId: 'crs-amer-01',
        courseName: 'French Language Certification (CEFR A1)',
        batchId: 'batch-amer-01',
        batchName: 'MRNG BATCH',
        collegeName: 'The American College',
        attendancePercentage: 96,
        feePendingAmount: 0,
      },
      {
        studentId: 'AMER-COL-STD-24',
        studentName: 'Jeyashree Rajan',
        programName: 'German A1 Professional Career Track',
        courseId: 'crs-amer-02',
        courseName: 'German A1 Professional Career Track',
        batchId: 'batch-amer-01',
        batchName: 'MRNG BATCH',
        collegeName: 'The American College',
        attendancePercentage: 97,
        feePendingAmount: 0,
      },
    ],
  },
  {
    id: 'amer-prt-2',
    name: 'Mrs. Lakshmi Narayanan',
    email: 'parent2@americancollege.edu.in',
    mobile: '+91 98421 11002',
    relationship: 'MOTHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-10T11:20:00Z',
    createdAt: '2026-06-16T11:20:00Z',
    linkedStudents: [
      {
        studentId: 'AMER-COL-STD-25',
        studentName: 'Saravanan Karthik',
        programName: 'French A1 Intensive Certification Program',
        courseId: 'crs-amer-01',
        courseName: 'French Language Certification (CEFR A1)',
        batchId: 'batch-amer-01',
        batchName: 'MRNG BATCH',
        collegeName: 'The American College',
        attendancePercentage: 90,
        feePendingAmount: 0,
      },
    ],
  },
  {
    id: 'amer-prt-3',
    name: 'Mr. R. Vijayakumar',
    email: 'parent3@americancollege.edu.in',
    mobile: '+91 98421 11003',
    relationship: 'FATHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-09T16:00:00Z',
    createdAt: '2026-06-18T14:00:00Z',
    linkedStudents: [
      {
        studentId: 'AMER-COL-STD-26',
        studentName: 'Divya Bharathi',
        programName: 'French A1 Intensive Certification Program',
        courseId: 'crs-amer-01',
        courseName: 'French Language Certification (CEFR A1)',
        batchId: 'batch-amer-01',
        batchName: 'MRNG BATCH',
        collegeName: 'The American College',
        attendancePercentage: 94,
        feePendingAmount: 0,
      },
    ],
  },
  {
    id: 'amer-prt-4',
    name: 'Mrs. Meenakshi Sankar',
    email: 'parent4@americancollege.edu.in',
    mobile: '+91 98421 11004',
    relationship: 'MOTHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-08T10:15:00Z',
    createdAt: '2026-06-20T09:30:00Z',
    linkedStudents: [
      {
        studentId: 'AMER-COL-STD-27',
        studentName: 'Vijay Anand',
        programName: 'French A1 Intensive Certification Program',
        courseId: 'crs-amer-01',
        courseName: 'French Language Certification (CEFR A1)',
        batchId: 'batch-amer-01',
        batchName: 'MRNG BATCH',
        collegeName: 'The American College',
        attendancePercentage: 92,
        feePendingAmount: 0,
      },
    ],
  },
  {
    id: 'amer-prt-5',
    name: 'Prof. K. Anand',
    email: 'parent5@americancollege.edu.in',
    mobile: '+91 98421 11005',
    relationship: 'FATHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-07T12:00:00Z',
    createdAt: '2026-06-22T10:00:00Z',
    linkedStudents: [
      {
        studentId: 'AMER-COL-STD-28',
        studentName: 'Abinaya Sundaram',
        programName: 'French A1 Intensive Certification Program',
        courseId: 'crs-amer-01',
        courseName: 'French Language Certification (CEFR A1)',
        batchId: 'batch-amer-01',
        batchName: 'MRNG BATCH',
        collegeName: 'The American College',
        attendancePercentage: 95,
        feePendingAmount: 0,
      },
    ],
  },

  // ─── SIVAKASI LIONS MATRICULATION HIGHER SECONDARY SCHOOL PARENTS ───
  {
    id: 'siva-prt-1',
    name: 'Thiru. K. Marimuthu',
    email: 'parent1@sivakasilions.edu.in',
    mobile: '+91 94431 22001',
    relationship: 'FATHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-10T15:10:00Z',
    createdAt: '2026-06-15T09:00:00Z',
    linkedStudents: [
      {
        studentId: 'SLMHSS-PUPIL-01',
        studentName: 'Gokul Nath',
        programName: 'Junior French Discovery (Grades 9-10)',
        courseId: 'crs-siva-01',
        courseName: 'Junior French Discovery',
        batchId: 'batch-siva-01',
        batchName: 'Morning Batch',
        collegeName: 'Sivakasi Lions Matriculation Higher Secondary School',
        attendancePercentage: 98,
        feePendingAmount: 0,
      },
      {
        studentId: 'SLMHSS-PUPIL-02',
        studentName: 'Haritha Selvam',
        programName: 'Junior French Discovery (Grades 9-10)',
        courseId: 'crs-siva-01',
        courseName: 'Junior French Discovery',
        batchId: 'batch-siva-01',
        batchName: 'Morning Batch',
        collegeName: 'Sivakasi Lions Matriculation Higher Secondary School',
        attendancePercentage: 96,
        feePendingAmount: 0,
      },
    ],
  },
  {
    id: 'siva-prt-2',
    name: 'Tmt. Revathi Shenbagam',
    email: 'parent2@sivakasilions.edu.in',
    mobile: '+91 94431 22002',
    relationship: 'MOTHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-09T18:30:00Z',
    createdAt: '2026-06-16T10:00:00Z',
    linkedStudents: [
      {
        studentId: 'SLMHSS-PUPIL-03',
        studentName: 'Siva Balaji',
        programName: 'Junior French Discovery (Grades 9-10)',
        courseId: 'crs-siva-01',
        courseName: 'Junior French Discovery',
        batchId: 'batch-siva-01',
        batchName: 'Morning Batch',
        collegeName: 'Sivakasi Lions Matriculation Higher Secondary School',
        attendancePercentage: 93,
        feePendingAmount: 0,
      },
    ],
  },
  {
    id: 'siva-prt-3',
    name: 'Thiru. S. Ganesan',
    email: 'parent3@sivakasilions.edu.in',
    mobile: '+91 94431 22003',
    relationship: 'FATHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-08T14:45:00Z',
    createdAt: '2026-06-18T11:00:00Z',
    linkedStudents: [
      {
        studentId: 'SLMHSS-PUPIL-04',
        studentName: 'Pavithra Ramesh',
        programName: 'Junior French Discovery (Grades 9-10)',
        courseId: 'crs-siva-01',
        courseName: 'Junior French Discovery',
        batchId: 'batch-siva-01',
        batchName: 'Morning Batch',
        collegeName: 'Sivakasi Lions Matriculation Higher Secondary School',
        attendancePercentage: 95,
        feePendingAmount: 0,
      },
    ],
  },
  {
    id: 'siva-prt-4',
    name: 'Tmt. Karpagam Murugan',
    email: 'parent4@sivakasilions.edu.in',
    mobile: '+91 94431 22004',
    relationship: 'MOTHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-07T09:20:00Z',
    createdAt: '2026-06-20T12:00:00Z',
    linkedStudents: [
      {
        studentId: 'SLMHSS-PUPIL-05',
        studentName: 'Karthikeyan Vetrivel',
        programName: 'Junior French Discovery (Grades 9-10)',
        courseId: 'crs-siva-01',
        courseName: 'Junior French Discovery',
        batchId: 'batch-siva-01',
        batchName: 'Morning Batch',
        collegeName: 'Sivakasi Lions Matriculation Higher Secondary School',
        attendancePercentage: 91,
        feePendingAmount: 0,
      },
    ],
  },
  {
    id: 'siva-prt-5',
    name: 'Thiru. V. Shanmugavel',
    email: 'parent5@sivakasilions.edu.in',
    mobile: '+91 94431 22005',
    relationship: 'FATHER',
    status: 'ACTIVE',
    credentialsDelivered: true,
    portalLastLogin: '2026-11-06T17:15:00Z',
    createdAt: '2026-06-22T14:30:00Z',
    linkedStudents: [
      {
        studentId: 'SLMHSS-PUPIL-06',
        studentName: 'Swetha Narayanan',
        programName: 'Junior French Discovery (Grades 9-10)',
        courseId: 'crs-siva-01',
        courseName: 'Junior French Discovery',
        batchId: 'batch-siva-01',
        batchName: 'Morning Batch',
        collegeName: 'Sivakasi Lions Matriculation Higher Secondary School',
        attendancePercentage: 97,
        feePendingAmount: 0,
      },
    ],
  },
];

export default function SuperAdminParentsDirectoryPage() {
  const { showSuccess, showInfo } = useToast();
  const { selectedCollegeId, isOverall, getCollegeName, institutions } = useCollege();
  const [parents, setParents] = useState<ParentUser[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem('isml_sa_parents_cache');
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return [];
  });

  React.useEffect(() => {
    fastFetch('/api/portals/parents', (json) => {
      if (Array.isArray(json?.data)) {
        const mapped = json.data.map((item: any) => {
          if (item.parent) {
            return {
              id: item.parent.id || item.id,
              name: item.parent.fullName || item.parent.email || 'Parent',
              email: item.parent.email || '',
              mobile: (item.parent.phone && item.parent.phone !== 'N/A' ? item.parent.phone : null) || (item.emergencyContactNum && item.emergencyContactNum !== 'N/A' ? item.emergencyContactNum : null) || item.student?.phone || '—',
              status: item.parent.status || 'ACTIVE',
              relationship: item.relationship || 'GUARDIAN',
              linkedStudents: item.student
                ? [
                    {
                      id: item.student.id,
                      name: item.student.fullName || 'Student',
                      studentName: item.student.fullName || 'Student',
                      studentId: item.student.rollNo || '—',
                      email: item.student.email || '',
                      attendancePercentage: 0,
                      feePendingAmount: 0,
                    },
                  ]
                : [],
            };
          }
          return item;
        });
        setParents(mapped);
        try {
          sessionStorage.setItem('isml_sa_parents_cache', JSON.stringify(mapped));
        } catch {}
      }
    });
  }, []);

  // 1. Available Courses filtered by selected College context (The American College & Sivakasi Lions School)
  const filteredCourses = useMemo(() => {
    const courses: Array<{ id: string; code?: string; name: string; collegeId: string }> = [
      {
        id: 'crs-amer-01',
        name: 'French Language Certification (CEFR A1)',
        collegeId: '521323cd-00da-49a6-98ed-6b7918d181b4',
      },
      {
        id: 'crs-amer-02',
        name: 'German A1 Professional Career Track',
        collegeId: '521323cd-00da-49a6-98ed-6b7918d181b4',
      },
      {
        id: 'crs-siva-01',
        name: 'Junior French Discovery',
        collegeId: 'c37b62d5-6ca4-47cb-bed7-899ad75a3144',
      },
    ];
    return courses.filter((c) => isOverall || !selectedCollegeId || c.collegeId === selectedCollegeId);
  }, [selectedCollegeId, isOverall]);

  // Selected Course Filter State ('ALL' or specific courseId)
  const [selectedCourseId, setSelectedCourseId] = useState<string>('ALL');

  // Batches belonging to The American College & Sivakasi Lions School
  const availableBatches = useMemo(() => {
    const validBatches = [
      {
        id: 'batch-amer-01',
        name: 'MRNG BATCH',
        courseIds: ['crs-amer-01', 'crs-amer-02'],
        institutionId: '521323cd-00da-49a6-98ed-6b7918d181b4',
        facultyName: 'Joy JK',
        studentCount: 5,
      },
      {
        id: 'batch-siva-01',
        name: 'Morning Batch',
        courseIds: ['crs-siva-01'],
        institutionId: 'c37b62d5-6ca4-47cb-bed7-899ad75a3144',
        facultyName: 'Rev. Sister Mary Vasanthi',
        studentCount: 5,
      },
    ];

    return validBatches.filter((b) => {
      const matchCollege = isOverall || !selectedCollegeId || b.institutionId === selectedCollegeId;
      const matchCourse = selectedCourseId === 'ALL' || b.courseIds.includes(selectedCourseId);
      return matchCollege && matchCourse;
    });
  }, [selectedCourseId, selectedCollegeId, isOverall]);

  // Selected Batch Filter State ('ALL' or specific batchId)
  const [selectedBatchId, setSelectedBatchId] = useState<string>('ALL');

  // View Category Tab ('ALL' | 'MULTI_CHILD' | 'NEEDS_ATTENTION')
  const [activeTab, setActiveTab] = useState<'ALL' | 'MULTI_CHILD' | 'NEEDS_ATTENTION'>('ALL');

  // General Filters
  const [relationshipFilter, setRelationshipFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 10;

  // Selected Parent for Quick Drawer
  const [inspectParent, setInspectParent] = useState<ParentUser | null>(null);
  const [isAddParentOpen, setIsAddParentOpen] = useState(false);

  const handleParentCreated = (user: SuperAdminUser) => {
    const newParent: ParentUser = {
      id: user.id || `parent-${Date.now()}`,
      name: user.name,
      email: user.email,
      mobile: '+91 98765 43210',
      status: 'ACTIVE',
      relationship: 'FATHER',
      linkedStudents: [],
      credentialsDelivered: true,
      portalLastLogin: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    setParents((prev) => [newParent, ...prev]);
    showSuccess(`Parent account for "${user.name}" created and onboarded successfully.`);
  };

  const handleToggleParentStatus = (parentId: string, currentStatus: UserStatus) => {
    const nextStatus: UserStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setParents((prev) =>
      prev.map((p) => (p.id === parentId ? { ...p, status: nextStatus } : p))
    );
    if (nextStatus === 'ACTIVE') {
      showSuccess(`Parent portal account activated.`);
    } else {
      showInfo(`Parent portal account suspended.`);
    }
  };

  // Filtered dataset combining Course, Batch, College, Tab, Dropdowns and Search
  const filteredParents = useMemo(() => {
    return parents.filter((p) => {
      // 1. College Scope Filter
      if (!isOverall && selectedCollegeId) {
        const matchesCollege = (p.linkedStudents || []).some((s) => {
          if (selectedCollegeId === '521323cd-00da-49a6-98ed-6b7918d181b4') {
            return s.collegeName.toLowerCase().includes('american');
          }
          if (selectedCollegeId === 'c37b62d5-6ca4-47cb-bed7-899ad75a3144') {
            return s.collegeName.toLowerCase().includes('sivakasi') || s.collegeName.toLowerCase().includes('lions');
          }
          const inst = institutions.find((i) => i.id === selectedCollegeId);
          return inst && s.collegeName.toLowerCase().includes(inst.name.toLowerCase());
        });
        if (!matchesCollege) return false;
      }

      // 2. Course Filter
      if (selectedCourseId !== 'ALL') {
        const matchesCourse = p.linkedStudents.some(
          (s) => s.courseId === selectedCourseId || s.programName.toLowerCase().includes(
            (filteredCourses.find((c) => c.id === selectedCourseId)?.name || '').toLowerCase()
          )
        );
        if (!matchesCourse) return false;
      }

      // 3. Batch Filter
      if (selectedBatchId !== 'ALL') {
        const matchesBatch = p.linkedStudents.some((s) => s.batchId === selectedBatchId);
        if (!matchesBatch) return false;
      }

      // 4. Tab Filter
      if (activeTab === 'MULTI_CHILD' && p.linkedStudents.length <= 1) return false;
      if (activeTab === 'NEEDS_ATTENTION') {
        const hasLowAttendance = p.linkedStudents.some((s) => s.attendancePercentage < 75);
        const hasFeePending = p.linkedStudents.some((s) => (s.feePendingAmount || 0) > 0);
        if (!hasLowAttendance && !hasFeePending) return false;
      }

      // 5. Dropdown Filters
      if (relationshipFilter !== 'ALL' && p.relationship !== relationshipFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;

      // 6. Search Filter
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        const matchesParent =
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          p.mobile.includes(q);
        const matchesStudent = p.linkedStudents.some(
          (s) =>
            s.studentName.toLowerCase().includes(q) ||
            s.studentId.toLowerCase().includes(q) ||
            s.programName.toLowerCase().includes(q) ||
            (s.batchName || '').toLowerCase().includes(q)
        );
        return matchesParent || matchesStudent;
      }
      return true;
    });
  }, [
    parents,
    selectedCourseId,
    selectedBatchId,
    relationshipFilter,
    statusFilter,
    searchQuery,
    activeTab,
    isOverall,
    selectedCollegeId,
  ]);

  // Dynamic Metrics based on filtered result
  const totalParents = parents.length;
  const totalChildrenCovered = parents.reduce((acc, p) => acc + (p.linkedStudents || []).length, 0);
  const multiChildParents = parents.filter((p) => (p.linkedStudents || []).length > 1).length;
  const attentionParentsCount = parents.filter((p) =>
    (p.linkedStudents || []).some((s) => s.attendancePercentage < 75 || (s.feePendingAmount || 0) > 0)
  ).length;

  return (
    <div className="space-y-6 pb-12 font-sans text-slate-900">
      <Breadcrumbs
        items={[
          { label: 'Institutions & Users', href: '/super-admin/users' },
          { label: 'Parents & Guardians' },
        ]}
      />

      <CollegeFilterBar />

      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
              <HeartHandshake className="w-6 h-6 text-[#0052CC]" />
              <span>Parents & Guardians Central Directory</span>
            </h1>
            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-50 text-[#0052CC] border border-blue-200">
              Central Master
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Registered family accounts, multi-child linkages, course & cohort rosters, and attendance contact ledger.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setIsAddParentOpen(true)}
            className="px-3.5 py-2 bg-[#0052CC] hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
          >
            <HeartHandshake className="w-4 h-4 text-blue-200" />
            <span>+ Add Parent / Guardian</span>
          </button>
          <Link
            href="/super-admin/students"
            className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-indigo-200 cursor-pointer shadow-2xs"
          >
            <GraduationCap className="w-4 h-4 text-indigo-600" />
            <span>Student Directory</span>
          </Link>
          <button
            type="button"
            onClick={() => showSuccess('Exporting Parents & Guardians Master CSV audit ledger...')}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer shadow-2xs"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Compact Course & Batch Filter Bar */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center gap-2.5">
        <select
          value={selectedCourseId}
          onChange={(e) => {
            setSelectedCourseId(e.target.value);
            setSelectedBatchId('ALL');
          }}
          className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none cursor-pointer"
        >
          <option value="ALL">All Courses</option>
          {([] as any[]).map((c: any) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          value={selectedBatchId}
          onChange={(e) => setSelectedBatchId(e.target.value)}
          className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none cursor-pointer"
        >
          <option value="ALL">All Batches</option>
          {availableBatches.map((b: any) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
      </div>

      {/* ========================================================================= */}
      {/* 1. RESPONSIVE COURSE SELECTION CARDS                                       */}
      {/* ========================================================================= */}
      <div className="hidden space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <BookMarked className="w-4 h-4 text-[#0052CC]" />
            <span>Filter Parents by Enrolled Course</span>
          </span>
          <span className="text-[11px] text-slate-500 font-medium">
            Showing parents whose children are enrolled in selected course
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {/* Card: All Courses */}
          <button
            type="button"
            onClick={() => {
              setSelectedCourseId('ALL');
              setSelectedBatchId('ALL');
              showSuccess('Showing parents across all courses');
            }}
            className={`text-left p-3 rounded-2xl border transition duration-200 flex flex-col justify-between cursor-pointer ${selectedCourseId === 'ALL'
                ? 'bg-blue-50/80 border-[#0052CC] ring-2 ring-[#0052CC]/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
              }`}
          >
            <div className="flex items-center justify-between gap-1 mb-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-100 text-[#0052CC]">
                ALL TRACKS
              </span>
              {selectedCourseId === 'ALL' && (
                <span className="w-4 h-4 rounded-full bg-[#0052CC] text-white flex items-center justify-center shrink-0">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
              )}
            </div>
            <strong className="text-xs font-black text-[#0B2447] truncate block">
              All Courses
            </strong>
            <span className="text-[10px] text-slate-400 mt-1 block">
              {parents.length} Total Parents
            </span>
          </button>

          {/* Individual Course Cards */}
          {filteredCourses.map((c) => {
            const isSelected = selectedCourseId === c.id;
            const parentCount = parents.filter((p) =>
              (p.linkedStudents || []).some((s) => s.courseId === c.id || (s.programName || '').toLowerCase().includes((c.name || '').toLowerCase()))
            ).length;

            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedCourseId(c.id);
                  setSelectedBatchId('ALL'); // Reset batch when course changes
                  showSuccess(`Filtered parents by Course: ${c.name}`);
                }}
                className={`text-left p-3 rounded-2xl border transition duration-200 flex flex-col justify-between cursor-pointer ${isSelected
                    ? 'bg-blue-50/80 border-[#0052CC] ring-2 ring-[#0052CC]/20 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                  }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span
                    className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${isSelected ? 'bg-[#0052CC] text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                  >
                    {c.code}
                  </span>
                  {isSelected && (
                    <span className="w-4 h-4 rounded-full bg-[#0052CC] text-white flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>
                <strong className="text-xs font-black text-[#0B2447] line-clamp-1 block" title={c.name}>
                  {c.name}
                </strong>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  {parentCount} Registered Parents
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. RESPONSIVE BATCH / COHORT SELECTION CARDS                               */}
      {/* ========================================================================= */}
      <div className="hidden space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <Users className="w-4 h-4 text-emerald-600" />
            <span>
              Filter Parents by Cohort / Batch ({availableBatches.length} Available)
            </span>
          </span>
          <span className="text-[11px] text-slate-500 font-medium">
            Inspect families belonging to a specific teaching batch
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Card: All Batches */}
          <button
            type="button"
            onClick={() => {
              setSelectedBatchId('ALL');
              showSuccess('Viewing all batches');
            }}
            className={`text-left p-3 rounded-2xl border transition duration-200 flex flex-col justify-between cursor-pointer ${selectedBatchId === 'ALL'
                ? 'bg-emerald-50/80 border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
              }`}
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                ALL BATCHES
              </span>
              {selectedBatchId === 'ALL' && (
                <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
              )}
            </div>
            <strong className="text-xs font-black text-emerald-950 truncate block mt-1">
              Every Cohort
            </strong>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Full cross-cohort roster
            </span>
          </button>

          {/* Individual Batch Cards */}
          {availableBatches.map((b) => {
            const isSelected = selectedBatchId === b.id;
            const parentCount = parents.filter((p) =>
              (p.linkedStudents || []).some((s) => s.batchId === b.id)
            ).length;

            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSelectedBatchId(b.id);
                  showSuccess(`Viewing parents in Batch: ${b.name}`);
                }}
                className={`text-left p-3 rounded-2xl border transition duration-200 flex flex-col justify-between cursor-pointer ${isSelected
                    ? 'bg-emerald-50/80 border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                  }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider truncate">
                      {b.studentCount} Students
                    </span>
                  </div>
                  {isSelected && (
                    <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>

                <strong className="text-xs font-black text-[#0B2447] truncate block" title={b.name}>
                  {b.name}
                </strong>

                <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1.5 pt-1 border-t border-slate-100">
                  <span className="truncate max-w-[130px] font-medium text-slate-700">
                    {b.facultyName || 'Mme. Claire Fontaine'}
                  </span>
                  <span className="font-bold text-emerald-700">
                    {parentCount} Parents
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. KPI CARDS METRIC SUMMARY                                               */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div
          onClick={() => setActiveTab('ALL')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${activeTab === 'ALL'
              ? 'bg-blue-50/60 border-[#0052CC] ring-2 ring-[#0052CC]/20 shadow-xs'
              : 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'
            }`}
        >
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-slate-700">Total Parents</span>
            <HeartHandshake className="w-4 h-4 text-[#0052CC]" />
          </div>
          <p className="text-2xl font-black text-[#0B2447]">{totalParents}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Verified guardian profiles</p>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-indigo-700">Students Covered</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-[#0B2447]">{totalChildrenCovered}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Active linked learners</p>
        </div>

        <div
          onClick={() => setActiveTab('MULTI_CHILD')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${activeTab === 'MULTI_CHILD'
              ? 'bg-purple-50/60 border-purple-600 ring-2 ring-purple-600/20 shadow-xs'
              : 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'
            }`}
        >
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-purple-700">Multi-Child Families</span>
            <Sparkles className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-black text-purple-950">{multiChildParents}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Parents with 2+ children</p>
        </div>

        <div
          onClick={() => setActiveTab('NEEDS_ATTENTION')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${activeTab === 'NEEDS_ATTENTION'
              ? 'bg-rose-50/60 border-rose-600 ring-2 ring-rose-600/20 shadow-xs'
              : 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'
            }`}
        >
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-rose-700">Action Required</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-black text-rose-950">{attentionParentsCount}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Low attendance or fees due</p>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. SEARCH & FILTER TOOLBAR                                                */}
      {/* ========================================================================= */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by parent name, mobile, email, student ID, child name or batch..."
            className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0052CC]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Relationship Filter */}
          <select
            value={relationshipFilter}
            onChange={(e) => setRelationshipFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl px-3 py-2 outline-none cursor-pointer"
          >
            <option value="ALL">All Relationships</option>
            <option value="FATHER">Father</option>
            <option value="MOTHER">Mother</option>
            <option value="GUARDIAN">Legal Guardian</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl px-3 py-2 outline-none cursor-pointer"
          >
            <option value="ALL">All Account Status</option>
            <option value="ACTIVE">Active Accounts</option>
            <option value="INACTIVE">Suspended</option>
          </select>
        </div>
      </div>

      {/* View Filter Pill Badges */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('ALL')}
          className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'ALL'
              ? 'bg-[#0B2447] text-white shadow-2xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
        >
          <span>All Filtered Parents ({filteredParents.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('MULTI_CHILD')}
          className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'MULTI_CHILD'
              ? 'bg-purple-700 text-white shadow-2xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Multi-Child Families ({multiChildParents})</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 5. PARENTS CARDS GRID (WITH BATCH & COURSE METADATA)                      */}
      {/* ========================================================================= */}
      {/* Clean Table View */}
      {filteredParents.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-3 border-b border-slate-100 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              placeholder="Search parent name, email, mobile, or student..."
              className="w-full text-xs text-slate-800 placeholder-slate-400 outline-none bg-transparent"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[750px]">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase text-[11px] font-bold tracking-wider">
                  <th className="py-3.5 px-4">Parent / Guardian</th>
                  <th className="py-3.5 px-4">Mobile</th>
                  <th className="py-3.5 px-4">Linked Student</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredParents.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((parent) => {
                  const pName = (parent.name || `${(parent as any).firstName || ''} ${(parent as any).lastName || ''}`.trim() || parent.email || 'Parent').replace(/^Parent of\s+/i, '');
                  const child = (parent.linkedStudents || [])[0];
                  return (
                    <tr key={parent.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#0B2447] text-white flex items-center justify-center font-bold text-xs shrink-0">
                            {pName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-[#0B2447] truncate">{pName}</p>
                            <p className="text-[11px] text-slate-500 truncate">{parent.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700 whitespace-nowrap">
                        {parent.mobile || (parent as any).phone || '—'}
                      </td>
                      <td className="py-3 px-4">
                        {child ? (
                          <div>
                            <p className="font-bold text-slate-800">{child.studentName || (child as { name?: string }).name || 'Student'}</p>
                            <p className="text-[10px] text-slate-500 font-mono">{child.studentId}</p>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-2">
                          <StatusToggleSwitch
                            checked={parent.status === 'ACTIVE'}
                            onChange={() => handleToggleParentStatus(parent.id, parent.status)}
                            activeLabel="Active"
                            inactiveLabel="Inactive"
                            showLabels={false}
                          />
                          <StatusBadge status={parent.status} />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setInspectParent(parent)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                          >
                            View
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredParents.length > pageSize && (
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing {(currentPage - 1) * pageSize + 1} to {Math.min(currentPage * pageSize, filteredParents.length)} of {filteredParents.length} entries
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
                >
                  Prev
                </button>
                <span className="px-2 font-bold text-[#0B2447]">
                  Page {currentPage} of {Math.ceil(filteredParents.length / pageSize)}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= Math.ceil(filteredParents.length / pageSize)}
                  onClick={() => setCurrentPage((p) => p + 1)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="hidden grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredParents.map((parent) => {
          const hasNotice = (parent.linkedStudents || []).some(
            (s) => s.attendancePercentage < 75 || (s.feePendingAmount || 0) > 0
          );

          return (
            <div
              key={parent.id}
              className={`p-5 bg-white rounded-2xl border transition-all flex flex-col justify-between space-y-4 hover:shadow-md ${hasNotice ? 'border-amber-300 shadow-2xs' : 'border-slate-200/90 shadow-2xs'
                }`}
            >
              <div className="space-y-3">
                {/* Top Row: Parent Name & Relationship Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-2xs">
                      {(parent.name || `${(parent as any).firstName || ''} ${(parent as any).lastName || ''}`.trim() || parent.email || 'P')
                        .split(' ')
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join('')}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-[#0B2447] leading-snug truncate">
                        {(parent.name || `${(parent as any).firstName || ''} ${(parent as any).lastName || ''}`.trim() || parent.email || 'Parent').replace(/^Parent of\s+/i, '')}
                      </h3>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-[10px] px-2 py-0.2 rounded font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {parent.relationship}
                        </span>
                        {(parent.linkedStudents || []).length > 1 && (
                          <span className="text-[10px] px-2 py-0.2 rounded font-extrabold bg-purple-50 text-purple-700 border border-purple-200">
                            {(parent.linkedStudents || []).length} Children
                          </span>
                        )}
                        {hasNotice && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
                            Attention
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <StatusToggleSwitch
                      checked={parent.status === 'ACTIVE'}
                      onChange={() => handleToggleParentStatus(parent.id, parent.status)}
                      activeLabel="Active"
                      inactiveLabel="Inactive"
                      showLabels={false}
                    />
                    <StatusBadge status={parent.status} />
                  </div>
                </div>

                {/* Contact Info Box */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                  <p className="flex items-center gap-1.5 font-bold text-slate-800">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{parent.mobile || (parent as any).phone || '—'}</span>
                  </p>
                  <p className="flex items-center gap-1.5 text-slate-500 truncate">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{parent.email}</span>
                  </p>
                </div>

                {/* Linked Students List with Course & Batch Cards */}
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Linked Student{(parent.linkedStudents || []).length > 1 ? 's' : ''} ({(parent.linkedStudents || []).length})
                  </p>
                  <div className="space-y-2">
                    {(parent.linkedStudents || []).map((child) => (
                      <div
                        key={child.studentId}
                        className="p-3 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-1.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-black text-[#0B2447] truncate">{child.studentName}</p>
                            <p className="text-[10px] text-slate-500 font-mono truncate">
                              ID: {child.studentId}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span
                              className={`text-[10px] font-bold block ${child.attendancePercentage >= 85
                                  ? 'text-emerald-700'
                                  : child.attendancePercentage >= 75
                                    ? 'text-amber-700'
                                    : 'text-rose-600 font-black'
                                }`}
                            >
                              {child.attendancePercentage}% Att.
                            </span>
                            {child.feePendingAmount ? (
                              <span className="text-[9px] font-bold text-rose-600 block">
                                ₹{child.feePendingAmount} Due
                              </span>
                            ) : (
                              <span className="text-[9px] font-bold text-emerald-600 block">
                                Fees Clear
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Enrolled Course & Batch Details Badge */}
                        <div className="pt-1.5 border-t border-blue-100 flex items-center justify-between text-[11px] gap-2">
                          <div className="flex items-center gap-1 min-w-0 text-[#0052CC]">
                            <BookOpen className="w-3 h-3 shrink-0" />
                            <span className="truncate font-semibold">{child.programName}</span>
                          </div>
                          {child.batchName && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100/80 text-emerald-800 shrink-0 truncate max-w-[140px]">
                              {child.batchName}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInspectParent(parent)}
                  className="flex-1 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer text-center flex items-center justify-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Ledger</span>
                </button>
                <button
                  type="button"
                  onClick={() => showSuccess(`Direct notification sent to ${parent.name} (${parent.mobile})`)}
                  className="flex-1 py-1.5 bg-[#0052CC] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition cursor-pointer text-center flex items-center justify-center gap-1 shadow-2xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Notify</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filteredParents.length === 0 && (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 space-y-3">
          <HeartHandshake className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-base font-black text-slate-800">No parents matched your criteria</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try adjusting your course card, batch card, search query or college filter.
          </p>
        </div>
      )}

      {/* ─── Parent Quick Profile Details Slide-Over Drawer ─── */}
      {inspectParent && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto animate-in slide-in-from-right duration-300">
            <div>
              {/* Header */}
              <div className="p-5 border-b border-slate-200 bg-gradient-to-r from-slate-900 via-indigo-950 to-[#0B2447] text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center font-black text-sm border border-white/20">
                    {inspectParent.name
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white leading-tight">{inspectParent.name}</h3>
                    <p className="text-xs text-indigo-200 mt-0.5">
                      {inspectParent.relationship} • {inspectParent.mobile}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectParent(null)}
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-5 text-xs text-slate-700">
                {/* Personal & Contact Details */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-wider">
                    Parent / Guardian Master Record
                  </h4>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Legal Full Name:</span>
                      <strong className="text-slate-900">{inspectParent.name}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Relationship:</span>
                      <strong className="text-[#0052CC] font-bold">{inspectParent.relationship}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Registered Mobile:</span>
                      <strong className="text-slate-900 font-mono">{inspectParent.mobile}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Email Address:</span>
                      <strong className="text-slate-900">{inspectParent.email}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Portal Credentials:</span>
                      <span className="font-bold text-emerald-700">Delivered & Active</span>
                    </div>
                  </div>
                </div>

                {/* Linked Children Roster with Course & Batch info */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-wider">
                    Linked Children & Academic Cohorts ({inspectParent.linkedStudents.length})
                  </h4>
                  <div className="space-y-3">
                    {inspectParent.linkedStudents.map((child) => (
                      <div
                        key={child.studentId}
                        className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-2"
                      >
                        <div className="flex justify-between items-center">
                          <div>
                            <h5 className="font-black text-indigo-950 text-sm">{child.studentName || (child as any).name || 'Student'}</h5>
                            <p className="text-[10px] text-slate-500 font-mono">{child.studentId}{(child as any).email ? ` • ${(child as any).email}` : ''}</p>
                          </div>
                          <span
                            className={`text-xs font-black px-2.5 py-0.5 rounded-full ${child.attendancePercentage >= 85
                                ? 'bg-emerald-100 text-emerald-800'
                                : child.attendancePercentage >= 75
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                          >
                            {child.attendancePercentage}% Attendance
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-600 pt-2 border-t border-indigo-200/60 space-y-1">
                          <p className="flex justify-between">
                            <span className="text-slate-500">Course Track:</span>
                            <strong className="text-slate-800">{child.programName}</strong>
                          </p>
                          {child.batchName && (
                            <p className="flex justify-between">
                              <span className="text-slate-500">Assigned Cohort:</span>
                              <strong className="text-emerald-800">{child.batchName}</strong>
                            </p>
                          )}
                          <p className="flex justify-between">
                            <span className="text-slate-500">College / Center:</span>
                            <span className="text-slate-700 font-medium">{child.collegeName}</span>
                          </p>
                          <p className="flex justify-between">
                            <span className="text-slate-500">Fee Status:</span>
                            {child.feePendingAmount ? (
                              <strong className="text-rose-600 font-bold">
                                ₹{child.feePendingAmount} Due
                              </strong>
                            ) : (
                              <strong className={(child as any).paidAmount > 0 ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                                {(child as any).paidAmount > 0 ? 'Paid in Full' : 'Not Paid'}
                              </strong>
                            )}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Audit & Compliance Safeguard */}
                <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                    <span>Parent Communication & Audit Safeguard</span>
                  </div>
                  <p className="text-[11px] text-blue-800 leading-relaxed">
                    Automated SMS alerts for student attendance shortfall, quarterly academic reports, and fee reminders are transmitted to <strong>{inspectParent.mobile}</strong>.
                  </p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setInspectParent(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs cursor-pointer transition"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  showSuccess(`Official academic notice dispatched to ${inspectParent.name}.`);
                  setInspectParent(null);
                }}
                className="px-4 py-2 bg-[#0052CC] hover:bg-blue-700 text-white font-bold rounded-xl text-xs cursor-pointer transition shadow-xs"
              >
                Send Direct Notice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Parent Drawer */}
      <AddUserDrawer
        isOpen={isAddParentOpen}
        onClose={() => setIsAddParentOpen(false)}
        onUserCreated={handleParentCreated}
        initialRoleId="role-parent"
      />
    </div>
  );
}
