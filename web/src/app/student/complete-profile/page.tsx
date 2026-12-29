"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Lock,
  MapPin,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { getTabToken } from "@/lib/tabSession";
import { fastCache } from "@/lib/fastCache";

type StepId = 1 | 2 | 3 | 4;

interface ProfileForm {
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string;
  nationality: string;
  avatarUrl: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  parentName: string;
  parentRelation: string;
  parentPhone: string;
  parentEmail: string;
  educationLevel: string;
  learningGoal: string;
}

const STEPS: {
  id: StepId;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentBg: string;
  accentText: string;
  accentBorder: string;
}[] = [
  {
    id: 1,
    title: "Personal & Photo",
    subtitle: "Identity & avatar",
    icon: User,
    accentBg: "bg-[#EDE9FE]",
    accentText: "text-[#0D1B3E]",
    accentBorder: "border-[#0D1B3E]",
  },
  {
    id: 2,
    title: "Residential Address",
    subtitle: "Location details",
    icon: MapPin,
    accentBg: "bg-[#E0F2FE]",
    accentText: "text-[#0D1B3E]",
    accentBorder: "border-[#0D1B3E]",
  },
  {
    id: 3,
    title: "Guardian & Emergency",
    subtitle: "Parent contact",
    icon: Users,
    accentBg: "bg-[#FEF3C7]",
    accentText: "text-[#0D1B3E]",
    accentBorder: "border-[#0D1B3E]",
  },
  {
    id: 4,
    title: "Review & Confirm",
    subtitle: "Verify & unlock",
    icon: ShieldCheck,
    accentBg: "bg-[#D1FAE5]",
    accentText: "text-[#0D1B3E]",
    accentBorder: "border-[#0D1B3E]",
  },
];

function compressImageToDataUrl(file: File, maxSize = 320, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not supported."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export default function CompleteStudentProfilePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<StepId>(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [bloodDropdownOpen, setBloodDropdownOpen] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState<ProfileForm>(() => {
    const base: ProfileForm = {
      fullName: "",
      email: "",
      phone: "",
      dateOfBirth: "",
      gender: "",
      bloodGroup: "",
      nationality: "Indian",
      avatarUrl: "",
      addressLine: "",
      city: "",
      state: "",
      pincode: "",
      parentName: "",
      parentRelation: "Father",
      parentPhone: "",
      parentEmail: "",
      educationLevel: "",
      learningGoal: "",
    };

    if (typeof window === "undefined") return base;

    try {
      const stored =
        localStorage.getItem("isml_user") ||
        localStorage.getItem("isml_student_profile");
      if (stored) {
        const u = JSON.parse(stored);
        base.fullName =
          u.name ||
          `${u.firstName || ""} ${u.lastName || ""}`.trim() ||
          base.fullName;
        base.email = u.email || base.email;
        base.phone = u.phone || base.phone;
        base.avatarUrl = u.avatarUrl || base.avatarUrl;
      }

      const cachedProfile =
        sessionStorage.getItem("isml_retail_profile_cache") ||
        localStorage.getItem("isml_retail_profile_cache");
      if (cachedProfile) {
        const cached = JSON.parse(cachedProfile);
        const p = cached?.profile || cached;
        const ec = cached?.emergencyContact;
        const cu = cached?.user;
        if (cu) {
          base.fullName =
            (cu.firstName || cu.lastName
              ? `${cu.firstName || ""} ${cu.lastName || ""}`.trim()
              : "") || base.fullName;
          base.email = cu.email || base.email;
          base.phone = cu.phone || base.phone;
        }
        if (p) {
          base.fullName = p.fullName || base.fullName;
          base.email = p.email || base.email;
          base.phone = p.phone || base.phone;
          base.dateOfBirth = p.dateOfBirth
            ? String(p.dateOfBirth).slice(0, 10)
            : cached?.dateOfBirth
              ? String(cached.dateOfBirth).slice(0, 10)
              : base.dateOfBirth;
          base.gender =
            (p.gender === "MALE"
              ? "Male"
              : p.gender === "FEMALE"
                ? "Female"
                : p.gender === "OTHER"
                  ? "Other"
                  : p.gender) || base.gender;
          base.bloodGroup = p.bloodGroup || base.bloodGroup;
          base.nationality = p.nationality || base.nationality;
          base.avatarUrl = p.avatarUrl || base.avatarUrl;
          base.addressLine = p.addressLine || p.address || base.addressLine;
          base.city = p.city || cached?.city || base.city;
          base.state = p.state || base.state;
          base.pincode = p.pincode || base.pincode;
          base.educationLevel =
            p.educationLevel ||
            cached?.schoolOrCollege ||
            p.schoolOrCollege ||
            p.schoolName ||
            base.educationLevel;
          base.learningGoal = p.learningGoal || base.learningGoal;
        }
        base.parentName = ec?.name || cached?.parentName || p?.parentName || base.parentName;
        base.parentRelation = ec?.relationship || p?.parentRelation || base.parentRelation;
        base.parentPhone = ec?.phone || cached?.parentPhone || p?.parentPhone || base.parentPhone;
        base.parentEmail = ec?.email || cached?.parentEmail || p?.parentEmail || base.parentEmail;
      }
    } catch {}

    return base;
  });

  useEffect(() => {
    try {
      const stored = localStorage.getItem("isml_user") || localStorage.getItem("isml_student_profile");
      if (stored) {
        const u = JSON.parse(stored);
        setForm((prev) => ({
          ...prev,
          fullName: u.name || `${u.firstName || ""} ${u.lastName || ""}`.trim() || prev.fullName,
          email: u.email || prev.email,
          phone: u.phone || prev.phone,
          avatarUrl: u.avatarUrl || prev.avatarUrl,
        }));
      }

      const cachedProfile =
        sessionStorage.getItem("isml_retail_profile_cache") ||
        localStorage.getItem("isml_retail_profile_cache");
      if (cachedProfile) {
        const cached = JSON.parse(cachedProfile);
        const p = cached?.profile || cached;
        const ec = cached?.emergencyContact;
        if (p || ec || cached) {
          setForm((prev) => ({
            ...prev,
            fullName: p?.fullName || prev.fullName,
            email: p?.email || prev.email,
            phone: p?.phone || prev.phone,
            dateOfBirth: p?.dateOfBirth
              ? String(p.dateOfBirth).slice(0, 10)
              : cached?.dateOfBirth
                ? String(cached.dateOfBirth).slice(0, 10)
                : prev.dateOfBirth,
            gender:
              (p?.gender === "MALE"
                ? "Male"
                : p?.gender === "FEMALE"
                  ? "Female"
                  : p?.gender === "OTHER"
                    ? "Other"
                    : p?.gender) || prev.gender,
            bloodGroup: p?.bloodGroup || prev.bloodGroup,
            nationality: p?.nationality || prev.nationality,
            avatarUrl: p?.avatarUrl || prev.avatarUrl,
            addressLine: p?.addressLine || p?.address || prev.addressLine,
            city: p?.city || cached?.city || prev.city,
            state: p?.state || prev.state,
            pincode: p?.pincode || prev.pincode,
            educationLevel:
              p?.educationLevel ||
              cached?.schoolOrCollege ||
              p?.schoolOrCollege ||
              p?.schoolName ||
              prev.educationLevel,
            learningGoal: p?.learningGoal || prev.learningGoal,
            parentName: ec?.name || cached?.parentName || p?.parentName || prev.parentName,
            parentRelation: ec?.relationship || p?.parentRelation || prev.parentRelation,
            parentPhone: ec?.phone || cached?.parentPhone || p?.parentPhone || prev.parentPhone,
            parentEmail: ec?.email || cached?.parentEmail || p?.parentEmail || prev.parentEmail,
          }));
        }
      }
    } catch {}

    const token = getTabToken();
    fetch("/api/portals/retail-status", {
      cache: "no-store",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const data = json?.data || json;
        const p = data?.profile;
        const ec = data?.emergencyContact;
        const u = data?.user;
        if (data && typeof data === "object" && (p || ec || u)) {
          try {
            const serialized = JSON.stringify(data);
            sessionStorage.setItem("isml_retail_profile_cache", serialized);
            localStorage.setItem("isml_retail_profile_cache", serialized);
          } catch {}
          setForm((prev) => ({
            ...prev,
            fullName:
              (u?.firstName || u?.lastName ? `${u?.firstName || ""} ${u?.lastName || ""}`.trim() : "") ||
              p?.fullName ||
              prev.fullName,
            email: u?.email || p?.email || prev.email,
            phone: u?.phone || p?.phone || prev.phone,
            dateOfBirth: p?.dateOfBirth
              ? String(p.dateOfBirth).slice(0, 10)
              : data?.dateOfBirth
                ? String(data.dateOfBirth).slice(0, 10)
                : prev.dateOfBirth,
            gender:
              (p?.gender === "MALE"
                ? "Male"
                : p?.gender === "FEMALE"
                  ? "Female"
                  : p?.gender === "OTHER"
                    ? "Other"
                    : p?.gender) || prev.gender,
            bloodGroup: p?.bloodGroup || prev.bloodGroup,
            nationality: p?.nationality || prev.nationality,
            avatarUrl: p?.avatarUrl || prev.avatarUrl,
            addressLine: p?.addressLine || p?.address || prev.addressLine,
            city: p?.city || data?.city || prev.city,
            state: p?.state || prev.state,
            pincode: p?.pincode || prev.pincode,
            educationLevel:
              p?.educationLevel ||
              data?.schoolOrCollege ||
              p?.schoolOrCollege ||
              p?.schoolName ||
              prev.educationLevel,
            learningGoal: p?.learningGoal || prev.learningGoal,
            parentName: ec?.name || data?.parentName || prev.parentName,
            parentRelation: ec?.relationship || prev.parentRelation,
            parentPhone: ec?.phone || data?.parentPhone || prev.parentPhone,
            parentEmail: ec?.email || data?.parentEmail || prev.parentEmail,
          }));
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const completionPct = useMemo(() => {
    const requiredFields = [
      form.fullName,
      form.phone,
      form.dateOfBirth,
      form.gender,
      form.bloodGroup,
      form.nationality,
      form.educationLevel,
      form.learningGoal,
      form.addressLine,
      form.city,
      form.state,
      form.pincode,
      form.parentName,
      form.parentPhone,
    ];
    const filled = requiredFields.filter((v) => String(v || "").trim().length > 0).length;
    return Math.round((filled / requiredFields.length) * 100);
  }, [form]);

  function validateStep(targetStep: StepId): string | null {
    if (targetStep === 1) {
      if (!form.fullName.trim()) return "Your Full Name is missing. Please refresh or contact support.";
      if (!form.phone.trim()) return "Your registered Phone Number is missing. Please refresh or contact support.";
      if (!form.dateOfBirth.trim()) return "Please select your Date of Birth to continue.";
      if (!form.gender.trim()) return "Please select your Gender from the list.";
      if (!form.bloodGroup.trim()) return "Please select or type your Blood Group.";
      if (!form.nationality.trim()) return "Please enter your Nationality.";
      if (!form.educationLevel.trim()) return "Please choose your current Education Level.";
      if (!form.learningGoal.trim()) return "Please share your Learning Goal so we can personalize your study plan.";
    }
    if (targetStep === 2) {
      if (!form.addressLine.trim()) return "Please enter your Street / Door No. & Area.";
      if (!form.city.trim()) return "Please enter your City or Town.";
      if (!form.state.trim()) return "Please enter your State.";
      if (!/^\d{6}$/.test(form.pincode.trim())) return "Please enter a valid 6-digit Pincode.";
    }
    if (targetStep === 3) {
      if (!form.parentName.trim()) return "Please enter your Parent or Guardian's full name.";
      if (!/^\d{10}$/.test(form.parentPhone.trim()))
        return "Please enter a valid 10-digit mobile number for your Parent or Guardian.";
      if (form.parentEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.parentEmail.trim()))
        return "Please enter a valid email address for your Parent or Guardian.";
    }
    return null;
  }

  async function handleNext() {
    setErrorMsg(null);
    const err = validateStep(step);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setSaving(true);
    try {
      const token = getTabToken();
      const res = await fetch("/api/portals/retail-profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ...form, schoolOrCollege: form.educationLevel }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data?.message || "Could not save your progress. Please try again.");
        setSaving(false);
        return;
      }
      const resJson = await res.json().catch(() => ({}));
      const resData = resJson?.data || resJson;
      const savedPct =
        typeof resData?.profileCompletionPct === "number"
          ? resData.profileCompletionPct
          : typeof resData?.profileCompletionPercent === "number"
            ? resData.profileCompletionPercent
            : completionPct;
      fastCache.clear("/api/portals/retail-status");
      fastCache.clear("/api/portals/student/profile");
      try {
        const cachedRaw =
          sessionStorage.getItem("isml_retail_profile_cache") ||
          localStorage.getItem("isml_retail_profile_cache");
        const cachedObj = cachedRaw ? JSON.parse(cachedRaw) : {};
        const nameParts = form.fullName.trim().split(/\s+/);
        const updatedCache = JSON.stringify({
          ...cachedObj,
          city: form.city,
          dateOfBirth: form.dateOfBirth,
          schoolOrCollege: form.educationLevel,
          parentName: form.parentName,
          parentPhone: form.parentPhone,
          parentEmail: form.parentEmail,
          profileCompletionPct: savedPct,
          profileCompletionPercent: savedPct,
          user: {
            ...(cachedObj?.user || {}),
            firstName: nameParts[0] || "",
            lastName: nameParts.slice(1).join(" "),
            phone: form.phone,
            email: form.email,
          },
          profile: {
            ...(cachedObj?.profile || {}),
            ...form,
            address: form.addressLine,
            profileCompletionPct: savedPct,
          },
          emergencyContact: {
            ...(cachedObj?.emergencyContact || {}),
            name: form.parentName,
            relationship: form.parentRelation,
            phone: form.parentPhone,
            email: form.parentEmail,
          },
        });
        sessionStorage.setItem("isml_retail_profile_cache", updatedCache);
        localStorage.setItem("isml_retail_profile_cache", updatedCache);
        const storedUser = localStorage.getItem("isml_user");
        if (storedUser) {
          const parsedUser = JSON.parse(storedUser);
          localStorage.setItem(
            "isml_user",
            JSON.stringify({
              ...parsedUser,
              name: form.fullName.trim(),
              firstName: nameParts[0] || "",
              lastName: nameParts.slice(1).join(" "),
              phone: form.phone.trim(),
              avatarUrl: form.avatarUrl || parsedUser.avatarUrl,
            })
          );
        }
        window.dispatchEvent(new Event("storage"));
      } catch {}
      if (step < 4) {
        setStep((s) => (s + 1) as StepId);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch {
      setErrorMsg("Network error while saving your progress. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function handlePrevious() {
    setErrorMsg(null);
    if (step > 1) {
      setStep((s) => (s - 1) as StepId);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Please select a valid image file (JPG, PNG, or WebP).");
      return;
    }
    setErrorMsg(null);
    setPhotoUploading(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 320, 0.8);
      setForm((prev) => ({ ...prev, avatarUrl: dataUrl }));
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not process the selected image.");
    } finally {
      setPhotoUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSavedMsg(null);

    const err1 = validateStep(1);
    const err2 = validateStep(2);
    const err3 = validateStep(3);
    if (err1 || err2 || err3 || completionPct < 100) {
      setErrorMsg(err1 || err2 || err3 || "Please complete all required (*) fields.");
      return;
    }

    setSaving(true);
    try {
      const token = getTabToken();
      const res = await fetch("/api/portals/retail-profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ...form,
          schoolOrCollege: form.educationLevel,
          profileCompletionPct: completionPct,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.message || "Unable to save profile right now.");
      }
      const resJson = await res.json().catch(() => ({}));
      const resData = resJson?.data || resJson;
      const savedPct =
        typeof resData?.profileCompletionPct === "number"
          ? resData.profileCompletionPct
          : typeof resData?.profileCompletionPercent === "number"
            ? resData.profileCompletionPercent
            : completionPct;
      fastCache.clear("/api/portals/retail-status");
      fastCache.clear("/api/portals/student/profile");
      try {
        const cachedRaw =
          sessionStorage.getItem("isml_retail_profile_cache") ||
          localStorage.getItem("isml_retail_profile_cache");
        const cachedObj = cachedRaw ? JSON.parse(cachedRaw) : {};
        const nameParts = form.fullName.trim().split(/\s+/);
        const updatedCache = JSON.stringify({
          ...cachedObj,
          city: form.city,
          dateOfBirth: form.dateOfBirth,
          schoolOrCollege: form.educationLevel,
          parentName: form.parentName,
          parentPhone: form.parentPhone,
          parentEmail: form.parentEmail,
          profileCompletionPct: savedPct,
          profileCompletionPercent: savedPct,
          profileCompleted: savedPct === 100,
          user: {
            ...(cachedObj?.user || {}),
            firstName: nameParts[0] || "",
            lastName: nameParts.slice(1).join(" "),
            phone: form.phone,
            email: form.email,
          },
          profile: {
            ...(cachedObj?.profile || {}),
            ...form,
            address: form.addressLine,
            profileCompletionPct: savedPct,
          },
          emergencyContact: {
            ...(cachedObj?.emergencyContact || {}),
            name: form.parentName,
            relationship: form.parentRelation,
            phone: form.parentPhone,
            email: form.parentEmail,
          },
        });
        sessionStorage.setItem("isml_retail_profile_cache", updatedCache);
        localStorage.setItem("isml_retail_profile_cache", updatedCache);
        const storedUser = localStorage.getItem("isml_user");
        if (storedUser) {
          const parsedUser = JSON.parse(storedUser);
          localStorage.setItem(
            "isml_user",
            JSON.stringify({
              ...parsedUser,
              name: form.fullName.trim(),
              firstName: nameParts[0] || "",
              lastName: nameParts.slice(1).join(" "),
              phone: form.phone.trim(),
              avatarUrl: form.avatarUrl || parsedUser.avatarUrl,
            })
          );
        }
        window.dispatchEvent(new Event("storage"));
      } catch {}
      setSavedMsg("Profile 100% completed! AI Speaking Practice is now unlocked.");
      setTimeout(() => router.push("/dashboard"), 1200);
    } catch (err: any) {
      setErrorMsg(err?.message || "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    "w-full rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#1E293B] px-3.5 py-2.5 text-sm font-medium text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/45 dark:placeholder:text-slate-500 focus:bg-[#FFFBEB] dark:focus:bg-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] transition";
  const labelCls = "block text-xs font-bold text-[#0D1B3E] dark:text-slate-100 mb-1.5";

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#FFFBEB] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100 flex flex-col">
      {/* Top Edge-to-Edge Header */}
      <header className="w-full border-b-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FEF9E7] dark:bg-[#131C31] px-3 sm:px-6 lg:px-10 py-3.5 sm:py-4">
        <div className="w-full flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 sm:gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
            <Link
              href="/dashboard"
              className="self-start inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#1E293B] px-3 py-1.5 text-xs font-bold text-[#0D1B3E] dark:text-slate-100 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] hover:bg-[#FEF3C7] dark:hover:bg-[#334155] transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Dashboard
            </Link>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#EDE9FE] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] px-2.5 py-0.5 text-[11px] font-bold text-[#0D1B3E] dark:text-indigo-300 mb-1">
                <Sparkles className="h-3 w-3" />
                Student Onboarding Wizard
              </div>
              <h1 className="text-lg sm:text-2xl font-extrabold text-[#0D1B3E] dark:text-slate-100 tracking-tight">
                Complete Your Student Profile
              </h1>
            </div>
          </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="text-left sm:text-right">
              <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#0D1B3E]/70 dark:text-slate-300">
                Profile Completion
              </p>
              <p className="text-base sm:text-lg font-extrabold text-[#0D1B3E] dark:text-slate-100">{completionPct}%</p>
            </div>
            <div className="w-28 sm:w-44 h-3 rounded-full border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#1E293B] overflow-hidden">
              <div
                className="h-full bg-[#F59E0B] transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Step Progress Bar */}
      <div className="w-full border-b-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] px-3 sm:px-6 lg:px-10 py-2.5 sm:py-4">
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isActive = step === s.id;
            const isDone = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (s.id < step) {
                    setErrorMsg(null);
                    setStep(s.id);
                  }
                }}
                className={`w-full flex items-center gap-2 sm:gap-3 rounded-xl sm:rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] px-2.5 sm:px-4 py-2 sm:py-3 text-left transition ${
                  isActive
                    ? `${s.accentBg} dark:bg-[#1E293B] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]`
                    : isDone
                    ? "bg-[#D1FAE5] hover:bg-[#A7F3D0] dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60"
                    : "bg-[#FEF9E7] dark:bg-[#0B1221] opacity-70 cursor-default"
                }`}
              >
                <div
                  className={`flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] ${
                    isActive
                      ? "bg-[#FFFDF5] dark:bg-[#131C31] text-[#0D1B3E] dark:text-amber-300"
                      : isDone
                      ? "bg-[#0D1B3E] dark:bg-emerald-600 text-[#D1FAE5] dark:text-white"
                      : "bg-[#FFFBEB] dark:bg-[#1E293B] text-[#0D1B3E]/70 dark:text-slate-400"
                  }`}
                >
                  {isDone ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#0D1B3E]/70 dark:text-slate-300">
                    Step {s.id} of 4
                  </p>
                  <p className="text-xs sm:text-sm font-extrabold truncate text-[#0D1B3E] dark:text-slate-100">
                    {s.title}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Full-Width Content */}
      <main className="w-full flex-1 px-3 sm:px-6 lg:px-10 py-4 sm:py-6">
        {loading ? (
          <div className="w-full rounded-2xl sm:rounded-3xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] p-8 sm:p-12 flex items-center justify-center gap-3 text-[#0D1B3E] dark:text-slate-100">
            <Loader2 className="h-5 w-5 animate-spin text-[#F59E0B]" />
            <span className="text-sm font-bold">Loading your profile details...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="w-full space-y-5 sm:space-y-6">
            {errorMsg && (
              <div className="w-full rounded-2xl border-2 border-[#0D1B3E] dark:border-rose-700 bg-[#FFE4E6] dark:bg-rose-950/60 px-4 py-3 text-sm font-bold text-[#0D1B3E] dark:text-rose-200 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                {errorMsg}
              </div>
            )}
            {savedMsg && (
              <div className="w-full rounded-2xl border-2 border-[#0D1B3E] dark:border-emerald-700 bg-[#D1FAE5] dark:bg-emerald-950/60 px-4 py-3 text-sm font-bold text-[#0D1B3E] dark:text-emerald-200 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#0D1B3E] dark:text-emerald-400 shrink-0" />
                {savedMsg}
              </div>
            )}

            {/* STEP 1: Personal Details & Photo */}
            {step === 1 && (
              <section className="w-full rounded-2xl sm:rounded-3xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] overflow-hidden">
                <div className="bg-[#EDE9FE] dark:bg-[#1E293B] px-4 sm:px-6 py-4 sm:py-5 border-b-2 border-[#0D1B3E] dark:border-[#334155] flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] text-[#0D1B3E] dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] dark:text-slate-100">Personal Details & Profile Photo</h2>
                    <p className="text-xs font-medium text-[#0D1B3E]/75 dark:text-slate-300">
                      Upload a clear headshot and verify your personal & academic details.
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
                  {/* Avatar Upload Column */}
                  <div className="lg:col-span-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#0D1B3E] dark:border-[#334155] bg-[#FEF9E7] dark:bg-[#1E293B] p-5 sm:p-6 text-center">
                    <div className="relative h-28 w-28 sm:h-32 sm:w-32 rounded-full border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] bg-[#EDE9FE] dark:bg-[#131C31] overflow-hidden flex items-center justify-center mb-4">
                      {form.avatarUrl ? (
                        <img
                          src={form.avatarUrl}
                          alt="Profile preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <User className="h-12 w-12 text-[#0D1B3E]/60 dark:text-slate-400" />
                      )}
                      {photoUploading && (
                        <div className="absolute inset-0 bg-[#FFFBEB]/80 dark:bg-[#0B1221]/80 flex items-center justify-center">
                          <Loader2 className="h-6 w-6 animate-spin text-[#0D1B3E] dark:text-amber-300" />
                        </div>
                      )}
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />

                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#F59E0B] px-4 py-2 text-xs font-extrabold text-[#0D1B3E] dark:text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] hover:bg-[#FBBF24] transition"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        {form.avatarUrl ? "Change Photo" : "Upload Photo"}
                      </button>
                      {form.avatarUrl && (
                        <button
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, avatarUrl: "" }))}
                          className="inline-flex items-center gap-1 rounded-xl border-2 border-[#0D1B3E] dark:border-rose-700 bg-[#FFE4E6] dark:bg-rose-950/60 px-3 py-2 text-xs font-bold text-[#0D1B3E] dark:text-rose-200 hover:bg-[#FECDD3] dark:hover:bg-rose-900/60 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                    <p className="mt-3 text-[11px] font-medium text-[#0D1B3E]/70 dark:text-slate-300">
                      Upload a clear passport-size photo (JPG, PNG, or WebP).
                    </p>
                  </div>

                  {/* Personal Fields Column */}
                  <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100">
                          Full Name <span className="text-rose-600 dark:text-rose-400">*</span>
                        </label>
                        <span
                          title="Registered name cannot be changed"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0D1B3E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] px-2 py-0.5 rounded-full"
                        >
                          <Lock className="w-3 h-3" />
                          Locked
                        </span>
                      </div>
                      <div className="relative" title="Registered name cannot be changed">
                        <input
                          type="text"
                          value={form.fullName}
                          disabled
                          readOnly
                          title="Registered name cannot be changed"
                          placeholder="e.g. Aarav Sharma"
                          className="w-full rounded-xl border-2 border-[#0D1B3E]/40 dark:border-[#334155] bg-[#FEF9E7] dark:bg-[#1E293B]/70 pl-3.5 pr-9 py-2.5 text-sm font-medium text-[#0D1B3E]/65 dark:text-slate-400 cursor-not-allowed"
                        />
                        <Lock className="w-3.5 h-3.5 text-[#0D1B3E]/50 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold text-[#0D1B3E] dark:text-slate-100">
                          Email Address
                        </label>
                        <span
                          title="Email cannot be changed"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0D1B3E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] px-2 py-0.5 rounded-full"
                        >
                          <Lock className="w-3 h-3" />
                          Locked
                        </span>
                      </div>
                      <div className="relative" title="Email cannot be changed">
                        <input
                          type="email"
                          value={form.email}
                          disabled
                          readOnly
                          title="Email cannot be changed"
                          placeholder="student@example.com"
                          className="w-full rounded-xl border-2 border-[#0D1B3E]/40 dark:border-[#334155] bg-[#FEF9E7] dark:bg-[#1E293B]/70 pl-3.5 pr-9 py-2.5 text-sm font-medium text-[#0D1B3E]/65 dark:text-slate-400 cursor-not-allowed"
                        />
                        <Lock className="w-3.5 h-3.5 text-[#0D1B3E]/50 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                    <div>
                      <label className={labelCls}>Phone Number <span className="text-rose-600 dark:text-rose-400">*</span></label>
                      <div className="relative">
                        <input
                          type="tel"
                          value={form.phone}
                          disabled
                          readOnly
                          title="Registered mobile number cannot be changed"
                          placeholder="+91 98765 43210"
                          className="w-full rounded-xl border-2 border-[#0D1B3E]/40 dark:border-[#334155] bg-[#FEF9E7] dark:bg-[#1E293B]/70 pl-3.5 pr-9 py-2.5 text-sm font-medium text-[#0D1B3E]/65 dark:text-slate-400 cursor-not-allowed"
                        />
                        <Lock className="w-3.5 h-3.5 text-[#0D1B3E]/50 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                    <div>
                      <label className={labelCls}>Date of Birth <span className="text-rose-500">*</span></label>
                      <input
                        type="date"
                        value={form.dateOfBirth}
                        onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Gender <span className="text-rose-500">*</span></label>
                      <select
                        value={form.gender}
                        onChange={(e) => setForm({ ...form, gender: e.target.value })}
                        className={inputCls}
                      >
                        <option value="">Select gender</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                        <option value="Prefer not to say">Prefer not to say</option>
                      </select>
                    </div>
                    <div className="relative">
                      <label className={labelCls}>
                        Blood Group <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={form.bloodGroup}
                        onFocus={() => setBloodDropdownOpen(true)}
                        onBlur={() => setTimeout(() => setBloodDropdownOpen(false), 150)}
                        onChange={(e) => {
                          setForm({ ...form, bloodGroup: e.target.value.toUpperCase() });
                          setBloodDropdownOpen(true);
                        }}
                        placeholder="Type or select (e.g. O+, A1+, Bombay)"
                        className={inputCls}
                      />
                      {bloodDropdownOpen && (
                        <div className="absolute z-30 mt-1.5 w-full max-h-52 overflow-y-auto rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[4px_4px_0px_#020617] p-1.5">
                          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#0D1B3E]/60 dark:text-slate-400">
                            Common &amp; Rare Blood Groups
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {[
                              "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-",
                              "A1+", "A1-", "A2+", "A2-", "A1B+", "A1B-", "A2B+", "A2B-",
                              "Bombay (Oh+)", "Bombay (Oh-)", "Rh-null"
                            ]
                              .filter((bg) =>
                                !form.bloodGroup.trim() ||
                                bg.toUpperCase().includes(form.bloodGroup.trim().toUpperCase())
                              )
                              .map((bg) => (
                                <button
                                  key={bg}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    setForm({ ...form, bloodGroup: bg });
                                    setBloodDropdownOpen(false);
                                  }}
                                  className={`text-left px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                    form.bloodGroup === bg
                                      ? "bg-[#FEF3C7] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-amber-300 border-2 border-[#0D1B3E] dark:border-[#334155]"
                                      : "text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF9E7] dark:hover:bg-[#1E293B]"
                                  }`}
                                >
                                  {bg}
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className={labelCls}>Nationality <span className="text-rose-500">*</span></label>
                      <input
                        type="text"
                        value={form.nationality}
                        onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                        placeholder="Indian"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Education Level <span className="text-rose-500">*</span></label>
                      <select
                        value={form.educationLevel}
                        onChange={(e) => setForm({ ...form, educationLevel: e.target.value })}
                        className={inputCls}
                      >
                        <option value="">Select level</option>
                        <option value="School (Grades 1-8)">School (Grades 1–8)</option>
                        <option value="High School (Grades 9-12)">High School (Grades 9–12)</option>
                        <option value="Undergraduate">Undergraduate</option>
                        <option value="Postgraduate">Postgraduate</option>
                        <option value="Working Professional">Working Professional</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelCls}>Learning Goal <span className="text-rose-500">*</span></label>
                      <input
                        type="text"
                        value={form.learningGoal}
                        onChange={(e) => setForm({ ...form, learningGoal: e.target.value })}
                        placeholder="e.g. Fluent French B1, DELF exam prep, or career communication"
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* STEP 2: Residential Address */}
            {step === 2 && (
              <section className="w-full rounded-2xl sm:rounded-3xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] overflow-hidden">
                <div className="bg-[#E0F2FE] dark:bg-[#1E293B] px-4 sm:px-6 py-4 sm:py-5 border-b-2 border-[#0D1B3E] dark:border-[#334155] flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] text-[#0D1B3E] dark:text-sky-300 flex items-center justify-center shrink-0">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] dark:text-slate-100">Residential Address</h2>
                    <p className="text-xs font-medium text-[#0D1B3E]/75 dark:text-slate-300">
                      Where should we send certificates, study kits, and official correspondence?
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-6 lg:p-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className={labelCls}>Address Line <span className="text-rose-500">*</span></label>
                    <input
                      type="text"
                      value={form.addressLine}
                      onChange={(e) => setForm({ ...form, addressLine: e.target.value })}
                      placeholder="House / Flat No., Street, Locality"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>City <span className="text-rose-500">*</span></label>
                    <input
                      type="text"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      placeholder="e.g. Chennai"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>State <span className="text-rose-500">*</span></label>
                    <input
                      type="text"
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      placeholder="e.g. Tamil Nadu"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Pincode <span className="text-rose-500">*</span></label>
                    <input
                      type="text"
                      value={form.pincode}
                      onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                      placeholder="e.g. 600001"
                      className={inputCls}
                    />
                    {form.pincode.trim().length > 0 && !/^\d{6}$/.test(form.pincode.trim()) && (
                      <p className="mt-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                        6-digit pincode required
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* STEP 3: Parent / Guardian & Emergency Contact */}
            {step === 3 && (
              <section className="w-full rounded-2xl sm:rounded-3xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] overflow-hidden">
                <div className="bg-[#FEF3C7] dark:bg-[#1E293B] px-4 sm:px-6 py-4 sm:py-5 border-b-2 border-[#0D1B3E] dark:border-[#334155] flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] text-[#0D1B3E] dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Users className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] dark:text-slate-100">
                      Parent / Guardian & Emergency Contact
                    </h2>
                    <p className="text-xs font-medium text-[#0D1B3E]/75 dark:text-slate-300">
                      Provide a trusted family or guardian contact for safety and academic updates.
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-6 lg:p-8 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                  <div>
                    <label className={labelCls}>Parent / Guardian Name <span className="text-rose-500">*</span></label>
                    <input
                      type="text"
                      value={form.parentName}
                      onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                      placeholder="Full name"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Relationship</label>
                    <select
                      value={form.parentRelation}
                      onChange={(e) => setForm({ ...form, parentRelation: e.target.value })}
                      className={inputCls}
                    >
                      <option value="Father">Father</option>
                      <option value="Mother">Mother</option>
                      <option value="Guardian">Guardian</option>
                      <option value="Spouse">Spouse</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>
                      Parent / Guardian Phone <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={form.parentPhone}
                      onChange={(e) =>
                        setForm({ ...form, parentPhone: e.target.value.replace(/\D/g, "").slice(0, 10) })
                      }
                      placeholder="10-digit mobile number"
                      className={inputCls}
                    />
                    {form.parentPhone.trim().length > 0 && !/^\d{10}$/.test(form.parentPhone.trim()) && (
                      <p className="mt-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                        10-digit mobile number required
                      </p>
                    )}
                  </div>
                  <div>
                    <label className={labelCls}>Parent / Guardian Email</label>
                    <input
                      type="email"
                      value={form.parentEmail}
                      onChange={(e) => setForm({ ...form, parentEmail: e.target.value })}
                      placeholder="parent@example.com"
                      className={inputCls}
                    />
                  </div>
                </div>
              </section>
            )}

            {/* STEP 4: Review & Confirm */}
            {step === 4 && (
              <section className="w-full rounded-2xl sm:rounded-3xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] overflow-hidden">
                <div className="bg-[#D1FAE5] dark:bg-[#1E293B] px-4 sm:px-6 py-4 sm:py-5 border-b-2 border-[#0D1B3E] dark:border-[#334155] flex flex-wrap items-center justify-between gap-3 sm:gap-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] text-[#0D1B3E] dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold text-[#0D1B3E] dark:text-slate-100">Review & Confirm</h2>
                      <p className="text-xs font-medium text-[#0D1B3E]/75 dark:text-slate-300">
                        Verify your details below and submit to unlock AI Speaking Practice.
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] px-3 py-1 text-xs font-extrabold text-[#0D1B3E] dark:text-emerald-300">
                    <GraduationCap className="h-3.5 w-3.5" />
                    {completionPct}% Ready
                  </span>
                </div>

                <div className="p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                  {/* Card 1: Personal */}
                  <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#EDE9FE] dark:bg-[#1E293B] p-4 sm:p-5 space-y-3 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100">Personal & Photo</h3>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="text-xs font-bold text-[#0D1B3E] dark:text-amber-300 underline hover:opacity-75"
                      >
                        Edit
                      </button>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 rounded-full bg-[#FFFDF5] dark:bg-[#131C31] border-2 border-[#0D1B3E] dark:border-[#334155] overflow-hidden flex items-center justify-center shrink-0">
                        {form.avatarUrl ? (
                          <img src={form.avatarUrl} alt="Avatar" className="h-full w-full object-cover" />
                        ) : (
                          <User className="h-5 w-5 text-[#0D1B3E]/60 dark:text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100 truncate">{form.fullName}</p>
                        <p className="text-xs font-medium text-[#0D1B3E]/75 dark:text-slate-300 truncate">{form.email || "No email"}</p>
                      </div>
                    </div>
                    <dl className="text-xs space-y-1.5 text-[#0D1B3E] dark:text-slate-100 pt-1">
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Phone:</dt>
                        <dd className="font-bold">{form.phone}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">DOB / Gender:</dt>
                        <dd className="font-bold">
                          {form.dateOfBirth} • {form.gender}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Blood Group:</dt>
                        <dd className="font-bold">{form.bloodGroup}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Education:</dt>
                        <dd className="font-bold text-right">{form.educationLevel}</dd>
                      </div>
                    </dl>
                  </div>

                  {/* Card 2: Address */}
                  <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#E0F2FE] dark:bg-[#1E293B] p-4 sm:p-5 space-y-3 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100">Residential Address</h3>
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="text-xs font-bold text-[#0D1B3E] dark:text-amber-300 underline hover:opacity-75"
                      >
                        Edit
                      </button>
                    </div>
                    <dl className="text-xs space-y-2 text-[#0D1B3E] dark:text-slate-100">
                      <div>
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Street Address</dt>
                        <dd className="font-bold mt-0.5">{form.addressLine}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">City:</dt>
                        <dd className="font-bold">{form.city}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">State:</dt>
                        <dd className="font-bold">{form.state}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Pincode:</dt>
                        <dd className="font-bold">{form.pincode}</dd>
                      </div>
                    </dl>
                  </div>

                  {/* Card 3: Guardian */}
                  <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FEF3C7] dark:bg-[#1E293B] p-4 sm:p-5 space-y-3 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-[#0D1B3E] dark:text-slate-100">Guardian & Emergency</h3>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="text-xs font-bold text-[#0D1B3E] dark:text-amber-300 underline hover:opacity-75"
                      >
                        Edit
                      </button>
                    </div>
                    <dl className="text-xs space-y-2 text-[#0D1B3E] dark:text-slate-100">
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Name:</dt>
                        <dd className="font-bold">{form.parentName}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Relationship:</dt>
                        <dd className="font-bold">{form.parentRelation}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Phone:</dt>
                        <dd className="font-bold">{form.parentPhone}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#0D1B3E]/70 dark:text-slate-300">Email:</dt>
                        <dd className="font-bold truncate">{form.parentEmail || "—"}</dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </section>
            )}

            {/* Wizard Navigation Footer */}
            <div className="w-full flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] px-4 sm:px-6 py-4 shadow-[2px_2px_0px_#0D1B3E] sm:shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
              <button
                type="button"
                onClick={handlePrevious}
                disabled={step === 1 || saving}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FEF9E7] dark:bg-[#1E293B] px-4 py-2.5 text-sm font-bold text-[#0D1B3E] dark:text-slate-100 shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] hover:bg-[#FEF3C7] dark:hover:bg-[#334155] disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                <ArrowLeft className="h-4 w-4" />
                Previous
              </button>

              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={saving}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#F59E0B] px-6 py-2.5 text-sm font-extrabold text-[#0D1B3E] dark:text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] hover:bg-[#FBBF24] disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  Next Step
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#F59E0B] px-6 py-2.5 text-sm font-extrabold text-[#0D1B3E] dark:text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] hover:bg-[#FBBF24] disabled:opacity-60 transition"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving Profile...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      Complete & Save Profile
                    </>
                  )}
                </button>
              )}
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
