'use client';

import React, { useEffect, useState } from 'react';
import { X, UserPlus, Upload, Download, CheckCircle2, AlertCircle, Users, Building2, BookOpen, Layers } from 'lucide-react';
import { sanitizePhone10, isValidPhone10, isValidEmail, friendlyError } from '@/lib/validation';

interface StudentAdmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  defaultCampusType?: 'COLLEGE' | 'SCHOOL' | 'RETAIL';
}

export default function StudentAdmissionModal({
  isOpen,
  onClose,
  onSuccess,
  defaultCampusType = 'COLLEGE',
}: StudentAdmissionModalProps) {
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [campusType, setCampusType] = useState<'COLLEGE' | 'SCHOOL' | 'RETAIL'>(defaultCampusType);
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);

  // Single form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [institutionId, setInstitutionId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [parentPhone, setParentPhone] = useState('');

  // Bulk CSV state
  const [csvRows, setCsvRows] = useState<any[]>([]);
  const [csvErrors, setCsvErrors] = useState<Array<{ row: number; name: string; email: string; reason: string }>>([]);
  const [existingEmails, setExistingEmails] = useState<Set<string>>(new Set());
  const [csvFileName, setCsvFileName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    Promise.all([
      fetch('/api/portals/institutions', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      fetch('/api/portals/courses', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      fetch('/api/portals/batches', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      fetch('/api/portals/students', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
    ]).then(([instJson, courseJson, batchJson, stdJson]) => {
      const instList = Array.isArray(instJson?.data)
        ? instJson.data
        : Array.isArray(instJson)
        ? instJson
        : [];
      setInstitutions(instList);

      const courseList = Array.isArray(courseJson?.data)
        ? courseJson.data
        : Array.isArray(courseJson)
        ? courseJson
        : [];
      setCourses(courseList);

      const batchList = Array.isArray(batchJson?.data)
        ? batchJson.data
        : Array.isArray(batchJson)
        ? batchJson
        : [];
      setBatches(batchList);

      const stdList = Array.isArray(stdJson?.data)
        ? stdJson.data
        : Array.isArray(stdJson)
        ? stdJson
        : [];
      setExistingEmails(new Set(stdList.map((s: any) => String(s.email || '').toLowerCase()).filter(Boolean)));
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const displayInstitutions = institutions.filter((inst) => {
    const t = String(inst.type || inst.campusType || inst.institutionType || '').toUpperCase();
    const n = String(inst.name || '').toUpperCase();
    const isSchool = t.includes('SCHOOL') || n.includes('SCHOOL') || n.includes('DPS') || n.includes('K-12');
    return campusType === 'SCHOOL' ? isSchool : !isSchool;
  });

  const filteredBatches = courseId
    ? batches.filter((b) => b.courseId === courseId || (Array.isArray(b.courseIds) && b.courseIds.includes(courseId)))
    : batches;
  const displayBatches = filteredBatches.length > 0 ? filteredBatches : batches;

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !isValidEmail(email)) {
      setStatusMsg({ type: 'error', text: 'Please enter a valid student name and email address.' });
      return;
    }
    if (phone.trim() && !isValidPhone10(phone)) {
      setStatusMsg({ type: 'error', text: 'Student phone number must be exactly 10 digits.' });
      return;
    }
    if (parentPhone.trim() && !isValidPhone10(parentPhone)) {
      setStatusMsg({ type: 'error', text: 'Parent phone number must be exactly 10 digits.' });
      return;
    }
    if (parentEmail.trim() && !isValidEmail(parentEmail)) {
      setStatusMsg({ type: 'error', text: 'Please enter a valid parent email address.' });
      return;
    }
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const selectedInst = institutions.find((i) => i.id === institutionId);
      const selectedCourse = courses.find((c) => c.id === courseId);
      const selectedBatch = batches.find((b) => b.id === batchId);
      const res = await fetch('/api/portals/admissions/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          campusType,
          institutionId: campusType === 'RETAIL' ? undefined : (institutionId || selectedInst?.id),
          institutionName: campusType === 'RETAIL' ? 'Retail (Individual)' : (selectedInst?.name || ''),
          courseId: courseId || undefined,
          courseName: selectedCourse?.name || '',
          batchId: batchId || undefined,
          batchName: selectedBatch?.name || '',
          parentName: parentName.trim(),
          parentEmail: parentEmail.trim(),
          parentPhone: parentPhone.trim(),
        }),
      });
      const rawText = await res.text();
      let json: any = {};
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error('Unable to complete registration right now. Please try again.');
      }
      if (!res.ok || json?.status === 'error') {
        throw new Error(json?.message || 'Registration failed');
      }
      setStatusMsg({ type: 'success', text: `Student ${name} registered successfully!` });
      setName('');
      setEmail('');
      setPhone('');
      setParentName('');
      setParentEmail('');
      setParentPhone('');
      onSuccess?.();
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'Failed to register student.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    setStatusMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        setStatusMsg({ type: 'error', text: 'CSV must have a header row and at least 1 student row.' });
        return;
      }
      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      const valid: any[] = [];
      const errors: Array<{ row: number; name: string; email: string; reason: string }> = [];
      const seenInCsv = new Set<string>();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      lines.slice(1).forEach((line, idx) => {
        const vals = line.split(',').map((v) => v.trim());
        const obj: any = {};
        headers.forEach((h, hIdx) => {
          obj[h] = vals[hIdx] || '';
        });
        const sName = obj.name || obj.studentname || '';
        const sEmail = (obj.email || obj.studentemail || '').toLowerCase();
        const rowNum = idx + 2;

        if (!sName) {
          errors.push({ row: rowNum, name: '(Empty)', email: sEmail || '—', reason: 'Missing student name' });
          return;
        }
        if (!sEmail || !emailRegex.test(sEmail)) {
          errors.push({ row: rowNum, name: sName, email: sEmail || '—', reason: 'Invalid or missing email' });
          return;
        }
        if (seenInCsv.has(sEmail)) {
          errors.push({ row: rowNum, name: sName, email: sEmail, reason: 'Duplicate email in CSV' });
          return;
        }
        if (existingEmails.has(sEmail)) {
          errors.push({ row: rowNum, name: sName, email: sEmail, reason: 'Already registered in system' });
          return;
        }

        seenInCsv.add(sEmail);
        valid.push({
          name: sName,
          email: sEmail,
          phone: obj.phone || obj.mobile || '',
          campusType: (obj.campustype || campusType).toUpperCase(),
          institutionId: institutionId || undefined,
          courseId: courseId || undefined,
          batchId: batchId || undefined,
          parentName: obj.parentname || obj.guardianname || '',
          parentEmail: obj.parentemail || obj.guardianemail || '',
          parentPhone: obj.parentphone || obj.guardianphone || '',
        });
      });

      setCsvRows(valid);
      setCsvErrors(errors);
      if (errors.length === 0) {
        setStatusMsg({ type: 'success', text: `All ${valid.length} students validated cleanly!` });
      } else {
        setStatusMsg({
          type: 'error',
          text: `${valid.length} valid, ${errors.length} invalid/duplicate rows found. Review below.`,
        });
      }
    };
    reader.readAsText(file);
  };

  const handleBulkSubmit = async () => {
    if (csvRows.length === 0) return;
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/portals/admissions/bulk-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ students: csvRows, campusType, institutionId, courseId, batchId }),
      });
      const rawText = await res.text();
      let json: any = {};
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error('Unable to complete registration right now. Please try again.');
      }
      if (!res.ok || json?.status === 'error') {
        throw new Error(json?.message || 'Bulk registration failed');
      }
      setStatusMsg({ type: 'success', text: `Successfully registered ${csvRows.length} students!` });
      setCsvRows([]);
      setCsvFileName('');
      onSuccess?.();
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'Bulk upload failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const downloadTemplate = () => {
    const csv =
      'name,email,phone,campusType,parentName,parentEmail,parentPhone\nAarav Kumar,aarav@example.com,9876543210,COLLEGE,Rajesh Kumar,rajesh@example.com,9876543211\n';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'isml_students_bulk_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end">
      <div className="bg-white w-full max-w-xl h-full shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0052CC] flex items-center justify-center border border-blue-100">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">Student Admission &amp; Bulk Upload</h2>
              <p className="text-xs text-slate-500">Campus-verified student &amp; parent registration</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Mode & Campus Type */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  mode === 'single' ? 'bg-white text-[#0052CC] shadow-2xs' : 'text-slate-600'
                }`}
              >
                Single Student
              </button>
              <button
                type="button"
                onClick={() => setMode('bulk')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  mode === 'bulk' ? 'bg-white text-[#0052CC] shadow-2xs' : 'text-slate-600'
                }`}
              >
                Bulk CSV Upload
              </button>
            </div>

            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setCampusType('COLLEGE')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  campusType === 'COLLEGE' ? 'bg-[#0052CC] text-white' : 'text-slate-600'
                }`}
              >
                College
              </button>
              <button
                type="button"
                onClick={() => setCampusType('SCHOOL')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  campusType === 'SCHOOL' ? 'bg-teal-600 text-white' : 'text-slate-600'
                }`}
              >
                School
              </button>
              <button
                type="button"
                onClick={() => {
                  setCampusType('RETAIL');
                  setInstitutionId('');
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  campusType === 'RETAIL' ? 'bg-amber-600 text-white' : 'text-slate-600'
                }`}
              >
                Retail (Individual)
              </button>
            </div>
          </div>

          {statusMsg && (
            <div
              className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                statusMsg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {statusMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{statusMsg.text}</span>
            </div>
          )}

          {/* Campus, Course & Batch */}
          <div className="space-y-3 bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80">
            {campusType !== 'RETAIL' && (
            <div>
              <label className="text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                {campusType === 'SCHOOL' ? 'School Campus' : 'College Campus'}
              </label>
              <select
                value={institutionId}
                onChange={(e) => setInstitutionId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="">Select {campusType === 'SCHOOL' ? 'School' : 'College'}...</option>
                {displayInstitutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}
                  </option>
                ))}
              </select>
            </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-indigo-600" /> Select Course
                </label>
                <select
                  value={courseId}
                  onChange={(e) => {
                    setCourseId(e.target.value);
                    setBatchId('');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Select Course...</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || c.title || c.code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-600" /> Assign Batch
                </label>
                <select
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Select Batch...</option>
                  {displayBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {mode === 'single' ? (
            <form onSubmit={handleSingleSubmit} className="space-y-4">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Student Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Student Email *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@campus.edu"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Student Phone (10 digits)</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(sanitizePhone10(e.target.value))}
                      placeholder="10-digit mobile"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-blue-600" /> Parent / Guardian Details
                </p>
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    placeholder="Parent / Guardian Name"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="email"
                      value={parentEmail}
                      onChange={(e) => setParentEmail(e.target.value)}
                      placeholder="Parent Email"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={parentPhone}
                      onChange={(e) => setParentPhone(sanitizePhone10(e.target.value))}
                      placeholder="Parent Phone (10 digits)"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-[#0052CC] text-white text-sm font-bold rounded-xl hover:bg-blue-700 transition shadow-md"
              >
                {submitting ? 'Registering...' : 'Register Student'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-600">Upload CSV with Student &amp; Parent columns</p>
                <button
                  type="button"
                  onClick={downloadTemplate}
                  className="text-xs font-bold text-[#0052CC] hover:underline inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Download CSV Template
                </button>
              </div>
              <label className="block border-2 border-dashed border-blue-200 rounded-2xl p-8 text-center cursor-pointer hover:bg-blue-50/50 transition">
                <Upload className="w-7 h-7 text-[#0052CC] mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-800">
                  {csvFileName ? `✓ ${csvFileName} (${csvRows.length} students)` : 'Click to Select CSV File'}
                </p>
                <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
              </label>
              {csvErrors.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-amber-900">
                      ⚠️ {csvErrors.length} Row(s) Have Errors / Duplicates
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCsvRows([]);
                        setCsvErrors([]);
                        setCsvFileName('');
                        setStatusMsg(null);
                      }}
                      className="text-[11px] font-bold text-amber-800 underline hover:text-amber-950"
                    >
                      Fix &amp; Re-upload CSV
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {csvErrors.map((err, i) => (
                      <div key={i} className="text-[11px] bg-white px-2.5 py-1.5 rounded-lg border border-amber-100 flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-slate-800">
                          Row {err.row}: {err.name} ({err.email})
                        </span>
                        <span className="text-rose-600 font-bold shrink-0">{err.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleBulkSubmit}
                disabled={submitting || csvRows.length === 0}
                className="w-full py-3 bg-[#0052CC] text-white text-sm font-bold rounded-xl hover:bg-blue-700 disabled:opacity-50 transition shadow-md"
              >
                {submitting
                  ? 'Uploading...'
                  : csvErrors.length > 0
                  ? `Skip Invalid & Register ${csvRows.length} Valid Students`
                  : `Bulk Register ${csvRows.length} Students`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
