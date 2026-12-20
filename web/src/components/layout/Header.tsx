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
  Moon
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { performSecureLogout } from '@/lib/tabSession';
import { useLiveClassCount } from '@/hooks/useLiveClassCount';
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
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const unreadCount = 0;
  const liveClassCount = useLiveClassCount();
  const hasLiveClass = liveClassCount > 0;

  useEffect(() => {
    const saved = localStorage.getItem('aiypan_theme') === 'dark' ? 'dark' : 'light';
    setTheme(saved);
    document.documentElement.classList.toggle('dark', saved === 'dark');
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('aiypan_theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
  };

  if (pathname === '/login') return null;

  return (
    <>
      <header className="fixed lg:sticky top-0 left-0 right-0 lg:left-auto lg:right-auto z-50 bg-[#FFFDF5] dark:bg-[#0B1221] border-b-2 border-[#0D1B3E] dark:border-[#334155] dark:text-slate-100 px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 w-full transition-all">
        {/* Left: Mobile Brand Logo & Search */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <Link href="/dashboard" className="flex items-center gap-2 lg:hidden min-h-[44px] shrink-0">
            <div className="relative w-8 h-8 shrink-0">
              <Image src="/brand/aiypan-icon.png" unoptimized alt="AiYpan Logo" fill sizes="32px" className="object-contain" priority />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-extrabold text-sm text-[#0D1B3E] dark:text-slate-100 tracking-tight">AiYpan</span>
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-md border border-[#0D1B3E] dark:border-[#334155] text-[9px] font-black bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 tracking-wider">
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

        {/* Right: Live Badge, Notifications, Theme Toggle, Profile */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Live Class Indicator */}
          <Link
            href="/live-classes"
            className="flex items-center gap-1.5 px-2.5 sm:px-3 h-9 sm:h-10 rounded-full bg-[#FCE7F3] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 text-xs font-bold hover:bg-[#FBCFE8] dark:hover:bg-[#334155] hover:shadow-[2px_2px_0px_#0D1B3E] dark:hover:shadow-[2px_2px_0px_#334155] transition-all"
          >
            <span className="relative flex h-2 w-2 shrink-0">
              {hasLiveClass && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
              )}
              <span className={`relative inline-flex rounded-full h-2 w-2 ${hasLiveClass ? 'bg-rose-600' : 'bg-slate-400'}`}></span>
            </span>
            <Video className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xs:inline whitespace-nowrap">
              {hasLiveClass ? `${liveClassCount} ${liveClassCount === 1 ? 'Class' : 'Classes'} Live` : 'Live Classes'}
            </span>
          </Link>

          {/* Notifications Bell */}
          <Link
            href="/notifications"
            className="relative w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#EDE9FE] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#DDD6FE] dark:hover:bg-[#334155] hover:shadow-[2px_2px_0px_#0D1B3E] dark:hover:shadow-[2px_2px_0px_#334155] rounded-xl transition-all"
            title="Notifications"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-[#FEF3C7] text-[#0D1B3E] text-[10px] font-black rounded-full flex items-center justify-center border-2 border-[#0D1B3E]">
                {unreadCount}
              </span>
            )}
          </Link>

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

          {/* College Tag on Header */}
          <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 min-h-[44px] bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-bold text-[#0D1B3E] dark:text-slate-100">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0D1B3E] dark:text-slate-100 shrink-0" />
            <span>{currentStudent.collegeName}</span>
          </div>

        </div>
      </header>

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
    </>
  );
}

