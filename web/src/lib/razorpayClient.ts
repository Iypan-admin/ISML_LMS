// ============================================================================
// AiYpan LMS — ENTERPRISE RAZORPAY CHECKOUT CLIENT (15+ Yrs Standards)
// Features: Same-Origin Proxy Routing, AbortController Timeouts,
// Exponential-Backoff Verification Retries, LocalStorage Drop Recovery,
// Failure & Abandonment Telemetry (fetch keepalive + sendBeacon fallback)
// ============================================================================

import { getTabToken } from '@/lib/tabSession';
import { fastCache } from '@/lib/fastCache';

const RAZORPAY_API_BASE = '/api/portals/finance/razorpay';
const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
const PENDING_VERIFY_STORAGE_KEY = 'isml_pending_payment_verify';
const PENDING_ORDER_INTENT_KEY = 'isml_pending_payment_intent';
const PENDING_FAILURES_STORAGE_KEY = 'isml_pending_payment_failures';

const CREATE_ORDER_TIMEOUT_MS = 20000;
const VERIFY_TIMEOUT_MS = 18000;
const RECONCILE_TIMEOUT_MS = 15000;
const LOG_FAILURE_TIMEOUT_MS = 8000;
const MAX_VERIFY_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 1000;
const INTENT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

let razorpayScriptPromise: Promise<boolean> | null = null;

export type RazorpayPaymentState =
  | 'CREATING_ORDER'
  | 'CHECKOUT_OPEN'
  | 'VERIFYING'
  | 'RETRYING'
  | 'SUCCESS'
  | 'FAILED'
  | 'DISMISSED';

export interface RazorpayReceipt {
  receiptNo: string;
  transactionRef: string;
  paymentId: string;
  orderId: string;
  amountPaid: number;
  status?: string;
  clearedAt?: string;
}

export interface RazorpayFailureInfo {
  code: string;
  description: string;
  step?: string;
  orderId?: string;
  reason?: string;
  retryable?: boolean;
}

export interface RazorpayPaymentOptions {
  amount: number; // in INR
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  studentFeeLedgerId?: string;
  courseId?: string;
  paymentFor: string;
  notes?: Record<string, unknown>;
  onSuccess: (receipt: RazorpayReceipt) => void;
  onFailure: (error: RazorpayFailureInfo) => void;
  onDismiss?: () => void;
  onStateChange?: (state: RazorpayPaymentState, detail?: string) => void;
}

export interface PendingPaymentVerifyRecord {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  studentId: string;
  studentFeeLedgerId?: string;
  courseId?: string;
  amountPaid: number;
  paymentFor: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface PendingPaymentFailureRecord {
  clientEventId: string;
  orderId?: string;
  studentId: string;
  studentFeeLedgerId?: string;
  reason?: string;
  errorCode?: string;
  errorDescription?: string;
  step?: string;
  source?: string;
  amount: number;
  occurredAt: string;
}

export interface PendingPaymentIntentRecord {
  orderId: string;
  studentId: string;
  studentFeeLedgerId?: string;
  courseId?: string;
  amountPaid: number;
  paymentFor: string;
  status: 'ORDER_CREATED' | 'CHECKOUT_OPEN' | 'VERIFYING';
  createdAt: string;
  updatedAt: string;
}

export interface ReconcilePendingResult {
  reconciled: RazorpayReceipt[];
  failed: Array<{ orderId: string; error: string }>;
  flushedFailures: number;
  remainingPending: number;
}

function getAuthToken(): string {
  const tabTok = getTabToken();
  if (tabTok) return tabTok;
  if (typeof window !== 'undefined') {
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
  return '';
}

function buildJsonHeaders(): Record<string, string> {
  const token = getAuthToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function readStorageArray<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  const parseRaw = (raw: string | null): T[] => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as T[];
      if (parsed && typeof parsed === 'object') return [parsed as T];
      return [];
    } catch {
      return [];
    }
  };
  try {
    const sItems = parseRaw(sessionStorage.getItem(key));
    if (sItems.length > 0) return sItems;
  } catch {}
  try {
    const lItems = parseRaw(localStorage.getItem(key));
    if (lItems.length > 0) {
      try {
        sessionStorage.setItem(key, JSON.stringify(lItems));
      } catch {}
      return lItems;
    }
  } catch {}
  return [];
}

function writeStorageArray<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  const serialized = items.length > 0 ? JSON.stringify(items) : null;
  try {
    if (serialized) {
      sessionStorage.setItem(key, serialized);
    } else {
      sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota errors safely
  }
  try {
    if (serialized) {
      localStorage.setItem(key, serialized);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota errors safely
  }
}

function upsertPendingIntent(record: PendingPaymentIntentRecord): void {
  const cutoff = Date.now() - INTENT_MAX_AGE_MS;
  const list = readStorageArray<PendingPaymentIntentRecord>(
    PENDING_ORDER_INTENT_KEY,
  ).filter((item) => {
    const ts = Date.parse(item.createdAt || '');
    return Number.isNaN(ts) || ts >= cutoff;
  });
  const idx = list.findIndex((item) => item.orderId === record.orderId);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...record, updatedAt: new Date().toISOString() };
  } else {
    list.push(record);
  }
  writeStorageArray(PENDING_ORDER_INTENT_KEY, list);
}

function removePendingIntent(orderId: string): void {
  if (!orderId) return;
  const list = readStorageArray<PendingPaymentIntentRecord>(
    PENDING_ORDER_INTENT_KEY,
  ).filter((item) => item.orderId !== orderId);
  writeStorageArray(PENDING_ORDER_INTENT_KEY, list);
}

function upsertPendingVerify(record: PendingPaymentVerifyRecord): void {
  const list = readStorageArray<PendingPaymentVerifyRecord>(
    PENDING_VERIFY_STORAGE_KEY,
  );
  const idx = list.findIndex(
    (item) => item.razorpay_order_id === record.razorpay_order_id,
  );
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...record };
  } else {
    list.push(record);
  }
  writeStorageArray(PENDING_VERIFY_STORAGE_KEY, list);
}

function removePendingVerify(orderId: string): void {
  const list = readStorageArray<PendingPaymentVerifyRecord>(
    PENDING_VERIFY_STORAGE_KEY,
  ).filter((item) => item.razorpay_order_id !== orderId);
  writeStorageArray(PENDING_VERIFY_STORAGE_KEY, list);
  removePendingIntent(orderId);
}

function enqueuePendingFailure(record: PendingPaymentFailureRecord): void {
  const list = readStorageArray<PendingPaymentFailureRecord>(
    PENDING_FAILURES_STORAGE_KEY,
  );
  if (!list.some((item) => item.clientEventId === record.clientEventId)) {
    list.push(record);
    writeStorageArray(PENDING_FAILURES_STORAGE_KEY, list);
  }
}

function removePendingFailure(clientEventId: string): void {
  const list = readStorageArray<PendingPaymentFailureRecord>(
    PENDING_FAILURES_STORAGE_KEY,
  ).filter((item) => item.clientEventId !== clientEventId);
  writeStorageArray(PENDING_FAILURES_STORAGE_KEY, list);
}

function sendBeaconFailure(record: PendingPaymentFailureRecord): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.sendBeacon !== 'function'
  ) {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify(record)], {
      type: 'application/json',
    });
    return navigator.sendBeacon(`${RAZORPAY_API_BASE}/log-failure`, blob);
  } catch {
    return false;
  }
}

async function dispatchFailureTelemetry(
  record: PendingPaymentFailureRecord,
  options?: { allowBeaconFallback?: boolean },
): Promise<boolean> {
  enqueuePendingFailure(record);

  try {
    const res = await fetchWithTimeout(
      `${RAZORPAY_API_BASE}/log-failure`,
      {
        method: 'POST',
        headers: buildJsonHeaders(),
        body: JSON.stringify(record),
        keepalive: true,
      },
      LOG_FAILURE_TIMEOUT_MS,
    );

    if (res.ok) {
      removePendingFailure(record.clientEventId);
      return true;
    }
  } catch {
    // Fall through to beacon fallback when requested
  }

  if (options?.allowBeaconFallback !== false) {
    sendBeaconFailure(record);
  }
  return false;
}

function createFailureRecord(
  input: Omit<PendingPaymentFailureRecord, 'clientEventId' | 'occurredAt'>,
): PendingPaymentFailureRecord {
  const idPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return {
    ...input,
    clientEventId: `rzp_fail_${idPart}`,
    occurredAt: new Date().toISOString(),
  };
}

function extractReceiptFromVerifyOrReconcile(
  json: any,
  fallback: PendingPaymentVerifyRecord,
): RazorpayReceipt | null {
  if (!json || typeof json !== 'object') return null;

  const data = json.data || json;
  const receiptObj = data.receipt || json.receipt || {};
  const txnObj = data.transaction || json.transaction || {};
  const statusStr = String(
    data.status || txnObj.status || json.orderStatus || '',
  ).toUpperCase();

  const isSettled =
    json.verified === true ||
    json.paid === true ||
    data.verified === true ||
    data.paid === true ||
    ['PAID', 'SUCCESS', 'SETTLED', 'CAPTURED'].includes(statusStr) ||
    (json.status === 'success' && Boolean(data.receiptNo || receiptObj.receiptNumber));

  if (!isSettled) return null;

  return {
    receiptNo:
      data.receiptNo ||
      receiptObj.receiptNumber ||
      receiptObj.receiptNo ||
      `RCP-${fallback.razorpay_order_id.slice(-8).toUpperCase()}`,
    transactionRef:
      data.transactionRef ||
      txnObj.transactionRef ||
      txnObj.reference ||
      `RZP-${fallback.razorpay_payment_id.slice(-8)}`,
    paymentId:
      data.paymentId ||
      txnObj.gatewayPaymentId ||
      fallback.razorpay_payment_id,
    orderId:
      data.orderId ||
      data.razorpayOrderId ||
      fallback.razorpay_order_id,
    amountPaid: Number(
      data.amountPaid ?? txnObj.amount ?? fallback.amountPaid,
    ),
    status: statusStr || 'SUCCESS',
    clearedAt: data.clearedAt || txnObj.createdAt || new Date().toISOString(),
  };
}

function readJsonStorage(key: string): Record<string, any> | null {
  if (typeof window === 'undefined') return null;
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, any>;
    } catch {}
  }
  return null;
}

function writeJsonBothStorages(key: string, value: Record<string, any>): string {
  const serialized = JSON.stringify(value);
  try {
    sessionStorage.setItem(key, serialized);
  } catch {}
  try {
    localStorage.setItem(key, serialized);
  } catch {}
  return serialized;
}

function dispatchStorageUpdateEvent(key: string, newValue: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key,
        newValue,
        storageArea: localStorage,
      }),
    );
  } catch {
    try {
      window.dispatchEvent(new Event('storage'));
    } catch {}
  }
}

export interface SyncPaymentUnlockParams {
  receipt?: Partial<RazorpayReceipt>;
  studentId?: string;
  rollNo?: string;
  courseId?: string;
  courseName?: string;
  totalFee?: number;
  amountPaid?: number;
  isRetail?: boolean;
}

/**
 * Synchronously updates all student fee, retail profile, and user caches in
 * sessionStorage + localStorage and broadcasts storage + unlock events so
 * /dashboard, /live-classes, /student/curriculum, and /student/fees unlock in 0ms.
 */
export function syncPaymentUnlockCaches(params: SyncPaymentUnlockParams = {}): void {
  if (typeof window === 'undefined') return;

  const receipt = params.receipt || {};
  const clearedAt = receipt.clearedAt || new Date().toISOString();
  const dateStr = clearedAt.split('T')[0];
  const amountPaid = Number(params.amountPaid ?? receipt.amountPaid ?? 0);

  // 1. Update isml_retail_profile_cache
  const existingProfile = readJsonStorage('isml_retail_profile_cache') || {};
  const nextProfile: Record<string, any> = {
    ...existingProfile,
    isRetail:
      typeof params.isRetail === 'boolean'
        ? params.isRetail
        : existingProfile.isRetail ?? true,
    feePaid: true,
    retailFeePaid: true,
    paymentStatus: 'PAID',
    paidAt: clearedAt,
    ...(receipt.receiptNo ? { receiptNo: receipt.receiptNo } : {}),
  };
  const profileStr = writeJsonBothStorages('isml_retail_profile_cache', nextProfile);

  // 2. Update aiypan_retail_status (used by Sidebar)
  const existingRetailStatus = readJsonStorage('aiypan_retail_status') || {};
  writeJsonBothStorages('aiypan_retail_status', {
    ...existingRetailStatus,
    isRetail: nextProfile.isRetail,
    feePaid: true,
    retailFeePaid: true,
    paymentStatus: 'PAID',
  });

  // 3. Update isml_student_fees_cache & isml_retail_fees_cache
  const existingStudentFees =
    readJsonStorage('isml_student_fees_cache') ||
    readJsonStorage('isml_retail_fees_cache') ||
    {};
  const existingLedger = existingStudentFees.activeLedger || {};
  const resolvedTotalFee = Number(
    params.totalFee || existingLedger.totalFees || amountPaid || 0,
  );
  const nextLedger =
    Object.keys(existingLedger).length > 0 || resolvedTotalFee > 0 || params.courseName
      ? {
          ...existingLedger,
          ...(params.courseId ? { courseId: params.courseId } : {}),
          ...(params.courseName ? { program: params.courseName } : {}),
          totalFees: resolvedTotalFee,
          paidAmount: resolvedTotalFee || amountPaid,
          outstandingBalance: 0,
          paymentStatus: 'PAID',
          lastPaymentDate: dateStr,
          installments: Array.isArray(existingLedger.installments) && existingLedger.installments.length > 0
            ? existingLedger.installments.map((inst: any) => ({ ...inst, status: 'PAID' }))
            : [
                {
                  number: 1,
                  title: 'Full Program Tuition & Lifetime Lab Access Fee',
                  amount: resolvedTotalFee || amountPaid,
                  dueDate: dateStr,
                  status: 'PAID',
                },
              ],
        }
      : undefined;

  const nextFeesCache: Record<string, any> = {
    ...existingStudentFees,
    isRetail: nextProfile.isRetail,
    feePaid: true,
    retailFeePaid: true,
    paymentStatus: 'PAID',
    ...(receipt.receiptNo ? { receiptNo: receipt.receiptNo } : {}),
    clearedAt,
    ...(nextLedger ? { activeLedger: nextLedger } : {}),
  };
  const studentFeesStr = writeJsonBothStorages('isml_student_fees_cache', nextFeesCache);
  const retailFeesStr = writeJsonBothStorages('isml_retail_fees_cache', nextFeesCache);

  // 4. Update isml_user & isml_student_profile
  let resolvedRollNo = params.rollNo || params.studentId || '';
  const existingUser = readJsonStorage('isml_user');
  let userStr: string | null = null;
  if (existingUser) {
    resolvedRollNo = resolvedRollNo || existingUser.rollNo || existingUser.studentId || '';
    userStr = writeJsonBothStorages('isml_user', {
      ...existingUser,
      retailFeePaid: true,
      feePaid: true,
      paymentStatus: 'PAID',
    });
  }
  const existingStudentProfile = readJsonStorage('isml_student_profile');
  if (existingStudentProfile) {
    writeJsonBothStorages('isml_student_profile', {
      ...existingStudentProfile,
      retailFeePaid: true,
      feePaid: true,
      paymentStatus: 'PAID',
    });
  }

  // 5. Update fastCache SWR entries if cached
  try {
    const cachedRetail = fastCache.get<any>('/api/portals/retail-status');
    if (cachedRetail && typeof cachedRetail === 'object') {
      const inner = cachedRetail.data || cachedRetail;
      fastCache.set('/api/portals/retail-status', {
        ...cachedRetail,
        ...(cachedRetail.data
          ? { data: { ...inner, feePaid: true, retailFeePaid: true, paymentStatus: 'PAID' } }
          : { feePaid: true, retailFeePaid: true, paymentStatus: 'PAID' }),
      });
    }
    const cachedFees = fastCache.get<any>('/api/portals/student-fees');
    if (cachedFees && Array.isArray(cachedFees.data)) {
      fastCache.set('/api/portals/student-fees', {
        ...cachedFees,
        data: cachedFees.data.map((row: any) => ({
          ...row,
          paidAmount: row.totalFees || amountPaid || row.paidAmount,
          outstandingBalance: 0,
          paymentStatus: 'PAID',
        })),
      });
    }
  } catch {}

  // 6. Dispatch storage + custom unlock events for 0ms cross-view / cross-tab unlock
  dispatchStorageUpdateEvent('isml_retail_profile_cache', profileStr);
  dispatchStorageUpdateEvent('isml_student_fees_cache', studentFeesStr);
  dispatchStorageUpdateEvent('isml_retail_fees_cache', retailFeesStr);
  if (userStr) {
    dispatchStorageUpdateEvent('isml_user', userStr);
  }

  const unlockDetail = {
    receiptNo: receipt.receiptNo,
    paymentId: receipt.paymentId,
    orderId: receipt.orderId,
    amountPaid,
    retailFeePaid: true,
    paymentStatus: 'PAID',
    rollNo: resolvedRollNo,
  };
  window.dispatchEvent(
    new CustomEvent('isml-realtime-event', {
      detail: { type: 'STUDENT_FEE_PAID', payload: unlockDetail },
    }),
  );
  window.dispatchEvent(
    new CustomEvent('isml:payment-unlocked', { detail: unlockDetail }),
  );
  try {
    const bc = new BroadcastChannel('isml_student_status');
    bc.postMessage({ type: 'ACCESS_UNLOCKED', ...unlockDetail });
    bc.close();
  } catch {}
}

async function tryReconcileOrderById(input: {
  orderId: string;
  amountPaid?: number;
  paymentId?: string;
}): Promise<{ receipt: RazorpayReceipt | null; terminalFailed: boolean; networkOk: boolean }> {
  try {
    const res = await fetchWithTimeout(
      `${RAZORPAY_API_BASE}/reconcile/${encodeURIComponent(input.orderId)}`,
      {
        method: 'GET',
        headers: buildJsonHeaders(),
        cache: 'no-store',
      },
      RECONCILE_TIMEOUT_MS,
    );
    if (!res.ok) {
      return {
        receipt: null,
        terminalFailed: res.status === 404,
        networkOk: res.status < 500,
      };
    }
    const json = await res.json().catch(() => null);
    const data = json?.data || json || {};
    const orderStatus = String(data.orderStatus || '').toUpperCase();
    const fallback: PendingPaymentVerifyRecord = {
      razorpay_order_id: input.orderId,
      razorpay_payment_id: input.paymentId || data?.latestTransaction?.razorpayPaymentId || '',
      razorpay_signature: '',
      studentId: '',
      amountPaid: Number(input.amountPaid ?? data.amount ?? 0),
      paymentFor: '',
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    const receipt = extractReceiptFromVerifyOrReconcile(json, fallback);
    if (receipt) {
      return { receipt, terminalFailed: false, networkOk: true };
    }
    return {
      receipt: null,
      terminalFailed: ['FAILED', 'CANCELLED', 'EXPIRED'].includes(orderStatus),
      networkOk: true,
    };
  } catch {
    return { receipt: null, terminalFailed: false, networkOk: false };
  }
}

async function tryReconcileOrder(
  record: PendingPaymentVerifyRecord,
): Promise<RazorpayReceipt | null> {
  const { receipt } = await tryReconcileOrderById({
    orderId: record.razorpay_order_id,
    amountPaid: record.amountPaid,
    paymentId: record.razorpay_payment_id,
  });
  return receipt;
}

async function verifyPaymentWithRetries(
  record: PendingPaymentVerifyRecord,
  onStateChange?: (state: RazorpayPaymentState, detail?: string) => void,
): Promise<
  | { ok: true; receipt: RazorpayReceipt }
  | { ok: false; code: string; message: string; retryable: boolean }
> {
  upsertPendingVerify(record);

  let lastCode = 'NETWORK_VERIFICATION_ERROR';
  let lastMessage =
    'Network disconnected while verifying payment receipt. Your payment is saved for automatic recovery.';
  let retryable = true;

  for (let attempt = 0; attempt <= MAX_VERIFY_RETRIES; attempt++) {
    if (attempt === 0) {
      onStateChange?.(
        'VERIFYING',
        'Verifying cryptographic payment signature with server...',
      );
    } else {
      const delayMs = INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      onStateChange?.(
        'RETRYING',
        `Slow connection detected — retrying verification (${attempt}/${MAX_VERIFY_RETRIES})...`,
      );
      await sleep(delayMs);

      // Check if an earlier timed-out attempt already settled in DB
      const alreadySettled = await tryReconcileOrder(record);
      if (alreadySettled) {
        removePendingVerify(record.razorpay_order_id);
        return { ok: true, receipt: alreadySettled };
      }
    }

    upsertPendingVerify({
      ...record,
      attempts: (record.attempts || 0) + 1,
    });

    try {
      const verifyRes = await fetchWithTimeout(
        `${RAZORPAY_API_BASE}/verify-payment`,
        {
          method: 'POST',
          headers: buildJsonHeaders(),
          body: JSON.stringify({
            razorpay_order_id: record.razorpay_order_id,
            razorpay_payment_id: record.razorpay_payment_id,
            razorpay_signature: record.razorpay_signature,
            studentId: record.studentId,
            studentFeeLedgerId: record.studentFeeLedgerId,
            courseId: record.courseId,
            amountPaid: record.amountPaid,
            paymentFor: record.paymentFor,
          }),
        },
        VERIFY_TIMEOUT_MS,
      );

      const verifyJson = await verifyRes.json().catch(() => ({}));
      const receipt = extractReceiptFromVerifyOrReconcile(verifyJson, record);

      if (verifyRes.ok && receipt) {
        removePendingVerify(record.razorpay_order_id);
        return { ok: true, receipt };
      }

      const errCode = String(verifyJson?.code || '').toUpperCase();
      const errMsg =
        verifyJson?.message ||
        `Verification returned status ${verifyRes.status}.`;

      const isPermanentClientError =
        errCode === 'INVALID_SIGNATURE' ||
        (verifyRes.status >= 400 &&
          verifyRes.status < 500 &&
          verifyRes.status !== 408 &&
          verifyRes.status !== 429);

      if (isPermanentClientError) {
        removePendingVerify(record.razorpay_order_id);
        return {
          ok: false,
          code: errCode || 'VERIFICATION_FAILED',
          message: errMsg,
          retryable: false,
        };
      }

      lastCode = errCode || `HTTP_${verifyRes.status}`;
      lastMessage = errMsg;
      retryable = true;
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      const isTimeout = e?.name === 'AbortError';
      lastCode = isTimeout
        ? 'VERIFICATION_TIMEOUT'
        : 'NETWORK_VERIFICATION_ERROR';
      lastMessage = isTimeout
        ? 'Verification timed out due to slow network.'
        : e?.message || 'Network disconnected while verifying payment receipt.';
      retryable = true;
    }

    upsertPendingVerify({
      ...record,
      lastError: lastMessage,
    });
  }

  // Final check against reconcile endpoint before giving up
  const reconciledReceipt = await tryReconcileOrder(record);
  if (reconciledReceipt) {
    removePendingVerify(record.razorpay_order_id);
    return { ok: true, receipt: reconciledReceipt };
  }

  return {
    ok: false,
    code: lastCode,
    message: lastMessage,
    retryable,
  };
}

// Reconcile any interrupted verification, pending order intent, or unsent failure telemetry
export async function reconcilePendingPayments(options?: {
  studentId?: string;
  onVerified?: (receipt: RazorpayReceipt) => void;
  onStateChange?: (state: RazorpayPaymentState, detail?: string) => void;
}): Promise<ReconcilePendingResult> {
  if (typeof window === 'undefined') {
    return { reconciled: [], failed: [], flushedFailures: 0, remainingPending: 0 };
  }

  const reconciled: RazorpayReceipt[] = [];
  const failed: Array<{ orderId: string; error: string }> = [];
  const handledOrderIds = new Set<string>();

  const pendingVerifications = readStorageArray<PendingPaymentVerifyRecord>(
    PENDING_VERIFY_STORAGE_KEY,
  );
  const targetVerifications = options?.studentId
    ? pendingVerifications.filter(
        (item) => item.studentId === options.studentId,
      )
    : pendingVerifications;

  for (const record of targetVerifications) {
    handledOrderIds.add(record.razorpay_order_id);
    // 1. Check DB/Razorpay state first via /reconcile/:orderId
    const alreadySettled = await tryReconcileOrder(record);
    if (alreadySettled) {
      removePendingVerify(record.razorpay_order_id);
      syncPaymentUnlockCaches({
        receipt: alreadySettled,
        studentId: record.studentId,
        courseId: record.courseId,
        amountPaid: alreadySettled.amountPaid || record.amountPaid,
      });
      reconciled.push(alreadySettled);
      options?.onStateChange?.(
        'SUCCESS',
        `Recovered confirmed payment! Receipt #${alreadySettled.receiptNo}`,
      );
      options?.onVerified?.(alreadySettled);
      continue;
    }

    // 2. Otherwise retry verify-payment with saved Razorpay signature
    const result = await verifyPaymentWithRetries(record, options?.onStateChange);
    if (result.ok) {
      syncPaymentUnlockCaches({
        receipt: result.receipt,
        studentId: record.studentId,
        courseId: record.courseId,
        amountPaid: result.receipt.amountPaid || record.amountPaid,
      });
      reconciled.push(result.receipt);
      options?.onStateChange?.(
        'SUCCESS',
        `Payment recovered and verified! Receipt #${result.receipt.receiptNo}`,
      );
      options?.onVerified?.(result.receipt);
    } else {
      failed.push({
        orderId: record.razorpay_order_id,
        error: result.message,
      });
      if (!result.retryable) {
        await dispatchFailureTelemetry(
          createFailureRecord({
            orderId: record.razorpay_order_id,
            studentId: record.studentId,
            studentFeeLedgerId: record.studentFeeLedgerId,
            errorCode: result.code,
            errorDescription: result.message,
            reason: 'RECONCILE_VERIFICATION_REJECTED',
            step: 'reconcile_verify',
            amount: record.amountPaid,
          }),
          { allowBeaconFallback: false },
        );
      }
    }
  }

  // 2b. Also reconcile any saved pending order intents (e.g. tab refreshed during checkout)
  const pendingIntents = readStorageArray<PendingPaymentIntentRecord>(
    PENDING_ORDER_INTENT_KEY,
  );
  const targetIntents = (
    options?.studentId
      ? pendingIntents.filter((item) => item.studentId === options.studentId)
      : pendingIntents
  ).filter((item) => !handledOrderIds.has(item.orderId));

  for (const intent of targetIntents) {
    options?.onStateChange?.(
      'VERIFYING',
      'Checking order status with Razorpay & server...',
    );
    const { receipt, terminalFailed } = await tryReconcileOrderById({
      orderId: intent.orderId,
      amountPaid: intent.amountPaid,
    });
    if (receipt) {
      removePendingIntent(intent.orderId);
      syncPaymentUnlockCaches({
        receipt,
        studentId: intent.studentId,
        courseId: intent.courseId,
        amountPaid: receipt.amountPaid || intent.amountPaid,
      });
      reconciled.push(receipt);
      options?.onStateChange?.(
        'SUCCESS',
        `Recovered confirmed payment! Receipt #${receipt.receiptNo}`,
      );
      options?.onVerified?.(receipt);
    } else if (terminalFailed) {
      removePendingIntent(intent.orderId);
    }
  }

  // 3. Flush queued failure telemetry
  let flushedFailures = 0;
  const pendingFailures = readStorageArray<PendingPaymentFailureRecord>(
    PENDING_FAILURES_STORAGE_KEY,
  );
  for (const failureRecord of pendingFailures) {
    const sent = await dispatchFailureTelemetry(failureRecord, {
      allowBeaconFallback: false,
    });
    if (sent) {
      flushedFailures += 1;
    }
  }

  const remainingPending = getPendingPaymentCount(options?.studentId);

  return {
    reconciled,
    failed,
    flushedFailures,
    remainingPending,
  };
}

export function getPendingPaymentCount(studentId?: string): number {
  const verifyList = readStorageArray<PendingPaymentVerifyRecord>(
    PENDING_VERIFY_STORAGE_KEY,
  );
  const intentList = readStorageArray<PendingPaymentIntentRecord>(
    PENDING_ORDER_INTENT_KEY,
  );
  const orderIds = new Set<string>();
  for (const item of verifyList) {
    if (!studentId || item.studentId === studentId) {
      orderIds.add(item.razorpay_order_id);
    }
  }
  for (const item of intentList) {
    if (!studentId || item.studentId === studentId) {
      orderIds.add(item.orderId);
    }
  }
  return orderIds.size;
}

// Preconnect + preload Razorpay SDK in the background for 0ms checkout open
export function preloadRazorpayScript(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!(window as any).Razorpay) {
    const ensureHint = (rel: string, href: string, asType?: string) => {
      const selector = asType
        ? `link[rel="${rel}"][href="${href}"][as="${asType}"]`
        : `link[rel="${rel}"][href="${href}"]`;
      if (document.head.querySelector(selector)) return;
      const link = document.createElement('link');
      link.rel = rel;
      link.href = href;
      if (asType) link.as = asType;
      if (rel === 'preconnect') link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    };
    ensureHint('dns-prefetch', 'https://checkout.razorpay.com');
    ensureHint('preconnect', 'https://checkout.razorpay.com');
    ensureHint('preload', RAZORPAY_SCRIPT_SRC, 'script');
  }
  void loadRazorpayScript();
}

// Ensure Razorpay SDK script is loaded reliably once in window
export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_SRC}"]`,
    );
    if (existing) {
      if ((window as any).Razorpay) {
        resolve(true);
        return;
      }
      const onLoad = () => resolve(Boolean((window as any).Razorpay));
      const onError = () => {
        razorpayScriptPromise = null;
        existing.remove();
        resolve(false);
      };
      existing.addEventListener('load', onLoad, { once: true });
      existing.addEventListener('error', onError, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(Boolean((window as any).Razorpay));
    script.onerror = () => {
      razorpayScriptPromise = null;
      script.remove();
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

export async function initiateRazorpayPayment(
  options: RazorpayPaymentOptions,
): Promise<void> {
  const emitState = (state: RazorpayPaymentState, detail?: string) => {
    try {
      options.onStateChange?.(state, detail);
    } catch {
      // Never let UI listener errors break payment settlement
    }
  };

  try {
    emitState('CREATING_ORDER', 'Creating encrypted payment order...');

    // Load Razorpay SDK and create server order in parallel for 0ms checkout open
    const scriptPromise = loadRazorpayScript();

    let orderRes: Response;
    try {
      orderRes = await fetchWithTimeout(
        `${RAZORPAY_API_BASE}/create-order`,
        {
          method: 'POST',
          headers: buildJsonHeaders(),
          body: JSON.stringify({
            amount: options.amount,
            currency: 'INR',
            receipt: `RCP_${options.studentId.slice(0, 8)}_${Date.now().toString().slice(-4)}`,
            studentFeeLedgerId: options.studentFeeLedgerId,
            notes: {
              studentId: options.studentId,
              studentName: options.studentName,
              paymentFor: options.paymentFor,
              studentFeeLedgerId: options.studentFeeLedgerId,
              courseId: options.courseId,
              ...(options.notes || {}),
            },
          }),
        },
        CREATE_ORDER_TIMEOUT_MS,
      );
    } catch (orderErr: unknown) {
      const e = orderErr as { name?: string; message?: string };
      const isTimeout = e?.name === 'AbortError';
      const code = isTimeout ? 'ORDER_CREATION_TIMEOUT' : 'ORDER_NETWORK_ERROR';
      const description = isTimeout
        ? 'Order creation timed out on a slow connection. Please retry.'
        : e?.message || 'Unable to reach payment server.';

      void dispatchFailureTelemetry(
        createFailureRecord({
          studentId: options.studentId,
          studentFeeLedgerId: options.studentFeeLedgerId,
          errorCode: code,
          errorDescription: description,
          reason: 'CREATE_ORDER_NETWORK_FAILURE',
          step: 'create_order',
          amount: options.amount,
        }),
      );

      emitState('FAILED', description);
      options.onFailure({
        code,
        description,
        step: 'create_order',
        retryable: true,
      });
      return;
    }

    const orderJson = await orderRes.json().catch(() => ({}));
    if (!orderRes.ok || orderJson.status !== 'success' || !orderJson.data?.orderId) {
      const description =
        orderJson?.message ||
        'Payment server failed to generate a secured order token.';

      void dispatchFailureTelemetry(
        createFailureRecord({
          studentId: options.studentId,
          studentFeeLedgerId: options.studentFeeLedgerId,
          errorCode: 'ORDER_CREATION_FAILED',
          errorDescription: description,
          reason: 'CREATE_ORDER_REJECTED',
          step: 'create_order',
          amount: options.amount,
        }),
      );

      emitState('FAILED', description);
      options.onFailure({
        code: 'ORDER_CREATION_FAILED',
        description,
        step: 'create_order',
        retryable: orderRes.status >= 500,
      });
      return;
    }

    const isLoaded = await scriptPromise;
    if (!isLoaded) {
      const description =
        'Unable to load secure Razorpay gateway. Please check your internet connection.';
      emitState('FAILED', description);
      options.onFailure({
        code: 'SDK_LOAD_FAILED',
        description,
        step: 'sdk_load',
        retryable: true,
      });
      return;
    }

    const { orderId, amount: amountInPaise, keyId } = orderJson.data;
    const nowIso = new Date().toISOString();

    // Persist pending order intent immediately in sessionStorage + localStorage
    upsertPendingIntent({
      orderId,
      studentId: options.studentId,
      studentFeeLedgerId: options.studentFeeLedgerId,
      courseId: options.courseId,
      amountPaid: options.amount,
      paymentFor: options.paymentFor,
      status: 'CHECKOUT_OPEN',
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    let isVerifyingOrSettled = false;
    let hasTerminalFailure = false;

    // 2. Configure Standard Razorpay Checkout
    const rzpOptions = {
      key:
        keyId ||
        process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
        'rzp_test_T5DcdVTGyG5UPE',
      amount: amountInPaise,
      currency: 'INR',
      name: 'AiYpan Foreign Languages Academy',
      description: options.paymentFor,
      image: 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=150',
      order_id: orderId,
      prefill: {
        name: options.studentName,
        email: options.studentEmail,
        contact: options.studentPhone || '+91 97890 12345',
      },
      notes: {
        paymentFor: options.paymentFor,
        studentId: options.studentId,
      },
      theme: {
        color: '#0052CC',
      },
      modal: {
        ondismiss: async () => {
          if (isVerifyingOrSettled) return;

          // Safety check: if UPI/QR settled right as modal dismissed, reconcile & unlock immediately
          const { receipt, terminalFailed, networkOk } = await tryReconcileOrderById({
            orderId,
            amountPaid: options.amount,
          });
          if (receipt) {
            isVerifyingOrSettled = true;
            removePendingIntent(orderId);
            syncPaymentUnlockCaches({
              receipt,
              studentId: options.studentId,
              courseId: options.courseId,
              amountPaid: receipt.amountPaid || options.amount,
            });
            emitState(
              'SUCCESS',
              `Payment confirmed! Receipt #${receipt.receiptNo}`,
            );
            options.onSuccess(receipt);
            return;
          }

          if (terminalFailed || (networkOk && !hasTerminalFailure)) {
            removePendingIntent(orderId);
          }

          const dismissRecord = createFailureRecord({
            orderId,
            studentId: options.studentId,
            studentFeeLedgerId: options.studentFeeLedgerId,
            reason: 'USER_DISMISSED_CHECKOUT_MODAL',
            errorCode: 'USER_DISMISSED',
            errorDescription:
              'Student closed the Razorpay checkout modal before completing payment.',
            step: 'checkout_modal',
            amount: options.amount,
          });
          void dispatchFailureTelemetry(dismissRecord, {
            allowBeaconFallback: true,
          });

          if (!hasTerminalFailure) {
            emitState(
              'DISMISSED',
              'Payment checkout was closed before completion.',
            );
            options.onDismiss?.();
          }
        },
      },
      handler: async function (response: {
        razorpay_payment_id: string;
        razorpay_order_id: string;
        razorpay_signature: string;
      }) {
        isVerifyingOrSettled = true;

        const targetOrderId = response.razorpay_order_id || orderId;
        upsertPendingIntent({
          orderId: targetOrderId,
          studentId: options.studentId,
          studentFeeLedgerId: options.studentFeeLedgerId,
          courseId: options.courseId,
          amountPaid: options.amount,
          paymentFor: options.paymentFor,
          status: 'VERIFYING',
          createdAt: nowIso,
          updatedAt: new Date().toISOString(),
        });

        // Persist immediately so drops/refreshes during verification recover cleanly
        const pendingRecord: PendingPaymentVerifyRecord = {
          razorpay_order_id: targetOrderId,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
          studentId: options.studentId,
          studentFeeLedgerId: options.studentFeeLedgerId,
          courseId: options.courseId,
          amountPaid: options.amount,
          paymentFor: options.paymentFor,
          createdAt: new Date().toISOString(),
          attempts: 0,
        };

        const verifyResult = await verifyPaymentWithRetries(
          pendingRecord,
          emitState,
        );

        if (verifyResult.ok) {
          syncPaymentUnlockCaches({
            receipt: verifyResult.receipt,
            studentId: options.studentId,
            courseId: options.courseId,
            amountPaid: verifyResult.receipt.amountPaid || options.amount,
          });
          emitState(
            'SUCCESS',
            `Payment confirmed! Receipt #${verifyResult.receipt.receiptNo}`,
          );
          options.onSuccess(verifyResult.receipt);
          return;
        }

        hasTerminalFailure = true;
        void dispatchFailureTelemetry(
          createFailureRecord({
            orderId: pendingRecord.razorpay_order_id,
            studentId: options.studentId,
            studentFeeLedgerId: options.studentFeeLedgerId,
            errorCode: verifyResult.code,
            errorDescription: verifyResult.message,
            reason: verifyResult.retryable
              ? 'VERIFICATION_RETRY_EXHAUSTED'
              : 'VERIFICATION_REJECTED',
            step: 'verify_payment',
            amount: options.amount,
          }),
          { allowBeaconFallback: true },
        );

        emitState('FAILED', verifyResult.message);
        options.onFailure({
          code: verifyResult.code,
          description: verifyResult.message,
          step: 'verify_payment',
          orderId: pendingRecord.razorpay_order_id,
          retryable: verifyResult.retryable,
        });
      },
    };

    const rzpInstance = new (window as any).Razorpay(rzpOptions);

    // Track checkout failure / bank decline
    rzpInstance.on('payment.failed', function (resp: any) {
      hasTerminalFailure = true;
      const err = resp?.error || {};
      const errOrderId = err?.metadata?.order_id || orderId;
      removePendingIntent(errOrderId);
      const errCode = err.code || 'PAYMENT_FAILED';
      const errDesc =
        err.description ||
        err.reason ||
        'Transaction failed or was rejected by your bank.';

      void dispatchFailureTelemetry(
        createFailureRecord({
          orderId: errOrderId,
          studentId: options.studentId,
          studentFeeLedgerId: options.studentFeeLedgerId,
          errorCode: errCode,
          errorDescription: errDesc,
          reason: err.reason || 'GATEWAY_PAYMENT_FAILED',
          step: err.step || 'payment_authorization',
          source: err.source || 'razorpay_checkout',
          amount: options.amount,
        }),
        { allowBeaconFallback: true },
      );

      emitState('FAILED', errDesc);
      options.onFailure({
        code: errCode,
        description: errDesc,
        step: err.step,
        orderId: errOrderId,
        reason: err.reason,
        retryable: true,
      });
    });

    emitState(
      'CHECKOUT_OPEN',
      'Complete your payment in the secure Razorpay window.',
    );
    rzpInstance.open();
  } catch (err: unknown) {
    const e = err as { message?: string };
    const description =
      e?.message ||
      'An unexpected error occurred during checkout initialization.';
    emitState('FAILED', description);
    options.onFailure({
      code: 'UNEXPECTED_ERROR',
      description,
      step: 'checkout_init',
      retryable: true,
    });
  }
}
