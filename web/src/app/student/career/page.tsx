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
      <div className="w-full min-h-screen bg-[#FFFBEB] dark:bg-[#0B1221] text-[#0D1B3E] dark:text-slate-100 px-3 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6 overflow-x-hidden">
        {toast && (
          <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 bg-[#0D1B3E] dark:bg-[#131C31] text-[#FFFBEB] dark:text-slate-100 px-4 py-3 rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[4px_4px_0px_#F59E0B] flex items-center gap-2 text-xs sm:text-sm font-bold max-w-[calc(100vw-2rem)]">
            <CheckCircle2 className="w-4 h-4 text-[#D1FAE5] shrink-0" />
            <span className="truncate">{toast}</span>
          </div>
        )}

        {/* Header */}
        <div className="bg-[#FEF9E7] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] text-[11px] sm:text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
              <span>AiYpan Career &amp; Placement Hub (100% Free)</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#0D1B3E] dark:text-slate-100">
              Career Portal &amp; Job Explorer
            </h1>
            <p className="text-xs sm:text-sm font-medium text-[#0D1B3E]/80 dark:text-slate-300 mt-1">
              Free upskill webinars, live global job search, and AI-powered resume review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => setActiveTab('jobs')}
              className={`px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap border-2 border-[#0D1B3E] dark:border-[#334155] transition ${
                activeTab === 'jobs'
                  ? 'bg-[#F59E0B] text-[#0D1B3E] dark:text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]'
                  : 'bg-[#FFFDF5] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#334155]'
              }`}
            >
              Job Search ({jobs.length})
            </button>
            <button
              onClick={() => setActiveTab('webinars')}
              className={`px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap border-2 border-[#0D1B3E] dark:border-[#334155] transition ${
                activeTab === 'webinars'
                  ? 'bg-[#F59E0B] text-[#0D1B3E] dark:text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]'
                  : 'bg-[#FFFDF5] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#334155]'
              }`}
            >
              Free Webinars ({webinars.length})
            </button>
            <button
              onClick={() => setActiveTab('resume')}
              className={`px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap border-2 border-[#0D1B3E] dark:border-[#334155] transition ${
                activeTab === 'resume'
                  ? 'bg-[#F59E0B] text-[#0D1B3E] dark:text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617]'
                  : 'bg-[#FFFDF5] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#FEF3C7] dark:hover:bg-[#334155]'
              }`}
            >
              Resume &amp; Applied ({applications.length})
            </button>
          </div>
        </div>

        {/* KPI Summary Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-[#E0F2FE] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#0D1B3E]/75 dark:text-slate-300">Live Job Openings</p>
              <p className="text-xl font-black text-[#0D1B3E] dark:text-slate-100">{jobs.length}</p>
            </div>
          </div>
          <div className="bg-[#D1FAE5] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 flex items-center justify-center shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#0D1B3E]/75 dark:text-slate-300">Free Upskill Webinars</p>
              <p className="text-xl font-black text-[#0D1B3E] dark:text-slate-100">{webinars.length}</p>
            </div>
          </div>
          <div className="bg-[#EDE9FE] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-3.5 sm:p-4 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#FFFDF5] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#0D1B3E]/75 dark:text-slate-300">My Applications</p>
              <p className="text-xl font-black text-[#0D1B3E] dark:text-slate-100">{applications.length}</p>
            </div>
          </div>
        </div>

        {/* TAB 1: JOB SEARCH */}
        {activeTab === 'jobs' && (
          <div className="space-y-4">
            {!resume ? (
              <div className="bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-6 sm:p-10 text-center space-y-3 shadow-[4px_4px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617]">
                <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] flex items-center justify-center mx-auto">
                  <Upload className="w-6 h-6 text-[#0D1B3E] dark:text-slate-100" />
                </div>
                <h3 className="text-base font-black text-[#0D1B3E] dark:text-slate-100">Upload Your Resume (Free) to Unlock Job Search</h3>
                <p className="text-xs font-medium text-[#0D1B3E]/75 dark:text-slate-300 max-w-md mx-auto">
                  Upload your PDF/DOCX resume first to get AI ATS feedback and unlock live global &amp; language job openings.
                </p>
                <button
                  onClick={() => setActiveTab('resume')}
                  className="px-4 py-2.5 bg-[#F59E0B] text-[#0D1B3E] dark:text-[#0D1B3E] text-xs font-extrabold rounded-xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] hover:bg-[#FEF3C7] transition"
                >
                  Upload Resume Now (Free)
                </button>
              </div>
            ) : (
              <>
            <div className="bg-[#FFFDF5] dark:bg-[#131C31] p-3 sm:p-4 rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col sm:flex-row gap-2.5 sm:gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#0D1B3E]/60 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchJobs(searchQuery, categoryFilter)}
                  placeholder="Search jobs (e.g., Translator, French, Remote, Software, Support)..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FFFBEB] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/50 dark:placeholder:text-slate-400 border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  fetchJobs(searchQuery, e.target.value);
                }}
                className="px-3.5 py-2.5 text-sm border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl bg-[#FFFBEB] dark:bg-[#1E293B] font-bold text-[#0D1B3E] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              >
                <option value="ALL">All Categories</option>
                <option value="Remote">Remote</option>
                <option value="Software">Software / Tech</option>
                <option value="Customer">Customer Support</option>
                <option value="Marketing">Marketing / Content</option>
              </select>
              <button
                onClick={() => fetchJobs(searchQuery, categoryFilter)}
                className="px-4 py-2.5 bg-[#F59E0B] text-[#0D1B3E] text-xs sm:text-sm font-extrabold rounded-xl border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] hover:bg-[#FEF3C7] transition shrink-0"
              >
                Search Jobs
              </button>
            </div>

            {loadingJobs ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-2 flex-1">
                        <div className="h-5 w-3/4 rounded-lg bg-[#0D1B3E]/10" />
                        <div className="h-3.5 w-1/2 rounded-md bg-[#FEF3C7]" />
                      </div>
                      <div className="h-5 w-16 rounded-full bg-[#E0F2FE] shrink-0" />
                    </div>
                    <div className="flex gap-3 pt-1">
                      <div className="h-3.5 w-24 rounded bg-[#FEF9E7]" />
                      <div className="h-3.5 w-20 rounded bg-[#FEF3C7] blur-[1px]" />
                    </div>
                    <div className="h-9 w-full rounded-xl bg-[#FEF3C7]" />
                  </div>
                ))}
              </div>
            ) : jobs.length === 0 ? (
              <div className="bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-10 sm:p-12 text-center text-[#0D1B3E] dark:text-slate-100">
                <Briefcase className="w-8 h-8 mx-auto mb-2 text-[#0D1B3E]/40 dark:text-slate-400" />
                <p className="text-sm font-bold">No jobs matched your search. Try another keyword.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {jobs.map((job) => {
                  const isApplied = appliedIds.has(job.id);
                  return (
                    <div
                      key={job.id}
                      className="bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] hover:bg-[#FEF9E7] dark:hover:bg-[#1E293B] transition flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-base font-black text-[#0D1B3E] dark:text-slate-100">{job.title}</h3>
                            <p className="text-xs font-bold text-[#0D1B3E]/80 dark:text-slate-300 mt-0.5">{job.company}</p>
                          </div>
                          <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[#1E293B] border border-[#0D1B3E] dark:border-[#334155] text-[#0D1B3E] dark:text-slate-100 shrink-0">
                            {job.source}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 mt-3 text-xs font-semibold text-[#0D1B3E]/75 dark:text-slate-300">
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
                              <span key={i} className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#EDE9FE] border border-[#0D1B3E]/30 text-[#0D1B3E]">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pt-3 border-t-2 border-[#0D1B3E]/15 dark:border-[#334155]">
                        <button
                          onClick={() => handleApplyJob(job)}
                          disabled={isApplied}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] dark:border-[#334155] transition ${
                            isApplied
                              ? 'bg-[#D1FAE5] text-[#0D1B3E] cursor-default'
                              : 'bg-[#F59E0B] text-[#0D1B3E] dark:text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] dark:shadow-[2px_2px_0px_#020617] hover:bg-[#FEF3C7]'
                          }`}
                        >
                          {isApplied ? '✓ Applied' : '1-Click Apply'}
                        </button>
                        {job.url && (
                          <a
                            href={job.url}
                            target="_blank"
                            rel="noreferrer"
                            className="py-2 px-3 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] dark:border-[#334155] bg-[#FFFBEB] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 hover:bg-[#E0F2FE] dark:hover:bg-[#334155] inline-flex items-center gap-1 shrink-0"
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
                <div key={w.id} className="bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-5 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border border-[#0D1B3E] ${
                          w.status === 'UPCOMING' ? 'bg-[#D1FAE5] text-[#0D1B3E]' : 'bg-[#EDE9FE] text-[#0D1B3E]'
                        }`}
                      >
                        {w.status === 'UPCOMING' ? 'FREE LIVE WEBINAR' : 'FREE RECORDING'}
                      </span>
                      <span className="text-xs font-bold text-[#0D1B3E]/70 dark:text-slate-300">{w.duration}</span>
                    </div>
                    <h3 className="text-sm font-black text-[#0D1B3E] dark:text-slate-100 leading-snug">{w.title}</h3>
                    <p className="text-xs font-semibold text-[#0D1B3E]/75 dark:text-slate-300 mt-1.5">By {w.speaker}</p>
                    <p className="text-xs font-medium text-[#0D1B3E]/65 dark:text-slate-400 mt-1">
                      {new Date(w.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {w.tags.map((t: string, i: number) => (
                        <span key={i} className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#FEF3C7] border border-[#0D1B3E]/25 text-[#0D1B3E]">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                  {isExpired ? (
                    <button
                      disabled
                      className="w-full py-2.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E]/40 inline-flex items-center justify-center gap-1.5 bg-[#FEF9E7] text-[#0D1B3E]/50 cursor-not-allowed"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Webinar Ended
                    </button>
                  ) : isReg && isTimeWindow ? (
                    hasLiveTutor ? (
                      <a
                        href="/live-classes"
                        className="w-full py-2.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] inline-flex items-center justify-center gap-1.5 bg-[#FCE7F3] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] animate-pulse transition"
                      >
                        <Video className="w-3.5 h-3.5" />
                        🔴 Join Live Webinar Now
                      </a>
                    ) : (
                      <button
                        disabled
                        className="w-full py-2.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] inline-flex items-center justify-center gap-1.5 bg-[#FEF3C7] text-[#0D1B3E] cursor-not-allowed"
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
                      className={`w-full py-2.5 rounded-xl text-xs font-extrabold border-2 border-[#0D1B3E] inline-flex items-center justify-center gap-1.5 transition ${
                        isReg
                          ? 'bg-[#D1FAE5] text-[#0D1B3E]'
                          : 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] hover:bg-[#FEF3C7]'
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
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
            <div className="lg:col-span-5 bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-4">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#F59E0B] shrink-0" />
                <h2 className="text-base font-black text-[#0D1B3E] dark:text-slate-100">Free Resume Upload &amp; AI Review</h2>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 mb-1">Target Job Role</label>
                  <input
                    type="text"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FFFBEB] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100 mb-1">Quick Profile Summary (for AI ATS Tip)</label>
                  <textarea
                    rows={3}
                    value={summaryText}
                    onChange={(e) => setSummaryText(e.target.value)}
                    placeholder="e.g., B.A. French graduate, DELF A2 certified, looking for translator or international support roles..."
                    className="w-full px-3 py-2 text-sm bg-[#FFFBEB] dark:bg-[#1E293B] text-[#0D1B3E] dark:text-slate-100 placeholder:text-[#0D1B3E]/50 dark:placeholder:text-slate-400 border-2 border-[#0D1B3E] dark:border-[#334155] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                  />
                </div>
                <label className="block bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-dashed border-[#0D1B3E] dark:border-[#334155] rounded-2xl p-5 sm:p-6 text-center cursor-pointer hover:bg-[#FEF3C7] dark:hover:bg-[#334155] transition">
                  <Upload className="w-6 h-6 text-[#F59E0B] mx-auto mb-2" />
                  <p className="text-xs font-extrabold text-[#0D1B3E] dark:text-slate-100">
                    {uploading ? 'Uploading & Analyzing...' : 'Click to Upload Resume (PDF / DOCX — Free)'}
                  </p>
                  <input type="file" accept=".pdf,.doc,.docx" onChange={handleResumeUpload} className="hidden" />
                </label>
              </div>

              {resume && (
                <div className="p-4 rounded-xl bg-[#D1FAE5] border-2 border-[#0D1B3E] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#0D1B3E] truncate">✓ {resume.fileName}</span>
                    {resume.fileDataUrl ? (
                      <a
                        href={resume.fileDataUrl}
                        download={resume.fileName}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-extrabold text-[#0D1B3E] bg-[#FFFDF5] px-2.5 py-1 rounded-lg border-2 border-[#0D1B3E] hover:bg-[#FEF3C7] shrink-0"
                      >
                        View / Download
                      </a>
                    ) : (
                      <span className="text-[10px] font-bold text-[#0D1B3E]">Saved</span>
                    )}
                  </div>
                  <div className="text-xs text-[#0D1B3E] bg-[#FFFDF5] p-3 rounded-lg border border-[#0D1B3E]/30">
                    <span className="font-extrabold inline-flex items-center gap-1 mb-1">
                      <Award className="w-3.5 h-3.5 text-[#F59E0B]" /> AI ATS Feedback:
                    </span>
                    <p>{resume.aiReview}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-[#FFFDF5] dark:bg-[#131C31] rounded-2xl border-2 border-[#0D1B3E] dark:border-[#334155] p-4 sm:p-6 shadow-[3px_3px_0px_#0D1B3E] dark:shadow-[3px_3px_0px_#020617] space-y-4">
              <h2 className="text-base font-black text-[#0D1B3E] dark:text-slate-100">My Job Applications ({applications.length})</h2>
              {applications.length === 0 ? (
                <p className="text-sm font-semibold text-[#0D1B3E]/70 dark:text-slate-300 py-8 text-center">
                  No applications yet. Go to Job Search and click 1-Click Apply!
                </p>
              ) : (
                <div className="space-y-3">
                  {applications.map((app) => (
                    <div key={app.id} className="p-3.5 sm:p-4 rounded-xl bg-[#FEF9E7] dark:bg-[#1E293B] border-2 border-[#0D1B3E] dark:border-[#334155] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-[#0D1B3E] dark:text-slate-100 truncate">{app.title}</h4>
                        <p className="text-xs font-semibold text-[#0D1B3E]/75 dark:text-slate-300 truncate">{app.company} • {app.source}</p>
                      </div>
                      <span className="text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-[#E0F2FE] border border-[#0D1B3E] text-[#0D1B3E] shrink-0">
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
