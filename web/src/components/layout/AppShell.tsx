"use client";

import React from "react";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import MobileNav from "@/components/layout/MobileNav";

import SuperAdminAppShell from "@/components/super-admin/layout/SuperAdminAppShell";
import FinanceManagerAppShell from "@/components/finance-manager/layout/FinanceManagerAppShell";
import { ToastProvider } from "@/context/ToastContext";
import { CollegeProvider } from "@/context/CollegeContext";
import StudentAccessLockGuard from "@/components/student/StudentAccessLockGuard";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname === "/" || pathname === "/login" || pathname === "/register" || pathname.startsWith("/register/");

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
