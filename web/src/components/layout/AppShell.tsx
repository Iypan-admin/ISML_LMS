"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import MobileNav from "@/components/layout/MobileNav";

import SuperAdminAppShell from "@/components/super-admin/layout/SuperAdminAppShell";
import FinanceManagerAppShell from "@/components/finance-manager/layout/FinanceManagerAppShell";
import { ToastProvider } from "@/context/ToastContext";
import { CollegeProvider } from "@/context/CollegeContext";
import StudentAccessLockGuard from "@/components/student/StudentAccessLockGuard";

const ROLE_HOME: Record<string, string> = {
  STUDENT: "/dashboard",
  LEARNER: "/dashboard",
  TUTOR: "/tutor/dashboard",
  FACULTY: "/tutor/dashboard",
  PARENT: "/parent/dashboard",
  SUPER_ADMIN: "/super-admin/dashboard",
  ADMIN_HEAD: "/super-admin/dashboard",
  ACADEMIC_MANAGER: "/academic-manager/dashboard",
  COLLEGE_ADMIN: "/college-admin/dashboard",
  SCHOOL_ADMIN: "/school-admin/dashboard",
  FINANCE_MANAGER: "/finance-manager/dashboard",
  SALES_MANAGER: "/sales-manager/dashboard",
};

const NON_STUDENT_PREFIXES = [
  "/super-admin",
  "/academic-manager",
  "/tutor",
  "/parent",
  "/college-admin",
  "/finance-manager",
  "/sales-manager",
  "/school-admin",
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = pathname === "/" || pathname === "/login" || pathname === "/register" || pathname.startsWith("/register/");

  useEffect(() => {
    if (isAuthPage) return;

    const enforcePortalRole = () => {
      try {
        const raw = localStorage.getItem("isml_user");
        if (!raw) return;
        const user = JSON.parse(raw);
        const role = String(user?.role || user?.userType || "").toUpperCase();
        if (!role) return;

        const isNonStudentRoute = NON_STUDENT_PREFIXES.some((p) => pathname.startsWith(p));
        const isStudentRole = role === "STUDENT" || role === "LEARNER";

        if (isStudentRole && isNonStudentRoute) {
          router.replace("/dashboard");
          return;
        }

        if (!isStudentRole && !isNonStudentRoute) {
          const target = ROLE_HOME[role] || "/login";
          router.replace(target);
          return;
        }

        if ((role === "TUTOR" || role === "FACULTY") && !pathname.startsWith("/tutor")) {
          router.replace("/tutor/dashboard");
        } else if (role === "PARENT" && !pathname.startsWith("/parent")) {
          router.replace("/parent/dashboard");
        } else if (role === "ACADEMIC_MANAGER" && !pathname.startsWith("/academic-manager")) {
          router.replace("/academic-manager/dashboard");
        }
      } catch {
        // ignore malformed storage
      }
    };

    enforcePortalRole();
    window.addEventListener("storage", enforcePortalRole);
    return () => window.removeEventListener("storage", enforcePortalRole);
  }, [pathname, isAuthPage, router]);

  if (isAuthPage) {
    return <div className="min-h-screen w-full">{children}</div>;
  }

  if (pathname.startsWith("/super-admin")) {
    return <SuperAdminAppShell>{children}</SuperAdminAppShell>;
  }

  if (pathname.startsWith("/academic-manager")) {
    return <>{children}</>;
  }

  if (pathname.startsWith("/tutor")) {
    return <>{children}</>;
  }

  if (pathname.startsWith("/parent")) {
    return <>{children}</>;
  }

  if (pathname.startsWith("/college-admin")) {
    return <>{children}</>;
  }

  if (pathname.startsWith("/finance-manager")) {
    return <FinanceManagerAppShell>{children}</FinanceManagerAppShell>;
  }

  if (pathname.startsWith("/sales-manager")) {
    return <>{children}</>;
  }

  if (pathname.startsWith("/school-admin")) {
    return <>{children}</>;
  }

  return (
    <CollegeProvider>
      <ToastProvider>
        <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased w-full max-w-full overflow-x-hidden relative">
          {/* Desktop Navy Sidebar — Fixed to Left Viewport */}
          <Sidebar />

          {/* Main Student Portal Content — Offset by Sidebar Width (lg:pl-72) */}
          <div className={`flex-1 flex flex-col min-w-0 w-full max-w-full overflow-x-hidden pt-[53px] lg:pt-0 ${
            pathname === '/doubts' ? 'h-screen pb-16 lg:pb-0 lg:pl-64 overflow-hidden' : 'min-h-screen pb-20 lg:pb-0 lg:pl-64'
          }`}>
            <Header />
            <main className={`flex-1 w-full min-w-0 flex flex-col ${
              pathname === '/doubts' ? 'p-0 md:p-3 lg:p-4 pb-0 md:pb-2 overflow-hidden h-full' : 'p-3 sm:p-5 md:p-6 lg:p-8'
            }`}>
              <StudentAccessLockGuard>{children}</StudentAccessLockGuard>
            </main>
          </div>

          {/* Mobile-first Bottom Bar & Drawer */}
          <MobileNav />
        </div>
      </ToastProvider>
    </CollegeProvider>
  );
}
