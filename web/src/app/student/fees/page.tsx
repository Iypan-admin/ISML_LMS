// ============================================================================
// AiYpan LMS — STUDENT: FEES & PAYMENTS (/student/fees)
// Responsive Full-Screen Multi-Course Tuition Fee Ledger & Razorpay Checkout
// ============================================================================

"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  CreditCard,
  Receipt,
  Download,
  CheckCircle2,
  AlertCircle,
  Lock,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Clock,
  Building2,
  Calendar,
  Layers,
  HelpCircle,
  BookOpen,
  ChevronRight,
  GraduationCap,
  BadgeCheck,
  Wallet,
  ArrowUpRight
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import { useToast } from '@/context/ToastContext';
import { initiateRazorpayPayment } from '@/lib/razorpayClient';
import { getTabToken } from '@/lib/tabSession';
import StatusBadge from '@/components/common/StatusBadge';

function readInitialFeesState() {
  const defaultStudent = {
    id: '',
    rollNo: '',
    name: 'Student',
    email: '',
    collegeName: '',
    courseName: '',
    batchName: '',
  };

  if (typeof window === 'undefined') {
    return {
      student: defaultStudent,
      isRetail: false,
      retailFeePaid: false,
      allCourses: [] as any[],
      selectedCourseId: '',
      activeLedger: null as any,
      hasCache: false,
    };
  }

  let student = { ...defaultStudent };
  try {
    const stored = localStorage.getItem('isml_user') || localStorage.getItem('isml_student_profile');
    if (stored) {
      const u = JSON.parse(stored);
      student = {
        id: u.id || u.studentId || '',
        rollNo: u.rollNo || u.studentId || '',
        name: u.name || 'Student',
        email: u.email || '',
        collegeName: u.campusName || u.tenantName || u.collegeName || '',
        courseName: u.enrolledCourseName || u.courseName || '',
        batchName: u.batchName || '',
      };
    }
  } catch {}

  try {
    const cached = localStorage.getItem('isml_retail_fees_cache');
    if (cached) {
      const p = JSON.parse(cached);
      if (p && (p.activeLedger || p.allCourses?.length)) {
        return {
          student,
          isRetail: typeof p.isRetail === 'boolean' ? p.isRetail : false,
          retailFeePaid: typeof p.retailFeePaid === 'boolean' ? p.retailFeePaid : false,
          allCourses: Array.isArray(p.allCourses) ? p.allCourses : [],
          selectedCourseId: p.selectedCourseId || '',
          activeLedger: p.activeLedger || null,
          hasCache: true,
        };
      }
    }
  } catch {}

  return {
    student,
    isRetail: false,
    retailFeePaid: false,
    allCourses: [] as any[],
    selectedCourseId: '',
    activeLedger: student.courseName
      ? {
          rollNo: student.rollNo || '',
          name: student.name || 'Student',
          collegeName: student.collegeName || '',
          program: student.courseName,
          totalFees: 0,
          paidAmount: 0,
          outstandingBalance: 0,
          paymentStatus: 'UNPAID',
          installments: [],
        }
      : null,
    hasCache: Boolean(student.courseName),
  };
}

export default function StudentFeesPage() {
  const { showSuccess, showError, showInfo } = useToast();
  const [initial] = useState(readInitialFeesState);
  const [student, setStudent] = useState<any>(initial.student);

  const [isRetail, setIsRetail] = useState(initial.isRetail);
  const [retailFeePaid, setRetailFeePaid] = useState(initial.retailFeePaid);

  const [allCourses, setAllCourses] = useState<any[]>(initial.allCourses);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(initial.selectedCourseId);
  const [feeRecords, setFeeRecords] = useState<any[]>([]);
  const [activeLedger, setActiveLedger] = useState<any>(initial.activeLedger);
  const [loading, setLoading] = useState(!initial.hasCache);
  const [isProcessing, setIsProcessing] = useState(false);
  const [receiptOverride, setReceiptOverride] = useState<string | null>(null);

  // 1. Background refresh from API
  useEffect(() => {
    const roll = student.rollNo || '';
    const sName = student.name || 'Student';
    const sCourse = student.courseName || '';
    const sCollege = student.collegeName || '';

    // 2. Fetch retail status and retail catalog
    const token = getTabToken();
    const authHeaders: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};

    Promise.all([
      fetch('/api/portals/retail-status', { cache: 'no-store', headers: authHeaders }).then((r) => (r.ok ? r.json() : ({} as any))).catch(() => ({} as any)),
      fetch('/api/portals/public/retail-catalog', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { courses: [] })).catch(() => ({ courses: [] })),
    ]).then(([retailRes, catalogRes]) => {
      setLoading(false);
      const retailData = retailRes?.data || retailRes || {};
      const retailFlag = Boolean(retailData?.isRetail);
      const rFeePaid = Boolean(retailData?.feePaid);
      setIsRetail(retailFlag);
      setRetailFeePaid(rFeePaid);

      if (retailFlag) {
        setStudent((prev: any) => ({ ...prev, collegeName: 'AiYpan Retail' }));
      }

      const catalogCourses = Array.isArray(catalogRes?.data?.courses)
        ? catalogRes.data.courses
        : Array.isArray(catalogRes?.courses)
        ? catalogRes.courses
        : [];
      const rawCourses = catalogCourses;
      const enrolledCourse = retailData?.enrolledCourse;
      const coursesList =
        rawCourses.length > 0
          ? enrolledCourse
            ? rawCourses.some((c: any) => c.id === enrolledCourse.id)
              ? rawCourses.map((c: any) =>
                  c.id === enrolledCourse.id
                    ? { ...c, courseFee: Number(c.courseFee || enrolledCourse.courseFee || 0) }
                    : c
                )
              : [{ ...enrolledCourse, displayName: enrolledCourse.name }, ...rawCourses]
            : rawCourses
          : enrolledCourse
          ? [{ ...enrolledCourse, displayName: enrolledCourse.name }]
          : [];
      const feesList: any[] = [];

      setAllCourses(coursesList);
      setFeeRecords(feesList);

      // Default selected course
      const initialCourse = coursesList.find((c: any) => 
        sCourse && (
          c.name?.toLowerCase().trim() === sCourse.toLowerCase().trim() ||
          c.displayName?.toLowerCase().trim() === sCourse.toLowerCase().trim()
        )
      ) || coursesList[0] || {
        id: 'crs-default',
        name: sCourse || 'Enrolled Course',
        displayName: sCourse || 'Enrolled Course',
        courseFee: 0,
        duration: '80 Hours'
      };

      setSelectedCourseId(initialCourse.id);

      const fee = Number(initialCourse.courseFee || 0);
      const nextLedger = {
        rollNo: roll || '',
        name: sName || 'Student',
        collegeName: retailFlag ? 'AiYpan Retail' : sCollege,
        program: initialCourse.displayName || initialCourse.name,
        totalFees: fee,
        paidAmount: rFeePaid ? fee : 0,
        outstandingBalance: rFeePaid ? 0 : fee,
        paymentStatus: rFeePaid ? 'PAID' : 'UNPAID',
        installments: [
          {
            number: 1,
            title: 'Full Program Tuition & Lifetime Lab Access Fee',
            amount: fee,
            dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
            status: rFeePaid ? 'PAID' : 'UNPAID',
          },
        ],
      };
      setActiveLedger(nextLedger);

      try {
        localStorage.setItem(
          'isml_retail_fees_cache',
          JSON.stringify({
            allCourses: coursesList,
            selectedCourseId: initialCourse.id,
            activeLedger: nextLedger,
            isRetail: retailFlag,
            retailFeePaid: rFeePaid,
          })
        );
      } catch {}
    });
  }, []);

  // When selected course changes
  const handleSelectCourse = (course: any) => {
    setSelectedCourseId(course.id);
    const matchedLedger = feeRecords.find((f: any) => {
      const matchStudent = (student.rollNo && f.rollNo?.toLowerCase() === student.rollNo.toLowerCase()) ||
                           (student.id && f.studentId?.toLowerCase() === student.id.toLowerCase()) ||
                           (student.name && f.name?.toLowerCase().trim() === student.name.toLowerCase().trim());
      const matchCourse = f.program?.toLowerCase().includes(course.name.toLowerCase()) || 
                          course.name?.toLowerCase().includes(f.program?.toLowerCase());
      return matchStudent && matchCourse;
    });

    if (matchedLedger) {
      setActiveLedger(matchedLedger);
    } else {
      const fee = Number(course.courseFee || 0);
      setActiveLedger({
        rollNo: student.rollNo || '',
        name: student.name || 'Student',
        collegeName: isRetail ? 'AiYpan Retail' : (student.collegeName || ''),
        program: course.displayName || course.name,
        totalFees: fee,
        paidAmount: retailFeePaid ? fee : 0,
        outstandingBalance: retailFeePaid ? 0 : fee,
        paymentStatus: retailFeePaid ? 'PAID' : 'UNPAID',
        installments: [
          {
            number: 1,
            title: 'Full Program Tuition & Lifetime Lab Access Fee',
            amount: fee,
            dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
            status: retailFeePaid ? 'PAID' : 'UNPAID',
          },
        ],
      });
    }
  };

  const totalFee = activeLedger?.totalFees || 0;
  const paidAmt = activeLedger?.paidAmount || 0;
  const pendingAmt = Math.max(0, totalFee - paidAmt);
  const isPaid = retailFeePaid || (activeLedger?.paymentStatus === 'PAID' && totalFee > 0 && pendingAmt === 0);
  const settledPercent = totalFee > 0 ? Math.round((paidAmt / totalFee) * 100) : 0;

  const handlePayNow = () => {
    if (isPaid || pendingAmt <= 0) {
      showInfo('Your prescribed fees for this course are already cleared!');
      return;
    }

    setIsProcessing(true);

    initiateRazorpayPayment({
      amount: pendingAmt,
      studentId: student.rollNo || student.id || 'std-current',
      studentName: student.name,
      studentEmail: student.email || `${student.name.toLowerCase().replace(/\s+/g, '.')}@AiYpan.edu`,
      studentPhone: '+91 98401 22334',
      studentFeeLedgerId: activeLedger?.id,
      paymentFor: `Academic Fee Clearance • ${activeLedger?.program || student.courseName}`,
      onSuccess: async (receipt) => {
        setIsProcessing(false);
        setReceiptOverride(receipt.receiptNo);

        // Notify server API
        const token = getTabToken();
        const authHeaders: HeadersInit = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };

        await Promise.all([
          fetch('/api/portals/student-fees', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              action: 'PAY_FEE',
              studentId: student.id,
              rollNo: student.rollNo,
              studentName: student.name,
              studentEmail: student.email,
              amountPaid: pendingAmt,
              receiptNo: receipt.receiptNo,
              paymentRefId: receipt.transactionRef || receipt.paymentId,
            }),
          }).catch(() => {}),
          fetch('/api/portals/retail-fee-paid', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              amountPaid: pendingAmt,
              receiptNo: receipt.receiptNo,
              paymentRefId: receipt.transactionRef || receipt.paymentId,
            }),
          }).catch(() => {}),
        ]);

        setRetailFeePaid(true);

        // Update local state
        setActiveLedger((prev: any) => ({
          ...prev,
          paidAmount: totalFee,
          outstandingBalance: 0,
          paymentStatus: 'PAID',
          lastPaymentDate: new Date().toISOString().split('T')[0],
        }));

        // Broadcast realtime unlock
        window.dispatchEvent(new CustomEvent('isml-realtime-event', { detail: { type: 'STUDENT_FEE_PAID' } }));
        try {
          const bc = new BroadcastChannel('isml_student_status');
          bc.postMessage({ type: 'ACCESS_UNLOCKED', rollNo: student.rollNo });
          bc.close();
        } catch {}

        showSuccess(`Payment Successful! Receipt #${receipt.receiptNo} generated. Access is fully unlocked!`);
      },
      onFailure: (err) => {
        setIsProcessing(false);
        showError(`Payment failed or cancelled: ${err.description || 'Transaction declined'}`);
      },
      onDismiss: () => {
        setIsProcessing(false);
        showInfo('Payment window closed. You can complete fee clearance anytime.');
      },
    });
  };

  return (
    <div className="font-sans w-full max-w-7xl mx-auto space-y-4 sm:space-y-6 pb-12 px-2 sm:px-4 md:px-0">
      {/* ─── Breadcrumb ─── */}
      <Breadcrumbs items={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Tuition Fees' }]} />

      {/* ─── Top Clean Banner ─── */}
      <div className="bg-gradient-to-r from-blue-50/80 via-white to-indigo-50/70 p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-blue-200/70 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border shadow-xs ${
            isPaid ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-blue-600 text-white border-blue-600'
          }`}>
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                Fees &amp; Plan
              </h1>
              <StatusBadge status={isPaid ? 'PAID' : activeLedger?.paymentStatus || 'UNPAID'} />
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 font-medium">
              {student.name || 'Student'} • <span className="text-slate-700 font-semibold">AiYpan</span>
            </p>
          </div>
        </div>

        <div className="w-full md:w-auto">
          {isPaid ? (
            <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center justify-center md:justify-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Full Access Unlocked (Zero Dues)</span>
            </div>
          ) : (
            <button
              onClick={handlePayNow}
              disabled={isProcessing}
              className="w-full md:w-auto px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-blue-500/20 transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CreditCard className="w-4 h-4" />
              <span>{isProcessing ? 'Processing...' : `Pay Course Fee (₹${pendingAmt.toLocaleString()})`}</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Course Selector Tabs (Switch Fee by Course) ─── */}
      <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-blue-600" /> Select Enrolled Course:
          </span>
          <span className="text-[11px] text-slate-400 font-medium">
            {allCourses.length} Available Programs
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
          {allCourses.map((c) => {
            const isSelected = selectedCourseId === c.id;
            return (
              <button
                key={c.id}
                onClick={() => handleSelectCourse(c)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 border ${
                  isSelected
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-500/20'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80'
                }`}
              >
                <GraduationCap className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-slate-400'}`} />
                <span>{c.displayName || c.name}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                  isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/70 text-slate-600'
                }`}>
                  ₹{Number(c.courseFee || 0).toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── 3 Stats Cards ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
        {/* Card 1: Total Prescribed Fee */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-1.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Total Prescribed Fee
              </span>
              <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                Standard Tuition
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono mt-1 block">
              ₹{totalFee.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700 truncate">{activeLedger?.program || student.courseName}</span>
            <span className="font-mono text-slate-400">Fixed</span>
          </div>
        </div>

        {/* Card 2: Amount Cleared */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-1.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
                Amount Cleared
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}>
                {settledPercent}% Settled
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black text-emerald-700 font-mono mt-1 block">
              ₹{paidAmt.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-emerald-700 font-medium">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isPaid ? 'Full Tuition Settled' : 'Partially Settled'}</span>
            </span>
            <span className="font-mono text-slate-400 font-bold">Verified</span>
          </div>
        </div>

        {/* Card 3: Pending Dues */}
        <div className={`p-4 sm:p-5 rounded-2xl border shadow-2xs space-y-1.5 flex flex-col justify-between ${
          pendingAmt > 0 ? 'bg-white border-rose-200/90' : 'bg-white border-slate-200/90'
        }`}>
          <div>
            <div className="flex items-center justify-between">
              <span className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-wider block ${
                pendingAmt > 0 ? 'text-rose-600' : 'text-slate-400'
              }`}>
                Pending Dues
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                pendingAmt > 0 ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-slate-100 text-slate-600'
              }`}>
                {pendingAmt > 0 ? 'Payment Required' : 'Zero Dues'}
              </span>
            </div>
            <span className={`text-xl sm:text-2xl font-black font-mono mt-1 block ${
              pendingAmt > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}>
              ₹{pendingAmt.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className={`font-semibold ${pendingAmt > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
              {pendingAmt > 0 ? 'Tuition Balance Clearance' : 'No Outstanding Balance'}
            </span>
            <span className="text-slate-400 text-[10px]">Single Pay</span>
          </div>
        </div>
      </div>

      {/* ─── One-Time Full Course Tuition Fee Settlement ─── */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-black text-slate-900">
              One-Time Course Tuition & Program Clearance: {activeLedger?.program || student.courseName}
            </h3>
            <p className="text-[11px] text-slate-500 font-medium">Direct single payment • Official verified finance records • Instant lifetime certification access.</p>
          </div>
          <span className="text-[11px] font-mono text-slate-400 bg-slate-100 px-2.5 py-1 rounded-lg self-start sm:self-auto">
            Standard Tuition Policy
          </span>
        </div>

        <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/50 transition">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-800">Complete Program Tuition & Certification Access</span>
              <StatusBadge status={isPaid ? 'PAID' : 'UNPAID'} />
            </div>
            <p className="text-[11px] text-slate-500 font-medium">
              Due Date: <span className="font-mono text-slate-700">Immediate Enrollment</span>
              {receiptOverride && <span className="text-emerald-700 ml-2 font-mono font-bold">• Receipt: #{receiptOverride}</span>}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-base sm:text-xl font-black font-mono text-slate-900 block">
                ₹{pendingAmt > 0 ? pendingAmt.toLocaleString() : totalFee.toLocaleString()}
              </span>
              {pendingAmt > 0 && paidAmt > 0 && (
                <span className="text-[10px] text-slate-400 font-medium block">
                  (Total: ₹{totalFee.toLocaleString()} • Paid: ₹{paidAmt.toLocaleString()})
                </span>
              )}
            </div>

            {!isPaid ? (
              <button
                onClick={handlePayNow}
                disabled={isProcessing}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer active:scale-95 flex items-center gap-2"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Pay Full Fee</span>
              </button>
            ) : (
              <span className="px-3 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Cleared & Enrolled</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
