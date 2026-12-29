"use client";

import React, { useState, useEffect, useLayoutEffect } from 'react';
import { DefaultAvatar } from '@/components/common/DefaultAvatar';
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
  KeyRound,
  ArrowRight,
} from 'lucide-react';
import Link from 'next/link';
import { getTabToken, performSecureLogout } from '@/lib/tabSession';
import { fastCache } from '@/lib/fastCache';

interface ProfileState {
  fullName: string;
  email: string;
  phone: string;
  courseBatch: string;
  profileCompletionPct: number;
  avatarUrl: string;
  rollNo: string;
  gender?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  nationality?: string;
  educationLevel?: string;
  schoolName?: string;
  isAdult?: boolean;
  learningGoal?: string;
  addressLine?: string;
  city?: string;
  state?: string;
  pincode?: string;
  parentName?: string;
  parentRelation?: string;
  parentPhone?: string;
  parentEmail?: string;
}

export default function ProfilePage() {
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
        dateOfBirth: p.dateOfBirth
          ? String(p.dateOfBirth).slice(0, 10)
          : c?.dateOfBirth
            ? String(c.dateOfBirth).slice(0, 10)
            : '',
        bloodGroup: p.bloodGroup || '',
        nationality: p.nationality || '',
        educationLevel: p.educationLevel || c?.schoolOrCollege || '',
        schoolName: p.schoolName || p.schoolOrCollege || p.educationLevel || c?.schoolOrCollege || '',
        learningGoal: p.learningGoal || '',
        addressLine: p.addressLine || p.address || '',
        city: p.city || c?.city || p.addressLine1 || '',
        state: p.state || '',
        pincode: p.pincode || '',
        parentName: ec.name || p.parentName || c?.parentName || '',
        parentRelation: ec.relationship || p.parentRelation || '',
        parentPhone: ec.phone || p.parentPhone || c?.parentPhone || '',
        parentEmail: ec.email || p.parentEmail || c?.parentEmail || '',
        courseBatch:
          [
            typeof c?.enrolledCourse === 'string' ? c.enrolledCourse : c?.enrolledCourse?.name,
            c?.enrolledBatch?.name || c?.batchName,
          ]
            .filter(Boolean)
            .join(' • ') || fallback.courseBatch,
        profileCompletionPct:
          typeof p.profileCompletionPct === 'number'
            ? p.profileCompletionPct
            : typeof c?.profileCompletionPct === 'number'
              ? c.profileCompletionPct
              : typeof c?.profileCompletionPercent === 'number'
                ? c.profileCompletionPercent
                : 0,
      };
    } catch {
      return fallback;
    }
  });

  const [fullNameInput, setFullNameInput] = useState('Student');
  const [cityInput, setCityInput] = useState('');
  const [dateOfBirthInput, setDateOfBirthInput] = useState('');
  const [schoolNameInput, setSchoolNameInput] = useState('');
  const [parentNameInput, setParentNameInput] = useState('');
  const [parentPhoneInput, setParentPhoneInput] = useState('');
  const [parentEmailInput, setParentEmailInput] = useState('');
  const [loading, setLoading] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const raw =
        sessionStorage.getItem('isml_retail_profile_cache') ||
        localStorage.getItem('isml_retail_profile_cache');
      if (!raw) return true;
      const parsed = JSON.parse(raw);
      const hasPhone = Boolean(parsed?.user?.phone || parsed?.profile?.phone || parsed?.phone);
      return !hasPhone;
    } catch {
      return true;
    }
  });

  useLayoutEffect(() => {
    try {
      const cRaw =
        sessionStorage.getItem('isml_retail_profile_cache') ||
        localStorage.getItem('isml_retail_profile_cache');
      if (!cRaw) return;
      const c = JSON.parse(cRaw);
      const p = c?.profile || c || {};
      const ec = c?.emergencyContact || {};
      const cu = c?.user || {};
      const uRaw = localStorage.getItem('isml_user');
      const u = uRaw ? JSON.parse(uRaw) : {};
      const name =
        u.name ||
        [cu.firstName || u.firstName, cu.lastName || u.lastName].filter(Boolean).join(' ').trim() ||
        p.fullName ||
        'Student';
      const cDob = p.dateOfBirth
        ? String(p.dateOfBirth).slice(0, 10)
        : c?.dateOfBirth
          ? String(c.dateOfBirth).slice(0, 10)
          : '';
      const cCity = p.city || c?.city || p.addressLine1 || '';
      const cSchool = p.schoolName || p.schoolOrCollege || p.educationLevel || c?.schoolOrCollege || '';
      const cParentName = ec.name || p.parentName || c?.parentName || '';
      const cParentPhone = ec.phone || p.parentPhone || c?.parentPhone || '';
      const cParentEmail = ec.email || p.parentEmail || c?.parentEmail || '';
      const cCourseBatch = [
        typeof c?.enrolledCourse === 'string' ? c.enrolledCourse : c?.enrolledCourse?.name,
        c?.enrolledBatch?.name || c?.batchName,
      ]
        .filter(Boolean)
        .join(' • ');
      const cCompletion =
        typeof p.profileCompletionPct === 'number'
          ? p.profileCompletionPct
          : typeof c?.profileCompletionPct === 'number'
            ? c.profileCompletionPct
            : typeof c?.profileCompletionPercent === 'number'
              ? c.profileCompletionPercent
              : undefined;

      setProfile((prev) => ({
        ...prev,
        fullName: name,
        email: cu.email || u.email || p.email || prev.email,
        phone: cu.phone || u.phone || u.mobile || p.phone || prev.phone,
        avatarUrl: p.avatarUrl || prev.avatarUrl,
        gender: p.gender || prev.gender,
        dateOfBirth: cDob || prev.dateOfBirth,
        bloodGroup: p.bloodGroup || prev.bloodGroup,
        nationality: p.nationality || prev.nationality,
        educationLevel: p.educationLevel || cSchool || prev.educationLevel,
        schoolName: cSchool || prev.schoolName,
        isAdult: typeof c?.isAdult === 'boolean' ? c.isAdult : prev.isAdult,
        learningGoal: p.learningGoal || prev.learningGoal,
        addressLine: p.addressLine || p.address || prev.addressLine,
        city: cCity || prev.city,
        state: p.state || prev.state,
        pincode: p.pincode || prev.pincode,
        parentName: cParentName || prev.parentName,
        parentRelation: ec.relationship || p.parentRelation || prev.parentRelation,
        parentPhone: cParentPhone || prev.parentPhone,
        parentEmail: cParentEmail || prev.parentEmail,
        courseBatch: cCourseBatch || prev.courseBatch,
        profileCompletionPct: cCompletion ?? prev.profileCompletionPct,
      }));
      setFullNameInput(name);
      const phoneVal = cu.phone || u.phone || u.mobile || p.phone || '';
      if (phoneVal) setPhoneInput(phoneVal);
      if (cCity) setCityInput(cCity);
      if (cDob) setDateOfBirthInput(cDob);
      if (cSchool) setSchoolNameInput(cSchool);
      if (cParentName) setParentNameInput(cParentName);
      if (cParentPhone) setParentPhoneInput(cParentPhone);
      if (cParentEmail) setParentEmailInput(cParentEmail);
    } catch {}
  }, []);
  const [phoneInput, setPhoneInput] = useState(() => profile.phone || '');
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
            try {
              const serialized = JSON.stringify(data);
              sessionStorage.setItem('isml_retail_profile_cache', serialized);
              localStorage.setItem('isml_retail_profile_cache', serialized);
            } catch {}
            const u = data.user || {};
            const p = data.profile || {};
            const course = data.enrolledCourse;
            const batch = data.enrolledBatch;
            const courseBatchLabel =
              [course?.name, batch?.name].filter(Boolean).join(' • ') || '';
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
            const apiCity = p.city || data.city || p.addressLine1 || '';
            const apiDob = p.dateOfBirth
              ? String(p.dateOfBirth).slice(0, 10)
              : data.dateOfBirth
                ? String(data.dateOfBirth).slice(0, 10)
                : '';
            const apiSchool =
              p.schoolName || p.schoolOrCollege || p.educationLevel || data.schoolOrCollege || '';
            const apiParentName = ec.name || p.parentName || data.parentName || '';
            const apiParentPhone = ec.phone || p.parentPhone || data.parentPhone || '';
            const apiParentEmail = ec.email || p.parentEmail || data.parentEmail || '';

            setProfile((prev) => ({
              ...prev,
              fullName: apiName || prev.fullName,
              email: apiEmail || prev.email,
              phone: apiPhone || prev.phone,
              avatarUrl: p.avatarUrl || prev.avatarUrl,
              gender: p.gender || prev.gender,
              dateOfBirth: apiDob || prev.dateOfBirth,
              bloodGroup: p.bloodGroup || prev.bloodGroup,
              nationality: p.nationality || prev.nationality,
              educationLevel: p.educationLevel || apiSchool || prev.educationLevel,
              schoolName: apiSchool || prev.schoolName,
              isAdult: typeof data.isAdult === 'boolean' ? data.isAdult : typeof p.isAdult === 'boolean' ? p.isAdult : prev.isAdult,
              learningGoal: p.learningGoal || prev.learningGoal,
              addressLine: p.addressLine || p.address || prev.addressLine,
              city: apiCity || prev.city,
              state: p.state || prev.state,
              pincode: p.pincode || prev.pincode,
              parentName: apiParentName || prev.parentName,
              parentRelation: ec.relationship || prev.parentRelation,
              parentPhone: apiParentPhone || prev.parentPhone,
              parentEmail: apiParentEmail || prev.parentEmail,
              courseBatch: courseBatchLabel || prev.courseBatch,
              profileCompletionPct: apiCompletion ?? prev.profileCompletionPct,
            }));
            if (apiName) setFullNameInput(apiName);
            if (apiPhone) setPhoneInput(apiPhone);
            if (apiCity) setCityInput(apiCity);
            if (apiDob) setDateOfBirthInput(apiDob);
            if (apiSchool) setSchoolNameInput(apiSchool);
            if (apiParentName) setParentNameInput(apiParentName);
            if (apiParentPhone) setParentPhoneInput(apiParentPhone);
            if (apiParentEmail) setParentEmailInput(apiParentEmail);
          }
        })
        .catch(() => {});
    }

    // 3. Fetch student academic profile (course / batch, rollNo, avatar)
    fetch('/api/portals/student/profile', { headers, cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json?.status === 'success' && json?.data) {
          const d = json.data;
          const courseParts = [
            d.enrolledCourse,
            d.subLevel,
            d.batchName || d.enrolledBatch?.name,
          ].filter(Boolean);
          const courseBatchLabel = courseParts.length > 0 ? courseParts.join(' • ') : '';
          const dDob = d.dateOfBirth ? String(d.dateOfBirth).slice(0, 10) : '';
          const dSchool = d.schoolOrCollege || d.educationLevel || '';
          const dPct =
            typeof d.profileCompletionPct === 'number'
              ? d.profileCompletionPct
              : typeof d.profileCompletionPercent === 'number'
                ? d.profileCompletionPercent
                : undefined;

          setProfile((prev) => ({
            ...prev,
            fullName: d.name || prev.fullName,
            email: d.email || prev.email,
            phone: d.phone || d.mobile || prev.phone,
            rollNo: d.rollNo || prev.rollNo,
            avatarUrl: d.avatarUrl || prev.avatarUrl,
            gender: d.gender || prev.gender,
            dateOfBirth: dDob || prev.dateOfBirth,
            bloodGroup: d.bloodGroup || prev.bloodGroup,
            nationality: d.nationality || prev.nationality,
            educationLevel: d.educationLevel || dSchool || prev.educationLevel,
            schoolName: dSchool || prev.schoolName,
            learningGoal: d.learningGoal || prev.learningGoal,
            addressLine: d.address || d.addressLine || prev.addressLine,
            city: d.city || prev.city,
            state: d.state || prev.state,
            pincode: d.pincode || prev.pincode,
            parentName: d.parentName || prev.parentName,
            parentPhone: d.parentPhone || prev.parentPhone,
            parentEmail: d.parentEmail || prev.parentEmail,
            isAdult: typeof d.isAdult === 'boolean' ? d.isAdult : prev.isAdult,
            courseBatch: courseBatchLabel || prev.courseBatch,
            profileCompletionPct: dPct ?? prev.profileCompletionPct,
          }));
          if (d.name) setFullNameInput(d.name);
          if (d.phone || d.mobile) setPhoneInput(d.phone || d.mobile);
          if (d.city) setCityInput(d.city);
          if (dDob) setDateOfBirthInput(dDob);
          if (dSchool) setSchoolNameInput(dSchool);
          if (d.parentName) setParentNameInput(d.parentName);
          if (d.parentPhone) setParentPhoneInput(d.parentPhone);
          if (d.parentEmail) setParentEmailInput(d.parentEmail);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);

    const trimmedName = fullNameInput.trim();
    const trimmedPhone = phoneInput.trim();
    const trimmedCity = cityInput.trim();
    const trimmedSchool = schoolNameInput.trim();
    const trimmedParentName = parentNameInput.trim();
    const trimmedParentPhone = parentPhoneInput.trim();
    const trimmedParentEmail = parentEmailInput.trim();

    if (!trimmedName) {
      setSaveMessage({ type: 'error', text: 'Full Name cannot be empty.' });
      return;
    }

    if (profile.isAdult === false && (!trimmedParentName || !trimmedParentPhone || !trimmedParentEmail)) {
      setSaveMessage({
        type: 'error',
        text: 'Parent / Guardian Name, Phone, and Email are required for students under 18.',
      });
      return;
    }

    setSaving(true);
    try {
      const token = getTabToken();
      const res = await fetch('/api/portals/student/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: trimmedName,
          fullName: trimmedName,
          phone: trimmedPhone,
          city: trimmedCity,
          dateOfBirth: dateOfBirthInput || undefined,
          schoolOrCollege: trimmedSchool,
          schoolName: trimmedSchool,
          parentName: trimmedParentName,
          parentPhone: trimmedParentPhone,
          parentEmail: trimmedParentEmail,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.message || 'Failed to update profile.');
      }

      fastCache.clear('/api/portals/retail-status');
      fastCache.clear('/api/portals/student/profile');

      const resJson = await res.json().catch(() => ({}));
      const resData = resJson?.data || resJson;
      const updatedPct =
        typeof resData?.profileCompletionPct === 'number'
          ? resData.profileCompletionPct
          : typeof resData?.profileCompletionPercent === 'number'
            ? resData.profileCompletionPercent
            : undefined;
      const updatedIsAdult = typeof resData?.isAdult === 'boolean' ? resData.isAdult : profile.isAdult;

      // Update localStorage (isml_user & isml_retail_profile_cache) so sidebar/header/wizard stay in sync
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
        const cachedRaw = sessionStorage.getItem('isml_retail_profile_cache') || localStorage.getItem('isml_retail_profile_cache');
        const cachedObj = cachedRaw ? JSON.parse(cachedRaw) : {};
        const nextPct = updatedPct ?? cachedObj?.profileCompletionPct ?? profile.profileCompletionPct;
        const updatedCache = JSON.stringify({
          ...cachedObj,
          name: trimmedName,
          fullName: trimmedName,
          phone: trimmedPhone,
          city: trimmedCity,
          dateOfBirth: dateOfBirthInput || cachedObj?.dateOfBirth || '',
          schoolOrCollege: trimmedSchool,
          parentName: trimmedParentName,
          parentPhone: trimmedParentPhone,
          parentEmail: trimmedParentEmail,
          isAdult: updatedIsAdult,
          profileCompletionPct: nextPct,
          profileCompletionPercent: nextPct,
          user: {
            ...(cachedObj?.user || {}),
            firstName: nameParts[0] || '',
            lastName: nameParts.slice(1).join(' '),
            phone: trimmedPhone,
          },
          profile: {
            ...(cachedObj?.profile || {}),
            fullName: trimmedName,
            phone: trimmedPhone,
            city: trimmedCity,
            dateOfBirth: dateOfBirthInput || cachedObj?.profile?.dateOfBirth || '',
            educationLevel: trimmedSchool,
            schoolOrCollege: trimmedSchool,
            profileCompletionPct: nextPct,
          },
          emergencyContact: {
            ...(cachedObj?.emergencyContact || {}),
            name: trimmedParentName,
            phone: trimmedParentPhone,
            email: trimmedParentEmail,
          },
        });
        sessionStorage.setItem('isml_retail_profile_cache', updatedCache);
        localStorage.setItem('isml_retail_profile_cache', updatedCache);
        window.dispatchEvent(new Event('storage'));
      } catch {
        // Ignore storage write errors
      }

      setProfile((prev) => ({
        ...prev,
        fullName: trimmedName,
        phone: trimmedPhone,
        city: trimmedCity,
        dateOfBirth: dateOfBirthInput,
        educationLevel: trimmedSchool || prev.educationLevel,
        schoolName: trimmedSchool,
        parentName: trimmedParentName,
        parentPhone: trimmedParentPhone,
        parentEmail: trimmedParentEmail,
        isAdult: updatedIsAdult,
        profileCompletionPct: updatedPct ?? prev.profileCompletionPct,
      }));
      if (token) {
        fetch('/api/portals/retail-status', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            const d = json?.data || json;
            if (d && typeof d === 'object') {
              try {
                const serialized = JSON.stringify(d);
                sessionStorage.setItem('isml_retail_profile_cache', serialized);
                localStorage.setItem('isml_retail_profile_cache', serialized);
              } catch {}
              const pct =
                typeof d?.profileCompletionPct === 'number'
                  ? d.profileCompletionPct
                  : typeof d?.profileCompletionPercent === 'number'
                    ? d.profileCompletionPercent
                    : typeof d?.profile?.profileCompletionPct === 'number'
                      ? d.profile.profileCompletionPct
                      : undefined;
              if (typeof pct === 'number') {
                setProfile((prev) => ({ ...prev, profileCompletionPct: pct }));
              }
            }
          })
          .catch(() => {});
      }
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

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] p-4 sm:p-6 space-y-5 animate-pulse">
        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E]/20 dark:border-[#334155]" />
            <div className="space-y-2">
              <div className="h-5 w-44 rounded-lg bg-[#0D1B3E]/10 dark:bg-slate-700" />
              <div className="h-3.5 w-60 rounded-md bg-[#E0F2FE] dark:bg-[#1E293B]" />
            </div>
          </div>
          <div className="h-8 w-24 rounded-xl bg-[#FEF3C7] dark:bg-[#1E293B] blur-[1px]" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3"
            >
              <div className="h-5 w-40 rounded-lg bg-[#0D1B3E]/10 dark:bg-slate-700" />
              <div className="h-10 w-full rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B]" />
              <div className="h-10 w-full rounded-xl bg-[#FEF3C7] dark:bg-[#1E293B]" />
              <div className="h-10 w-32 rounded-xl bg-[#E0F2FE] dark:bg-[#1E293B]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-full bg-[#FFFBEB] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100 space-y-6 pb-10 pt-4 px-3 sm:px-6 overflow-x-hidden">
      {/* Full-Width Neo-Brutalist Header Banner */}
      <div className="w-full bg-[#FEF9E7] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-2xl p-4 sm:p-7 shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#1E293B] shrink-0 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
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
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D1B3E] dark:text-slate-100 bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] px-2.5 py-0.5 rounded-full mb-1.5 shadow-[1px_1px_0px_#0D1B3E] dark:shadow-[1px_1px_0px_#020617]">
                <User className="w-3.5 h-3.5" />
                <span>My Profile</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#0D1B3E] dark:text-slate-100 tracking-tight truncate">
                {profile.fullName}
              </h1>
              <p className="text-xs sm:text-sm text-[#0D1B3E]/80 dark:text-slate-300 font-medium mt-0.5 break-all">
                {profile.email || 'Student Account'}
                {profile.rollNo ? ` • ${profile.rollNo}` : ''}
              </p>
            </div>
          </div>

          {/* Profile Completion Pill + Edit Wizard Link */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
            <a
              href="/student/complete-profile"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] text-xs font-extrabold border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] transition-all"
            >
              <span>Edit Full Profile</span>
            </a>
            <div className="w-full sm:w-auto sm:min-w-[220px] bg-[#FFFDF5] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl px-4 py-3 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
              <div className="flex items-center justify-between text-xs font-bold text-[#0D1B3E] dark:text-slate-100 mb-1.5">
                <span className="inline-flex items-center gap-1 text-[#0D1B3E] dark:text-slate-100">
                  <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
                  Profile Completion
                </span>
                <span className="text-[#0D1B3E] dark:text-slate-100 font-extrabold">{completionPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-[#FEF3C7] dark:bg-[#0B1221] border border-[#0D1B3E] dark:border-[#334155] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#F59E0B] rounded-full transition-all duration-300"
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
        <div className="w-full bg-[#FFFDF5] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-2xl p-4 sm:p-6 shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 uppercase tracking-wider">
              Account Overview
            </h2>

            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155]">
                <span className="text-xs font-bold text-[#0D1B3E]/70 dark:text-slate-300 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#0D1B3E] dark:text-slate-100" /> Full Name
                </span>
                <p className="font-bold text-[#0D1B3E] dark:text-slate-100 mt-1">{profile.fullName}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155]">
                <span className="text-xs font-bold text-[#0D1B3E]/70 dark:text-slate-300 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#0D1B3E] dark:text-slate-100" /> Email Address
                </span>
                <p className="font-bold text-[#0D1B3E] dark:text-slate-100 mt-1 break-all">
                  {profile.email || '—'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155]">
                <span className="text-xs font-bold text-[#0D1B3E]/70 dark:text-slate-300 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#0D1B3E] dark:text-slate-100" /> Mobile Number
                </span>
                <p className="font-bold text-[#0D1B3E] dark:text-slate-100 mt-1">
                  {profile.phone || 'Not provided'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#E0F2FE] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155]">
                <span className="text-xs font-bold text-[#0D1B3E] dark:text-slate-100 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#0D1B3E] dark:text-slate-100" /> Course / Batch
                </span>
                <p className="font-bold text-[#0D1B3E] dark:text-slate-100 mt-1">{profile.courseBatch}</p>
              </div>
            </div>
          </div>

          {/* Sign Out */}
          <div className="relative pt-3 border-t-2 border-[#0D1B3E]/20">
            <button
              type="button"
              onClick={() => setShowSignOutModal(!showSignOutModal)}
              className="w-full py-2.5 bg-rose-100 hover:bg-rose-200 text-[#0D1B3E] text-xs font-extrabold rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Sign Out of Portal
            </button>

            {showSignOutModal && (
              <div className="absolute bottom-full left-0 right-0 mb-2.5 p-4 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] z-40 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-rose-100 border-2 border-[#0D1B3E] text-[#0D1B3E] shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="text-left">
                    <h4 className="text-xs font-extrabold text-[#0D1B3E]">Sign Out of Portal?</h4>
                    <p className="text-[11px] font-medium text-[#0D1B3E]/75">Are you sure you want to log out?</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t-2 border-[#0D1B3E]/15">
                  <button
                    type="button"
                    onClick={() => setShowSignOutModal(false)}
                    className="flex-1 py-2 bg-[#FEF9E7] hover:bg-[#FEF3C7] text-[#0D1B3E] text-[11px] font-bold rounded-xl border-2 border-[#0D1B3E] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSignOutModal(false);
                      performSecureLogout();
                    }}
                    className="flex-1 py-2 bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-bold rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-colors cursor-pointer flex items-center justify-center gap-1"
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
        <div className="lg:col-span-2 w-full bg-[#FFFDF5] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-2xl p-4 sm:p-7 shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
          <div className="border-b-2 border-[#0D1B3E]/15 dark:border-[#334155] pb-4 mb-6">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] dark:text-slate-100">
              Personal Information
            </h2>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 dark:text-slate-300 font-medium mt-1">
              Update your Full Name and Mobile Number. Your Email address is locked for account security.
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Full Name (Editable) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="fullName"
                  className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#0D1B3E]/60 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="fullName"
                    type="text"
                    value={fullNameInput}
                    onChange={(e) => setFullNameInput(e.target.value)}
                    required
                    placeholder="Enter your full name"
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold text-[#0D1B3E] dark:text-slate-100 bg-white dark:bg-[#0F172A] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>
              </div>

              {/* Mobile Number (Editable) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="phone"
                  className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                >
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#0D1B3E]/60 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="phone"
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="Enter your mobile number"
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold text-[#0D1B3E] dark:text-slate-100 bg-white dark:bg-[#0F172A] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>
              </div>
            </div>

            {/* Email (Strictly Read-Only) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="email"
                  className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                >
                  Email Address
                </label>
                <span
                  title="Email cannot be changed"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0D1B3E] dark:text-slate-100 bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] px-2 py-0.5 rounded-full"
                >
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              </div>
              <div className="relative" title="Email cannot be changed">
                <Mail className="w-4 h-4 text-[#0D1B3E]/60 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  value={profile.email}
                  disabled
                  readOnly
                  title="Email cannot be changed"
                  className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold text-[#0D1B3E]/70 dark:text-slate-300 bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-[#0D1B3E]/40 dark:border-[#334155] rounded-xl cursor-not-allowed"
                />
              </div>
            </div>

            {/* Course & Batch (Separate Read-Only Fields) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="courseName"
                  className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                >
                  Course
                </label>
                <div className="relative">
                  <BookOpen className="w-4 h-4 text-[#0D1B3E]/60 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="courseName"
                    type="text"
                    value={profile.courseBatch.split(' • ')[0] || 'Not assigned'}
                    disabled
                    readOnly
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold text-[#0D1B3E]/70 dark:text-slate-300 bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-[#0D1B3E]/40 dark:border-[#334155] rounded-xl cursor-not-allowed"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="batchName"
                  className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                >
                  Batch
                </label>
                <div className="relative">
                  <BookOpen className="w-4 h-4 text-[#0D1B3E]/60 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="batchName"
                    type="text"
                    value={profile.courseBatch.split(' • ')[1] || 'Not assigned'}
                    disabled
                    readOnly
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold text-[#0D1B3E]/70 dark:text-slate-300 bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-[#0D1B3E]/40 dark:border-[#334155] rounded-xl cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            {/* City, Date of Birth, School / College Name */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="city"
                  className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                >
                  City
                </label>
                <input
                  id="city"
                  type="text"
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  placeholder="Enter your city"
                  className="w-full px-3.5 py-2.5 text-sm font-semibold text-[#0D1B3E] dark:text-slate-100 bg-white dark:bg-[#0F172A] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dateOfBirth"
                  className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                >
                  Date of Birth
                </label>
                <input
                  id="dateOfBirth"
                  type="date"
                  value={dateOfBirthInput}
                  onChange={(e) => setDateOfBirthInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-semibold text-[#0D1B3E] dark:text-slate-100 bg-white dark:bg-[#0F172A] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="schoolName"
                  className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                >
                  School / College Name
                </label>
                <input
                  id="schoolName"
                  type="text"
                  value={schoolNameInput}
                  onChange={(e) => setSchoolNameInput(e.target.value)}
                  placeholder="Enter school or college"
                  className="w-full px-3.5 py-2.5 text-sm font-semibold text-[#0D1B3E] dark:text-slate-100 bg-white dark:bg-[#0F172A] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>
            </div>

            {/* Parent / Guardian Details */}
            <div className="pt-2 border-t-2 border-[#0D1B3E]/15 dark:border-[#334155] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E] dark:text-slate-100">
                  Parent / Guardian Details
                </h3>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-[#0D1B3E] dark:border-[#334155] bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300">
                  {profile.isAdult === false ? 'Required (Under 18)' : 'Optional (18+)'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="parentName"
                    className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                  >
                    Parent / Guardian Name {profile.isAdult === false && <span className="text-rose-600">*</span>}
                  </label>
                  <input
                    id="parentName"
                    type="text"
                    value={parentNameInput}
                    onChange={(e) => setParentNameInput(e.target.value)}
                    required={profile.isAdult === false}
                    placeholder="Guardian full name"
                    className="w-full px-3.5 py-2.5 text-sm font-semibold text-[#0D1B3E] dark:text-slate-100 bg-white dark:bg-[#0F172A] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="parentPhone"
                    className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                  >
                    Parent / Guardian Phone {profile.isAdult === false && <span className="text-rose-600">*</span>}
                  </label>
                  <input
                    id="parentPhone"
                    type="tel"
                    value={parentPhoneInput}
                    onChange={(e) => setParentPhoneInput(e.target.value)}
                    required={profile.isAdult === false}
                    placeholder="Guardian phone number"
                    className="w-full px-3.5 py-2.5 text-sm font-semibold text-[#0D1B3E] dark:text-slate-100 bg-white dark:bg-[#0F172A] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="parentEmail"
                    className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100"
                  >
                    Parent / Guardian Email {profile.isAdult === false && <span className="text-rose-600">*</span>}
                  </label>
                  <input
                    id="parentEmail"
                    type="email"
                    value={parentEmailInput}
                    onChange={(e) => setParentEmailInput(e.target.value)}
                    required={profile.isAdult === false}
                    placeholder="Guardian email address"
                    className="w-full px-3.5 py-2.5 text-sm font-semibold text-[#0D1B3E] dark:text-slate-100 bg-white dark:bg-[#0F172A] border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>
              </div>
            </div>

            {saveMessage && (
              <div
                className={`flex items-center gap-2 p-3 rounded-xl text-xs font-bold border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] ${
                  saveMessage.type === 'success'
                    ? 'bg-emerald-100 text-[#0D1B3E]'
                    : 'bg-rose-100 text-[#0D1B3E]'
                }`}
              >
                {saveMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                )}
                <span>{saveMessage.text}</span>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 px-6 py-2.5 text-sm font-black text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Complete Onboarding Details (Neo-Brutalist Pastel Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#EDE9FE] dark:bg-[#131C31] p-4 sm:p-5 shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E] dark:text-slate-100">
            Personal &amp; Academic
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Date of Birth</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.dateOfBirth || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Gender</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.gender || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Blood Group</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.bloodGroup || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Nationality</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.nationality || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Education</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.educationLevel || '—'}</dd>
            </div>
            <div className="pt-2 border-t-2 border-[#0D1B3E]/15 dark:border-[#334155]">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium mb-0.5">Learning Goal</dt>
              <dd className="font-semibold text-[#0D1B3E] dark:text-slate-100">{profile.learningGoal || '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#E0F2FE] dark:bg-[#131C31] p-4 sm:p-5 shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E] dark:text-slate-100">
            Residential Address
          </h3>
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium mb-0.5">Street / Area</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.addressLine || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">City</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.city || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">State</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.state || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Pincode</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.pincode || '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FEF3C7] dark:bg-[#131C31] p-4 sm:p-5 shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0D1B3E] dark:text-slate-100">
            Guardian &amp; Emergency
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Guardian Name</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.parentName || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Relationship</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.parentRelation || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Phone</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100">{profile.parentPhone || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#0D1B3E]/75 dark:text-slate-300 font-medium">Email</dt>
              <dd className="font-bold text-[#0D1B3E] dark:text-slate-100 break-all">{profile.parentEmail || '—'}</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Highlighted Security & Change Password Card */}
      <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#F59E0B]/60 bg-[#FEF3C7] dark:bg-[#131C31] p-5 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-[#0D1B3E] dark:text-slate-100">
                Change Password
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-[#FFFDF5] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] text-[10px] font-black uppercase tracking-wider text-[#0D1B3E] dark:text-amber-300">
                Security
              </span>
            </div>
            <p className="text-xs sm:text-sm font-semibold text-[#0D1B3E]/75 dark:text-slate-300 mt-0.5">
              Keep your account safe by updating your password regularly.
            </p>
          </div>
        </div>

        <Link
          href="/student/change-password"
          className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] hover:bg-[#D97706] px-5 py-2.5 text-sm font-black text-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] transition-colors shrink-0"
        >
          <KeyRound className="w-4 h-4" />
          <span>Change Password</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
