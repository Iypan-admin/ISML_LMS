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
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden bg-[#FFFBEB] text-[#0D1B3E] rounded-2xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] space-y-5 font-sans">
      {toast && (
        <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 bg-[#0D1B3E] text-[#FFFBEB] px-4 py-3 rounded-xl border-2 border-[#F59E0B] shadow-[4px_4px_0px_#0D1B3E] flex items-center gap-2 text-xs sm:text-sm font-bold">
          <CheckCircle2 className="w-4 h-4 text-[#D1FAE5] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <Briefcase className="w-5 h-5 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-black tracking-tight text-[#0D1B3E]">
              Career &amp; Upskill Webinars Manager
            </h1>
            <p className="text-xs sm:text-sm text-[#0D1B3E]/75 font-medium mt-0.5">
              Publish course-aligned free webinars, inspect student resumes, and track placement applications.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('webinars')}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap border-2 border-[#0D1B3E] transition-all cursor-pointer ${
              activeTab === 'webinars'
                ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E]'
            }`}
          >
            Webinars ({webinars.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('resumes')}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap border-2 border-[#0D1B3E] transition-all cursor-pointer ${
              activeTab === 'resumes'
                ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E]'
            }`}
          >
            Student Resumes ({resumes.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('applications')}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap border-2 border-[#0D1B3E] transition-all cursor-pointer ${
              activeTab === 'applications'
                ? 'bg-[#0D1B3E] text-[#FFFBEB] shadow-[2px_2px_0px_#F59E0B]'
                : 'bg-[#FEF9E7] text-[#0D1B3E] hover:bg-[#FEF3C7] shadow-[2px_2px_0px_#0D1B3E]'
            }`}
          >
            Applications ({applications.length})
          </button>
        </div>
      </section>

      {/* TAB 1: CREATE & MANAGE WEBINARS */}
      {activeTab === 'webinars' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateWebinar}
            className="lg:col-span-5 bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 pb-2 border-b-2 border-[#0D1B3E]/10">
              <span className="w-7 h-7 rounded-lg bg-[#FEF3C7] border border-[#0D1B3E] flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4 text-[#0D1B3E]" />
              </span>
              <h2 className="text-sm sm:text-base font-black text-[#0D1B3E]">
                Create Free Career Webinar
              </h2>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1">
                Webinar Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., DELF A1 Career & Translation Opportunities"
                className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] placeholder:text-[#0D1B3E]/45 outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1">
                  Course / Track
                </label>
                <select
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm font-semibold border-2 border-[#0D1B3E] rounded-xl bg-[#FEF9E7] text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B]"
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
                <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1">Mode</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as any)}
                  className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm font-semibold border-2 border-[#0D1B3E] rounded-xl bg-[#FEF9E7] text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B]"
                >
                  <option value="LIVE_FREE">Live Free Webinar</option>
                  <option value="RECORDED_FREE">Recorded Free VOD</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1">Speaker</label>
                <input
                  type="text"
                  value={speaker}
                  onChange={(e) => setSpeaker(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1">Duration</label>
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1">
                Schedule Date &amp; Time
              </label>
              <input
                type="datetime-local"
                min={new Date().toISOString().slice(0, 16)}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm font-semibold bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl text-[#0D1B3E] outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            {mode === 'RECORDED_FREE' && (
              <div>
                <label className="block text-xs font-extrabold text-[#0D1B3E] mb-1">
                  Upload Recorded Video (MP4 / WebM)
                </label>
                <label className="block border-2 border-dashed border-[#0D1B3E] bg-[#E0F2FE]/60 rounded-xl p-3 text-center cursor-pointer hover:bg-[#E0F2FE] transition">
                  <span className="text-xs font-extrabold text-[#0D1B3E]">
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
              className="w-full min-h-[42px] py-2 bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] text-xs sm:text-sm font-black rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Publishing...' : 'Publish Webinar'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {webinars.length === 0 ? (
              <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-8 text-center shadow-[3px_3px_0px_#0D1B3E] space-y-2">
                <Video className="w-8 h-8 text-[#0D1B3E] mx-auto" />
                <p className="text-sm font-black text-[#0D1B3E]">No career webinars published yet</p>
                <p className="text-xs font-medium text-[#0D1B3E]/70">
                  Use the form to publish a live or recorded career webinar.
                </p>
              </div>
            ) : (
              webinars.map((w) => (
                <article
                  key={w.id}
                  className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 shadow-[3px_3px_0px_#0D1B3E] flex items-start justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border border-[#0D1B3E] ${
                          w.status === 'UPCOMING'
                            ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                            : 'bg-[#EDE9FE] text-[#0D1B3E]'
                        }`}
                      >
                        {w.status === 'UPCOMING' ? 'LIVE FREE' : 'RECORDED VOD'}
                      </span>
                      <span className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#E0F2FE] px-2 py-0.5 rounded-md border border-[#0D1B3E]/40 inline-flex items-center gap-1">
                        <BookOpen className="w-3 h-3" /> {w.courseName || 'All Courses'}
                      </span>
                    </div>
                    <h3 className="text-sm font-black text-[#0D1B3E] break-words">{w.title}</h3>
                    <p className="text-xs font-semibold text-[#0D1B3E]/75">Speaker: {w.speaker}</p>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#0D1B3E]/70 pt-0.5">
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
                    type="button"
                    onClick={() => handleDeleteWebinar(w.id)}
                    className="min-h-[36px] min-w-[36px] p-2 text-[#0D1B3E] bg-[#FCE7F3] hover:bg-[#FBCFE8] border-2 border-[#0D1B3E] rounded-xl shadow-[2px_2px_0px_#0D1B3E] transition-all shrink-0 cursor-pointer flex items-center justify-center"
                    title="Delete Webinar"
                    aria-label="Delete Webinar"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STUDENT RESUMES */}
      {activeTab === 'resumes' && (
        <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E]">
          <h2 className="text-sm sm:text-base font-black text-[#0D1B3E] mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#0D1B3E]" />
            <span>Uploaded Student Resumes ({resumes.length})</span>
          </h2>
          {resumes.length === 0 ? (
            <p className="text-xs sm:text-sm font-medium text-[#0D1B3E]/65 py-8 text-center bg-[#FEF9E7] rounded-xl border border-dashed border-[#0D1B3E]/25">
              No student resumes uploaded yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {resumes.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-black text-[#0D1B3E] truncate">{r.fileName}</h4>
                      <p className="text-xs font-semibold text-[#0D1B3E]/75">
                        {r.studentName || 'Student'} • Target: {r.targetRole}
                      </p>
                    </div>
                    {r.fileDataUrl && (
                      <a
                        href={r.fileDataUrl}
                        download={r.fileName}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold inline-flex items-center justify-center gap-1 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>View / Download</span>
                      </a>
                    )}
                  </div>
                  <p className="text-xs font-medium text-[#0D1B3E]/85 bg-[#FFFDF5] border border-[#0D1B3E]/20 p-2.5 rounded-lg">
                    {r.aiReview}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: APPLICATIONS */}
      {activeTab === 'applications' && (
        <section className="bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E]">
          <h2 className="text-sm sm:text-base font-black text-[#0D1B3E] mb-4 flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-[#0D1B3E]" />
            <span>Student Job Applications ({applications.length})</span>
          </h2>
          {applications.length === 0 ? (
            <p className="text-xs sm:text-sm font-medium text-[#0D1B3E]/65 py-8 text-center bg-[#FEF9E7] rounded-xl border border-dashed border-[#0D1B3E]/25">
              No job applications recorded yet.
            </p>
          ) : (
            <div className="space-y-3">
              {applications.map((app) => (
                <div
                  key={app.id}
                  className="p-3.5 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <h4 className="text-sm font-black text-[#0D1B3E] truncate">{app.title}</h4>
                    <p className="text-xs font-semibold text-[#0D1B3E]/75">
                      {app.company} • {app.source} • {new Date(app.appliedAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-[#E0F2FE] text-[#0D1B3E] border border-[#0D1B3E]">
                      {app.status}
                    </span>
                    {app.url && (
                      <a
                        href={app.url}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-[#FFFDF5] border-2 border-[#0D1B3E] text-[#0D1B3E] hover:bg-[#FEF3C7] flex items-center justify-center"
                        aria-label="Open application link"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
