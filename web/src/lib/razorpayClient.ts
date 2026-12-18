// ============================================================================
// AiYpan LMS — ENTERPRISE RAZORPAY CHECKOUT CLIENT (15+ Yrs Standards)
// Features: Same-Origin Proxy Routing, AbortController Timeouts,
// Exponential-Backoff Verification Retries, LocalStorage Drop Recovery,
// Failure & Abandonment Telemetry (fetch keepalive + sendBeacon fallback)
// ============================================================================

import { getTabToken } from '@/lib/tabSession';

const RAZORPAY_API_BASE = '/api/portals/finance/razorpay';
const PENDING_VERIFY_STORAGE_KEY = 'isml_pending_payment_verify';
const PENDING_FAILURES_STORAGE_KEY = 'isml_pending_payment_failures';

const CREATE_ORDER_TIMEOUT_MS = 20000;
const VERIFY_TIMEOUT_MS = 18000;
const RECONCILE_TIMEOUT_MS = 15000;
const LOG_FAILURE_TIMEOUT_MS = 8000;
const MAX_VERIFY_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 1000;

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
      return localStorage.getItem('token') || '';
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
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as T[];
    if (parsed && typeof parsed === 'object') return [parsed as T];
    return [];
  } catch {
    return [];
  }
}

function writeStorageArray<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota errors safely
  }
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

async function tryReconcileOrder(
  record: PendingPaymentVerifyRecord,
): Promise<RazorpayReceipt | null> {
  try {
    const res = await fetchWithTimeout(
      `${RAZORPAY_API_BASE}/reconcile/${encodeURIComponent(record.razorpay_order_id)}`,
      {
        method: 'GET',
        headers: buildJsonHeaders(),
        cache: 'no-store',
      },
      RECONCILE_TIMEOUT_MS,
    );
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return extractReceiptFromVerifyOrReconcile(json, record);
  } catch {
    return null;
  }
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

// Reconcile any interrupted verification or unsent failure telemetry from localStorage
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

  const pendingVerifications = readStorageArray<PendingPaymentVerifyRecord>(
    PENDING_VERIFY_STORAGE_KEY,
  );
  const targetVerifications = options?.studentId
    ? pendingVerifications.filter(
        (item) => item.studentId === options.studentId,
      )
    : pendingVerifications;

  for (const record of targetVerifications) {
    // 1. Check DB state first via /reconcile/:orderId
    const alreadySettled = await tryReconcileOrder(record);
    if (alreadySettled) {
      removePendingVerify(record.razorpay_order_id);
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

  const remainingPending = readStorageArray<PendingPaymentVerifyRecord>(
    PENDING_VERIFY_STORAGE_KEY,
  ).length;

  return {
    reconciled,
    failed,
    flushedFailures,
    remainingPending,
  };
}

export function getPendingPaymentCount(studentId?: string): number {
  const list = readStorageArray<PendingPaymentVerifyRecord>(
    PENDING_VERIFY_STORAGE_KEY,
  );
  if (!studentId) return list.length;
  return list.filter((item) => item.studentId === studentId).length;
}

// Ensure Razorpay SDK script is loaded reliably once in window
export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as any).Razorpay) return resolve(true);

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean((window as any).Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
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
    emitState('CREATING_ORDER', 'Initializing secure Razorpay checkout...');

    const isLoaded = await loadRazorpayScript();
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

    // 1. Create Server-Side Order ID via same-origin proxy
    emitState('CREATING_ORDER', 'Creating encrypted payment order...');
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

    const { orderId, amount: amountInPaise, keyId } = orderJson.data;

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
        ondismiss: () => {
          if (isVerifyingOrSettled) return;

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

        // Persist immediately so drops/refreshes during verification recover cleanly
        const pendingRecord: PendingPaymentVerifyRecord = {
          razorpay_order_id: response.razorpay_order_id || orderId,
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
