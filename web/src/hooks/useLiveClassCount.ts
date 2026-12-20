"use client";

import { useEffect, useState } from 'react';
import { getTabToken } from '@/lib/tabSession';

export function useLiveClassCount(): number {
  const [liveCount, setLiveCount] = useState(0);

  useEffect(() => {
    let active = true;

    const fetchLiveCount = async () => {
      try {
        const token = getTabToken();
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const res = await fetch('/api/live-classes', {
          cache: 'no-store',
          headers,
        });
        if (!res.ok) return;

        const data = await res.json();
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.classes)
            ? data.classes
            : Array.isArray(data?.data)
              ? data.data
              : [];

        const count = list.filter(
          (item: { status?: string }) =>
            String(item?.status || '').toUpperCase() === 'LIVE'
        ).length;

        if (active) {
          setLiveCount(count);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    fetchLiveCount();

    const handleRealtime = () => {
      fetchLiveCount();
    };
    window.addEventListener('isml-realtime-event', handleRealtime);

    return () => {
      active = false;
      window.removeEventListener('isml-realtime-event', handleRealtime);
    };
  }, []);

  return liveCount;
}
