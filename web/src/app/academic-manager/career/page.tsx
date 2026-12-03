'use client';

import React, { useEffect, useState } from 'react';
import {
  Video,
  Plus,
  Trash2,
  FileText,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Calendar,
  Clock,
  BookOpen,
  Download,
} from 'lucide-react';

export default function AcademicManagerCareerPage() {
  const [activeTab, setActiveTab] = useState<'webinars' | 'resumes' | 'applications'>('webinars');
  const [webinars, setWebinars] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [resumes, setResumes] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Create Webinar Form
  const [title, setTitle] = useState('');
  const [speaker, setSpeaker] = useState('Prof. M. K. Sundaram');
  const [courseName, setCourseName] = useState('All Courses');
  const [date, setDate] = useState('');
  const [duration, setDuration] = useState('60 mins');
  const [mode, setMode] = useState<'LIVE_FREE' | 'RECORDED_FREE'>('LIVE_FREE');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [videoFileName, setVideoFileName] = useState('');
  const [videoDataUrl, setVideoDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = async () => {
    try {
      const [wRes, cRes, rRes, aRes] = await Promise.all([
        fetch('/api/portals/career/webinars').then((r) => r.json()),
        fetch('/api/portals/courses').then((r) => r.json()),
        fetch('/api/portals/career/resumes').then((r) => r.json()),
        fetch('/api/portals/career/applications').then((r) => r.json()),
      ]);
      if (wRes?.data) setWebinars(wRes.data);
      if (cRes?.data) setCourses(cRes.data);
      if (rRes?.data) setResumes(rRes.data);
      if (aRes?.data) setApplications(aRes.data);
    } catch {}
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateWebinar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/portals/career/webinars', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          speaker: speaker.trim() || 'AiYpan Faculty',
          courseName,
          date: date ? new Date(date).toISOString() : new Date().toISOString(),
          duration,
          mode,
          meetingUrl: meetingUrl.trim(),
          videoDataUrl,
          videoFileName,
        }),
      });
      const json = await res.json();
      if (json?.data) {
        setWebinars((prev) => [json.data, ...prev]);
        setTitle('');
        setMeetingUrl('');
        setVideoDataUrl('');
        setVideoFileName('');
        showToast('Career webinar published to Student Career Portal!');
      }
    } catch {
      showToast('Failed to create webinar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteWebinar = async (id: string) => {
    try {
      await fetch(`/api/portals/career/webinars/${id}/delete`, { method: 'POST' });
      setWebinars((prev) => prev.filter((w) => w.id !== id));
      showToast('Webinar removed.');
    } catch {}
  };

  return (
    <div className="w-full space-y-6">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-gradient-to-r from-[#0F2747] to-[#1E40AF] rounded-2xl p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight">Career & Upskill Webinars Manager</h1>
          <p className="text-sm text-blue-100 mt-1">
            Publish course-aligned free webinars, inspect student resumes, and track placement applications.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setActiveTab('webinars')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              activeTab === 'webinars' ? 'bg-white text-blue-900' : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            Webinars ({webinars.length})
          </button>
          <button
            onClick={() => setActiveTab('resumes')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              activeTab === 'resumes' ? 'bg-white text-blue-900' : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            Student Resumes ({resumes.length})
          </button>
          <button
            onClick={() => setActiveTab('applications')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              activeTab === 'applications' ? 'bg-white text-blue-900' : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            Applications ({applications.length})
          </button>
        </div>
      </div>

      {/* TAB 1: CREATE & MANAGE WEBINARS */}
      {activeTab === 'webinars' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateWebinar} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4 h-fit">
            <div className="flex items-center gap-2">
              <Plus className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">Create Free Career Webinar</h2>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Webinar Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., DELF A1 Career & Translation Opportunities"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Course / Track</label>
                <select
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="All Courses">All Courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.name || c.title || c.code}>
                      {c.name || c.title || c.code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mode</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as any)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="LIVE_FREE">Live Free Webinar</option>
                  <option value="RECORDED_FREE">Recorded Free VOD</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Speaker</label>
                <input
                  type="text"
                  value={speaker}
                  onChange={(e) => setSpeaker(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Duration</label>
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Schedule Date & Time</label>
              <input
                type="datetime-local"
                min={new Date().toISOString().slice(0, 16)}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            {mode === 'RECORDED_FREE' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Upload Recorded Video (MP4 / WebM)</label>
                <label className="block border-2 border-dashed border-blue-200 rounded-xl p-3 text-center cursor-pointer hover:bg-blue-50/50 transition">
                  <span className="text-xs font-bold text-blue-700">
                    {videoFileName ? `✓ ${videoFileName}` : 'Click to Upload Recorded Webinar Video'}
                  </span>
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setVideoFileName(f.name);
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') setVideoDataUrl(reader.result);
                      };
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-[#0052CC] text-white text-sm font-bold rounded-xl hover:bg-blue-700 transition"
            >
              {submitting ? 'Publishing...' : 'Publish Webinar'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {webinars.map((w) => (
              <div key={w.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        w.status === 'UPCOMING' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'
                      }`}
                    >
                      {w.status === 'UPCOMING' ? 'LIVE FREE' : 'RECORDED VOD'}
                    </span>
                    <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                      <BookOpen className="w-3 h-3" /> {w.courseName || 'All Courses'}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{w.title}</h3>
                  <p className="text-xs text-slate-500">Speaker: {w.speaker}</p>
                  <div className="flex items-center gap-4 text-xs text-slate-400 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(w.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {w.duration}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => handleDeleteWebinar(w.id)}
                  className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition shrink-0"
                  title="Delete Webinar"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: STUDENT RESUMES */}
      {activeTab === 'resumes' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" /> Uploaded Student Resumes ({resumes.length})
          </h2>
          {resumes.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No student resumes uploaded yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {resumes.map((r) => (
                <div key={r.id} className="p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{r.fileName}</h4>
                      <p className="text-xs text-slate-500">
                        {r.studentName || 'Student'} • Target: {r.targetRole}
                      </p>
                    </div>
                    {r.fileDataUrl && (
                      <a
                        href={r.fileDataUrl}
                        download={r.fileName}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-[#0052CC] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-blue-700 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" /> View / Download
                      </a>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg">{r.aiReview}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: APPLICATIONS */}
      {activeTab === 'applications' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-blue-600" /> Student Job Applications ({applications.length})
          </h2>
          {applications.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No job applications recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {applications.map((app) => (
                <div key={app.id} className="p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{app.title}</h4>
                    <p className="text-xs text-slate-500">
                      {app.company} • {app.source} • {new Date(app.appliedAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                      {app.status}
                    </span>
                    {app.url && (
                      <a href={app.url} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-blue-600">
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
