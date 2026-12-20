// ============================================================================
// AiYpan LMS — UNIVERSAL PASSWORD CHANGE VIEW FOR ALL 9 PORTALS
// Supports: Super Admin, Academic Manager, Finance Manager, Sales Manager,
// College Admin, School Admin, Tutor, Student, Parent
// ============================================================================

"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import { useToast } from '@/context/ToastContext';

interface ChangePasswordViewProps {
  portalRole: string; // e.g. 'SUPER_ADMIN', 'ACADEMIC_MANAGER', 'FINANCE_MANAGER', etc.
  portalTitle: string; // e.g. 'Super Admin Portal', 'Academic Manager Hub', etc.
  defaultBreadcrumbParent?: string;
  accentColor?: string; // e.g. '#0052CC', '#0B2447', etc.
}

export default function UniversalChangePasswordView({
  portalRole,
  portalTitle,
  defaultBreadcrumbParent = 'Security & Profile',
  accentColor = '#0052CC',
}: ChangePasswordViewProps) {
  const router = useRouter();
  const { showSuccess, showError } = useToast();

  const [currentEmail, setCurrentEmail] = useState('');
  const [currentName, setCurrentName] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showOldPwd, setShowOldPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Load current logged in user from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('isml_user');
      if (stored) {
        const u = JSON.parse(stored);
        if (u) {
          setCurrentEmail(u.email || '');
          setCurrentName(u.name || '');
        }
      }
    } catch {}
  }, []);

  // Password Strength Evaluation
  const passwordStrength = React.useMemo(() => {
    if (!newPassword) return { score: 0, label: 'Empty', color: 'bg-slate-200' };
    let score = 0;
    if (newPassword.length >= 8) score += 1;
    if (/[A-Z]/.test(newPassword)) score += 1;
    if (/[0-9]/.test(newPassword)) score += 1;
    if (/[^A-Za-z0-9]/.test(newPassword)) score += 1;

    if (score <= 1) return { score: 25, label: 'Weak', color: 'bg-rose-500', textColor: 'text-rose-600' };
    if (score === 2) return { score: 50, label: 'Fair', color: 'bg-amber-500', textColor: 'text-amber-600' };
    if (score === 3) return { score: 75, label: 'Good', color: 'bg-blue-500', textColor: 'text-blue-600' };
    return { score: 100, label: 'Strong', color: 'bg-emerald-500', textColor: 'text-emerald-600' };
  }, [newPassword]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!oldPassword) {
      setErrorMsg('Please enter your current old password.');
      return;
    }
    if (!newPassword) {
      setErrorMsg('Please enter a new password.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('New password and confirmation password do not match.');
      return;
    }
    if (oldPassword === newPassword) {
      setErrorMsg('New password must be different from your current old password.');
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch('/api/portals/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: currentEmail,
          currentPassword: oldPassword,
          newPassword,
          confirmPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok || data.status === 'error') {
        throw new Error(data.message || 'Failed to update password');
      }

      setSuccessMsg(data.message || 'Password updated successfully!');
      showSuccess('Password updated successfully! Your account credentials have been synchronized.');

      // Also update localStorage so subsequent local checks pass
      try {
        const stored = localStorage.getItem('isml_user');
        if (stored) {
          const u = JSON.parse(stored);
          u.hasCustomPassword = true;
          localStorage.setItem('isml_user', JSON.stringify(u));
        }
      } catch {}

      // Reset form fields
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setErrorMsg(err.message || 'An error occurred while updating your password.');
      showError(err.message || 'Failed to change password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100 space-y-6 px-3 sm:px-6 pb-12 font-sans overflow-x-hidden">
      <Breadcrumbs
        items={[
          { label: defaultBreadcrumbParent },
          { label: 'Security & Password Settings' },
        ]}
      />

      {/* Header Banner */}
      <div className="bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 border border-[#0D1B3E] dark:border-[#334155]">
              {portalTitle}
            </span>
            <span className="text-xs text-[#0D1B3E]/40 dark:text-slate-500">•</span>
            <span className="text-xs font-bold text-[#0D1B3E]/80 dark:text-slate-300">
              Account Security & Cryptographic Auth
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-[#0D1B3E] dark:text-slate-100 tracking-tight flex items-center gap-2">
            <KeyRound className="w-6 h-6 text-[#F59E0B]" />
            <span>Change Portal Password</span>
          </h1>
          <p className="text-xs font-medium text-[#0D1B3E]/70 dark:text-slate-300 mt-0.5">
            Update your access credentials. Enforced for institutional integrity and access audit compliance.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto bg-[#FEF9E7] dark:bg-[#1E293B] p-2.5 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
          <div className="w-8 h-8 rounded-full bg-[#EDE9FE] dark:bg-indigo-950/60 text-[#0D1B3E] dark:text-indigo-200 border border-[#0D1B3E] dark:border-[#334155] flex items-center justify-center font-black text-xs shrink-0">
            {currentName ? currentName.charAt(0) : 'U'}
          </div>
          <div className="text-left">
            <p className="text-xs font-black text-[#0D1B3E] dark:text-slate-100 truncate max-w-[160px]">{currentName || 'Verified Admin'}</p>
            <p className="text-[10px] font-mono font-bold text-[#0D1B3E]/70 dark:text-slate-300 truncate max-w-[160px]">{currentEmail || 'admin@AiYpan.edu'}</p>
          </div>
        </div>
      </div>

      {/* Main Password Change Form Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Form Column */}
        <div className="md:col-span-2 bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-6 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-5">
          <div className="pb-3 border-b-2 border-[#0D1B3E]/15 dark:border-[#334155]">
            <h2 className="text-sm font-black text-[#0D1B3E] dark:text-slate-100">Update Credentials</h2>
            <p className="text-xs font-medium text-[#0D1B3E]/70 dark:text-slate-300 mt-0.5">
              Enter your existing password and choose a secure replacement.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-100 dark:bg-rose-950/60 border-2 border-[#0D1B3E] dark:border-rose-700 text-[#0D1B3E] dark:text-rose-200 text-xs flex items-start gap-2.5 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
              <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-black">Error: </span>
                <span className="font-medium">{errorMsg}</span>
              </div>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-[#D1FAE5] dark:bg-emerald-950/60 border-2 border-[#0D1B3E] dark:border-emerald-700 text-[#0D1B3E] dark:text-emerald-200 text-xs flex items-start gap-2.5 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-black">Success: </span>
                <span className="font-medium">{successMsg}</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Account Email (Read-Only) */}
            <div>
              <label className="block text-xs font-black text-[#0D1B3E] dark:text-slate-100 mb-1">
                Account Email ID
              </label>
              <input
                type="text"
                value={currentEmail}
                readOnly
                aria-label="Account Email ID"
                className="w-full px-3.5 py-2.5 bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-mono font-bold text-[#0D1B3E]/75 dark:text-slate-300 cursor-not-allowed select-all"
              />
            </div>

            {/* Old Password */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-black text-[#0D1B3E] dark:text-slate-100">
                  Current (Old) Password <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
              </div>
              <div className="relative">
                <input
                  type={showOldPwd ? 'text' : 'password'}
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Enter current password"
                  required
                  className="w-full pl-3.5 pr-10 py-2.5 bg-[#FFFBEB] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-mono font-bold text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/40 dark:placeholder:text-slate-500 focus:outline-none focus:bg-[#FEF9E7] dark:focus:bg-[#1E293B] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowOldPwd(!showOldPwd)}
                  aria-label={showOldPwd ? 'Hide current password' : 'Show current password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#0D1B3E]/60 dark:text-slate-400 hover:text-[#0D1B3E] dark:hover:text-slate-100 cursor-pointer"
                >
                  {showOldPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div>
              <label className="block text-xs font-black text-[#0D1B3E] dark:text-slate-100 mb-1">
                New Password <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <div className="relative">
                <input
                  type={showNewPwd ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  required
                  className="w-full pl-3.5 pr-10 py-2.5 bg-[#FFFBEB] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-mono font-bold text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/40 dark:placeholder:text-slate-500 focus:outline-none focus:bg-[#FEF9E7] dark:focus:bg-[#1E293B] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd(!showNewPwd)}
                  aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#0D1B3E]/60 dark:text-slate-400 hover:text-[#0D1B3E] dark:hover:text-slate-100 cursor-pointer"
                >
                  {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Strength Meter */}
              {newPassword && (
                <div className="mt-2 space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-[#0D1B3E]/70 dark:text-slate-300">Password Strength:</span>
                    <span className={`font-black ${passwordStrength.textColor}`}>
                      {passwordStrength.label}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${passwordStrength.color}`}
                      style={{ width: `${passwordStrength.score}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Confirm New Password */}
            <div>
              <label className="block text-xs font-black text-[#0D1B3E] dark:text-slate-100 mb-1">
                Confirm New Password <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <div className="relative">
                <input
                  type={showConfirmPwd ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  required
                  className="w-full pl-3.5 pr-10 py-2.5 bg-[#FFFBEB] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-mono font-bold text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/40 dark:placeholder:text-slate-500 focus:outline-none focus:bg-[#FEF9E7] dark:focus:bg-[#1E293B] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPwd(!showConfirmPwd)}
                  aria-label={showConfirmPwd ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#0D1B3E]/60 dark:text-slate-400 hover:text-[#0D1B3E] dark:hover:text-slate-100 cursor-pointer"
                >
                  {showConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-3 border-t-2 border-[#0D1B3E]/15 dark:border-[#334155] flex flex-col sm:flex-row sm:items-center sm:justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setOldPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-[#FEF9E7] hover:bg-[#FEF3C7] dark:bg-[#1E293B] dark:hover:bg-[#334155] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl text-xs font-black text-[#0D1B3E] dark:text-slate-100 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] transition cursor-pointer"
              >
                Reset Fields
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full sm:w-auto px-5 py-2.5 bg-[#F59E0B] hover:bg-[#D97706] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-[#0D1B3E] rounded-xl text-xs font-black transition flex items-center justify-center gap-2 shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] cursor-pointer disabled:opacity-50"
              >
                {isLoading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-[#0D1B3E]/30 border-t-[#0D1B3E] rounded-full animate-spin" />
                    <span>Updating Security Records...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Update Password</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Security Guidance Column */}
        <div className="space-y-4">
          <div className="bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
            <div className="flex items-center gap-2 text-[#0D1B3E] dark:text-slate-100 font-black text-xs uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Password Security Rules</span>
            </div>
            <ul className="text-xs font-medium text-[#0D1B3E]/85 dark:text-slate-300 space-y-2">
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] mt-1.5 shrink-0" />
                <span>Minimum <strong className="font-black text-[#0D1B3E] dark:text-slate-100">6 characters</strong> in length.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] mt-1.5 shrink-0" />
                <span>Include uppercase (A-Z) and numeric digits (0-9).</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] mt-1.5 shrink-0" />
                <span>Never share your password or write it in plain notes.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] mt-1.5 shrink-0" />
                <span>All credential revisions are logged for security compliance.</span>
              </li>
            </ul>
          </div>

          <div className="bg-[#EDE9FE] dark:bg-[#131C31] p-4 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#0D1B3E] dark:text-indigo-300 block">
              Multi-Portal Single Sign-On
            </span>
            <p className="text-xs font-medium text-[#0D1B3E]/85 dark:text-slate-300 leading-relaxed">
              Updating your password here will immediately update your login authentication across both the web portals and mobile clients.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

