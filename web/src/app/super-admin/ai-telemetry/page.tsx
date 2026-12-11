"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  Cpu,
  Database,
  DollarSign,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  XCircle,
  Zap,
} from "lucide-react";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import StatCard from "@/components/common/StatCard";
import { resilientFetch } from "@/lib/fastCache";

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

interface SystemAlertItem {
  id?: string;
  severity: "CRITICAL" | "WARN" | string;
  code: string;
  source: string;
  message: string;
  requestId?: string | null;
  timestamp: string;
}

interface AuditLogEntry {
  id?: string;
  action: string;
  actorRole?: string | null;
  actor_role?: string | null;
  resourceType?: string | null;
  resource_type?: string | null;
  resourceId?: string | null;
  resource_id?: string | null;
  requestId?: string | null;
  request_id?: string | null;
  createdAt?: string;
  created_at?: string;
  timestamp?: string;
}

interface RagEvalRun {
  id?: string;
  runId?: string;
  accuracyPct?: number;
  accuracy_pct?: number;
  avgFaithfulness?: number;
  avg_faithfulness?: number;
  avgRelevance?: number;
  avg_relevance?: number;
  passThresholdMet?: boolean;
  pass_threshold_met?: boolean;
  totalCases?: number;
  total_cases?: number;
  passedCases?: number;
  passed_cases?: number;
  judgeMode?: string;
  mode?: string;
  createdAt?: string;
  created_at?: string;
  timestamp?: string;
}

interface NormalizedRagEvalRun {
  id: string;
  accuracyPct: number;
  avgFaithfulness: number;
  avgRelevance: number;
  passThresholdMet: boolean;
  totalCases: number | null;
  passedCases: number | null;
  judgeMode: string;
  timestamp: string;
}

interface RawProdEvalSummary {
  sampleRate?: number;
  sample_rate?: number;
  rollingAccuracyPct?: number;
  rolling_accuracy_pct?: number;
  totalSamples?: number;
  total_samples?: number;
  passedSamples?: number;
  passed_samples?: number;
  avgFaithfulness?: number;
  avg_faithfulness?: number;
  avgRelevance?: number;
  avg_relevance?: number;
}

interface NormalizedProdEval {
  sampleRate: number;
  rollingAccuracyPct: number;
  totalSamples: number;
  passedSamples: number;
  avgFaithfulness: number;
  avgRelevance: number;
}

type AiPlanTier = "FREE" | "STANDARD" | "ENTERPRISE";

const PLAN_PRESETS: Record<
  AiPlanTier,
  { monthlyBudgetInr: number; dailyCallLimit: number; tpmLimit: number }
> = {
  FREE: { monthlyBudgetInr: 500, dailyCallLimit: 200, tpmLimit: 40000 },
  STANDARD: { monthlyBudgetInr: 5000, dailyCallLimit: 2000, tpmLimit: 100000 },
  ENTERPRISE: {
    monthlyBudgetInr: 50000,
    dailyCallLimit: 20000,
    tpmLimit: 500000,
  },
};

interface RawTenantPolicy {
  tenantId?: string;
  tenant_id?: string;
  tenantName?: string;
  tenant_name?: string;
  planTier?: string;
  plan_tier?: string;
  plan?: string;
  monthlyBudgetInr?: number;
  monthly_budget_inr?: number;
  monthlySpentInr?: number;
  monthly_spent_inr?: number;
  hardStopEnabled?: boolean;
  hard_stop_enabled?: boolean;
  dailyCallLimit?: number;
  daily_call_limit?: number;
  tpmLimit?: number;
  tpm_limit?: number;
  updatedAt?: string;
  updated_at?: string;
  policy?: Record<string, unknown>;
}

interface NormalizedTenantPolicy {
  tenantId: string;
  tenantName: string | null;
  planTier: AiPlanTier;
  monthlyBudgetInr: number;
  monthlySpentInr: number;
  hardStopEnabled: boolean;
  dailyCallLimit: number;
  tpmLimit: number;
  updatedAt: string;
}

interface TenantPolicyDraft {
  planTier: AiPlanTier;
  monthlyBudgetInr: string;
  hardStopEnabled: boolean;
}

function normalizeRagEvalRun(
  raw: RagEvalRun,
  fallbackIndex = 0
): NormalizedRagEvalRun {
  const accuracyPct = Number(raw.accuracyPct ?? raw.accuracy_pct ?? 0);
  const avgFaithfulness = Number(
    raw.avgFaithfulness ?? raw.avg_faithfulness ?? 0
  );
  const avgRelevance = Number(raw.avgRelevance ?? raw.avg_relevance ?? 0);
  const explicitPass = raw.passThresholdMet ?? raw.pass_threshold_met;
  const passThresholdMet =
    typeof explicitPass === "boolean" ? explicitPass : accuracyPct >= 95;
  const rawTotal = raw.totalCases ?? raw.total_cases;
  const rawPassed = raw.passedCases ?? raw.passed_cases;
  const timestamp = raw.createdAt ?? raw.created_at ?? raw.timestamp ?? "";
  return {
    id: String(raw.id ?? raw.runId ?? `eval-run-${fallbackIndex + 1}`),
    accuracyPct: Number.isFinite(accuracyPct) ? accuracyPct : 0,
    avgFaithfulness: Number.isFinite(avgFaithfulness) ? avgFaithfulness : 0,
    avgRelevance: Number.isFinite(avgRelevance) ? avgRelevance : 0,
    passThresholdMet,
    totalCases: typeof rawTotal === "number" ? rawTotal : null,
    passedCases: typeof rawPassed === "number" ? rawPassed : null,
    judgeMode: String(raw.judgeMode ?? raw.mode ?? "golden-eval"),
    timestamp,
  };
}

function normalizeRagEvalRuns(payload: unknown): NormalizedRagEvalRun[] {
  if (!payload || typeof payload !== "object") {
    return Array.isArray(payload)
      ? (payload as RagEvalRun[]).map((item, idx) =>
          normalizeRagEvalRun(item, idx)
        )
      : [];
  }
  const obj = payload as Record<string, unknown>;
  const dataLayer =
    obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : null;

  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(obj.runs)
      ? obj.runs
      : Array.isArray(obj.data)
        ? obj.data
        : dataLayer && Array.isArray(dataLayer.runs)
          ? dataLayer.runs
          : null;

  if (list) {
    return (list as RagEvalRun[]).map((item, idx) =>
      normalizeRagEvalRun(item, idx)
    );
  }

  const singleCandidate = (dataLayer ?? obj) as RagEvalRun;
  if (
    singleCandidate &&
    (typeof singleCandidate.accuracyPct === "number" ||
      typeof singleCandidate.accuracy_pct === "number")
  ) {
    return [normalizeRagEvalRun(singleCandidate, 0)];
  }

  return [];
}

function normalizeProdEval(payload: unknown): NormalizedProdEval | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const obj = payload as Record<string, unknown>;
  const dataLayer =
    obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : null;

  const rawCandidate =
    obj.prodEval ??
    dataLayer?.prodEval ??
    obj.prod_eval ??
    dataLayer?.prod_eval ??
    null;

  if (!rawCandidate || typeof rawCandidate !== "object") {
    return null;
  }

  const raw = rawCandidate as RawProdEvalSummary;
  const sampleRate = Number(raw.sampleRate ?? raw.sample_rate ?? 0.1);
  const rollingAccuracyPct = Number(
    raw.rollingAccuracyPct ?? raw.rolling_accuracy_pct ?? 0
  );
  const totalSamples = Number(raw.totalSamples ?? raw.total_samples ?? 0);
  const passedSamples = Number(raw.passedSamples ?? raw.passed_samples ?? 0);
  const avgFaithfulness = Number(
    raw.avgFaithfulness ?? raw.avg_faithfulness ?? 0
  );
  const avgRelevance = Number(raw.avgRelevance ?? raw.avg_relevance ?? 0);

  return {
    sampleRate: Number.isFinite(sampleRate) ? sampleRate : 0.1,
    rollingAccuracyPct: Number.isFinite(rollingAccuracyPct)
      ? rollingAccuracyPct
      : 0,
    totalSamples: Number.isFinite(totalSamples) ? totalSamples : 0,
    passedSamples: Number.isFinite(passedSamples) ? passedSamples : 0,
    avgFaithfulness: Number.isFinite(avgFaithfulness) ? avgFaithfulness : 0,
    avgRelevance: Number.isFinite(avgRelevance) ? avgRelevance : 0,
  };
}

function parsePlanTier(value: unknown): AiPlanTier {
  const upper = String(value || "STANDARD").toUpperCase();
  if (upper === "FREE" || upper === "STANDARD" || upper === "ENTERPRISE") {
    return upper;
  }
  return "STANDARD";
}

function normalizeTenantPolicies(payload: unknown): NormalizedTenantPolicy[] {
  if (!payload) return [];
  const obj =
    typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  const dataLayer =
    obj?.data && typeof obj.data === "object" && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : null;

  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(obj?.policies)
      ? obj.policies
      : Array.isArray(obj?.data)
        ? obj.data
        : dataLayer && Array.isArray(dataLayer.policies)
          ? dataLayer.policies
          : [];

  return (list as RawTenantPolicy[])
    .map((item) => {
      const nestedPolicy =
        item.policy && typeof item.policy === "object"
          ? (item.policy as RawTenantPolicy)
          : null;
      const merged = nestedPolicy ? { ...item, ...nestedPolicy } : item;
      const planTier = parsePlanTier(
        merged.planTier ?? merged.plan_tier ?? merged.plan
      );
      const preset = PLAN_PRESETS[planTier];
      const tenantId = String(
        merged.tenantId ?? merged.tenant_id ?? ""
      ).trim();
      if (!tenantId) return null;

      const monthlyBudgetInr = Number(
        item.monthlyBudgetInr ??
          merged.monthlyBudgetInr ??
          merged.monthly_budget_inr ??
          preset.monthlyBudgetInr
      );
      const monthlySpentInr = Number(
        item.monthlySpentInr ??
          merged.monthlySpentInr ??
          merged.monthly_spent_inr ??
          0
      );
      const dailyCallLimit = Number(
        merged.dailyCallLimit ?? merged.daily_call_limit ?? preset.dailyCallLimit
      );
      const tpmLimit = Number(
        merged.tpmLimit ?? merged.tpm_limit ?? preset.tpmLimit
      );

      return {
        tenantId,
        tenantName:
          typeof (merged.tenantName ?? merged.tenant_name) === "string"
            ? String(merged.tenantName ?? merged.tenant_name)
            : null,
        planTier,
        monthlyBudgetInr: Number.isFinite(monthlyBudgetInr)
          ? monthlyBudgetInr
          : preset.monthlyBudgetInr,
        monthlySpentInr: Number.isFinite(monthlySpentInr) ? monthlySpentInr : 0,
        hardStopEnabled: Boolean(
          merged.hardStopEnabled ?? merged.hard_stop_enabled ?? true
        ),
        dailyCallLimit: Number.isFinite(dailyCallLimit)
          ? dailyCallLimit
          : preset.dailyCallLimit,
        tpmLimit: Number.isFinite(tpmLimit) ? tpmLimit : preset.tpmLimit,
        updatedAt: String(merged.updatedAt ?? merged.updated_at ?? ""),
      };
    })
    .filter((entry): entry is NormalizedTenantPolicy => entry !== null);
}

function getPlanBadgeClasses(planTier: AiPlanTier): string {
  if (planTier === "ENTERPRISE") {
    return "bg-indigo-50 text-indigo-700 border-indigo-200";
  }
  if (planTier === "STANDARD") {
    return "bg-blue-50 text-blue-700 border-blue-200";
  }
  return "bg-slate-100 text-slate-700 border-slate-200";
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

function getAlertSeverityClasses(severity: string): string {
  const upper = String(severity || "WARN").toUpperCase();
  if (upper === "CRITICAL") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-amber-50 text-amber-700 border-amber-200";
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
  const [alerts, setAlerts] = useState<SystemAlertItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [alertsAuditUnavailable, setAlertsAuditUnavailable] =
    useState<boolean>(false);
  const [evalRuns, setEvalRuns] = useState<NormalizedRagEvalRun[]>([]);
  const [prodEval, setProdEval] = useState<NormalizedProdEval | null>(null);
  const [ragEvalUnavailable, setRagEvalUnavailable] = useState<boolean>(false);
  const [tenantPolicies, setTenantPolicies] = useState<NormalizedTenantPolicy[]>(
    []
  );
  const [tenantPoliciesUnavailable, setTenantPoliciesUnavailable] =
    useState<boolean>(false);
  const [policyDrafts, setPolicyDrafts] = useState<
    Record<string, TenantPolicyDraft>
  >({});
  const [savingTenantId, setSavingTenantId] = useState<string | null>(null);
  const [newTenantId, setNewTenantId] = useState<string>("");
  const [newPlanTier, setNewPlanTier] = useState<AiPlanTier>("STANDARD");
  const [newBudgetInr, setNewBudgetInr] = useState<string>("5000");
  const [newHardStopEnabled, setNewHardStopEnabled] = useState<boolean>(true);
  const [savingNewPolicy, setSavingNewPolicy] = useState<boolean>(false);
  const [runningEval, setRunningEval] = useState<boolean>(false);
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
      const [
        telemetryRes,
        statsRes,
        dlqRes,
        alertsAuditRes,
        ragEvalRes,
        tenantPoliciesRes,
      ] = await Promise.all([
        fetch("/api/portals/ai/telemetry", { cache: "no-store" }),
        fetch("/api/portals/queues/stats", { cache: "no-store" }),
        fetch("/api/portals/queues/dlq", { cache: "no-store" }),
        fetch("/api/portals/telemetry/alerts-audit", {
          cache: "no-store",
        }).catch(() => null),
        fetch("/api/portals/rag/eval", {
          cache: "no-store",
        }).catch(() => null),
        fetch("/api/portals/telemetry/tenant-policies", {
          cache: "no-store",
        }).catch(() => null),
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

      if (alertsAuditRes && alertsAuditRes.ok) {
        try {
          const alertsAuditJson = await alertsAuditRes.json();
          const payload = alertsAuditJson?.data ?? alertsAuditJson ?? {};
          setAlerts(Array.isArray(payload.alerts) ? payload.alerts : []);
          setAuditLogs(
            Array.isArray(payload.auditLogs) ? payload.auditLogs : []
          );
          setAlertsAuditUnavailable(false);
        } catch {
          setAlerts([]);
          setAuditLogs([]);
          setAlertsAuditUnavailable(true);
        }
      } else {
        setAlerts([]);
        setAuditLogs([]);
        setAlertsAuditUnavailable(true);
      }

      if (ragEvalRes && ragEvalRes.ok) {
        try {
          const ragEvalJson = await ragEvalRes.json();
          setEvalRuns(normalizeRagEvalRuns(ragEvalJson));
          setProdEval(normalizeProdEval(ragEvalJson));
          setRagEvalUnavailable(false);
        } catch {
          setEvalRuns([]);
          setProdEval(null);
          setRagEvalUnavailable(true);
        }
      } else {
        setEvalRuns([]);
        setProdEval(null);
        setRagEvalUnavailable(true);
      }

      if (tenantPoliciesRes && tenantPoliciesRes.ok) {
        try {
          const policiesJson = await tenantPoliciesRes.json();
          const normalized = normalizeTenantPolicies(policiesJson);
          setTenantPolicies(normalized);
          const nextDrafts: Record<string, TenantPolicyDraft> = {};
          for (const item of normalized) {
            nextDrafts[item.tenantId] = {
              planTier: item.planTier,
              monthlyBudgetInr: String(item.monthlyBudgetInr),
              hardStopEnabled: item.hardStopEnabled,
            };
          }
          setPolicyDrafts(nextDrafts);
          setTenantPoliciesUnavailable(false);
        } catch {
          setTenantPolicies([]);
          setTenantPoliciesUnavailable(true);
        }
      } else {
        setTenantPolicies([]);
        setTenantPoliciesUnavailable(true);
      }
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

  const handleRunGoldenEval = async () => {
    setRunningEval(true);
    setActionMessage(null);
    setError(null);

    try {
      const res = await resilientFetch("/api/portals/rag/eval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        throw new Error(`Golden eval failed (${res.status})`);
      }
      const payload = await res.json().catch(() => null);
      const latest = payload ? normalizeRagEvalRuns(payload)[0] : undefined;
      if (latest) {
        setActionMessage(
          `Golden Dataset Eval completed: ${latest.accuracyPct.toFixed(1)}% accuracy (${latest.passThresholdMet ? "PASS >= 95%" : "FAIL < 95%"}).`
        );
      } else {
        setActionMessage("Golden Dataset Eval completed.");
      }
      await fetchAll(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to run Golden Dataset evaluation."
      );
    } finally {
      setRunningEval(false);
    }
  };

  const handleSaveTenantPolicy = async (
    tenantId: string,
    draft: TenantPolicyDraft,
    isQuickForm = false
  ) => {
    const cleanTenantId = tenantId.trim();
    if (!cleanTenantId) {
      setError("Please enter a Tenant / School ID before saving a policy.");
      return;
    }

    const parsedBudget = Number(draft.monthlyBudgetInr);
    if (!Number.isFinite(parsedBudget) || parsedBudget < 0) {
      setError("Monthly INR budget must be a valid non-negative number.");
      return;
    }

    if (isQuickForm) {
      setSavingNewPolicy(true);
    } else {
      setSavingTenantId(cleanTenantId);
    }
    setActionMessage(null);
    setError(null);

    try {
      const res = await resilientFetch("/api/portals/telemetry/tenant-policies", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: cleanTenantId,
          planTier: draft.planTier,
          monthlyBudgetInr: parsedBudget,
          hardStopEnabled: draft.hardStopEnabled,
        }),
      });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        throw new Error(
          errPayload?.message || `Failed to save tenant policy (${res.status})`
        );
      }
      setActionMessage(
        `Saved ${draft.planTier} AI policy for ${cleanTenantId} (₹${parsedBudget.toLocaleString()}/mo, Hard Stop ${draft.hardStopEnabled ? "ON" : "OFF"}).`
      );
      if (isQuickForm) {
        setNewTenantId("");
      }
      await fetchAll(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save tenant AI policy."
      );
    } finally {
      if (isQuickForm) {
        setSavingNewPolicy(false);
      } else {
        setSavingTenantId(null);
      }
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
  const latestEvalRun = evalRuns[0] ?? null;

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

      {/* 5. RAG Quality & Golden Dataset Eval (≥ 95% Target) */}
      <section
        aria-label="RAG Quality and Golden Dataset Eval"
        className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[#0052CC]" />
            <div>
              <h2 className="text-sm font-bold text-[#0B2447]">
                RAG Quality &amp; Golden Dataset Eval (≥ 95% Target)
              </h2>
              <p className="text-[11px] text-slate-500">
                Automated retrieval hit rate, faithfulness, and relevance checks
                across curated multilingual syllabus cases.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {latestEvalRun && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  latestEvalRun.passThresholdMet
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {latestEvalRun.passThresholdMet ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                {latestEvalRun.passThresholdMet
                  ? "PASS (>= 95%)"
                  : "FAIL (< 95%)"}
              </span>
            )}

            <button
              type="button"
              onClick={() => void handleRunGoldenEval()}
              disabled={runningEval || loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#0052CC] text-white hover:bg-[#0043A8] disabled:opacity-60 transition-colors"
            >
              <Play
                className={`w-3.5 h-3.5 ${runningEval ? "animate-pulse" : ""}`}
              />
              {runningEval ? "Running Eval..." : "Run Golden Eval"}
            </button>
          </div>
        </div>

        {/* Latest Eval Run Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-5 border-b border-slate-100 bg-slate-50/40">
          <div className="p-3.5 rounded-xl border border-slate-200 bg-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Accuracy %
            </p>
            <p className="text-2xl font-bold text-[#0B2447] mt-1">
              {loading
                ? "—"
                : latestEvalRun
                  ? `${latestEvalRun.accuracyPct.toFixed(1)}%`
                  : "—"}
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Avg Faithfulness
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {loading
                ? "—"
                : latestEvalRun
                  ? latestEvalRun.avgFaithfulness.toFixed(2)
                  : "—"}
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Avg Relevance
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {loading
                ? "—"
                : latestEvalRun
                  ? latestEvalRun.avgRelevance.toFixed(2)
                  : "—"}
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-col justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Gate Status (&gt;= 95%)
            </p>
            <div className="mt-1">
              {loading ? (
                <span className="text-2xl font-bold text-slate-900">—</span>
              ) : latestEvalRun ? (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                    latestEvalRun.passThresholdMet
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                  }`}
                >
                  {latestEvalRun.passThresholdMet ? "PASS" : "FAIL"}
                </span>
              ) : (
                <span className="text-xs font-medium text-slate-500">
                  {ragEvalUnavailable ? "Feed unavailable" : "No runs yet"}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Continuous Production Accuracy % */}
        <div className="px-5 py-4 border-b border-slate-100 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Continuous Production Accuracy %
              </h3>
            </div>
            {prodEval ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  {prodEval.passedSamples}/{prodEval.totalSamples} live samples
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {Math.round(prodEval.sampleRate * 100)}% sampling
                </span>
                {prodEval.totalSamples > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      prodEval.rollingAccuracyPct >= 95
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}
                  >
                    {prodEval.rollingAccuracyPct >= 95
                      ? "PROD PASS (>= 95%)"
                      : "PROD DRIFT (< 95%)"}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-slate-500">
                {ragEvalUnavailable
                  ? "Prod eval feed unavailable"
                  : "No live prod samples yet"}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/50">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Rolling Prod Accuracy
              </p>
              <p className="text-xl font-bold text-[#0B2447] mt-1">
                {loading
                  ? "—"
                  : prodEval && prodEval.totalSamples > 0
                    ? `${prodEval.rollingAccuracyPct.toFixed(1)}%`
                    : "—"}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/50">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Live Avg Faithfulness
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {loading
                  ? "—"
                  : prodEval && prodEval.totalSamples > 0
                    ? prodEval.avgFaithfulness.toFixed(2)
                    : "—"}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/50">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Live Avg Relevance
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {loading
                  ? "—"
                  : prodEval && prodEval.totalSamples > 0
                    ? prodEval.avgRelevance.toFixed(2)
                    : "—"}
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Run ID</th>
                <th className="py-3 px-4">Accuracy %</th>
                <th className="py-3 px-4">Avg Faithfulness</th>
                <th className="py-3 px-4">Avg Relevance</th>
                <th className="py-3 px-4">Cases</th>
                <th className="py-3 px-4">Status (&gt;= 95%)</th>
                <th className="py-3 px-4">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Loading RAG evaluation runs...
                  </td>
                </tr>
              ) : ragEvalUnavailable ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    RAG evaluation endpoint unavailable; continuing with core
                    telemetry.
                  </td>
                </tr>
              ) : evalRuns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No Golden Dataset evaluation runs recorded yet. Click
                    &ldquo;Run Golden Eval&rdquo; to execute the suite.
                  </td>
                </tr>
              ) : (
                evalRuns.map((run) => (
                  <tr
                    key={run.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {run.id}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {run.accuracyPct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {run.avgFaithfulness.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {run.avgRelevance.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {run.passedCases !== null && run.totalCases !== null
                        ? `${run.passedCases}/${run.totalCases}`
                        : "—"}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          run.passThresholdMet
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {run.passThresholdMet ? "PASS" : "FAIL"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                      {run.timestamp ? formatDateTime(run.timestamp) : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. Institution AI Plans & Monthly ₹ Budgets */}
      <section
        aria-label="Institution AI Plans and Monthly INR Budgets"
        className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#0052CC]" />
            <div>
              <h2 className="text-sm font-bold text-[#0B2447]">
                Institution AI Plans &amp; Monthly ₹ Budgets
              </h2>
              <p className="text-[11px] text-slate-500">
                Per-school AI plan tier, monthly INR spend vs. cap, and
                automatic 429 hard-stop enforcement.
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {tenantPoliciesUnavailable
              ? "Feed unavailable"
              : `${tenantPolicies.length} ${tenantPolicies.length === 1 ? "tenant" : "tenants"}`}
          </span>
        </div>

        {/* Quick Save / Upsert Tenant Policy Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSaveTenantPolicy(
              newTenantId,
              {
                planTier: newPlanTier,
                monthlyBudgetInr: newBudgetInr,
                hardStopEnabled: newHardStopEnabled,
              },
              true
            );
          }}
          className="px-5 py-4 border-b border-slate-100 bg-slate-50/60"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label
                htmlFor="new-tenant-id"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
              >
                Tenant / School ID
              </label>
              <input
                id="new-tenant-id"
                type="text"
                value={newTenantId}
                onChange={(e) => setNewTenantId(e.target.value)}
                placeholder="e.g. default or inst-1"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0052CC]/25"
              />
            </div>

            <div>
              <label
                htmlFor="new-plan-tier"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
              >
                Plan Tier
              </label>
              <select
                id="new-plan-tier"
                value={newPlanTier}
                onChange={(e) => {
                  const nextPlan = parsePlanTier(e.target.value);
                  setNewPlanTier(nextPlan);
                  setNewBudgetInr(
                    String(PLAN_PRESETS[nextPlan].monthlyBudgetInr)
                  );
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0052CC]/25"
              >
                <option value="FREE">FREE (₹500/mo)</option>
                <option value="STANDARD">STANDARD (₹5,000/mo)</option>
                <option value="ENTERPRISE">ENTERPRISE (₹50,000/mo)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="new-budget-inr"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
              >
                Monthly Budget (₹)
              </label>
              <input
                id="new-budget-inr"
                type="number"
                min={0}
                step="50"
                value={newBudgetInr}
                onChange={(e) => setNewBudgetInr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0052CC]/25"
              />
            </div>

            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Hard Stop (429)
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={newHardStopEnabled}
                onClick={() => setNewHardStopEnabled((prev) => !prev)}
                className={`w-full px-3 py-2 rounded-lg border text-xs font-bold transition-colors ${
                  newHardStopEnabled
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-slate-100 text-slate-600 border-slate-200"
                }`}
              >
                {newHardStopEnabled ? "Hard Stop: ON" : "Hard Stop: OFF"}
              </button>
            </div>

            <div>
              <button
                type="submit"
                disabled={savingNewPolicy || loading}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#0052CC] text-white hover:bg-[#0043A8] disabled:opacity-60 transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                {savingNewPolicy ? "Saving..." : "Save Policy"}
              </button>
            </div>
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Institution / Tenant</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Spent ₹ / Budget ₹</th>
                <th className="py-3 px-4">Budget Cap (₹)</th>
                <th className="py-3 px-4">Hard Stop</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Loading institution AI budget policies...
                  </td>
                </tr>
              ) : tenantPoliciesUnavailable ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Tenant policy endpoint unavailable; continuing with core
                    telemetry.
                  </td>
                </tr>
              ) : tenantPolicies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No institution AI budget policies configured yet. Use the
                    form above to assign a plan and monthly ₹ cap.
                  </td>
                </tr>
              ) : (
                tenantPolicies.map((policy) => {
                  const draft = policyDrafts[policy.tenantId] ?? {
                    planTier: policy.planTier,
                    monthlyBudgetInr: String(policy.monthlyBudgetInr),
                    hardStopEnabled: policy.hardStopEnabled,
                  };
                  const budgetValue = Math.max(
                    0,
                    Number(draft.monthlyBudgetInr) || policy.monthlyBudgetInr
                  );
                  const pct =
                    budgetValue > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (policy.monthlySpentInr / budgetValue) * 100
                          )
                        )
                      : policy.monthlySpentInr > 0
                        ? 100
                        : 0;
                  const barColor =
                    pct >= 95
                      ? "bg-rose-500"
                      : pct >= 75
                        ? "bg-amber-500"
                        : "bg-emerald-500";
                  const isSaving = savingTenantId === policy.tenantId;

                  return (
                    <tr
                      key={policy.tenantId}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-800">
                          {policy.tenantName || policy.tenantId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {policy.tenantName ? `${policy.tenantId} · ` : ""}
                          {policy.dailyCallLimit.toLocaleString()} calls/day ·{" "}
                          {(policy.tpmLimit / 1000).toFixed(0)}k TPM
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${getPlanBadgeClasses(
                              draft.planTier
                            )}`}
                          >
                            {draft.planTier}
                          </span>
                          <select
                            aria-label={`Plan for ${policy.tenantId}`}
                            value={draft.planTier}
                            onChange={(e) => {
                              const nextPlan = parsePlanTier(e.target.value);
                              setPolicyDrafts((prev) => ({
                                ...prev,
                                [policy.tenantId]: {
                                  ...draft,
                                  planTier: nextPlan,
                                  monthlyBudgetInr: String(
                                    PLAN_PRESETS[nextPlan].monthlyBudgetInr
                                  ),
                                },
                              }));
                            }}
                            className="px-2 py-1 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                          >
                            <option value="FREE">FREE</option>
                            <option value="STANDARD">STANDARD</option>
                            <option value="ENTERPRISE">ENTERPRISE</option>
                          </select>
                        </div>
                      </td>

                      <td className="py-3 px-4 min-w-[200px]">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 mb-1">
                          <span>
                            ₹{policy.monthlySpentInr.toFixed(2)} / ₹
                            {budgetValue.toLocaleString()}
                          </span>
                          <span className="text-slate-500">{pct}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden border border-slate-200">
                          <div
                            className={`h-full transition-all ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <input
                          type="number"
                          min={0}
                          step="50"
                          aria-label={`Monthly budget INR for ${policy.tenantId}`}
                          value={draft.monthlyBudgetInr}
                          onChange={(e) =>
                            setPolicyDrafts((prev) => ({
                              ...prev,
                              [policy.tenantId]: {
                                ...draft,
                                monthlyBudgetInr: e.target.value,
                              },
                            }))
                          }
                          className="w-28 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-xs font-mono text-slate-800"
                        />
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={draft.hardStopEnabled}
                          aria-label={`Hard Stop toggle for ${policy.tenantId}`}
                          onClick={() =>
                            setPolicyDrafts((prev) => ({
                              ...prev,
                              [policy.tenantId]: {
                                ...draft,
                                hardStopEnabled: !draft.hardStopEnabled,
                              },
                            }))
                          }
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                            draft.hardStopEnabled
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {draft.hardStopEnabled ? "ON" : "OFF"}
                        </button>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() =>
                            void handleSaveTenantPolicy(policy.tenantId, draft)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0052CC] text-white hover:bg-[#0043A8] disabled:opacity-60 transition-colors"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {isSaving ? "Saving..." : "Save"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 7. System Alerts */}
      <section
        aria-label="System Alerts"
        className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#0052CC]" />
            <h2 className="text-sm font-bold text-[#0B2447]">System Alerts</h2>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {alertsAuditUnavailable
              ? "Feed unavailable"
              : `${alerts.length} ${alerts.length === 1 ? "alert" : "alerts"}`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Message</th>
                <th className="py-3 px-4">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Loading system alerts...
                  </td>
                </tr>
              ) : alertsAuditUnavailable ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    System alerts endpoint unavailable; continuing with core
                    telemetry.
                  </td>
                </tr>
              ) : alerts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No active or recent system alerts.
                  </td>
                </tr>
              ) : (
                alerts.map((alert, idx) => {
                  const severity = String(alert.severity || "WARN").toUpperCase();
                  return (
                    <tr
                      key={alert.id ?? `${alert.code}-${alert.timestamp}-${idx}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getAlertSeverityClasses(
                            severity
                          )}`}
                        >
                          {severity}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {alert.code}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {alert.source}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-md break-words">
                        {alert.message}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {formatDateTime(alert.timestamp)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 8. Admin & System Audit Trail */}
      <section
        aria-label="Admin and System Audit Trail"
        className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#0052CC]" />
            <h2 className="text-sm font-bold text-[#0B2447]">
              Admin &amp; System Audit Trail
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {alertsAuditUnavailable
              ? "Feed unavailable"
              : `${auditLogs.length} ${auditLogs.length === 1 ? "entry" : "entries"}`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Actor Role</th>
                <th className="py-3 px-4">Resource Type</th>
                <th className="py-3 px-4">Resource ID</th>
                <th className="py-3 px-4">Request ID</th>
                <th className="py-3 px-4">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Loading audit trail...
                  </td>
                </tr>
              ) : alertsAuditUnavailable ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Audit trail endpoint unavailable; continuing with core
                    telemetry.
                  </td>
                </tr>
              ) : auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No admin or system audit events recorded yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((entry, idx) => {
                  const actorRole = entry.actorRole ?? entry.actor_role ?? "—";
                  const resourceType =
                    entry.resourceType ?? entry.resource_type ?? "—";
                  const resourceId =
                    entry.resourceId ?? entry.resource_id ?? "—";
                  const requestId = entry.requestId ?? entry.request_id ?? "—";
                  const timestamp =
                    entry.createdAt ?? entry.created_at ?? entry.timestamp ?? "";

                  return (
                    <tr
                      key={entry.id ?? `${entry.action}-${timestamp}-${idx}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {entry.action}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {actorRole}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {resourceType}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 max-w-[180px] truncate">
                        {resourceId}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500 max-w-[180px] truncate">
                        {requestId}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {timestamp ? formatDateTime(timestamp) : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
