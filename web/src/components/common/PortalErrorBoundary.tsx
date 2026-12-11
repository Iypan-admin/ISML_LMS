// ============================================================================
// AiYpan LMS — PORTAL ERROR BOUNDARY FALLBACK COMPONENT
// Reusable Enterprise Error Boundary UI (no stack trace leakage in production)
// ============================================================================

"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw, ShieldCheck } from "lucide-react";

export interface PortalErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  description?: string;
  homeHref?: string;
  homeLabel?: string;
}

export default function PortalErrorBoundary({
  error,
  reset,
  title = "Something went wrong",
  description = "We encountered an unexpected issue while loading this page. Your session and data remain safe — please try again or return home.",
  homeHref = "/",
  homeLabel = "Back to Home",
}: PortalErrorBoundaryProps) {
  const reportedRef = useRef<string | null>(null);

  useEffect(() => {
    // Log only non-sensitive metadata in production; full error only in dev
    if (process.env.NODE_ENV !== "production") {
      console.error("[PortalErrorBoundary]", error);
    } else {
      console.error("[PortalErrorBoundary]", { digest: error?.digest ?? "none" });
    }
  }, [error]);

  useEffect(() => {
    const reportKey = `${error?.digest ?? ""}:${error?.message ?? "Unknown UI error"}`;
    if (reportedRef.current === reportKey) {
      return;
    }
    reportedRef.current = reportKey;

    void fetch("/api/portals/telemetry/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: String(error?.message || "Unknown UI error").slice(0, 300),
        digest: error?.digest,
        path: typeof window !== "undefined" ? window.location.pathname : "",
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <div className="min-h-[65vh] flex flex-col items-center justify-center px-4 py-12 bg-[#F8FAFC] text-[#0F172A] font-sans">
      <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl shadow-sm p-6 sm:p-8 text-center">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-5">
          <AlertTriangle className="w-7 h-7" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold mb-3 border border-slate-200">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0052CC]" />
          <span>AiYpan LMS • Recovery Mode</span>
        </div>

        <h1 className="text-xl sm:text-2xl font-bold text-[#0B2447] tracking-tight">
          {title}
        </h1>

        <p className="text-sm text-[#64748B] mt-2 leading-relaxed">
          {description}
        </p>

        {error?.digest && (
          <div className="mt-5 px-3.5 py-2.5 bg-slate-50 border border-[#E2E8F0] rounded-xl text-xs text-slate-600 flex items-center justify-between gap-2">
            <span className="text-slate-500 font-medium">Error Digest</span>
            <code className="font-mono font-semibold text-[#0B2447] select-all">
              {error.digest}
            </code>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 mt-6">
          <button
            type="button"
            onClick={() => reset()}
            className="px-4 py-2.5 bg-[#0052CC] hover:bg-[#1E3A8A] text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-2xs cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Try Again</span>
          </button>

          <Link
            href={homeHref}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-[#0B2447] border border-slate-300 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-2xs"
          >
            <Home className="w-4 h-4" />
            <span>{homeLabel}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
