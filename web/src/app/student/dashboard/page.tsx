"use client";

import React from "react";
import Link from "next/link";
import { BookOpen, ArrowRight, Sparkles } from "lucide-react";

export default function StudentDashboardPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Student Portal
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Student Dashboard
          </h1>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <BookOpen className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  My LSRW Curriculum
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Access your unlocked sessions, core concepts, Listening, Reading, Writing, and Speaking activities.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/student/curriculum"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
              >
                Open My Curriculum
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/student/speaking"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Sparkles className="h-4 w-4 text-indigo-600" />
                AI Speaking Agent
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
