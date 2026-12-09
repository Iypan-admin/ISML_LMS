'use client';

import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Search,
  Upload,
  Video,
  CheckCircle2,
  ExternalLink,
  Sparkles,
  MapPin,
  Clock,
  FileText,
  Award,
  Loader2,
} from 'lucide-react';

interface JobItem {
  id: string;
  title: string;
  company: string;
  location: string;
  type: string;
  salary: string;
  category: string;
  url: string;
  source: string;
  postedAt: string;
  tags: string[];
}

interface WebinarItem {
  id: string;
  title: string;
  speaker: string;
  date: string;
  duration: string;
  mode: string;
  status: string;
  tags: string[];
}

export default function StudentCareerPortalPage() {
  const [activeTab, setActiveTab] = useState<'jobs' | 'webinars' | 'resume'>('jobs');
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [webinars, setWebinars] = useState<WebinarItem[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [resume, setResume] = useState<any>(null);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [uploading, setUploading] = useState(false);
  const [targetRole, setTargetRole] = useState('Language Specialist / Translator');
  const [summaryText, setSummaryText] = useState('');
  const [registeredWebinars, setRegisteredWebinars] = useState<Record<string, boolean>>({});
  const [hasLiveTutor, setHasLiveTutor] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const fetchJobs = async (q = searchQuery, cat = categoryFilter) => {
    setLoadingJobs(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (cat !== 'ALL') params.set('category', cat);
      const res = await fetch(`/api/portals/career/jobs?${params.toString()}`);
      const json = await res.json();
      if (json?.data) setJobs(json.data);
    } catch {
    } finally {
      setLoadingJobs(false);
    }
  };

  useEffect(() => {
    fetchJobs('', 'ALL');
    fetch('/api/portals/career/webinars')
      .then((r) => r.json())
      .then((j) => j?.data && setWebinars(j.data))
      .catch(() => {});
    fetch('/api/portals/career/resume')
      .then((r) => r.json())
      .then((j) => j?.data && setResume(j.data))
      .catch(() => {});
    fetch('/api/portals/career/applications')
      .then((r) => r.json())
      .then((j) => j?.data && setApplications(j.data))
      .catch(() => {});
    fetch('/api/live-classes')
      .then((r) => r.json())
      .then((j) => {
        const list = Array.isArray(j?.data) ? j.data : Array.isArray(j) ? j : [];
        setHasLiveTutor(list.some((c: any) => String(c.status).toUpperCase() === 'LIVE'));
      })
      .catch(() => {});
  }, []);

  const handleApplyJob = async (job: JobItem) => {
    try {
      const res = await fetch('/api/portals/career/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: job.id,
          title: job.title,
          company: job.company,
          source: job.source,
          url: job.url,
        }),
      });
      const json = await res.json();
      if (json?.data) {
        setApplications((prev) => [json.data, ...prev]);
        showToast(`Applied to ${job.title} at ${job.company}!`);
      }
    } catch {
      showToast('Failed to record application.');
    }
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fileDataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/portals/career/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          fileSize: file.size,
          fileDataUrl,
          targetRole,
          summaryText: summaryText || `Student applying for ${targetRole}`,
        }),
      });
      const json = await res.json();
      if (json?.data) {
        setResume(json.data);
        showToast('Resume uploaded & AI ATS review ready!');
      }
    } catch {
      showToast('Resume upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const appliedIds = new Set(applications.map((a) => a.jobId));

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
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-bold mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>AiYpan Career & Placement Hub (100% Free)</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight">Career Portal & Job Explorer</h1>
            <p className="text-sm text-blue-100 mt-1">
              Free upskill webinars, live global job search, and AI-powered resume review.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setActiveTab('jobs')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                activeTab === 'jobs' ? 'bg-white text-blue-900 shadow-sm' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              Job Search ({jobs.length})
            </button>
            <button
              onClick={() => setActiveTab('webinars')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                activeTab === 'webinars' ? 'bg-white text-blue-900 shadow-sm' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              Free Webinars ({webinars.length})
            </button>
            <button
              onClick={() => setActiveTab('resume')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                activeTab === 'resume' ? 'bg-white text-blue-900 shadow-sm' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              Resume & Applied ({applications.length})
            </button>
          </div>
        </div>

        {/* KPI Summary Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500">Live Job Openings</p>
              <p className="text-xl font-black text-slate-900">{jobs.length}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500">Free Upskill Webinars</p>
              <p className="text-xl font-black text-slate-900">{webinars.length}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500">My Applications</p>
              <p className="text-xl font-black text-slate-900">{applications.length}</p>
            </div>
          </div>
        </div>

        {/* TAB 1: JOB SEARCH */}
        {activeTab === 'jobs' && (
          <div className="space-y-4">
            {!resume ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
                <Upload className="w-10 h-10 text-blue-600 mx-auto" />
                <h3 className="text-base font-bold text-slate-900">Upload Your Resume (Free) to Unlock Job Search</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Upload your PDF/DOCX resume first to get AI ATS feedback and unlock live global &amp; language job openings.
                </p>
                <button
                  onClick={() => setActiveTab('resume')}
                  className="px-5 py-2.5 bg-[#0052CC] text-white text-xs font-bold rounded-xl hover:bg-blue-700 transition"
                >
                  Upload Resume Now (Free)
                </button>
              </div>
            ) : (
              <>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchJobs(searchQuery, categoryFilter)}
                  placeholder="Search jobs (e.g., Translator, French, Remote, Software, Support)..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  fetchJobs(searchQuery, e.target.value);
                }}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white font-medium text-slate-700"
              >
                <option value="ALL">All Categories</option>
                <option value="Remote">Remote</option>
                <option value="Software">Software / Tech</option>
                <option value="Customer">Customer Support</option>
                <option value="Marketing">Marketing / Content</option>
              </select>
              <button
                onClick={() => fetchJobs(searchQuery, categoryFilter)}
                className="px-5 py-2.5 bg-[#0052CC] text-white text-sm font-bold rounded-xl hover:bg-blue-700 transition"
              >
                Search Jobs
              </button>
            </div>

            {loadingJobs ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600 mb-2" />
                <p className="text-sm font-medium">Fetching live job openings...</p>
              </div>
            ) : jobs.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
                <Briefcase className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-semibold">No jobs matched your search. Try another keyword.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {jobs.map((job) => {
                  const isApplied = appliedIds.has(job.id);
                  return (
                    <div
                      key={job.id}
                      className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 transition flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-slate-900">{job.title}</h3>
                            <p className="text-xs font-semibold text-blue-700 mt-0.5">{job.company}</p>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                            {job.source}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" /> {job.location}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> {job.type}
                          </span>
                        </div>
                        {job.tags?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-3">
                            {job.tags.slice(0, 4).map((t, i) => (
                              <span key={i} className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                        <button
                          onClick={() => handleApplyJob(job)}
                          disabled={isApplied}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition ${
                            isApplied
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                              : 'bg-[#0052CC] text-white hover:bg-blue-700'
                          }`}
                        >
                          {isApplied ? '✓ Applied' : '1-Click Apply'}
                        </button>
                        {job.url && (
                          <a
                            href={job.url}
                            target="_blank"
                            rel="noreferrer"
                            className="py-2 px-3 rounded-xl text-xs font-bold border border-slate-200 text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            View <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
              </>
            )}
          </div>
        )}

        {/* TAB 2: FREE UPSKILLS & WEBINARS */}
        {activeTab === 'webinars' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {webinars.map((w: any) => {
              const isReg = registeredWebinars[w.id];
              const startMs = new Date(w.date).getTime();
              const durMatch = String(w.duration || '60').match(/\d+/);
              const durMins = durMatch ? parseInt(durMatch[0], 10) : 60;
              const endMs = startMs + durMins * 60 * 1000;
              const now = Date.now();
              const isExpired = w.status === 'UPCOMING' && !Number.isNaN(endMs) && now > endMs;
              const isTimeWindow = w.status === 'UPCOMING' && !Number.isNaN(startMs) && now >= startMs && now <= endMs;
              return (
                <div key={w.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                          w.status === 'UPCOMING' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'
                        }`}
                      >
                        {w.status === 'UPCOMING' ? 'FREE LIVE WEBINAR' : 'FREE RECORDING'}
                      </span>
                      <span className="text-xs font-semibold text-slate-400">{w.duration}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug">{w.title}</h3>
                    <p className="text-xs text-slate-500 mt-1.5">By {w.speaker}</p>
                    <p className="text-xs text-slate-400 mt-1">
                      {new Date(w.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {w.tags.map((t: string, i: number) => (
                        <span key={i} className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                  {isExpired ? (
                    <button
                      disabled
                      className="w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 bg-slate-100 text-slate-400 cursor-not-allowed"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Webinar Ended
                    </button>
                  ) : isReg && isTimeWindow ? (
                    hasLiveTutor ? (
                      <a
                        href="/live-classes"
                        className="w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 bg-rose-600 text-white hover:bg-rose-700 animate-pulse transition"
                      >
                        <Video className="w-3.5 h-3.5" />
                        🔴 Join Live Webinar Now
                      </a>
                    ) : (
                      <button
                        disabled
                        className="w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 bg-amber-50 text-amber-700 border border-amber-200 cursor-not-allowed"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        ⏳ Waiting for Tutor to Start...
                      </button>
                    )
                  ) : (
                    <button
                      onClick={() => {
                        if (w.status !== 'UPCOMING' && w.videoDataUrl) {
                          window.open(w.videoDataUrl, '_blank');
                        }
                        setRegisteredWebinars((prev) => ({ ...prev, [w.id]: true }));
                        showToast(w.status === 'UPCOMING' ? 'Registered! Live button will enable at scheduled time.' : 'Opening free recording...');
                      }}
                      className={`w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                        isReg
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-[#0052CC] text-white hover:bg-blue-700'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      {isReg
                        ? w.status === 'UPCOMING'
                          ? '✓ Registered (Live at scheduled time)'
                          : '✓ Watched Free VOD'
                        : w.status === 'UPCOMING'
                        ? 'Register Free'
                        : 'Watch Free VOD'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 3: FREE RESUME UPLOAD & APPLICATIONS */}
        {activeTab === 'resume' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                <h2 className="text-base font-bold text-slate-900">Free Resume Upload & AI Review</h2>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target Job Role</label>
                  <input
                    type="text"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Quick Profile Summary (for AI ATS Tip)</label>
                  <textarea
                    rows={3}
                    value={summaryText}
                    onChange={(e) => setSummaryText(e.target.value)}
                    placeholder="e.g., B.A. French graduate, DELF A2 certified, looking for translator or international support roles..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <label className="block border-2 border-dashed border-blue-200 rounded-2xl p-6 text-center cursor-pointer hover:bg-blue-50/50 transition">
                  <Upload className="w-6 h-6 text-blue-600 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-800">
                    {uploading ? 'Uploading & Analyzing...' : 'Click to Upload Resume (PDF / DOCX — Free)'}
                  </p>
                  <input type="file" accept=".pdf,.doc,.docx" onChange={handleResumeUpload} className="hidden" />
                </label>
              </div>

              {resume && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-900 truncate">✓ {resume.fileName}</span>
                    {resume.fileDataUrl ? (
                      <a
                        href={resume.fileDataUrl}
                        download={resume.fileName}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-bold text-blue-700 bg-white px-2.5 py-1 rounded-lg border border-blue-200 hover:bg-blue-50 shrink-0"
                      >
                        View / Download
                      </a>
                    ) : (
                      <span className="text-[10px] font-semibold text-emerald-700">Saved</span>
                    )}
                  </div>
                  <div className="text-xs text-emerald-800 bg-white/80 p-3 rounded-lg border border-emerald-100">
                    <span className="font-bold inline-flex items-center gap-1 mb-1">
                      <Award className="w-3.5 h-3.5 text-amber-500" /> AI ATS Feedback:
                    </span>
                    <p>{resume.aiReview}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">My Job Applications ({applications.length})</h2>
              {applications.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  No applications yet. Go to Job Search and click 1-Click Apply!
                </p>
              ) : (
                <div className="space-y-3">
                  {applications.map((app) => (
                    <div key={app.id} className="p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-4">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">{app.title}</h4>
                        <p className="text-xs text-slate-500">{app.company} • {app.source}</p>
                      </div>
                      <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                        {app.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
  );
}
