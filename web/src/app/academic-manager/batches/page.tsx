// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER: BATCHES & COHORTS (/academic-manager/batches)
// Batch Creation, Multi-Cohort Management, Capacity Limits & Live Super Admin Approvals
// ============================================================================

"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Layers, Plus, Edit2, Users, BookOpen, Clock, Calendar, CheckCircle2, Eye } from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import DataTable, { Column } from '@/components/common/DataTable';
import StatusBadge from '@/components/common/StatusBadge';
import { Batch } from '@/types/rbac';
import CreateBatchDrawer from '@/components/super-admin/academic/CreateBatchDrawer';
import BatchDetailDrawer from '@/components/academic-manager/BatchDetailDrawer';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import { useCollege } from '@/context/CollegeContext';
import { useToast } from '@/context/ToastContext';
import { fastFetch, fastCache } from '@/lib/fastCache';

export default function AcademicManagerBatchesPage() {
  const { showSuccess } = useToast();
  const { selectedCollegeId, isOverall, institutionCategory } = useCollege();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [scheduleFilter, setScheduleFilter] = useState<'ALL' | 'WEEKDAY' | 'WEEKEND'>('ALL');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editBatch, setEditBatch] = useState<Batch | null>(null);
  const [viewBatchDetail, setViewBatchDetail] = useState<Batch | null>(null);

  // Fetch live batches from backend API with local route fallback
  const fetchLiveBatches = useCallback(() => {
    fastFetch('/api/portals/batches', (json) => {
      if (json && json.status === 'success' && Array.isArray(json.data)) {
        setBatches((prev) => {
          const prevMap = new Map(prev.map((p) => [p.id, p]));
          return json.data.map((b: any) => {
            const existing = prevMap.get(b.id);
            const hasDays = Array.isArray(b.scheduleDays) && b.scheduleDays.length > 0;
            return {
              id: b.id,
              name: b.name,
              code: b.code || `BAT-${b.id?.slice(-4)}`,
              institutionId: b.institutionId || '',
              institutionName: b.institutionName || 'Unassigned',
              programId: b.programId || b.courseId || 'course-track',
              programName: b.programName || b.courseNames?.[0] || 'Language Certification',
              departmentName: b.departmentName || 'Foreign Languages & Linguistics',
              academicYear: b.academicYear || '2026–2027',
              admissionYear: Number(b.admissionYear) || 2026,
              graduationYear: Number(b.graduationYear) || 2027,
              currentSemesterNumber: b.currentSemesterNumber || 1,
              sectionsCount: b.sectionsCount || 1,
              studentsCount: b.studentsCount ?? b.maxStudents ?? 0,
              maxStudents: b.maxStudents ?? b.studentsCount ?? null,
              enrolledCount: Number(b.enrolledCount ?? b._count?.enrollments ?? 0),
              retailEnrolledCount: Number(b.retailEnrolledCount ?? 0),
              courseIds: b.courseIds || (b.courseId ? [b.courseId] : []),
              courseNames: b.courseNames || [],
              batchTiming: b.batchTiming || existing?.batchTiming || '10:00 AM – 11:30 AM',
              scheduleDays: hasDays ? b.scheduleDays : (existing?.scheduleDays?.length ? existing.scheduleDays : ['mon', 'wed', 'fri']),
              assignedFacultyName: b.assignedFacultyName || 'Unassigned',
              assignedStaffNames: b.assignedStaffNames || [],
              status: b.status === 'ACTIVE' || b.status === 'ONGOING' ? 'ACTIVE' : (b.status || 'DRAFT'),
              createdAt: b.createdAt || new Date().toISOString(),
            };
          });
        });
      }
    });
  }, []);

  React.useEffect(() => {
    const onSync = () => fetchLiveBatches();
    window.addEventListener('isml_sync', onSync);
    return () => window.removeEventListener('isml_sync', onSync);
  }, [fetchLiveBatches]);

  useEffect(() => {
    fetchLiveBatches();

    const handleRealtime = (e: any) => {
      const type = e?.detail?.type;
      if (type === 'BATCH_UPDATED' || type === 'BATCHES_UPDATED' || type === 'APPROVAL_REVIEWED' || type === 'APPROVAL_SUBMITTED') {
        console.log('⚡ [Academic Batches] Realtime Event Detected:', type);
        fastCache.clear('/api/portals/batches');
        fetchLiveBatches();
      }
    };

    window.addEventListener('isml-realtime-event', handleRealtime);

    fastFetch('/api/portals/courses', (json) => {
      if (json?.status === 'success' && Array.isArray(json.data)) {
        setCourses(json.data);
      }
    });

    return () => {
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, [fetchLiveBatches]);

  const isRetailBatch = (b: any) =>
    !b.institutionId ||
    b.institutionId === '' ||
    b.targetSegment === 'RETAIL' ||
    String(b.institutionName || '').toLowerCase().includes('retail') ||
    String(b.institutionName || '').toLowerCase().includes('individual');

  const isWeekendBatch = (b: any) => {
    const days = Array.isArray(b.scheduleDays) ? b.scheduleDays.map((d: string) => d.toUpperCase()) : [];
    return days.length > 0 && days.every((d: string) => d === 'SAT' || d === 'SUN');
  };

  const displayBatches = useMemo(() => {
    return batches.filter((b: any) => {
      if (scheduleFilter === 'WEEKEND' && !isWeekendBatch(b)) return false;
      if (scheduleFilter === 'WEEKDAY' && isWeekendBatch(b)) return false;

      if (String(institutionCategory) === 'RETAIL') {
        return isRetailBatch(b);
      }
      if (isOverall) return true;
      if (b.institutionId && (b.institutionId === selectedCollegeId || b.institutionId === 'inst-01')) return true;
      const linkedCourse = courses.find(
        (c: any) => c.id === b.programId || (Array.isArray(b.courseIds) && b.courseIds.includes(c.id))
      );
      if (linkedCourse) {
        if (linkedCourse.collegeId === selectedCollegeId) return true;
        if (Array.isArray(linkedCourse.collegeIds) && linkedCourse.collegeIds.includes(selectedCollegeId)) return true;
      }
      return false;
    });
  }, [batches, courses, isOverall, selectedCollegeId, institutionCategory, scheduleFilter]);

  const handleBatchCreated = (newBatch: Batch) => {
    setBatches((prev) => [newBatch, ...prev]);
    fastCache.clear('/api/portals/batches');
    fetchLiveBatches();
  };

  const handleBatchUpdated = (updatedBatch: Batch) => {
    setBatches((prev) => prev.map((b) => (b.id === updatedBatch.id ? updatedBatch : b)));
    fastCache.clear('/api/portals/batches');
    fetchLiveBatches();
  };

  const columns: Column<Batch>[] = [
    {
      key: 'name',
      header: 'Batch Cohort',
      sortable: true,
      className: 'w-[35%] min-w-[190px]',
      render: (row) => (
        <div className="space-y-1">
          <p className="font-bold text-[#0B2447] text-xs leading-snug line-clamp-1">{row.name}</p>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono text-[10px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
              {row.code || 'COHORT'}
            </span>
            <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
              AY {row.academicYear || `${row.admissionYear}–${row.graduationYear}`}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'programName',
      header: 'Course Track & Schedule',
      sortable: true,
      className: 'w-[30%] min-w-[170px]',
      render: (row) => (
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-slate-800 line-clamp-1">
            {row.programName || row.courseNames?.[0] || 'Language Certification'}
          </p>
          <div className="flex items-center gap-1 text-[11px] text-slate-500 font-medium flex-wrap">
            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
            <span className="truncate">{row.batchTiming || '10:00 AM – 11:30 AM'}</span>
            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${isWeekendBatch(row) ? 'bg-purple-50 text-purple-700 border border-purple-200' : 'bg-slate-100 text-slate-600 border border-slate-200'}`}>
              {isWeekendBatch(row) ? 'Weekend' : 'Weekday'}
            </span>
            {isRetailBatch(row) && (
              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200">
                Retail (Individual)
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'enrolledCount',
      header: 'Enrolled / Seats',
      sortable: true,
      className: 'w-[15%] min-w-[130px]',
      render: (row) => {
        const enrolled = Number(row.enrolledCount ?? 0);
        const capacity = Number(row.maxStudents ?? row.studentsCount ?? 0);
        const retailCount = Number(row.retailEnrolledCount ?? 0);
        return (
          <div className="space-y-0.5">
            <span className="inline-flex items-center gap-1 font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200 text-[11px]">
              <Users className="w-3.5 h-3.5" />
              {capacity > 0 ? `${enrolled} / ${capacity} Enrolled` : `${enrolled} Enrolled`}
            </span>
            {retailCount > 0 && (
              <p className="text-[10px] font-semibold text-amber-700 pl-1">
                incl. {retailCount} Retail
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      className: 'w-[20%] min-w-[130px]',
      render: (row) => (
        <div className="space-y-0.5">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
              row.status === 'ACTIVE'
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                : 'bg-amber-100 text-amber-900 border border-amber-300'
            }`}
          >
            {row.status === 'ACTIVE' ? (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                <span>Active ✓</span>
              </>
            ) : (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping mr-0.5" />
                <span>Draft</span>
              </>
            )}
          </span>
          <p className="text-[10px] text-slate-500 font-semibold truncate">
            {row.status === 'ACTIVE' ? 'Authorized by Super Admin' : 'Awaiting Super Admin Approval'}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'w-[10%] min-w-[80px] text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            onClick={() => setViewBatchDetail(row)}
            className="p-1.5 text-blue-600 hover:text-white bg-blue-50 hover:bg-blue-600 border border-blue-200 hover:border-blue-600 rounded-lg transition-all cursor-pointer shadow-2xs"
            title="View Enrolled Students & Cohort Details"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              setEditBatch(row);
              setIsDrawerOpen(true);
            }}
            className="p-1.5 text-slate-700 hover:text-blue-600 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors cursor-pointer"
            title="Edit Batch"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5 pb-8 font-sans">
      <Breadcrumbs items={[{ label: 'Academic Structure' }, { label: 'Batches & Cohorts' }]} />

      <CollegeFilterBar />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B2447] tracking-tight flex items-center gap-2">
            <Layers className="w-6 h-6 text-blue-600" />
            <span>Academic Cohorts & Batch Setup</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure student admission cohorts, section divisions, intake seat capacity, and current academic cycles.
          </p>
        </div>

        <button
          onClick={() => {
            setEditBatch(null);
            setIsDrawerOpen(true);
          }}
          className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-md self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create Cohort Batch</span>
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {(['ALL', 'WEEKDAY', 'WEEKEND'] as const).map((sched) => (
          <button
            key={sched}
            onClick={() => setScheduleFilter(sched)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer border ${
              scheduleFilter === sched
                ? 'bg-[#0B2447] text-white border-[#0B2447]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {sched === 'ALL' ? 'All Schedules' : sched === 'WEEKDAY' ? 'Weekday' : 'Weekend'}
          </button>
        ))}
      </div>

      <DataTable<Batch>
        data={displayBatches}
        columns={columns}
        rowKey={(row) => row.id}
        searchKey="name"
        searchPlaceholder="Search batches by cohort title, timing or intake year..."
        pageSize={10}
        emptyTitle="No cohort batches"
        emptyDescription="No active batches enrolled under this campus scope."
      />

      <CreateBatchDrawer
        isOpen={isDrawerOpen}
        onClose={() => {
          setIsDrawerOpen(false);
          setEditBatch(null);
        }}
        onBatchCreated={handleBatchCreated}
        onBatchUpdated={handleBatchUpdated}
        editBatch={editBatch}
      />

      <BatchDetailDrawer
        isOpen={!!viewBatchDetail}
        onClose={() => setViewBatchDetail(null)}
        batch={viewBatchDetail}
        onEdit={(b) => {
          setEditBatch(b);
          setIsDrawerOpen(true);
        }}
      />
    </div>
  );
}
