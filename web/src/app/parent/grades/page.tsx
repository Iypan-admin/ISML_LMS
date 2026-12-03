'use client';

import React, { useState, useEffect } from 'react';
import { Award, AlertCircle, FileText } from 'lucide-react';

interface WardGradeInfo {
  studentId: string;
  studentName: string;
  rollNo: string;
  courseName: string;
  batchName: string;
}

export default function ParentGradesPage() {
  const [wards, setWards] = useState<WardGradeInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let pId = '';
    let pEmail = '';
    try {
      const stored = localStorage.getItem('isml_user');
      if (stored) {
        const u = JSON.parse(stored);
        pId = u.id || u.userId || '';
        pEmail = u.email || '';
      }
    } catch {}

    const loadData = async () => {
      try {
        const [parentsRes, studentsRes] = await Promise.all([
          fetch('/api/portals/parents', { cache: 'no-store' }),
          fetch('/api/portals/students', { cache: 'no-store' }),
        ]);
        const parentsJson = parentsRes.ok ? await parentsRes.json() : { data: [] };
        const studentsJson = studentsRes.ok ? await studentsRes.json() : { data: [] };

        const myLinks = (parentsJson.data || []).filter((l: any) => {
          if (pId && l.parent?.id === pId) return true;
          if (pEmail && l.parent?.email?.toLowerCase() === pEmail.toLowerCase()) return true;
          return false;
        });

        const allStudents: any[] = studentsJson.data || [];
        const mapped: WardGradeInfo[] = myLinks.map((l: any) => {
          const st = allStudents.find((s: any) => s.id === l.student?.id) || {};
          return {
            studentId: l.student?.id || st.id || '',
            studentName: st.name || l.student?.fullName || 'Student',
            rollNo: st.studentId || l.student?.rollNo || '—',
            courseName: st.courseName || st.programName || 'Unassigned',
            batchName: st.batchName || 'Unassigned',
          };
        });

        setWards(mapped);
        if (mapped.length > 0) setSelectedId(mapped[0].studentId);
      } catch (e) {
        console.error('Error loading parent grades:', e);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, []);

  const active = wards.find((w) => w.studentId === selectedId) || wards[0];

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto py-10 px-4 animate-pulse space-y-4">
        <div className="h-24 bg-slate-200/70 rounded-2xl" />
        <div className="h-44 bg-slate-200/70 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto pb-12 space-y-6 font-sans text-slate-900">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#0B2447] tracking-tight flex items-center gap-2">
            <Award className="w-6 h-6 text-blue-600" />
            <span>Marks & Assessment Gradebook</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {active ? `${active.studentName} (${active.rollNo}) • ${active.courseName}` : 'Assessment records'}
          </p>
        </div>

        {wards.length > 1 && (
          <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
            {wards.map((w) => (
              <button
                key={w.studentId}
                onClick={() => setSelectedId(w.studentId)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  w.studentId === active?.studentId
                    ? 'bg-white text-[#0B2447] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {w.studentName}
              </button>
            ))}
          </div>
        )}
      </div>

      {!active ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-2 shadow-xs">
          <AlertCircle className="w-9 h-9 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-800">No Linked Student Found</p>
          <p className="text-xs text-slate-500">No assessment records available for this guardian account.</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-3 shadow-xs">
          <FileText className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-slate-800">No Assessment Records Available</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Evaluated marks, exam scores, and faculty remarks for {active.studentName} will appear here once assessments are graded.
          </p>
        </div>
      )}
    </div>
  );
}
