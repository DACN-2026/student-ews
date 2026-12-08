"use client";

import { Users } from "lucide-react";
import Link from "next/link";
import TextLabel from "@/components/ui/TextLabel";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, hasApiData, peekApiData, invalidateApiCache } from "@/lib/api-client";
import { advisorPageTitle, facultyLabel } from "@/lib/user-role";
import { percentLabel } from "@/lib/percent";
import { readApiJson } from "@/lib/api-data";
import LoadingState, { LoadingIndicator } from "@/components/ui/LoadingState";
import { WARNING_TAB_HREF } from "@/lib/settings-tabs";
import { outdatedNotice } from "@/lib/warning-recalculation";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import Tabs, { TabItem } from "@/components/ui/Tabs";
import dynamic from "next/dynamic";
const WarningAssessmentListModal = dynamic(() => import("@/components/warnings/WarningAssessmentListModal"), { loading: () => <LoadingState variant="detail" label="Đang tải danh sách sinh viên…" /> });
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/authStore";
import TermSelect from "@/components/TermSelect";
import WarningQueueTab, { type QueueSummary } from "@/components/warnings/WarningQueueTab";
import WarningClassesTab from "@/components/warnings/WarningClassesTab";
import { EMPTY_QUEUE_FILTERS, queueFiltersToSearch, type QueueFilters } from "@/lib/warning-queue";
import { useTermChoice } from "@/lib/use-term-choice";
import { formatTermParam, latestOptionLabel, termTitle } from "@/lib/term-choice";
import { warningPeriodView } from "@/lib/assessment-period-view";
import type { WarningBusinessStatus } from "@/lib/intervention-workflow";
import { decimal } from "@/lib/format-number";
import { TermTick } from "@/components/students/TermTick";

// ────────────────────────────────────────────────────────────────────────────
// TYPES
// ────────────────────────────────────────────────────────────────────────────

type ReportTab = "overview" | "classes" | "queue";

type InterventionSummary = QueueSummary;

type WarningReport = {
  hasCompletedOfficialRun: boolean;
  evaluationState: { hasCompletedOfficialRun: boolean; persistedResultCount: number; persistedInsufficientDataCount: number; noPersistedResultCount: number; excludedStandingCount?: number };
  items: Array<Record<string, ApiData>>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: {
    students: number;
    evaluated: number;
    available: number;
    termGpaAvailable: number;
    cumulativeGpaAvailable: number;
    unassessed: number;
    high: number;
    medium: number;
    safe: number;
    businessStatus: Record<WarningBusinessStatus, number>;
  };
  policy: { name: string; displayName: string; evaluationScope: string; configured: boolean };
  mode?: { configuredPolicy?: { name: string; version: number } | null };
  latestPeriod: { academicTermId: string; label: string; academicYear: string; termCode: string; termGpaAvailable: number } | null;
  trend: Array<{ label: string; high: number; medium: number; evaluated: number; available: number; termGpaAvailable: number }>;
  classBreakdown: Array<{ classCode: string; className: string; totalStudents: number; evaluated: number; normal: number; partialNoRisk: number; monitoring: number; highRisk: number; verifyRequired: number; insufficientData: number; high: number; medium: number; warningStudents: number; warningRate: number }>;
  reportContext?: { hasCompletedOfficialRun: boolean; persistedResultCount: number; persistedInsufficientDataCount: number; noPersistedResultCount: number; isSummer: boolean; classification: string; participantStudents: number; scopedStudents: number; coverage: number; note: string | null };
  filterOptions?: { terms: Array<{ value: string; label: string; isSummer: boolean; gradesFinalizedAt: string | null }> };
};

// ────────────────────────────────────────────────────────────────────────────
// BUSINESS LABEL MAPS
// ────────────────────────────────────────────────────────────────────────────

// ────────────────────────────────────────────────────────────────────────────
// UTILITY COMPONENTS
// ────────────────────────────────────────────────────────────────────────────

function SummaryCard({ label, value, color = "slate", onClick }: { label: string; value: number; color?: string; onClick?: () => void }) {
  const colorMap: Record<string, string> = {
    blue: "border-blue-200 bg-blue-50/40 text-blue-700",
    amber: "border-amber-200 bg-amber-50/40 text-amber-700",
    red: "border-red-200 bg-red-50/40 text-red-700",
    green: "border-green-200 bg-green-50/40 text-green-700",
    slate: "border-slate-200 bg-slate-50/40 text-slate-700",
  };
  const cls = colorMap[color] || colorMap.slate;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`text-left p-4 border rounded-2xl shadow-xs transition ${cls} ${onClick ? "hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]" : ""}`}
    >
      <span className="text-xs uppercase font-bold block tracking-wider">{label}</span>
      <span className="text-2xl font-bold font-mono mt-1 block">{value}</span>
    </Tag>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// PIE & BAR CHART TOOLTIP (kept from original)
// ────────────────────────────────────────────────────────────────────────────

type PieTooltipProps = {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; payload?: { name?: string; value?: number; color?: string } }>;
  totalStudents: number;
};

function WarningPieTooltip({ active, payload, totalStudents }: PieTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const entry = payload[0];
  const item = entry.payload;
  const name = item?.name || entry.name || "";
  const value = Number(item?.value ?? entry.value ?? 0);
  const color = item?.color || "#64748B";
  const total = totalStudents > 0 ? totalStudents : 1;
  const percent = decimal((value / total) * 100, 1);
  return (
    <div className="bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 shadow-xl text-xs space-y-1.5 min-w-[180px] pointer-events-none">
      <div className="flex items-center gap-2">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
        <span className="font-semibold text-slate-800 leading-tight">{name}</span>
      </div>
      <div className="flex items-baseline justify-between gap-3 pt-1 border-t border-slate-100">
        <span className="text-slate-500 text-xs">Số sinh viên:</span>
        <span className="font-mono text-sm font-bold text-slate-900">{value} SV</span>
      </div>
      <div className="flex items-baseline justify-between gap-3 text-xs text-slate-500">
        <span>Tỷ lệ:</span>
        <span className="font-mono font-semibold text-slate-700">{percent}%</span>
      </div>
    </div>
  );
}

type TrendTooltipProps = {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string; payload?: { evaluated?: number; available?: number } }>;
  label?: string;
};

function WarningTrendTooltip({ active, payload, label }: TrendTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const evaluated = Number(payload[0]?.payload?.evaluated ?? 0);
  return (
    <div className="bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 shadow-xl text-xs space-y-2 min-w-[180px] pointer-events-none">
      <div className="font-bold text-slate-900 pb-1 border-b border-slate-100 flex items-center justify-between">
        <span>{label}</span>
        <span className="text-xs text-slate-400 font-normal">Học kỳ</span>
      </div>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
              <span>{entry.name}</span>
            </div>
            <span className="font-mono font-bold text-slate-900">{entry.value} SV</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100 text-xs text-slate-500">
        <span>Được đánh giá</span>
        <span className="font-mono font-semibold text-slate-700">{evaluated} SV</span>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ────────────────────────────────────────────────────────────────────────────

/** On a phone each count is one row, so all three are on the first screen. */
const KPI_CARD = "rounded-2xl border p-4 shadow-xs max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-3 max-sm:p-3";

export default function ReportsPage() {
  return (
    <Suspense fallback={<LoadingState variant="page" label="Đang tải báo cáo cảnh báo học tập…" />}>
      <ReportsContent />
    </Suspense>
  );
}

function ReportsContent() {
  const router = useRouter();
  const { user, can, status: authStatus } = useAuthStore();
  const isClassAdvisor = user?.role === "CLASS_ADVISOR";
  const isFacultyManager = user?.role === "FACULTY_BOARD";
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const isBoard = isFacultyManager || isSystemAdmin;

  // Tab state. null: the address has not been read yet. "": it names no tab, so the role decides.
  const [requested, setActiveTab] = useState<ReportTab | "" | null>(null);
  // An advisor comes to contact students; the Faculty board and administrators to see the whole picture.
  const activeTab: ReportTab = requested || (isClassAdvisor ? "queue" : "overview");

  // ─── OVERVIEW STATE ──────────────────────────────────────────────────────
  const [overviewLoading, setOverviewLoading] = useState(() => !hasApiData("/api/v1/reports/academic-warnings?pageSize=20"));
  const [report, setReport] = useState<WarningReport | null>(() => peekApiData("/api/v1/reports/academic-warnings?pageSize=20", true));
  const [loadError, setLoadError] = useState("");
  const term = useTermChoice();
  const selectedTermId = term.selected?.id ?? "";
  const summerSelected = Boolean(term.selected?.isSummer);
  const termReady = term.ready;
  // The term choice the report on screen was loaded for.
  const [reportSelection, setReportSelection] = useState("");
  const summaryTermRef = useRef(report?.latestPeriod?.academicTermId || "");
  const summaryRequestRef = useRef(0);
  const overviewRequestRef = useRef(0);
  const overviewController = useRef<AbortController | null>(null);
  const summaryController = useRef<AbortController | null>(null);
  const [summary, setSummary] = useState<InterventionSummary | null>(() => report?.latestPeriod ? peekApiData(`/api/v1/academic-warnings/interventions/summary?academicTermId=${report.latestPeriod.academicTermId}`, true) : null);
  const [summaryLoading, setSummaryLoading] = useState(() => !report?.latestPeriod || !hasApiData(`/api/v1/academic-warnings/interventions/summary?academicTermId=${report.latestPeriod.academicTermId}`));
  const [assessmentListOpen, setAssessmentListOpen] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  // Opening this page only reads; evaluations run with data updates, threshold changes and term finalization.
  const authReady = authStatus !== "idle" && authStatus !== "loading";


  const loadSummary = useCallback(async (termIdOverride?: string) => {
    // Without a term (a summer term was chosen) the counts that belong to no term are still read.
    const termId = termIdOverride ?? summaryTermRef.current;
    summaryController.current?.abort();
    const controller = new AbortController();
    summaryController.current = controller;
    const requestId = ++summaryRequestRef.current;
    const endpoint = `/api/v1/academic-warnings/interventions/summary${termId ? `?academicTermId=${termId}` : ""}`;
    await Promise.resolve();
    try {
      setSummaryLoading(!hasApiData(endpoint));
      setSummaryError("");
      const res = await apiFetch(endpoint, { signal: controller.signal });
      if (controller.signal.aborted || requestId !== summaryRequestRef.current) return;
      if (res.status === 403) { setSummary(null); throw new Error("Không có quyền xem tổng hợp công việc can thiệp."); }
      const nextSummary = await readApiJson<InterventionSummary>(res);
      if (!controller.signal.aborted && requestId === summaryRequestRef.current) setSummary(nextSummary);
    } catch (error) {
      if (controller.signal.aborted || requestId !== summaryRequestRef.current) return;
      setSummaryError(error instanceof Error ? error.message : "Không thể tải tổng hợp công việc can thiệp.");
    } finally {
      if (!controller.signal.aborted && requestId === summaryRequestRef.current) setSummaryLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async (termIdOverride?: string) => {
    overviewController.current?.abort();
    const controller = new AbortController();
    overviewController.current = controller;
    const requestId = ++overviewRequestRef.current;
    await Promise.resolve();
    try {
      setLoadError("");
      const params = new URLSearchParams({ pageSize: "20" });
      const termId = termIdOverride ?? selectedTermId;
      if (termId) params.set("academicTermId", termId);
      setOverviewLoading(!hasApiData(`/api/v1/reports/academic-warnings?${params.toString()}`));
      const response = await apiFetch(`/api/v1/reports/academic-warnings?${params.toString()}`, { signal: controller.signal });
      if (controller.signal.aborted || requestId !== overviewRequestRef.current) return;
      if (response.status === 403) { setReport(null); setSummary(null); throw new Error("403: Forbidden"); }
      const nextReport = await readApiJson<WarningReport>(response);
      if (controller.signal.aborted || requestId !== overviewRequestRef.current) return;
      setReport(nextReport);
      setReportSelection(termId);
      summaryTermRef.current = nextReport.latestPeriod?.academicTermId || "";
      if (summaryTermRef.current) void loadSummary(summaryTermRef.current);
      else { setSummary(null); setSummaryLoading(false); }
    } catch (error) {
      if (!controller.signal.aborted && requestId === overviewRequestRef.current) setLoadError(error instanceof Error ? error.message : "Không thể tải báo cáo");
    } finally {
      if (!controller.signal.aborted && requestId === overviewRequestRef.current) setOverviewLoading(false);
    }
  }, [selectedTermId, loadSummary]);

  // ─── EFFECTS ─────────────────────────────────────────────────────────────
  // Summer is never assessed, so there is no report to ask for.
  useEffect(() => {
    if (!authReady || !termReady) return;
    queueMicrotask(() => {
      if (!summerSelected) return void loadOverview();
      summaryTermRef.current = "";
      void loadSummary("");
    });
  }, [loadOverview, loadSummary, authReady, termReady, summerSelected]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get("tab");
    const requestedCaseId = params.get("caseId");
    queueMicrotask(() => {
      if (requestedTab === "overview" || requestedTab === "classes" || requestedTab === "queue") setActiveTab(requestedTab);
      // The signals tab is now part of the student list, so its old links open that list.
      else if (requestedTab === "signals" || requestedTab === "history" || (requestedCaseId && /^(signal-)?[0-9a-f-]{36}$/i.test(requestedCaseId))) setActiveTab("queue");
      else setActiveTab("");
    });
  }, []);

  useEffect(() => () => {
    overviewController.current?.abort();
    summaryController.current?.abort();
  }, []);

  // ─── HANDLERS ────────────────────────────────────────────────────────────

  const reloadOverview = () => { invalidateApiCache(); void loadOverview(); void loadSummary(); };

  // ────────────────────────────────────────────────────────────────────────
  // TABS CONFIG
  // ────────────────────────────────────────────────────────────────────────

  const tabItems: TabItem[] = useMemo(() => {
    const items: TabItem[] = [
      {
        id: "overview",
        label: "Tổng quan",
        icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>,
      },
      // Which class has which advisor is for the Faculty board and administrators; advisors see only their own students.
      ...((isFacultyManager || isSystemAdmin) ? [{
        id: "classes",
        label: "Danh sách lớp",
        icon: <Users size={14} aria-hidden="true" />,
      }] : []),
      {
        id: "queue",
        label: "Danh sách sinh viên",
        icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>,
      },
    ];
    return items;
  }, [isFacultyManager, isSystemAdmin]);

  // ────────────────────────────────────────────────────────────────────────
  // AUTH CHECK
  // ────────────────────────────────────────────────────────────────────────

  if (authStatus !== "loading" && authStatus !== "idle" && !can("academic_warning.read")) {
    return <ForbiddenState />;
  }
  if (loadError && loadError.includes("403")) {
    return <ForbiddenState />;
  }

  // ────────────────────────────────────────────────────────────────────────
  // HELPERS
  // ────────────────────────────────────────────────────────────────────────

  const pageTitle = isClassAdvisor
    ? advisorPageTitle("Cảnh báo học tập", user?.className)
    : isFacultyManager
    ? "Cảnh báo học tập Khoa"
    : "Cảnh báo học tập";

  const scopeBadgeText = isClassAdvisor
    ? null
    : isFacultyManager
    ? `Phạm vi: ${facultyLabel(user?.facultyCode)}`
    : null;

  const advisorClassCount = report?.classBreakdown?.length ?? (user?.className ? 1 : 0);
  const hideClassContext = isClassAdvisor && advisorClassCount <= 1;

  const otherTermShown = Boolean(loadError && report && reportSelection !== selectedTermId);
  // Figures loaded for another choice are not this term's, so they stay hidden until its report arrives.
  const awaitingTerm = !termReady || (!loadError && reportSelection !== selectedTermId);
  // Students whose result is only short of data were assessed too.
  const periodView = warningPeriodView(term.selected, awaitingTerm || otherTermShown || !report ? null
    : Math.max(report.counts.evaluated, report.evaluationState.persistedResultCount));
  const summerAnchor = periodView.kind === "SUMMER" ? periodView.anchor : null;
  const totalStudents = report?.counts.students ?? 0;
  const evaluatedStudents = report?.counts.evaluated ?? 0;
  const highRiskCount = report?.counts.high ?? 0;
  const monitoringCount = report?.counts.medium ?? 0;
  const normalCount = Math.max(0, evaluatedStudents - highRiskCount - monitoringCount);
  const insufficientCount = Math.max(0, totalStudents - evaluatedStudents);
  const openQueue = (filters: Partial<QueueFilters> = {}) => {
    const params = queueFiltersToSearch({ ...EMPTY_QUEUE_FILTERS, ...filters }, window.location.search);
    params.set("tab", "queue");
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    setActiveTab("queue");
  };
  // An advisor who opens the address of the classes tab lands on the student list.
  const shownTab: ReportTab = activeTab === "classes" && authReady && !isBoard ? "queue" : activeTab;
  // The lists read their filters from the address, so none is drawn before it is known.
  const tabReady = requested !== null && authReady;
  const changeTab = (id: ReportTab) => {
    const params = new URLSearchParams(window.location.search);
    params.set("tab", id);
    if (id !== "queue") for (const key of ["dismissal", "level", "contacted", "classId", "signal", "q", "sort", "page", "caseId"]) params.delete(key);
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    setActiveTab(id);
  };

  const distributionChartData = (() => {
    if (!report) return [];
    const data = [
      { name: "Chưa ghi nhận nguy cơ", value: normalCount, color: "#16A34A" },
      { name: "Cần chú ý", value: monitoringCount, color: "#F59E0B" },
      { name: "Nguy cơ cao", value: highRiskCount, color: "#DC2626" },
    ];
    if (insufficientCount > 0) {
      data.push({ name: "Chưa được phân loại", value: insufficientCount, color: "#94A3B8" });
    }
    return data.filter((d) => d.value > 0);
  })();

  // ────────────────────────────────────────────────────────────────────────
  // RENDER
  // ────────────────────────────────────────────────────────────────────────

  return (
    <div className="p-4 sm:p-6 space-y-3 sm:space-y-5 max-w-7xl mx-auto">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>{pageTitle}</h1>
          {scopeBadgeText && (
            <TextLabel className="mt-1 inline-flex items-center text-xs font-medium text-emerald-700">
              {scopeBadgeText}
            </TextLabel>
          )}
        </div>
      </header>

      {/* Tabs */}
      <Tabs wrap tabs={tabItems} activeTab={shownTab} onChange={(id) => changeTab(id as ReportTab)} />

      {tabReady && summary?.outdatedResults && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
          {outdatedNotice(summary.outdatedResults.label, null).message}{" "}
          {can("academic_warning.policy.manage")
            ? <Link href={WARNING_TAB_HREF} className="font-semibold underline">Tính lại ở Cấu hình cảnh báo</Link>
            : "Số liệu có thể đổi sau khi quản trị viên tính lại."}
        </p>
      )}

      {!tabReady && <LoadingState variant="page" label="Đang tải báo cáo cảnh báo học tập…" />}

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 1: TỔNG QUAN
      ═══════════════════════════════════════════════════════════════════ */}
      {tabReady && shownTab === "overview" && (
        <div className="space-y-3 sm:space-y-6">
          {/* Term selection */}
          <div className="flex flex-wrap items-center gap-2">
            <TermSelect id="report-term" label="Kỳ thống kê" options={term.options} value={term.value} state={term.state} onChange={term.select} onRetry={term.retry}
              latestLabel={latestOptionLabel(term.value || awaitingTerm || otherTermShown ? null : report?.latestPeriod)} />
          </div>
          {summerSelected ? (
            <div role="status" className="rounded-2xl border border-slate-200 bg-white px-5 py-6 text-sm text-slate-700 shadow-xs">
              <p>Học kỳ hè không xét cảnh báo.{summerAnchor ? ` Xét theo kỳ chính ${termTitle(summerAnchor)}.` : ""}</p>
              {summerAnchor && (
                <button type="button" onClick={() => term.select(formatTermParam(summerAnchor))} className="mt-3 rounded-xl bg-[var(--color-primary)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer">Xem {termTitle(summerAnchor)}</button>
              )}
            </div>
          ) : !termReady && term.state === "failed" ? null : (
            <>
          {overviewLoading && report && !awaitingTerm && <LoadingIndicator label="Đang cập nhật báo cáo…" />}
          {loadError && report && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{otherTermShown ? "Chưa tải được kỳ đã chọn. " : ""}{loadError}<button type="button" onClick={reloadOverview} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button></p>}
          {awaitingTerm || (overviewLoading && !report) ? (
            <LoadingState variant="page" label="Đang tải báo cáo cảnh báo học tập…" />
          ) : !report ? (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
              {loadError || "Chưa có dữ liệu báo cáo."}
              <button type="button" onClick={reloadOverview} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
            </div>
          ) : (
            <>
              {!otherTermShown && (
                <>
                  {periodView.kind === "UNEVALUATED" && (
                    <section aria-label="Tổng hợp kết quả đánh giá" className="space-y-3">
                      <p role="status" className="text-xs text-slate-600"><strong className="text-slate-900">{report.latestPeriod?.label}</strong> chưa có kết quả đánh giá cảnh báo.</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        {["Chưa ghi nhận nguy cơ", "Cần chú ý", "Nguy cơ cao"].map(label => (
                          <div key={label} className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs">
                            <div className="mb-1.5 text-xs font-semibold text-slate-700 tracking-wide">{label}</div>
                            <div className="text-lg font-bold text-slate-500">{periodView.message}</div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {periodView.kind !== "UNEVALUATED" && !report.hasCompletedOfficialRun && !(isClassAdvisor && !user?.className) && (
                    <div role="status" className="rounded-2xl border border-slate-200 bg-white px-5 py-6 shadow-xs">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600" aria-hidden="true">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg>
                        </span>
                        <div>
                          <h2 className="text-sm font-bold text-slate-900">Chưa có đợt đánh giá cảnh báo học tập nào được hoàn tất.</h2>
                          <p className="mt-1 text-xs leading-5 text-slate-600">
                            Kết quả một học kỳ được tính khi cập nhật dữ liệu, sau khi Trường đã có đăng ký học phần của học kỳ sau. Mỗi kỳ được lưu riêng và hiển thị trong lịch sử của từng sinh viên.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* B. EVALUATION SUMMARY */}
                  {periodView.kind !== "UNEVALUATED" && report.hasCompletedOfficialRun && (
                    <section aria-label="Tổng hợp kết quả đánh giá" className="space-y-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="text-xs text-slate-500 font-medium">
                          <span className="font-bold text-slate-900 font-mono text-sm">{evaluatedStudents}</span> / <span className="font-mono">{totalStudents}</span>{totalStudents > 0 && <span className="text-slate-400 font-mono"> ({percentLabel(evaluatedStudents, totalStudents)})</span>} sinh viên có kết quả phân loại · {report.latestPeriod?.label} <span className="text-slate-400 max-sm:hidden">(gồm cả người đang nghỉ học, không gồm người đã rời lớp)</span>
                        </div>
                      </div>

                      {/* ONLY 3 primary KPI cards */}
                      <p className="text-xs text-slate-600 max-sm:hidden"><strong className="font-mono text-slate-900">{monitoringCount + highRiskCount}</strong> sinh viên có nguy cơ = {monitoringCount} cần chú ý + {highRiskCount} nguy cơ cao. Đánh giá theo các tiêu chí có đủ dữ liệu của học kỳ này.</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3.5">
                        {/* 🟢 Bình thường */}
                        <div className={`${KPI_CARD} bg-emerald-50/40 border-emerald-200/80 transition`}>
                          <div className="flex items-center gap-2 mb-1.5 max-sm:mb-0">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                            <span className="text-xs font-semibold text-emerald-800 tracking-wide">Chưa ghi nhận nguy cơ</span>
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold font-mono text-emerald-700 tracking-tight">
                            {normalCount}
                          </div>
                          <div className="mt-1 text-xs text-emerald-600/90 font-medium max-sm:hidden">
                            {evaluatedStudents > 0 ? `${percentLabel(normalCount, evaluatedStudents)} số SV đã đánh giá` : "—"}
                          </div>
                        </div>

                        {/* 🟡 Cần chú ý */}
                        <button
                          type="button"
                          onClick={() => openQueue({ businessStatus: "MONITORING" })}
                          className={`${KPI_CARD} text-left bg-amber-50/40 border-amber-200/80 transition hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 group max-sm:w-full`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5 max-sm:mb-0 max-sm:flex-col max-sm:items-start max-sm:gap-0.5">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                              <span className="text-xs font-semibold text-amber-800 tracking-wide">Cần chú ý</span>
                            </div>
                            <span className="text-xs text-amber-600 font-semibold group-hover:underline flex items-center gap-0.5">
                              Xem danh sách →
                            </span>
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold font-mono text-amber-700 tracking-tight">
                            {monitoringCount}
                          </div>
                          <div className="mt-1 text-xs text-amber-600/90 font-medium max-sm:hidden">
                            {evaluatedStudents > 0 ? `${percentLabel(monitoringCount, evaluatedStudents)} số SV đã đánh giá` : "—"}
                          </div>
                        </button>

                        {/* 🔴 Nguy cơ cao */}
                        <button
                          type="button"
                          onClick={() => openQueue({ businessStatus: "HIGH_RISK_OR_VERIFY" })}
                          className={`${KPI_CARD} text-left bg-red-50/40 border-red-200/80 transition hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 group max-sm:w-full`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5 max-sm:mb-0 max-sm:flex-col max-sm:items-start max-sm:gap-0.5">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                              <span className="text-xs font-semibold text-red-800 tracking-wide">Nguy cơ cao</span>
                            </div>
                            <span className="text-xs text-red-600 font-semibold group-hover:underline flex items-center gap-0.5">
                              Xem danh sách →
                            </span>
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold font-mono text-red-700 tracking-tight">
                            {highRiskCount}
                          </div>
                          <div className="mt-1 text-xs text-red-600/90 font-medium max-sm:hidden">
                            {evaluatedStudents > 0 ? `${percentLabel(highRiskCount, evaluatedStudents)} số SV đã đánh giá` : "—"}
                          </div>
                        </button>
                      </div>

                      {/* Small neutral notice for insufficient data */}
                      {insufficientCount > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                          <div>
                            <p><strong className="font-mono text-slate-900">{insufficientCount}</strong> sinh viên không phân mức trong học kỳ này.</p>
                            <p className="mt-1 text-xs leading-5">{(report.evaluationState.excludedStandingCount || 0) > 0 && `${report.evaluationState.excludedStandingCount} nghỉ được chấp thuận hoặc ngoài phạm vi kỳ đánh giá. `}{report.evaluationState.noPersistedResultCount - (report.evaluationState.excludedStandingCount || 0) > 0 && `${report.evaluationState.noPersistedResultCount - (report.evaluationState.excludedStandingCount || 0)} chưa có kết quả đánh giá. `}{report.evaluationState.persistedInsufficientDataCount > 0 && `${report.evaluationState.persistedInsufficientDataCount} có kết quả nhưng thiếu dữ liệu. `}Nhóm này chưa được tính vào ba mức nguy cơ phía trên.</p>
                          </div>
                          <button type="button" aria-haspopup="dialog" onClick={() => setAssessmentListOpen(true)} className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] cursor-pointer">Xem {insufficientCount} sinh viên →</button>
                        </div>
                      )}
                    </section>
                  )}

                  {/* C. CHARTS */}
                  {report.hasCompletedOfficialRun && (
                    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
                        <div className="flex items-center justify-between mb-4">
                          <div>
                            <h2 className="font-bold text-slate-900 text-sm" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                              Phân bố mức cảnh báo
                            </h2>
                            <p className="text-xs text-slate-400">Theo {report.latestPeriod?.label || "kỳ gần nhất"}</p>
                          </div>
                        </div>
                        <div className="h-[230px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={distributionChartData}
                                cx="50%"
                                cy="50%"
                                innerRadius={55}
                                outerRadius={85}
                                paddingAngle={3}
                                dataKey="value"
                              >
                                {distributionChartData.map((entry, i) => (
                                  <Cell key={`cell-${i}`} fill={entry.color} />
                                ))}
                              </Pie>
                              <Tooltip content={<WarningPieTooltip totalStudents={report.counts.students} />} />
                              <Legend wrapperStyle={{ fontSize: 12 }} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
                        <div className="flex items-center justify-between mb-4">
                          <div>
                            <h2 className="font-bold text-slate-900 text-sm" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                              Xu hướng cảnh báo theo học kỳ
                            </h2>
                            <p className="text-xs text-slate-400">Chỉ gồm các học kỳ có đủ những khóa đang xét</p>
                          </div>
                        </div>
                        <div className="h-[230px] w-full">
                          {report.trend.length ? (
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={report.trend.map((point) => ({ ...point, term: point.label.replace(" ", " • ") }))} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                <XAxis dataKey="term" tick={TermTick} interval={0} height={40} tickLine={false} axisLine={false} />
                                <YAxis tick={{ fontSize: 12, fill: "#64748B" }} tickLine={false} axisLine={false} />
                                <Tooltip content={<WarningTrendTooltip />} />
                                <Legend wrapperStyle={{ fontSize: 12 }} />
                                <Bar dataKey="high" name="Nguy cơ cao" fill="#DC2626" radius={[3, 3, 0, 0]} maxBarSize={56} />
                                <Bar dataKey="medium" name="Cần chú ý" fill="#F59E0B" radius={[3, 3, 0, 0]} maxBarSize={56} />
                              </BarChart>
                            </ResponsiveContainer>
                          ) : (
                            <div className="h-full grid place-items-center text-xs text-slate-400">Chưa có dữ liệu GPA theo kỳ.</div>
                          )}
                        </div>
                      </div>
                    </section>
                  )}

                  {/* E. Liên hệ sinh viên */}
                  {periodView.kind !== "UNEVALUATED" && summary && summary.academicTermId === report.latestPeriod?.academicTermId && (
                    <section aria-label="Liên hệ sinh viên" className="space-y-3 pt-2">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>Liên hệ sinh viên</h2>
                          <p className="text-xs leading-5 text-slate-500">{summary.total ? `${summary.total} sinh viên cần liên hệ sau điểm ${report.latestPeriod?.label}; đã liên hệ ${summary.contacted}.` : "Chưa có sinh viên nào cần liên hệ."}</p>
                        </div>
                        <button type="button" onClick={() => openQueue()} className="cursor-pointer text-xs font-semibold text-[var(--color-primary)] hover:underline">Đến danh sách</button>
                      </div>
                      {summary.total > 0 && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <SummaryCard label="Cần xét thôi học · theo quyết định" value={summary.dismissal.decided} color="red" onClick={() => openQueue({ dismissal: "DECIDED" })} />
                        <SummaryCard label="Cần xét thôi học · dự kiến" value={summary.dismissal.expected} color="amber" onClick={() => openQueue({ dismissal: "EXPECTED" })} />
                        <SummaryCard label="Chưa liên hệ" value={Math.max(0, summary.total - summary.contacted)} color="blue" onClick={() => openQueue({ contacted: "false" })} />
                        <SummaryCard label="Đã liên hệ" value={summary.contacted} color="green" onClick={() => openQueue({ contacted: "true" })} />
                      </div>}
                    </section>
                  )}
                  {!summaryLoading && summaryError && (
                    <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                      {summaryError}
                      <button type="button" onClick={() => { invalidateApiCache(); void loadSummary(); }} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
                    </div>
                  )}
                  {summaryLoading && (!summary || summary.academicTermId !== report.latestPeriod?.academicTermId) && (
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <div key={i} className="h-20 rounded-2xl bg-slate-100 animate-pulse" />
                      ))}
                    </div>
                  )}

                </>
              )}

              {/* Policy & Coverage Banner (Subtle administrative metadata) */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-bold text-slate-800">Chính sách cảnh báo:</span>
                    <span className="font-medium text-slate-700">{report.policy.name} — Theo dõi sớm, đối chiếu Quyết định 600</span>
                    <span className="text-slate-300">•</span>
                    <span className="font-semibold text-slate-600">Phạm vi:</span>
                    <TextLabel className="inline-flex items-center text-xs font-medium text-slate-700">
                      {report.policy?.evaluationScope || "Chỉ xét tiêu chí có đủ dữ liệu"}
                    </TextLabel>
                  </div>
                  <p className="text-slate-500 text-xs leading-relaxed">
                    Mục tiêu: Phát hiện sinh viên cần hỗ trợ để tránh cảnh báo học vụ. Mức nguy cơ nội bộ và trạng thái đối chiếu Quyết định 600 được hiển thị riêng; kết quả không phải quyết định cảnh báo học vụ.
                  </p>
                </div>
                {can("academic_warning.policy.manage") && (
                  <button
                    type="button"
                    onClick={() => router.push(WARNING_TAB_HREF)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg font-semibold text-xs transition cursor-pointer shadow-2xs self-start md:self-center"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                    <span>Cấu hình chính sách</span>
                  </button>
                )}
              </div>
            </>
          )}
            </>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 2: DANH SÁCH SINH VIÊN
      ═══════════════════════════════════════════════════════════════════ */}
      {tabReady && shownTab === "classes" && isBoard && (
        <WarningClassesTab
          termId={summary?.academicTermId || ""}
          termLabel={report?.latestPeriod?.label || "kỳ đã chọn"}
          summary={summary}
          onOpenClass={code => openQueue({ classId: code })}
          onChanged={() => void loadSummary()}
        />
      )}

      {tabReady && shownTab === "queue" && (
        <WarningQueueTab
          termId={summary?.academicTermId || ""}
          termLabel={report?.latestPeriod?.label || "kỳ đã chọn"}
          summary={summary}
          isBoard={isBoard}
          hideClassContext={hideClassContext}
          onBackToClasses={() => changeTab("classes")}
          onChanged={() => void loadSummary()}
        />
      )}

      {assessmentListOpen && report?.latestPeriod && <WarningAssessmentListModal academicTermId={report.latestPeriod.academicTermId} periodLabel={report.latestPeriod.label} onClose={() => setAssessmentListOpen(false)} />}
    </div>
  );
}
