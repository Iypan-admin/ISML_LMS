"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { 
  LayoutDashboard, 
  BookOpen, 
  Video, 
  Headphones, 
  Menu, 
  X, 
  PlaySquare, 
  Film, 
  FileCheck2, 
  GraduationCap, 
  BarChart3, 
  CalendarCheck, 
  Award, 
  MessageSquare, 
  Briefcase, 
  Bell, 
  User,
  ShieldCheck,
  LogOut,
  AlertTriangle,
  Compass
} from 'lucide-react';
const currentStudent = {
  collegeName: 'AiYpan',
  enrolledCourse: 'Language Program',
};

const primaryMobileItems = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Curriculum', href: '/student/curriculum', icon: BookOpen },
  { name: 'Live', href: '/live-classes', icon: Video, badge: 'LIVE' },
  { name: 'Tasks', href: '/assignments', icon: FileCheck2 },
];

const secondaryMobileItems = [
  { name: 'Speaking Practice (AI)', href: '/speaking-practice', icon: Headphones },
  { name: 'Class Recordings', href: '/live-classes#my-recordings', icon: Film },
  { name: 'Exams & Tests', href: '/exams', icon: GraduationCap },
  { name: 'Doubt Support', href: '/doubts', icon: MessageSquare },
  { name: 'Certificate', href: '/certificate', icon: Award },
  { name: 'Career Portal', href: '/student/career', icon: Briefcase },
  { name: 'Fees & Plan', href: '/student/fees', icon: ShieldCheck },
  { name: 'Profile & Settings', href: '/profile', icon: User },
];

export default function MobileNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showSignOutPopover, setShowSignOutPopover] = useState(false);

  // Auto-close drawer whenever page navigation occurs
  useEffect(() => {
    setDrawerOpen(false);
    setShowSignOutPopover(false);
  }, [pathname]);

  if (pathname === '/login') return null;

  return (
    <>
      {/* Mobile Drawer Overlay & Content */}
      {drawerOpen && (
        <>
          <div 
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 lg:hidden"
            onClick={() => setDrawerOpen(false)}
          />

          {/* Slide-Up More Menu Drawer */}
          <div 
            className="fixed bottom-16 left-0 right-0 bg-[#0B2447] text-white rounded-t-2xl z-50 lg:hidden max-h-[75vh] flex flex-col shadow-2xl border-t border-[#1E3A8A] overflow-hidden"
          >
            <div className="p-4 border-b border-[#1E3A8A] flex items-center justify-between bg-[#071730] rounded-t-2xl shrink-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <div>
                  <p className="text-xs font-bold text-white">{currentStudent.collegeName}</p>
                  <p className="text-[10px] text-slate-300">{currentStudent.enrolledCourse}</p>
                </div>
              </div>
              <button 
                onClick={() => setDrawerOpen(false)} 
                className="p-1.5 rounded-lg bg-white/10 text-slate-300 hover:text-white"
                title="Close Menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-2 gap-2.5">
              {secondaryMobileItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-lg text-xs font-medium border ${
                      isActive 
                        ? 'bg-[#0052CC] border-cyan-400 text-white font-bold' 
                        : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-cyan-400'}`} />
                    <span className="truncate">{item.name}</span>
                  </Link>
                );
              })}
            </div>

            {/* Mobile Drawer Footer with Sign Out Button & Popover */}
            <div className="p-3 border-t border-[#1E3A8A] bg-[#071730] shrink-0 relative">
              <button
                onClick={() => setShowSignOutPopover(!showSignOutPopover)}
                className="w-full py-2.5 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 border border-rose-500/30 transition-all cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out of Portal</span>
              </button>

              {/* ðŸ”´ COMPACT FLOATING SIGN OUT POPOVER */}
              {showSignOutPopover && (
                <div className="absolute bottom-full left-3 right-3 mb-2 p-3.5 bg-white text-slate-900 rounded-2xl border border-rose-200 shadow-2xl z-50 space-y-2.5 font-sans animate-in fade-in slide-in-from-bottom-2 duration-150">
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
                      onClick={() => setShowSignOutPopover(false)}
                      className="flex-1 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        setDrawerOpen(false);
                        try {
                          localStorage.removeItem('isml_user');
                          localStorage.removeItem('isml_student_profile');
                          localStorage.removeItem('isml_token');
                          sessionStorage.clear();
                        } catch {}
                        window.location.href = '/login';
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
        </>
      )}

      {/* Sticky Bottom Navigation Bar (Modern Native App Style) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-xl border-t border-slate-200/90 z-40 lg:hidden flex items-center justify-around px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(15,23,42,0.08)]"
      >
        {primaryMobileItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href ||
            (item.href !== '/dashboard' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setDrawerOpen(false)}
              className={`flex flex-col items-center justify-center min-w-[60px] py-1.5 px-2.5 rounded-2xl transition-all active:scale-95 relative ${
                isActive
                  ? 'bg-blue-50 text-[#0052CC] font-bold'
                  : 'text-slate-500 hover:text-slate-800 font-medium'
              }`}
            >
              {isActive && (
                <span className="absolute -top-1.5 w-6 h-1 rounded-full bg-[#0052CC]" />
              )}
              <Icon className={`w-5 h-5 ${isActive ? 'text-[#0052CC]' : ''}`} />
              <span className="text-[10px] mt-1 tracking-tight leading-none">{item.name}</span>
              {item.badge && (
                <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              )}
            </Link>
          );
        })}

        {/* More Drawer Trigger Button */}
        <button
          type="button"
          onClick={() => setDrawerOpen(!drawerOpen)}
          className={`flex flex-col items-center justify-center min-w-[60px] py-1.5 px-2.5 rounded-2xl transition-all active:scale-95 cursor-pointer ${
            drawerOpen
              ? 'bg-blue-50 text-[#0052CC] font-bold'
              : 'text-slate-500 hover:text-slate-800 font-medium'
          }`}
        >
          {drawerOpen ? <X className="w-5 h-5 text-[#0052CC]" /> : <Menu className="w-5 h-5" />}
          <span className="text-[10px] mt-1 tracking-tight leading-none">{drawerOpen ? 'Close' : 'More'}</span>
        </button>
      </nav>
    </>
  );
}

