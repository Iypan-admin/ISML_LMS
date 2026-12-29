"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { 
  Search, 
  Bell, 
  Video, 
  User, 
  ShieldCheck, 
  Menu, 
  X,
  LayoutDashboard,
  BookOpen,
  PlaySquare,
  Film,
  Headphones,
  FileCheck2,
  GraduationCap,
  BarChart3,
  CalendarCheck,
  Award,
  MessageSquare,
  Briefcase,
  LogOut,
  AlertTriangle,
  Sun,
  Moon,
  Mic,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { getTabToken, getTabUser, performSecureLogout } from '@/lib/tabSession';
import { useLiveClassCount } from '@/hooks/useLiveClassCount';
import { ChevronDown, CreditCard, KeyRound } from 'lucide-react';
const currentStudent = {
  name: 'Student',
  rollNo: '',
  subLevel: '',
  collegeName: 'AiYpan',
  avatarUrl: '/brand/aiypan-icon.png',
};

const mobileNavLinks = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'My Learning', href: '/learning', icon: BookOpen },
  { name: 'Live Classes', href: '/live-classes', icon: Video, badge: 'LIVE' },
  { name: 'Pre-Recorded Sessions', href: '/pre-recorded', icon: PlaySquare },
  { name: 'Class Recordings Archive', href: '/recordings', icon: Film },
  { name: 'Assignments & Homework', href: '/assignments', icon: FileCheck2 },
  { name: 'Exams & Assessments', href: '/exams', icon: GraduationCap },
  { name: 'Results & Performance', href: '/results', icon: BarChart3 },
  { name: 'Attendance Tracker', href: '/attendance', icon: CalendarCheck },
  { name: 'Digital Certificate', href: '/certificate', icon: Award },
  { name: 'Academic Doubt Support', href: '/doubts', icon: MessageSquare },
  { name: 'Career Portal', href: '/career', icon: Briefcase },
  { name: 'Notifications', href: '/notifications', icon: Bell },
  { name: 'Student Profile & Settings', href: '/profile', icon: User },
];

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [studentInfo, setStudentInfo] = useState<{
    name: string;
    email: string;
    initials: string;
    avatarUrl: string;
  }>({
    name: 'Student',
    email: '',
    initials: 'ST',
    avatarUrl: '',
  });
  const accountMenuRef = React.useRef<HTMLDivElement>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [hasBatch, setHasBatch] = useState<boolean>(true);
  const [showBatchGateModal, setShowBatchGateModal] = useState<boolean>(false);
  const [profileCompleted, setProfileCompleted] = useState<boolean>(true);
  const [profileCompletionPct, setProfileCompletionPct] = useState<number>(0);
  const [showProfileGateModal, setShowProfileGateModal] = useState<boolean>(false);
  const unreadCount = 0;
  const liveClassCount = useLiveClassCount();
  const hasLiveClass = liveClassCount > 0;

  useEffect(() => {
    const saved = localStorage.getItem('aiypan_theme') === 'dark' ? 'dark' : 'light';
    setTheme(saved);
    document.documentElement.classList.toggle('dark', saved === 'dark');

    try {
      const u = getTabUser();
      if (u) {
        const name = String(
          u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || 'Student'
        ).trim();
        const email = String(u.email || '').trim();
        const parts = name.split(/\s+/).filter(Boolean);
        const initials =
          parts.length >= 2
            ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
            : name.slice(0, 2).toUpperCase() || 'ST';
        let avatarUrl = String(u.avatarUrl || u.avatar || '').trim();
        if (!avatarUrl) {
          try {
            const cRaw = localStorage.getItem('isml_retail_profile_cache');
            if (cRaw) {
              const c = JSON.parse(cRaw);
              avatarUrl = String(c?.profile?.avatarUrl || c?.avatarUrl || '').trim();
            }
          } catch {
            // ignore cache parse errors
          }
        }
        setStudentInfo({ name, email, initials, avatarUrl });
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const exempt =
      pathname?.startsWith('/student/select-batch') ||
      pathname?.startsWith('/profile') ||
      pathname?.startsWith('/login') ||
      pathname?.startsWith('/register');
    if (exempt) {
      setHasBatch(true);
      setShowBatchGateModal(false);
      setProfileCompleted(true);
      setShowProfileGateModal(false);
      return;
    }

    const u = getTabUser();
    const role = String(u?.role || '').toUpperCase();
    if (!u || (role && role !== 'STUDENT')) {
      setHasBatch(true);
      setShowBatchGateModal(false);
      setProfileCompleted(true);
      setShowProfileGateModal(false);
      return;
    }

    let active = true;
    async function checkBatchStatus() {
      try {
        const token = getTabToken();
        const res = await fetch('/api/portals/retail-status', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
        });
        if (!res.ok || !active) return;
        const json = await res.json();
        const data = json?.data || json;
        const enrolled =
          (Array.isArray(data?.enrolledCourses) && data.enrolledCourses.length > 0) ||
          Boolean(data?.batchId) ||
          Boolean(data?.enrolledBatch?.id) ||
          (Array.isArray(data?.enrolledBatches) && data.enrolledBatches.length > 0);
        if (!active) return;
        setHasBatch(enrolled);
        setShowBatchGateModal(!enrolled);

        const pct =
          typeof data?.profileCompletionPercent === 'number'
            ? data.profileCompletionPercent
            : typeof data?.profileCompletionPct === 'number'
              ? data.profileCompletionPct
              : typeof data?.profile?.profileCompletionPct === 'number'
                ? data.profile.profileCompletionPct
                : 0;
        const isCompleted =
          typeof data?.profileCompleted === 'boolean' ? data.profileCompleted : pct >= 100;
        setProfileCompletionPct(pct);
        setProfileCompleted(isCompleted);
      } catch {}
    }
    checkBatchStatus();
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    const exempt =
      pathname?.startsWith('/student/select-batch') ||
      pathname?.startsWith('/profile') ||
      pathname?.startsWith('/login') ||
      pathname?.startsWith('/register');
    if (exempt || !hasBatch || profileCompleted) return;

    const handleCaptureClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-gate-modal="true"]')) return;
      if (target.closest('header, nav')) return;
      const mainEl = target.closest('main');
      if (!mainEl) return;
      const interactive = target.closest('button, a[href]');
      if (!interactive) return;

      e.preventDefault();
      e.stopPropagation();
      setShowProfileGateModal(true);
    };

    document.addEventListener('click', handleCaptureClick, true);
    return () => {
      document.removeEventListener('click', handleCaptureClick, true);
    };
  }, [pathname, hasBatch, profileCompleted]);

  useEffect(() => {
    setShowAccountMenu(false);
  }, [pathname]);

  useEffect(() => {
    if (!showAccountMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setShowAccountMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showAccountMenu]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('aiypan_theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
  };

  useEffect(() => {
    if (pathname && pathname !== '/login') {
      document.title = 'Student Portal — AiYpan LMS';
    }
  }, [pathname]);

  if (pathname === '/login') return null;

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 bg-[#FFFDF5] dark:bg-[#0B1221] border-b-2 border-[#0D1B3E] dark:border-[#334155] dark:text-slate-100 px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 w-full transition-all">
        {/* Left: Brand Logo & Search */}
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          <Link href="/dashboard" className="flex items-center gap-2 min-h-[40px] shrink-0">
            <div className="relative w-8 h-8 shrink-0">
              <Image src="/brand/aiypan-icon.png" unoptimized alt="AiYpan Logo" fill sizes="32px" className="object-contain" priority />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-black text-sm sm:text-base text-[#0D1B3E] dark:text-slate-100 tracking-tight">AiYpan</span>
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-md border border-[#0D1B3E] dark:border-[#334155] text-[9px] font-black bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 tracking-wider">
                STUDENT
              </span>
            </div>
          </Link>

          {/* Global Search Bar */}
          <div className="hidden sm:flex items-center bg-[#FFFBEB] dark:bg-[#111827] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl px-3 py-1.5 min-h-[44px] w-60 md:w-80 focus-within:bg-[#FEF3C7] dark:focus-within:bg-[#1E293B] focus-within:shadow-[2px_2px_0px_#0D1B3E] dark:focus-within:shadow-[2px_2px_0px_#334155] transition-all">
            <Search className="w-4 h-4 text-[#0D1B3E] dark:text-slate-300 mr-2 shrink-0" />
            <input
              id="header-search-input"
              name="search"
              type="text"
              placeholder="Search lessons, grammar rules, recordings..."
              className="bg-transparent text-xs font-medium text-[#0D1B3E] dark:text-slate-100 placeholder-[#0D1B3E]/55 dark:placeholder-slate-400 outline-none w-full"
              suppressHydrationWarning
            />
          </div>
        </div>

        {/* Right: Theme Toggle, Profile Dropdown */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Dark Mode Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-amber-300 hover:bg-[#FDE68A] dark:hover:bg-[#334155] hover:shadow-[2px_2px_0px_#0D1B3E] dark:hover:shadow-[2px_2px_0px_#334155] rounded-xl transition-all cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 sm:w-5 sm:h-5" /> : <Moon className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>

          {/* Account & Extras Dropdown */}
          <div className="relative" ref={accountMenuRef}>
            <button
              type="button"
              onClick={() => setShowAccountMenu((v) => !v)}
              aria-expanded={showAccountMenu}
              aria-label="Open navigation menu"
              title="Menu"
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FDE68A] dark:hover:bg-[#334155] hover:shadow-[2px_2px_0px_#0D1B3E] dark:hover:shadow-[2px_2px_0px_#334155] rounded-xl transition-all cursor-pointer shrink-0"
            >
              {showAccountMenu ? <X className="w-4 h-4 sm:w-5 sm:h-5" /> : <Menu className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            {showAccountMenu && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[5px_5px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] overflow-hidden z-[60]">
                <Link
                  href="/profile"
                  onClick={() => setShowAccountMenu(false)}
                  className="flex items-center gap-3 px-4 py-3 bg-[#FEF3C7] dark:bg-[#1E293B] hover:bg-[#FDE68A] dark:hover:bg-[#334155] border-b-2 border-[#0D1B3E] dark:border-[#334155] transition-colors cursor-pointer"
                >
                  {studentInfo.avatarUrl ? (
                    <img
                      src={studentInfo.avatarUrl}
                      alt={studentInfo.name}
                      className="h-9 w-9 rounded-xl border-2 border-[#0D1B3E] object-cover shrink-0 shadow-[1px_1px_0px_#0D1B3E]"
                    />
                  ) : (
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] text-xs font-black text-[#0D1B3E] shrink-0 shadow-[1px_1px_0px_#0D1B3E]">
                      {studentInfo.initials}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black text-[#0D1B3E] dark:text-slate-100 truncate">
                      {studentInfo.name}
                    </p>
                    {studentInfo.email && (
                      <p className="text-[11px] font-semibold text-[#0D1B3E]/70 dark:text-slate-400 truncate mt-0.5">
                        {studentInfo.email}
                      </p>
                    )}
                  </div>
                </Link>

                <div className="p-2 space-y-0.5">
                  <Link
                    href="/dashboard"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <LayoutDashboard className="w-4 h-4 shrink-0" />
                    <span>Dashboard</span>
                  </Link>
                  <Link
                    href="/student/curriculum"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>My Curriculum</span>
                  </Link>
                  <Link
                    href="/live-classes"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <Video className="w-4 h-4 shrink-0" />
                    <span>Live Classes &amp; Recordings</span>
                  </Link>
                  <Link
                    href="/assignments"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <FileCheck2 className="w-4 h-4 shrink-0" />
                    <span>LSRW &amp; Assignments</span>
                  </Link>
                  <Link
                    href="/speaking-practice"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <Mic className="w-4 h-4 shrink-0" />
                    <span>Speaking Agent</span>
                  </Link>
                  <Link
                    href="/doubts"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span>Doubt Support</span>
                  </Link>
                  <Link
                    href="/certificate"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <Award className="w-4 h-4 shrink-0" />
                    <span>Certificate</span>
                  </Link>
                  <Link
                    href="/student/career"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <Briefcase className="w-4 h-4 shrink-0" />
                      <span>Career Portal</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#D1FAE5] border border-[#0D1B3E] text-[9px] font-black text-[#065F46]">
                      FREE
                    </span>
                  </Link>
                  <Link
                    href="/student/fees"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <CreditCard className="w-4 h-4 shrink-0" />
                    <span>Fees &amp; Plan</span>
                  </Link>
                  <Link
                    href="/profile"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B] transition-colors"
                  >
                    <User className="w-4 h-4 shrink-0" />
                    <span>My Profile</span>
                  </Link>
                </div>

                <div className="p-2 border-t-2 border-[#0D1B3E]/15 dark:border-[#334155]">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      setShowSignOutModal(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-black bg-[#FEE2E2] hover:bg-[#FECACA] text-[#991B1B] border border-[#991B1B]/30 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>

        </div>
      </header>
      <div className="hidden lg:block h-[62px] shrink-0" aria-hidden="true" />

      {/* 📱 SLIDE-OUT MOBILE SIDEBAR NAVIGATION DRAWER */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />

          {/* Slide-out Sidebar Panel */}
          <div className="relative w-72 sm:w-80 bg-[#0B2447] text-white h-full flex flex-col justify-between shadow-2xl z-10 border-r border-[#1E3A8A] overflow-y-auto">
            {/* Sidebar Top Branding & Close */}
            <div className="p-4 border-b border-[#1E3A8A] flex items-center justify-between bg-[#071730]">
              <div className="flex items-center gap-3">
                <div className="relative w-9 h-9 rounded-xl overflow-hidden bg-white p-1 border border-slate-300 shrink-0">
                  <Image src="/brand/aiypan-icon.png" unoptimized alt="AiYpan Logo" fill className="object-contain" />
                </div>
                <div>
                  <h2 className="font-extrabold text-sm text-white">AiYpan Portal</h2>
                  <p className="text-[10px] text-cyan-300 font-mono">{currentStudent.collegeName}</p>
                </div>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Student Mini Profile Info */}
            <div className="p-4 bg-[#071730]/60 border-b border-[#1E3A8A] flex items-center gap-3">
              <div className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-cyan-400 shrink-0">
                <Image src={currentStudent.avatarUrl} alt={currentStudent.name} fill className="object-cover" />
              </div>
              <div className="truncate">
                <p className="text-xs font-bold text-white truncate">{currentStudent.name}</p>
                <p className="text-[10px] text-slate-300 font-mono truncate">{currentStudent.rollNo} • {currentStudent.subLevel}</p>
              </div>
            </div>

            {/* Navigation Links */}
            <div className="flex-1 p-3 space-y-1 overflow-y-auto">
              {mobileNavLinks.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                      isActive 
                        ? 'bg-[#0052CC] text-white border border-cyan-400 shadow-sm' 
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-cyan-300' : 'text-cyan-400'}`} />
                      <span>{item.name}</span>
                    </div>
                    {item.badge && (item.badge !== 'LIVE' || hasLiveClass) && (
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-rose-600 text-white ${item.badge === 'LIVE' ? 'animate-pulse' : ''}`}>
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>

            {/* Sign Out Footer */}
            <div className="p-4 border-t border-[#1E3A8A] bg-[#071730] relative">
              <button
                onClick={() => setShowSignOutModal(!showSignOutModal)}
                className="w-full py-2 bg-rose-600/30 hover:bg-rose-600 text-rose-300 hover:text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 border border-rose-500/40 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>

              {/* 🔴 COMPACT FLOATING SIGN OUT POPOVER */}
              {showSignOutModal && (
                <div className="absolute bottom-full left-4 right-4 mb-2 p-3.5 bg-white text-slate-900 rounded-2xl border border-rose-200 shadow-2xl z-50 space-y-2.5 font-sans animate-in fade-in slide-in-from-bottom-2 duration-150">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-rose-100 text-rose-600 shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div className="text-left">
                      <h4 className="text-xs font-extrabold text-[#0B2447]">Sign Out?</h4>
                      <p className="text-[10px] text-slate-500 font-medium">Are you sure you want to log out?</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                    <button
                      onClick={() => setShowSignOutModal(false)}
                      className="flex-1 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setShowSignOutModal(false);
                        performSecureLogout();
                      }}
                      className="flex-1 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-lg shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-1"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Global Confirm Sign Out Modal (works on desktop & mobile) */}
      {showSignOutModal && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0D1B3E]/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowSignOutModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[6px_6px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEE2E2] border-2 border-[#0D1B3E] text-[#991B1B] shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-black text-[#0D1B3E] dark:text-slate-100">
                  Confirm Sign Out
                </h3>
                <p className="text-xs font-semibold text-[#0D1B3E]/75 dark:text-slate-400 mt-0.5">
                  Are you sure you want to log out of your account?
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowSignOutModal(false)}
                className="flex-1 min-h-[40px] px-4 py-2 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#1E293B] hover:bg-[#FEF3C7] text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowSignOutModal(false);
                  void performSecureLogout();
                }}
                className="flex-1 min-h-[40px] px-4 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-black text-white shadow-[2px_2px_0px_#0D1B3E] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Student Batch Gate Sticky Banner */}
      {!hasBatch && (
        <div className="sticky top-16 z-30 w-full bg-[#FEF08A] border-b-2 border-[#0D1B3E] px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs sm:text-sm font-bold text-[#0D1B3E]">
            <span>No batch selected yet — Pick your Weekday/Weekend batch &amp; time slot</span>
            <Link
              href="/student/select-batch"
              className="shrink-0 px-4 py-1.5 rounded-xl bg-[#A7F3D0] hover:bg-[#6EE7B7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] font-black text-xs text-[#0D1B3E]"
            >
              Choose Batch →
            </Link>
          </div>
        </div>
      )}

      {/* Global Student Batch Gate Modal */}
      {showBatchGateModal && (
        <div data-gate-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#FFFDF7] border-2 border-[#0D1B3E] shadow-[6px_6px_0px_#0D1B3E] p-6 relative">
            <button
              type="button"
              onClick={() => setShowBatchGateModal(false)}
              aria-label="Close modal"
              className="absolute top-4 right-4 p-1.5 rounded-lg border-2 border-[#0D1B3E] bg-white hover:bg-slate-100 text-[#0D1B3E]"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-xl font-black text-[#0D1B3E]">Choose which batch you want</h3>
            <p className="mt-2 text-xs sm:text-sm font-semibold text-[#0D1B3E]/75">
              You haven&apos;t enrolled in a batch yet — pick your Weekday or Weekend batch to get started.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <Link
                href="/student/select-batch"
                onClick={() => setShowBatchGateModal(false)}
                className="flex-1 py-3 px-4 rounded-xl bg-[#A7F3D0] hover:bg-[#6EE7B7] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-center text-sm font-black text-[#0D1B3E]"
              >
                Choose Batch →
              </Link>
              <button
                type="button"
                onClick={() => setShowBatchGateModal(false)}
                className="py-3 px-4 rounded-xl bg-white border-2 border-[#0D1B3E] text-xs font-extrabold text-[#0D1B3E]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Student Profile Completion Gate Modal */}
      {showProfileGateModal && (
        <div data-gate-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#FFFDF7] border-2 border-[#0D1B3E] shadow-[6px_6px_0px_#0D1B3E] p-6 relative">
            <button
              type="button"
              onClick={() => setShowProfileGateModal(false)}
              aria-label="Close modal"
              className="absolute top-4 right-4 p-1.5 rounded-lg border-2 border-[#0D1B3E] bg-white hover:bg-slate-100 text-[#0D1B3E]"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-xl font-black text-[#0D1B3E]">
              Complete your profile 100% to unlock &amp; use this feature
            </h3>
            <p className="mt-2 text-xs sm:text-sm font-semibold text-[#0D1B3E]/75">
              You can browse pages, but interactive actions are locked until your student profile is 100% complete.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <Link
                href="/profile"
                onClick={() => setShowProfileGateModal(false)}
                className="flex-1 py-3 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] text-center text-sm font-black text-[#0D1B3E]"
              >
                Complete Profile ({profileCompletionPct}%) →
              </Link>
              <button
                type="button"
                onClick={() => setShowProfileGateModal(false)}
                className="py-3 px-4 rounded-xl bg-white border-2 border-[#0D1B3E] text-xs font-extrabold text-[#0D1B3E]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

