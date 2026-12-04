// ============================================================================
// AiYpan — SALES MANAGER APP SHELL & LAYOUT
// Premium Responsive Sidebar, Topbar, Campus Scoper & Quick Registration Triggers
// ============================================================================

"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  UserPlus,
  UserCheck,
  KanbanSquare,
  CalendarDays,
  GraduationCap,
  School,
  QrCode,
  CreditCard,
  BarChart3,
  Building2,
  Lock,
  PhoneCall,
  Search,
  Sparkles,
  ArrowUpRight,
  LogOut,
  Menu,
  X,
  ChevronDown,
  Bell,
} from 'lucide-react';
import NotificationDrawer from '@/components/super-admin/layout/NotificationDrawer';
import { SALES_MANAGER_NAV_SECTIONS, SalesMenuItem } from '@/config/salesManagerMenu';
import { useCollege, OVERALL_COLLEGE_ID } from '@/context/CollegeContext';
import { ToastProvider, useToast } from '@/context/ToastContext';
import { CollegeProvider } from '@/context/CollegeContext';
import { AuthRbacProvider } from '@/context/AuthRbacContext';

const iconMap: Record<string, React.ElementType> = {
  LayoutDashboard,
  Users,
  UserPlus,
  UserCheck,
  KanbanSquare,
  CalendarDays,
  GraduationCap,
  School,
  QrCode,
  CreditCard,
  BarChart3,
  Building2,
  Lock,
};

export function SalesManagerSidebar({ onClose, isMobile = false }: { onClose?: () => void; isMobile?: boolean }) {
  const pathname = usePathname();
  const { selectedCollege, isOverall, isSchoolMode, labels } = useCollege();

  const [isNotificationOpen, setIsNotificationOpen] = useState(false);

  return (
    <aside
      className={
        isMobile
          ? "w-72 bg-[#0B2447] text-white flex flex-col h-full border-r border-[#1E3A8A] select-none shadow-2xl font-sans"
          : "hidden lg:flex flex-col w-72 bg-[#0B2447] text-white border-r border-[#1E3A8A] fixed left-0 top-0 bottom-0 z-40 shadow-xl overflow-hidden font-sans select-none"
      }
    >
      {/* 1. Header & Logo */}
      <div className="px-4 py-3 bg-[#071730] border-b border-[#1E3A8A] flex items-center justify-between shrink-0">
        <Link href="/sales-manager/dashboard" className="flex items-center gap-2.5">
          <img src="/logo.png" alt="AiYpan" className="w-8 h-8 rounded-lg object-cover shrink-0" />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-sm text-white tracking-tight">AiYpan</span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-[#0052CC] text-white tracking-wider">
                ADMISSION & SALES
              </span>
            </div>
            <p className="text-[10px] text-cyan-200/70 font-medium">Admissions & Intake Desk</p>
          </div>
        </Link>
        {onClose && (
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 lg:hidden cursor-pointer"
            aria-label="Close Sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* 2. Institutional Scope Header */}
      <div className="px-4 py-2.5 bg-[#071730]/60 border-b border-[#1E3A8A] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="p-1.5 rounded-lg bg-[#0052CC]/20 border border-cyan-500/30 text-cyan-400 shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div className="truncate">
            <p className="text-[10px] text-cyan-400 uppercase tracking-wider font-extrabold flex items-center gap-1">
              <span>Campus Scope</span>
            </p>
            <p className="text-xs font-bold text-slate-100 truncate">
              {isOverall ? 'Overall Network' : selectedCollege?.name || 'Central Network'}
            </p>
          </div>
        </div>
      </div>

      {/* 3. Navigation Sections */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 custom-scrollbar">
        {SALES_MANAGER_NAV_SECTIONS.map((section, sIdx) => (
          <div key={sIdx} className="space-y-1">
            <h3 className="px-3 text-[10px] font-black uppercase tracking-wider text-slate-400">
              {section.title}
            </h3>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = iconMap[item.iconName] || LayoutDashboard;
                const isActive = pathname === item.path || (item.path !== '/sales-manager/dashboard' && pathname.startsWith(item.path));

                const [isNotificationOpen, setIsNotificationOpen] = useState(false);

  return (
                  <Link
                    key={item.path}
                    href={item.path}
                    onClick={onClose}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all group ${isActive
                        ? 'bg-[#0052CC] text-white shadow-md shadow-blue-950/50 border-l-4 border-cyan-400 font-bold'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                      }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 transition-colors ${isActive ? 'text-cyan-200' : 'text-slate-400 group-hover:text-white'}`} />
                      <span className="truncate">{item.title}</span>
                    </div>
                    {item.badge && (
                      <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${isActive
                          ? 'bg-cyan-400/20 text-cyan-300 border border-cyan-400/30'
                          : 'bg-white/10 text-slate-300 group-hover:bg-white/20'
                        }`}>
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* 5. Sales Officer Profile Footer */}
      <div className="p-3 border-t border-[#1E3A8A] bg-[#071730] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-[#0052CC] text-white border border-cyan-400/30 flex items-center justify-center font-bold text-xs shrink-0">
            KS
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-100 truncate">Karthik Subramanian</p>
            <p className="text-[10px] text-cyan-300/80 truncate">Admissions Lead</p>
          </div>
        </div>
        <button
          onClick={() => {
            if (onClose) onClose();
            try {
              localStorage.removeItem('isml_user');
              localStorage.removeItem('isml_admin_user');
              localStorage.removeItem('isml_token');
              localStorage.clear();
              sessionStorage.clear();
            } catch { }
            window.location.href = '/login';
          }}
          title="Sign Out"
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}

export function SalesManagerHeader({ onOpenMobile }: { onOpenMobile: () => void }) {
  const router = useRouter();
  const {
    selectedCollegeId,
    setSelectedCollegeId,
    filteredInstitutions,
    institutionCategory,
    setInstitutionCategory,
    isOverall,
    selectedCollege,
    isSchoolMode,
  } = useCollege();

  const [isNotificationOpen, setIsNotificationOpen] = useState(false);

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-30 shadow-2xs">
      {/* Mobile Drawer Trigger */}
      <div className="flex items-center gap-2 lg:hidden">
        <button
          onClick={onOpenMobile}
          className="p-2 rounded-xl text-slate-600 hover:bg-slate-100"
          aria-label="Open Navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-extrabold text-sm text-[#0B2447]">Sales Portal</span>
      </div>

      {/* Compact Segment & Campus Dropdowns */}
      <div className="flex items-center gap-2">
        <Link href="/sales-manager/dashboard" className="hidden lg:flex items-center gap-2 pr-2 border-r border-slate-200">
          <img src="/logo.png" alt="AiYpan" className="w-7 h-7 rounded-lg object-cover shrink-0" />
          <span className="font-black text-sm text-[#0B2447] tracking-tight">AiYpan</span>
        </Link>
        <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200/80">
        <select
          id="sm-header-segment-select"
          value={institutionCategory}
          onChange={(e) => setInstitutionCategory(e.target.value as 'ALL' | 'COLLEGE' | 'SCHOOL')}
          className={`px-2 py-1 rounded-lg text-[11px] font-bold outline-none cursor-pointer border transition-colors ${institutionCategory === 'COLLEGE'
              ? 'bg-[#0052CC] text-white border-[#0052CC]'
              : institutionCategory === 'SCHOOL'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : institutionCategory === 'RETAIL'
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-slate-800 text-white border-slate-800'
            }`}
          title="Select Segment"
        >
          <option value="ALL" className="bg-white text-slate-800">All</option>
          <option value="COLLEGE" className="bg-white text-slate-800">College</option>
          <option value="SCHOOL" className="bg-white text-slate-800">School</option>
        </select>

        {institutionCategory !== 'ALL' && (
          <select
            id="sm-header-college-select"
            value={selectedCollegeId}
            onChange={(e) => setSelectedCollegeId(e.target.value)}
            className="bg-white border border-slate-200/80 rounded-lg px-2 py-1 text-slate-700 font-semibold text-[11px] outline-none cursor-pointer truncate max-w-[110px] sm:max-w-[180px] lg:max-w-[220px]"
            title={`Select ${isSchoolMode ? 'School' : 'College'} Scope`}
          >
            <option value={OVERALL_COLLEGE_ID}>
              {isSchoolMode ? 'All Schools' : 'All Colleges'}
            </option>
            {filteredInstitutions.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name}
              </option>
            ))}
          </select>
        )}
        </div>
      </div>

      {/* Right Actions: Notifications & Admissions Lead Badge */}
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          onClick={() => setIsNotificationOpen(true)}
          className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-[#0052CC] transition-colors cursor-pointer"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 pl-1">
          <div className="w-8 h-8 rounded-full bg-blue-100 text-[#0052CC] font-bold text-xs flex items-center justify-center">
            CRM
          </div>
          <div className="text-left">
            <p className="text-xs font-bold text-slate-800 leading-tight">Admissions Helpdesk</p>
            <p className="text-[10px] text-slate-500 leading-tight">+91 98401 22334</p>
          </div>
        </div>
      </div>
      <NotificationDrawer isOpen={isNotificationOpen} onClose={() => setIsNotificationOpen(false)} />
    </header>
  );
}

export default function SalesManagerAppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const [isNotificationOpen, setIsNotificationOpen] = useState(false);

  return (
    <CollegeProvider>
      <ToastProvider>
        <AuthRbacProvider>
          <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased w-full max-w-full overflow-x-hidden relative" suppressHydrationWarning>
            {/* Desktop Fixed Sidebar */}
            <SalesManagerSidebar />

            {/* Mobile Drawer */}
            {mobileOpen && (
              <div className="fixed inset-0 z-50 lg:hidden flex">
                <div
                  className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
                  onClick={() => setMobileOpen(false)}
                />
                <div className="relative w-72 max-w-full h-full z-10 animate-in slide-in-from-left duration-200">
                  <SalesManagerSidebar onClose={() => setMobileOpen(false)} isMobile={true} />
                </div>
              </div>
            )}

            {/* Main Application Area (Padded on Desktop for Fixed Sidebar) */}
            <div className="flex-1 flex flex-col min-w-0 w-full max-w-full min-h-screen pb-24 lg:pb-0 lg:pl-72 overflow-x-hidden">
              <SalesManagerHeader onOpenMobile={() => setMobileOpen(true)} />
              <main className="flex-1 p-4 sm:p-6 lg:p-8 w-full w-full min-w-0 overflow-x-hidden">
                {children}
              </main>
            </div>
          </div>
        </AuthRbacProvider>
      </ToastProvider>
    </CollegeProvider>
  );
}
