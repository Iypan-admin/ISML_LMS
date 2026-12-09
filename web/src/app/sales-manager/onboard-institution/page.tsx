// ============================================================================
// AiYpan — SALES MANAGER: ONBOARD COLLEGE & SCHOOL PARTNERS
// Institutional Tenant Provisioning & Administrator Credentials Auto-Dispatch
// ============================================================================

"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Building2,
  School,
  GraduationCap,
  Plus,
  Eye,
  Edit,
  Trash2,
  CheckCircle2,
  XCircle,
  MapPin,
  Mail,
  Phone,
  Users,
  Layers,
  ArrowRight,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import DataTable, { Column } from '@/components/common/DataTable';
import StatusBadge from '@/components/common/StatusBadge';
import StatusToggleSwitch from '@/components/common/StatusToggleSwitch';
import DeleteConfirmDrawer from '@/components/common/DeleteConfirmDrawer';
import { Institution } from '@/types/rbac';
import { useCollege } from '@/context/CollegeContext';
import { useToast } from '@/context/ToastContext';
import OnboardCollegeDrawer from '@/components/super-admin/institutions/OnboardCollegeDrawer';

type SalesInstitution = Institution & {
  universityAffiliation?: string;
  activeAcademicYear?: string;
  city?: string;
  state?: string;
  studentsTarget?: number;
  perStudentRate?: number;
};

export default function SalesManagerOnboardInstitutionPage() {
  const { showSuccess, showInfo } = useToast();
  const { isSchoolMode } = useCollege();
  const [institutions, setInstitutions] = useState<SalesInstitution[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editingInst, setEditingInst] = useState<SalesInstitution | null>(null);
  const [viewingInst, setViewingInst] = useState<SalesInstitution | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalesInstitution | null>(null);
  const [isOnboardDrawerOpen, setIsOnboardDrawerOpen] = useState(false);

  // Fetch only genuine institutions & real enrolled student counts from Backend API / Database
  useEffect(() => {
    Promise.all([
      fetch('/api/portals/institutions').then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
      fetch('/api/portals/students').then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
    ]).then(([instJson, stuJson]) => {
      setIsLoading(false);
      const studentsList: any[] = Array.isArray(stuJson?.data) ? stuJson.data : [];
      if (instJson?.data && Array.isArray(instJson.data)) {
        const mapped: Institution[] = instJson.data.map((item: any) => {
          const enrolledCount = studentsList.filter((s: any) => {
            if (s.tenantId === item.id || s.institutionId === item.id || s.collegeId === item.id || s.collegeId === item.code) return true;
            const sInst = (s.institutionName || s.collegeName || '').toLowerCase();
            if (item.name && sInst && (sInst === item.name.toLowerCase() || sInst.includes(item.name.toLowerCase()))) return true;
            const roll = (s.studentId || s.rollNo || '').toUpperCase();
            const email = (s.email || '').toLowerCase();
            if (item.code === 'AMER-COL' && (roll.startsWith('AMER-') || email.includes('americancollege'))) return true;
            if (item.code === 'SIVA-LIONS' && (roll.startsWith('SLS-') || email.includes('sivakasilions'))) return true;
            return false;
          }).length;
          return {
            id: item.id,
            code: item.code,
            name: item.name,
            displayName: item.displayName || item.name,
            city: 'Tamil Nadu',
            state: 'TN',
            country: 'India',
            status: item.status || 'ACTIVE',
            type: item.code?.includes('DPS') || item.code?.includes('SCH') || item.name?.toLowerCase().includes('school') ? 'SCHOOL' : 'COLLEGE',
            universityAffiliation: 'Partner Campus',
            naacAccreditation: 'Accredited',
            studentsCount: enrolledCount,
            studentsTarget: item.studentsTarget || item.studentsCount || 150,
            facultyCount: 0,
            departmentsCount: 0,
            batchesCount: 0,
            coursesCount: 0,
            activeAcademicYear: '2026-2027',
            contactEmail: item.contactEmail || item.email || item.adminEmail || '',
            contactPhone: item.contactPhone || item.phone || item.adminMobile || '',
            logoUrl: '/logo.png',
            primaryColor: '#0052CC',
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
          };
          });
          setInstitutions(mapped);
        } else {
          setInstitutions([]);
        }
      })
      .catch(() => {
        setIsLoading(false);
        setInstitutions([]);
      });
  }, []);

  const handleInstitutionCreated = (newInst: Institution) => {
    setInstitutions((prev) => [newInst, ...prev.filter((i) => i.id !== newInst.id)]);
    showSuccess(`Institution "${newInst.name}" (${newInst.code}) onboarded & credentials dispatched to Admin.`);
  };

  const handleInstitutionUpdated = (updatedInst: Institution) => {
    setInstitutions((prev) =>
      prev.map((i) => (i.id === updatedInst.id ? updatedInst : i))
    );
    showSuccess(`Institution "${updatedInst.name}" updated successfully.`);
    setEditingInst(null);

    fetch('/api/portals/institutions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedInst),
    }).catch(() => null);
  };

  const handleDeleteInstitution = () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setInstitutions((prev) => prev.filter((i) => i.id !== targetId));
    showSuccess(`Institution "${deleteTarget.name}" deleted.`);
    setDeleteTarget(null);

    fetch(`/api/portals/institutions/${targetId}/delete`, {
      method: 'POST',
    }).catch(() => null);
  };

  const handleToggleStatus = (inst: Institution) => {
    const nextStatus = inst.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setInstitutions((prev) =>
      prev.map((i) =>
        i.id === inst.id ? { ...i, status: nextStatus } : i
      )
    );

    fetch(`/api/portals/institutions/${inst.id}/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    }).catch(() => null);

    if (nextStatus === 'INACTIVE') {
      showInfo(`Institution "${inst.name}" suspended.`);
    } else {
      showSuccess(`Institution "${inst.name}" activated.`);
    }
  };

  const columns: Column<Institution>[] = [
    {
      key: 'name',
      header: 'Institution & Campus Name',
      sortable: true,
      render: (row) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-[#0B2447] text-xs sm:text-sm">{row.name}</span>
            <span className={`px-1.5 py-0.2 rounded text-[9px] font-black uppercase tracking-wider ${
              row.type === 'SCHOOL'
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                : 'bg-blue-100 text-blue-800 border border-blue-300'
            }`}>
              {row.type}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 font-medium mt-0.5">{row.affiliation}</p>
        </div>
      ),
    },
    {
      key: 'code',
      header: 'Institution Code',
      render: (row) => (
        <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
          {row.code}
        </span>
      ),
    },
    {
      key: 'studentsCount',
      header: 'Capacity Intake',
      sortable: true,
      render: (row) => (
        <span className="font-bold text-slate-800">
          {row.studentsCount.toLocaleString()} out of {((row as any).studentsTarget || 150).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      className: 'min-w-[140px]',
      render: (row) => (
        <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200/80 px-2.5 py-1 rounded-full">
          <StatusToggleSwitch
            checked={row.status === 'ACTIVE'}
            onChange={() => handleToggleStatus(row)}
            activeLabel="Active"
            inactiveLabel="Suspended"
          />
          <StatusBadge status={row.status} />
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      className: 'text-right min-w-[80px]',
      render: (row) => (
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => setViewingInst(row)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
            title="View Institution Details"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setEditingInst(row)}
            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
            title="Edit Institution"
          >
            <Edit className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setDeleteTarget(row)}
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
            title="Delete Institution"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-8 font-sans">
      {/* ─── Header & Action Bar ─── */}
      <div className="p-5 sm:p-6 rounded-2xl shadow-md border text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-gradient-to-r from-[#0B2447] via-[#0D2E5C] to-[#1E3A8A] border-blue-900/50">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 bg-amber-400/20 text-amber-300 border border-amber-400/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>SALES & ADMISSIONS CRM DESK</span>
            </span>
            <span className="text-xs text-white/50">•</span>
            <span className="text-xs font-semibold text-blue-100">
              Multi-Tenant Institutional Provisioning
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Onboard Partner Colleges & Schools
          </h1>

          <p className="text-xs text-blue-100/90 max-w-2xl leading-relaxed">
            Provision new College or K-12 School workspaces. Admin accounts are automatically generated and login credentials are sent via email.
          </p>
        </div>

        {/* Onboard Trigger Button */}
        <button
          onClick={() => {
            setEditingInst(null);
            setIsOnboardDrawerOpen(true);
          }}
          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-extrabold transition-all shadow-md flex items-center gap-2 cursor-pointer shrink-0"
        >
          <Building2 className="w-4 h-4" />
          <span>+ Onboard New College / School</span>
        </button>
      </div>

      {/* ─── Table of Onboarded Institutions ─── */}
      <DataTable
        data={institutions}
        columns={columns}
        rowKey={(row) => row.id}
        searchPlaceholder="Search institution name, code, affiliation..."
        searchKey={(row) => `${row.name} ${row.code} ${row.affiliation}`}
        filters={[
          {
            key: 'type',
            label: 'Institution Type',
            options: [
              { label: 'Colleges', value: 'COLLEGE' },
              { label: 'Schools', value: 'SCHOOL' },
            ],
          },
          {
            key: 'status',
            label: 'Status',
            options: [
              { label: 'Active', value: 'ACTIVE' },
              { label: 'Inactive', value: 'INACTIVE' },
            ],
          },
        ]}
      />

      {/* View Institution Right-Side Drawer */}
      {viewingInst && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            {/* Dark Navy Header */}
            <div className="px-6 py-5 bg-[#0B2447] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center font-black text-sm text-white shrink-0">
                  {viewingInst.name.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-white truncate">{viewingInst.name}</h3>
                  <p className="text-[11px] font-mono text-blue-200/80 mt-0.5">
                    {viewingInst.code} • {viewingInst.type}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setViewingInst(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
              {/* Section 1 */}
              <div className="space-y-2.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Institutional Profile
                </p>
                <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Institution Type:</span>
                    <span className="font-bold text-slate-900">{viewingInst.type}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Affiliation:</span>
                    <span className="font-bold text-slate-900">{viewingInst.universityAffiliation || viewingInst.affiliation || 'Partner Campus'}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Academic Year:</span>
                    <span className="font-bold text-slate-900">{viewingInst.activeAcademicYear || '2026-2027'}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Location:</span>
                    <span className="font-bold text-slate-900">{viewingInst.city || 'Tamil Nadu'}, {viewingInst.state || 'TN'}</span>
                  </div>
                </div>
              </div>

              {/* Section 2: 3-Column Metrics */}
              <div className="space-y-2.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Capacity &amp; Intake Metrics
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100 text-center">
                    <p className="text-[10px] font-bold text-blue-700">Enrolled</p>
                    <p className="text-lg font-black text-blue-900 mt-1">{viewingInst.studentsCount}</p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-100 text-center">
                    <p className="text-[10px] font-bold text-purple-700">Target Cap</p>
                    <p className="text-lg font-black text-purple-900 mt-1">{(viewingInst as any).studentsTarget || 150}</p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-100 text-center">
                    <p className="text-[10px] font-bold text-emerald-700">Status</p>
                    <p className="text-xs font-black text-emerald-700 mt-2">{viewingInst.status}</p>
                  </div>
                </div>
                {/* Utilization Progress Bar */}
                {(() => {
                  const cap = (viewingInst as any).studentsTarget || 150;
                  const pct = Math.min(100, Math.round((viewingInst.studentsCount / cap) * 100));
                  return (
                    <div className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
                      <div className="flex justify-between text-[11px] font-bold text-slate-600">
                        <span>Seat Utilization</span>
                        <span>{pct}% filled</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div className="h-full bg-[#0052CC] rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Section 2.5: Commercial MoU Summary */}
              <div className="space-y-2.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Commercial MoU &amp; Billing
                </p>
                <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-2.5">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Per-Student Rate:</span>
                    <span className="font-bold text-slate-900">
                      ₹{(((viewingInst as any).perStudentRate) || (viewingInst.type === 'SCHOOL' ? 8500 : 14500)).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Contract Value:</span>
                    <span className="font-black text-emerald-700">
                      ₹{((((viewingInst as any).studentsTarget || 150) * (((viewingInst as any).perStudentRate) || (viewingInst.type === 'SCHOOL' ? 8500 : 14500)))).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Section 3 */}
              <div className="space-y-2.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Contact &amp; Portal Access
                </p>
                <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Contact Email:</span>
                    <span className="font-bold text-slate-900 truncate">{viewingInst.contactEmail || '—'}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Contact Phone:</span>
                    <span className="font-bold text-slate-900">{viewingInst.contactPhone || '—'}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500">Workspace Status:</span>
                    <span className="font-bold text-emerald-600">Provisioned &amp; Active</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-white shrink-0">
              <button
                onClick={() => setViewingInst(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Close Drawer
              </button>
              <button
                onClick={() => {
                  const inst = viewingInst;
                  setViewingInst(null);
                  setEditingInst(inst);
                }}
                className="px-4 py-2 rounded-xl bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                Edit Institution
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Right-Side Drawer */}
      <DeleteConfirmDrawer
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteInstitution}
        entityType="Affiliated College / School"
        entityName={deleteTarget?.name}
      />

      {/* Onboard / Edit Right-Side Drawer */}
      <OnboardCollegeDrawer
        isOpen={isOnboardDrawerOpen || !!editingInst}
        initialType={isSchoolMode ? 'SCHOOL' : 'COLLEGE'}
        onClose={() => {
          setIsOnboardDrawerOpen(false);
          setEditingInst(null);
        }}
        onInstitutionCreated={handleInstitutionCreated}
        editInstitution={editingInst}
        onInstitutionUpdated={handleInstitutionUpdated}
      />
    </div>
  );
}
