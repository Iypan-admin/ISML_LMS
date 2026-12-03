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
import StatusBadge from '@/components/common/StatusBadge';

export default function StudentFeesPage() {
  const { showSuccess, showError, showInfo } = useToast();
  const [student, setStudent] = useState<any>({
    id: '',
    rollNo: '',
    name: 'Student',
    email: '',
    collegeName: 'The American College',
    courseName: 'Sample Course',
    batchName: 'Morning Batch',
  });

  const [allCourses, setAllCourses] = useState<any[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [feeRecords, setFeeRecords] = useState<any[]>([]);
  const [activeLedger, setActiveLedger] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [receiptOverride, setReceiptOverride] = useState<string | null>(null);

  // 1. Identify logged in student
  useEffect(() => {
    let roll = '';
    let sId = '';
    let sName = '';
    let sCourse = 'Sample Course';

    try {
      const stored = localStorage.getItem('isml_user') || localStorage.getItem('isml_student_profile');
      if (stored) {
        const u = JSON.parse(stored);
        roll = u.rollNo || u.studentId || '';
        sId = u.id || u.studentId || '';
        sName = u.name || 'Student';
        sCourse = u.enrolledCourseName || u.courseName || 'Sample Course';

        setStudent({
          id: sId,
          rollNo: roll,
          name: sName,
          email: u.email || 'student@AiYpan.edu',
          collegeName: u.campusName || u.tenantName || u.collegeName || 'The American College',
          courseName: sCourse,
          batchName: u.batchName || 'Morning Batch',
        });
      }
    } catch {}

    // 2. Fetch all courses and student fee ledgers
    Promise.all([
      fetch('/api/portals/courses').then((r) => r.json()).catch(() => ({ data: [] })),
      fetch('/api/portals/student-fees').then((r) => r.json()).catch(() => ({ data: [] }))
    ]).then(([coursesRes, feesRes]) => {
      setLoading(false);
      const coursesList = coursesRes?.data || [];
      const feesList = feesRes?.data || [];

      setAllCourses(coursesList);
      setFeeRecords(feesList);

      // Match student's fee ledgers
      const myStudentFees = feesList.filter((s: any) => {
        if (roll && s.rollNo?.toLowerCase() === roll.toLowerCase()) return true;
        if (sId && s.studentId?.toLowerCase() === sId.toLowerCase()) return true;
        if (sName && s.name?.toLowerCase().trim() === sName.toLowerCase().trim()) return true;
        return false;
      });

      // Default selected course
      const initialCourse = coursesList.find((c: any) => 
        c.name?.toLowerCase().trim() === sCourse.toLowerCase().trim() ||
        c.displayName?.toLowerCase().trim() === sCourse.toLowerCase().trim()
      ) || coursesList[0] || {
        id: 'crs-default',
        name: sCourse,
        displayName: sCourse,
        courseFee: 0,
        duration: '80 Hours'
      };

      setSelectedCourseId(initialCourse.id);

      // Match active course fee ledger
      const matchedLedger = myStudentFees.find((f: any) => 
        f.program?.toLowerCase().includes(initialCourse.name.toLowerCase()) ||
        initialCourse.name?.toLowerCase().includes(f.program?.toLowerCase())
      ) || myStudentFees[0] || null;

      if (matchedLedger) {
        setActiveLedger(matchedLedger);
      } else {
        // Fallback default ledger
        setActiveLedger({
          rollNo: roll || 'AMER-2026-918',
          name: sName || 'jk',
          collegeName: student.collegeName || 'The American College',
          program: initialCourse.displayName || initialCourse.name,
          totalFees: initialCourse.courseFee || 0,
          paidAmount: 0,
          outstandingBalance: initialCourse.courseFee || 0,
          paymentStatus: 'UNPAID',
          installments: [
            {
              number: 1,
              title: 'Full Program Tuition & Lifetime Lab Access Fee',
              amount: initialCourse.courseFee || 0,
              dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
              status: 'UNPAID',
            },
          ],
        });
      }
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
      setActiveLedger({
        rollNo: student.rollNo || 'AMER-2026-918',
        name: student.name || 'Student',
        collegeName: student.collegeName || 'The American College',
        program: course.displayName || course.name,
        totalFees: course.courseFee || 0,
        paidAmount: 0,
        outstandingBalance: course.courseFee || 0,
        paymentStatus: 'UNPAID',
        installments: [
          {
            number: 1,
            title: 'Full Program Tuition & Lifetime Lab Access Fee',
            amount: course.courseFee || 0,
            dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
            status: 'UNPAID',
          },
        ],
      });
    }
  };

  const totalFee = activeLedger?.totalFees || 0;
  const paidAmt = activeLedger?.paidAmount || 0;
  const pendingAmt = Math.max(0, totalFee - paidAmt);
  const isPaid = pendingAmt === 0 || activeLedger?.paymentStatus === 'PAID';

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
        await fetch('/api/portals/student-fees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
        }).catch(() => {});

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

      {/* ─── Top Enterprise Banner ─── */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border shadow-xs ${
            isPaid ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-blue-50 text-blue-600 border-blue-200'
          }`}>
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                Student Tuition Fee Ledger
              </h1>
              <StatusBadge status={isPaid ? 'PAID' : activeLedger?.paymentStatus || 'UNPAID'} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-medium">
              Roll No: <span className="font-mono font-bold text-slate-800">{student.rollNo || 'AMER-2026-918'}</span> • {student.collegeName}
            </p>
          </div>
        </div>

        <div>
          {isPaid ? (
            <div className="px-4 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Full Access Unlocked (Zero Dues)</span>
            </div>
          ) : (
            <button
              onClick={handlePayNow}
              disabled={isProcessing}
              className="px-6 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-sm shadow-blue-500/20 transition-all active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CreditCard className="w-4 h-4" />
              <span>{isProcessing ? 'Processing...' : `Pay Course Tuition Fee (₹${pendingAmt.toLocaleString()})`}</span>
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
                {Math.round((paidAmt / totalFee) * 100)}% Settled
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
            10.0 Hours Free Pass Policy
          </span>
        </div>

        <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/50 transition">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-800">Complete Program Tuition & Certification Access</span>
              <StatusBadge status={isPaid ? 'PAID' : 'UNPAID'} />
            </div>
            <p className="text-[11px] text-slate-500 font-medium">
              Due Date: <span className="font-mono text-slate-700">Upon 10 Hours Free Access Expiry</span>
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
