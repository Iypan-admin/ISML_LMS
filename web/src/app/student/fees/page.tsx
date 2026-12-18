// ============================================================================
// AiYpan LMS — STUDENT: FEES & PAYMENTS (/student/fees)
// Responsive Full-Screen Multi-Course Tuition Fee Ledger & Razorpay Checkout
// ============================================================================

"use client";

import React, { useState, useEffect, useLayoutEffect } from 'react';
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
import {
  initiateRazorpayPayment,
  reconcilePendingPayments,
  getPendingPaymentCount,
  type RazorpayReceipt,
} from '@/lib/razorpayClient';
import { getTabToken } from '@/lib/tabSession';
import StatusBadge from '@/components/common/StatusBadge';
import PaymentShieldModal, { type PaymentShieldStatus } from '@/components/payments/PaymentShieldModal';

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
    const cached =
      sessionStorage.getItem('isml_retail_fees_cache') ||
      localStorage.getItem('isml_retail_fees_cache');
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

  useLayoutEffect(() => {
    const fresh = readInitialFeesState();
    if (fresh.hasCache && fresh.allCourses.length > 0) {
      setStudent(fresh.student);
      setIsRetail(fresh.isRetail);
      setRetailFeePaid(fresh.retailFeePaid);
      setAllCourses(fresh.allCourses);
      setSelectedCourseId(fresh.selectedCourseId);
      setActiveLedger(fresh.activeLedger);
      setLoading(false);
    }
  }, []);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(initial.selectedCourseId);
  const [feeRecords, setFeeRecords] = useState<any[]>([]);
  const [activeLedger, setActiveLedger] = useState<any>(initial.activeLedger);
  const [loading, setLoading] = useState(!initial.hasCache);
  const [isProcessing, setIsProcessing] = useState(false);
  const [receiptOverride, setReceiptOverride] = useState<string | null>(null);
  const [shieldOpen, setShieldOpen] = useState(false);
  const [shieldStatus, setShieldStatus] = useState<PaymentShieldStatus>('IDLE');
  const [shieldDetail, setShieldDetail] = useState<string | undefined>(undefined);
  const [shieldError, setShieldError] = useState<string | null>(null);
  const [hasPendingVerify, setHasPendingVerify] = useState(false);

  const studentKey = student.rollNo || student.id || 'std-current';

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

  const handleShieldStateChange = (state: PaymentShieldStatus, detail?: string) => {
    setShieldStatus(state);
    setShieldDetail(detail);
    if (state !== 'IDLE') {
      setShieldOpen(true);
    }
    if (
      state === 'CREATING_ORDER' ||
      state === 'CHECKOUT_OPEN' ||
      state === 'VERIFYING' ||
      state === 'RETRYING'
    ) {
      setIsProcessing(true);
      setShieldError(null);
    } else if (state === 'SUCCESS' || state === 'FAILED' || state === 'DISMISSED') {
      setIsProcessing(false);
    }
    setHasPendingVerify(getPendingPaymentCount(studentKey) > 0);
  };

  const settleFeeSuccess = async (receipt: RazorpayReceipt) => {
    setIsProcessing(false);
    setReceiptOverride(receipt.receiptNo);
    setHasPendingVerify(getPendingPaymentCount(studentKey) > 0);

    const amountSettled = receipt.amountPaid || pendingAmt || totalFee;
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
          amountPaid: amountSettled,
          receiptNo: receipt.receiptNo,
          paymentRefId: receipt.transactionRef || receipt.paymentId,
        }),
      }).catch(() => {}),
      fetch('/api/portals/retail-fee-paid', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          razorpayPaymentId: receipt.paymentId || receipt.transactionRef,
          amount: amountSettled,
          amountPaid: amountSettled,
          courseId: activeLedger?.courseId || selectedCourseId || student?.courseId,
          receiptNo: receipt.receiptNo,
          paymentRefId: receipt.transactionRef || receipt.paymentId,
        }),
      }).catch(() => {}),
    ]);

    try {
      localStorage.removeItem('isml_retail_fees_cache');
      localStorage.removeItem('isml_retail_profile_cache');
    } catch {}

    setRetailFeePaid(true);

    setActiveLedger((prev: any) => {
      const nextTotal = prev?.totalFees || amountSettled;
      return {
        ...prev,
        paidAmount: nextTotal,
        outstandingBalance: 0,
        paymentStatus: 'PAID',
        lastPaymentDate: new Date().toISOString().split('T')[0],
      };
    });

    window.dispatchEvent(new CustomEvent('isml-realtime-event', { detail: { type: 'STUDENT_FEE_PAID' } }));
    try {
      const bc = new BroadcastChannel('isml_student_status');
      bc.postMessage({ type: 'ACCESS_UNLOCKED', rollNo: student.rollNo });
      bc.close();
    } catch {}

    showSuccess(`Payment Successful! Receipt #${receipt.receiptNo} generated. Access is fully unlocked!`);
  };

  useEffect(() => {
    let active = true;
    const targetId = student.rollNo || student.id || undefined;
    if (getPendingPaymentCount(targetId) > 0) {
      setHasPendingVerify(true);
    }

    reconcilePendingPayments({
      studentId: targetId,
      onStateChange: (state, detail) => {
        if (active) handleShieldStateChange(state, detail);
      },
      onVerified: (receipt) => {
        if (active) void settleFeeSuccess(receipt);
      },
    }).then((result) => {
      if (!active) return;
      setHasPendingVerify(result.remainingPending > 0);
      if (result.failed.length > 0 && result.reconciled.length === 0) {
        setShieldOpen(true);
        setShieldStatus('FAILED');
        setShieldError(result.failed[0].error);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const handleRetryVerification = async () => {
    setShieldError(null);
    setShieldOpen(true);
    setShieldStatus('VERIFYING');
    setShieldDetail('Reconciling pending payment with server...');

    const result = await reconcilePendingPayments({
      studentId: student.rollNo || student.id || undefined,
      onStateChange: handleShieldStateChange,
      onVerified: (receipt) => void settleFeeSuccess(receipt),
    });

    setHasPendingVerify(result.remainingPending > 0);
    if (result.failed.length > 0 && result.reconciled.length === 0) {
      setShieldStatus('FAILED');
      setShieldError(result.failed[0].error);
    } else if (result.reconciled.length === 0 && result.remainingPending === 0) {
      setShieldStatus('DISMISSED');
      setShieldDetail('No pending verification found. You can retry payment anytime.');
    }
  };

  const handlePayNow = () => {
    if (isPaid || pendingAmt <= 0) {
      showInfo('Your prescribed fees for this course are already cleared!');
      return;
    }

    setShieldError(null);
    setShieldOpen(true);
    setShieldStatus('CREATING_ORDER');
    setShieldDetail('Preparing your encrypted Razorpay order...');
    setIsProcessing(true);

    initiateRazorpayPayment({
      amount: pendingAmt,
      studentId: studentKey,
      studentName: student.name,
      studentEmail: student.email || `${student.name.toLowerCase().replace(/\s+/g, '.')}@AiYpan.edu`,
      studentPhone: '+91 98401 22334',
      studentFeeLedgerId: activeLedger?.id,
      courseId: activeLedger?.courseId || selectedCourseId || student?.courseId,
      paymentFor: `Academic Fee Clearance • ${activeLedger?.program || student.courseName}`,
      onStateChange: handleShieldStateChange,
      onSuccess: (receipt) => {
        void settleFeeSuccess(receipt);
      },
      onFailure: (err) => {
        setIsProcessing(false);
        setShieldError(err.description || 'Transaction declined');
        setHasPendingVerify(getPendingPaymentCount(studentKey) > 0);
        showError(`Payment failed or cancelled: ${err.description || 'Transaction declined'}`);
      },
      onDismiss: () => {
        setIsProcessing(false);
        setHasPendingVerify(getPendingPaymentCount(studentKey) > 0);
        showInfo('Payment window closed. You can complete fee clearance anytime.');
      },
    });
  };

  return (
    <div className="font-sans w-full min-h-screen bg-[#FFFBEB] text-[#0D1B3E] space-y-4 sm:space-y-6 pb-12 px-3 sm:px-6 overflow-x-hidden">
      {/* ─── Breadcrumb ─── */}
      <Breadcrumbs items={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Tuition Fees' }]} />

      {/* ─── Top Clean Banner ─── */}
      <div className="bg-[#FFFDF5] p-4 sm:p-6 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-4">
          <div className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center shrink-0 border-2 border-[#0D1B3E] ${
            isPaid ? 'bg-[#D1FAE5] text-[#0D1B3E]' : 'bg-[#FEF3C7] text-[#0D1B3E]'
          }`}>
            <Wallet className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] tracking-tight">
                Fees &amp; Plan
              </h1>
              <StatusBadge status={isPaid ? 'PAID' : activeLedger?.paymentStatus || 'UNPAID'} />
            </div>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/70 mt-0.5 font-semibold">
              {student.name || 'Student'} • <span className="text-[#0D1B3E] font-bold">AiYpan</span>
            </p>
          </div>
        </div>

        <div className="w-full md:w-auto">
          {isPaid ? (
            <div className="px-4 py-2.5 bg-[#D1FAE5] border-2 border-[#0D1B3E] text-[#0D1B3E] rounded-xl text-xs font-black flex items-center justify-center md:justify-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0D1B3E]" />
              <span>Full Access Unlocked (Zero Dues)</span>
            </div>
          ) : (
            <button
              onClick={handlePayNow}
              disabled={isProcessing}
              className="w-full md:w-auto px-4 py-2.5 sm:px-6 sm:py-3 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] rounded-xl text-xs sm:text-sm font-black transition-all active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CreditCard className="w-4 h-4" />
              <span>{isProcessing ? 'Processing...' : `Pay Course Fee (₹${pendingAmt.toLocaleString()})`}</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Course Selector Tabs (Switch Fee by Course) ─── */}
      <div className="bg-[#FEF9E7] p-3 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black text-[#0D1B3E] uppercase tracking-wider flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#0D1B3E]" /> Select Enrolled Course:
          </span>
          <span className="text-[11px] text-[#0D1B3E]/70 font-bold">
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
                className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 border-2 ${
                  isSelected
                    ? 'bg-[#F59E0B] text-[#0D1B3E] border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                    : 'bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-[#0D1B3E]/25'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 text-[#0D1B3E]" />
                <span>{c.displayName || c.name}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                  isSelected ? 'bg-[#0D1B3E]/15 text-[#0D1B3E]' : 'bg-[#FEF3C7] text-[#0D1B3E]'
                }`}>
                  ₹{Number(c.courseFee || 0).toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── 3 Stats Cards ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {/* Card 1: Total Prescribed Fee */}
        <div className="bg-[#E0F2FE] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] space-y-1.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-black text-[#0D1B3E]/70 uppercase tracking-wider block">
                Total Prescribed Fee
              </span>
              <span className="text-[10px] font-bold bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]/30 px-2 py-0.5 rounded-full">
                Standard Tuition
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black text-[#0D1B3E] font-mono mt-1 block">
              ₹{totalFee.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-[#0D1B3E]/15 flex items-center justify-between text-[11px] text-[#0D1B3E]/80">
            <span className="font-bold text-[#0D1B3E] truncate">{activeLedger?.program || student.courseName}</span>
            <span className="font-mono text-[#0D1B3E]/60 font-bold">Fixed</span>
          </div>
        </div>

        {/* Card 2: Amount Cleared */}
        <div className="bg-[#D1FAE5] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] space-y-1.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-black text-[#0D1B3E]/70 uppercase tracking-wider block">
                Amount Cleared
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]/30">
                {settledPercent}% Settled
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black text-[#0D1B3E] font-mono mt-1 block">
              ₹{paidAmt.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-[#0D1B3E]/15 flex items-center justify-between text-[11px] text-[#0D1B3E] font-bold">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isPaid ? 'Full Tuition Settled' : 'Partially Settled'}</span>
            </span>
            <span className="font-mono text-[#0D1B3E]/60">Verified</span>
          </div>
        </div>

        {/* Card 3: Pending Dues */}
        <div className={`p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] space-y-1.5 flex flex-col justify-between ${
          pendingAmt > 0 ? 'bg-[#FCE7F3]' : 'bg-[#EDE9FE]'
        }`}>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-black text-[#0D1B3E]/70 uppercase tracking-wider block">
                Pending Dues
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFFDF5] text-[#0D1B3E] border border-[#0D1B3E]/30">
                {pendingAmt > 0 ? 'Payment Required' : 'Zero Dues'}
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black font-mono mt-1 block text-[#0D1B3E]">
              ₹{pendingAmt.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-[#0D1B3E]/15 flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#0D1B3E]">
              {pendingAmt > 0 ? 'Tuition Balance Clearance' : 'No Outstanding Balance'}
            </span>
            <span className="text-[#0D1B3E]/60 text-[10px] font-bold">Single Pay</span>
          </div>
        </div>
      </div>

      {/* ─── One-Time Full Course Tuition Fee Settlement ─── */}
      <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden">
        <div className="p-4 sm:p-5 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-black text-[#0D1B3E]">
              One-Time Course Tuition &amp; Program Clearance: {activeLedger?.program || student.courseName}
            </h3>
            <p className="text-[11px] text-[#0D1B3E]/70 font-semibold">Direct single payment • Official verified finance records • Instant lifetime certification access.</p>
          </div>
          <span className="text-[11px] font-mono font-bold text-[#0D1B3E] bg-[#FEF3C7] border border-[#0D1B3E]/30 px-2.5 py-1 rounded-lg self-start sm:self-auto">
            Standard Tuition Policy
          </span>
        </div>

        <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FEF3C7]/40 transition">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-bold text-[#0D1B3E]">Complete Program Tuition &amp; Certification Access</span>
              <StatusBadge status={isPaid ? 'PAID' : 'UNPAID'} />
            </div>
            <p className="text-[11px] text-[#0D1B3E]/70 font-semibold">
              Due Date: <span className="font-mono text-[#0D1B3E]">Immediate Enrollment</span>
              {receiptOverride && <span className="text-[#0D1B3E] ml-2 font-mono font-black">• Receipt: #{receiptOverride}</span>}
            </p>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <div className="text-left sm:text-right">
              <span className="text-base sm:text-xl font-black font-mono text-[#0D1B3E] block">
                ₹{pendingAmt > 0 ? pendingAmt.toLocaleString() : totalFee.toLocaleString()}
              </span>
              {pendingAmt > 0 && paidAmt > 0 && (
                <span className="text-[10px] text-[#0D1B3E]/60 font-semibold block">
                  (Total: ₹{totalFee.toLocaleString()} • Paid: ₹{paidAmt.toLocaleString()})
                </span>
              )}
            </div>

            {!isPaid ? (
              <button
                onClick={handlePayNow}
                disabled={isProcessing}
                className="px-4 py-2 sm:px-5 sm:py-2.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-black transition cursor-pointer active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex items-center gap-2 shrink-0"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Pay Full Fee</span>
              </button>
            ) : (
              <span className="px-3 py-1.5 bg-[#D1FAE5] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0">
                <CheckCircle2 className="w-4 h-4 text-[#0D1B3E]" />
                <span>Cleared &amp; Enrolled</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <PaymentShieldModal
        isOpen={shieldOpen}
        status={shieldStatus}
        detail={shieldDetail}
        amount={pendingAmt > 0 ? pendingAmt : totalFee}
        paymentTitle={activeLedger?.program || student.courseName || 'Tuition Fee Clearance'}
        receiptNo={receiptOverride}
        errorMessage={shieldError}
        hasPendingVerification={hasPendingVerify}
        onRetryPayment={handlePayNow}
        onRetryVerification={hasPendingVerify ? handleRetryVerification : undefined}
        onClose={() => {
          setShieldOpen(false);
          setShieldStatus('IDLE');
          setShieldError(null);
        }}
      />
    </div>
  );
}
