// ============================================================================
// AiYpan LMS — STUDENT ACCESS LOCK GUARD
// Enforces 10.0 Hours (600 Mins) Free Pass Policy for Unpaid Learners
// Locks Live Classes, Curriculum, & Practice when trial ends until payment
// ============================================================================

"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Lock, CreditCard, Sparkles, ShieldAlert, ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import {
  initiateRazorpayPayment,
  reconcilePendingPayments,
  getPendingPaymentCount,
  type RazorpayReceipt,
} from '@/lib/razorpayClient';
import { getTabToken } from '@/lib/tabSession';
import { useToast } from '@/context/ToastContext';
import PaymentShieldModal, { type PaymentShieldStatus } from '@/components/payments/PaymentShieldModal';

export default function StudentAccessLockGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { showSuccess, showError, showInfo } = useToast();

  const [isLocked, setIsLocked] = useState(false);
  const [retailLockInfo, setRetailLockInfo] = useState<{
    isRetail: boolean;
    completedFreeClass: boolean;
    feePaid: boolean;
    courseName?: string;
    courseFee?: number;
  } | null>(null);
  const [totalStayMins, setTotalStayMins] = useState(0);
  const [student, setStudent] = useState<any>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [feeData, setFeeData] = useState<any>(null);
  const [shieldOpen, setShieldOpen] = useState(false);
  const [shieldStatus, setShieldStatus] = useState<PaymentShieldStatus>('IDLE');
  const [shieldDetail, setShieldDetail] = useState<string | undefined>(undefined);
  const [shieldError, setShieldError] = useState<string | null>(null);
  const [shieldReceiptNo, setShieldReceiptNo] = useState<string | null>(null);
  const [hasPendingVerify, setHasPendingVerify] = useState(false);

  // Excluded safe paths where student can always navigate (e.g. fee payment, profile, change password)
  const isExemptPath =
    pathname.startsWith('/student/fees') ||
    pathname.startsWith('/student/change-password') ||
    pathname.startsWith('/student/complete-profile') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/parent');

  const checkStatus = async () => {
    try {
      let roll = '';
      let sId = '';
      let sName = '';

      const stored = localStorage.getItem('isml_user') || localStorage.getItem('isml_student_profile');
      if (stored) {
        const u = JSON.parse(stored);
        // Only guard student role
        if (u.role && u.role !== 'STUDENT') return;
        roll = u.rollNo || u.studentId || '';
        sId = u.id || u.studentId || '';
        sName = u.name || '';
        setStudent(u);
      } else {
        return;
      }

      // 0. Check Retail Student 1st Free Class Completed -> Lock Until Fee Paid
      try {
        const token = getTabToken() || localStorage.getItem('isml_token') || localStorage.getItem('token');
        const retailRes = await fetch('/api/portals/retail-status', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (retailRes.ok) {
          const retailJson = await retailRes.json();
          const rData = retailJson?.data;
          if (rData?.isRetail) {
            const isRetailLocked = Boolean(rData.completedFreeClass && !rData.feePaid);
            setRetailLockInfo({
              isRetail: true,
              completedFreeClass: Boolean(rData.completedFreeClass),
              feePaid: Boolean(rData.feePaid),
              courseName: rData.enrolledCourse?.name,
              courseFee: rData.enrolledCourse?.courseFee,
            });
            if (isRetailLocked) {
              setIsLocked(true);
              return;
            }
            if (rData.feePaid) {
              setIsLocked(false);
              return;
            }
          }
        }
      } catch {
        // Fallback to standard fee/attendance check
      }

      // 1. Fetch fee status from /api/portals/student-fees
      const feeRes = await fetch('/api/portals/student-fees');
      const feeJson = await feeRes.json();
      const feesList = feeJson?.data || [];
      const myFee = feesList.find((f: any) => {
        if (roll && f.rollNo?.toLowerCase() === roll.toLowerCase()) return true;
        if (sId && f.studentId?.toLowerCase() === sId.toLowerCase()) return true;
        if (sName && f.name?.toLowerCase().trim() === sName.toLowerCase().trim()) return true;
        return false;
      });

      setFeeData(myFee);

      // If fee is paid, student has full unhindered lifetime access
      const isPaid = myFee?.paymentStatus === 'PAID' || (myFee?.outstandingBalance === 0 && myFee?.paidAmount > 0);
      if (isPaid) {
        setIsLocked(false);
        return;
      }

      // 2. If UNPAID, check attended webinar minutes
      const attRes = await fetch('/api/portals/attendance');
      const attJson = await attRes.json();
      const attList = attJson?.data || [];
      const myAtt = attList.filter((a: any) => {
        if (roll && (a.studentRollNo?.toLowerCase() === roll.toLowerCase() || a.studentId?.toLowerCase() === roll.toLowerCase())) return true;
        if (sId && a.studentId?.toLowerCase() === sId.toLowerCase()) return true;
        if (sName && a.studentName?.toLowerCase().trim() === sName.toLowerCase().trim()) return true;
        return false;
      });

      const attendedMins = myAtt.reduce((sum: number, rec: any) => sum + (rec.stayMins || rec.durationMins || 60), 0);
      setTotalStayMins(attendedMins);

      // Lock if 10.0 Hours (600 Mins) completed
      if (attendedMins >= 600) {
        setIsLocked(true);
      } else {
        setIsLocked(false);
      }
    } catch {
      // Fallback safe
    }
  };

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
    const key = student?.rollNo || student?.id || 'std-current';
    setHasPendingVerify(getPendingPaymentCount(key) > 0);
  };

  const settleUnlockSuccess = async (receipt: RazorpayReceipt, fallbackStudent?: any) => {
    const activeStudent = fallbackStudent || student;
    const amount = receipt.amountPaid || retailLockInfo?.courseFee || feeData?.outstandingBalance || 18500;
    setIsProcessing(false);
    setShieldReceiptNo(receipt.receiptNo);
    setHasPendingVerify(getPendingPaymentCount(activeStudent?.rollNo || activeStudent?.id) > 0);

    const token = getTabToken() || localStorage.getItem('isml_token') || localStorage.getItem('token');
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
          studentId: activeStudent?.id,
          rollNo: activeStudent?.rollNo,
          studentName: activeStudent?.name,
          amountPaid: amount,
          receiptNo: receipt.receiptNo,
          paymentRefId: receipt.transactionRef || receipt.paymentId,
        }),
      }).catch(() => {}),
      fetch('/api/portals/retail-fee-paid', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          razorpayPaymentId: receipt.paymentId || receipt.transactionRef,
          amount,
          amountPaid: amount,
          courseId: activeStudent?.courseId,
          receiptNo: receipt.receiptNo,
          paymentRefId: receipt.transactionRef || receipt.paymentId,
        }),
      }).catch(() => {}),
    ]);

    try {
      localStorage.removeItem('isml_retail_fees_cache');
      localStorage.removeItem('isml_retail_profile_cache');
    } catch {}

    setRetailLockInfo((prev) => (prev ? { ...prev, feePaid: true } : prev));
    setIsLocked(false);

    window.dispatchEvent(new CustomEvent('isml-realtime-event', { detail: { type: 'STUDENT_FEE_PAID' } }));
    try {
      const bc = new BroadcastChannel('isml_student_status');
      bc.postMessage({ type: 'ACCESS_UNLOCKED', rollNo: activeStudent?.rollNo });
      bc.close();
    } catch {}

    showSuccess('Payment Successful! Course access has been fully unlocked.');
  };

  useEffect(() => {
    checkStatus();

    const handleSync = () => checkStatus();
    window.addEventListener('isml-realtime-event', handleSync);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('isml_student_status');
      bc.onmessage = (e) => {
        if (e.data?.type === 'ACCESS_UNLOCKED') {
          setIsLocked(false);
        }
      };
    } catch {}

    return () => {
      window.removeEventListener('isml-realtime-event', handleSync);
      bc?.close();
    };
  }, [pathname]);

  useEffect(() => {
    if (isExemptPath) return;

    let active = true;
    let parsedStudent: any = null;
    try {
      const stored = localStorage.getItem('isml_user') || localStorage.getItem('isml_student_profile');
      if (stored) {
        parsedStudent = JSON.parse(stored);
      }
    } catch {}

    if (parsedStudent?.role && parsedStudent.role !== 'STUDENT') return;

    const targetId = parsedStudent?.rollNo || parsedStudent?.id || undefined;
    if (getPendingPaymentCount(targetId) > 0) {
      setHasPendingVerify(true);
    }

    reconcilePendingPayments({
      studentId: targetId,
      onStateChange: (state, detail) => {
        if (active) handleShieldStateChange(state, detail);
      },
      onVerified: (receipt) => {
        if (active) void settleUnlockSuccess(receipt, parsedStudent);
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
  }, [isExemptPath]);

  const handleRetryVerification = async () => {
    const targetId = student?.rollNo || student?.id || undefined;
    setShieldError(null);
    setShieldOpen(true);
    setShieldStatus('VERIFYING');
    setShieldDetail('Reconciling pending payment with server...');

    const result = await reconcilePendingPayments({
      studentId: targetId,
      onStateChange: handleShieldStateChange,
      onVerified: (receipt) => void settleUnlockSuccess(receipt),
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

  const handlePayToUnlock = () => {
    const amount = retailLockInfo?.courseFee || feeData?.outstandingBalance || 18500;
    const studentKey = student?.rollNo || student?.id || 'std-current';
    setShieldError(null);
    setShieldOpen(true);
    setShieldStatus('CREATING_ORDER');
    setShieldDetail('Preparing your encrypted Razorpay order...');
    setIsProcessing(true);

    initiateRazorpayPayment({
      amount,
      studentId: studentKey,
      studentName: student?.name || 'Student',
      studentEmail: student?.email || 'student@AiYpan.edu',
      courseId: student?.courseId,
      paymentFor: 'Instant Course Access Unlock • 10 Hours Pass Expired',
      onStateChange: handleShieldStateChange,
      onSuccess: (receipt) => {
        void settleUnlockSuccess(receipt);
      },
      onFailure: (err) => {
        setIsProcessing(false);
        setShieldError(err.description || 'Declined');
        setHasPendingVerify(getPendingPaymentCount(studentKey) > 0);
        showError(`Payment cancelled or failed: ${err.description || 'Declined'}`);
      },
      onDismiss: () => {
        setIsProcessing(false);
        setHasPendingVerify(getPendingPaymentCount(studentKey) > 0);
        showInfo('Payment window closed. Please complete payment to unlock your portal.');
      },
    });
  };

  const requiredAmount = retailLockInfo?.courseFee || feeData?.outstandingBalance || 18500;
  const isRetailLock = Boolean(retailLockInfo?.isRetail && retailLockInfo?.completedFreeClass && !retailLockInfo?.feePaid);

  return (
    <>
      {isLocked && !isExemptPath ? (
        <div className="relative min-h-[550px] flex items-center justify-center p-4 bg-[#FFFDF5]">
          {/* Blurred background mockup */}
          <div className="absolute inset-0 filter blur-md pointer-events-none opacity-35 overflow-hidden">
            {children}
          </div>

          {/* Lock Paywall Card - AiYpan Neo-Brutalist Pastel */}
          <div className="relative z-20 max-w-lg w-full bg-[#FFFBEB] rounded-3xl border-2 border-[#0D1B3E] shadow-[6px_6px_0px_0px_#0D1B3E] p-6 sm:p-8 text-center space-y-5 animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-2xl bg-[#F59E0B]/20 border-2 border-[#0D1B3E] text-[#0D1B3E] flex items-center justify-center mx-auto shadow-[3px_3px_0px_0px_#0D1B3E]">
              <Lock className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E]">
                {isRetailLock ? '1st Free Class Completed' : '10 Hours Free Access Expired'}
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-[#0D1B3E] tracking-tight">
                Course Access Locked
              </h2>
              <p className="text-xs sm:text-sm text-[#0D1B3E]/80 leading-relaxed max-w-sm mx-auto font-medium">
                {isRetailLock ? (
                  <>
                    You have completed your <strong>1st Free Trial Class</strong>
                    {retailLockInfo?.courseName ? ` for ${retailLockInfo.courseName}` : ''}. Please pay your course fee to unlock live classes, curriculum, speaking practice, exams, and all learning tools.
                  </>
                ) : (
                  <>
                    You have completed your <strong>10.0 Hours Free Access Pass</strong> ({Math.round(totalStayMins / 60)} Hours consumed). Please clear your prescribed program tuition fee to continue attending live classes, accessing lecture recordings, and submitting assessments.
                  </>
                )}
              </p>
            </div>

            <div className="p-4 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] text-left space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#0D1B3E]/70 font-semibold">
                  {isRetailLock ? 'Trial Status:' : 'Free Hours Used:'}
                </span>
                <span className="font-black text-[#0D1B3E]">
                  {isRetailLock ? '1st Free Class Completed' : '10.0 / 10.0 Hours (100%)'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#0D1B3E]/70 font-semibold">Payment Status:</span>
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-black text-[10px]">
                  UNPAID
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#0D1B3E]/15">
                <span className="font-bold text-[#0D1B3E]">Course Fee Required:</span>
                <span className="font-black text-base text-[#0D1B3E] font-mono">
                  ₹{requiredAmount.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <button
                onClick={handlePayToUnlock}
                disabled={isProcessing}
                className="w-full py-3.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_0px_#0D1B3E] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none rounded-2xl text-sm font-black transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <CreditCard className="w-4 h-4" />
                <span>
                  {isProcessing
                    ? 'Opening Payment Gateway...'
                    : `Pay Course Fee (₹${requiredAmount.toLocaleString()})`}
                </span>
              </button>

              <Link
                href="/student/fees"
                className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#0D1B3E]/80 hover:text-[#0D1B3E] underline underline-offset-2 transition py-1"
              >
                <span>View Full Fee Ledger & Installments</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      ) : (
        children
      )}

      {!isExemptPath && (
        <PaymentShieldModal
          isOpen={shieldOpen}
          status={shieldStatus}
          detail={shieldDetail}
          amount={requiredAmount}
          paymentTitle={retailLockInfo?.courseName || 'Course Access Unlock'}
          receiptNo={shieldReceiptNo}
          errorMessage={shieldError}
          hasPendingVerification={hasPendingVerify}
          onRetryPayment={handlePayToUnlock}
          onRetryVerification={hasPendingVerify ? handleRetryVerification : undefined}
          onClose={() => {
            setShieldOpen(false);
            setShieldStatus('IDLE');
            setShieldError(null);
          }}
        />
      )}
    </>
  );
}

