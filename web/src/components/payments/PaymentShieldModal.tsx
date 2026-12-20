// ============================================================================
// AiYpan LMS — PAYMENT SHIELD MODAL & BACK-BUTTON PREVENTION
// Protects active Razorpay sessions against accidental Back/Reload/Exit
// Theme: AiYpan Light-Yellow / Warm Cream (#FFFDF5, #FEF3C7) + #0D1B3E Neo-Brutalist
// ============================================================================

"use client";

import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  CreditCard,
  X,
  Wifi,
  Receipt,
} from 'lucide-react';
import type { RazorpayPaymentState } from '@/lib/razorpayClient';

export type PaymentShieldStatus = 'IDLE' | RazorpayPaymentState;

export interface PaymentShieldModalProps {
  isOpen: boolean;
  status: PaymentShieldStatus;
  detail?: string;
  amount?: number;
  paymentTitle?: string;
  receiptNo?: string | null;
  errorMessage?: string | null;
  hasPendingVerification?: boolean;
  onRetryPayment?: () => void;
  onRetryVerification?: () => void;
  onBackAttempt?: () => void;
  onClose?: () => void;
}

const ACTIVE_STATUSES: ReadonlySet<PaymentShieldStatus> = new Set([
  'CREATING_ORDER',
  'CHECKOUT_OPEN',
  'VERIFYING',
  'RETRYING',
]);

export function PaymentShieldModal({
  isOpen,
  status,
  detail,
  amount,
  paymentTitle,
  receiptNo,
  errorMessage,
  hasPendingVerification = false,
  onRetryPayment,
  onRetryVerification,
  onBackAttempt,
  onClose,
}: PaymentShieldModalProps) {
  const [showBackWarning, setShowBackWarning] = useState(false);
  const [backToastKey, setBackToastKey] = useState(0);
  const hasPushedGuardStateRef = useRef(false);

  const isActive = isOpen && ACTIVE_STATUSES.has(status);

  // Prevent browser Back navigation, Escape, and accidental reload/close while payment is active
  useEffect(() => {
    if (typeof window === 'undefined' || !isActive) {
      hasPushedGuardStateRef.current = false;
      setShowBackWarning(false);
      return;
    }

    if (!hasPushedGuardStateRef.current) {
      try {
        window.history.pushState({ paymentShieldLock: true }, '', window.location.href);
        hasPushedGuardStateRef.current = true;
      } catch {
        // Ignore history restrictions in sandboxed environments
      }
    }

    const triggerBackWarning = () => {
      setShowBackWarning(true);
      setBackToastKey((k) => k + 1);
      onBackAttempt?.();
    };

    const handlePopState = () => {
      try {
        window.history.pushState({ paymentShieldLock: true }, '', window.location.href);
      } catch {
        // Ignore
      }
      triggerBackWarning();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        "Don't go back or exit during payment! Your payment is in progress — staying on this page keeps your transaction safe.";
      return e.returnValue;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        triggerBackWarning();
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isActive, onBackAttempt]);

  // Lock background page scroll while modal is visible
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || status === 'IDLE') return null;

  const isSuccess = status === 'SUCCESS';
  const isFailure = status === 'FAILED' || status === 'DISMISSED';
  const isVerifying = status === 'VERIFYING' || status === 'RETRYING';

  const stepIndex =
    status === 'CREATING_ORDER'
      ? 1
      : status === 'CHECKOUT_OPEN'
      ? 2
      : isVerifying
      ? 3
      : isSuccess
      ? 4
      : 2;

  const statusConfig: Record<
    Exclude<PaymentShieldStatus, 'IDLE'>,
    {
      badge: string;
      badgeBg: string;
      title: string;
      subtitle: string;
      cardBg: string;
    }
  > = {
    CREATING_ORDER: {
      badge: 'Step 1 of 3 • Initializing',
      badgeBg: 'bg-[#FEF3C7] text-[#0D1B3E]',
      title: 'Securing Order...',
      subtitle:
        detail ||
        'Creating your encrypted payment order with the gateway. Please stay on this page.',
      cardBg: 'bg-[#FFFDF5] dark:bg-[#131C31]',
    },
    CHECKOUT_OPEN: {
      badge: 'Step 2 of 3 • Gateway Active',
      badgeBg: 'bg-[#F59E0B] text-[#0D1B3E]',
      title: 'Complete Payment in Checkout',
      subtitle:
        detail ||
        'Finish your UPI, Card, or NetBanking payment in the secure Razorpay window.',
      cardBg: 'bg-[#FFFDF5] dark:bg-[#131C31]',
    },
    VERIFYING: {
      badge: 'Step 3 of 3 • Finalizing',
      badgeBg: 'bg-[#FEF3C7] text-[#0D1B3E] dark:bg-[#1E293B] dark:text-amber-300',
      title: 'Verifying with Bank...',
      subtitle:
        detail ||
        'Confirming payment signature and updating your student ledger. Do not close this tab.',
      cardBg: 'bg-[#FFFDF5] dark:bg-[#131C31]',
    },
    RETRYING: {
      badge: 'Slow Connection Protection',
      badgeBg: 'bg-[#FEF3C7] text-[#0D1B3E] dark:bg-[#1E293B] dark:text-amber-300',
      title: 'Verifying with Bank (Retrying on slow connection)...',
      subtitle:
        detail ||
        'Your network is slow, so we are safely retrying verification with the server. Your payment data is protected.',
      cardBg: 'bg-[#FFFDF5] dark:bg-[#131C31]',
    },
    SUCCESS: {
      badge: 'Transaction Verified',
      badgeBg: 'bg-[#D1FAE5] text-[#0D1B3E] dark:bg-emerald-950/60 dark:text-emerald-300',
      title: 'Payment Confirmed!',
      subtitle:
        detail ||
        'Your tuition fee has been settled and your student portal access is unlocked.',
      cardBg: 'bg-[#FFFDF5] dark:bg-[#131C31]',
    },
    FAILED: {
      badge: 'Action Needed',
      badgeBg: 'bg-[#FEE2E2] text-[#991B1B] dark:bg-rose-950/60 dark:text-rose-300',
      title: 'Payment Failed',
      subtitle:
        errorMessage ||
        detail ||
        'The transaction could not be completed. You are safely on the same page — you can retry immediately.',
      cardBg: 'bg-[#FFFDF5] dark:bg-[#131C31]',
    },
    DISMISSED: {
      badge: 'Checkout Closed',
      badgeBg: 'bg-[#FEF3C7] text-[#0D1B3E] dark:bg-[#1E293B] dark:text-amber-300',
      title: 'Payment Window Dismissed',
      subtitle:
        detail ||
        'You closed the Razorpay checkout before completion. No context was lost — retry whenever you are ready.',
      cardBg: 'bg-[#FFFDF5] dark:bg-[#131C31]',
    },
  };

  const current = statusConfig[status];

  const steps = [
    { id: 1, label: 'Order' },
    { id: 2, label: 'Checkout' },
    { id: 3, label: 'Verify' },
    { id: 4, label: 'Done' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 overflow-y-auto font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-shield-title"
    >
      {/* Backdrop - non-dismissible while active */}
      <div
        className="fixed inset-0 bg-[#0D1B3E]/70 backdrop-blur-[2px] transition-opacity"
        onClick={() => {
          if (!isActive && onClose) onClose();
        }}
      />

      {/* Floating Neo-Brutalist Exit-Guard Toast */}
      {showBackWarning && isActive && (
        <div
          key={backToastKey}
          role="status"
          aria-live="assertive"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-sm w-[calc(100%-1.5rem)] px-4 py-3 rounded-2xl bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] flex items-center gap-2.5 animate-in fade-in slide-in-from-top-2 duration-150"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 text-[#0D1B3E]" />
          <span className="text-xs font-black leading-snug">
            Don&apos;t go back or exit during payment!
          </span>
        </div>
      )}

      {/* Main Neo-Brutalist Pastel Shield Card */}
      <div
        className={`relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto ${current.cardBg} text-[#0D1B3E] dark:text-slate-100 rounded-t-3xl sm:rounded-3xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[6px_6px_0px_#0D1B3E] dark:shadow-[6px_6px_0px_#020617] animate-in zoom-in-95 duration-150`}
      >
        {/* Top Accent Strip */}
        <div className="bg-[#FEF3C7] dark:bg-[#1E293B] border-b-2 border-[#0D1B3E] dark:border-[#334155] px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] dark:border-[#334155] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-[#0D1B3E]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black tracking-tight text-[#0D1B3E] dark:text-slate-100 truncate">
                AiYpan Payment Shield
              </p>
              <p className="text-[10px] font-bold text-[#0D1B3E]/70 dark:text-slate-300 truncate">
                {isActive ? 'Navigation Lock Active' : 'Same-Page Recovery Ready'}
              </p>
            </div>
          </div>

          {!isActive && onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-[#FFFDF5] dark:bg-[#131C31] hover:bg-[#F59E0B]/30 dark:hover:bg-[#334155] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 transition cursor-pointer shrink-0"
              aria-label="Close payment status"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFFDF5] dark:bg-[#131C31] border border-[#0D1B3E] dark:border-[#334155] text-[10px] font-black text-[#0D1B3E] dark:text-slate-100 shrink-0">
              <Lock className="w-3 h-3" />
              <span>Locked</span>
            </span>
          )}
        </div>

        <div className="p-4 sm:p-6 space-y-4">
          {/* Custom Back-Button Interception Alert Banner */}
          {showBackWarning && isActive && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-2.5 animate-in fade-in duration-150"
            >
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] dark:border-[#334155] flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldAlert className="w-4 h-4 text-[#0D1B3E]" />
                </div>
                <p className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 leading-relaxed">
                  Don&apos;t go back or exit during payment! Staying on this page keeps your
                  transaction safe and prevents duplicate charges.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBackWarning(false)}
                className="w-full py-2 px-3 rounded-xl bg-[#0D1B3E] hover:bg-[#0D1B3E]/90 dark:bg-[#F59E0B] dark:hover:bg-[#D97706] text-[#FFFDF5] dark:text-[#0D1B3E] text-xs font-black transition cursor-pointer"
              >
                Stay on Page
              </button>
            </div>
          )}

          {/* Status Icon + Headline */}
          <div className="text-center space-y-2.5">
            <div className="flex justify-center">
              <div
                className={`w-14 h-14 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center justify-center ${
                  isSuccess
                    ? 'bg-[#D1FAE5] dark:bg-emerald-950/60'
                    : isFailure
                    ? 'bg-[#FEE2E2] dark:bg-rose-950/60'
                    : 'bg-[#FEF3C7] dark:bg-[#1E293B]'
                }`}
              >
                {isSuccess ? (
                  <CheckCircle2 className="w-7 h-7 text-[#0D1B3E] dark:text-emerald-300" />
                ) : isFailure ? (
                  <AlertTriangle className="w-7 h-7 text-[#991B1B] dark:text-rose-300" />
                ) : status === 'RETRYING' ? (
                  <Wifi className="w-7 h-7 text-[#0D1B3E] dark:text-amber-300 animate-pulse" />
                ) : (
                  <Loader2 className="w-7 h-7 text-[#0D1B3E] dark:text-amber-300 animate-spin" />
                )}
              </div>
            </div>

            <span
              className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border border-[#0D1B3E] dark:border-[#334155] ${current.badgeBg}`}
            >
              {current.badge}
            </span>

            <h2
              id="payment-shield-title"
              className="text-lg sm:text-xl font-black text-[#0D1B3E] dark:text-slate-100 tracking-tight"
            >
              {current.title}
            </h2>

            <p className="text-xs sm:text-sm text-[#0D1B3E]/80 dark:text-slate-300 font-semibold leading-relaxed">
              {current.subtitle}
            </p>
          </div>

          {/* Step Progress Bar */}
          <div className="bg-[#FEF9E7] dark:bg-[#1E293B] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-3">
            <div className="grid grid-cols-4 gap-1.5">
              {steps.map((step) => {
                const completed = isSuccess || stepIndex > step.id;
                const currentStep = !isSuccess && !isFailure && stepIndex === step.id;
                return (
                  <div key={step.id} className="text-center space-y-1">
                    <div
                      className={`h-2 rounded-full border border-[#0D1B3E] dark:border-[#334155] transition-all ${
                        completed
                          ? 'bg-[#10B981]'
                          : currentStep
                          ? 'bg-[#F59E0B] animate-pulse'
                          : 'bg-[#FFFDF5] dark:bg-[#0B1221]'
                      }`}
                    />
                    <span
                      className={`block text-[10px] font-black ${
                        completed || currentStep ? 'text-[#0D1B3E] dark:text-slate-100' : 'text-[#0D1B3E]/45 dark:text-slate-500'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Transaction Context Card */}
          {(typeof amount === 'number' || paymentTitle || receiptNo) && (
            <div className="bg-[#FEF3C7]/60 dark:bg-[#1E293B] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-3.5 space-y-1.5 text-xs">
              {paymentTitle && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0D1B3E]/70 dark:text-slate-300 shrink-0">Payment For</span>
                  <span className="font-black text-[#0D1B3E] dark:text-slate-100 text-right truncate">
                    {paymentTitle}
                  </span>
                </div>
              )}
              {typeof amount === 'number' && amount > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0D1B3E]/70 dark:text-slate-300">Amount</span>
                  <span className="font-black font-mono text-sm text-[#0D1B3E] dark:text-slate-100">
                    ₹{amount.toLocaleString()}
                  </span>
                </div>
              )}
              {receiptNo && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#0D1B3E]/15 dark:border-[#334155]">
                  <span className="font-bold text-[#0D1B3E]/70 dark:text-slate-300 flex items-center gap-1">
                    <Receipt className="w-3.5 h-3.5" />
                    Receipt
                  </span>
                  <span className="font-black font-mono text-[#0D1B3E] dark:text-slate-100">#{receiptNo}</span>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          {isActive && (
            <div className="flex items-center justify-center gap-2 text-[11px] font-bold text-[#0D1B3E]/75 dark:text-slate-300 bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E]/30 dark:border-[#334155] rounded-xl px-3 py-2 text-center">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Please do not press Back, refresh, or close this window.</span>
            </div>
          )}

          {isFailure && (
            <div className="space-y-2.5 pt-1">
              {onRetryVerification && (
                <button
                  type="button"
                  onClick={onRetryVerification}
                  className="w-full py-3 px-4 rounded-2xl bg-[#FEF3C7] hover:bg-[#FDE68A] dark:bg-[#1E293B] dark:hover:bg-[#334155] text-[#0D1B3E] dark:text-slate-100 border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Re-verify Payment Status</span>
                </button>
              )}

              {onRetryPayment && (
                <button
                  type="button"
                  onClick={onRetryPayment}
                  className="w-full py-3 px-4 rounded-2xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] dark:text-[#0D1B3E] border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Retry Payment</span>
                </button>
              )}

              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7]/60 dark:bg-[#1E293B] dark:hover:bg-[#334155] text-[#0D1B3E] dark:text-slate-100 border-2 border-[#0D1B3E]/30 dark:border-[#334155] text-xs font-bold transition cursor-pointer"
                >
                  Return to Page
                </button>
              )}
            </div>
          )}

          {isSuccess && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 px-4 rounded-2xl bg-[#D1FAE5] hover:bg-[#A7F3D0] dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-[#0D1B3E] dark:text-emerald-200 border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Continue to Portal</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default PaymentShieldModal;
