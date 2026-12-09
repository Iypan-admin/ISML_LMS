"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { fastFetch } from '@/lib/fastCache';
import { ShieldCheck, CheckCircle2, XCircle, Search, Clock } from 'lucide-react';

interface ApprovalItem {
  id: string;
  title: string;
  type?: string;
  department?: string;
  requestedBy?: string;
  requesterRole?: string;
  campusName?: string;
  status: string;
  currentStatus?: string;
  createdAt?: string;
}

export default function SuperAdminApprovalsPage() {
  const [items, setItems] = useState<ApprovalItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem('isml_sa_approvals_cache');
        if (cached) return JSON.parse(cached);
      } catch { }
    }
    return [];
  });
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [viewItem, setViewItem] = useState<any | null>(null);

  const fetchApprovals = () => {
    fastFetch('/api/portals/approvals', (json) => {
      const raw = Array.isArray(json?.data) ? json.data : [];
      const seen = new Set<string>();
      const list = raw.filter((item: any) => {
        const key = (item.title || item.id || '').trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setItems(list);
      try {
        sessionStorage.setItem('isml_sa_approvals_cache', JSON.stringify(list));
      } catch { }
      setLoading(false);
    });
  };

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('isml_sa_approvals_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setItems(parsed);
          setLoading(false);
        }
      }
    } catch {}
    fetchApprovals();
  }, []);

  const handleAction = async (id: string, action: 'APPROVE' | 'REJECT') => {
    setActionBusyId(id);
    try {
      await fetch(`/api/portals/approvals/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: action === 'APPROVE' ? 'APPROVED' : 'REJECTED' }),
      });
      setItems((prev) => {
        const next = prev.map((item) =>
          item.id === id
            ? { ...item, status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED', currentStatus: action === 'APPROVE' ? 'APPROVED' : 'REJECTED' }
            : item
        );
        try {
          sessionStorage.setItem('isml_sa_approvals_cache', JSON.stringify(next));
        } catch { }
        return next;
      });
    } catch { }
    setActionBusyId(null);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const st = (item.currentStatus || item.status || 'PENDING').toUpperCase();
      const normStatus = st === 'PENDING_APPROVAL' ? 'PENDING' : st;
      const statusMatch = statusFilter === 'ALL' || normStatus === statusFilter;
      const dept = (item.department || item.type || 'ACADEMIC').toUpperCase();
      const deptMatch = deptFilter === 'ALL' || dept.includes(deptFilter);
      const searchMatch =
        !q ||
        item.title?.toLowerCase().includes(q) ||
        item.requestedBy?.toLowerCase().includes(q) ||
        item.requesterRole?.toLowerCase().includes(q) ||
        item.campusName?.toLowerCase().includes(q);
      return statusMatch && deptMatch && searchMatch;
    });
  }, [items, statusFilter, deptFilter, searchQuery]);

  return (
    <div className="bg-[#F7F6FB] p-2 sm:p-3 min-h-screen space-y-5 pb-12 font-sans w-full">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0052CC]" />
            <span>Approval Center</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Review and authorize requests submitted by Department Heads and Tutors.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-full bg-blue-50 text-[#0052CC] border border-blue-100 text-xs font-extrabold self-start sm:self-auto">
          {filteredItems.length} Requests
        </span>
      </div>

      {/* Filters & Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition ${statusFilter === st
                    ? 'bg-[#0052CC] text-white border-[#0052CC]'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
              >
                {st === 'ALL' ? 'All' : st.charAt(0) + st.slice(1).toLowerCase()}
              </button>
            ))}
            {items.some((a) => (a.currentStatus || a.status || 'PENDING').toUpperCase().includes('PENDING')) && (
              <button
                type="button"
                onClick={async () => {
                  const pending = items.filter((a) =>
                    (a.currentStatus || a.status || 'PENDING').toUpperCase().includes('PENDING'),
                  );
                  for (const item of pending) {
                    await handleAction(item.id, 'APPROVE');
                  }
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition shadow-2xs"
              >
                ✓ Approve All Pending
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#0B2447]"
            >
              <option value="ALL">All Departments</option>
              <option value="ACADEMIC">Academic</option>
              <option value="FINANCE">Finance</option>
              <option value="SALES">Sales / Admissions</option>
            </select>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or requester..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#0052CC]"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">Loading approval requests...</div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Clock className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-700">No Requests Found</p>
            <p className="text-[11px] text-slate-500">All caught up for the selected filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <th className="px-4 py-3">Request</th>
                  <th className="px-4 py-3">Requested By</th>
                  <th className="px-4 py-3">Campus</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((item) => {
                  const st = (item.currentStatus || item.status || 'PENDING').toUpperCase();
                  const isPending = st === 'PENDING' || st === 'PENDING_APPROVAL';
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#0B2447]">{item.title}</p>
                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md bg-blue-50 text-[#0052CC] text-[10px] font-bold">
                          {item.type || item.department || 'REQUEST'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-800">{item.requestedBy || 'Department Head'}</p>
                        <p className="text-[11px] text-slate-500">{item.requesterRole || 'Staff'}</p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-600">
                        {item.campusName || 'All Campuses'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase border ${isPending
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : st === 'APPROVED'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                        >
                          {isPending ? 'PENDING' : st}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewItem(item)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            View
                          </button>
                          {isPending ? (
                            <>
                              <button
                                type="button"
                                disabled={actionBusyId === item.id}
                                onClick={() => handleAction(item.id, 'APPROVE')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === item.id}
                                onClick={() => handleAction(item.id, 'REJECT')}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3 h-3" />
                                Reject
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-400">Processed</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {/* View Request Details Modal */}
      {viewItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setViewItem(null)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-[#0B2447]">{viewItem.title}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">{viewItem.requestType || viewItem.type || 'REQUEST'} • {viewItem.campusName || 'All Campuses'}</p>
              </div>
              <button type="button" onClick={() => setViewItem(null)} className="text-slate-400 hover:text-slate-700 font-bold text-sm cursor-pointer">✕</button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Description</span>
                <p className="text-slate-700 mt-0.5">{viewItem.description || 'Submitted for Super Admin authorization.'}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Requested By</span>
                  <p className="font-bold text-[#0B2447] mt-0.5">{viewItem.requestedBy || viewItem.requestedByUserId || 'Department Head'}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Status</span>
                  <p className="font-bold text-amber-700 mt-0.5">{viewItem.currentStatus || viewItem.status || 'PENDING'}</p>
                </div>
              </div>
              {viewItem.submittedPayload && typeof viewItem.submittedPayload === 'object' && Object.keys(viewItem.submittedPayload).length > 0 && (
                <div className="p-3 rounded-xl bg-blue-50/40 border border-blue-100 space-y-2">
                  <span className="text-[10px] font-extrabold text-[#0052CC] uppercase tracking-wider block">Submitted Form Details</span>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.entries(viewItem.submittedPayload)
                      .filter(([, v]) => v !== null && v !== undefined && v !== '' && typeof v !== 'object')
                      .map(([k, v]) => (
                        <div key={k} className="bg-white p-2 rounded-lg border border-slate-200/70">
                          <span className="text-[10px] text-slate-400 uppercase block">{k.replace(/([A-Z])/g, ' $1').trim()}</span>
                          <span className="font-bold text-[#0B2447] text-[11px] break-words">{String(v)}</span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setViewItem(null)} className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
