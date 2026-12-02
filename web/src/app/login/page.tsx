
"use client";

import React, { Suspense, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  ShieldCheck, 
  Lock, 
  User, 
  ArrowRight, 
  Eye, 
  EyeOff, 
  CheckCircle2, 
  AlertCircle, 
  ChevronDown, 
  Check, 
  Sparkles, 
  GraduationCap, 
  Users, 
  BookOpen, 
  Building2, 
  School, 
  Coins, 
  Briefcase, 
  Zap, 
  KeyRound
} from 'lucide-react';
import { authApi } from '@/lib/api';

interface TestingCredential {
  id: string;
  category: 'ADMIN' | 'ACADEMIC' | 'LEARNER';
  categoryLabel: string;
  name: string;
  roleBadge: string;
  desc: string;
  email: string;
  defaultPwd: string;
  portal: string;
  icon: any;
  colorClass: string;
  badgeBg: string;
}

const platformRoles: TestingCredential[] = [
  // ── ADMIN & GOVERNANCE ──
  {
    id: 'SUPER_ADMIN',
    category: 'ADMIN',
    categoryLabel: 'Central Governance',
    name: 'Super Administrator',
    roleBadge: 'System Authority',
    desc: 'Institutional security, campus governance & multi-portal approvals',
    email: 'admin@isml.edu',
    defaultPwd: 'SuperAdmin@2026!',
    portal: '/super-admin/dashboard',
    icon: ShieldCheck,
    colorClass: 'text-indigo-600 bg-indigo-50 border-indigo-200 hover:border-indigo-400',
    badgeBg: 'bg-indigo-100 text-indigo-800',
  },
  {
    id: 'COLLEGE_ADMIN',
    category: 'ADMIN',
    categoryLabel: 'Campus Operations',
    name: 'College Administrator',
    roleBadge: 'The American College',
    desc: 'Campus batches, student seat quotas & fee reconciliation',
    email: 'collegeadmin@loyola.isml.edu',
    defaultPwd: 'College@2026!',
    portal: '/college-admin/dashboard',
    icon: Building2,
    colorClass: 'text-blue-600 bg-blue-50 border-blue-200 hover:border-blue-400',
    badgeBg: 'bg-blue-100 text-blue-800',
  },
  {
    id: 'SCHOOL_ADMIN',
    category: 'ADMIN',
    categoryLabel: 'Campus Operations',
    name: 'School Principal / Admin',
    roleBadge: 'K-12 Partner School',
    desc: 'School timetables, curriculum period limits & batch tracking',
    email: 'principal@dps.isml.edu',
    defaultPwd: 'School@2026!',
    portal: '/school-admin/dashboard',
    icon: School,
    colorClass: 'text-teal-600 bg-teal-50 border-teal-200 hover:border-teal-400',
    badgeBg: 'bg-teal-100 text-teal-800',
  },
  {
    id: 'FINANCE_MANAGER',
    category: 'ADMIN',
    categoryLabel: 'Institutional Finance',
    name: 'Finance Manager',
    roleBadge: 'Fee Structures & Ledgers',
    desc: 'Tuition fees, batch payment plans, vouchers & bank reconciliation',
    email: 'finance@isml.edu',
    defaultPwd: 'Finance@2026!',
    portal: '/finance-manager/dashboard',
    icon: Coins,
    colorClass: 'text-emerald-600 bg-emerald-50 border-emerald-200 hover:border-emerald-400',
    badgeBg: 'bg-emerald-100 text-emerald-800',
  },
  {
    id: 'SALES_MANAGER',
    category: 'ADMIN',
    categoryLabel: 'Admissions & Growth',
    name: 'Sales & Admissions Lead',
    roleBadge: 'Admissions Desk',
    desc: 'Institutional MoUs, student onboarding pipelines & intake targets',
    email: 'sales@isml.edu',
    defaultPwd: 'Sales@2026!',
    portal: '/sales-manager/dashboard',
    icon: Briefcase,
    colorClass: 'text-rose-600 bg-rose-50 border-rose-200 hover:border-rose-400',
    badgeBg: 'bg-rose-100 text-rose-800',
  },

  // ── ACADEMIC & TEACHING ──
  {
    id: 'ACADEMIC_MANAGER',
    category: 'ACADEMIC',
    categoryLabel: 'Academic Leadership',
    name: 'Academic Manager',
    roleBadge: 'Curriculum & Faculty Hub',
    desc: 'CEFR / JLPT syllabus matrices, timetable conflict resolver & class schedules',
    email: 'academics@isml.edu',
    defaultPwd: 'Academic@2026!',
    portal: '/academic-manager/dashboard',
    icon: BookOpen,
    colorClass: 'text-sky-600 bg-sky-50 border-sky-200 hover:border-sky-400',
    badgeBg: 'bg-sky-100 text-sky-800',
  },
  {
    id: 'TUTOR',
    category: 'ACADEMIC',
    categoryLabel: 'Teaching Faculty',
    name: 'Faculty / Tutor (Master Trainer)',
    roleBadge: 'Live Webinars & Viva Lead',
    desc: 'Joy JK — Conducts interactive Google Meet classes, vivas & homework review',
    email: 'joyjk348@gmail.com',
    defaultPwd: 'Tutor@2026!',
    portal: '/tutor/dashboard',
    icon: Users,
    colorClass: 'text-amber-600 bg-amber-50 border-amber-200 hover:border-amber-400',
    badgeBg: 'bg-amber-100 text-amber-800',
  },

  // ── LEARNERS & PARENTS ──
  {
    id: 'STUDENT',
    category: 'LEARNER',
    categoryLabel: 'Learner Cohort',
    name: 'Student (The American College)',
    roleBadge: 'Muthu Pandian (A1 Track)',
    desc: 'Active live class room, audio drill modules, assignments & doubt forum',
    email: 'student1@americancollege.edu.in',
    defaultPwd: 'Student@2026!',
    portal: '/dashboard',
    icon: GraduationCap,
    colorClass: 'text-cyan-600 bg-cyan-50 border-cyan-200 hover:border-cyan-400',
    badgeBg: 'bg-cyan-100 text-cyan-800',
  },
  {
    id: 'PARENT',
    category: 'LEARNER',
    categoryLabel: 'Parent Oversight',
    name: 'Parent / Guardian',
    roleBadge: 'Parent of Muthu Pandian',
    desc: 'Child daily attendance, fee receipts, tutor comments & live progress cards',
    email: 'parent1@americancollege.edu.in',
    defaultPwd: 'Parent@2026!',
    portal: '/parent/dashboard',
    icon: Users,
    colorClass: 'text-purple-600 bg-purple-50 border-purple-200 hover:border-purple-400',
    badgeBg: 'bg-purple-100 text-purple-800',
  },
];

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  React.useEffect(() => {
    const queryEmail = searchParams.get('email');
    const queryRole = searchParams.get('role');
    if (queryEmail) {
      setStudentId(queryEmail);
      if (queryRole) {
        setSelectedRole(queryRole);
      }
    }
  }, [searchParams, router]);

  const handleQuickOneClickLogin = (role: TestingCredential) => {
    setSelectedRole(role.id);
    setStudentId(role.email);
    setPassword(role.defaultPwd);
    setErrorMessage(null);
    setSuccessMessage(`1-Click Verification: Authenticating as ${role.name}...`);
    setLoading(true);

    setTimeout(() => {
      // 1. Direct login execution based on role
      if (role.id === 'STUDENT') {
        const amerStudent = {
          id: 'AMER-COL-STD-23',
          studentId: 'AMER-COL-STD-23',
          rollNo: 'AMER-COL-STD-23',
          name: 'Muthu Pandian',
          email: role.email,
          role: 'STUDENT',
          campusId: '521323cd-00da-49a6-98ed-6b7918d181b4',
          tenantId: '521323cd-00da-49a6-98ed-6b7918d181b4',
          campusName: 'The American College',
          tenantName: 'The American College',
          tenantCode: 'AMER-COL',
          courseName: 'French A1 Intensive Certification Program',
          enrolledCourse: 'French A1 Intensive Certification Program',
          batchName: 'Morning Batch (BAT-SAMPLE-MRNG)',
          batchCode: 'BAT-SAMPLE-MRNG',
          portalRoute: '/dashboard',
        };
        localStorage.setItem('isml_token', 'local_amer_student_token_2026');
        localStorage.setItem('isml_user', JSON.stringify(amerStudent));
        router.push(role.portal);
        return;
      }

      if (role.id === 'PARENT') {
        const parentUser = {
          id: 'usr-parent-001',
          name: 'Dr. S. Sundararajan (Parent of Muthu Pandian)',
          email: role.email,
          role: 'PARENT',
          studentName: 'Muthu Pandian',
          studentRollNo: 'AMER-COL-STD-23',
          portalRoute: '/parent/dashboard',
        };
        localStorage.setItem('isml_token', 'local_parent_token_2026');
        localStorage.setItem('isml_user', JSON.stringify(parentUser));
        router.push(role.portal);
        return;
      }

      if (role.id === 'TUTOR') {
        const tutorUser = {
          id: 'fac-201834',
          name: 'Joy JK (Master Trainer)',
          email: role.email,
          role: 'TUTOR',
          designation: 'Senior Language Specialist & Oral Evaluator',
          primaryLanguage: 'French',
          portalRoute: '/tutor/dashboard',
        };
        localStorage.setItem('isml_token', 'local_tutor_token_2026');
        localStorage.setItem('isml_user', JSON.stringify(tutorUser));
        router.push(role.portal);
        return;
      }

      // Default Admin Roles (Super Admin, Academic Manager, Finance Manager, Sales Manager, College Admin, School Admin)
      const adminUser = {
        id: `usr-${role.id.toLowerCase()}`,
        name: role.name,
        email: role.email,
        role: role.id,
        portalRoute: role.portal,
      };
      localStorage.setItem('isml_token', `local_token_${role.id}`);
      localStorage.setItem('isml_user', JSON.stringify(adminUser));
      localStorage.setItem('isml_admin_user', JSON.stringify(adminUser));
      router.push(role.portal);
    }, 400);
  };

  const handleRoleSelect = (role: typeof platformRoles[0]) => {
    setSelectedRole(role.id);
    setStudentId(role.email);
    setPassword(role.defaultPwd);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      // 1. First priority: Check credentials against database / registered roles
      const verifyRes = await fetch(
        `/api/portals/change-password?email=${encodeURIComponent(studentId.trim())}&verifyPassword=${encodeURIComponent(password)}`
      );
      if (verifyRes.ok) {
        const verifyJson = await verifyRes.json();
        if (verifyJson.user) {
          // If the account exists in database, password MUST be strictly valid!
          if (!verifyJson.isValid) {
            throw new Error('Invalid email or password. Please try again.');
          }

          // Password matched! Proceed to login.
          const matchedRole = platformRoles.find(
            (r) => r.email.toLowerCase() === studentId.trim().toLowerCase()
          );

          if (verifyJson.user?.role === 'STUDENT' || studentId.toLowerCase().includes('student') || verifyJson.user?.studentId) {
            // Check realDbStudents for precise student details
            let studentName = verifyJson.user?.name || 'Muthu Pandian';
            let studentRollNo = verifyJson.user?.studentId || 'AMER-COL-STD-23';
            let studentCourse = 'French A1 Intensive Certification Program';
            let studentBatch = 'Morning Batch';
            let studentBatchCode = 'BAT-SAMPLE-MRNG';
            let collegeName = 'The American College';

            try {
              const stRes = await fetch(`/api/portals/students?collegeId=ALL`);
              if (stRes.ok) {
                const stData = await stRes.json();
                if (stData.data && Array.isArray(stData.data)) {
                  const match = stData.data.find(
                    (s: any) =>
                      s.email?.toLowerCase() === studentId.trim().toLowerCase() ||
                      s.studentId?.toLowerCase() === studentRollNo.toLowerCase()
                  );
                  if (match) {
                    studentName = match.name || studentName;
                    studentRollNo = match.studentId || match.rollNo || studentRollNo;
                    studentCourse = match.enrolledCourseName || match.courseName || studentCourse;
                    studentBatch = match.batchName || studentBatch;
                    studentBatchCode = match.batchCode || studentBatchCode;
                    collegeName = match.collegeName || match.tenantName || collegeName;
                  }
                }
              }
            } catch {}

            const amerStudent = {
              id: `std-${studentRollNo}`,
              studentId: studentRollNo,
              rollNo: studentRollNo,
              name: studentName,
              email: studentId.trim().toLowerCase(),
              role: 'STUDENT',
              campusId: '521323cd-00da-49a6-98ed-6b7918d181b4',
              tenantId: '521323cd-00da-49a6-98ed-6b7918d181b4',
              campusName: collegeName,
              tenantName: collegeName,
              tenantCode: 'AMER-COL',
              courseName: studentCourse,
              enrolledCourse: studentCourse,
              batchName: studentBatch,
              batchCode: studentBatchCode,
              portalRoute: '/dashboard',
            };
            localStorage.setItem('isml_token', `local_token_${studentRollNo}`);
            localStorage.setItem('isml_user', JSON.stringify(amerStudent));
            setSuccessMessage(`Verified! Welcome ${studentName}. Redirecting to Student Portal...`);
            setTimeout(() => router.push('/dashboard'), 400);
            return;
          }

          if (verifyJson.user?.role === 'PARENT' || studentId.toLowerCase().includes('parent')) {
            const parentUser = {
              id: 'amer-p-1',
              name: 'Dr. S. Sundararajan (Parent of Muthu Pandian)',
              email: studentId.trim().toLowerCase(),
              role: 'PARENT',
              studentId: 'AMER-COL-STD-23',
              studentName: 'Muthu Pandian',
              institutionName: 'The American College',
              portalRoute: '/parent/dashboard',
            };
            localStorage.setItem('isml_token', 'local_parent_token_2026');
            localStorage.setItem('isml_user', JSON.stringify(parentUser));
            setSuccessMessage('Verified! Welcome Dr. S. Sundararajan. Redirecting to Parent Portal...');
            setTimeout(() => router.push('/parent/dashboard'), 400);
            return;
          }

          if (verifyJson.user?.role === 'TUTOR' || studentId.toLowerCase() === 'joyjk348@gmail.com') {
            const tutorUser = {
              id: 'fac-201834',
              name: 'Joy JK',
              email: studentId.trim().toLowerCase(),
              role: 'TUTOR',
              designation: 'Foreign Language Faculty & Master Trainer',
              portalRoute: '/tutor/dashboard',
            };
            localStorage.setItem('isml_token', 'local_joy_tutor_token_2026');
            localStorage.setItem('isml_user', JSON.stringify(tutorUser));
            setSuccessMessage('Verified! Welcome Master Trainer Joy JK. Redirecting to Tutor Portal...');
            setTimeout(() => router.push('/tutor/dashboard'), 400);
            return;
          }

          const targetPortal = matchedRole?.portal || '/super-admin/dashboard';
          const adminUser = {
            id: `usr-${verifyJson.user?.role?.toLowerCase() || 'admin'}`,
            name: verifyJson.user?.name || matchedRole?.name || 'Administrator',
            email: studentId.trim().toLowerCase(),
            role: verifyJson.user?.role || matchedRole?.id || 'SUPER_ADMIN',
            portalRoute: targetPortal,
          };
          localStorage.setItem('isml_token', `token_${Date.now()}`);
          localStorage.setItem('isml_user', JSON.stringify(adminUser));
          localStorage.setItem('isml_admin_user', JSON.stringify(adminUser));
          setSuccessMessage(`Verified! Redirecting to ${adminUser.name} Portal...`);
          setTimeout(() => router.push(targetPortal), 400);
          return;
        }
      }

      // 2. Direct Local Backend Auth Login via Next.js API proxy for all DB-created users
      const directAuthRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: studentId.trim(), password }),
      }).catch(() => null);
      if (directAuthRes && directAuthRes.ok) {
        const authJson = await directAuthRes.json().catch(() => null);
        if (authJson?.accessToken && authJson?.user) {
          const u = authJson.user;
          localStorage.setItem('isml_token', authJson.accessToken);
          localStorage.setItem('isml_user', JSON.stringify(u));
          if (u.role === 'STUDENT' || u.role === 'PARENT' || u.role === 'TUTOR') {
            localStorage.removeItem('isml_admin_user');
          }
          const role = (u.role || 'TUTOR').toUpperCase();
          if (role.includes('SUPER')) router.push('/super-admin/dashboard');
          else if (role.includes('ACADEMIC')) router.push('/academic-manager/dashboard');
          else if (role.includes('FINANCE')) router.push('/finance-manager/dashboard');
          else if (role.includes('SALES')) router.push('/sales-manager/dashboard');
          else if (role.includes('SCHOOL')) router.push('/school-admin/dashboard');
          else if (role.includes('COLLEGE')) router.push('/college-admin/dashboard');
          else if (role.includes('STUDENT')) router.push('/dashboard');
          else if (role.includes('PARENT')) router.push('/parent/dashboard');
          else router.push('/tutor/dashboard');
          return;
        }
      }

      // 3. Fallback: Call authApi.login
      let result: any = null;
      try {
        result = await authApi.login(studentId, password, selectedRole || undefined);
      } catch (fetchErr) {
        // Backend API unreachable or not found
      }

      const authUser = result?.user || result?.data?.user;
      const accessToken = result?.accessToken || result?.data?.accessToken;

      if (authUser && accessToken) {
        setSuccessMessage(`Welcome back, ${authUser.name}! Redirecting...`);
        
        if (typeof window !== 'undefined') {
          localStorage.setItem('isml_token', accessToken);
          localStorage.setItem('isml_user', JSON.stringify(authUser));
          if (authUser.role === 'COLLEGE_ADMIN' || authUser.role === 'SCHOOL_ADMIN') {
            localStorage.setItem('isml_admin_user', JSON.stringify(authUser));
          } else {
            localStorage.removeItem('isml_admin_user');
          }
        }

        setTimeout(() => {
          router.push(authUser.portalRoute || '/dashboard');
        }, 500);
        return;
      }

      // If user did not match database verification and backend login was not successful, throw error:
      throw new Error('Invalid email or password. Please try again.');

    } catch (err: any) {
      let friendlyMsg = err.message || 'Invalid email or password. Please try again.';
      if (
        friendlyMsg.includes('Cannot POST') ||
        friendlyMsg.includes('Failed to fetch') ||
        friendlyMsg.includes('NetworkError') ||
        friendlyMsg.includes('HttpException')
      ) {
        friendlyMsg = 'Invalid email or password. Please try again.';
      }
      setErrorMessage(friendlyMsg);
      setLoading(false);
    }
  };

  const currentRoleObj = platformRoles.find((r) => r.id === selectedRole) || null;

  return (
    <div 
      className="min-h-screen w-full bg-[#F4F6F9] text-slate-800 flex flex-col justify-between items-center px-4 py-8 relative overflow-x-hidden font-sans"
    >
      {/* Soft Ambient Background Elements */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[600px] h-[600px] rounded-full bg-blue-100/70 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-[600px] h-[600px] rounded-full bg-indigo-100/60 blur-3xl" />
      </div>

      {/* Top Header Minimal Badge */}
      <header className="relative z-10 pt-2 shrink-0">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-slate-200/80 text-xs font-semibold text-blue-700 shadow-xs">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <span>ISML College & School Multi-Portal SSO</span>
        </div>
      </header>

      {/* Main Two-Column Layout (Form on Left / Top, Testing Credentials Matrix on Right / Below) */}
      <main className="relative z-10 w-full max-w-6xl my-auto py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Left Column: Traditional Auth Form (5 Cols) */}
          <div className="lg:col-span-5 bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-xl space-y-5">
            {/* Brand Header */}
            <div className="text-center space-y-1.5">
              <div className="relative w-14 h-14 mx-auto mb-2 drop-shadow-xs">
                <Image src="/logo.png" alt="ISML Logo" fill className="object-contain" priority />
              </div>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">Sign In to Your Account</h2>
              <p className="text-xs text-slate-500 font-medium">
                Enter your credentials or choose a test account on the right
              </p>
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 text-xs text-rose-700 animate-in fade-in">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <div className="flex-1 font-medium">{errorMessage}</div>
              </div>
            )}

            {/* Success Banner */}
            {successMessage && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-2.5 text-xs text-emerald-800 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="flex-1 font-medium">{successMessage}</div>
              </div>
            )}

            {/* Active Selected Role Card Pill */}
            <div className="p-3 bg-gradient-to-r from-blue-50/80 to-indigo-50/80 border border-blue-200/80 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white border border-blue-200 text-blue-700 flex items-center justify-center text-sm font-black shadow-xs shrink-0">
                  {React.createElement(currentRoleObj ? currentRoleObj.icon : ShieldCheck, { className: 'w-4 h-4 text-blue-600' })}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-slate-900">{currentRoleObj ? currentRoleObj.name : 'Common Portal Sign In'}</span>
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${currentRoleObj ? currentRoleObj.badgeBg : 'bg-blue-100 text-blue-800'}`}>
                      {currentRoleObj ? currentRoleObj.roleBadge : 'Auto-Detect Role'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 font-mono truncate">{currentRoleObj ? currentRoleObj.portal : 'Redirects to your assigned portal'}</p>
                </div>
              </div>
              <span className="text-[10px] font-bold text-blue-700 bg-white px-2 py-1 rounded-lg border border-blue-200 shadow-2xs shrink-0">
                {currentRoleObj ? 'Active Role' : 'Auto'}
              </span>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Email / Login ID Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Email / Login ID
                </label>
                <div className="relative flex items-center">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                  <input
                    type="text"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    required
                    placeholder="name@isml.edu"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition-all font-medium"
                  />
                </div>
              </div>

              {/* Password Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <span className="text-[10px] text-blue-600 font-mono font-medium">
                    {currentRoleObj ? `Default: ${currentRoleObj.defaultPwd}` : 'Enter your password'}
                  </span>
                </div>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                  <input
                    type={showPwd ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd(!showPwd)}
                    className="absolute right-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="flex items-center justify-between text-xs text-slate-600">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded bg-white border-slate-300 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                  <span className="font-medium">Keep me signed in</span>
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold text-sm shadow-md hover:from-blue-700 hover:to-indigo-700 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? (
                  <span>Authenticating...</span>
                ) : (
                  <>
                    <span>{currentRoleObj ? `Sign In to ${currentRoleObj.name}` : 'Sign In'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {/* Direct Link to Registration */}
              <div className="pt-2 text-center border-t border-slate-100 flex items-center justify-center gap-1.5 text-xs text-slate-500 font-medium">
                <span>New student or institution?</span>
                <Link
                  href="/register"
                  className="font-bold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  Sign Up / Register Here →
                </Link>
              </div>
            </form>
          </div>

          {/* Right Column: ⚡ 1-Click Fast-Access Testing Credentials Matrix (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white/90 backdrop-blur-xl border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-xl">
              
              {/* Testing Credentials Section Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <h3 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                      Testing Credentials (1-Click Instant Login)
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Click any role card below to instantly populate credentials and automatically redirect to that portal.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 self-start sm:self-auto">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    9 Portals Active
                  </span>
                </div>
              </div>

              {/* Credentials Group 1: 🎓 Students & Parents */}
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <GraduationCap className="w-3 h-3 text-cyan-600" />
                    Learner & Parent Portals
                  </span>
                  <span className="text-[10px] font-medium text-slate-400">The American College Cohort</span>
                </div>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {platformRoles.filter((r) => r.category === 'LEARNER').map((role) => (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleQuickOneClickLogin(role)}
                      className="group p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 hover:bg-white hover:border-blue-400 hover:shadow-md transition-all text-left flex flex-col justify-between gap-2 cursor-pointer relative overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${role.colorClass}`}>
                            {React.createElement(role.icon, { className: 'w-4 h-4' })}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                              {role.name}
                            </p>
                            <span className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded ${role.badgeBg}`}>
                              {role.roleBadge}
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          Click to enter →
                        </span>
                      </div>

                      <div className="bg-white/80 border border-slate-100 rounded-xl p-2 space-y-0.5 text-[10px] font-mono">
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="text-slate-400">Email:</span>
                          <span className="font-bold text-slate-800 truncate ml-1">{role.email}</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="text-slate-400">Password:</span>
                          <span className="font-bold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-100">
                            {role.defaultPwd}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Credentials Group 2: 👩‍🏫 Academic & Faculty */}
              <div className="mt-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <BookOpen className="w-3 h-3 text-sky-600" />
                    Academic & Teaching Faculty
                  </span>
                  <span className="text-[10px] font-medium text-slate-400">Curriculum & Live Class Studio</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {platformRoles.filter((r) => r.category === 'ACADEMIC').map((role) => (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleQuickOneClickLogin(role)}
                      className="group p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 hover:bg-white hover:border-amber-400 hover:shadow-md transition-all text-left flex flex-col justify-between gap-2 cursor-pointer relative overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${role.colorClass}`}>
                            {React.createElement(role.icon, { className: 'w-4 h-4' })}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 group-hover:text-amber-600 transition-colors truncate">
                              {role.name}
                            </p>
                            <span className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded ${role.badgeBg}`}>
                              {role.roleBadge}
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-amber-600 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          Click to enter →
                        </span>
                      </div>

                      <div className="bg-white/80 border border-slate-100 rounded-xl p-2 space-y-0.5 text-[10px] font-mono">
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="text-slate-400">Email:</span>
                          <span className="font-bold text-slate-800 truncate ml-1">{role.email}</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="text-slate-400">Password:</span>
                          <span className="font-bold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-100">
                            {role.defaultPwd}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Credentials Group 3: 🏛️ Institutional Administrators */}
              <div className="mt-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Building2 className="w-3 h-3 text-indigo-600" />
                    Institutional Administrators & Finance
                  </span>
                  <span className="text-[10px] font-medium text-slate-400">Executive Master Governance</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {platformRoles.filter((r) => r.category === 'ADMIN').map((role) => (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleQuickOneClickLogin(role)}
                      className="group p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 hover:bg-white hover:border-indigo-400 hover:shadow-md transition-all text-left flex flex-col justify-between gap-2 cursor-pointer relative overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 border ${role.colorClass}`}>
                            {React.createElement(role.icon, { className: 'w-3.5 h-3.5' })}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 group-hover:text-indigo-600 transition-colors truncate">
                              {role.name}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="bg-white/80 border border-slate-100 rounded-xl p-1.5 space-y-0.5 text-[10px] font-mono">
                        <p className="text-[10px] font-bold text-slate-800 truncate">{role.email}</p>
                        <div className="flex items-center justify-between text-slate-500">
                          <span className="text-[9px]">Pwd:</span>
                          <span className="font-bold text-indigo-700 bg-indigo-50 px-1 rounded text-[9px]">
                            {role.defaultPwd}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-bold text-indigo-600 group-hover:translate-x-0.5 transition-transform pt-0.5">
                        <span className="text-[9px] text-slate-400 font-normal truncate">{role.roleBadge}</span>
                        <span>Enter →</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

            </div>
          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 text-center text-[11px] text-slate-500 pt-4">
        © 2026 ISML Education Systems. All rights reserved.
      </footer>
    </div>
  );
}


export default function LoginPage() { return <Suspense fallback={<div className="p-8 text-center text-white">Loading...</div>}><LoginPageContent /></Suspense>; }