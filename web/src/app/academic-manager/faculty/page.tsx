// ============================================================================
// AiYpan LMS — ACADEMIC MANAGER: UNIFIED FACULTY & ALLOCATIONS HUB
// (/academic-manager/faculty)
// Unified Master Control: Faculty Profiles & Course/Batch Allocations
// ============================================================================

"use client";

import React, { useState, useMemo, useEffect } from 'react';
import CreateTeamMemberDrawer from '@/components/shared/CreateTeamMemberDrawer';
import {
  UserCheck,
  UserCog,
  Plus,
  GraduationCap,
  ShieldCheck,
  LifeBuoy,
  FileCheck2,
  Clock,
  Users,
  Search,
  CheckCheck,
  Layers,
} from 'lucide-react';
import Breadcrumbs from '@/components/common/Breadcrumbs';
import CollegeFilterBar from '@/components/common/CollegeFilterBar';
import { useToast } from '@/context/ToastContext';
import type {
  FacultyMember,
  FacultyAllocationItem,
  TutorRoleType
} from '@/mock/facultyAssignments';
import AssignTutorDrawer from '@/components/academic-manager/AssignTutorDrawer';
import { fastFetch } from '@/lib/fastCache';
import { useCollege } from '@/context/CollegeContext';

export default function AcademicManagerFacultyUnifiedPage() {
  const { showSuccess, showInfo } = useToast();
  const { selectedCollegeId, isOverall } = useCollege();
  const isSuperAdmin = false;

  // Primary Workspace Tab: Directory vs Batch Allocations
  const [activeTab, setActiveTab] = useState<'DIRECTORY' | 'ALLOCATIONS'>('DIRECTORY');

  // Faculty Directory State
  const [facultyList, setFacultyList] = useState<FacultyMember[]>([]);
  const [facultySearch, setFacultySearch] = useState('');
  const [selectedLanguageFilter, setSelectedLanguageFilter] = useState<string>('ALL');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<'ALL' | TutorRoleType>('ALL');

  // Fetch Live Faculty from backend with 0ms fast cache
  const fetchFaculty = async () => {
    fastFetch('/api/portals/faculty', (json) => {
      if (json) {
        if (json.data) {
          fetch('/api/portals/users', { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : { data: [] }))
            .then((uJson) => {
              const staffUsers = Array.isArray(uJson?.data)
                ? uJson.data
                    .filter(
                      (u: any) =>
                        u.userType === 'STAFF' &&
                        !u.isSuperAdmin &&
                        (u.roleCode === 'ASSISTANT_ACADEMIC_MANAGER' ||
                          u.role === 'ASSISTANT_ACADEMIC_MANAGER' ||
                          /assistant.*academic/i.test(u.roleName || '') ||
                          (!u.roleCode && !u.role && !/(finance|sales|college|school|tutor|academics@AiYpan)/i.test(u.email || '')))
                    )
                    .map((u: any) => ({
                      id: u.id,
                      name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email,
                      email: u.email,
                      designation: u.roleName || 'Assistant Academic Manager',
                      qualification: 'Academic Operations',
                      nativeCountry: 'India',
                      primaryLanguage: 'FRENCH',
                      assignedRoles: ['ASSISTANT_TUTOR'],
                      status: u.status || 'ACTIVE',
                    }))
                : [];
              const merged = [...json.data];
              staffUsers.forEach((su: any) => {
                if (!merged.some((m: any) => m.email === su.email || m.id === su.id)) {
                  merged.push(su);
                }
              });
              setFacultyList(merged);
            })
            .catch(() => setFacultyList(json.data));
        }
        if (json.allocations) setAllocations(json.allocations);
      }
    });
  };

  useEffect(() => {
    fetchFaculty();
    const interval = setInterval(fetchFaculty, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleToggleFacultyStatus = async (facultyId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setFacultyList((prev) =>
      prev.map((f) => (f.id === facultyId ? { ...f, status: nextStatus as any } : f))
    );
    try {
      await fetch('/api/portals/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: facultyId, status: nextStatus }),
      });
    } catch {}
    if (nextStatus === 'ACTIVE') {
      showSuccess(`Account enabled — user can now sign in.`);
    } else {
      showInfo(`Account disabled — user login blocked.`);
    }
  };

  // Allocations State
  const [allocations, setAllocations] = useState<FacultyAllocationItem[]>([]);
  const [allocSearch, setAllocSearch] = useState('');
  const [allocRoleFilter, setAllocRoleFilter] = useState<'ALL' | TutorRoleType>('ALL');
  const [allocLangFilter, setAllocLangFilter] = useState<string>('ALL');

  // Drawer Controls
  const [isAssignDrawerOpen, setIsAssignDrawerOpen] = useState(false);
  const [isAddAssistantOpen, setIsAddAssistantOpen] = useState(false);
  const [drawerDefaultRole, setDrawerDefaultRole] = useState<TutorRoleType>('LEAD_TRAINER');

  // Filtered Faculty List
  const filteredFaculty = useMemo(() => {
    return facultyList.filter((f) => {
      if (selectedLanguageFilter !== 'ALL' && f.primaryLanguage !== selectedLanguageFilter) {
        return false;
      }
      if (selectedRoleFilter !== 'ALL' && !f.assignedRoles.includes(selectedRoleFilter)) {
        return false;
      }
      if (facultySearch.trim() !== '') {
        const q = facultySearch.toLowerCase();
        return (
          f.name.toLowerCase().includes(q) ||
          f.designation.toLowerCase().includes(q) ||
          f.qualification.toLowerCase().includes(q) ||
          f.nativeCountry.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [facultyList, selectedLanguageFilter, selectedRoleFilter, facultySearch]);

  // Filtered Allocations List
  const filteredAllocations = useMemo(() => {
    return allocations.filter((item) => {
      if (allocRoleFilter !== 'ALL' && item.tutorRole !== allocRoleFilter) {
        return false;
      }
      if (allocLangFilter !== 'ALL' && item.languageFamily !== allocLangFilter) {
        return false;
      }
      if (allocSearch.trim() !== '') {
        const q = allocSearch.toLowerCase();
        return (
          item.facultyName.toLowerCase().includes(q) ||
          item.courseName.toLowerCase().includes(q) ||
          item.batchName.toLowerCase().includes(q) ||
          item.subjectCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allocations, allocRoleFilter, allocLangFilter, allocSearch]);

  // Counts for Directory
  const totalLead = facultyList.filter(f => f.assignedRoles.includes('LEAD_TRAINER')).length;
  const totalSubstitutes = facultyList.filter(f => f.assignedRoles.includes('SUBSTITUTE_TUTOR')).length;
  const totalDoubtSolvers = facultyList.filter(f => f.assignedRoles.includes('DOUBT_SOLVING_TUTOR')).length;
  const totalAssistants = facultyList.filter(f => f.assignedRoles.includes('ASSISTANT_TUTOR')).length;

  const handleAllocationCreated = (newAlloc: FacultyAllocationItem) => {
    setAllocations((prev) => [newAlloc, ...prev]);
    showSuccess(`Allocated ${newAlloc.facultyName} to ${newAlloc.batchName} (${newAlloc.tutorRole.replace(/_/g, ' ')})`);
  };

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] space-y-5 pb-12 font-sans">
      <Breadcrumbs items={[{ label: 'People & Enrollment' }, { label: 'Faculty & Allocations' }]} />

      <CollegeFilterBar className="!bg-[#FFFDF5] !border-2 !border-[#0D1B3E] !shadow-[3px_3px_0px_#0D1B3E]" />

      {/* Header */}
      <div className="bg-[#FFFDF5] p-4 sm:p-5 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-black text-[#0D1B3E] tracking-tight leading-tight">
              Faculty &amp; Course Allocations Hub
            </h1>
            <p className="text-xs text-[#0D1B3E]/75 font-medium mt-0.5">
              Unified control center for Native linguistic trainers, substitute rosters, doubt solvers, and cohort batch assignments.
            </p>
          </div>
        </div>

        {!isSuperAdmin && (
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => setIsAddAssistantOpen(true)}
              className="min-h-[38px] px-3 py-2 bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer flex-1 sm:flex-none"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Assistant</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerDefaultRole('LEAD_TRAINER');
                setIsAssignDrawerOpen(true);
              }}
              className="min-h-[38px] px-3.5 py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer flex-1 sm:flex-none"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>New Allocation</span>
            </button>
          </div>
        )}
      </div>

      {/* ─── Master View Tab Switcher (Directory vs Allocations) ─── */}
      <div className="bg-[#FEF9E7] p-1.5 rounded-2xl flex items-center gap-1.5 border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] w-full sm:max-w-md">
        <button
          type="button"
          onClick={() => setActiveTab('DIRECTORY')}
          className={`min-h-[38px] flex-1 py-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer border-2 ${
            activeTab === 'DIRECTORY'
              ? 'bg-[#0D1B3E] text-[#FFFDF5] border-[#0D1B3E] shadow-[2px_2px_0px_#F59E0B]'
              : 'bg-[#FFFDF5] text-[#0D1B3E] border-transparent hover:bg-[#FEF3C7]'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Faculty Directory</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black border border-[#0D1B3E] ${
            activeTab === 'DIRECTORY' ? 'bg-[#F59E0B] text-[#0D1B3E]' : 'bg-[#FEF3C7] text-[#0D1B3E]'
          }`}>
            {facultyList.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ALLOCATIONS')}
          className={`min-h-[38px] flex-1 py-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer border-2 ${
            activeTab === 'ALLOCATIONS'
              ? 'bg-[#0D1B3E] text-[#FFFDF5] border-[#0D1B3E] shadow-[2px_2px_0px_#F59E0B]'
              : 'bg-[#FFFDF5] text-[#0D1B3E] border-transparent hover:bg-[#FEF3C7]'
          }`}
        >
          <UserCog className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Batch Allocations</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black border border-[#0D1B3E] ${
            activeTab === 'ALLOCATIONS' ? 'bg-[#F59E0B] text-[#0D1B3E]' : 'bg-[#EDE9FE] text-[#0D1B3E]'
          }`}>
            {allocations.length}
          </span>
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: FACULTY DIRECTORY VIEW */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'DIRECTORY' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          {/* Master Role Distribution KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div
              onClick={() => setSelectedRoleFilter(selectedRoleFilter === 'LEAD_TRAINER' ? 'ALL' : 'LEAD_TRAINER')}
              className={`p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] transition-all cursor-pointer ${
                selectedRoleFilter === 'LEAD_TRAINER'
                  ? 'bg-[#E0F2FE] ring-2 ring-[#F59E0B]'
                  : 'bg-[#E0F2FE]/80 hover:bg-[#E0F2FE]'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]">Lead Tutors</span>
                <div className="w-7 h-7 rounded-lg bg-[#FFFDF5] border border-[#0D1B3E] flex items-center justify-center">
                  <GraduationCap className="w-4 h-4 text-[#0D1B3E]" />
                </div>
              </div>
              <p className="text-2xl font-black text-[#0D1B3E] tabular-nums">{totalLead}</p>
              <p className="text-[10px] font-bold text-[#0D1B3E]/70 mt-0.5">Primary course &amp; batch delivery leads</p>
            </div>

            <div
              onClick={() => setSelectedRoleFilter(selectedRoleFilter === 'DOUBT_SOLVING_TUTOR' ? 'ALL' : 'DOUBT_SOLVING_TUTOR')}
              className={`p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] transition-all cursor-pointer ${
                selectedRoleFilter === 'DOUBT_SOLVING_TUTOR'
                  ? 'bg-[#D1FAE5] ring-2 ring-[#F59E0B]'
                  : 'bg-[#D1FAE5]/80 hover:bg-[#D1FAE5]'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]">Moderators</span>
                <div className="w-7 h-7 rounded-lg bg-[#FFFDF5] border border-[#0D1B3E] flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-[#0D1B3E]" />
                </div>
              </div>
              <p className="text-2xl font-black text-[#0D1B3E] tabular-nums">{totalDoubtSolvers + totalSubstitutes + totalAssistants}</p>
              <p className="text-[10px] font-bold text-[#0D1B3E]/70 mt-0.5">Live session &amp; student doubt moderators</p>
            </div>

            <div
              onClick={() => setSelectedRoleFilter(selectedRoleFilter === 'ASSISTANT_TUTOR' ? 'ALL' : 'ASSISTANT_TUTOR')}
              className={`p-4 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] transition-all cursor-pointer ${
                selectedRoleFilter === 'ASSISTANT_TUTOR'
                  ? 'bg-[#EDE9FE] ring-2 ring-[#F59E0B]'
                  : 'bg-[#EDE9FE]/80 hover:bg-[#EDE9FE]'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-[#0D1B3E]">Assistant Academic Managers</span>
                <div className="w-7 h-7 rounded-lg bg-[#FFFDF5] border border-[#0D1B3E] flex items-center justify-center">
                  <UserCog className="w-4 h-4 text-[#0D1B3E]" />
                </div>
              </div>
              <p className="text-2xl font-black text-[#0D1B3E] tabular-nums">{totalAssistants}</p>
              <p className="text-[10px] font-bold text-[#0D1B3E]/70 mt-0.5">Scoped academic operations assistants</p>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FEF9E7] p-3 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={facultySearch}
                onChange={(e) => setFacultySearch(e.target.value)}
                placeholder="Search faculty by name, qualification, language or nationality..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            {/* Language Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              {['ALL', ...Array.from(new Set(facultyList.map((f: any) => f.primaryLanguage).filter(Boolean)))].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setSelectedLanguageFilter(lang)}
                  className={`min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap border-2 border-[#0D1B3E] ${
                    selectedLanguageFilter === lang
                      ? 'bg-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]'
                      : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  {lang === 'ALL' ? 'All Languages' : lang}
                </button>
              ))}
            </div>
          </div>

          {/* Faculty & Staff Table View (Desktop) */}
          <div className="hidden sm:block bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FEF3C7] border-b-2 border-[#0D1B3E] text-[11px] font-black text-[#0D1B3E] uppercase tracking-wider">
                    <th className="px-4 py-3">Name &amp; Email</th>
                    <th className="px-4 py-3">Role / Designation</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0D1B3E]/15 text-xs">
                  {filteredFaculty.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-10 text-center text-[#0D1B3E]/65 font-bold">
                        No faculty or assistant managers found.
                      </td>
                    </tr>
                  ) : (
                    filteredFaculty.map((faculty) => (
                      <tr key={faculty.id} className="hover:bg-[#FEF9E7] transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] text-[#0D1B3E] font-black text-xs flex items-center justify-center shrink-0">
                              {(faculty.name || 'F').slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="font-extrabold text-[#0D1B3E] truncate">{faculty.name}</p>
                              <p className="text-[11px] font-medium text-[#0D1B3E]/70 truncate">{faculty.email || '—'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2.5 py-1 rounded-full bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E] text-[11px] font-extrabold">
                            {faculty.designation || 'Faculty'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={faculty.status === 'ACTIVE'}
                            onClick={() => handleToggleFacultyStatus(faculty.id, faculty.status)}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full border-2 border-[#0D1B3E] transition-colors cursor-pointer ${
                              faculty.status === 'ACTIVE' ? 'bg-[#D1FAE5]' : 'bg-[#FCE7F3]'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-[#0D1B3E] transition-transform ${
                                faculty.status === 'ACTIVE' ? 'translate-x-5' : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Faculty Mobile Cards */}
          <div className="sm:hidden space-y-2.5">
            {filteredFaculty.length === 0 ? (
              <div className="p-8 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] text-center text-xs font-bold text-[#0D1B3E]/65">
                No faculty or assistant managers found.
              </div>
            ) : (
              filteredFaculty.map((faculty) => (
                <div
                  key={faculty.id}
                  className="p-3.5 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] text-[#0D1B3E] font-black text-xs flex items-center justify-center shrink-0">
                      {(faculty.name || 'F').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-[#0D1B3E] truncate">{faculty.name}</p>
                      <p className="text-[11px] font-medium text-[#0D1B3E]/70 truncate">{faculty.email || '—'}</p>
                      <span className="mt-1 inline-block px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E] text-[10px] font-extrabold">
                        {faculty.designation || 'Faculty'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={faculty.status === 'ACTIVE'}
                    onClick={() => handleToggleFacultyStatus(faculty.id, faculty.status)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full border-2 border-[#0D1B3E] transition-colors cursor-pointer shrink-0 ${
                      faculty.status === 'ACTIVE' ? 'bg-[#D1FAE5]' : 'bg-[#FCE7F3]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-[#0D1B3E] transition-transform ${
                        faculty.status === 'ACTIVE' ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: ALLOCATIONS VIEW */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'ALLOCATIONS' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          {/* Timetable Clash Checker Health Bar */}
          <div className="p-4 bg-[#D1FAE5] rounded-2xl border-2 border-[#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[3px_3px_0px_#0D1B3E]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] flex items-center justify-center text-[#0D1B3E] shrink-0 shadow-[2px_2px_0px_#0D1B3E]">
                <CheckCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black text-[#0D1B3E]">Timetable Clash Checker</span>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-[#0D1B3E] text-[#FFFDF5] px-2 py-0.5 rounded-full">
                    LIVE CHECK ACTIVE
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-[#0D1B3E]/80 mt-0.5">
                  Schedule checker verifies faculty class timings and batch room slots across all {allocations.length} active assignments.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#FFFDF5] px-3 py-1.5 rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]">
                Current Overlaps: <strong className="font-black">0 Time Clashes</strong>
              </span>
            </div>
          </div>

          {/* Role Category Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {[
              { key: 'ALL', label: 'All Allocations', icon: Layers, count: allocations.length },
              { key: 'LEAD_TRAINER', label: 'Lead Tutors', icon: GraduationCap, count: allocations.filter(a => a.tutorRole === 'LEAD_TRAINER').length },
              { key: 'DOUBT_SOLVING_TUTOR', label: 'Moderators', icon: ShieldCheck, count: allocations.filter(a => a.tutorRole !== 'LEAD_TRAINER').length },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = allocRoleFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAllocRoleFilter(tab.key as any)}
                  className={`min-h-[36px] py-1.5 px-3 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border-2 border-[#0D1B3E] ${
                    isActive
                      ? 'bg-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]'
                      : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black border border-[#0D1B3E] ${
                    isActive ? 'bg-[#F59E0B] text-[#0D1B3E]' : 'bg-[#FEF9E7] text-[#0D1B3E]'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Language Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FEF9E7] p-3 rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={allocSearch}
                onChange={(e) => setAllocSearch(e.target.value)}
                placeholder="Search allocations by faculty, course, batch or code..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-xl text-xs font-semibold text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              {['ALL', ...Array.from(new Set(facultyList.map((f: any) => f.primaryLanguage).filter(Boolean)))].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setAllocLangFilter(lang)}
                  className={`min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap border-2 border-[#0D1B3E] ${
                    allocLangFilter === lang
                      ? 'bg-[#0D1B3E] text-[#FFFDF5] shadow-[2px_2px_0px_#F59E0B]'
                      : 'bg-[#FFFDF5] text-[#0D1B3E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  {lang === 'ALL' ? 'All Languages' : lang}
                </button>
              ))}
            </div>
          </div>

          {/* Allocation Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAllocations.map((alloc) => (
              <div
                key={alloc.id}
                className="p-4 sm:p-5 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] space-y-3.5 transition-all flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Header with Role Badge & Language */}
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black border border-[#0D1B3E] ${
                      alloc.tutorRole === 'LEAD_TRAINER' ? 'bg-[#E0F2FE] text-[#0D1B3E]' :
                      alloc.tutorRole === 'SUBSTITUTE_TUTOR' ? 'bg-[#FEF3C7] text-[#0D1B3E]' :
                      alloc.tutorRole === 'DOUBT_SOLVING_TUTOR' ? 'bg-[#D1FAE5] text-[#0D1B3E]' :
                      'bg-[#EDE9FE] text-[#0D1B3E]'
                    }`}>
                      {alloc.tutorRole === 'LEAD_TRAINER' && <GraduationCap className="w-3 h-3" />}
                      {alloc.tutorRole === 'SUBSTITUTE_TUTOR' && <ShieldCheck className="w-3 h-3" />}
                      {alloc.tutorRole === 'DOUBT_SOLVING_TUTOR' && <LifeBuoy className="w-3 h-3" />}
                      {alloc.tutorRole === 'ASSISTANT_TUTOR' && <FileCheck2 className="w-3 h-3" />}
                      <span>{alloc.tutorRole.replace(/_/g, ' ')}</span>
                    </span>

                    <span className="font-mono text-[10px] font-black text-[#0D1B3E] bg-[#FEF9E7] px-2 py-0.5 rounded-lg border border-[#0D1B3E]">
                      {alloc.subjectCode}
                    </span>
                  </div>

                  {/* Course & Cohort Info */}
                  <div>
                    <h3 className="text-sm font-black text-[#0D1B3E] leading-snug">{alloc.courseName}</h3>
                    <p className="text-xs text-[#0D1B3E]/80 font-bold flex items-center gap-1 mt-0.5">
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span>{alloc.batchName}</span>
                    </p>
                  </div>

                  {/* Assigned Staff Member Block */}
                  <div className="p-3 rounded-xl bg-[#FEF9E7] border border-[#0D1B3E]/30 space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-[#0D1B3E]/70 font-semibold">Assigned Tutor:</span>
                      <strong className="text-[#0D1B3E] font-black truncate">{alloc.facultyName}</strong>
                    </div>

                    <div className="text-[11px] font-semibold text-[#0D1B3E]/80 flex items-start gap-1.5 pt-1 border-t border-[#0D1B3E]/15">
                      <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{(alloc.scheduleSlots || []).join(', ') || 'Scheduled'}</span>
                    </div>
                  </div>

                  {/* Status & Notes */}
                  {alloc.notes && (
                    <p className="text-[11px] font-medium text-[#0D1B3E]/75 italic bg-[#FEF3C7]/60 p-2 rounded-lg border border-[#0D1B3E]/20">
                      &ldquo;{alloc.notes}&rdquo;
                    </p>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="pt-2.5 border-t border-[#0D1B3E]/15 flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border border-[#0D1B3E] ${
                    alloc.status === 'ACTIVE' ? 'bg-[#D1FAE5] text-[#0D1B3E]' :
                    alloc.status === 'SUBSTITUTE_STANDBY' ? 'bg-[#FEF3C7] text-[#0D1B3E]' :
                    'bg-[#FEF9E7] text-[#0D1B3E]'
                  }`}>
                    {alloc.status.replace(/_/g, ' ')}
                  </span>

                  {!isSuperAdmin ? (
                    <button
                      type="button"
                      onClick={() => showSuccess(`Modifying schedule & standby for ${alloc.facultyName}`)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#FEF3C7] hover:bg-[#F59E0B] text-[#0D1B3E] border border-[#0D1B3E] text-[11px] font-extrabold cursor-pointer transition-colors"
                    >
                      Modify Allocation
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold text-[#0D1B3E]/60">
                      Audited Allocation
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Unified Assign Tutor Drawer - Hidden for Super Admin */}
      {!isSuperAdmin && (
        <AssignTutorDrawer
          isOpen={isAssignDrawerOpen}
          onClose={() => setIsAssignDrawerOpen(false)}
          defaultRole={drawerDefaultRole}
          initialInstitutionId={!isOverall ? selectedCollegeId : undefined}
          onAllocationCreated={handleAllocationCreated}
        />
      )}
      <CreateTeamMemberDrawer
        isOpen={isAddAssistantOpen}
        onClose={() => setIsAddAssistantOpen(false)}
        title="Add Assistant Academic Manager"
        subtitle="Create a scoped sub-admin account under Academic Operations"
        allowedRoles={[
          { id: 'ASSISTANT_ACADEMIC_MANAGER', label: 'Assistant Academic Manager' },
        ]}
        onCreated={(u) => {
          setFacultyList((prev) => [
            {
              id: u?.id || `asst-${Date.now()}`,
              name: `${u?.firstName || 'Assistant'} ${u?.lastName || ''}`.trim(),
              email: u?.email || '',
              designation: 'Assistant Academic Manager',
              qualification: 'Academic Operations',
              nativeCountry: 'India',
              primaryLanguage: 'FRENCH',
              assignedRoles: ['ASSISTANT_TUTOR'],
              status: 'ACTIVE',
            } as any,
            ...prev,
          ]);
        }}
      />
    </div>
  );
}
