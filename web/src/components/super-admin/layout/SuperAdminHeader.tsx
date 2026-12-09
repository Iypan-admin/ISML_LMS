// ============================================================================
// AiYpan LMS — SUPER ADMIN RESPONSIVE HEADER
// Modern Top Navigation with Institution / College Scoping ("Overall" default)
// Fully responsive across Mobile, Tablet, and Desktop viewports
// ============================================================================

"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  Search,
  Bell,
  Building2,
  GraduationCap,
  ShieldCheck,
  User,
  LogOut,
  ChevronDown,
  X,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import { useAuth } from '@/context/AuthRbacContext';
import { useCollege, OVERALL_COLLEGE_ID } from '@/context/CollegeContext';
import { notificationStore } from '@/services/notificationStore';
import { soundNotification } from '@/lib/soundNotification';
import NotificationDrawer from './NotificationDrawer';

export default function SuperAdminHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, logout } = useAuth();
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [mounted, setMounted] = useState<boolean>(false);

  React.useEffect(() => {
    setMounted(true);
    setUnreadCount(notificationStore.getUnreadCount());
    const unsub = notificationStore.subscribe(() => {
      setUnreadCount(notificationStore.getUnreadCount());
    });
    return () => unsub();
  }, []);
  const {
    selectedCollegeId,
    setSelectedCollegeId,
    institutions,
    filteredInstitutions,
    institutionCategory,
    setInstitutionCategory,
    isOverall,
    isSchoolMode,
  } = useCollege();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showNotificationDrawer, setShowNotificationDrawer] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <>
      <header className="fixed lg:sticky top-0 left-0 right-0 lg:left-auto lg:right-auto z-50 bg-white/98 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 py-2.5 shadow-2xs font-sans transition-all w-full">
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          {/* ─── Left: Brand Logo & College Scope ─── */}
          <div className="flex items-center gap-2 sm:gap-3.5 shrink-0">
            <Link
              href="/super-admin/dashboard"
              className="flex items-center gap-2 shrink-0 group focus:outline-none"
            >
              <div className="relative w-7 h-7 sm:w-8 sm:h-8 shrink-0 transition-transform group-hover:scale-105">
                <Image src="/brand/aiypan-icon.png" unoptimized alt="AiYpan Logo" fill sizes="(max-width: 640px) 28px, 32px" className="object-contain" priority />
              </div>
              <div className="hidden sm:flex items-center shrink-0">
                <span className="font-extrabold text-xs sm:text-sm text-[#0B2447] tracking-tight whitespace-nowrap">
                  AiYpan
                </span>
              </div>
            </Link>

            {/* Compact Segment & Campus Dropdowns */}
            <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200/80">
              <select
                id="header-segment-select"
                value={institutionCategory}
                onChange={(e) => setInstitutionCategory(e.target.value as 'ALL' | 'COLLEGE' | 'SCHOOL')}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold outline-none cursor-pointer border transition-colors ${
                  institutionCategory === 'COLLEGE'
                    ? 'bg-[#0052CC] text-white border-[#0052CC]'
                    : institutionCategory === 'SCHOOL'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : String(institutionCategory) === 'RETAIL'
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-slate-800 text-white border-slate-800'
                }`}
                title="Select Segment"
              >
                <option value="ALL" className="bg-white text-slate-800">All</option>
                <option value="COLLEGE" className="bg-white text-slate-800">College</option>
                <option value="SCHOOL" className="bg-white text-slate-800">School</option>
              </select>

              {/* Clean Campus Scope Dropdown */}
              {institutionCategory !== 'ALL' && (
                <select
                  id="header-college-select-desktop"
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

          {/* ─── Center: Desktop Global Search Bar ─── */}
          <div className="hidden lg:flex items-center bg-slate-100/80 border border-slate-200 rounded-xl px-3 py-1.5 w-64 xl:w-80 focus-within:ring-2 focus-within:ring-[#0052CC] focus-within:bg-white transition-all shadow-2xs">
            <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              placeholder="Search students, faculty, courses, fees..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none w-full"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="p-0.5 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* ─── Right: Notifications & Profile ─── */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Notifications Bell */}
            <button
              type="button"
              onClick={() => setShowNotificationDrawer(true)}
              className="relative p-1.5 sm:p-2 rounded-xl text-slate-600 hover:text-[#0052CC] hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
              title="Notifications & Alerts"
            >
              <Bell className="w-4 h-4" />
              {mounted && unreadCount > 0 ? (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-white shadow-xs animate-bounce">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : (
                <span className="absolute top-1 sm:top-1.5 right-1 sm:right-1.5 w-2 h-2 rounded-full bg-slate-300 ring-2 ring-white" />
              )}
            </button>

            {/* User Profile Avatar & Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowProfileMenu(!showProfileMenu)}
                className="flex items-center gap-1.5 sm:gap-2 p-1 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
                title="Account Settings"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#0B2447] to-[#0052CC] text-white flex items-center justify-center font-bold text-xs shadow-2xs border border-white">
                  {currentUser.name.charAt(0)}
                </div>
                <div className="hidden xl:block text-left">
                  <p className="text-xs font-bold text-[#0B2447] leading-none">{currentUser.name}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Super Admin</p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              </button>

              {showProfileMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowProfileMenu(false)}
                  />
                  <div className="absolute right-0 top-full mt-2 w-60 bg-white rounded-2xl border border-slate-200 shadow-2xl p-2 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
                    <div className="p-3 bg-slate-50 rounded-xl mb-1 border border-slate-100">
                      <p className="font-bold text-[#0B2447] text-xs truncate">{currentUser.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{currentUser.email}</p>
                      <div className="mt-1.5 flex items-center gap-1 text-[10px] font-bold text-[#0052CC]">
                        <ShieldCheck className="w-3 text-[#0052CC]" />
                        <span>Central Super Administrator</span>
                      </div>
                    </div>

                    <Link
                      href="/super-admin/institutions"
                      onClick={() => setShowProfileMenu(false)}
                      className="w-full text-left px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors font-medium"
                    >
                      <Building2 className="w-3.5 h-3.5 text-slate-500" />
                      <span>Institutions & Campuses</span>
                    </Link>

                    <Link
                      href="/super-admin/settings"
                      onClick={() => setShowProfileMenu(false)}
                      className="w-full text-left px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors font-medium"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                      <span>System Settings</span>
                    </Link>

                    <div className="my-1 border-t border-slate-100" />

                    <button
                      onClick={logout}
                      className="w-full text-left px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 flex items-center gap-2 font-bold cursor-pointer transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ─── Right-Side Slide-Over Notification Drawer ─── */}
      <NotificationDrawer
        isOpen={showNotificationDrawer}
        onClose={() => setShowNotificationDrawer(false)}
      />
    </>
  );
}
