// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER APP SHELL & NAVIGATION FRAMEWORK
// Top-Bar Navigation matching Student & Tutor Portal Header style
// ============================================================================

"use client";

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { getTabUser, performSecureLogout } from '@/lib/tabSession';
import {
  LayoutDashboard,
  Calendar,
  CheckCircle2,
  BookOpen,
  Layers,
  FolderTree,
  Briefcase,
  GraduationCap,
  UserCheck,
  Video,
  FileVideo,
  TrendingUp,
  Award,
  CheckSquare,
  Lock,
  Bell,
  Menu,
  X,
  LogOut,
  Sun,
  Moon,
  User,
} from 'lucide-react';
import { ACADEMIC_MANAGER_NAV_SECTIONS } from '@/config/academicManagerMenu';
import NotificationDrawer from '@/components/super-admin/layout/NotificationDrawer';
import { ToastProvider } from '@/context/ToastContext';
import { CollegeProvider } from '@/context/CollegeContext';
import { AuthRbacProvider } from '@/context/AuthRbacContext';

const iconMap: Record<string, React.ElementType> = {
  LayoutDashboard,
  Calendar,
  CheckCircle2,
  BookOpen,
  Layers,
  FolderTree,
  Briefcase,
  GraduationCap,
  UserCheck,
  Video,
  FileVideo,
  TrendingUp,
  Award,
  CheckSquare,
  Lock,
  User,
};

export function AcademicManagerHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [userInfo, setUserInfo] = useState({
    name: 'Academic Coordinator',
    email: '',
    initials: 'AC',
  });
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem('aiypan_theme') === 'dark' ? 'dark' : 'light';
    setTheme(saved);
    document.documentElement.classList.toggle('dark', saved === 'dark');

    try {
      const u = getTabUser();
      if (u) {
        const name = String(
          u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || 'Academic Coordinator'
        ).trim();
        const email = String(u.email || '').trim();
        const initials =
          name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() || '')
            .join('') || 'AC';
        setUserInfo({ name, email, initials });
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('aiypan_theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    await performSecureLogout();
    router.push('/login');
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 h-14 sm:h-16 bg-[#FFFDF5] dark:bg-[#0B1221] border-b-2 border-[#0D1B3E] dark:border-[#334155] px-3 sm:px-6 flex items-center justify-between gap-3 font-sans">
        {/* Left: Brand Logo + Role Pill */}
        <Link href="/academic-manager/dashboard" className="flex items-center gap-2.5 shrink-0">
          <div className="relative w-8 h-8 shrink-0 rounded-xl bg-white border-2 border-[#0D1B3E] p-1 shadow-[2px_2px_0px_#0D1B3E]">
            <Image src="/aiypan-icon.png" unoptimized alt="AiYpan Logo" fill sizes="28px" className="object-contain p-0.5" priority />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-black text-sm sm:text-base text-[#0D1B3E] dark:text-slate-100 tracking-tight">AiYpan</span>
            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-md border border-[#0D1B3E] dark:border-[#334155] text-[9px] font-black bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 tracking-wider">
              ACADEMIC
            </span>
          </div>
        </Link>

        {/* Right: Live Classes, Notifications, Theme Toggle, Menu Button */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <Link
            href="/academic-manager/live-classes"
            title="Live Classes"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 h-9 sm:h-10 bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FDE68A] dark:hover:bg-[#334155] hover:shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-black transition-all"
          >
            <Video className="w-4 h-4" />
            <span>Live Classes</span>
          </Link>

          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Notifications"
            title="Notifications"
            className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FDE68A] dark:hover:bg-[#334155] hover:shadow-[2px_2px_0px_#0D1B3E] rounded-xl transition-all cursor-pointer"
          >
            <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-amber-300 hover:bg-[#FDE68A] dark:hover:bg-[#334155] hover:shadow-[2px_2px_0px_#0D1B3E] rounded-xl transition-all cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 sm:w-5 sm:h-5" /> : <Moon className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="Open navigation menu"
              title="Menu"
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FDE68A] dark:hover:bg-[#334155] hover:shadow-[2px_2px_0px_#0D1B3E] rounded-xl transition-all cursor-pointer shrink-0"
            >
              {menuOpen ? <X className="w-4 h-4 sm:w-5 sm:h-5" /> : <Menu className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-72 max-h-[82vh] flex flex-col rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[5px_5px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] overflow-hidden z-[60]">
                {/* Academic Coordinator Profile Header */}
                <Link
                  href="/academic-manager/profile"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-3 bg-[#FEF3C7] dark:bg-[#1E293B] hover:bg-[#FDE68A] dark:hover:bg-[#334155] border-b-2 border-[#0D1B3E] dark:border-[#334155] shrink-0 transition-colors"
                >
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] text-xs font-black text-[#0D1B3E] shrink-0 shadow-[1px_1px_0px_#0D1B3E]">
                    {userInfo.initials}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black text-[#0D1B3E] dark:text-slate-100 truncate">
                      {userInfo.name}
                    </p>
                    <p className="text-[11px] font-semibold text-[#0D1B3E]/70 dark:text-slate-400 truncate mt-0.5">
                      {userInfo.email || 'Academic Coordinator'}
                    </p>
                  </div>
                </Link>

                {/* Navigation Links */}
                <div className="flex-1 overflow-y-auto p-2 space-y-3">
                  {ACADEMIC_MANAGER_NAV_SECTIONS.map((section) => (
                    <div key={section.title} className="space-y-0.5">
                      <p className="px-3 pt-1 pb-0.5 text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/55 dark:text-slate-400">
                        {section.title}
                      </p>
                      {section.items.map((item) => {
                        const Icon = iconMap[item.iconName] || LayoutDashboard;
                        const isActive =
                          pathname === item.route ||
                          (item.route !== '/academic-manager/dashboard' && pathname.startsWith(item.route));
                        return (
                          <Link
                            key={item.id}
                            href={item.route}
                            onClick={() => setMenuOpen(false)}
                            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                              isActive
                                ? 'bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                                : 'text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#1E293B]'
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Sign Out */}
                <div className="p-2 border-t-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFBEB] dark:bg-[#0B1221] shrink-0">
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-black text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
      {/* Spacer so fixed top bar never overlaps page content */}
      <div className="h-14 sm:h-16 shrink-0" />
      <NotificationDrawer isOpen={notifOpen} onClose={() => setNotifOpen(false)} />
    </>
  );
}

export default function AcademicManagerAppShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthRbacProvider>
      <CollegeProvider>
        <ToastProvider>
          <div
            className="min-h-screen bg-[#FFFBEB] text-[#0D1B3E] font-sans antialiased w-full max-w-full overflow-x-hidden relative flex flex-col"
            suppressHydrationWarning
          >
            <AcademicManagerHeader />
            <main className="flex-1 p-3 sm:p-5 md:p-6 lg:p-8 w-full min-w-0">{children}</main>
          </div>
        </ToastProvider>
      </CollegeProvider>
    </AuthRbacProvider>
  );
}
