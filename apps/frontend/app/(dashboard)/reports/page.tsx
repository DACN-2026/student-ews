"use client";

import TableAction from "@/components/ui/TableAction";
import { BellRing, ClipboardPen, Eye, History, Play, type LucideIcon } from "lucide-react";
import TextLabel from "@/components/ui/TextLabel";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, hasApiData, peekApiData, invalidateApiCache } from "@/lib/api-client";
import { advisorPageTitle } from "@/lib/user-role";
import { percentLabel } from "@/lib/percent";
import { readApiJson } from "@/lib/api-data";
import { classFilterOptions } from "@/lib/class-filter-options";
import LoadingState, { LoadingIndicator } from "@/components/ui/LoadingState";
import { useRouter } from "next/navigation";
import { WARNING_TAB_HREF } from "@/lib/settings-tabs";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import Tabs, { TabItem } from "@/components/ui/Tabs";
import FilterBar from "@/components/ui/FilterBar";
import DataTable, { Column } from "@/components/ui/DataTable";
import SlideOverDrawer from "@/components/ui/SlideOverDrawer";
import dynamic from "next/dynamic";
const WarningCaseWorkspace = dynamic(() => import("@/components/warnings/WarningCaseWorkspace"), { loading: () => <LoadingState variant="detail" label="Đang tải hồ sơ can thiệp…" /> });
const WarningAssessmentListModal = dynamic(() => import("@/components/warnings/WarningAssessmentListModal"), { loading: () => <LoadingState variant="detail" label="Đang tải danh sách sinh viên…" /> });
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useAuthStore } from "@/stores/authStore";
import type { WarningHistoryEvent } from "@/lib/warning-history";
import TermSelect from "@/components/TermSelect";
import EarlySignals from "@/components/warnings/EarlySignals";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { advisorGapText, advisorText, closeResultText } from "@/lib/intervention-queue";
import Link from "next/link";
import { useTermChoice } from "@/lib/use-term-choice";
import { formatTermParam, termTitle } from "@/lib/term-choice";
import { warningPeriodView, warningsExportable } from "@/lib/assessment-period-view";
import { INTERVENTION_STATUS_LABELS, type WarningBusinessStatus } from "@/lib/intervention-workflow";

// ────────────────────────────────────────────────────────────────────────────
// TYPES
// ────────────────────────────────────────────────────────────────────────────

type ReportTab = "overview" | "queue" | "signals" | "history";

type InterventionStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "ESCALATED" | "REOPENED";

interface InterventionCaseItem {
  caseId: string;
  episodeKey: string;
  student: {
    id: string;
    studentCode: string | null;
    fullName: string | null;
    classId: string | null;
    classCode: string | null;
    className: string | null;
    programCode: string | null;
  };
  latestBusinessStatus: WarningBusinessStatus | null;
  regulatoryAssessment?: "BREACHED" | "NOT_BREACHED" | "UNRESOLVED";
  regulatoryCoverage?: string | null;
  interventionStatus: InterventionStatus;
  latestWarningRunId: string | null;
  latestWarningResultId: string | null;
  assessmentAcademicTermId: string | null;
  lastDetectedAt: string | null;
  nextFollowUpAt: string | null;
  overdue: boolean;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  reasons?: string[];
  advisorName?: string | null;
  afterSummer?: string | null;
  phone?: string;
}

interface InterventionListResponse {
  canViewPhone?: boolean;
  items: InterventionCaseItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface InterventionSummary {
  total: number;
  studentCount: number;
  academicTermId: string | null;
  allPeriods: { total: number; studentCount: number; otherPeriodCases: number; otherPeriodStudents: number; unlinkedCases: number };
  history: { total: number; studentCount: number; resolved: number; unlinkedCases: number };
  closable: number;
  classesWithoutAdvisor?: Array<{ classCode: string; studentCount: number }>;
  open: number;
  inProgress: number;
  resolved: number;
  escalated: number;
  reopened: number;
  overdue: number;
  highRisk: number;
  verifyRequired: number;
  byClass?: Array<{
    classId: string;
    classCode: string | null;
    open: number;
    inProgress: number;
    overdue: number;
    highRisk: number;
    verifyRequired: number;
  }>;
}

interface WarningReason {
  reasonCode: string;
  severity: string;
  title: string | null;
  observedValue: string | number | null;
  thresholdValue: string | number | null;
  nearThreshold: boolean;
  thresholdBreached: boolean;
  sourceType: string | null;
  articleReference: string | null;
  notEvaluatedReason: string | null;
  details: Record<string, ApiData>;
}

interface InterventionCaseDetail {
  case: InterventionCaseItem;
  currentWarning: {
    resultId: string;
    businessStatus: string;
    regulatoryCoverage: string | null;
    ruleResults: ApiData;
    reasons: WarningReason[];
  } | null;
  history: WarningHistoryEvent[];
  activities: Array<{
    eventId: string;
    interventionType: string | null;
    occurredAt: string | null;
    content: string | null;
    result: string | null;
    note: string | null;
    nextFollowUpAt: string | null;
    actor: { userId: string; displayName: string | null } | null;
    createdAt: string;
  }>;
}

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

const BUSINESS_STATUS_LABELS: Record<string, string> = {
  NORMAL: "Bình thường",
  PARTIAL_NO_RISK: "Bình thường",
  MONITORING: "Cần chú ý",
  HIGH_RISK: "Nguy cơ cao",
  VERIFY_REQUIRED: "Nguy cơ cao",
  INSUFFICIENT_DATA: "Chưa đủ dữ liệu",
  NOT_APPLICABLE: "Không thuộc phạm vi đánh giá kỳ này",
};

const BUSINESS_STATUS_STYLE: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  NORMAL: { bg: "bg-emerald-50/60", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },
  PARTIAL_NO_RISK: { bg: "bg-emerald-50/60", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },
  MONITORING: { bg: "bg-amber-50/60", text: "text-amber-700", border: "border-amber-200", dot: "bg-amber-500" },
  HIGH_RISK: { bg: "bg-red-50/60", text: "text-red-700", border: "border-red-200", dot: "bg-red-500" },
  VERIFY_REQUIRED: { bg: "bg-red-50/60", text: "text-red-700", border: "border-red-200", dot: "bg-red-500" },
  INSUFFICIENT_DATA: { bg: "bg-slate-50", text: "text-slate-600", border: "border-slate-200", dot: "bg-slate-400" },
};

const INTERVENTION_STATUS_STYLE: Record<string, { bg: string; text: string; border: string }> = {
  OPEN: { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-200" },
  IN_PROGRESS: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
  RESOLVED: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200" },
  ESCALATED: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
  REOPENED: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
};

// ────────────────────────────────────────────────────────────────────────────
// UTILITY COMPONENTS
// ────────────────────────────────────────────────────────────────────────────

function RegulatoryStatus({ record }: { record: InterventionCaseItem }) {
  return <div className="max-w-44 text-xs leading-5 text-slate-700"><span>{record.regulatoryAssessment === "BREACHED" ? "Chạm ngưỡng QĐ600" : record.regulatoryAssessment === "NOT_BREACHED" ? "Chưa chạm ngưỡng QĐ600" : "Chưa đối chiếu đủ"}</span>{record.regulatoryCoverage === "PARTIAL" && <p className="text-xs text-slate-500">Còn tiêu chí chưa đánh giá</p>}</div>;
}

function BusinessStatusBadge({ status }: { status: string | null }) {
  const isVerify = status === "VERIFY_REQUIRED";
  const s = BUSINESS_STATUS_STYLE[status || ""] || BUSINESS_STATUS_STYLE.INSUFFICIENT_DATA;
  const label = BUSINESS_STATUS_LABELS[status || ""] || "Chưa xác định";
  const description = isVerify
    ? "Dữ liệu SEWS cho thấy sinh viên đã chạm một tiêu chí định lượng trong chính sách đang đánh giá; cần cán bộ kiểm tra trước khi có kết luận học vụ."
    : undefined;
  return (
    <TextLabel title={description} className={`inline-flex items-center gap-1.5    text-xs font-medium  ${s.bg} ${s.text} ${s.border}`}>

      <span>{label}</span>
      {isVerify && (
        <span className="text-xs opacity-75 font-normal ml-0.5" title="Cần xác minh">
          (Cần xác minh)
        </span>
      )}
    </TextLabel>
  );
}

function InterventionStatusBadge({ status }: { status: string }) {
  const s = INTERVENTION_STATUS_STYLE[status] || INTERVENTION_STATUS_STYLE.OPEN;
  const label = INTERVENTION_STATUS_LABELS[status] || status;
  return (
    <TextLabel className={`inline-flex items-center gap-1    text-xs font-semibold  ${s.bg} ${s.text} ${s.border}`}>
      {label}
    </TextLabel>
  );
}

function OverdueBadge() {
  return (
    <TextLabel className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">

      Quá hạn theo dõi
    </TextLabel>
  );
}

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

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-14 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-slate-300">
        <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
      <span>{message}</span>
    </div>
  );
}

function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return <LoadingState rows={rows} />;
}

const formatDateTime = (v?: string | null) => {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const formatDate = (v?: string | null) => {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("vi-VN");
};

function getActionCTA(status: string): { label: string; icon: LucideIcon; tone: "emerald" | "slate" } {
  switch (status) {
    case "OPEN": return { label: "Xử lý", icon: ClipboardPen, tone: "emerald" };
    case "IN_PROGRESS":
    case "REOPENED": return { label: "Tiếp tục", icon: Play, tone: "emerald" };
    case "ESCALATED": return { label: "Xem", icon: Eye, tone: "slate" };
    case "RESOLVED": return { label: "Xem lịch sử", icon: History, tone: "slate" };
    default: return { label: "Xem", icon: Eye, tone: "slate" };
  }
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
  const percent = ((value / total) * 100).toFixed(1);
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
  const available = Number(payload[0]?.payload?.available ?? 0);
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
        <span>Đủ dữ liệu phân loại</span>
        <span className="font-mono font-semibold text-slate-700">{evaluated} SV</span>
      </div>
      <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
        <span>Có dữ liệu trong kỳ</span>
        <span className="font-mono font-semibold text-slate-700">{available} SV</span>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ────────────────────────────────────────────────────────────────────────────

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

  // Tab state
  const [activeTab, setActiveTab] = useState<ReportTab>("overview");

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
  const queueController = useRef<AbortController | null>(null);
  const historyController = useRef<AbortController | null>(null);
  const [summary, setSummary] = useState<InterventionSummary | null>(() => report?.latestPeriod ? peekApiData(`/api/v1/academic-warnings/interventions/summary?academicTermId=${report.latestPeriod.academicTermId}`, true) : null);
  const [summaryLoading, setSummaryLoading] = useState(() => !report?.latestPeriod || !hasApiData(`/api/v1/academic-warnings/interventions/summary?academicTermId=${report.latestPeriod.academicTermId}`));
  const [assessmentListOpen, setAssessmentListOpen] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  // Opening this page only reads; evaluations run with data updates, threshold changes and term finalization.
  const authReady = authStatus !== "idle" && authStatus !== "loading";

  // Export state
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const [exportError, setExportError] = useState("");

  // ─── QUEUE STATE ─────────────────────────────────────────────────────────
  const [queueData, setQueueData] = useState<InterventionListResponse | null>(() => peekApiData("/api/v1/academic-warnings/interventions?page=1&pageSize=20"));
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState("");
  const [queuePage, setQueuePage] = useState(1);
  const [queueFilters, setQueueFilters] = useState<{
    view: "" | "closable";
    status: string;
    businessStatus: string;
    classId: string;
    academicTermId: string;
    overdue: string;
    search: string;
  }>({ view: "", status: "", businessStatus: "", classId: "", academicTermId: "", overdue: "", search: "" });
  const [queueSearch, setQueueSearch] = useState("");
  const queueSearchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [picked, setPicked] = useState<{ source: InterventionListResponse | null; ids: string[] }>({ source: null, ids: [] });
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeResult, setCloseResult] = useState<{ text: string; failed: boolean } | null>(null);

  // ─── HISTORY STATE ───────────────────────────────────────────────────────
  const [historyData, setHistoryData] = useState<InterventionListResponse | null>(() => peekApiData("/api/v1/academic-warnings/interventions?page=1&pageSize=20&status=RESOLVED&view=history"));
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyFilters, setHistoryFilters] = useState<{
    businessStatus: string;
    classId: string;
    academicTermId: string;
    search: string;
  }>({ businessStatus: "", classId: "", academicTermId: "", search: "" });
  const [historySearch, setHistorySearch] = useState("");
  const historySearchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ─── DRAWER STATE ────────────────────────────────────────────────────────
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSuspended, setDrawerSuspended] = useState(false);
  const drawerActionsRef = useRef<HTMLElement>(null);
  const drawerOverlayRef = useRef<HTMLDivElement>(null);
  const drawerLoadController = useRef<AbortController | null>(null);
  const [drawerCaseId, setDrawerCaseId] = useState<string | null>(null);
  const [drawerDetail, setDrawerDetail] = useState<InterventionCaseDetail | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState("");
  const [drawerErrorKind, setDrawerErrorKind] = useState<"" | "forbidden" | "not-found" | "api">("");

  const loadSummary = useCallback(async (termIdOverride?: string) => {
    const termId = termIdOverride ?? summaryTermRef.current;
    if (!termId) return;
    summaryController.current?.abort();
    const controller = new AbortController();
    summaryController.current = controller;
    const requestId = ++summaryRequestRef.current;
    const endpoint = `/api/v1/academic-warnings/interventions/summary?academicTermId=${termId}`;
    await Promise.resolve();
    try {
      setSummaryLoading(!hasApiData(endpoint));
      setSummaryError("");
      const res = await apiFetch(endpoint, { signal: controller.signal });
      if (controller.signal.aborted || requestId !== summaryRequestRef.current) return;
      if (res.status === 403) { setSummary(null); throw new Error("Không có quyền xem tổng hợp công việc can thiệp."); }
      if (!res.ok) throw new Error("Không thể tải tổng hợp công việc can thiệp.");
      const nextSummary: InterventionSummary = await res.json();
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

  const loadQueue = useCallback(async (page: number, filters: typeof queueFilters) => {
    queueController.current?.abort();
    const controller = new AbortController();
    queueController.current = controller;
    await Promise.resolve();
    try {
      setQueueError("");
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (filters.view) params.set("view", filters.view);
      if (filters.status) params.set("status", filters.status);
      if (filters.businessStatus) params.set("businessStatus", filters.businessStatus);
      if (filters.classId) params.set("classId", filters.classId);
      if (filters.academicTermId) params.set("academicTermId", filters.academicTermId);
      if (filters.overdue === "true") params.set("overdue", "true");
      if (filters.search.trim()) params.set("search", filters.search.trim());
      setQueueLoading(!hasApiData(`/api/v1/academic-warnings/interventions?${params.toString()}`));
      const res = await apiFetch(`/api/v1/academic-warnings/interventions?${params.toString()}`, { signal: controller.signal });
      if (res.status === 403) throw new Error("Không có quyền xem danh sách can thiệp này.");
      if (!res.ok) throw new Error("Không thể tải danh sách can thiệp");
      const data: InterventionListResponse = await res.json();
      if (!controller.signal.aborted) setQueueData(data);
    } catch (error) {
      if (!controller.signal.aborted) setQueueError(error instanceof Error ? error.message : "Lỗi tải dữ liệu");
    } finally {
      if (!controller.signal.aborted) setQueueLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async (page: number, filters: typeof historyFilters) => {
    historyController.current?.abort();
    const controller = new AbortController();
    historyController.current = controller;
    await Promise.resolve();
    try {
      setHistoryError("");
      const params = new URLSearchParams({ page: String(page), pageSize: "20", status: "RESOLVED", view: "history" });
      if (filters.businessStatus) params.set("businessStatus", filters.businessStatus);
      if (filters.classId) params.set("classId", filters.classId);
      if (filters.academicTermId) params.set("academicTermId", filters.academicTermId);
      if (filters.search.trim()) params.set("search", filters.search.trim());
      setHistoryLoading(!hasApiData(`/api/v1/academic-warnings/interventions?${params.toString()}`));
      const res = await apiFetch(`/api/v1/academic-warnings/interventions?${params.toString()}`, { signal: controller.signal });
      if (res.status === 403) throw new Error("Không có quyền xem lịch sử can thiệp này.");
      if (!res.ok) throw new Error("Không thể tải lịch sử can thiệp");
      const data: InterventionListResponse = await res.json();
      if (!controller.signal.aborted) setHistoryData(data);
    } catch (error) {
      if (!controller.signal.aborted) setHistoryError(error instanceof Error ? error.message : "Lỗi tải dữ liệu");
    } finally {
      if (!controller.signal.aborted) setHistoryLoading(false);
    }
  }, []);

  const loadDrawerDetail = useCallback(async (caseId: string) => {
    drawerLoadController.current?.abort();
    const controller = new AbortController();
    drawerLoadController.current = controller;
    await Promise.resolve();
    try {
      setDrawerLoading(true);
      setDrawerError("");
      setDrawerErrorKind("");
      const res = await apiFetch(`/api/v1/academic-warnings/interventions/${caseId}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (res.status === 403) {
        setDrawerErrorKind("forbidden");
        throw new Error("Bạn không có quyền xem hồ sơ can thiệp này.");
      }
      if (res.status === 404) {
        setDrawerErrorKind("not-found");
        throw new Error("Không tìm thấy hồ sơ can thiệp hoặc hồ sơ nằm ngoài phạm vi dữ liệu của bạn.");
      }
      if (!res.ok) throw new Error("Lỗi tải chi tiết can thiệp");
      const detail: InterventionCaseDetail = await res.json();
      if (!controller.signal.aborted) setDrawerDetail(detail);
    } catch (error) {
      if (controller.signal.aborted) return;
      setDrawerErrorKind((current) => current || "api");
      setDrawerError(error instanceof Error ? error.message : "Lỗi tải dữ liệu");
    } finally {
      if (!controller.signal.aborted) setDrawerLoading(false);
    }
  }, []);

  // ─── EFFECTS ─────────────────────────────────────────────────────────────
  // Summer is never assessed, so there is no report to ask for.
  useEffect(() => {
    if (authReady && termReady && !summerSelected) queueMicrotask(() => void loadOverview());
  }, [loadOverview, authReady, termReady, summerSelected]);

  useEffect(() => {
    if (activeTab === "queue" && authReady) queueMicrotask(() => void loadQueue(queuePage, queueFilters));
  }, [activeTab, queuePage, queueFilters, loadQueue, authReady]);

  useEffect(() => {
    if (activeTab === "history" && authReady) queueMicrotask(() => void loadHistory(historyPage, historyFilters));
  }, [activeTab, historyPage, historyFilters, loadHistory, authReady]);

  useEffect(() => {
    if (drawerCaseId && authReady) queueMicrotask(() => void loadDrawerDetail(drawerCaseId));
  }, [drawerCaseId, loadDrawerDetail, authReady]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get("tab");
    const requestedCaseId = params.get("caseId");
    queueMicrotask(() => {
      if (requestedTab === "overview" || requestedTab === "queue" || requestedTab === "signals" || requestedTab === "history") {
        setActiveTab(requestedTab);
      }
      if (requestedCaseId && /^[0-9a-f-]{36}$/i.test(requestedCaseId)) {
        setDrawerLoading(true);
        setDrawerCaseId(requestedCaseId);
        setDrawerOpen(true);
      }
    });
  }, []);

  useEffect(() => () => {
    overviewController.current?.abort();
    summaryController.current?.abort();
    queueController.current?.abort();
    historyController.current?.abort();
    drawerLoadController.current?.abort();
    if (queueSearchDebounce.current) clearTimeout(queueSearchDebounce.current);
    if (historySearchDebounce.current) clearTimeout(historySearchDebounce.current);
  }, []);

  // ─── HANDLERS ────────────────────────────────────────────────────────────

  const openDrawer = (caseId: string) => {
    drawerLoadController.current?.abort();
    setDrawerLoading(true);
    setDrawerSuspended(false);
    setDrawerCaseId(caseId);
    setDrawerDetail(null);
    setDrawerError("");
    setDrawerErrorKind("");
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    drawerLoadController.current?.abort();
    setDrawerSuspended(false);
    setDrawerOpen(false);
    setDrawerCaseId(null);
    setDrawerDetail(null);
    const params = new URLSearchParams(window.location.search);
    if (params.has("caseId")) {
      params.delete("caseId");
      window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params.toString()}` : ""}`);
    }
  };

  const reloadOverview = () => { invalidateApiCache(); void loadOverview(); void loadSummary(); };

  const handleExport = async (format: "xlsx" | "pdf") => {
    try {
      setExporting(format);
      setExportError("");
      const type = "warnings";
      const params = new URLSearchParams({ format, type });
      if (selectedTermId) params.set("academicTermId", selectedTermId);
      const response = await apiFetch(`/api/v1/reports/export?${params.toString()}`);
      if (!response.ok) { const p = await response.json().catch(() => null); throw new Error(p?.error?.message || "Không thể tạo file báo cáo"); }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      const disposition = response.headers.get("content-disposition") || "";
      const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      link.download = encodedName ? decodeURIComponent(encodedName) : `bao_cao.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Không thể xuất báo cáo");
    } finally {
      setExporting(null);
    }
  };

  // ────────────────────────────────────────────────────────────────────────
  // QUEUE SEARCH with debounce
  // ────────────────────────────────────────────────────────────────────────
  const handleQueueSearch = (value: string) => {
    setQueueSearch(value);
    if (queueSearchDebounce.current) clearTimeout(queueSearchDebounce.current);
    queueSearchDebounce.current = setTimeout(() => {
      setQueueFilters(prev => ({ ...prev, search: value }));
      setQueuePage(1);
    }, 350);
  };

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
      {
        id: "queue",
        label: "Cần can thiệp",
        icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>,
      },
      {
        id: "signals",
        label: "Tín hiệu sớm",
        icon: <BellRing size={14} aria-hidden="true" />,
      },
      {
        id: "history",
        label: "Lịch sử can thiệp",
        icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>,
      },
    ];
    return items;
  }, []);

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
    ? `Phạm vi: ${user?.facultyCode ? `Khoa ${user.facultyCode}` : "Phạm vi Khoa"}`
    : null;

  const classOptions = classFilterOptions([
    ...(summary?.byClass ?? []),
    ...(report?.classBreakdown ?? []),
    ...[...(queueData?.items ?? []), ...(historyData?.items ?? [])].map((item) => item.student),
  ]);

  const academicTermOptions = (report?.filterOptions?.terms || []).map((term) => ({
    value: term.value,
    label: term.label,
  }));

  const advisorClassCount = report?.classBreakdown?.length ?? (user?.className ? 1 : 0);
  const hideClassContext = isClassAdvisor && advisorClassCount <= 1;
  const activeQueueFilterCount = Object.entries(queueFilters)
    .filter(([key, value]) => key !== "search" && key !== "view" && Boolean(value)).length + (queueFilters.search ? 1 : 0);
  const activeHistoryFilterCount = Object.entries(historyFilters)
    .filter(([key, value]) => key !== "search" && Boolean(value)).length + (historyFilters.search ? 1 : 0);

  const drawerCase = drawerDetail?.case;
  const otherTermShown = Boolean(loadError && report && reportSelection !== selectedTermId);
  // Figures loaded for another choice are not this term's, so they stay hidden until its report arrives.
  const awaitingTerm = !termReady || (!loadError && reportSelection !== selectedTermId);
  const periodView = warningPeriodView(term.selected, awaitingTerm || otherTermShown ? null : report?.counts.evaluated ?? null);
  const summerAnchor = periodView.kind === "SUMMER" ? periodView.anchor : null;
  const totalStudents = report?.counts.students ?? 0;
  const evaluatedStudents = report?.counts.evaluated ?? 0;
  const highRiskCount = report?.counts.high ?? 0;
  const monitoringCount = report?.counts.medium ?? 0;
  const normalCount = Math.max(0, evaluatedStudents - highRiskCount - monitoringCount);
  const insufficientCount = Math.max(0, totalStudents - evaluatedStudents);
  const openOverviewQueue = (filters: Partial<typeof queueFilters> = {}, allPeriods = false) => {
    if (queueSearchDebounce.current) clearTimeout(queueSearchDebounce.current);
    setQueueSearch("");
    setQueuePage(1);
    setQueueFilters({ view: "", status: "", businessStatus: "", classId: "", academicTermId: allPeriods ? "" : report?.latestPeriod?.academicTermId || "", overdue: "", search: "", ...filters });
    setActiveTab("queue");
  };
  // Each list starts unfiltered, so the number on "Chờ đóng" is what it shows.
  const showQueueView = (view: "" | "closable") => {
    if (view === queueFilters.view) return;
    if (queueSearchDebounce.current) clearTimeout(queueSearchDebounce.current);
    setQueueSearch("");
    setQueuePage(1);
    setCloseResult(null);
    setQueueData(null);
    setQueueLoading(true);
    setQueueFilters({ view, status: "", businessStatus: "", classId: "", academicTermId: "", overdue: "", search: "" });
  };

  // A selection belongs to the list it was made on; a reloaded or filtered list starts empty.
  const pickedCases = picked.source === queueData ? picked.ids : [];
  const pickCases = (ids: string[]) => setPicked({ source: queueData, ids });
  const pageCases = queueData?.items.map((item) => item.caseId) ?? [];
  const pagePicked = pageCases.length > 0 && pageCases.every((caseId) => pickedCases.includes(caseId));
  const canBulkClose = queueFilters.view === "closable" && (isSystemAdmin || isClassAdvisor) && can("academic_warning.action.update");
  const advisorGap = advisorGapText(summary?.classesWithoutAdvisor ?? []);
  const closeCases = async () => {
    setClosing(true);
    try {
      const response = await apiFetch("/api/v1/academic-warnings/interventions/close", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseIds: pickedCases }),
      });
      const result = await readApiJson<{ closed: string[]; skipped: Array<{ reason: string }> }>(response);
      setCloseResult({ text: closeResultText(result), failed: false });
    } catch (error) {
      setCloseResult({ text: error instanceof Error ? error.message : "Không thể đóng các hồ sơ đã chọn.", failed: true });
    } finally {
      setClosing(false);
      setConfirmingClose(false);
      // Some cases may be closed even when the request failed part way, so both are read again.
      setPicked({ source: null, ids: [] });
      void loadSummary();
      if (queuePage !== 1) setQueuePage(1);
      else void loadQueue(1, queueFilters);
    }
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
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--color-primary)]" />
            <span className="text-xs font-semibold text-[var(--color-primary)] uppercase tracking-wider">
              {activeTab !== "signals" && !summerSelected && !awaitingTerm && report?.latestPeriod && !otherTermShown ? `Kỳ đánh giá: ${report.latestPeriod.label}` : "Hệ thống cảnh báo sớm"}
            </span>
            {scopeBadgeText && (
              <>
                <span className="text-slate-300">•</span>
                <TextLabel className="inline-flex items-center text-xs font-medium text-emerald-700 lowercase first-letter:uppercase">
                  {scopeBadgeText}
                </TextLabel>
              </>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>{pageTitle}</h1>
        </div>
      </header>

      {/* Tabs */}
      <Tabs tabs={tabItems} activeTab={activeTab} onChange={(id) => setActiveTab(id as ReportTab)} />

      {activeTab === "signals" && <EarlySignals />}

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 1: TỔNG QUAN
      ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Term selection and Export controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TermSelect id="report-term" label="Kỳ thống kê" options={term.options} value={term.value} state={term.state} onChange={term.select} onRetry={term.retry} />
            {warningsExportable(periodView) && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(exporting) || awaitingTerm || !report}
                  onClick={() => void handleExport("xlsx")}
                  className="px-3.5 py-2 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50 active:scale-[0.98] transition bg-white disabled:opacity-50 cursor-pointer shadow-2xs"
                >
                  {exporting === "xlsx" ? "Đang tạo..." : "Xuất Excel"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(exporting) || awaitingTerm || !report}
                  onClick={() => void handleExport("pdf")}
                  className="px-3.5 py-2 bg-[var(--color-primary)] text-white text-xs font-semibold rounded-xl hover:opacity-90 active:scale-[0.98] transition disabled:opacity-50 cursor-pointer shadow-2xs"
                >
                  {exporting === "pdf" ? "Đang tạo..." : "Xuất PDF"}
                </button>
              </div>
            )}
          </div>
          {exportError && warningsExportable(periodView) && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {exportError}
            </div>
          )}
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
              {/* Policy & Coverage Banner (Subtle administrative metadata) */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-bold text-slate-800">Chính sách cảnh báo:</span>
                    <span className="font-medium text-slate-700">{report.policy.name} — Theo dõi sớm, đối chiếu QĐ600</span>
                    <span className="text-slate-300">•</span>
                    <span className="font-semibold text-slate-600">Phạm vi:</span>
                    <TextLabel className="inline-flex items-center text-xs font-medium text-slate-700">
                      {report.policy?.evaluationScope || "Đánh giá một phần"}
                    </TextLabel>
                  </div>
                  <p className="text-slate-500 text-xs leading-relaxed">
                    Mục tiêu: Phát hiện sinh viên cần hỗ trợ để tránh cảnh báo học vụ. Mức nguy cơ nội bộ và trạng thái đối chiếu QĐ600 được hiển thị riêng; kết quả không phải quyết định cảnh báo học vụ.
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
                            Kết quả có sau khi học kỳ chính được chốt điểm. Mỗi kỳ được lưu riêng và hiển thị trong lịch sử của từng sinh viên.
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
                          <span className="font-bold text-slate-900 font-mono text-sm">{evaluatedStudents}</span> / <span className="font-mono">{totalStudents}</span>{totalStudents > 0 && <span className="text-slate-400 font-mono"> ({percentLabel(evaluatedStudents, totalStudents)})</span>} sinh viên có kết quả phân loại · {report.latestPeriod?.label} <span className="text-slate-400">(gồm cả người đang nghỉ học, không gồm người đã rời lớp)</span>
                        </div>
                      </div>

                      {/* ONLY 3 primary KPI cards */}
                      <p className="text-xs text-slate-600"><strong className="font-mono text-slate-900">{monitoringCount + highRiskCount}</strong> sinh viên có nguy cơ = {monitoringCount} cần chú ý + {highRiskCount} nguy cơ cao. Đánh giá theo các tiêu chí có đủ dữ liệu của học kỳ này.</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        {/* 🟢 Bình thường */}
                        <div className="p-4 bg-emerald-50/40 border border-emerald-200/80 rounded-2xl shadow-xs transition">
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                            <span className="text-xs font-semibold text-emerald-800 tracking-wide">Chưa ghi nhận nguy cơ</span>
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold font-mono text-emerald-700 tracking-tight">
                            {normalCount}
                          </div>
                          <div className="mt-1 text-xs text-emerald-600/90 font-medium">
                            {evaluatedStudents > 0 ? `${percentLabel(normalCount, evaluatedStudents)} số SV đã đánh giá` : "—"}
                          </div>
                        </div>

                        {/* 🟡 Cần chú ý */}
                        <button
                          type="button"
                          onClick={() => openOverviewQueue({ businessStatus: "MONITORING" })}
                          className="text-left p-4 bg-amber-50/40 border border-amber-200/80 rounded-2xl shadow-xs transition hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 group"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                              <span className="text-xs font-semibold text-amber-800 tracking-wide">Cần chú ý</span>
                            </div>
                            <span className="text-xs text-amber-600 font-semibold group-hover:underline flex items-center gap-0.5">
                              Xem DS →
                            </span>
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold font-mono text-amber-700 tracking-tight">
                            {monitoringCount}
                          </div>
                          <div className="mt-1 text-xs text-amber-600/90 font-medium">
                            {evaluatedStudents > 0 ? `${percentLabel(monitoringCount, evaluatedStudents)} số SV đã đánh giá` : "—"}
                          </div>
                        </button>

                        {/* 🔴 Nguy cơ cao */}
                        <button
                          type="button"
                          onClick={() => openOverviewQueue({ businessStatus: report.counts.businessStatus.VERIFY_REQUIRED ? "HIGH_RISK_OR_VERIFY" : "HIGH_RISK" })}
                          className="text-left p-4 bg-red-50/40 border border-red-200/80 rounded-2xl shadow-xs transition hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 group"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                              <span className="text-xs font-semibold text-red-800 tracking-wide">Nguy cơ cao</span>
                            </div>
                            <span className="text-xs text-red-600 font-semibold group-hover:underline flex items-center gap-0.5">
                              Xem DS →
                            </span>
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold font-mono text-red-700 tracking-tight">
                            {highRiskCount}
                          </div>
                          <div className="mt-1 text-xs text-red-600/90 font-medium">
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
                            <p className="text-xs text-slate-400">Tập trung theo dõi các mức cần chú ý và nguy cơ cao</p>
                          </div>
                        </div>
                        <div className="h-[230px] w-full">
                          {report.trend.length ? (
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={report.trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} tickLine={false} axisLine={false} />
                                <YAxis tick={{ fontSize: 12, fill: "#64748B" }} tickLine={false} axisLine={false} />
                                <Tooltip content={<WarningTrendTooltip />} />
                                <Legend wrapperStyle={{ fontSize: 12 }} />
                                <Bar dataKey="high" name="Nguy cơ cao" fill="#DC2626" radius={[3, 3, 0, 0]} />
                                <Bar dataKey="medium" name="Cần chú ý" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          ) : (
                            <div className="h-full grid place-items-center text-xs text-slate-400">Chưa có dữ liệu GPA theo kỳ.</div>
                          )}
                        </div>
                      </div>
                    </section>
                  )}

                  {/* E. INTERVENTION SUMMARY ("Tình hình can thiệp") */}
                  {periodView.kind !== "UNEVALUATED" && summary && summary.academicTermId === report.latestPeriod?.academicTermId && (
                    <section aria-label="Tình hình can thiệp" className="space-y-3 pt-2">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                            Tình hình can thiệp
                          </h2>
                          <p className="text-xs text-slate-500">Theo {report.latestPeriod?.label} · {summary.studentCount} sinh viên có nguy cơ · {summary.total} hồ sơ hiện hành. Mỗi sinh viên được tính một hồ sơ.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openOverviewQueue()}
                          className="text-xs font-semibold text-[var(--color-primary)] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <span>Đến danh sách can thiệp</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                        <SummaryCard
                          label="Hồ sơ hiện hành"
                          value={summary.total}
                          color="slate"
                          onClick={() => openOverviewQueue()}
                        />
                        <SummaryCard
                          label="Chưa xử lý"
                          value={summary.open}
                          color="blue"
                          onClick={() => openOverviewQueue({ status: "OPEN" })}
                        />
                        <SummaryCard
                          label="Đang xử lý"
                          value={summary.inProgress + summary.reopened + summary.escalated}
                          color="amber"
                          onClick={() => openOverviewQueue({ status: "ACTIVE_PROCESSING" })}
                        />
                        <SummaryCard
                          label="Hoàn tất"
                          value={summary.resolved}
                          color="green"
                          onClick={() => { setHistorySearch(""); setHistoryPage(1); setHistoryFilters({ businessStatus: "", classId: "", academicTermId: report.latestPeriod?.academicTermId || "", search: "" }); setActiveTab("history"); }}
                        />
                        <SummaryCard
                          label="Quá hạn"
                          value={summary.overdue}
                          color="red"
                          onClick={() => openOverviewQueue({ overdue: "true" })}
                        />
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-600">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p>Lịch sử can thiệp: <strong>{summary.history?.resolved ?? 0} đợt hỗ trợ đã hoàn tất</strong>, được lưu riêng để tra cứu.</p>
                          <button type="button" onClick={() => { if (historySearchDebounce.current) clearTimeout(historySearchDebounce.current); setHistorySearch(""); setHistoryPage(1); setHistoryFilters({ businessStatus: "", classId: "", academicTermId: "", search: "" }); setActiveTab("history"); }} className="font-semibold text-[var(--color-primary)] hover:underline cursor-pointer">Xem lịch sử can thiệp →</button>
                        </div>
                        {summary.allPeriods.otherPeriodStudents > 0 && <p className="mt-1 text-xs">Có {summary.allPeriods.otherPeriodStudents} sinh viên có hồ sơ hiện hành ở học kỳ khác. <button type="button" onClick={() => openOverviewQueue({}, true)} className="font-semibold text-[var(--color-primary)] hover:underline">Xem các học kỳ khác →</button></p>}
                      </div>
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

                  {/* Faculty Manager: Can thiệp theo lớp */}
                  {periodView.kind !== "UNEVALUATED" && isFacultyManager && summary?.academicTermId === report.latestPeriod?.academicTermId && summary?.byClass && summary.byClass.length > 0 && (
                    <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                      <div className="p-4 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
                        <div>
                          <h2 className="font-bold text-slate-900 text-sm" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                            Can thiệp theo lớp
                          </h2>
                        </div>
                        <TextLabel className="text-xs font-semibold text-slate-600">
                          {summary.byClass.length} lớp
                        </TextLabel>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 font-semibold uppercase text-xs">
                              <th scope="col" className="px-4 py-3 text-center table-cell-center">Lớp</th>
                              <th scope="col" className="px-4 py-3 text-center table-cell-center">Chưa xử lý</th>
                              <th scope="col" className="px-4 py-3 text-center table-cell-center">Đang xử lý</th>
                              <th scope="col" className="px-4 py-3 text-center table-cell-center">Quá hạn</th>
                              <th scope="col" className="px-4 py-3 text-center table-cell-center">Nguy cơ cao</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {summary.byClass.map((c) => (
                              <tr key={c.classId} className="hover:bg-slate-50/80 transition-colors">
                                <td className="px-4 py-3 font-semibold text-slate-800 text-center table-cell-center">{c.classCode || c.classId}</td>
                                <td className="px-4 py-3 text-center table-cell-center">
                                  <TextLabel className={`inline-block min-w-6    font-mono font-bold ${c.open > 0 ? "bg-blue-50 text-blue-700  " : "text-slate-400"}`}>
                                    {c.open}
                                  </TextLabel>
                                </td>
                                <td className="px-4 py-3 text-center font-mono text-slate-700 table-cell-center">{c.inProgress}</td>
                                <td className="px-4 py-3 text-center table-cell-center">
                                  <span className={`font-mono font-bold ${c.overdue > 0 ? "text-red-600" : "text-slate-400"}`}>
                                    {c.overdue}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-center table-cell-center">
                                  <TextLabel className={`inline-block min-w-6    font-mono font-bold ${c.highRisk > 0 ? "bg-red-50 text-red-700  " : "text-slate-400"}`}>
                                    {c.highRisk}
                                  </TextLabel>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          )}
            </>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 2: CẦN CAN THIỆP (WORK QUEUE)
      ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === "queue" && (
        <div className="space-y-4">
          {summaryError && (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {summaryError}
              <button type="button" onClick={reloadOverview} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
            </p>
          )}
          {advisorGap && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
              <span className="min-w-0 flex-1">{advisorGap}</span>
              {can(["user.manage", "role.manage", "advisor_assignment.manage"]) && <Link href="/rbac?tab=advisors" className="font-semibold underline underline-offset-2">Phân công</Link>}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Danh sách hồ sơ">
            {([["", "Cần can thiệp"], ["closable", summary ? `Chờ đóng (${summary.closable})` : "Chờ đóng"]] as const).map(([view, label]) => (
              <button key={view} type="button" aria-pressed={queueFilters.view === view} onClick={() => showQueueView(view)} className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${queueFilters.view === view ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
            ))}
          </div>
          {queueFilters.view === "closable" && <p className="text-xs leading-5 text-slate-600">Kết quả mới nhất không còn cảnh báo các sinh viên này nhưng hồ sơ vẫn mở.{canBulkClose ? " Chọn nhiều hồ sơ để đóng cùng lúc, hoặc mở từng hồ sơ." : ""}</p>}
          <p className="text-xs leading-5 text-slate-600">Hồ sơ hiện hành · {queueFilters.academicTermId ? academicTermOptions.find((term) => term.value === queueFilters.academicTermId)?.label || "Học kỳ đã chọn" : "Toàn bộ học kỳ"}{!queueLoading && queueData ? ` · ${queueData.total} hồ sơ phù hợp bộ lọc` : ""}. Mỗi sinh viên được tính một hồ sơ; các đợt hỗ trợ trước được lưu trong Lịch sử can thiệp.</p>
          {/* Filter Bar */}
          <FilterBar
            onReset={() => {
              if (queueSearchDebounce.current) clearTimeout(queueSearchDebounce.current);
              setQueueSearch("");
              setQueueFilters(f => ({ view: f.view, status: "", businessStatus: "", classId: "", academicTermId: "", overdue: "", search: "" }));
              setQueuePage(1);
            }}
            actions={activeQueueFilterCount > 0 ? (
              <TextLabel className="text-xs font-semibold text-emerald-700">
                {activeQueueFilterCount} bộ lọc đang dùng
              </TextLabel>
            ) : undefined}
          >
            <select
              value={queueFilters.status}
              onChange={(e) => { setQueueFilters(f => ({ ...f, status: e.target.value })); setQueuePage(1); }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 min-w-[140px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              aria-label="Trạng thái xử lý"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="OPEN">Chưa xử lý</option>
              <option value="IN_PROGRESS">Đang xử lý</option>
              <option value="ACTIVE_PROCESSING">Đang xử lý, mở lại hoặc chuyển cấp</option>
              <option value="RESOLVED">Hoàn tất</option>
            </select>
            {queueFilters.view !== "closable" && <select
              value={queueFilters.businessStatus}
              onChange={(e) => { setQueueFilters(f => ({ ...f, businessStatus: e.target.value })); setQueuePage(1); }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 min-w-[160px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              aria-label="Mức cảnh báo"
            >
              <option value="">Tất cả mức cảnh báo</option>
              <option value="HIGH_RISK">Nguy cơ cao</option>
              <option value="HIGH_RISK_OR_VERIFY">Nguy cơ cao và cần xác minh</option>
              <option value="MONITORING">Cần chú ý</option>
              <option value="VERIFY_REQUIRED">Cần xác minh (Nguy cơ cao)</option>
              <option value="INSUFFICIENT_DATA">Chưa đủ dữ liệu</option>
            </select>}
            <select
              value={queueFilters.academicTermId}
              onChange={(e) => { setQueueFilters(f => ({ ...f, academicTermId: e.target.value })); setQueuePage(1); }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 min-w-[150px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              aria-label="Học kỳ đánh giá"
            >
              <option value="">Tất cả học kỳ</option>
              {academicTermOptions.map((term) => <option key={term.value} value={term.value}>{term.label}</option>)}
            </select>
            {!hideClassContext && classOptions.length > 0 && (
              <select
                value={queueFilters.classId}
                onChange={(e) => { setQueueFilters(f => ({ ...f, classId: e.target.value })); setQueuePage(1); }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 min-w-[130px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                aria-label="Lớp sinh viên"
              >
                <option value="">Tất cả lớp</option>
                {classOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            )}
            {queueFilters.overdue === "true" ? (
              <button type="button" onClick={() => { setQueueFilters(f => ({ ...f, overdue: "" })); setQueuePage(1); }} className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 flex items-center gap-1.5 cursor-pointer">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                Quá hạn ✕
              </button>
            ) : (
              <button type="button" onClick={() => { setQueueFilters(f => ({ ...f, overdue: "true" })); setQueuePage(1); }} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer">
                Quá hạn
              </button>
            )}
            <div className="relative flex-1 min-w-[180px]">
              <input
                type="text"
                placeholder="Tìm MSSV hoặc tên..."
                value={queueSearch}
                onChange={(e) => handleQueueSearch(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                aria-label="Tìm kiếm sinh viên"
              />
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            </div>
          </FilterBar>

          {queueFilters.view === "closable" && closeResult && (
            <p role={closeResult.failed ? "alert" : "status"} className={`rounded-xl border p-3 text-xs ${closeResult.failed ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>{closeResult.text}</p>
          )}
          {canBulkClose && !queueLoading && !queueError && pageCases.length > 0 && (
            <button type="button" disabled={!pickedCases.length || closing} onClick={() => setConfirmingClose(true)} className="cursor-pointer rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">
              Đóng {pickedCases.length} hồ sơ
            </button>
          )}

          {/* Queue Table */}
          {queueLoading || !authReady ? (
            <LoadingSkeleton rows={5} />
          ) : queueError ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">{queueError}<button type="button" onClick={() => { invalidateApiCache(); void loadQueue(queuePage, queueFilters); }} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button></div>
          ) : !queueData?.items.length ? (
            <EmptyState message={queueFilters.overdue === "true" ? "Không có trường hợp quá hạn theo dõi." : queueFilters.view === "closable" ? "Không có hồ sơ nào chờ đóng." : "Hiện không có sinh viên nào cần can thiệp trong phạm vi của bạn."} />
          ) : (
            <DataTable<InterventionCaseItem & Record<string, ApiData>>
              columns={[
                ...(canBulkClose ? [{
                  key: "select",
                  title: <input type="checkbox" aria-label="Chọn cả trang" className="h-4 w-4 cursor-pointer align-middle" checked={pagePicked} onChange={() => pickCases(pagePicked ? [] : pageCases)} /> as React.ReactNode,
                  render: (_: ApiData, record: InterventionCaseItem) => (
                    // Ticking a row must not open its case.
                    <label className="flex cursor-pointer justify-center p-1" onClick={(event) => event.stopPropagation()}>
                      <input type="checkbox" aria-label={`Chọn hồ sơ của ${record.student?.fullName || record.student?.studentCode || "sinh viên"}`} className="h-4 w-4 cursor-pointer"
                        checked={pickedCases.includes(record.caseId)}
                        onChange={(event) => pickCases(event.target.checked ? [...pickedCases, record.caseId] : pickedCases.filter((caseId) => caseId !== record.caseId))} />
                    </label>
                  ),
                }] : []),
                {
                  key: "student",
                  title: "Sinh viên",
                  render: (_, record) => (
                    <div className="min-w-[160px]">
                      <div className="font-semibold text-slate-900">{record.student?.fullName || "—"}</div>
                      <div className="text-xs text-slate-500 font-mono">{record.student?.studentCode || ""}</div>
                    </div>
                  ),
                },
                ...(!hideClassContext ? [{
                  key: "classCode",
                  title: "Lớp" as React.ReactNode,
                  render: (_: ApiData, record: InterventionCaseItem) => (
                    <span className="text-slate-700">{record.student?.classCode || "—"}</span>
                  ),
                }] : []),
                {
                  key: "latestBusinessStatus",
                  title: "Mức cảnh báo",
                  render: (_, record) => <BusinessStatusBadge status={record.latestBusinessStatus} />,
                },
                {
                  key: "reasons",
                  title: "Lý do",
                  align: "left",
                  render: (_, record) => (
                    <div className="min-w-[200px] space-y-0.5 leading-5">
                      {record.reasons?.length ? record.reasons.map((reason: string) => <div key={reason}>{reason}</div>) : <span className="text-slate-400">—</span>}
                      {record.afterSummer && <div className="font-medium text-emerald-700">{record.afterSummer}</div>}
                    </div>
                  ),
                },
                {
                  key: "regulatoryAssessment",
                  title: "Đối chiếu học vụ",
                  render: (_, record) => <RegulatoryStatus record={record} />,
                },
                {
                  key: "interventionStatus",
                  title: "Trạng thái xử lý",
                  render: (_, record) => (
                    <div className="flex flex-col gap-1">
                      <InterventionStatusBadge status={record.interventionStatus} />
                      {record.overdue && <OverdueBadge />}
                    </div>
                  ),
                },
                {
                  key: "advisorName",
                  title: "Cố vấn",
                  render: (_, record) => (
                    <span className={record.advisorName ? "text-slate-700" : "text-amber-700"}>{advisorText(record.advisorName ?? null)}</span>
                  ),
                },
                ...(queueData.canViewPhone ? [{
                  key: "phone",
                  title: "Số điện thoại" as React.ReactNode,
                  render: (_: ApiData, record: InterventionCaseItem) => record.phone
                    ? <a href={`tel:${record.phone}`} onClick={(event) => event.stopPropagation()} className="whitespace-nowrap font-mono underline-offset-2 hover:underline">{record.phone}</a>
                    : "—",
                }] : []),
                {
                  key: "nextFollowUpAt",
                  title: "Theo dõi tiếp",
                  render: (_, record) => {
                    if (!record.nextFollowUpAt) return <span className="text-slate-400">—</span>;
                    const isOverdue = record.overdue;
                    return <span className={`font-mono text-xs ${isOverdue ? "text-red-600 font-bold" : "text-slate-600"}`}>{formatDate(record.nextFollowUpAt)}</span>;
                  },
                },
                {
                  key: "updatedAt",
                  title: "Cập nhật",
                  render: (_, record) => <span className="text-xs text-slate-500 font-mono">{formatDateTime(record.updatedAt)}</span>,
                },
                {
                  key: "actions",
                  title: "Thao tác",
                  align: "center",
                  render: (_, record) => {
                    const cta = getActionCTA(record.interventionStatus);
                    return (
                      <TableAction
                        icon={cta.icon}
                        label={cta.label}
                        tone={cta.tone}
                        onClick={(e) => { e.stopPropagation(); openDrawer(record.caseId); }}
                      />
                    );
                  },
                },
              ] as Column<InterventionCaseItem & Record<string, ApiData>>[]}
              data={queueData.items as (InterventionCaseItem & Record<string, ApiData>)[]}
              rowKey={(r) => r.caseId}
              pagination={{
                currentPage: queueData.page,
                pageSize: queueData.pageSize,
                total: queueData.total,
                onChange: (p) => setQueuePage(p),
              }}
              onRowClick={(r) => openDrawer(r.caseId)}
            />
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          TAB 3: LỊCH SỬ CAN THIỆP
      ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === "history" && (
        <div className="space-y-4">
          <FilterBar
            onReset={() => {
              if (historySearchDebounce.current) clearTimeout(historySearchDebounce.current);
              setHistorySearch("");
              setHistoryFilters({ businessStatus: "", classId: "", academicTermId: "", search: "" });
              setHistoryPage(1);
            }}
            actions={activeHistoryFilterCount > 0 ? (
              <TextLabel className="text-xs font-semibold text-emerald-700">
                {activeHistoryFilterCount} bộ lọc đang dùng
              </TextLabel>
            ) : undefined}
          >
            <select
              value={historyFilters.academicTermId}
              onChange={(e) => { setHistoryFilters(f => ({ ...f, academicTermId: e.target.value })); setHistoryPage(1); }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 min-w-[150px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              aria-label="Học kỳ hoàn tất"
            >
              <option value="">Tất cả học kỳ</option>
              {academicTermOptions.map((term) => <option key={term.value} value={term.value}>{term.label}</option>)}
            </select>
            <select
              value={historyFilters.businessStatus}
              onChange={(e) => { setHistoryFilters(f => ({ ...f, businessStatus: e.target.value })); setHistoryPage(1); }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 min-w-[160px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              aria-label="Mức cảnh báo"
            >
              <option value="">Tất cả mức cảnh báo</option>
              <option value="HIGH_RISK">Nguy cơ cao</option>
              <option value="MONITORING">Cần chú ý</option>
              <option value="NORMAL">Bình thường</option>
              <option value="VERIFY_REQUIRED">Cần xác minh (Nguy cơ cao)</option>
            </select>
            {!hideClassContext && classOptions.length > 0 && (
              <select
                value={historyFilters.classId}
                onChange={(e) => { setHistoryFilters(f => ({ ...f, classId: e.target.value })); setHistoryPage(1); }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 min-w-[130px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                aria-label="Lớp sinh viên"
              >
                <option value="">Tất cả lớp</option>
                {classOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            )}
            <div className="relative flex-1 min-w-[180px]">
              <input
                type="text"
                placeholder="Tìm MSSV hoặc tên..."
                value={historySearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setHistorySearch(val);
                  if (historySearchDebounce.current) clearTimeout(historySearchDebounce.current);
                  historySearchDebounce.current = setTimeout(() => { setHistoryFilters(f => ({ ...f, search: val })); setHistoryPage(1); }, 350);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                aria-label="Tìm kiếm sinh viên"
              />
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            </div>
          </FilterBar>

          {historyLoading || !authReady ? (
            <LoadingSkeleton rows={5} />
          ) : historyError ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">{historyError}<button type="button" onClick={() => { invalidateApiCache(); void loadHistory(historyPage, historyFilters); }} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button></div>
          ) : !historyData?.items.length ? (
            <EmptyState message="Chưa có hoạt động can thiệp nào được ghi nhận." />
          ) : (
            <DataTable<InterventionCaseItem & Record<string, ApiData>>
              columns={[
                {
                  key: "student",
                  title: "Sinh viên",
                  render: (_, record) => (
                    <div>
                      <div className="font-semibold text-slate-900">{record.student?.fullName || "—"}</div>
                      <div className="text-xs text-slate-500 font-mono">{record.student?.studentCode || ""}</div>
                    </div>
                  ),
                },
                ...(!hideClassContext ? [{
                  key: "classCode",
                  title: "Lớp" as React.ReactNode,
                  render: (_: ApiData, record: InterventionCaseItem) => <span className="text-slate-700">{record.student?.classCode || "—"}</span>,
                }] : []),
                {
                  key: "latestBusinessStatus",
                  title: "Mức cảnh báo",
                  render: (_, record) => <BusinessStatusBadge status={record.latestBusinessStatus} />,
                },
                {
                  key: "regulatoryAssessment",
                  title: "Đối chiếu học vụ",
                  render: (_, record) => <RegulatoryStatus record={record} />,
                },
                {
                  key: "interventionStatus",
                  title: "Trạng thái",
                  render: (_, record) => <InterventionStatusBadge status={record.interventionStatus} />,
                },
                {
                  key: "resolvedAt",
                  title: "Hoàn tất lúc",
                  render: (_, record) => <span className="text-xs text-slate-500 font-mono">{formatDateTime(record.resolvedAt)}</span>,
                },
                {
                  key: "actions",
                  title: "Thao tác",
                  align: "center",
                  render: (_, record) => (
                    <TableAction
                      icon={History}
                      label="Xem lịch sử"
                      onClick={(e) => { e.stopPropagation(); openDrawer(record.caseId); }}
                    />
                  ),
                },
              ] as Column<InterventionCaseItem & Record<string, ApiData>>[]}
              data={historyData.items as (InterventionCaseItem & Record<string, ApiData>)[]}
              rowKey={(r) => r.caseId}
              pagination={{
                currentPage: historyData.page,
                pageSize: historyData.pageSize,
                total: historyData.total,
                onChange: (p) => setHistoryPage(p),
              }}
              onRowClick={(r) => openDrawer(r.caseId)}
            />
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          INTERVENTION DRAWER
      ═══════════════════════════════════════════════════════════════════ */}
      <SlideOverDrawer
        isOpen={drawerOpen}
        suspended={drawerSuspended}
        onClose={closeDrawer}
        title={drawerCase?.student?.fullName || "Chi tiết can thiệp"}
        subtitle={drawerCase ? `${drawerCase.student?.studentCode || ""} • ${drawerCase.student?.classCode || ""}` : undefined}
        width="3xl"
        extra={drawerCase ? (
          <button
            type="button"
            onClick={() => router.push(`/students/${drawerCase.student.id}?tab=warnings`)}
            className="text-xs font-medium text-[var(--color-primary)] hover:underline cursor-pointer"
          >
            <span className="hidden sm:inline">Xem hồ sơ sinh viên →</span><span className="sm:hidden">Hồ sơ →</span>
          </button>
        ) : undefined}
        footer={<>
          {drawerDetail && drawerCase && ((isSystemAdmin || isClassAdvisor) && can(["academic_warning.action.create", "academic_warning.action.update"])) && <button
            type="button"
            onClick={() => { const target = drawerActionsRef.current; target?.scrollIntoView({ block: "start", behavior: "smooth" }); target?.focus({ preventScroll: true }); }}
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-600"
          >Xem phần xử lý</button>}
          <button type="button" onClick={closeDrawer} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">Đóng</button>
        </>}
      >
        {drawerLoading ? (
          <div className="space-y-3"><LoadingSkeleton rows={6} /></div>
        ) : drawerError ? (
          <div
            role="alert"
            className={`rounded-xl border p-6 text-sm ${drawerErrorKind === "api" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
          >
            <div className="font-semibold">{drawerErrorKind === "not-found" ? "Không thể mở hồ sơ" : drawerErrorKind === "forbidden" ? "Không có quyền truy cập" : "Không thể tải dữ liệu"}</div>
            <p className="mt-1 text-xs leading-relaxed">{drawerError}</p>
            {drawerErrorKind === "api" && drawerCaseId && (
              <button type="button" onClick={() => { invalidateApiCache(); void loadDrawerDetail(drawerCaseId); }} className="mt-2 cursor-pointer text-xs font-semibold underline">Thử lại</button>
            )}
          </div>
        ) : drawerDetail && drawerCase ? (
          <WarningCaseWorkspace key={drawerCase.caseId}
            student={{ id: drawerCase.student.id, fullName: drawerCase.student.fullName || "Sinh viên", studentCode: drawerCase.student.studentCode || "", classCode: drawerCase.student.classCode || "Chưa phân lớp", programCode: drawerCase.student.programCode || "Chưa xác định" }}
            detail={drawerDetail} onOverlayChange={setDrawerSuspended} overlayContainer={() => drawerOverlayRef.current} interventionRef={drawerActionsRef}
            onUpdated={(_warning, updatedCase) => {
              setDrawerDetail(previous => previous ? { ...previous, case: { ...previous.case, ...updatedCase } } : previous);
              void loadSummary();
              if (activeTab === "queue") void loadQueue(queuePage, queueFilters);
              if (activeTab === "history") void loadHistory(historyPage, historyFilters);
            }}
          />
        ) : null}
      </SlideOverDrawer>
      <div ref={drawerOverlayRef} />

      <ConfirmDialog isOpen={confirmingClose} onClose={() => setConfirmingClose(false)} onConfirm={() => void closeCases()} loading={closing}
        title="Đóng hồ sơ" confirmText="Đóng hồ sơ"
        message={`Đánh dấu hoàn tất ${pickedCases.length} hồ sơ đã chọn? Hồ sơ nào có cảnh báo mới sẽ được giữ lại.`} />

      {assessmentListOpen && report?.latestPeriod && <WarningAssessmentListModal academicTermId={report.latestPeriod.academicTermId} periodLabel={report.latestPeriod.label} onClose={() => setAssessmentListOpen(false)} />}
    </div>
  );
}
