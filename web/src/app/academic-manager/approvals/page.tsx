'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Search,
  Filter,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [courseFilter, setCourseFilter] = useState('ALL');
  const [batchFilter, setBatchFilter] = useState('ALL');
  const [allCourseNames, setAllCourseNames] = useState<string[]>([]);
  const [allBatchNames, setAllBatchNames] = useState<string[]>([]);

  const courseOptions = useMemo(() => {
    const set = new Set<string>(allCourseNames);
    approvals.forEach((item) => {
      const p = item.submittedPayload || {};
      const c = p.courseName || p.courseTitle || p.language;
      if (c) set.add(String(c));
    });
    return Array.from(set).sort();
  }, [approvals, allCourseNames]);

  const batchOptions = useMemo(() => {
    const set = new Set<string>(allBatchNames);
    approvals.forEach((item) => {
      const p = item.submittedPayload || {};
      const b = p.batchName || p.batchTitle;
      if (b) set.add(String(b));
    });
    return Array.from(set).sort();
  }, [approvals, allBatchNames]);

  const filteredApprovals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return approvals.filter((item) => {
      const p = item.submittedPayload || {};
      const name = (
        p.fullName ||
        [p.firstName, p.lastName].filter(Boolean).join(' ').trim() ||
        'Retail Student'
      ).toLowerCase();
      const email = (p.email || '').toLowerCase();
      const phone = (p.phone || '').toLowerCase();
      const course = String(p.courseName || p.courseTitle || p.language || 'Course');
      const batch = String(p.batchName || p.batchTitle || 'Pending Batch');

      if (q && !name.includes(q) && !email.includes(q) && !phone.includes(q)) {
        return false;
      }
      if (courseFilter !== 'ALL' && course !== courseFilter) {
        return false;
      }
      if (batchFilter !== 'ALL' && batch !== batchFilter) {
        return false;
      }
      return true;
    });
  }, [approvals, searchQuery, courseFilter, batchFilter]);

  const hasActiveFilters = searchQuery.trim() !== '' || courseFilter !== 'ALL' || batchFilter !== 'ALL';

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      const token = getTabToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const [res, batchesRes, coursesRes] = await Promise.all([
        fetch('/api/portals/approvals', { cache: 'no-store', headers }),
        fetch('/api/portals/batches', { cache: 'no-store', headers }).catch(() => null),
        fetch('/api/portals/courses', { cache: 'no-store', headers }).catch(() => null),
      ]);
      const json = await res.json().catch(() => ({}));
      if (batchesRes && batchesRes.ok) {
        const bJson = await batchesRes.json().catch(() => ({}));
        const bList = Array.isArray(bJson?.data) ? bJson.data : Array.isArray(bJson) ? bJson : [];
        setAllBatchNames(bList.map((b: any) => String(b.name || b.batchName || '')).filter(Boolean));
      }
      if (coursesRes && coursesRes.ok) {
        const cJson = await coursesRes.json().catch(() => ({}));
        const cList = Array.isArray(cJson?.data) ? cJson.data : Array.isArray(cJson) ? cJson : [];
        setAllCourseNames(cList.map((c: any) => String(c.name || c.title || '')).filter(Boolean));
      }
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
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 space-y-5 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] font-sans">
      {/* Header */}
      <section className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-[3px_3px_0px_#0D1B3E]">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#EDE9FE] border-2 border-[#0D1B3E] text-[#0D1B3E] flex items-center justify-center shrink-0 shadow-[2px_2px_0px_#0D1B3E]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-black text-[#0D1B3E] tracking-tight">
              Approval Center
            </h1>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
              Review and activate pending retail student registrations.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E] tabular-nums">
            <Clock className="w-3.5 h-3.5" />
            {approvals.length} Pending
          </span>
          <button
            type="button"
            onClick={loadApprovals}
            disabled={loading}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] hover:bg-[#FEF3C7] text-xs font-extrabold text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {toast && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-bold border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-[#D1FAE5] text-[#0D1B3E]'
              : 'bg-[#FCE7F3] text-[#0D1B3E]'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#0D1B3E] shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-[#0D1B3E] shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Filters */}
      {!loading && approvals.length > 0 && (
        <section className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-[#0D1B3E]/55 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by student name, email, or phone..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border-2 border-[#0D1B3E] bg-white text-xs sm:text-sm font-bold text-[#0D1B3E] placeholder:text-[#0D1B3E]/40 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            <div className="relative">
              <Filter className="w-3.5 h-3.5 text-[#0D1B3E]/55 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="w-full h-10 pl-8 pr-3 rounded-xl border-2 border-[#0D1B3E] bg-[#FEF3C7]/60 text-xs font-extrabold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
              >
                <option value="ALL">All Courses / Languages</option>
                {courseOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-[#0D1B3E]/55 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="w-full h-10 pl-8 pr-3 rounded-xl border-2 border-[#0D1B3E] bg-[#E0F2FE]/60 text-xs font-extrabold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-pointer"
              >
                <option value="ALL">All Batches</option>
                {batchOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-bold text-[#0D1B3E]/70">
            <span>
              Showing {filteredApprovals.length} of {approvals.length} pending request{approvals.length === 1 ? '' : 's'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCourseFilter('ALL');
                  setBatchFilter('ALL');
                }}
                className="px-2.5 py-1 rounded-lg border border-[#0D1B3E] bg-white hover:bg-[#FEF3C7] text-[#0D1B3E] font-extrabold transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        </section>
      )}

      {/* List */}
      {loading ? (
        <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-8 text-center text-xs sm:text-sm font-bold text-[#0D1B3E]/70 shadow-[3px_3px_0px_#0D1B3E]">
          Loading pending retail student requests...
        </div>
      ) : filteredApprovals.length === 0 ? (
        <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-8 sm:p-10 text-center space-y-2.5 shadow-[3px_3px_0px_#0D1B3E]">
          <div className="w-12 h-12 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] text-[#0D1B3E] flex items-center justify-center mx-auto shadow-[2px_2px_0px_#0D1B3E]">
            <UserCheck className="w-6 h-6" />
          </div>
          <h2 className="text-sm sm:text-base font-black text-[#0D1B3E]">
            {hasActiveFilters ? 'No Matching Requests' : 'All Caught Up!'}
          </h2>
          <p className="text-xs sm:text-sm font-medium text-[#0D1B3E]/70">
            {hasActiveFilters
              ? 'Try clearing or adjusting your search and filter criteria.'
              : 'There are no pending retail student registration requests right now.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {filteredApprovals.map((item) => {
            const p = item.submittedPayload || {};
            const name =
              p.fullName ||
              [p.firstName, p.lastName].filter(Boolean).join(' ').trim() ||
              'Retail Student';
            const course = p.courseName || p.courseTitle || p.language || 'Course';
            const batch = p.batchName || p.batchTitle || 'Assigned Batch';
            const isBusy = actionId === item.id;

            return (
              <article
                key={item.id}
                className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-2.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-black text-[#0D1B3E]">{name}</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#FEF3C7] text-[#0D1B3E] border border-[#0D1B3E]">
                      Pending Approval
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs font-semibold text-[#0D1B3E]/85 bg-[#FEF9E7] rounded-xl border border-[#0D1B3E]/20 p-2.5">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Mail className="w-3.5 h-3.5 text-[#0D1B3E]/65 shrink-0" />
                      <span className="truncate">{p.email || '—'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#0D1B3E]/65 shrink-0" />
                      <span>{p.phone || '—'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <BookOpen className="w-3.5 h-3.5 text-[#0D1B3E] shrink-0" />
                      <span className="truncate">
                        {course} • {batch}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#0D1B3E]/65 shrink-0" />
                      <span>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'Today'}</span>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(item.id, 'APPROVE')}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-black transition-all cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{isBusy ? 'Processing...' : 'Approve & Activate'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(item.id, 'REJECT')}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border-2 border-[#0D1B3E] bg-[#FCE7F3] hover:bg-[#FBCFE8] disabled:opacity-50 text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold transition-all cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Reject</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
