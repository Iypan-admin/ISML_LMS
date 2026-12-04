"use client";

import React, { useState } from 'react';
import { X, UserPlus, ShieldCheck, CheckCircle2 } from 'lucide-react';

interface RoleOption {
  id: string;
  label: string;
}

interface CreateTeamMemberDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  allowedRoles: RoleOption[];
  onCreated?: (user: any) => void;
}

export default function CreateTeamMemberDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  allowedRoles,
  onCreated,
}: CreateTeamMemberDrawerProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(allowedRoles?.[0]?.id || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!firstName.trim() || !email.trim()) {
      setError('First name and official email are required.');
      return;
    }
    const generatedPassword = `AiYpan@${Math.random().toString(36).slice(-6).toUpperCase()}`;
    setSubmitting(true);
    try {
      const res = await fetch('/api/portals/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim() || 'Staff',
          email: email.trim().toLowerCase(),
          password: generatedPassword,
          sendWelcomeEmail: true,
          role: role || allowedRoles[0]?.id,
          roleCode: role || allowedRoles[0]?.id,
          roleName: allowedRoles.find((r) => r.id === role)?.label || allowedRoles[0]?.label,
          userType: 'STAFF',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.status === 'error') {
        setError(json?.message || 'Failed to create team member.');
      } else {
        setSuccess(`Created ${email.trim().toLowerCase()} (${role || allowedRoles[0]?.label})`);
        onCreated?.(json?.data || { firstName, lastName, email, role });
        setFirstName('');
        setLastName('');
        setEmail('');
        setTimeout(() => {
          setSuccess('');
          onClose();
        }, 900);
      }
    } catch {
      setError('Network error while creating user.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
        <div className="px-5 py-4 bg-[#0B2447] text-white flex items-center justify-between">
          <div>
            <h2 className="text-sm font-black flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-cyan-300" />
              <span>{title}</span>
            </h2>
            {subtitle && <p className="text-[11px] text-blue-200 mt-0.5">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">First Name *</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="e.g. Priya"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium focus:outline-none focus:border-[#0052CC]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Last Name</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="e.g. Nair"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium focus:outline-none focus:border-[#0052CC]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Official Email *</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. assistant@AiYpan.edu"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium focus:outline-none focus:border-[#0052CC]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0052CC]" />
              <span>Assigned Role *</span>
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-[#0B2447] focus:outline-none focus:border-[#0052CC]"
            >
              {(allowedRoles || []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100 text-[11px] font-semibold text-[#0052CC]">
            A secure temporary password will be auto-generated and sent directly to the user&apos;s official email.
          </div>

          <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-[#0052CC] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
