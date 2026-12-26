"use client";

import React, { useState, useEffect } from 'react';
import {
  User,
  Mail,
  Lock,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Sparkles,
  KeyRound,
  ShieldCheck,
  Building2,
  BadgeCheck,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { getTabToken, getTabUser, performSecureLogout } from '@/lib/tabSession';

export default function AcademicManagerProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState({
    name: 'Academic Coordinator',
    email: '—',
    role: 'ACADEMIC_MANAGER',
    department: 'Academic Operations',
    status: 'ACTIVE',
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwError, setPwError] = useState('');

  useEffect(() => {
    try {
      const u = getTabUser();
      if (u) {
        const name = String(
          u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || 'Academic Coordinator'
        ).trim();
        setProfile({
          name,
          email: String(u.email || '—'),
          role: String(u.role || 'ACADEMIC_MANAGER'),
          department: String(u.department || 'Academic Operations'),
          status: String(u.status || 'ACTIVE'),
        });
      }
    } catch {
      // ignore storage errors
    } finally {
      setLoading(false);
    }
  }, []);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSuccess('');
    setPwError('');

    if (!currentPassword || !newPassword) {
      setPwError('Please enter your current and new password.');
      return;
    }
    if (newPassword.length < 6) {
      setPwError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }

    setPwSaving(true);
    try {
      const token = getTabToken() || '';
      const res = await fetch('/api/portals/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPwError(json?.error || json?.message || 'Failed to update password.');
      } else {
        setPwSuccess('Password updated successfully.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch {
      setPwError('Network error while updating password.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleSignOut = async () => {
    await performSecureLogout();
    router.push('/login');
  };

  const initials =
    profile.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'AC';

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] p-4 sm:p-6 space-y-5 animate-pulse">
        <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-5 shadow-[3px_3px_0px_#0D1B3E] h-28" />
      </div>
    );
  }

  return (
    <div className="w-full min-h-full bg-[#FFFBEB] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100 space-y-6 pb-10 pt-2 px-1 sm:px-4 overflow-x-hidden">
      {/* Hero Profile Card */}
      <div className="w-full bg-[#FEF9E7] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-2xl p-4 sm:p-7 shadow-[3px_3px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 border-[#0D1B3E] bg-[#F59E0B] text-[#0D1B3E] flex items-center justify-center text-xl sm:text-2xl font-black shrink-0 shadow-[2px_2px_0px_#0D1B3E]">
            {initials}
          </div>
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D1B3E] bg-[#FEF3C7] border-2 border-[#0D1B3E] px-2.5 py-0.5 rounded-full mb-1.5 shadow-[1px_1px_0px_#0D1B3E]">
              <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>ACADEMIC MANAGER PROFILE</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black tracking-tight truncate">{profile.name}</h1>
            <p className="text-xs sm:text-sm font-semibold text-[#0D1B3E]/70 dark:text-slate-400 truncate">
              {profile.email}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-emerald-100 text-emerald-900 text-xs font-black shadow-[2px_2px_0px_#0D1B3E]">
            <BadgeCheck className="w-4 h-4" />
            {profile.status}
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-black shadow-[2px_2px_0px_#0D1B3E] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Academic Manager Details */}
        <div className="lg:col-span-2 bg-[#FFFDF5] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-2xl p-4 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] space-y-4 h-fit">
          <div className="flex items-center gap-2 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155] pb-3">
            <User className="w-5 h-5 text-[#F59E0B]" />
            <h2 className="text-base font-black">Account &amp; Role Details</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3 rounded-xl border-2 border-[#0D1B3E]/15 dark:border-[#334155] bg-[#FFFBEB] dark:bg-[#1E293B]">
              <p className="text-[11px] font-bold text-[#0D1B3E]/60 dark:text-slate-400 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" /> Email Address
              </p>
              <p className="text-sm font-black mt-1 truncate">{profile.email}</p>
            </div>

            <div className="p-3 rounded-xl border-2 border-[#0D1B3E]/15 dark:border-[#334155] bg-[#FFFBEB] dark:bg-[#1E293B]">
              <p className="text-[11px] font-bold text-[#0D1B3E]/60 dark:text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> Role
              </p>
              <p className="text-sm font-black mt-1">{profile.role}</p>
            </div>

            <div className="sm:col-span-2 p-3 rounded-xl border-2 border-[#0D1B3E]/15 dark:border-[#334155] bg-[#FFFBEB] dark:bg-[#1E293B]">
              <p className="text-[11px] font-bold text-[#0D1B3E]/60 dark:text-slate-400 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" /> Department
              </p>
              <p className="text-sm font-black mt-1">{profile.department}</p>
            </div>
          </div>
        </div>

        {/* Right: Change Password */}
        <div className="bg-[#FFFDF5] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-2xl p-4 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] h-fit space-y-4">
          <div className="flex items-center gap-2 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155] pb-3">
            <KeyRound className="w-5 h-5 text-[#F59E0B]" />
            <h2 className="text-base font-black">Change Password</h2>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold mb-1">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="w-full px-3 py-2 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFBEB] dark:bg-[#1E293B] text-xs font-semibold outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFBEB] dark:bg-[#1E293B] text-xs font-semibold outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Confirm New Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full px-3 py-2 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFBEB] dark:bg-[#1E293B] text-xs font-semibold outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            {pwError && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-700 text-xs font-bold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{pwError}</span>
              </div>
            )}

            {pwSuccess && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{pwSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={pwSaving}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] text-xs font-black shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              <span>{pwSaving ? 'Updating Password...' : 'Update Password'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
