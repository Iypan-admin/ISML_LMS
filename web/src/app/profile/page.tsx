"use client";

import React, { useState, useEffect } from 'react';
import { DefaultAvatar } from '@/components/common/DefaultAvatar';
import { useRouter } from 'next/navigation';
import {
  User,
  Mail,
  Phone,
  BookOpen,
  Lock,
  Save,
  CheckCircle2,
  AlertCircle,
  LogOut,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { getTabToken } from '@/lib/tabSession';

interface ProfileState {
  fullName: string;
  email: string;
  phone: string;
  courseBatch: string;
  profileCompletionPct: number;
  avatarUrl: string;
  rollNo: string;
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileState>(() => {
    const fallback: ProfileState = {
      fullName: 'Student',
      email: '',
      phone: '',
      courseBatch: 'Not assigned',
      profileCompletionPct: 0,
      avatarUrl: '',
      gender: '',
      dateOfBirth: '',
      bloodGroup: '',
      nationality: '',
      educationLevel: '',
      learningGoal: '',
      addressLine: '',
      city: '',
      state: '',
      pincode: '',
      parentName: '',
      parentRelation: '',
      parentPhone: '',
      parentEmail: '',
      rollNo: '',
    };
    if (typeof window === 'undefined') return fallback;
    try {
      const uRaw = localStorage.getItem('isml_user');
      const u = uRaw ? JSON.parse(uRaw) : {};
      const cRaw = localStorage.getItem('isml_retail_profile_cache');
      const c = cRaw ? JSON.parse(cRaw) : {};
      const p = c?.profile || c || {};
      const ec = c?.emergencyContact || {};
      const cu = c?.user || {};
      return {
        ...fallback,
        fullName:
          u.name ||
          [cu.firstName || u.firstName, cu.lastName || u.lastName].filter(Boolean).join(' ').trim() ||
          p.fullName ||
          'Student',
        email: cu.email || u.email || p.email || '',
        phone: cu.phone || u.phone || u.mobile || p.phone || '',
        avatarUrl: p.avatarUrl || '',
        gender: p.gender || '',
        dateOfBirth: p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '',
        bloodGroup: p.bloodGroup || '',
        nationality: p.nationality || '',
        educationLevel: p.educationLevel || '',
        learningGoal: p.learningGoal || '',
        addressLine: p.addressLine || p.address || '',
        city: p.city || '',
        state: p.state || '',
        pincode: p.pincode || '',
        parentName: ec.name || p.parentName || '',
        parentRelation: ec.relationship || p.parentRelation || '',
        parentPhone: ec.phone || p.parentPhone || '',
        parentEmail: ec.email || p.parentEmail || '',
        courseBatch: c?.enrolledCourse?.name || fallback.courseBatch,
        profileCompletionPct:
          typeof p.profileCompletionPct === 'number' ? p.profileCompletionPct : 0,
      };
    } catch {
      return fallback;
    }
  });

  const [fullNameInput, setFullNameInput] = useState('Student');
  const [phoneInput, setPhoneInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showSignOutModal, setShowSignOutModal] = useState(false);

  useEffect(() => {
    // 1. Load initial user info from localStorage
    try {
      const stored = localStorage.getItem('isml_user');
      if (stored) {
        const u = JSON.parse(stored);
        const nameFromStorage =
          u.name ||
          [u.firstName, u.lastName].filter(Boolean).join(' ').trim() ||
          'Student';
        const phoneFromStorage = u.phone || u.mobile || '';
        const emailFromStorage = u.email || '';

        setProfile((prev) => ({
          ...prev,
          fullName: nameFromStorage,
          email: emailFromStorage || prev.email,
          phone: phoneFromStorage || prev.phone,
        }));
        setFullNameInput(nameFromStorage);
        setPhoneInput(phoneFromStorage);
      }
    } catch {
      // Ignore malformed localStorage
    }

    const token = getTabToken();
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};

    // 2. Fetch retail status (user phone, profile completion %, gender, avatarUrl, enrolledCourse)
    if (token) {
      fetch('/api/portals/retail-status', { headers, cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          const data = json?.data || json;
          if (data && typeof data === 'object') {
            const u = data.user || {};
            const p = data.profile || {};
            const course = data.enrolledCourse;
            const apiName =
              [u.firstName || p.firstName, u.lastName || p.lastName].filter(Boolean).join(' ').trim() ||
              p.fullName ||
              '';
            const apiPhone = u.phone || p.phone || '';
            const apiEmail = u.email || p.email || '';
            const apiCompletion =
              typeof p.profileCompletionPct === 'number'
                ? p.profileCompletionPct
                : typeof data.profileCompletionPct === 'number'
                  ? data.profileCompletionPct
                  : undefined;

            const ec = data.emergencyContact || {};
            setProfile((prev) => ({
              ...prev,
              fullName: apiName || prev.fullName,
              email: apiEmail || prev.email,
              phone: apiPhone || prev.phone,
              avatarUrl: p.avatarUrl || prev.avatarUrl,
              gender: p.gender || prev.gender,
              dateOfBirth: p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : prev.dateOfBirth,
              bloodGroup: p.bloodGroup || prev.bloodGroup,
              nationality: p.nationality || prev.nationality,
              educationLevel: p.educationLevel || prev.educationLevel,
              learningGoal: p.learningGoal || prev.learningGoal,
              addressLine: p.addressLine || p.address || prev.addressLine,
              city: p.city || prev.city,
              state: p.state || prev.state,
              pincode: p.pincode || prev.pincode,
              parentName: ec.name || prev.parentName,
              parentRelation: ec.relationship || prev.parentRelation,
              parentPhone: ec.phone || prev.parentPhone,
              parentEmail: ec.email || prev.parentEmail,
              courseBatch: course?.name || prev.courseBatch,
              profileCompletionPct: apiCompletion ?? prev.profileCompletionPct,
            }));
            if (apiName) setFullNameInput(apiName);
            if (apiPhone) setPhoneInput(apiPhone);
          }
        })
        .catch(() => {});
    }

    // 3. Fetch student academic profile (course / batch, rollNo, avatar)
    fetch('/api/portals/student/profile', { headers })
      .then((r) => r.json())
      .then((json) => {
        if (json?.status === 'success' && json?.data) {
          const d = json.data;
          const courseParts = [d.enrolledCourse, d.subLevel, d.batchName].filter(Boolean);
          const courseBatchLabel =
            courseParts.length > 0 ? courseParts.join(' • ') : 'Not assigned';

          setProfile((prev) => ({
            ...prev,
            fullName: d.name || prev.fullName,
            email: d.email || prev.email,
            phone: d.phone || prev.phone,
            rollNo: d.rollNo || prev.rollNo,
            avatarUrl: d.avatarUrl || prev.avatarUrl,
            courseBatch: courseBatchLabel,
          }));
          if (d.name) setFullNameInput(d.name);
          if (d.phone) setPhoneInput(d.phone);
        }
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);

    const trimmedName = fullNameInput.trim();
    const trimmedPhone = phoneInput.trim();

    if (!trimmedName) {
      setSaveMessage({ type: 'error', text: 'Full Name cannot be empty.' });
      return;
    }

    setSaving(true);
    try {
      const token = getTabToken();
      const res = await fetch('/api/portals/retail-profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          fullName: trimmedName,
          phone: trimmedPhone,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.message || 'Failed to update profile.');
      }

      // Update localStorage (isml_user) so sidebar/header name updates immediately
      try {
        const stored = localStorage.getItem('isml_user');
        const parsed = stored ? JSON.parse(stored) : {};
        const nameParts = trimmedName.split(/\s+/);
        const updatedUser = {
          ...parsed,
          name: trimmedName,
          firstName: nameParts[0] || '',
          lastName: nameParts.slice(1).join(' '),
          phone: trimmedPhone,
        };
        localStorage.setItem('isml_user', JSON.stringify(updatedUser));
        window.dispatchEvent(new Event('storage'));
      } catch {
        // Ignore storage write errors
      }

      setProfile((prev) => ({
        ...prev,
        fullName: trimmedName,
        phone: trimmedPhone,
      }));
      setSaveMessage({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err: any) {
      setSaveMessage({
        type: 'error',
        text: err?.message || 'Could not save changes. Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const completionPct = Math.min(100, Math.max(0, profile.profileCompletionPct || 0));

  return (
    <div className="w-full min-h-full space-y-6 pb-10 px-3 sm:px-6 overflow-x-hidden">
      {/* Full-Width Mild-Colored Header Banner */}
      <div className="w-full bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 border border-blue-100 rounded-2xl p-5 sm:p-7 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-blue-200 bg-white shrink-0 shadow-xs">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.fullName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <DefaultAvatar gender={profile.gender} />
              )}
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-100/70 px-2.5 py-0.5 rounded-full mb-1.5">
                <User className="w-3.5 h-3.5" />
                <span>My Profile</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
                {profile.fullName}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5 break-all">
                {profile.email || 'Student Account'}
                {profile.rollNo ? ` • ${profile.rollNo}` : ''}
              </p>
            </div>
          </div>

          {/* Profile Completion Pill + Edit Wizard Link */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
            <a
              href="/student/complete-profile"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <span>Edit Full Profile</span>
            </a>
            <div className="w-full sm:w-auto sm:min-w-[220px] bg-white/90 border border-blue-100 rounded-xl px-4 py-3 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
              <span className="inline-flex items-center gap-1 text-blue-700">
                <Sparkles className="w-3.5 h-3.5" />
                Profile Completion
              </span>
              <span className="text-slate-900 font-bold">{completionPct}%</span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>
          </div>
        </div>
      </div>

      {/* Full-Width Content Grid */}
      <div className="w-full grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Account Overview & Sign Out */}
        <div className="w-full bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Account Overview
            </h2>

            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-400" /> Full Name
                </span>
                <p className="font-semibold text-slate-900 mt-1">{profile.fullName}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" /> Email Address
                </span>
                <p className="font-semibold text-slate-900 mt-1 break-all">
                  {profile.email || '—'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" /> Mobile Number
                </span>
                <p className="font-semibold text-slate-900 mt-1">
                  {profile.phone || 'Not provided'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50/50 border border-blue-100">
                <span className="text-xs font-medium text-blue-700 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-blue-600" /> Course / Batch
                </span>
                <p className="font-semibold text-slate-900 mt-1">{profile.courseBatch}</p>
              </div>
            </div>
          </div>

          {/* Sign Out */}
          <div className="relative pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowSignOutModal(!showSignOutModal)}
              className="w-full py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Sign Out of Portal
            </button>

            {showSignOutModal && (
              <div className="absolute bottom-full left-0 right-0 mb-2.5 p-4 bg-white rounded-2xl border border-rose-200 shadow-xl z-40 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-rose-100 text-rose-600 shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="text-left">
                    <h4 className="text-xs font-bold text-slate-900">Sign Out of Portal?</h4>
                    <p className="text-[11px] text-slate-500">Are you sure you want to log out?</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowSignOutModal(false)}
                    className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push('/login')}
                    className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Editable Profile Form */}
        <div className="lg:col-span-2 w-full bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 shadow-2xs">
          <div className="border-b border-slate-100 pb-4 mb-6">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Personal Information
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Update your Full Name and Mobile Number. Your Email address is locked for account security.
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Full Name (Editable) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="fullName"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="fullName"
                    type="text"
                    value={fullNameInput}
                    onChange={(e) => setFullNameInput(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full pl-10 pr-4 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              {/* Mobile Number (Editable) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="phone"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="phone"
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="Enter your mobile number"
                    className="w-full pl-10 pr-4 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>
            </div>

            {/* Email (Strictly Read-Only) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Email Address
                </label>
                <span
                  title="Email cannot be changed"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full"
                >
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              </div>
              <div className="relative" title="Email cannot be changed">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  value={profile.email}
                  disabled
                  readOnly
                  title="Email cannot be changed"
                  className="w-full pl-10 pr-4 py-2.5 text-sm text-slate-500 bg-slate-100 border border-slate-200 rounded-xl cursor-not-allowed"
                />
              </div>
            </div>

            {/* Course / Batch (Read-Only) */}
            <div className="space-y-1.5">
              <label
                htmlFor="courseBatch"
                className="block text-xs font-semibold text-slate-700"
              >
                Course / Batch
              </label>
              <div className="relative">
                <BookOpen className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="courseBatch"
                  type="text"
                  value={profile.courseBatch}
                  disabled
                  readOnly
                  className="w-full pl-10 pr-4 py-2.5 text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl cursor-not-allowed"
                />
              </div>
            </div>

            {saveMessage && (
              <div
                className={`flex items-center gap-2 p-3 rounded-xl text-xs font-medium border ${
                  saveMessage.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                {saveMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{saveMessage.text}</span>
              </div>
            )}

            {/* Read-only summary; use Edit Full Profile to update onboarding details */}
          </form>
        </div>
      </div>

      {/* Complete Onboarding Details (Wizard-style mild pastel cards) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 sm:p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-700">
            Personal &amp; Academic
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Date of Birth</dt>
              <dd className="font-semibold text-slate-800">{profile.dateOfBirth || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Gender</dt>
              <dd className="font-semibold text-slate-800">{profile.gender || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Blood Group</dt>
              <dd className="font-semibold text-slate-800">{profile.bloodGroup || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Nationality</dt>
              <dd className="font-semibold text-slate-800">{profile.nationality || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Education</dt>
              <dd className="font-semibold text-slate-800">{profile.educationLevel || '—'}</dd>
            </div>
            <div className="pt-1 border-t border-indigo-100">
              <dt className="text-slate-500 mb-0.5">Learning Goal</dt>
              <dd className="font-medium text-slate-800">{profile.learningGoal || '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border border-sky-100 bg-sky-50/40 p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-sky-700">
            Residential Address
          </h3>
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-slate-500 mb-0.5">Street / Area</dt>
              <dd className="font-semibold text-slate-800">{profile.addressLine || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">City</dt>
              <dd className="font-semibold text-slate-800">{profile.city || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">State</dt>
              <dd className="font-semibold text-slate-800">{profile.state || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Pincode</dt>
              <dd className="font-semibold text-slate-800">{profile.pincode || '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700">
            Guardian &amp; Emergency
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Guardian Name</dt>
              <dd className="font-semibold text-slate-800">{profile.parentName || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Relationship</dt>
              <dd className="font-semibold text-slate-800">{profile.parentRelation || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Phone</dt>
              <dd className="font-semibold text-slate-800">{profile.parentPhone || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Email</dt>
              <dd className="font-semibold text-slate-800 break-all">{profile.parentEmail || '—'}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
