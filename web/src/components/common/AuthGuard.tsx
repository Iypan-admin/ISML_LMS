"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { performSecureLogout } from "@/lib/tabSession";

// Public unauthenticated routes
const PUBLIC_ROUTES = ["/login", "/register", "/auth/login"];

function hasValidStoredUser(): boolean {
  try {
    const stored = sessionStorage.getItem("isml_user") || localStorage.getItem("isml_user");
    if (!stored) return false;
    const user = JSON.parse(stored);
    return Boolean(user && (user.email || user.role || user.id));
  } catch {
    return false;
  }
}

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [authorized, setAuthorized] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const isPublic = PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(route + "/"));
    if (isPublic) {
      setAuthorized(true);
      return;
    }

    if (!hasValidStoredUser()) {
      setAuthorized(false);
      performSecureLogout();
      return;
    }

    setAuthorized(true);

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && !hasValidStoredUser()) {
        setAuthorized(false);
        performSecureLogout();
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if ((event.key === "isml_user" || event.key === null) && !event.newValue && !hasValidStoredUser()) {
        setAuthorized(false);
        performSecureLogout();
      }
    };

    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("storage", handleStorage);
    };
  }, [pathname]);

  const isPublic = PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(route + "/"));
  if (!isPublic && !authorized) {
    return (
      <div className="min-h-screen bg-[#FFFBEB] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-4 rounded-2xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] px-8 py-7">
          <div className="w-12 h-12 rounded-xl bg-[#FEF3C7] border-2 border-[#0D1B3E] flex items-center justify-center overflow-hidden">
            <img src="/logo.png" alt="AiYpan" className="w-8 h-8 object-contain" />
          </div>
          <div className="w-7 h-7 border-[3px] border-[#F59E0B] border-t-[#0D1B3E] rounded-full animate-spin" />
          <p className="text-xs font-extrabold tracking-wide text-[#0D1B3E]">Loading AiYpan...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

