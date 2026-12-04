'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import StudentAdmissionModal from '@/components/shared/StudentAdmissionModal';

export default function SalesManagerEnrollStudentPage() {
  const router = useRouter();

  return (
    <StudentAdmissionModal
      isOpen={true}
      onClose={() => router.push('/sales-manager/dashboard')}
    />
  );
}
