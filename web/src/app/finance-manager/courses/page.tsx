'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BookOpen,
  Search,
  CheckCircle2,
  Clock,
  IndianRupee,
  Edit3,
  PlusCircle,
  X,
  Save,
  AlertCircle,
  Percent,
  Layers,
} from 'lucide-react';
import { useRealtimeStream } from '@/context/RealtimeSyncContext';

interface CourseItem {
  id: string;
  code?: string;
  title?: string;
  name?: string;
  language?: string;
  level?: string;
  status?: string;
  baseFee?: number | null;
  courseFee?: number | null;
  fee?: number | null;
  feeStatus?: string;
  gstPercent?: number | null;
  discountCapPercent?: number | null;
  installmentAllowed?: boolean;
  installmentCount?: number | null;
  installmentAmount?: number | null;
  feeNotes?: string;
  feeAssigned?: boolean;
}

type FilterTab = 'ALL' | 'PENDING' | 'ASSIGNED';

export default function FinanceManagerCourseFeesPage() {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal state
  const [selectedCourse, setSelectedCourse] = useState<CourseItem | null>(null);
  const [baseFee, setBaseFee] = useState('');
  const [gstPercent, setGstPercent] = useState('18');
  const [discountCapPercent, setDiscountCapPercent] = useState('0');
  const [installmentAllowed, setInstallmentAllowed] = useState(false);
  const [installmentCount, setInstallmentCount] = useState('2');
  const [feeNotes, setFeeNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const fetchCourses = useCallback(async () => {
    try {
      const res = await fetch('/api/portals/courses?includeDrafts=true', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        const list = Array.isArray(json) ? json : json?.data || [];
        setCourses(list);
      }
    } catch {
      // ignore network errors on background refresh
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCourses();
  }, [fetchCourses]);

  useRealtimeStream('COURSES_UPDATED', fetchCourses);

  const isFeeAssigned = (c: CourseItem) => {
    const val = c.courseFee ?? c.baseFee ?? c.fee;
    return c.feeStatus === 'ASSIGNED' || c.feeAssigned === true || (typeof val === 'number' && val > 0);
  };

  const getCourseFee = (c: CourseItem): number | null => {
    const val = c.courseFee ?? c.baseFee ?? c.fee;
    return typeof val === 'number' && val > 0 ? val : null;
  };

  const summary = useMemo(() => {
    const total = courses.length;
    const assigned = courses.filter(isFeeAssigned).length;
    const pending = total - assigned;
    return { total, assigned, pending };
  }, [courses]);

  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      const assigned = isFeeAssigned(c);
      if (filterTab === 'ASSIGNED' && !assigned) return false;
      if (filterTab === 'PENDING' && assigned) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const name = (c.title || c.name || '').toLowerCase();
        const code = (c.code || '').toLowerCase();
        const lang = (c.language || '').toLowerCase();
        const level = (c.level || '').toLowerCase();
        return name.includes(q) || code.includes(q) || lang.includes(q) || level.includes(q);
      }
      return true;
    });
  }, [courses, filterTab, searchQuery]);

  const openFeeModal = (course: CourseItem) => {
    const currentFee = getCourseFee(course);
    setSelectedCourse(course);
    setBaseFee(currentFee !== null ? String(currentFee) : '');
    setGstPercent(course.gstPercent !== undefined && course.gstPercent !== null ? String(course.gstPercent) : '18');
    setDiscountCapPercent(
      course.discountCapPercent !== undefined && course.discountCapPercent !== null
        ? String(course.discountCapPercent)
        : '0'
    );
    setInstallmentAllowed(Boolean(course.installmentAllowed));
    setInstallmentCount(
      course.installmentCount !== null && course.installmentCount !== undefined
        ? String(course.installmentCount)
        : '2'
    );
    setFeeNotes(course.feeNotes || '');
    setSaveError('');
  };

  const closeFeeModal = () => {
    setSelectedCourse(null);
    setSaveError('');
  };

  const handleSaveFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;

    const numericFee = Number(baseFee);
    if (Number.isNaN(numericFee) || numericFee <= 0) {
      setSaveError('Please enter a valid Base Course Fee greater than 0.');
      return;
    }

    const numericTax = Number(gstPercent) || 0;
    const parsedCount = Math.max(2, Math.min(24, Math.round(Number(installmentCount) || 2)));
    const totalWithTax = numericFee + (numericFee * numericTax) / 100;
    const perInstallment = installmentAllowed
      ? Math.round((totalWithTax / parsedCount) * 100) / 100
      : null;

    setIsSaving(true);
    setSaveError('');
    try {
      const res = await fetch(`/api/portals/courses/${selectedCourse.id}/fee`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseFee: numericFee,
          taxPercent: numericTax,
          discountCapPercent: Number(discountCapPercent) || 0,
          installmentAllowed,
          installmentCount: installmentAllowed ? parsedCount : null,
          installmentAmount: perInstallment,
          feeNotes: feeNotes.trim(),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || errData?.message || 'Failed to update course fee');
      }

      await fetchCourses();
      closeFeeModal();
    } catch (err: any) {
      setSaveError(err?.message || 'Something went wrong while saving.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF5] text-[#0D1B3E] font-sans pb-12">
      <div className="max-w-7xl mx-auto px-2 sm:px-0 space-y-6">
        {/* Header */}
        <div className="bg-[#FEF3C7] border-2 border-[#0D1B3E] rounded-2xl p-6 shadow-[4px_4px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F59E0B] text-[#0D1B3E] border-2 border-[#0D1B3E] text-[11px] font-black uppercase tracking-wider mb-2">
              <IndianRupee className="w-3.5 h-3.5" />
              Course Fee Configuration
            </span>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#0D1B3E]">
              Course Fee Assignment
            </h1>
            <p className="text-xs sm:text-sm font-bold text-[#0D1B3E]/75 mt-1">
              Assign base course fees, GST rates, discount caps, and installment eligibility across all courses.
            </p>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border-2 border-[#0D1B3E] rounded-2xl p-5 shadow-[4px_4px_0px_#0D1B3E] flex items-center justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#0D1B3E]/60">Total Courses</p>
              <p className="text-3xl font-black text-[#0D1B3E] mt-1">{summary.total}</p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] flex items-center justify-center">
              <Layers className="w-6 h-6 text-[#0D1B3E]" />
            </div>
          </div>

          <div className="bg-white border-2 border-[#0D1B3E] rounded-2xl p-5 shadow-[4px_4px_0px_#0D1B3E] flex items-center justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-emerald-700">Fee Assigned</p>
              <p className="text-3xl font-black text-emerald-700 mt-1">{summary.assigned}</p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-100 border-2 border-[#0D1B3E] flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6 text-emerald-700" />
            </div>
          </div>

          <div className="bg-white border-2 border-[#0D1B3E] rounded-2xl p-5 shadow-[4px_4px_0px_#0D1B3E] flex items-center justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-amber-700">Fee Pending</p>
              <p className="text-3xl font-black text-amber-700 mt-1">{summary.pending}</p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] flex items-center justify-center">
              <Clock className="w-6 h-6 text-[#F59E0B]" />
            </div>
          </div>
        </div>

        {/* Filter Tabs + Search */}
        <div className="bg-white border-2 border-[#0D1B3E] rounded-2xl p-4 shadow-[4px_4px_0px_#0D1B3E] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                { key: 'ALL', label: `All Courses (${summary.total})` },
                { key: 'PENDING', label: `Fee Pending (${summary.pending})` },
                { key: 'ASSIGNED', label: `Fee Assigned (${summary.assigned})` },
              ] as const
            ).map((tab) => {
              const active = filterTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setFilterTab(tab.key)}
                  className={`px-4 py-2 rounded-xl text-xs font-black border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                    active
                      ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                      : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#0D1B3E]/50 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search course, code, language..."
              className="w-full pl-10 pr-4 py-2 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] placeholder:text-[#0D1B3E]/40 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
          </div>
        </div>

        {/* Courses Table */}
        <div className="bg-white border-2 border-[#0D1B3E] rounded-2xl shadow-[4px_4px_0px_#0D1B3E] overflow-hidden">
          {isLoading ? (
            <div className="p-12 text-center text-sm font-bold text-[#0D1B3E]/60">
              Loading courses...
            </div>
          ) : filteredCourses.length === 0 ? (
            <div className="p-12 text-center">
              <BookOpen className="w-10 h-10 text-[#0D1B3E]/30 mx-auto mb-3" />
              <p className="text-sm font-black text-[#0D1B3E]">No courses found</p>
              <p className="text-xs font-bold text-[#0D1B3E]/60 mt-1">
                Try adjusting your filter tab or search query.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FEF3C7] border-b-2 border-[#0D1B3E] text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]">
                    <th className="py-3.5 px-4">Course Name &amp; Code</th>
                    <th className="py-3.5 px-4">Language &amp; Level</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Assigned Fee</th>
                    <th className="py-3.5 px-4">Fee Status</th>
                    <th className="py-3.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#0D1B3E]/10 text-xs">
                  {filteredCourses.map((course) => {
                    const fee = getCourseFee(course);
                    const assigned = fee !== null;
                    return (
                      <tr key={course.id} className="hover:bg-[#FFFDF5] transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-black text-[#0D1B3E] text-sm">
                            {course.title || course.name || 'Untitled Course'}
                          </div>
                          <div className="text-[11px] font-bold text-[#0D1B3E]/60 mt-0.5">
                            {course.code || course.id}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#0D1B3E]">
                            {course.language || 'General'}
                          </div>
                          <div className="text-[11px] font-bold text-[#0D1B3E]/60">
                            {course.level || 'All Levels'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#FFFDF5] border border-[#0D1B3E]/30 text-[11px] font-black text-[#0D1B3E]">
                            {course.status || 'ACTIVE'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-black text-sm text-[#0D1B3E]">
                          {assigned ? `₹${fee.toLocaleString('en-IN')}` : (
                            <span className="text-[#0D1B3E]/45 font-bold text-xs">Not Assigned</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {assigned ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-700/30 text-[11px] font-black">
                              <CheckCircle2 className="w-3 h-3" />
                              Fee Assigned
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-700/30 text-[11px] font-black">
                              <Clock className="w-3 h-3" />
                              Fee Pending
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => openFeeModal(course)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] hover:translate-y-[-1px] transition-all cursor-pointer ${
                              assigned
                                ? 'bg-white text-[#0D1B3E] hover:bg-[#FEF3C7]'
                                : 'bg-[#F59E0B] text-[#0D1B3E] hover:bg-[#F59E0B]/90'
                            }`}
                          >
                            {assigned ? (
                              <>
                                <Edit3 className="w-3.5 h-3.5" />
                                Edit Fee
                              </>
                            ) : (
                              <>
                                <PlusCircle className="w-3.5 h-3.5" />
                                Assign Fee
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Assign / Edit Fee Modal */}
      {selectedCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1B3E]/50 backdrop-blur-xs p-4">
          <div className="bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[6px_6px_0px_#0D1B3E] w-full max-w-lg overflow-hidden">
            <div className="bg-[#FEF3C7] border-b-2 border-[#0D1B3E] px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-[#0D1B3E]">
                  {getCourseFee(selectedCourse) !== null ? 'Edit Course Fee' : 'Assign Course Fee'}
                </h2>
                <p className="text-xs font-bold text-[#0D1B3E]/70 mt-0.5">
                  {selectedCourse.title || selectedCourse.name} ({selectedCourse.code || selectedCourse.id})
                </p>
              </div>
              <button
                onClick={closeFeeModal}
                className="p-1.5 rounded-xl bg-white border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#F59E0B] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveFee} className="p-6 space-y-4">
              {saveError && (
                <div className="p-3 rounded-xl bg-rose-100 border-2 border-rose-700 text-rose-800 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{saveError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-[#0D1B3E] mb-1.5">
                  Base Course Fee (₹) *
                </label>
                <div className="relative">
                  <IndianRupee className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={baseFee}
                    onChange={(e) => setBaseFee(e.target.value)}
                    placeholder="e.g. 15000"
                    className="w-full pl-10 pr-4 py-2.5 bg-white border-2 border-[#0D1B3E] rounded-xl text-sm font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-[#0D1B3E] mb-1.5">
                    GST / Tax (%)
                  </label>
                  <div className="relative">
                    <Percent className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={gstPercent}
                      onChange={(e) => setGstPercent(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-white border-2 border-[#0D1B3E] rounded-xl text-sm font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-[#0D1B3E] mb-1.5">
                    Discount Cap (%)
                  </label>
                  <div className="relative">
                    <Percent className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={discountCapPercent}
                      onChange={(e) => setDiscountCapPercent(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-white border-2 border-[#0D1B3E] rounded-xl text-sm font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-white border-2 border-[#0D1B3E] rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-black text-[#0D1B3E]">Installment Allowed</p>
                    <p className="text-[11px] font-bold text-[#0D1B3E]/60">
                      Allow students to pay this course fee in term installments
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={installmentAllowed}
                    onClick={() => setInstallmentAllowed((prev) => !prev)}
                    className={`w-12 h-6 rounded-full border-2 border-[#0D1B3E] transition-colors relative cursor-pointer shrink-0 ${
                      installmentAllowed ? 'bg-[#F59E0B]' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-[#0D1B3E] transition-transform absolute top-0.5 ${
                        installmentAllowed ? 'translate-x-6' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                {installmentAllowed && (() => {
                  const base = Number(baseFee) || 0;
                  const tax = Number(gstPercent) || 0;
                  const totalPayable = base + (base * tax) / 100;
                  const count = Math.max(2, Math.min(24, Math.round(Number(installmentCount) || 2)));
                  const eachAmount = totalPayable > 0 ? Math.round((totalPayable / count) * 100) / 100 : 0;

                  return (
                    <div className="pt-3 border-t-2 border-dashed border-[#0D1B3E]/20 space-y-3">
                      <div>
                        <label className="block text-[11px] font-black uppercase tracking-wider text-[#0D1B3E] mb-1.5">
                          Number of Installments
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          {[2, 3, 4, 6].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setInstallmentCount(String(preset))}
                              className={`px-3 py-1.5 rounded-lg border-2 border-[#0D1B3E] text-xs font-black transition-all cursor-pointer ${
                                Number(installmentCount) === preset
                                  ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                                  : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                              }`}
                            >
                              {preset}x
                            </button>
                          ))}
                          <input
                            type="number"
                            min="2"
                            max="24"
                            value={installmentCount}
                            onChange={(e) => setInstallmentCount(e.target.value)}
                            className="w-20 px-2.5 py-1.5 text-xs font-black bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                            placeholder="Custom"
                          />
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-[#FEF3C7]/60 border-2 border-[#0D1B3E] flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-extrabold text-[#0D1B3E]/70">
                            Total Payable (incl. {tax}% GST):{' '}
                            <span className="text-[#0D1B3E] font-black">
                              ₹{totalPayable.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </p>
                          <p className="text-xs font-black text-[#0D1B3E] mt-0.5">
                            Each Installment ({count}x):{' '}
                            <span className="text-emerald-800 bg-emerald-200 px-1.5 py-0.5 rounded border border-[#0D1B3E]">
                              ₹{eachAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-[#0D1B3E] mb-1.5">
                  Notes
                </label>
                <textarea
                  rows={3}
                  value={feeNotes}
                  onChange={(e) => setFeeNotes(e.target.value)}
                  placeholder="Optional billing or scholarship notes..."
                  className="w-full px-3.5 py-2.5 bg-white border-2 border-[#0D1B3E] rounded-xl text-xs font-bold text-[#0D1B3E] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeFeeModal}
                  className="px-4 py-2.5 rounded-xl text-xs font-black border-2 border-[#0D1B3E] bg-white text-[#0D1B3E] hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-black border-2 border-[#0D1B3E] bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] hover:bg-[#F59E0B]/90 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isSaving ? 'Saving...' : 'Save Fee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
