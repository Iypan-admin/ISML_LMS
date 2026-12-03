'use client';

import React, { useState, useEffect } from 'react';
import { Video, Calendar, Clock, AlertCircle } from 'lucide-react';

interface WardBatch {
  studentId: string;
  studentName: string;
  rollNo: string;
  courseName: string;
  batchId: string;
  batchName: string;
}

export default function ParentLiveClassesPage() {
  const [wards, setWards] = useState<WardBatch[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [sessions, setSessions] = useState<any[]>([]);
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
        const [parentsRes, studentsRes, ttRes] = await Promise.all([
          fetch('/api/portals/parents', { cache: 'no-store' }),
          fetch('/api/portals/students', { cache: 'no-store' }),
          fetch('/api/portals/timetable', { cache: 'no-store' }),
        ]);

        const parentsJson = parentsRes.ok ? await parentsRes.json() : { data: [] };
        const studentsJson = studentsRes.ok ? await studentsRes.json() : { data: [] };
        const ttJson = ttRes.ok ? await ttRes.json() : { data: [] };

        const myLinks = (parentsJson.data || []).filter((l: any) => {
          if (pId && l.parent?.id === pId) return true;
          if (pEmail && l.parent?.email?.toLowerCase() === pEmail.toLowerCase()) return true;
          return false;
        });

        const allStudents: any[] = studentsJson.data || [];
        const mapped: WardBatch[] = myLinks.map((l: any) => {
          const st = allStudents.find((s: any) => s.id === l.student?.id) || {};
          return {
            studentId: l.student?.id || st.id || '',
            studentName: st.name || l.student?.fullName || 'Student',
            rollNo: st.studentId || l.student?.rollNo || '—',
            courseName: st.courseName || st.programName || 'Unassigned',
            batchId: st.batchId || '',
            batchName: st.batchName || 'Unassigned',
          };
        });

        setWards(mapped);
        if (mapped.length > 0) setSelectedId(mapped[0].studentId);
        setSessions(ttJson.data || []);
      } catch (e) {
        console.error('Error loading parent live classes:', e);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, []);

  const active = wards.find((w) => w.studentId === selectedId) || wards[0];

  const wardSessions = React.useMemo(() => {
    if (!active || (!active.batchId && (!active.batchName || active.batchName === 'Unassigned'))) {
      return [];
    }
    return sessions.filter((s: any) => {
      if (active.batchId && s.batchId === active.batchId) return true;
      if (active.batchName && active.batchName !== 'Unassigned' && s.batchName === active.batchName) return true;
      return false;
    });
  }, [active, sessions]);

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
            <Video className="w-6 h-6 text-blue-600" />
            <span>Live Classes & Timetable</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {active ? `${active.studentName} (${active.rollNo}) • ${active.batchName}` : 'Scheduled live sessions'}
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
          <p className="text-xs text-slate-500">No live class timetable available for this guardian account.</p>
        </div>
      ) : wardSessions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-3 shadow-xs">
          <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-slate-800">No Live Classes Scheduled</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {active.batchName === 'Unassigned'
              ? `${active.studentName} is not yet assigned to a batch.`
              : `No live sessions are currently scheduled for ${active.batchName}.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {wardSessions.map((s: any, idx: number) => (
            <div key={s.id || idx} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                  {s.batchName || active.batchName}
                </span>
                <span className="text-[11px] font-bold text-slate-500">{s.status || 'SCHEDULED'}</span>
              </div>
              <h3 className="text-sm font-black text-slate-900">{s.title || s.topic || 'Live Session'}</h3>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>{s.time || s.scheduledTime || 'Scheduled'}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
