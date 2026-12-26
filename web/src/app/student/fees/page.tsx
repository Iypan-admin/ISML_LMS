// ============================================================================
// AiYpan LMS — STUDENT: FEES & PAYMENTS (/student/fees)
// Responsive Full-Screen Multi-Course Tuition Fee Ledger & Razorpay Checkout
// ============================================================================

"use client";

import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import {
  CreditCard,
  CheckCircle2,
  BookOpen,
  GraduationCap,
  Wallet,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import { useToast } from '@/context/ToastContext';
import {
  initiateRazorpayPayment,
  reconcilePendingPayments,
  getPendingPaymentCount,
  preloadRazorpayScript,
  loadRazorpayScript,
  syncPaymentUnlockCaches,
  type RazorpayReceipt,
} from '@/lib/razorpayClient';
import { getTabToken } from '@/lib/tabSession';
import { fastCache } from '@/lib/fastCache';
import StatusBadge from '@/components/common/StatusBadge';
import PaymentShieldModal, { type PaymentShieldStatus } from '@/components/payments/PaymentShieldModal';

interface StudentInfoState {
  id: string;
  rollNo: string;
  name: string;
  email: string;
  collegeName: string;
  courseName: string;
  courseId?: string;
  batchName: string;
}

interface InitialFeesState {
  student: StudentInfoState;
  isRetail: boolean;
  retailFeePaid: boolean;
  allCourses: any[];
  feeRecords: any[];
  selectedCourseId: string;
  activeLedger: any;
  receiptOverride: string | null;
  hasCache: boolean;
}

const DEFAULT_STUDENT: StudentInfoState = {
  id: '',
  rollNo: '',
  name: 'Student',
  email: '',
  collegeName: '',
  courseName: '',
  courseId: '',
  batchName: '',
};

function getEmptyInitialState(): InitialFeesState {
  return {
    student: { ...DEFAULT_STUDENT },
    isRetail: false,
    retailFeePaid: false,
    allCourses: [],
    feeRecords: [],
    selectedCourseId: '',
    activeLedger: null,
    receiptOverride: null,
    hasCache: false,
  };
}

function readJsonFromStorages(key: string): any {
  if (typeof window === 'undefined') return null;
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {}
  }
  return null;
}

function writeJsonToBothStorages(key: string, payload: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(payload);
    try {
      sessionStorage.setItem(key, serialized);
    } catch {}
    try {
      localStorage.setItem(key, serialized);
    } catch {}
  } catch {}
}

function resolveClientAuthToken(): string {
  const tabTok = getTabToken();
  if (tabTok) return tabTok;
  if (typeof window === 'undefined') return '';
  try {
    return (
      sessionStorage.getItem('isml_token') ||
      localStorage.getItem('isml_token') ||
      sessionStorage.getItem('token') ||
      localStorage.getItem('token') ||
      ''
    );
  } catch {
    return '';
  }
}

function matchStudentFeeRecord(feesList: any[], student: StudentInfoState): any | null {
  if (!Array.isArray(feesList) || feesList.length === 0) return null;
  const roll = student.rollNo?.toLowerCase().trim();
  const sId = student.id?.toLowerCase().trim();
  const sName = student.name?.toLowerCase().trim();

  return (
    feesList.find((f: any) => {
      if (roll && f.rollNo?.toLowerCase().trim() === roll) return true;
      if (sId && (f.studentId?.toLowerCase().trim() === sId || f.studentUserId?.toLowerCase().trim() === sId)) {
        return true;
      }
      if (sName && sName !== 'student' && f.name?.toLowerCase().trim() === sName) return true;
      return false;
    }) || null
  );
}

function buildLedgerFromCourse(
  course: any,
  student: StudentInfoState,
  isRetail: boolean,
  isPaid: boolean,
  matchedFeeRecord?: any,
) {
  if (matchedFeeRecord && (Number(matchedFeeRecord.totalFees) > 0 || matchedFeeRecord.paymentStatus === 'PAID')) {
    const total = Number(matchedFeeRecord.totalFees || course?.courseFee || 0);
    const paid = isPaid
      ? total || Number(matchedFeeRecord.paidAmount || 0)
      : Number(matchedFeeRecord.paidAmount || 0);
    const outstanding = isPaid ? 0 : Math.max(0, total - paid);
    return {
      ...matchedFeeRecord,
      courseId: matchedFeeRecord.courseId || course?.id,
      rollNo: matchedFeeRecord.rollNo || student.rollNo || '',
      name: matchedFeeRecord.name || student.name || 'Student',
      collegeName: isRetail ? 'AiYpan Retail' : matchedFeeRecord.collegeName || student.collegeName || '',
      program: matchedFeeRecord.program || course?.displayName || course?.name || student.courseName || 'Enrolled Course',
      totalFees: total,
      paidAmount: paid,
      outstandingBalance: outstanding,
      paymentStatus: isPaid || (total > 0 && outstanding === 0) ? 'PAID' : matchedFeeRecord.paymentStatus || 'UNPAID',
    };
  }

  const fee = Number(course?.courseFee || 0);
  return {
    rollNo: student.rollNo || '',
    name: student.name || 'Student',
    collegeName: isRetail ? 'AiYpan Retail' : student.collegeName || '',
    courseId: course?.id,
    program: course?.displayName || course?.name || student.courseName || 'Enrolled Course',
    totalFees: fee,
    paidAmount: isPaid ? fee : 0,
    outstandingBalance: isPaid ? 0 : fee,
    paymentStatus: isPaid ? 'PAID' : 'UNPAID',
    installments: [
      {
        number: 1,
        title: 'Full Program Tuition & Lifetime Lab Access Fee',
        amount: fee,
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
        status: isPaid ? 'PAID' : 'UNPAID',
      },
    ],
  };
}

function readInitialFeesState(): InitialFeesState {
  if (typeof window === 'undefined') {
    return getEmptyInitialState();
  }

  let student: StudentInfoState = { ...DEFAULT_STUDENT };
  let userMarkedPaid = false;

  const u = readJsonFromStorages('isml_user') || readJsonFromStorages('isml_student_profile');
  if (u) {
    student = {
      id: u.id || u.studentId || '',
      rollNo: u.rollNo || u.studentId || '',
      name: u.name || 'Student',
      email: u.email || '',
      collegeName: u.campusName || u.tenantName || u.collegeName || '',
      courseName: u.enrolledCourseName || u.courseName || '',
      courseId: u.courseId || '',
      batchName: u.batchName || '',
    };
    userMarkedPaid = Boolean(
      u.retailFeePaid === true ||
        u.feePaid === true ||
        String(u.paymentStatus || '').toUpperCase() === 'PAID',
    );
  }

  const feesCache =
    readJsonFromStorages('isml_student_fees_cache') ||
    readJsonFromStorages('isml_retail_fees_cache');
  const retailProfileCache = readJsonFromStorages('isml_retail_profile_cache');
  const retailStatusBadge = readJsonFromStorages('aiypan_retail_status');
  const fastRetail = fastCache.get<any>('/api/portals/retail-status');
  const fastFees = fastCache.get<any>('/api/portals/student-fees');

  const cachedRetailObj =
    (feesCache && typeof feesCache.isRetail === 'boolean' ? feesCache : null) ||
    retailProfileCache ||
    fastRetail?.data ||
    fastRetail ||
    retailStatusBadge ||
    null;

  const cachedFeeRecords: any[] = Array.isArray(feesCache?.feeRecords)
    ? feesCache.feeRecords
    : Array.isArray(fastFees?.data)
    ? fastFees.data
    : [];

  const paidFromCaches = Boolean(
    userMarkedPaid ||
      feesCache?.retailFeePaid === true ||
      feesCache?.feePaid === true ||
      String(feesCache?.paymentStatus || '').toUpperCase() === 'PAID' ||
      feesCache?.activeLedger?.paymentStatus === 'PAID' ||
      retailProfileCache?.feePaid === true ||
      retailProfileCache?.retailFeePaid === true ||
      String(retailProfileCache?.paymentStatus || '').toUpperCase() === 'PAID' ||
      retailStatusBadge?.feePaid === true ||
      fastRetail?.data?.feePaid === true ||
      fastRetail?.feePaid === true,
  );

  // 1. Prefer full structured fees cache when it contains valid fee or paid state
  if (feesCache?.activeLedger && (Number(feesCache.activeLedger.totalFees) > 0 || paidFromCaches)) {
    const isRetail = Boolean(feesCache.isRetail ?? cachedRetailObj?.isRetail);
    const ledger = paidFromCaches
      ? {
          ...feesCache.activeLedger,
          paidAmount: Number(feesCache.activeLedger.totalFees || feesCache.activeLedger.paidAmount || 0),
          outstandingBalance: 0,
          paymentStatus: 'PAID',
        }
      : feesCache.activeLedger;

    return {
      student: isRetail ? { ...student, collegeName: 'AiYpan Retail' } : student,
      isRetail,
      retailFeePaid: paidFromCaches,
      allCourses: Array.isArray(feesCache.allCourses) ? feesCache.allCourses : [],
      feeRecords: cachedFeeRecords,
      selectedCourseId: feesCache.selectedCourseId || ledger.courseId || '',
      activeLedger: ledger,
      receiptOverride: feesCache.receiptNo || null,
      hasCache: true,
    };
  }

  // 2. Fallback to retail profile / retail-status cache when enrolledCourse or paid status is known
  const enrolledCourse = cachedRetailObj?.enrolledCourse || retailProfileCache?.enrolledCourse;
  const matchedFee = matchStudentFeeRecord(cachedFeeRecords, student);
  const hasRealFeeAmount =
    Number(enrolledCourse?.courseFee || 0) > 0 || Number(matchedFee?.totalFees || 0) > 0;

  if (hasRealFeeAmount || (paidFromCaches && (enrolledCourse || matchedFee))) {
    const isRetail = Boolean(cachedRetailObj?.isRetail ?? retailProfileCache?.isRetail);
    const coursesList = enrolledCourse
      ? [{ ...enrolledCourse, displayName: enrolledCourse.displayName || enrolledCourse.name }]
      : [];
    const targetCourse = coursesList[0] || {
      id: matchedFee?.courseId || student.courseId || 'crs-default',
      name: matchedFee?.program || student.courseName || 'Enrolled Course',
      displayName: matchedFee?.program || student.courseName || 'Enrolled Course',
      courseFee: Number(matchedFee?.totalFees || 0),
    };
    const nextLedger = buildLedgerFromCourse(targetCourse, student, isRetail, paidFromCaches, matchedFee);

    return {
      student: isRetail ? { ...student, collegeName: 'AiYpan Retail' } : student,
      isRetail,
      retailFeePaid: paidFromCaches,
      allCourses: coursesList,
      feeRecords: cachedFeeRecords,
      selectedCourseId: targetCourse.id,
      activeLedger: nextLedger,
      receiptOverride: feesCache?.receiptNo || retailProfileCache?.receiptNo || null,
      hasCache: true,
    };
  }

  // Never flash 0 or UNPAID when no real fee/course cache exists: show Neo-Brutalist skeleton
  return {
    ...getEmptyInitialState(),
    student,
    retailFeePaid: paidFromCaches,
  };
}

export default function StudentFeesPage() {
  const { showSuccess, showError, showInfo, showWarning } = useToast();

  // Deterministic SSR-safe initial state; synchronous 0ms hydration runs in useLayoutEffect before paint
  const [student, setStudent] = useState<StudentInfoState>(() => ({ ...DEFAULT_STUDENT }));
  const [isRetail, setIsRetail] = useState(false);
  const [retailFeePaid, setRetailFeePaid] = useState(false);
  const [allCourses, setAllCourses] = useState<any[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [feeRecords, setFeeRecords] = useState<any[]>([]);
  const [activeLedger, setActiveLedger] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [receiptOverride, setReceiptOverride] = useState<string | null>(null);
  const [shieldOpen, setShieldOpen] = useState(false);
  const [shieldStatus, setShieldStatus] = useState<PaymentShieldStatus>('IDLE');
  const [shieldDetail, setShieldDetail] = useState<string | undefined>(undefined);
  const [shieldError, setShieldError] = useState<string | null>(null);
  const [hasPendingVerify, setHasPendingVerify] = useState(false);
  const [isReverifying, setIsReverifying] = useState(false);

  const selectedCourseIdRef = useRef(selectedCourseId);
  selectedCourseIdRef.current = selectedCourseId;
  const studentRef = useRef(student);
  studentRef.current = student;
  const activeLedgerRef = useRef(activeLedger);
  activeLedgerRef.current = activeLedger;

  // Synchronous 0ms cache hydration before browser paint
  useLayoutEffect(() => {
    const fresh = readInitialFeesState();
    setStudent(fresh.student);
    studentRef.current = fresh.student;
    setIsRetail(fresh.isRetail);
    setRetailFeePaid(fresh.retailFeePaid);
    if (fresh.receiptOverride) setReceiptOverride(fresh.receiptOverride);
    if (fresh.feeRecords.length > 0) setFeeRecords(fresh.feeRecords);

    const targetKey = fresh.student.rollNo || fresh.student.id || undefined;
    if (getPendingPaymentCount(targetKey) > 0) {
      setHasPendingVerify(true);
    }

    if (fresh.hasCache && fresh.activeLedger) {
      setAllCourses(fresh.allCourses);
      setSelectedCourseId(fresh.selectedCourseId);
      setActiveLedger(fresh.activeLedger);
      setLoading(false);
    }
  }, []);

  const studentKey = student.rollNo || student.id || 'std-current';

  const persistFeesSnapshot = useCallback(
    (payload: {
      allCourses: any[];
      selectedCourseId: string;
      activeLedger: any;
      feeRecords?: any[];
      isRetail: boolean;
      retailFeePaid: boolean;
      receiptNo?: string | null;
    }) => {
      const snapshot = {
        allCourses: payload.allCourses,
        selectedCourseId: payload.selectedCourseId,
        activeLedger: payload.activeLedger,
        feeRecords: payload.feeRecords || [],
        isRetail: payload.isRetail,
        retailFeePaid: payload.retailFeePaid,
        feePaid: payload.retailFeePaid,
        paymentStatus: payload.retailFeePaid ? 'PAID' : payload.activeLedger?.paymentStatus || 'UNPAID',
        ...(payload.receiptNo ? { receiptNo: payload.receiptNo } : {}),
      };
      writeJsonToBothStorages('isml_student_fees_cache', snapshot);
      writeJsonToBothStorages('isml_retail_fees_cache', snapshot);
    },
    [],
  );

  // Eagerly prefetch retail-status, student-fees, retail-catalog, and preload Razorpay SDK
  useEffect(() => {
    let active = true;
    preloadRazorpayScript();

    const currentStudent = readInitialFeesState().student;
    const token = resolveClientAuthToken();
    const authHeaders: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};

    const retailReq = fetch('/api/portals/retail-status', {
      cache: 'no-store',
      headers: authHeaders,
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    const studentFeesReq = fetch('/api/portals/student-fees', {
      cache: 'no-store',
      headers: authHeaders,
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    const catalogReq = fetch('/api/portals/public/retail-catalog', {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    let resolvedRetail: any = null;
    let resolvedFeesList: any[] = [];
    let resolvedCatalog: any[] = [];

    const applyMergedState = (hasCatalog: boolean) => {
      if (!active) return;

      const retailData = resolvedRetail?.data || resolvedRetail || {};
      const retailFlag = Boolean(retailData?.isRetail);
      const matchedFee = matchStudentFeeRecord(resolvedFeesList, currentStudent);
      const feeRecordPaid = Boolean(
        matchedFee &&
          (matchedFee.paymentStatus === 'PAID' ||
            (Number(matchedFee.outstandingBalance) === 0 && Number(matchedFee.paidAmount) > 0)),
      );
      const rFeePaid = Boolean(retailData?.feePaid || feeRecordPaid);

      setIsRetail(retailFlag);
      setRetailFeePaid(rFeePaid);
      setFeeRecords(resolvedFeesList);

      if (retailFlag) {
        setStudent((prev) => ({ ...prev, collegeName: 'AiYpan Retail' }));
      }

      const enrolledCourse = retailData?.enrolledCourse;
      const enrolledCoursesRaw: any[] = Array.isArray(retailData?.enrolledCourses)
        ? retailData.enrolledCourses
        : enrolledCourse
        ? [enrolledCourse]
        : [];

      let coursesList: any[] = [];
      if (enrolledCoursesRaw.length > 0) {
        coursesList = enrolledCoursesRaw.map((ec: any) => {
          const catMatch = resolvedCatalog.find(
            (c: any) =>
              c.id === ec.id ||
              (ec.name && (c.name?.toLowerCase().trim() === ec.name.toLowerCase().trim() || c.displayName?.toLowerCase().trim() === ec.name.toLowerCase().trim())),
          );
          const feeAmount = Number(ec.courseFee || catMatch?.courseFee || matchedFee?.totalFees || 0);
          return {
            ...(catMatch || {}),
            ...ec,
            displayName: ec.displayName || ec.name || catMatch?.displayName || catMatch?.name || 'Enrolled Course',
            courseFee: feeAmount,
          };
        });
      } else if (matchedFee) {
        const catMatch = resolvedCatalog.find(
          (c: any) =>
            c.id === matchedFee.courseId ||
            (matchedFee.program && (c.name?.toLowerCase().trim() === matchedFee.program.toLowerCase().trim() || c.displayName?.toLowerCase().trim() === matchedFee.program.toLowerCase().trim())),
        );
        coursesList = [
          {
            ...(catMatch || {}),
            id: matchedFee.courseId || catMatch?.id || currentStudent.courseId || 'crs-default',
            name: matchedFee.program || catMatch?.name || currentStudent.courseName || 'Enrolled Course',
            displayName: matchedFee.program || catMatch?.displayName || currentStudent.courseName || 'Enrolled Course',
            courseFee: Number(matchedFee.totalFees || catMatch?.courseFee || 0),
            duration: catMatch?.duration || '80 Hours',
          },
        ];
      } else if (currentStudent.courseId || currentStudent.courseName) {
        const sCourseLower = (currentStudent.courseName || '').toLowerCase().trim();
        const catMatch = resolvedCatalog.find(
          (c: any) =>
            (currentStudent.courseId && c.id === currentStudent.courseId) ||
            (sCourseLower && (c.name?.toLowerCase().trim() === sCourseLower || c.displayName?.toLowerCase().trim() === sCourseLower)),
        );
        if (catMatch) {
          coursesList = [{ ...catMatch, courseFee: Number(catMatch.courseFee || 0) }];
        }
      }

      const sCourse = currentStudent.courseName || '';
      const existingSelected = selectedCourseIdRef.current;
      const initialCourse =
        coursesList.find((c: any) => c.id === existingSelected) ||
        coursesList.find(
          (c: any) =>
            sCourse &&
            (c.name?.toLowerCase().trim() === sCourse.toLowerCase().trim() ||
              c.displayName?.toLowerCase().trim() === sCourse.toLowerCase().trim()),
        ) ||
        coursesList[0] ||
        (matchedFee
          ? {
              id: matchedFee.courseId || currentStudent.courseId || 'crs-default',
              name: matchedFee.program || sCourse || 'Enrolled Course',
              displayName: matchedFee.program || sCourse || 'Enrolled Course',
              courseFee: Number(matchedFee.totalFees || 0),
              duration: '80 Hours',
            }
          : hasCatalog
          ? {
              id: 'crs-default',
              name: sCourse || 'Enrolled Course',
              displayName: sCourse || 'Enrolled Course',
              courseFee: 0,
              duration: '80 Hours',
            }
          : null);

      if (!initialCourse) return;

      const nextLedger = buildLedgerFromCourse(
        initialCourse,
        currentStudent,
        retailFlag,
        rFeePaid,
        matchedFee,
      );

      if (coursesList.length > 0 || hasCatalog) {
        setAllCourses(coursesList);
      }
      setSelectedCourseId(initialCourse.id);
      setActiveLedger(nextLedger);
      setLoading(false);

      persistFeesSnapshot({
        allCourses: coursesList,
        selectedCourseId: initialCourse.id,
        activeLedger: nextLedger,
        feeRecords: resolvedFeesList,
        isRetail: retailFlag,
        retailFeePaid: rFeePaid,
      });

      if (rFeePaid) {
        syncPaymentUnlockCaches({
          studentId: currentStudent.id,
          rollNo: currentStudent.rollNo,
          courseId: initialCourse.id,
          courseName: nextLedger.program,
          totalFee: nextLedger.totalFees,
          amountPaid: nextLedger.paidAmount,
          isRetail: retailFlag,
        });
      }
    };

    // Fast path: render as soon as retail-status + student-fees return without blocking on slow catalog
    Promise.all([retailReq, studentFeesReq]).then(([retailRes, feesRes]) => {
      if (!active) return;
      resolvedRetail = retailRes || {};
      if (retailRes) {
        fastCache.set('/api/portals/retail-status', retailRes);
        const rData = retailRes?.data || retailRes;
        if (rData && typeof rData === 'object') {
          writeJsonToBothStorages('isml_retail_profile_cache', {
            ...rData,
            ...(rData.feePaid ? { retailFeePaid: true, paymentStatus: 'PAID' } : {}),
          });
        }
      }
      if (feesRes) {
        fastCache.set('/api/portals/student-fees', feesRes);
        resolvedFeesList = Array.isArray(feesRes?.data)
          ? feesRes.data
          : Array.isArray(feesRes)
          ? feesRes
          : [];
      }

      if (resolvedRetail?.data?.enrolledCourse || resolvedFeesList.length > 0 || resolvedRetail?.data?.feePaid) {
        applyMergedState(false);
      }
    });

    Promise.all([retailReq, studentFeesReq, catalogReq]).then(([retailRes, feesRes, catalogRes]) => {
      if (!active) return;
      resolvedRetail = retailRes || resolvedRetail || {};
      if (feesRes && resolvedFeesList.length === 0) {
        resolvedFeesList = Array.isArray(feesRes?.data)
          ? feesRes.data
          : Array.isArray(feesRes)
          ? feesRes
          : [];
      }
      resolvedCatalog = Array.isArray(catalogRes?.data?.courses)
        ? catalogRes.data.courses
        : Array.isArray(catalogRes?.courses)
        ? catalogRes.courses
        : [];
      applyMergedState(true);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [persistFeesSnapshot]);

  // Listen to storage, custom unlock events, and BroadcastChannel for 0ms cross-view / cross-tab unlock
  useEffect(() => {
    const applyImmediateUnlock = (receiptNo?: string) => {
      setRetailFeePaid(true);
      if (receiptNo) setReceiptOverride(receiptNo);
      setActiveLedger((prev: any) => {
        if (!prev) return prev;
        const nextTotal = prev.totalFees || prev.paidAmount || 0;
        return {
          ...prev,
          paidAmount: nextTotal,
          outstandingBalance: 0,
          paymentStatus: 'PAID',
          lastPaymentDate: new Date().toISOString().split('T')[0],
          installments: Array.isArray(prev.installments)
            ? prev.installments.map((inst: any) => ({ ...inst, status: 'PAID' }))
            : prev.installments,
        };
      });
    };

    const handleRealtime = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.type === 'STUDENT_FEE_PAID') {
        applyImmediateUnlock(detail?.payload?.receiptNo);
      }
    };

    const handleCustomUnlock = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      applyImmediateUnlock(detail?.receiptNo);
    };

    const handleStorage = (e: StorageEvent) => {
      if (
        e.key === 'isml_student_fees_cache' ||
        e.key === 'isml_retail_profile_cache' ||
        e.key === 'isml_user'
      ) {
        const fresh = readInitialFeesState();
        if (fresh.retailFeePaid) {
          applyImmediateUnlock(fresh.receiptOverride || undefined);
        }
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);
    window.addEventListener('isml:payment-unlocked', handleCustomUnlock);
    window.addEventListener('storage', handleStorage);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('isml_student_status');
      bc.onmessage = (e) => {
        if (e.data?.type === 'ACCESS_UNLOCKED') {
          applyImmediateUnlock(e.data?.receiptNo);
        }
      };
    } catch {}

    return () => {
      window.removeEventListener('isml-realtime-event', handleRealtime);
      window.removeEventListener('isml:payment-unlocked', handleCustomUnlock);
      window.removeEventListener('storage', handleStorage);
      bc?.close();
    };
  }, []);

  // When selected course changes
  const handleSelectCourse = (course: any) => {
    setSelectedCourseId(course.id);
    const matchedLedger = feeRecords.find((f: any) => {
      const matchStudent =
        (student.rollNo && f.rollNo?.toLowerCase() === student.rollNo.toLowerCase()) ||
        (student.id && f.studentId?.toLowerCase() === student.id.toLowerCase()) ||
        (student.name && f.name?.toLowerCase().trim() === student.name.toLowerCase().trim());
      const matchCourse =
        f.program?.toLowerCase().includes(course.name.toLowerCase()) ||
        course.name?.toLowerCase().includes(f.program?.toLowerCase());
      return matchStudent && matchCourse;
    });

    const nextLedger = buildLedgerFromCourse(
      course,
      student,
      isRetail,
      retailFeePaid,
      matchedLedger,
    );
    setActiveLedger(nextLedger);
    persistFeesSnapshot({
      allCourses,
      selectedCourseId: course.id,
      activeLedger: nextLedger,
      feeRecords,
      isRetail,
      retailFeePaid,
      receiptNo: receiptOverride,
    });
  };

  const totalFee = activeLedger?.totalFees || 0;
  const paidAmt = activeLedger?.paidAmount || 0;
  const pendingAmt = Math.max(0, totalFee - paidAmt);
  const isPaid =
    retailFeePaid ||
    activeLedger?.paymentStatus === 'PAID' ||
    (totalFee > 0 && pendingAmt === 0);
  const settledPercent = totalFee > 0 ? Math.round((paidAmt / totalFee) * 100) : isPaid ? 100 : 0;

  const handleShieldStateChange = useCallback(
    (state: PaymentShieldStatus, detail?: string) => {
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
      const key = studentRef.current.rollNo || studentRef.current.id || 'std-current';
      setHasPendingVerify(getPendingPaymentCount(key) > 0);
    },
    [],
  );

  const settleFeeSuccess = useCallback(
    async (receipt: RazorpayReceipt) => {
      const currentStudent = studentRef.current;
      const currentLedger = activeLedgerRef.current;
      const currentTotal = currentLedger?.totalFees || 0;
      const currentPending = Math.max(0, currentTotal - (currentLedger?.paidAmount || 0));
      const amountSettled = receipt.amountPaid || currentPending || currentTotal;
      const nextTotal = currentTotal || amountSettled;

      setIsProcessing(false);
      setIsReverifying(false);
      setReceiptOverride(receipt.receiptNo);
      setRetailFeePaid(true);
      setHasPendingVerify(getPendingPaymentCount(currentStudent.rollNo || currentStudent.id) > 0);

      const updatedLedger = {
        ...currentLedger,
        totalFees: nextTotal,
        paidAmount: nextTotal,
        outstandingBalance: 0,
        paymentStatus: 'PAID',
        lastPaymentDate: new Date().toISOString().split('T')[0],
        installments: Array.isArray(currentLedger?.installments)
          ? currentLedger.installments.map((inst: any) => ({ ...inst, status: 'PAID' }))
          : currentLedger?.installments,
      };
      setActiveLedger(updatedLedger);

      // 0ms immediate cache + storage + unlock event propagation across all portal views
      syncPaymentUnlockCaches({
        receipt,
        studentId: currentStudent.id,
        rollNo: currentStudent.rollNo,
        courseId: currentLedger?.courseId || selectedCourseIdRef.current || currentStudent.courseId,
        courseName: currentLedger?.program || currentStudent.courseName,
        totalFee: nextTotal,
        amountPaid: amountSettled,
        isRetail: true,
      });

      showSuccess(
        `Payment Successful! Receipt #${receipt.receiptNo} generated. Access is fully unlocked!`,
      );

      // Ensure retail-fee-paid ledger is synced in backend in background
      const token = resolveClientAuthToken();
      const authHeaders: HeadersInit = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      void fetch('/api/portals/retail-fee-paid', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          razorpayPaymentId: receipt.paymentId || receipt.transactionRef,
          amount: amountSettled,
          amountPaid: amountSettled,
          courseId:
            currentLedger?.courseId || selectedCourseIdRef.current || currentStudent.courseId,
          receiptNo: receipt.receiptNo,
          paymentRefId: receipt.transactionRef || receipt.paymentId,
        }),
      }).catch(() => {});
    },
    [showSuccess],
  );

  // Automatic pending payment reconciliation on mount
  useEffect(() => {
    let active = true;
    const initialStudent = readInitialFeesState().student;
    const targetId = initialStudent.rollNo || initialStudent.id || undefined;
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
  }, [handleShieldStateChange, settleFeeSuccess]);

  const handleRetryVerification = async () => {
    setIsReverifying(true);
    setShieldError(null);
    setShieldOpen(true);
    setShieldStatus('VERIFYING');
    setShieldDetail('Re-verifying payment status with Razorpay & server...');

    try {
      const targetId = student.rollNo || student.id || undefined;
      const result = await reconcilePendingPayments({
        studentId: targetId,
        onStateChange: handleShieldStateChange,
        onVerified: (receipt) => void settleFeeSuccess(receipt),
      });

      setHasPendingVerify(result.remainingPending > 0);
      if (result.reconciled.length > 0) {
        return;
      }
      if (result.failed.length > 0) {
        setShieldStatus('FAILED');
        setShieldError(result.failed[0].error);
      } else {
        setShieldStatus('DISMISSED');
        setShieldDetail(
          'No confirmed payment found yet. If money was debited, wait 10 seconds and tap Re-verify Payment Status or retry payment.',
        );
      }
    } finally {
      setIsReverifying(false);
    }
  };

  const handleBackAttemptToast = useCallback(() => {
    showWarning(
      "Don't go back or exit during payment! Staying on this page keeps your transaction safe.",
      'Payment Shield Active',
    );
  }, [showWarning]);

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
      studentEmail:
        student.email || `${student.name.toLowerCase().replace(/\s+/g, '.')}@AiYpan.edu`,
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

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] p-4 sm:p-6 space-y-5 animate-pulse">
        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2.5">
            <div className="h-6 w-48 rounded-lg bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E]/20 dark:border-[#334155]" />
            <div className="h-3.5 w-72 max-w-full rounded-lg bg-[#0D1B3E]/10 dark:bg-slate-700" />
          </div>
          <div className="h-10 w-44 rounded-xl bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E]/20 dark:border-[#334155]" />
        </div>
        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center gap-2 overflow-hidden">
          <div className="h-8 w-36 rounded-xl bg-[#FEF3C7] dark:bg-[#1E293B]" />
          <div className="h-8 w-36 rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B]" />
          <div className="h-8 w-32 rounded-xl bg-[#E0F2FE] dark:bg-[#1E293B]" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-3"
            >
              <div className="h-3.5 w-28 rounded bg-[#E0F2FE] dark:bg-[#1E293B]" />
              <div className="h-7 w-32 rounded-lg bg-[#FEF3C7] dark:bg-[#1E293B] blur-[1px]" />
              <div className="h-3 w-40 rounded bg-[#0D1B3E]/10 dark:bg-slate-700" />
            </div>
          ))}
        </div>
        <div className="rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-4">
          <div className="h-5 w-56 rounded bg-[#0D1B3E]/10 dark:bg-slate-700" />
          <div className="space-y-2.5">
            <div className="h-16 w-full rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B] border border-[#0D1B3E]/20 dark:border-[#334155]" />
            <div className="h-12 w-full rounded-xl bg-[#FEF3C7]/60 dark:bg-[#1E293B] border border-[#0D1B3E]/15 dark:border-[#334155]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="font-sans w-full min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100 space-y-4 sm:space-y-6 pb-12 px-3 sm:px-6 overflow-x-hidden">
      {/* ─── Breadcrumb ─── */}
      <Breadcrumbs items={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Tuition Fees' }]} />

      {/* ─── Pending Verification Recovery Banner (Same-Page Self-Heal) ─── */}
      {hasPendingVerify && !isPaid && (
        <div className="bg-[#FEF3C7] dark:bg-[#131C31] p-4 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] dark:border-[#334155] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4 text-[#0D1B3E]" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-black text-[#0D1B3E] dark:text-slate-100">
                Pending Payment Verification Detected
              </p>
              <p className="text-[11px] sm:text-xs font-semibold text-[#0D1B3E]/80 dark:text-slate-300">
                If you completed payment during a network blip, tap below to confirm &amp; unlock your course immediately.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRetryVerification}
            disabled={isReverifying}
            className="px-4 py-2.5 bg-[#FFFDF5] dark:bg-[#1E293B] hover:bg-[#F59E0B] text-[#0D1B3E] dark:text-slate-100 dark:hover:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] rounded-xl text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isReverifying ? 'animate-spin' : ''}`} />
            <span>{isReverifying ? 'Re-verifying...' : 'Re-verify Payment Status'}</span>
          </button>
        </div>
      )}

      {/* ─── Top Clean Banner ─── */}
      <div className="bg-[#FFFDF5] dark:bg-[#131C31] p-4 sm:p-6 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-4">
          <div
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center shrink-0 border-2 border-[#0D1B3E] dark:border-[#334155] ${
              isPaid ? 'bg-[#D1FAE5] text-[#0D1B3E]' : 'bg-[#FEF3C7] text-[#0D1B3E]'
            }`}
          >
            <Wallet className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-[#0D1B3E] dark:text-slate-100 tracking-tight">
                Fees &amp; Plan
              </h1>
              <StatusBadge status={isPaid ? 'PAID' : activeLedger?.paymentStatus || 'UNPAID'} />
            </div>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/70 dark:text-slate-300 mt-0.5 font-semibold">
              {student.name || 'Student'} • <span className="text-[#0D1B3E] dark:text-slate-100 font-bold">AiYpan</span>
            </p>
          </div>
        </div>

        <div className="w-full md:w-auto">
          {isPaid ? (
            <div className="px-4 py-2.5 bg-[#D1FAE5] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] rounded-xl text-xs font-black flex items-center justify-center md:justify-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0D1B3E]" />
              <span>Full Access Unlocked (Zero Dues)</span>
            </div>
          ) : (
            <button
              onClick={handlePayNow}
              onMouseEnter={() => void loadRazorpayScript()}
              onFocus={() => void loadRazorpayScript()}
              disabled={isProcessing}
              className="w-full md:w-auto px-4 py-2.5 sm:px-6 sm:py-3 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] rounded-xl text-xs sm:text-sm font-black transition-all active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CreditCard className="w-4 h-4" />
              <span>
                {isProcessing
                  ? 'Processing...'
                  : `Pay Course Fee (₹${pendingAmt.toLocaleString()})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Course Selector Tabs (Switch Fee by Course) ─── */}
      <div className="bg-[#FEF9E7] dark:bg-[#131C31] p-3 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black text-[#0D1B3E] dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#0D1B3E] dark:text-slate-100" /> Select Enrolled Course:
          </span>
          <span className="text-[11px] text-[#0D1B3E]/70 dark:text-slate-300 font-bold">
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
                    ? 'bg-[#F59E0B] text-[#0D1B3E] dark:text-[#0D1B3E] border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]'
                    : 'bg-[#FFFDF5] dark:bg-[#1E293B] hover:bg-[#FEF3C7] dark:hover:bg-[#334155] text-[#0D1B3E] dark:text-slate-100 border-[#0D1B3E]/25 dark:border-[#334155]'
                }`}
              >
                <GraduationCap className={`w-3.5 h-3.5 ${isSelected ? 'text-[#0D1B3E]' : 'text-[#0D1B3E] dark:text-slate-100'}`} />
                <span>{c.displayName || c.name}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                    isSelected
                      ? 'bg-[#0D1B3E]/15 text-[#0D1B3E]'
                      : 'bg-[#FEF3C7] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100'
                  }`}
                >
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
        <div className="bg-[#E0F2FE] dark:bg-[#131C31] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] dark:shadow-[3px_3px_0px_#020617] space-y-1.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-black text-[#0D1B3E]/70 dark:text-slate-300 uppercase tracking-wider block">
                Total Prescribed Fee
              </span>
              <span className="text-[10px] font-bold bg-[#FFFDF5] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 border border-[#0D1B3E]/30 dark:border-[#334155] px-2 py-0.5 rounded-full">
                Standard Tuition
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black text-[#0D1B3E] dark:text-slate-100 font-mono mt-1 block">
              ₹{totalFee.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-[#0D1B3E]/15 dark:border-[#334155] flex items-center justify-between text-[11px] text-[#0D1B3E]/80 dark:text-slate-300">
            <span className="font-bold text-[#0D1B3E] dark:text-slate-100 truncate">
              {activeLedger?.program || student.courseName}
            </span>
            <span className="font-mono text-[#0D1B3E]/60 dark:text-slate-400 font-bold">Fixed</span>
          </div>
        </div>

        {/* Card 2: Amount Cleared */}
        <div className="bg-[#D1FAE5] dark:bg-[#131C31] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] dark:shadow-[3px_3px_0px_#020617] space-y-1.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-black text-[#0D1B3E]/70 dark:text-slate-300 uppercase tracking-wider block">
                Amount Cleared
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFFDF5] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 border border-[#0D1B3E]/30 dark:border-[#334155]">
                {settledPercent}% Settled
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black text-[#0D1B3E] dark:text-slate-100 font-mono mt-1 block">
              ₹{paidAmt.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-[#0D1B3E]/15 dark:border-[#334155] flex items-center justify-between text-[11px] text-[#0D1B3E] dark:text-slate-100 font-bold">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isPaid ? 'Full Tuition Settled' : 'Partially Settled'}</span>
            </span>
            <span className="font-mono text-[#0D1B3E]/60 dark:text-slate-400">Verified</span>
          </div>
        </div>

        {/* Card 3: Pending Dues */}
        <div
          className={`p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] dark:shadow-[3px_3px_0px_#020617] space-y-1.5 flex flex-col justify-between ${
            pendingAmt > 0 ? 'bg-[#FCE7F3] dark:bg-[#131C31]' : 'bg-[#EDE9FE] dark:bg-[#131C31]'
          }`}
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-black text-[#0D1B3E]/70 dark:text-slate-300 uppercase tracking-wider block">
                Pending Dues
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFFDF5] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 border border-[#0D1B3E]/30 dark:border-[#334155]">
                {pendingAmt > 0 ? 'Payment Required' : 'Zero Dues'}
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-black font-mono mt-1 block text-[#0D1B3E] dark:text-slate-100">
              ₹{pendingAmt.toLocaleString()}
            </span>
          </div>
          <div className="pt-2 border-t border-[#0D1B3E]/15 dark:border-[#334155] flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#0D1B3E] dark:text-slate-100">
              {pendingAmt > 0 ? 'Tuition Balance Clearance' : 'No Outstanding Balance'}
            </span>
            <span className="text-[#0D1B3E]/60 dark:text-slate-400 text-[10px] font-bold">Single Pay</span>
          </div>
        </div>
      </div>

      {/* ─── One-Time Full Course Tuition Fee Settlement ─── */}
      <div className="bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] overflow-hidden">
        <div className="p-4 sm:p-5 bg-[#FEF9E7] dark:bg-[#1E293B] border-b-2 border-[#0D1B3E] dark:border-[#334155] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-black text-[#0D1B3E] dark:text-slate-100">
              One-Time Course Tuition &amp; Program Clearance:{' '}
              {activeLedger?.program || student.courseName}
            </h3>
            <p className="text-[11px] text-[#0D1B3E]/70 dark:text-slate-300 font-semibold">
              Direct single payment • Official verified finance records • Instant lifetime
              certification access.
            </p>
          </div>
          <span className="text-[11px] font-mono font-bold text-[#0D1B3E] dark:text-slate-100 bg-[#FEF3C7] dark:bg-[#131C31] border border-[#0D1B3E]/30 dark:border-[#334155] px-2.5 py-1 rounded-lg self-start sm:self-auto">
            Standard Tuition Policy
          </span>
        </div>

        <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FEF3C7]/40 dark:hover:bg-[#1E293B]/60 transition">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-bold text-[#0D1B3E] dark:text-slate-100">
                Complete Program Tuition &amp; Certification Access
              </span>
              <StatusBadge status={isPaid ? 'PAID' : 'UNPAID'} />
            </div>
            <p className="text-[11px] text-[#0D1B3E]/70 dark:text-slate-300 font-semibold">
              Due Date: <span className="font-mono text-[#0D1B3E] dark:text-slate-100">Immediate Enrollment</span>
              {receiptOverride && (
                <span className="text-[#0D1B3E] dark:text-slate-100 ml-2 font-mono font-black">
                  • Receipt: #{receiptOverride}
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <div className="text-left sm:text-right">
              <span className="text-base sm:text-xl font-black font-mono text-[#0D1B3E] dark:text-slate-100 block">
                ₹{pendingAmt > 0 ? pendingAmt.toLocaleString() : totalFee.toLocaleString()}
              </span>
              {pendingAmt > 0 && paidAmt > 0 && (
                <span className="text-[10px] text-[#0D1B3E]/60 dark:text-slate-400 font-semibold block">
                  (Total: ₹{totalFee.toLocaleString()} • Paid: ₹{paidAmt.toLocaleString()})
                </span>
              )}
            </div>

            {!isPaid ? (
              <button
                onClick={handlePayNow}
                onMouseEnter={() => void loadRazorpayScript()}
                onFocus={() => void loadRazorpayScript()}
                disabled={isProcessing}
                className="px-4 py-2 sm:px-5 sm:py-2.5 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] rounded-xl text-xs font-black transition cursor-pointer active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex items-center gap-2 shrink-0 disabled:opacity-50"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{isProcessing ? 'Processing...' : 'Pay Full Fee'}</span>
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
        onBackAttempt={handleBackAttemptToast}
        onClose={() => {
          setShieldOpen(false);
          setShieldStatus('IDLE');
          setShieldError(null);
        }}
      />
    </div>
  );
}
