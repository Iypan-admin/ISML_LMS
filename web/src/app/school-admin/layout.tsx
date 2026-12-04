// ============================================================================
// AiYpan SCHOOL LMS — SCHOOL ADMIN (PRINCIPAL DESK) LAYOUT
// ============================================================================

import React from 'react';
import type { Metadata } from 'next';
import SchoolAdminAppShell from '@/components/school-admin/layout/SchoolAdminAppShell';
import { ToastProvider } from '@/context/ToastContext';
import { AuthRbacProvider } from '@/context/AuthRbacContext';

export const metadata: Metadata = {
  title: 'School Admin Portal — AiYpan LMS',
  description: 'School Pupil Registry, Term Fees Clearance, Batch Timetables and Faculty Oversight',
  icons: {
    icon: '/logo.png',
  },
};

export default function SchoolAdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthRbacProvider>
      <ToastProvider>
        <SchoolAdminAppShell>{children}</SchoolAdminAppShell>
      </ToastProvider>
    </AuthRbacProvider>
  );
}

