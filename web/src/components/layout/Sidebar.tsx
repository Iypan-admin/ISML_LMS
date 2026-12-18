"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Image from 'next/image';
import { getTabToken } from '@/lib/tabSession';
import {
  LayoutDashboard,
  BookOpen,
  Video,
  PlaySquare,
  Headphones,
  FileCheck2,
  GraduationCap,
  BarChart3,
  CalendarCheck,
  Award,
  MessageSquare,
  Briefcase,
  Bell,
  User,
  LogOut,
  ChevronRight,
  ShieldCheck,
  AlertTriangle,
  Compass,
  Lock,
  CreditCard,
  Mic,
} from 'lucide-react';
const currentStudent = {
  name: 'Student',
  rollNo: '',
  avatarUrl: '/aiypan-icon.png',
  collegeName: 'AiYpan',
  enrolledCourse: 'Language Program',
  batchName: '',
};

// Concise, organized student navigation grouping
const studentNavGroups = [
  {
    groupTitle: 'Core Learning',
    items: [
      { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { name: 'My Curriculum', href: '/student/curriculum', icon: BookOpen },
      { name: 'Live Classes & Recordings', href: '/live-classes', icon: Video, badge: 'LIVE' },
    ],
  },
  {
    groupTitle: 'Practice & Tasks',
    items: [
      { name: 'Speaking Practice', href: '/speaking-practice', icon: Mic, badge: 'AI' },
      { name: 'LSRW & Assignments', href: '/assignments', icon: FileCheck2 },
      { name: 'Exams & Tests', href: '/exams', icon: GraduationCap },
      { name: 'Doubt Support', href: '/doubts', icon: MessageSquare },
    ],
  },
  {
    groupTitle: 'Records & Credentials',
    items: [
      { name: 'Certificate', href: '/certificate', icon: Award },
      { name: 'Career Portal', href: '/student/career', icon: Briefcase, badge: 'FREE' },
    ],
  },
  {
    groupTitle: 'Security & Profile',
    items: [
      { name: 'My Profile', href: '/profile', icon: User },
      { name: 'Change Password', href: '/student/change-password', icon: Lock },
    ],
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [retailStatus, setRetailStatus] = useState<{ isRetail: boolean; feePaid: boolean }>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cachedRetail = sessionStorage.getItem('aiypan_retail_status');
        if (cachedRetail) {
          const parsed = JSON.parse(cachedRetail);
          if (parsed && parsed.isRetail) {
            return { isRetail: true, feePaid: Boolean(parsed.feePaid) };
          }
        }
      } catch {}
    }
    return { isRetail: false, feePaid: true };
  });
  const [student, setStudent] = useState({
    name: currentStudent.name,
    rollNo: currentStudent.rollNo,
    avatarUrl: currentStudent.avatarUrl,
    collegeName: currentStudent.collegeName,
    isSchool: false,
    courseName: currentStudent.enrolledCourse,
    batchName: currentStudent.batchName,
  });

  React.useEffect(() => {
    let hasLocalUser = false;
    try {
      const stored = sessionStorage.getItem('isml_user') || localStorage.getItem('isml_user');
      if (stored) {
        const u = JSON.parse(stored);
        // Only treat as student if role is STUDENT or rollNo/studentId exists, NOT an admin or finance manager role!
        if (u.role === 'STUDENT' || (!u.role && u.rollNo)) {
          hasLocalUser = true;
          const isSchoolStudent = /school|siva|lion|matric/i.test(u.campusName || u.tenantName || '');
          setStudent((prev) => ({
            ...prev,
            name: u.name || 'Student',
            rollNo: u.rollNo || u.studentId || u.email || 'Student',
            collegeName: u.campusName || u.tenantName || 'The American College',
            isSchool: isSchoolStudent,
            courseName: u.courseName || prev.courseName,
            batchName: u.batchName || prev.batchName,
          }));
        } else if (u.role && u.role !== 'STUDENT') {
          setStudent((prev) => ({
            ...prev,
            name: u.name || u.fullName || 'Student',
            rollNo: '',
            collegeName: u.campusName || u.tenantName || '',
            isSchool: false,
          }));
          hasLocalUser = true;
        }
      } else {
        setStudent((prev) => ({
          ...prev,
          name: 'Student',
          rollNo: '',
          collegeName: '',
          isSchool: false,
        }));
      }
    } catch { }

    try {
      const cachedRetail = sessionStorage.getItem('aiypan_retail_status');
      if (cachedRetail) {
        const parsed = JSON.parse(cachedRetail);
        if (parsed && parsed.isRetail) {
          setRetailStatus({ isRetail: true, feePaid: Boolean(parsed.feePaid) });
        }
      }
    } catch {}

    const token = getTabToken() || (typeof window !== 'undefined' ? (sessionStorage.getItem('isml_token') || localStorage.getItem('isml_token') || '') : '');
    fetch('/api/portals/retail-status', {
      cache: 'no-store',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const data = json?.data || json;
        if (data) {
          try {
            const serialized = JSON.stringify(data);
            sessionStorage.setItem('isml_retail_profile_cache', serialized);
            localStorage.setItem('isml_retail_profile_cache', serialized);
            sessionStorage.setItem('isml_retail_fees_cache', serialized);
            localStorage.setItem('isml_retail_fees_cache', serialized);
          } catch {}
        }
        if (data && data.isRetail) {
          const next = { isRetail: true, feePaid: Boolean(data.feePaid) };
          setRetailStatus(next);
          try { sessionStorage.setItem('aiypan_retail_status', JSON.stringify(next)); } catch {}
        }
      })
      .catch(() => { });

    try {
      const storedUser = sessionStorage.getItem('isml_user') || localStorage.getItem('isml_user');
      const parsedUser = storedUser ? JSON.parse(storedUser) : null;
      const userRole = String(parsedUser?.role || '').toUpperCase();
      if (userRole === 'TUTOR' || userRole === 'FACULTY') {
        const authHeaders = token ? { Authorization: `Bearer ${token}` } : undefined;
        const tutorPrefetches: Array<{ url: string; key: string }> = [
          { url: '/api/portals/batches', key: 'isml_tutor_batches_cache' },
          { url: '/api/live-classes', key: 'isml_tutor_live_classes_cache' },
          { url: '/api/portals/assignments', key: 'isml_tutor_assignments_cache' },
        ];
        tutorPrefetches.forEach(({ url, key }) => {
          fetch(url, { cache: 'no-store', headers: authHeaders })
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => {
              if (!json) return;
              try {
                const serialized = JSON.stringify(json);
                sessionStorage.setItem(key, serialized);
                localStorage.setItem(key, serialized);
              } catch {}
            })
            .catch(() => {});
        });
      }
    } catch {}

    if (hasLocalUser) return;
    fetch('/api/portals/student/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.status === 'success' && json.data && !hasLocalUser) {
          const isSchoolStudent = /school|siva|lion|matric/i.test(json.data.collegeName || '');
          setStudent((prev) => ({
            ...prev,
            name: json.data.name || 'Student',
            rollNo: json.data.rollNo || '',
            avatarUrl: json.data.avatarUrl || prev.avatarUrl,
            collegeName: json.data.collegeName || '',
            isSchool: isSchoolStudent,
            courseName: json.data.courseName || prev.courseName,
            batchName: json.data.batchName || prev.batchName,
          }));
        }
      })
      .catch(() => { });
  }, []);

  // Hide sidebar on login page
  if (pathname === '/login') return null;

  return (
    <aside className="hidden lg:flex flex-col w-64 bg-[#0B2447] text-white border-r border-[#1E3A8A] fixed left-0 top-0 bottom-0 z-40 shadow-xl overflow-hidden font-sans">
      {/* Brand Logo & Name Header */}
      <div className="px-4 py-3 bg-[#071730] border-b border-[#1E3A8A] flex items-center justify-between shrink-0">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <div className="relative w-8 h-8 shrink-0 rounded-lg bg-white p-1 shadow-xs">
            <Image src="/aiypan-icon.png" alt="AiYpan Logo" fill sizes="28px" className="object-contain p-0.5" unoptimized priority />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-extrabold text-sm text-white tracking-tight">AiYpan</span>
            <span className={`px-1.5 py-0.5 rounded text-[9px] font-black tracking-wider text-white ${
              student.isSchool ? 'bg-amber-600' : 'bg-[#0052CC]'
            }`}>
              {student.isSchool ? 'PUPIL' : 'STUDENT'}
            </span>
          </div>
        </Link>
      </div>

      {/* Clean, Grouped Crisp Navigation */}
      <div className="flex-1 overflow-y-auto py-2 px-2.5 space-y-3 scrollbar-thin scrollbar-thumb-slate-700">
        {studentNavGroups.map((group) => (
          <div key={group.groupTitle} className="space-y-0.5">
            <p className="px-2.5 text-[9px] font-bold text-slate-400 uppercase tracking-widest">
              {group.groupTitle}
            </p>
            {group.items.map((item) => {
              const isActive = pathname === item.href || (pathname.startsWith(item.href) && item.href !== '/dashboard');
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-[#0052CC] text-white font-semibold shadow-md shadow-blue-900/50 border-l-4 border-cyan-400'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
                    <span className="truncate">{item.name}</span>
                  </div>
                  {item.badge && (
                    <span className="px-1.5 py-0.2 text-[8px] font-extrabold bg-rose-500 text-white rounded-full animate-live-pulse uppercase tracking-wider">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
            {group.groupTitle === 'Records & Credentials' && retailStatus.isRetail && (() => {
              const isActive = pathname === '/student/fees' || pathname.startsWith('/student/fees');
              return (
                <Link
                  href="/student/fees"
                  className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-[#0052CC] text-white font-semibold shadow-md shadow-blue-900/50 border-l-4 border-cyan-400'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <CreditCard className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
                    <span className="truncate">Fees & Plan</span>
                  </div>
                  {!retailStatus.feePaid && (
                    <span className="px-1.5 py-0.5 text-[8px] font-extrabold bg-amber-500 text-slate-950 rounded-full uppercase tracking-wider">
                      UNPAID
                    </span>
                  )}
                </Link>
              );
            })()}
          </div>
        ))}
      </div>

      {/* Bottom Profile Summary */}
      <div className="p-2.5 border-t border-[#1E3A8A] bg-[#071730] flex items-center justify-between gap-2 shrink-0">
        <Link href="/profile" className="flex items-center gap-2.5 truncate group min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm border border-cyan-400/40">
            {student.name ? student.name.charAt(0).toUpperCase() : 'S'}
          </div>
          <div className="truncate min-w-0">
            <p className="text-xs font-bold text-slate-200 group-hover:text-cyan-300 truncate">{student.name}</p>
            <p className="text-[10px] text-slate-400 truncate font-mono">{student.rollNo}</p>
          </div>
        </Link>
        <div className="relative shrink-0">
          <button
            onClick={() => setShowSignOutModal(!showSignOutModal)}
            className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>

          {/* 🔴 COMPACT FLOATING SIGN OUT POPOVER */}
          {showSignOutModal && (
            <div className="absolute bottom-full right-0 mb-2 w-56 p-3 bg-white text-slate-900 rounded-2xl border border-rose-200 shadow-2xl z-50 space-y-2 font-sans animate-in fade-in slide-in-from-bottom-2 duration-150">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-rose-100 text-rose-600 shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" />
                </div>
                <div className="text-left">
                  <h4 className="text-xs font-extrabold text-[#0B2447]">Sign Out?</h4>
                  <p className="text-[10px] text-slate-500 font-medium">Are you sure you want to log out?</p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                <button
                  onClick={() => setShowSignOutModal(false)}
                  className="flex-1 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setShowSignOutModal(false);
                    try {
                      sessionStorage.removeItem('isml_user');
                      sessionStorage.removeItem('isml_token');
                      localStorage.removeItem('isml_user');
                      localStorage.removeItem('isml_student_profile');
                      localStorage.removeItem('isml_token');
                      sessionStorage.clear();
                    } catch {}
                    window.location.href = '/login';
                  }}
                  className="flex-1 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold rounded-lg shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-1"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
