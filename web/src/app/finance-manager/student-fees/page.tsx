// ============================================================================
// AiYpan LMS — FINANCE MANAGER: STUDENT FEES (/finance-manager/student-fees)
// Student-Wise Fee Details, Installment Status, Paid & Pending Dues, Reminder Tools
// ============================================================================

"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Search,
  Filter,
  Download,
  Send,
  Eye,
  CheckCircle2,
  Clock,
  AlertCircle,
  Building2,
  Receipt,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import StatusBadge from '@/components/common/StatusBadge';
import { useCollege } from '@/context/CollegeContext';
import { StudentFeeRecord } from '@/mock/financeManagerData';
import { useToast } from '@/context/ToastContext';
const realDbStudentFees: any[] = [];

export default function StudentFeesPage() {
  const { selectedCollegeId, selectedCollege, isOverall } = useCollege();
  const { showSuccess, showInfo } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'PARTIAL' | 'OVERDUE' | 'PENDING'>('ALL');
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);

  const allDbStudents = (realDbStudentFees as any[]);

  // Filter based on college and inputs
  const collegeScoped = isOverall
    ? allDbStudents
    : allDbStudents.filter((s) => s.collegeId === selectedCollegeId || s.collegeName?.toLowerCase().includes(selectedCollege?.name?.toLowerCase() || ''));

  const filteredStudents = collegeScoped.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.rollNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.program.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus = statusFilter === 'ALL' || s.paymentStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleSendReminder = (student: StudentFeeRecord) => {
    showSuccess(`Overdue payment reminder dispatched to ${student.name} (${student.email}) via SMS & Email.`);
  };

  const handleExportCsv = () => {
    showInfo('Exporting student billing ledger as CSV...');
  };

  return (
    <div className="space-y-6 pb-12 font-sans">
      <Breadcrumbs items={[{ label: 'Finance Manager' }, { label: 'Student Fees' }]} />

      <CollegeFilterBar />

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Users className="w-6 h-6 text-[#0052CC]" />
            <span>Student Fee Ledgers & Payments</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Student-level tuition accounts, full course concessions applied, payment status and balance dues.
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Ledger CSV</span>
        </button>
      </div>

      {/* Filters Bar */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by student name, roll number, or degree..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0052CC] text-slate-900"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto">
          {(['ALL', 'PAID', 'PARTIAL', 'OVERDUE'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                statusFilter === st
                  ? 'bg-[#0052CC] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Students List Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="divide-y divide-slate-100">
          {filteredStudents.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No students match the current filters.
            </div>
          ) : (
            filteredStudents.map((std) => {
              const isExpanded = expandedStudentId === std.id;

              return (
                <div key={std.id} className="p-4 sm:p-5 hover:bg-slate-50/50 transition-colors">
                  <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                    {/* Student Info */}
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-700 shrink-0">
                        {std.name.charAt(0)}
                      </div>
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {std.name}
                          </h3>
                          <span className="font-mono text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                            {std.rollNo}
                          </span>
                          <StatusBadge status={std.paymentStatus} />
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {std.program} • Semester {std.currentSemester} • {std.collegeName}
                        </p>
                      </div>
                    </div>

                    {/* Financial Figures */}
                    <div className="flex items-center gap-6 self-stretch lg:self-center justify-between lg:justify-end shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="text-right">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          Course Fee
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-slate-800">
                          ₹{std.netPayable.toLocaleString()}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block">
                          Paid
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-emerald-700">
                          ₹{std.paidAmount.toLocaleString()}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] font-bold text-rose-500 uppercase tracking-wider block">
                          Outstanding
                        </span>
                        <span className={`text-xs sm:text-sm font-black ${std.outstandingBalance > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                          ₹{std.outstandingBalance.toLocaleString()}
                        </span>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2">
                        {std.outstandingBalance > 0 && (
                          <button
                            onClick={() => handleSendReminder(std)}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            title="Send due reminder"
                          >
                            <Send className="w-3 h-3" />
                            <span className="hidden sm:inline">Remind</span>
                          </button>
                        )}

                        <button
                          onClick={() => setExpandedStudentId(isExpanded ? null : std.id)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                          title="Toggle Payment Details"
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Payment Details */}
                  {isExpanded && (
                    <div className="mt-4 pt-4 border-t border-slate-200/80 bg-slate-50/70 -mx-4 -mb-4 sm:-mx-5 sm:-mb-5 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                          Full Course Fee Ledger Summary
                        </h4>
                      </div>

                      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-extrabold text-slate-900">{std.program} (Single One-Time Fee)</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Total Course Tuition: <strong className="text-slate-800">₹{std.netPayable.toLocaleString()}</strong> • Status: <strong className={std.outstandingBalance === 0 ? 'text-emerald-700' : 'text-rose-600'}>{std.paymentStatus}</strong>
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {std.lastPaymentDate && (
                            <span className="text-[11px] font-mono text-slate-500 bg-slate-50 px-2 py-1 rounded border border-slate-200">
                              Cleared Date: {std.lastPaymentDate}
                            </span>
                          )}
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${std.outstandingBalance === 0 ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                            {std.outstandingBalance === 0 ? 'Fully Cleared' : `₹${std.outstandingBalance.toLocaleString()} Due`}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
