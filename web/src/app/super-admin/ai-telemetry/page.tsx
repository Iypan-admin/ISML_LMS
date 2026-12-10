"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  DollarSign,
  Layers,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import StatCard from "@/components/common/StatCard";

type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN" | string;

interface ProviderReadiness {
  provider: string;
  configured: boolean;
  role?: "primary" | "fallback" | string;
  model?: string;
}

interface ReadinessGroup {
  primary?: string;
  configured?: boolean;
  fallbacks?: Array<string | { provider: string; configured?: boolean }>;
  providers?: ProviderReadiness[];
  [key: string]: unknown;
}

interface TelemetryReadiness {
  stt?: ReadinessGroup | Record<string, boolean>;
  llm?: ReadinessGroup | Record<string, boolean>;
  [key: string]: unknown;
}

interface CircuitInfo {
  provider?: string;
  state: CircuitState;
  activeConcurrent?: number;
  activeCount?: number;
  failures?: number;
  failureCount?: number;
  lastFailureAt?: string | null;
}

interface UsageMetrics {
  totalCalls?: number;
  cacheHits?: number;
  cacheHitRate?: number;
  failoverCalls?: number;
  totalEstimatedCostUsd?: number;
  estimatedCostUsd?: number;
  totalCostUsd?: number;
}

interface TelemetryResponse {
  readiness?: TelemetryReadiness;
  circuits?: Record<string, CircuitInfo> | CircuitInfo[];
  usage?: UsageMetrics;
}

interface QueueStatsResponse {
  PENDING?: number;
  PROCESSING?: number;
  COMPLETED?: number;
  DEAD_LETTER?: number;
  pending?: number;
  processing?: number;
  completed?: number;
  deadLetter?: number;
  dead_letter?: number;
}

interface DlqJob {
  id: string;
  jobType: string;
  retryCount: number;
  lastError?: string | null;
  updatedAt: string;
  payload?: unknown;
}

function normalizeReadinessList(
  group: ReadinessGroup | Record<string, boolean> | undefined,
  defaultPrimary: string
): ProviderReadiness[] {
  if (!group) {
    return [{ provider: defaultPrimary, configured: false, role: "primary" }];
  }

  if (Array.isArray((group as ReadinessGroup).providers)) {
    return (group as ReadinessGroup).providers!;
  }

  if (typeof (group as ReadinessGroup).primary === "string") {
    const g = group as ReadinessGroup;
    const list: ProviderReadiness[] = [
      {
        provider: g.primary!,
        configured: Boolean(g.configured ?? true),
        role: "primary",
      },
    ];
    if (Array.isArray(g.fallbacks)) {
      for (const fb of g.fallbacks) {
        if (typeof fb === "string") {
          list.push({ provider: fb, configured: true, role: "fallback" });
        } else if (fb && typeof fb === "object" && "provider" in fb) {
          list.push({
            provider: String(fb.provider),
            configured: Boolean(fb.configured),
            role: "fallback",
          });
        }
      }
    }
    return list;
  }

  const entries = Object.entries(group).filter(
    ([, val]) => typeof val === "boolean"
  );
  if (entries.length > 0) {
    return entries.map(([provider, configured]) => ({
      provider,
      configured: Boolean(configured),
      role: provider.toLowerCase() === defaultPrimary ? "primary" : "fallback",
    }));
  }

  return [{ provider: defaultPrimary, configured: false, role: "primary" }];
}

function normalizeCircuits(
  circuits: TelemetryResponse["circuits"]
): Array<CircuitInfo & { provider: string }> {
  if (!circuits) return [];
  if (Array.isArray(circuits)) {
    return circuits.map((c, idx) => ({
      ...c,
      provider: c.provider ?? `provider-${idx + 1}`,
    }));
  }
  return Object.entries(circuits).map(([provider, info]) => ({
    ...info,
    provider: info.provider ?? provider,
  }));
}

function getCircuitBadgeClasses(state: CircuitState): string {
  const upper = String(state || "CLOSED").toUpperCase();
  if (upper === "OPEN") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (upper === "HALF_OPEN") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  return "bg-emerald-50 text-emerald-700 border-emerald-200";
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function AiTelemetryPage() {
  const [telemetry, setTelemetry] = useState<TelemetryResponse | null>(null);
  const [queueStats, setQueueStats] = useState<QueueStatsResponse | null>(null);
  const [dlqJobs, setDlqJobs] = useState<DlqJob[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const fetchAll = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [telemetryRes, statsRes, dlqRes] = await Promise.all([
        fetch("/api/portals/ai/telemetry", { cache: "no-store" }),
        fetch("/api/portals/queues/stats", { cache: "no-store" }),
        fetch("/api/portals/queues/dlq", { cache: "no-store" }),
      ]);

      if (!telemetryRes.ok || !statsRes.ok || !dlqRes.ok) {
        const failed = [
          !telemetryRes.ok ? `Telemetry (${telemetryRes.status})` : null,
          !statsRes.ok ? `Queue Stats (${statsRes.status})` : null,
          !dlqRes.ok ? `DLQ (${dlqRes.status})` : null,
        ]
          .filter(Boolean)
          .join(", ");
        throw new Error(`Failed to load: ${failed}`);
      }

      const [telemetryJson, statsJson, dlqJson] = await Promise.all([
        telemetryRes.json(),
        statsRes.json(),
        dlqRes.json(),
      ]);

      setTelemetry(telemetryJson?.data ?? telemetryJson ?? null);
      setQueueStats(statsJson?.data ?? statsJson ?? null);

      const rawJobs = Array.isArray(dlqJson)
        ? dlqJson
        : Array.isArray(dlqJson?.jobs)
          ? dlqJson.jobs
          : Array.isArray(dlqJson?.data)
            ? dlqJson.data
            : [];
      setDlqJobs(rawJobs);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load AI telemetry data."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll(false);
  }, [fetchAll]);

  const handleReplay = async (jobId: string) => {
    setReplayingId(jobId);
    setActionMessage(null);
    setError(null);

    try {
      const res = await fetch(`/api/portals/queues/dlq/${jobId}/replay`, {
        method: "POST",
      });
      if (!res.ok) {
        throw new Error(`Replay failed (${res.status})`);
      }
      setActionMessage(`Job ${jobId} queued for replay.`);
      await fetchAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to replay job.");
    } finally {
      setReplayingId(null);
    }
  };

  const usage = telemetry?.usage ?? {};
  const totalCalls = usage.totalCalls ?? 0;
  const cacheHitRate =
    typeof usage.cacheHitRate === "number"
      ? usage.cacheHitRate
      : totalCalls > 0 && typeof usage.cacheHits === "number"
        ? (usage.cacheHits / totalCalls) * 100
        : 0;
  const failoverCalls = usage.failoverCalls ?? 0;
  const totalCostUsd =
    usage.totalEstimatedCostUsd ??
    usage.estimatedCostUsd ??
    usage.totalCostUsd ??
    0;
  const usdToInr = Number(process.env.NEXT_PUBLIC_USD_TO_INR || 84.5);
  const totalCostInr = Number(totalCostUsd) * usdToInr;

  const pendingCount = queueStats?.PENDING ?? queueStats?.pending ?? 0;
  const processingCount =
    queueStats?.PROCESSING ?? queueStats?.processing ?? 0;
  const completedCount = queueStats?.COMPLETED ?? queueStats?.completed ?? 0;
  const deadLetterCount =
    queueStats?.DEAD_LETTER ??
    queueStats?.deadLetter ??
    queueStats?.dead_letter ??
    dlqJobs.length;

  const sttProviders = normalizeReadinessList(
    telemetry?.readiness?.stt,
    "deepgram"
  );
  const llmProviders = normalizeReadinessList(
    telemetry?.readiness?.llm,
    "gemini"
  );
  const circuits = normalizeCircuits(telemetry?.circuits);

  return (
    <div className="space-y-6 pb-10 font-sans">
      <Breadcrumbs
        items={[{ label: "System" }, { label: "AI Telemetry & FinOps" }]}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B2447] tracking-tight">
            AI Telemetry, FinOps &amp; DLQ
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Provider readiness, circuit breakers, token spend, and dead-letter
            queue recovery.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchAll(true)}
          disabled={refreshing || loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#0B2447] text-white hover:bg-[#133463] disabled:opacity-60 transition-colors self-start sm:self-auto"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
          />
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {actionMessage && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* 1. KPI Summary Strip */}
      <section aria-label="KPI Summary Strip">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          <StatCard
            title="Total AI Calls"
            value={loading ? "—" : totalCalls.toLocaleString()}
            icon={Activity}
            subtext="All STT & LLM invocations"
            iconColor="text-[#0052CC]"
          />
          <StatCard
            title="Cache Hit Rate"
            value={loading ? "—" : `${cacheHitRate.toFixed(1)}%`}
            icon={Zap}
            subtext="Semantic & prompt cache"
            iconColor="text-emerald-600"
          />
          <StatCard
            title="Failover Calls"
            value={loading ? "—" : failoverCalls.toLocaleString()}
            icon={ShieldAlert}
            subtext="Routed to fallback provider"
            iconColor="text-amber-600"
          />
          <StatCard
            title="Est. Cost (INR)"
            value={loading ? "—" : `₹${totalCostInr.toFixed(2)}`}
            icon={DollarSign}
            subtext="Cumulative metered spend"
            iconColor="text-indigo-600"
          />
          <StatCard
            title="Dead-Letter Jobs"
            value={loading ? "—" : deadLetterCount.toLocaleString()}
            icon={AlertTriangle}
            subtext="Awaiting manual replay"
            iconColor={
              deadLetterCount > 0 ? "text-rose-600" : "text-slate-500"
            }
          />
        </div>
      </section>

      {/* 2. AI Provider Readiness & Failover Status */}
      <section
        aria-label="AI Provider Readiness and Failover Status"
        className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0052CC]" />
            <h2 className="text-sm font-bold text-[#0B2447]">
              AI Provider Readiness &amp; Failover Status
            </h2>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Live environment key &amp; fallback chain
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* STT */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Speech-to-Text (STT)
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                Primary: deepgram
              </span>
            </div>
            <div className="space-y-2">
              {sttProviders.map((item) => (
                <div
                  key={`stt-${item.provider}`}
                  className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200/80"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-800 capitalize">
                      {item.provider}
                    </span>
                    {item.role && (
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {item.role}
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      item.configured
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {item.configured ? "Configured" : "Standby / Missing Key"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* LLM */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Large Language Model (LLM)
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                Primary: gemini
              </span>
            </div>
            <div className="space-y-2">
              {llmProviders.map((item) => (
                <div
                  key={`llm-${item.provider}`}
                  className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200/80"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-800 capitalize">
                      {item.provider}
                    </span>
                    {item.role && (
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {item.role}
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      item.configured
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {item.configured ? "Configured" : "Standby / Missing Key"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Circuit Breakers & Queue Health */}
      <section
        aria-label="Circuit Breakers and Queue Health"
        className="grid grid-cols-1 lg:grid-cols-2 gap-4"
      >
        {/* Circuit Breakers */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-4 h-4 text-[#0052CC]" />
            <h2 className="text-sm font-bold text-[#0B2447]">
              Circuit Breakers
            </h2>
          </div>

          {circuits.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-xl">
              {loading
                ? "Loading circuit breaker states..."
                : "No circuit breaker telemetry reported yet."}
            </div>
          ) : (
            <div className="space-y-2.5">
              {circuits.map((circuit) => {
                const active =
                  circuit.activeConcurrent ?? circuit.activeCount ?? 0;
                const state = String(circuit.state || "CLOSED").toUpperCase();
                return (
                  <div
                    key={circuit.provider}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50"
                  >
                    <div className="flex items-center gap-2.5">
                      <Cpu className="w-4 h-4 text-slate-500" />
                      <div>
                        <p className="text-xs font-bold text-slate-800 capitalize">
                          {circuit.provider}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Active concurrent: {active}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getCircuitBadgeClasses(
                        state
                      )}`}
                    >
                      {state}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Queue Health */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5">
          <div className="flex items-center gap-2 mb-4">
            <Layers className="w-4 h-4 text-[#0052CC]" />
            <h2 className="text-sm font-bold text-[#0B2447]">Queue Health</h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                PENDING
              </p>
              <p className="text-2xl font-bold text-slate-900 mt-1">
                {loading ? "—" : pendingCount.toLocaleString()}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/50">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                PROCESSING
              </p>
              <p className="text-2xl font-bold text-blue-900 mt-1">
                {loading ? "—" : processingCount.toLocaleString()}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                COMPLETED
              </p>
              <p className="text-2xl font-bold text-emerald-900 mt-1">
                {loading ? "—" : completedCount.toLocaleString()}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/50">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                DEAD_LETTER
              </p>
              <p className="text-2xl font-bold text-rose-900 mt-1">
                {loading ? "—" : deadLetterCount.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Dead-Letter Queue (DLQ) & Replay */}
      <section
        aria-label="Dead-Letter Queue and Replay"
        className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#0052CC]" />
            <h2 className="text-sm font-bold text-[#0B2447]">
              Dead-Letter Queue (DLQ) &amp; Replay
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {dlqJobs.length} {dlqJobs.length === 1 ? "job" : "jobs"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Job Type</th>
                <th className="py-3 px-4">Retries</th>
                <th className="py-3 px-4">Last Error</th>
                <th className="py-3 px-4">Updated At</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Loading dead-letter jobs...
                  </td>
                </tr>
              ) : dlqJobs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No failed jobs in the dead-letter queue.
                  </td>
                </tr>
              ) : (
                dlqJobs.map((job) => (
                  <tr
                    key={job.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {job.jobType}
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {job.retryCount}
                    </td>
                    <td className="py-3 px-4 text-rose-700 max-w-md truncate">
                      {job.lastError || "—"}
                    </td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                      {formatDateTime(job.updatedAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleReplay(job.id)}
                        disabled={replayingId === job.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0052CC] text-white hover:bg-[#0043A8] disabled:opacity-60 transition-colors"
                      >
                        <RotateCcw
                          className={`w-3.5 h-3.5 ${
                            replayingId === job.id ? "animate-spin" : ""
                          }`}
                        />
                        {replayingId === job.id ? "Replaying..." : "Replay Job"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
