'use client';

import React, { useEffect, useState } from 'react';

export default function AdminHeadGuard({ children }: { children: React.ReactNode }) {
  const [isAdminHead, setIsAdminHead] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('isml_user') || localStorage.getItem('isml_admin_user');
      if (raw) {
        const u = JSON.parse(raw);
        if (u.email === 'adminhead@isml.edu' || u.role === 'ADMIN_HEAD') {
          setIsAdminHead(true);
        }
      }
    } catch {}
  }, []);

  return (
    <div data-admin-head={isAdminHead ? 'true' : 'false'}>
      {isAdminHead && (
        <style>{`
          [data-admin-head="true"] button[title*="Delete" i],
          [data-admin-head="true"] button[aria-label*="Delete" i] {
            display: none !important;
          }
        `}</style>
      )}
      {children}
    </div>
  );
}
