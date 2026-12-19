'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  UserCheck,
  Mail,
  Phone,
  BookOpen,
  Calendar,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { getTabToken } from '@/lib/tabSession';

interface ApprovalItem {
  id: string;
  entityType?: string;
  requestType?: string;
  status: string;
  createdAt?: string;
  submittedPayload?: {
    fullName?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    language?: string;
    courseName?: string;
    courseTitle?: string;
    batchName?: string;
    batchTitle?: string;
  };
}

export default function AcademicManagerApprovalsPage() {
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      const token = getTabToken();
      const res = await fetch('/api/portals/approvals', {
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const json = await res.json().catch(() => ({}));
      const list: ApprovalItem[] = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json)
          ? json
          : [];
      const retailPending = list.filter(
        (item: any) =>
          (item.entityType === 'RETAIL_STUDENT' || item.requestType === 'RETAIL_STUDENT') &&
          String(item.status || item.currentStatus || '').toUpperCase() === 'PENDING'
      );
      setApprovals(retailPending);
    } catch {
      setToast({ type: 'error', text: 'Could not load approval requests.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const handleAction = async (id: string, action: 'APPROVE' | 'REJECT') => {
    setActionId(id);
    setToast(null);
    try {
      const token = getTabToken();
      const res = await fetch(`/api/portals/approvals/${id}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast({
          type: 'error',
          text: data?.message || `Failed to ${action.toLowerCase()} request.`,
        });
      } else {
        setToast({
          type: 'success',
          text:
            action === 'APPROVE'
              ? 'Student approved, activated, and welcome email queued!'
              : 'Registration request rejected.',
        });
        setApprovals((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      setToast({ type: 'error', text: 'Network error. Please try again.' });
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="w-full px-3 sm:px-6 py-5 sm:py-6 space-y-5 overflow-x-hidden">
      {/* Header */}
      <div className="rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/80 via-white to-sky-50/80 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-2xs">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">Approval Center</h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Review and activate pending retail student registrations.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3.5 h-3.5" />
            {approvals.length} Pending
          </span>
          <button
            type="button"
            onClick={loadApprovals}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading pending retail student requests...
        </div>
      ) : approvals.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <UserCheck className="w-6 h-6" />
          </div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900">All Caught Up!</h2>
          <p className="text-xs sm:text-sm text-slate-500">
            There are no pending retail student registration requests right now.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {approvals.map((item) => {
            const p = item.submittedPayload || {};
            const name =
              p.fullName ||
              [p.firstName, p.lastName].filter(Boolean).join(' ').trim() ||
              'Retail Student';
            const course = p.courseName || p.courseTitle || p.language || 'Course';
            const batch = p.batchName || p.batchTitle || 'Assigned Batch';
            const isBusy = actionId === item.id;

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">{name}</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                      Pending Approval
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {p.email || '—'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {p.phone || '—'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <BookOpen className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      {course} • {batch}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'Today'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(item.id, 'APPROVE')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isBusy ? 'Processing...' : 'Approve & Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(item.id, 'REJECT')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
