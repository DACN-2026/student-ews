"use client";

import { shortTerm, termDot } from "@/lib/term-choice";
import LoadingState from "@/components/ui/LoadingState";

import TableAction from "@/components/ui/TableAction";
import { FileText } from "lucide-react";
import TextLabel from "@/components/ui/TextLabel";
import { useState, useEffect, useRef } from "react";
import FeeTermNote from "@/components/students/FeeTermNote";
import { DISCARD_CHANGES_MESSAGE } from "@/lib/use-unsaved-changes";
import StudentWarningSequenceCard from "@/components/warnings/StudentWarningSequenceCard";
import StudentTermSignalsCard from "@/components/warnings/StudentTermSignalsCard";
import NeedsActionPanel from "@/components/students/NeedsActionPanel";
import ProfileFigures from "@/components/students/ProfileFigures";
import { actionPanel, isOneLine, supportLine } from "@/lib/profile-attention";
import { useStudentAttention } from "@/lib/use-student-attention";
import { decisionKindLabel, decisionSummary, decisionTermLabel } from "@/lib/decision-label";
import { beforeLeave, frozenProfile, hasConductScore, PROFILE_TAB_PERMISSION, nextTab, parseProfileTab, conductTone, headerResources, profileResources, profileTabs, resourcesToLoad, type ProfileTab } from "@/lib/student-profile";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import SlideOverDrawer from "@/components/ui/SlideOverDrawer";
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useAuthStore } from "@/stores/authStore";
import { formatDate } from "@/lib/dates";
import { studentListHref } from "@/lib/student-list-query";
import { apiFetch } from "@/lib/api-client";
import { fetchAllApiItems, loadIssueSummary, readApiJson } from "@/lib/api-data";
import type { FeePolicyItem } from "@/lib/fee-policy-types";
import dynamic from "next/dynamic";
const TranscriptTab = dynamic(() => import("@/components/students/TranscriptTab"), { loading: () => <LoadingState variant="detail" label="Đang tải bảng điểm…" /> });
const StudentWarningWorkspace = dynamic(() => import("@/components/warnings/StudentWarningWorkspace"), { loading: () => <LoadingState variant="detail" label="Đang tải chi tiết cảnh báo…" /> });
import { isMainConductTerm, studentWarningEndpoint, visibleWarningReasons, warningRuleCode, WARNING_STATE_LABELS, type ProfileWarningReason, type ProfileWarningScan } from "@/lib/student-warning-view";
import { latestTermWithGpa } from "@/lib/student-academic-display";
import { decimal } from "@/lib/format-number";
import DataTable from "@/components/ui/DataTable";
import { gpaGaps, gpaTrend } from "@/lib/gpa-trend";
import { TermTick } from "@/components/students/TermTick";
const GpaTrendChart = dynamic(() => import("@/components/students/GpaTrendChart"), { loading: () => <LoadingState variant="detail" label="Đang tải biểu đồ…" /> });


type ConductClassification = "Xuất sắc" | "Tốt" | "Khá" | "Trung bình" | "Yếu" | "Kém";

type ConductRecord = {
  id: string;
  academicYear: string | null;
  termCode: string | null;
  termName: string | null;
  isSummer: boolean;
  scores: {
    self: number | null;
    class: number | null;
    department: number | null;
    recognized: number | null;
    sourceTemporary?: number | null;
  };
  approval: {
    code: "approved" | "pending" | "unknown" | "pending_evaluation";
    label: string;
  };
  classification: ConductClassification | null;
  evaluationTerm?: { id: string; yearCode: string; termCode: string; termName: string } | null;
  note?: string | null;
  sourceUpdatedAt: string | null;
  sourceUpdatedBy: string | null;
};

type ConductResponse = {
  items: ConductRecord[];
  total: number;
  approved: number;
  pending: number;
};

const scheduleLabel = (status?: string | null) => {
  if (status === "on_track") return "Đúng tiến độ";
  if (status === "behind_schedule") return "Chậm tiến độ";
  if (status === "pending_result") return "Chờ kết quả";
  if (status === "no_due_plan") return "Chưa tới kỳ đánh giá";
  return "Chưa có kỳ đánh giá";
};

const formatScore = (value?: number | null) => {
  if (value == null) return "Chưa có";
  return Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
};

const conductPeriodLabel = (record?: ConductRecord | null) => {
  if (!record) return "Chưa có học kỳ được công nhận";
  return shortTerm(record.termCode, record.academicYear, "Chưa xác định học kỳ");
};

const conductClassificationStyle = (classification?: ConductClassification | null) => {
  if (classification === "Xuất sắc" || classification === "Tốt") return "bg-emerald-100 text-emerald-700";
  if (classification === "Khá") return "bg-lime-100 text-lime-800";
  if (classification === "Trung bình") return "bg-amber-100 text-amber-800";
  return "bg-red-100 text-red-700";
};

const conductApprovalStyle = (code: ConductRecord["approval"]["code"]) => {
  if (code === "approved") return "bg-emerald-100 text-emerald-700";
  if (code === "pending" || code === "pending_evaluation") return "bg-amber-100 text-amber-800";
  return "bg-slate-100 text-slate-600";
};

export default function StudentDetailPage() {
  const { user, can, status } = useAuthStore();
  const params = useParams();
  const studentId = params?.id as string;
  const router = useRouter();
  const requestedTab = parseProfileTab(useSearchParams().get("tab"));

  const [activeTab, setActiveTab] = useState<ProfileTab>(requestedTab);
  const [warningWorkspaceOpened, setWarningWorkspaceOpened] = useState(requestedTab === "warnings");
  const [supportDraft, setSupportDraft] = useState(false);
  /** The overview asked for the intervention form; the warning workspace opens it when it can. */
  const [recordRequested, setRecordRequested] = useState(false);
  /** Which transcript terms the reader opened or closed, kept while they look at other tabs. */
  const [openTerms, setOpenTerms] = useState<{ studentId: string; terms: Record<string, boolean> }>({ studentId: "", terms: {} });
  const showTab = (tab: ProfileTab) => { setActiveTab(tab); if (tab === "warnings") setWarningWorkspaceOpened(true); else setRecordRequested(false); };
  /** The address keeps the tab, so a reload or a shared link opens the same one. */
  const selectTab = (tab: ProfileTab) => {
    showTab(tab);
    window.history.replaceState(null, "", tab === "overview" ? window.location.pathname : `${window.location.pathname}?tab=${tab}`);
  };
  useEffect(() => {
    setActiveTab(requestedTab);
    if (requestedTab === "warnings") setWarningWorkspaceOpened(true);
  }, [requestedTab]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [student, setStudent] = useState<ApiData>(null);
  const [warningData, setWarningData] = useState<ApiData>(null);
  const [activeInterventionCase, setActiveInterventionCase] = useState<ApiData>(null);
  const [summariesData, setSummariesData] = useState<ApiData>(null);
  const [decisionsData, setDecisionsData] = useState<ApiData[]>([]);
  const [feePoliciesData, setFeePoliciesData] = useState<FeePolicyItem[]>([]);
  const [dashboardData, setDashboardData] = useState<ApiData>(null);
  const [conductData, setConductData] = useState<ConductResponse | null>(null);
  const [failures, setFailures] = useState<Array<{ resource: string; message: string }>>([]);
  const loadIssues = failures.map(failure => failure.message);
  const failedResources = failures.map(failure => failure.resource);

  // Decision & Fee Policy interactive states
  const [selectedDecisionDetail, setSelectedDecisionDetail] = useState<ApiData | null>(null);
  const [profileRetry, setProfileRetry] = useState(0);
  const canReadGrades = can("grade.read");
  const canReadDecisions = can("decision.read");
  const canReadFees = can("fee_policy.read");

  const canReadWarnings = can("academic_warning.read");
  const attention = useStudentAttention(studentId, canReadWarnings);

  const loadedResources = useRef(new Set<string>());
  const [tabLoading, setTabLoading] = useState(false);
  const [tabRetry, setTabRetry] = useState(0);
  const retryResources = useRef<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    loadedResources.current.clear();
    const opening = parseProfileTab(new URLSearchParams(window.location.search).get("tab"));
    setWarningWorkspaceOpened(opening === "warnings");
    setActiveTab(opening);
    setRecordRequested(false);
    setStudent(null);
    setDashboardData(null);
    setWarningData(null);
    setActiveInterventionCase(null);
    setSummariesData(null);
    setDecisionsData([]);
    setFeePoliciesData([]);
    setConductData(null);
    setFailures([]);
    retryResources.current = [];
    setLoadError("");
    setLoading(true);
    async function loadProfile() {
      try {
        const response = await apiFetch(`/api/v1/students/${studentId}`, { signal: controller.signal });
        if (response.status === 403 || response.status === 404) { setLoadError(String(response.status)); return; }
        const data = await readApiJson(response);
        if (!controller.signal.aborted) setStudent(data);
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Không thể tải hồ sơ sinh viên. Vui lòng thử lại.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    if (studentId) void loadProfile();
    return () => controller.abort();
  }, [studentId, profileRetry]);

  useEffect(() => {
    if (!student || student.id !== studentId && student.studentId !== studentId && student.studentCode !== studentId) return;
    const controller = new AbortController();
    const resourcePermission: Record<string, boolean> = { "grades/summary": canReadGrades, decisions: canReadDecisions, "fee-policies": canReadFees, warnings: canReadWarnings, interventions: canReadWarnings };
    const missing = resourcesToLoad({ needed: [...profileResources(activeTab, canReadWarnings), ...headerResources(canReadWarnings)], retry: retryResources.current,
      loaded: loadedResources.current, allowed: resource => resourcePermission[resource] !== false });
    retryResources.current = [];
    if (!missing.length) { setTabLoading(false); return; }
    setTabLoading(true);
    setFailures(list => list.filter(failure => !missing.includes(failure.resource)));
    async function loadInterventions() {
      const studentCode = String(student.studentCode || student.studentId || "").trim();
      if (!studentCode) return;
      const response = await apiFetch(`/api/v1/academic-warnings/interventions?view=all&search=${encodeURIComponent(studentCode)}&pageSize=100`, { signal: controller.signal });
      if (!response.ok) throw new Error("Không thể tải hồ sơ can thiệp hiện tại");
      const interventions = await response.json();
      if (controller.signal.aborted) return;
      const studentCases = (interventions.items || []).filter((item: ApiData) => item.student?.id === student.id);
      setActiveInterventionCase(studentCases.find((item: ApiData) => ["OPEN", "IN_PROGRESS", "ESCALATED", "REOPENED"].includes(item.interventionStatus))
        || studentCases[0] || null);
    }
    async function loadData(resource: string) {
      const endpoint = resource === "warnings"
        ? studentWarningEndpoint(studentId)
        : `/api/v1/students/${studentId}/${resource}`;
      const data = ["decisions", "fee-policies"].includes(resource)
        ? { items: await fetchAllApiItems<ApiData>(`/api/v1/students/${studentId}/${resource}`, { signal: controller.signal }) }
        : await readApiJson<ApiData>(await apiFetch(endpoint, { signal: controller.signal }));
      if (controller.signal.aborted) return;
      if (resource === "dashboard") setDashboardData(data);
      if (resource === "grades/summary") setSummariesData(data);
      if (resource === "decisions") setDecisionsData(data.items || data || []);
      if (resource === "fee-policies") setFeePoliciesData(data.items || data || []);
      if (resource === "conduct") setConductData(data);
      if (resource === "warnings") setWarningData(data);
    }
    async function loadResource(resource: string) {
      try {
        await (resource === "interventions" ? loadInterventions() : loadData(resource));
        if (!controller.signal.aborted) loadedResources.current.add(resource);
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : `Không thể tải ${resource}`;
        setFailures((list) => [...list, { resource, message }]);
      }
    }
    void Promise.all(missing.map(loadResource)).finally(() => {
      if (!controller.signal.aborted) setTabLoading(false);
    });
    return () => controller.abort();
  }, [student, studentId, activeTab, canReadWarnings, canReadGrades, canReadDecisions, canReadFees, tabRetry]);

  const titleName = student?.fullName, titleCode = student?.studentCode;
  // Several records open side by side are told apart by their browser tabs.
  useEffect(() => {
    if (!titleName) return;
    const previous = document.title;
    document.title = `${titleName} (${titleCode}) · SEWS`;
    const own = document.title;
    return () => { if (document.title === own) document.title = previous; };
  }, [titleName, titleCode]);

  if (status !== "loading" && status !== "idle" && !can("student.read")) {
    return <ForbiddenState />;
  }

  if (loadError === "403") {
    return <ForbiddenState />;
  }

  if (loading) {
    return <div className="mx-auto max-w-7xl p-4 sm:p-6"><LoadingState variant="page" label="Đang tải hồ sơ sinh viên…" /></div>;
  }

  if (loadError && !["403", "404"].includes(loadError)) return <div className="mx-auto max-w-3xl space-y-4 p-6">
    <h1 className="text-lg font-bold text-slate-900">Chưa mở được hồ sơ sinh viên</h1>
    <p role="alert" className="text-sm text-red-700">{loadError}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setProfileRetry(value => value + 1)} className="cursor-pointer rounded-lg border px-4 py-2 text-sm hover:bg-slate-50">Thử lại</button>
      <button type="button" onClick={() => router.push(studentListHref())} className="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">Quay lại danh sách</button>
    </div>
  </div>;
  if (student && !can(PROFILE_TAB_PERMISSION[activeTab])) return <ForbiddenState />;

  if (!student) {
    return (
      <div className="p-12 text-center text-slate-500">
        <h1 className="text-base font-semibold text-slate-800">Không tìm thấy hồ sơ sinh viên</h1>
        <p className="text-xs text-slate-600 mt-1">Sinh viên không tồn tại hoặc không thuộc phạm vi quản lý của tài khoản hiện tại.</p>
        <button
          onClick={() => router.push(studentListHref())}
          className="mt-4 px-4 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-xl transition cursor-pointer"
        >
          Quay lại danh sách
        </button>
      </div>
    );
  }

  const sCode = student?.studentCode || student?.studentId || dashboardData?.student?.studentId || studentId;
  const sName = student?.fullName || dashboardData?.student?.fullName || "Sinh viên";
  const sClass = student?.className || student?.classStudentId || dashboardData?.student?.className || "Chưa phân lớp";
  const sProgram = student?.program?.code || student?.studyProgramId || dashboardData?.student?.programCode || "Chưa xác định";
  const cumulative = summariesData?.cumulative || student?.cumulative || dashboardData?.cumulative;
  const frozen = frozenProfile(student);
  // A paused record ends where the leave began.
  const leave = frozen === "SUSPENDED" ? student?.suspension : null;
  const recordTerms: ApiData[] = (summariesData?.terms || []).filter((term: ApiData) => beforeLeave(term, leave));
  const latestTerm = latestTermWithGpa<ApiData>(recordTerms, student?.studyProgramId);
  const conductItems = (conductData?.items || []).filter(isMainConductTerm).filter(hasConductScore);
  const approvedConductCount = conductItems.filter(record => record.approval.code === "approved").length;
  const pendingConductCount = conductItems.filter(record => ["pending", "pending_evaluation"].includes(record.approval.code)).length;
  const recognizedConduct = conductItems.filter((record) => record.scores.recognized != null && beforeLeave(record, leave));
  const latestConduct = recognizedConduct.at(-1);
  const conductTrend = recognizedConduct
    .map((record) => ({
      semester: record.termCode && record.academicYear ? termDot(record.termCode, record.academicYear) : conductPeriodLabel(record),
      label: conductPeriodLabel(record),
      score: record.scores.recognized,
      classification: record.classification,
    }));
  const progressStatus = student?.awaitingTransferCredit
    ? "Chưa xét (chuyển trường đến)"
    : failedResources.includes("dashboard")
    ? "Chưa tải được"
    : dashboardData?.completion?.available
    ? scheduleLabel(dashboardData.completion.scheduleStatus)
    : "Chưa có kỳ đánh giá";
  // A conduct record that did not arrive says nothing about whether the student has one.
  const conductFailed = failedResources.includes("conduct");
  const gpaPoints = gpaTrend(recordTerms);
  const missingGpa = gpaGaps(recordTerms);

  // The level comes from one stored evaluation; the history entry with its id says which term that was.
  const warningTerm = (warningData?.warningHistory as ProfileWarningScan[] | undefined)?.find(scan => scan.id === warningData?.warningInfo?.id);
  const warningPresentationLabel = WARNING_STATE_LABELS[warningData?.presentationState]
    ?? (failedResources.includes("warnings") ? "Chưa tải được kết quả" : "Chưa có kết quả");
  const warningReasons = visibleWarningReasons((warningData?.warningReasons || []) as ProfileWarningReason[]);
  const support = !frozen && activeInterventionCase
    ? { ...supportLine(activeInterventionCase), open: activeInterventionCase.interventionStatus !== "RESOLVED" } : null;
  const needsAction = actionPanel({
    sequence: attention.sequence, signals: attention.signals, frozen,
    warning: { state: warningData?.presentationState ?? null, reasons: warningReasons.map(reason => reason.title || "Tiêu chí cần theo dõi"),
      failed: failedResources.includes("warnings"), loading: !warningData && !failedResources.includes("warnings") },
    openCase: Boolean(support?.open), caseFailed: failedResources.includes("interventions"),
  });
  // A card shares the row with the chart; a single line stays above it.
  const sideBySide = canReadWarnings && !isOneLine(needsAction, Boolean(support?.open));
  const canRecordSupport = Boolean(support?.open && !activeInterventionCase?.readOnly
    && (user?.role === "SYSTEM_ADMIN" || user?.role === "CLASS_ADVISOR") && can("academic_warning.action.create"));

  const retryFailed = () => { retryResources.current = failedResources; setTabRetry((value) => value + 1); };

  const tabList = profileTabs({
    can, feeCount: feePoliciesData.length, feeFailed: failedResources.includes("fee-policies"), activeTab,
    warningFlag: !frozen && ["HIGH_RISK", "VERIFY_REQUIRED", "MONITORING"].includes(warningData?.presentationState),
  });
  // The two summaries of the term: shown where the reader judges the student, not above every tab.
  const termSummaryCards = canReadWarnings && <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
    <StudentWarningSequenceCard studentId={studentId} frozen={Boolean(frozen)} />
    <StudentTermSignalsCard studentId={studentId} suspended={frozen === "SUSPENDED"} />
  </div>;

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-7xl mx-auto">
      {/* Top Breadcrumb / Back Button */}
      <div>
        <button
          onClick={() => { if (!supportDraft || window.confirm(DISCARD_CHANGES_MESSAGE)) router.push(studentListHref()); }}
          className="inline-flex items-center gap-1.5 max-md:min-h-11 text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition-colors cursor-pointer"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          <span>Quay lại Danh sách Sinh viên</span>
        </button>
      </div>

      {/* Header Profile Card */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:gap-8">
          <div className="min-w-0 xl:max-w-[24rem] xl:shrink-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                {sName}
              </h1>
              {student?.isInClass === false && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Đã rời lớp</span>}
              {student?.isSuspended && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Đang nghỉ học tạm thời</span>}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-slate-600">
              <span>MSSV <strong className="font-mono text-slate-800">{sCode}</strong></span>
              <span>Lớp <strong className="text-slate-800">{sClass}</strong></span>
              <span>Chương trình <strong className="text-slate-800">{student?.program?.name || sProgram}</strong></span>
            </div>
          </div>

          <ProfileFigures
            gpa4={cumulative?.cumulativeGpa4 != null ? decimal(Number(cumulative.cumulativeGpa4)) : "—"}
            gpa10={cumulative?.cumulativeGpa10 != null ? decimal(Number(cumulative.cumulativeGpa10)) : "—"}
            credits={String(cumulative?.cumulativeCredits ?? "—")}
            conduct={frozen === "SUSPENDED" ? null : {
              score: latestConduct ? formatScore(latestConduct.scores.recognized) : "—",
              grade: latestConduct ? latestConduct.classification || "Chưa phân loại" : "",
              note: latestConduct ? conductPeriodLabel(latestConduct)
                : conductData ? conductItems.length ? "Chưa công nhận" : "Chưa có" : conductFailed ? "Chưa tải được" : "Chưa tải",
              tone: conductTone(latestConduct?.classification).text,
            }}
            progress={frozen === "SUSPENDED" ? null : {
              status: progressStatus,
              note: dashboardData?.completion?.assessmentTermCode ? `Theo đợt đánh giá ${shortTerm(dashboardData.completion.assessmentTermCode, dashboardData.completion.assessmentAcademicYear)}` : "",
            }}
            onConduct={() => selectTab("conduct")}
          />
        </div>

        {student?.departure && <p className="text-xs leading-5 text-slate-600">{student.isInClass ? "Dự kiến rời lớp" : "Ngừng theo dõi"} từ {shortTerm(student.departure.fromTerm, student.departure.fromYear)}, theo quyết định trong hồ sơ. Dữ liệu lịch sử được giữ nguyên.</p>}
        {student?.awaitingTransferCredit && <p className="text-xs leading-5 text-slate-600">Chuyển trường đến từ {shortTerm(student.awaitingTransferCredit.termCode, student.awaitingTransferCredit.academicYear)}, theo quyết định {student.awaitingTransferCredit.decisionNumber}. Chưa có kết quả công nhận tín chỉ.</p>}
        {student?.isSuspended && <p className="text-xs leading-5 text-slate-600">Hồ sơ được đóng băng từ {shortTerm(student.suspension?.fromTerm, student.suspension?.fromYear)}, theo quyết định {student.suspension?.decisionNumber}.{student.suspension?.endTermLabel ? ` Quyết định cho nghỉ đến hết ${student.suspension.endTermLabel}.` : ""} Kết quả học tập, rèn luyện và cảnh báo trước kỳ nghỉ được giữ để tra cứu. Chờ quyết định tiếp nhận học lại có hiệu lực.</p>}
      </div>

      {loadIssues.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900" role="status">
          <span><strong>Một số phần chưa tải được:</strong> {loadIssueSummary(loadIssues)}</span>
          {!tabLoading && <button type="button" onClick={retryFailed} className="cursor-pointer font-semibold underline underline-offset-2">Thử tải lại dữ liệu</button>}
        </div>
      )}

      {/* Profile tabs */}
      <div role="tablist" aria-label="Các phần của hồ sơ" className="flex flex-wrap items-center gap-x-1 border-b border-[var(--color-border)] bg-[var(--color-bg)] md:sticky md:top-0 md:z-20">
        {tabList.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            aria-selected={activeTab === t.id}
            aria-controls="profile-panel"
            tabIndex={activeTab === t.id ? 0 : -1}
            onClick={() => selectTab(t.id)}
            onKeyDown={(event) => {
              const target = nextTab(tabList.map(item => item.id), t.id, event.key);
              if (!target) return;
              event.preventDefault();
              selectTab(target);
              document.getElementById(`tab-${target}`)?.focus();
            }}
            className={`flex items-center gap-2 px-3 sm:px-4 py-3 max-md:min-h-11 text-xs sm:text-sm font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === t.id
                ? "border-[var(--color-primary)] text-[var(--color-primary)] bg-[var(--color-primary-light)]/40 rounded-t-xl"
                : "border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300"
            }`}
            style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}
          >
            <span>{t.label}</span>
            {t.badge && (
              <TextLabel className="text-red-700 text-xs font-bold leading-none">
                <span aria-hidden="true">{t.badge}</span><span className="sr-only">cần chú ý</span>
              </TextLabel>
            )}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="profile-panel" aria-labelledby={`tab-${activeTab}`} className="space-y-6">
      {tabLoading && <LoadingState variant="detail" label="Đang tải dữ liệu tab…" />}
      {/* Tab Content Areas */}

      {/* 1. Overview Tab */}
      {activeTab === "overview" && !tabLoading && (
        <div className="space-y-6">
          <div className={sideBySide ? "grid grid-cols-1 gap-6 xl:grid-cols-5" : "space-y-6"}>
          {canReadWarnings && <div className={sideBySide ? "grid min-w-0 xl:col-span-2" : undefined}><NeedsActionPanel
            panel={needsAction}
            evaluationLabel={warningData ? warningPresentationLabel : null}
            evaluationTerm={warningTerm ? shortTerm(warningTerm.termCode, warningTerm.academicYear) : null}
            previous={Boolean(frozen)}
            support={support}
            hasDebtCourses={warningReasons.some(reason => warningRuleCode(reason).includes("ACCUMULATED_DEBT"))}
            canRecord={canRecordSupport}
            onRecord={() => { setRecordRequested(true); selectTab("warnings"); }}
            onOpenWarnings={() => selectTab("warnings")}
            onRetry={() => { attention.retry(); retryFailed(); }}
          /></div>}
          {/* GPA Trend Chart */}
          <div className={`flex min-w-0 flex-col bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl p-5 shadow-xs ${sideBySide ? "xl:col-span-3" : ""}`}>
            <h3 className="text-base font-bold text-slate-900 mb-1" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
              Diễn biến Điểm trung bình (GPA) qua các Học kỳ
            </h3>
            <p className="text-xs text-slate-600 mb-4">GPA học kỳ và GPA tích lũy hệ 4, không gồm HK3.{missingGpa.length > 0 && ` Chưa có GPA nên không vẽ: ${missingGpa.join(", ")}.`}</p>

            {/* Takes whatever height the row gives it, and never less than 18rem. */}
            <div className="relative min-h-72 w-full flex-1">
              <div className="absolute inset-0">
              {gpaPoints.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-600 text-xs">
                  {failedResources.includes("grades/summary") ? "Chưa tải được điểm học kỳ." : "Chưa có đủ dữ liệu điểm học kỳ để vẽ biểu đồ"}
                </div>
              ) : <div role="group" className="h-full" aria-label={`GPA học kỳ và GPA tích lũy hệ 4: ${gpaPoints.map(point => `${point.term} ${point.gpa4} và ${point.cumulativeGpa4 ?? "chưa có"}`).join("; ")}`}>
                <GpaTrendChart points={gpaPoints} />
              </div>}
              </div>
            </div>
          </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <section className="lg:col-span-2 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl p-6 shadow-xs">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div>
                  <h3 className="text-base font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                    Thông tin cá nhân
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">Dữ liệu hồ sơ đang lưu trong hệ thống</p>
                </div>
              </div>
              <dl className="grid grid-cols-[minmax(7rem,0.8fr)_minmax(0,1.2fr)] gap-x-4 text-xs">
                {[
                  ["Ngày sinh", formatDate(student?.birthDate)],
                  ["Giới tính", student?.gender || "Chưa cập nhật"],
                  ["Nơi sinh", student?.birthPlace || "Chưa cập nhật"],
                  ["Nơi thường trú", student?.permanentResidence || "Chưa cập nhật"],
                  ["Khóa", student?.cohort?.name || student?.cohort?.code || "Chưa xác định"],
                  ...(student?.classRoleId === 1 ? [["Vai trò trong lớp", "Lớp trưởng"]] : []),
                ].map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="py-2.5 border-b border-slate-100 text-slate-500">{label}</dt>
                    <dd className="py-2.5 border-b border-slate-100 font-semibold text-slate-800 text-right break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="lg:col-span-3 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl p-6 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-5">
                <div>
                  <h3 className="text-base font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                    Chương trình và kết quả gần nhất
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">Thông tin đào tạo đối chiếu từ CTĐT và bảng điểm</p>
                </div>
                <TextLabel className="self-start text-xs font-mono font-semibold text-slate-700">
                  {sProgram}
                </TextLabel>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
                <dl className="text-xs">
                  {[
                    // Some programmes carry their code as their name; the badge above already shows it.
                    ...(student?.program?.name && student.program.name === student.program.code ? [] : [["Tên chương trình", student?.program?.name || "Chưa cập nhật"]]),
                    ["Ngành/Chuyên ngành", student?.program?.major || "Chưa cập nhật"],
                    ["Trình độ đào tạo", student?.program?.degreeLevel || "Chưa cập nhật"],
                    ["Hình thức đào tạo", student?.program?.studyType || "Chưa cập nhật"],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 py-2.5 border-b border-slate-100">
                      <dt className="text-slate-500">{label}</dt>
                      <dd className="font-semibold text-slate-800 text-right">{value}</dd>
                    </div>
                  ))}
                </dl>

                <dl className="text-xs">
                  <div className="flex justify-between gap-4 py-2.5 border-b border-slate-100">
                    <dt className="text-slate-500">Kỳ gần nhất có GPA</dt>
                    <dd className="font-semibold text-slate-800 text-right">
                      {latestTerm ? shortTerm(latestTerm.termCode, latestTerm.academicYear) : failedResources.includes("grades/summary") ? "Chưa tải được" : "Chưa có"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5 border-b border-slate-100">
                    <dt className="text-slate-500">GPA học kỳ (hệ 4)</dt>
                    <dd className="font-mono font-bold text-slate-900">{latestTerm?.gpa4 != null ? decimal(Number(latestTerm.gpa4)) : "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5 border-b border-slate-100">
                    <dt className="text-slate-500">Tín chỉ đăng ký / đạt</dt>
                    <dd className="font-mono font-bold text-slate-900">
                      {latestTerm ? `${latestTerm.registeredCredits ?? "—"} / ${latestTerm.creditsEarned ?? "—"}` : "—"}
                    </dd>
                  </div>
                </dl>
              </div>
            </section>
          </div>
        </div>
      )}

      {activeTab === "conduct" && !tabLoading && (
        <section className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
            <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-xs sm:p-6">
              <div className="mb-4">
                <h3 className="font-bold text-slate-900">Diễn biến điểm rèn luyện</h3>
                <p className="mt-1 text-xs text-slate-500">Chỉ gồm điểm đã được công nhận theo từng học kỳ</p>
              </div>

              <div className="h-64 w-full overflow-x-auto">
                {conductTrend.length > 0 ? (
                  <div role="group" aria-label={`Điểm rèn luyện được công nhận theo học kỳ: ${conductTrend.map(point => `${point.label} ${point.score}`).join("; ")}`}
                    className="h-full" style={{ minWidth: conductTrend.length * 44 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={conductTrend} margin={{ top: 12, right: 18, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                      <XAxis dataKey="semester" tick={TermTick} interval={0} height={40} padding={{ left: 14, right: 14 }} tickLine={false} axisLine={false} />
                      <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fontSize: 12, fill: "#64748B" }} tickLine={false} axisLine={false} />
                      <Tooltip
                        formatter={(value) => [`${value}/100`, "Điểm công nhận"]}
                        contentStyle={{
                          backgroundColor: "#FFFFFF",
                          borderRadius: "10px",
                          border: "1px solid #E2E8F0",
                          fontSize: "12px",
                        }}
                      />
                      <Line
                        type="linear"
                        dataKey="score"
                        name="Điểm công nhận"
                        stroke="#65A30D"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: "#FFFFFF", strokeWidth: 2 }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 px-6 text-center text-xs text-slate-500">
                    {conductFailed ? "Chưa tải được điểm rèn luyện. Hãy bấm Thử tải lại dữ liệu." : "Chưa có điểm rèn luyện được công nhận để hiển thị biểu đồ."}
                  </div>
                )}
              </div>
            </div>

            <div className={`rounded-2xl border p-5 sm:p-6 ${conductTone(latestConduct?.classification).box}`}>
              <p className="text-xs font-semibold text-slate-700">Kết quả được công nhận gần nhất</p>
              <div className="mt-3 flex items-end gap-2">
                <span className={`font-mono text-4xl font-black leading-none ${conductTone(latestConduct?.classification).text}`}>
                  {latestConduct?.scores.recognized ?? "—"}
                </span>
                {latestConduct && <span className="pb-0.5 text-sm font-semibold text-slate-700">/ 100</span>}
              </div>
              <p className="mt-2 text-xs font-medium text-slate-700">{conductPeriodLabel(latestConduct)}</p>

              <div className="mt-5 flex flex-wrap gap-2">
                {latestConduct?.classification && (
                  <TextLabel className={`rounded-full   text-xs font-bold ${conductClassificationStyle(latestConduct.classification)}`}>
                    {latestConduct.classification}
                  </TextLabel>
                )}
                <TextLabel className={`rounded-full   text-xs font-bold ${conductApprovalStyle(latestConduct?.approval.code || "unknown")}`}>
                  {latestConduct?.approval.label || (conductFailed ? "Chưa tải được" : "Chưa có dữ liệu")}
                </TextLabel>
              </div>

              <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-300/70 pt-4 text-xs">
                <div>
                  <dt className="text-slate-700">Đã công nhận</dt>
                  <dd className="mt-1 font-mono text-xl font-black text-slate-900">{conductFailed ? "—" : approvedConductCount}</dd>
                </div>
                <div>
                  <dt className="text-slate-700">Đang chờ</dt>
                  <dd className="mt-1 font-mono text-xl font-black text-slate-900">{conductFailed ? "—" : pendingConductCount}</dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-slate-900">Lịch sử điểm rèn luyện</h3>
              <p className="mt-0.5 text-xs text-slate-500">Điểm chính thức chỉ hiển thị khi kết quả của học kỳ đã được công nhận.</p>
            </div>
            <DataTable<ApiData>
              cards="lg"
              columns={[
                {
                  key: "period",
                  title: "Học kỳ",
                  align: "left",
                  render: (_, record) => (
                    <div className="font-semibold text-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="whitespace-nowrap">{conductPeriodLabel(record)}</span>
                        {record.isSummer && <TextLabel className="text-xs font-bold text-amber-800">Hè</TextLabel>}
                      </div>
                      {!beforeLeave(record, leave) && <p className="mt-1 text-xs font-normal text-slate-600">Trong thời gian nghỉ</p>}
                      {record.isSummer && (
                        <p className="mt-1 max-w-sm text-xs font-normal leading-4 text-amber-700">
                          {record.note}{record.evaluationTerm ? ` Đánh giá trong ${record.evaluationTerm.termCode} ${record.evaluationTerm.yearCode}.` : " Chưa xác định kỳ đánh giá tiếp theo."}
                        </p>
                      )}
                    </div>
                  ),
                },
                { key: "self", title: "Tự đánh giá", render: (_, record) => <span className="font-mono">{record.scores.self ?? "—"}</span> },
                { key: "class", title: "Lớp", render: (_, record) => <span className="font-mono">{record.scores.class ?? "—"}</span> },
                { key: "department", title: "Khoa", render: (_, record) => <span className="font-mono">{record.scores.department ?? "—"}</span> },
                { key: "recognized", title: "Công nhận", render: (_, record) => <span className="font-mono font-bold text-slate-900">{record.isSummer ? record.scores.sourceTemporary ?? "—" : record.scores.recognized ?? "—"}</span> },
                {
                  key: "classification",
                  title: "Xếp loại",
                  render: (_, record) => record.classification
                    ? <TextLabel className={`whitespace-nowrap text-xs font-bold ${conductClassificationStyle(record.classification)}`}>{record.classification}</TextLabel>
                    : "—",
                },
                { key: "approval", title: "Trạng thái", render: (_, record) => <TextLabel className={`whitespace-nowrap text-xs font-bold ${conductApprovalStyle(record.approval.code)}`}>{record.approval.label}</TextLabel> },
              ]}
              data={conductItems}
              rowKey={(record) => record.id}
              emptyText={conductFailed ? "Chưa tải được điểm rèn luyện. Hãy bấm Thử tải lại dữ liệu." : "Chưa có dữ liệu điểm rèn luyện cho sinh viên này."}
            />
          </div>
        </section>
      )}

      {/* 3. Decisions Tab */}
      {activeTab === "decisions" && !tabLoading && (
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
              Danh sách Quyết định Quản lý
            </h3>
            <p className="text-xs text-slate-500">Các quyết định học vụ, khen thưởng, kỷ luật, cảnh báo học vụ</p>
          </div>

          <DataTable<ApiData>
            cards="lg"
            columns={[
              {
                key: "decision",
                title: "Quyết định",
                align: "left",
                render: (_, d) => (
                  <div>
                    <div className="font-medium text-slate-900">{d.title || d.decisionName}</div>
                    <div className="font-mono text-xs text-slate-500">{d.decisionNumber || d.sDecisionNumber}</div>
                  </div>
                ),
              },
              { key: "signDate", title: "Ngày ký", render: (_, d) => d.signDate ? formatDate(d.signDate) : "—" },
              { key: "term", title: "Học kỳ ghi nhận", render: (_, d) => decisionTermLabel(d.termId, d.yearStudy) },
              {
                key: "kind",
                title: "Loại",
                render: (_, d) => <TextLabel className={`text-xs font-semibold ${d.isAcademicWarning ? "text-red-700" : "text-slate-700"}`}>{decisionKindLabel(d.isAcademicWarning, d)}</TextLabel>,
              },
              ...(decisionsData.some((d: ApiData) => decisionSummary(d.title, d.reason || d.fullText))
                ? [{ key: "summary", title: "Nội dung tóm tắt", cardFull: true, render: (_: ApiData, d: ApiData) => <div className="line-clamp-2 max-w-xs">{decisionSummary(d.title, d.reason || d.fullText) || "—"}</div> }] : []),
              { key: "actions", title: "Thao tác", render: (_, d) => <TableAction icon={FileText} label={`Xem toàn văn quyết định ${d.decisionNumber || ""}`.trim()} tone="emerald" onClick={() => setSelectedDecisionDetail(d)} /> },
            ]}
            data={decisionsData}
            rowKey={(d) => d.id}
            emptyText={failedResources.includes("decisions") ? "Chưa tải được quyết định. Hãy bấm Thử tải lại dữ liệu." : "Sinh viên chưa có quyết định xử lý hoặc khen thưởng nào."}
          />
        </div>
      )}

      {/* 4. Fee Policies Tab */}
      {activeTab === "fee_policies" && !tabLoading && (
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
              Chính sách Miễn giảm Học phí
            </h3>
            <p className="text-xs text-slate-500">Đối tượng chính sách, tỷ lệ miễn giảm và quyết định phê duyệt</p>
          </div>

          {!failedResources.includes("fee-policies") && <FeeTermNote rows={feePoliciesData} />}

          <DataTable<ApiData>
            cards="lg"
            columns={[
              { key: "policy", title: "Tên chính sách / Đối tượng", align: "left", render: (_, f) => <span className="font-semibold text-slate-900">{f.policyName || "Chưa cập nhật"}</span> },
              { key: "rate", title: "Tỷ lệ miễn giảm", render: (_, f) => <TextLabel className="text-emerald-800 font-bold font-mono">{f.coefficientPercent ?? "—"}%</TextLabel> },
              { key: "term", title: "Học kỳ", render: (_, f) => shortTerm(f.termId, f.yearStudy, "Chưa rõ kỳ") },
              { key: "number", title: "Số quyết định", render: (_, f) => <span className="font-mono">{f.decisionNumber || "—"}</span> },
            ]}
            data={feePoliciesData}
            rowKey={(f) => f.id}
            emptyText={failedResources.includes("fee-policies") ? "Chưa tải được chính sách học phí. Hãy bấm Thử tải lại dữ liệu." : "Chưa có chính sách miễn giảm học phí được ghi nhận."}
          />
        </div>
      )}

      {/* Semester transcript tab */}
      {activeTab === "grades" && !tabLoading && <TranscriptTab key={studentId} studentId={studentId} termSummaries={summariesData?.terms}
        open={openTerms.studentId === studentId ? openTerms.terms : {}} onOpenChange={terms => setOpenTerms({ studentId, terms })} />}

      {/* 6. TAB CẢNH BÁO HỌC VỤ & CAN THIỆP */}
      {warningWorkspaceOpened && canReadWarnings && (
        <div hidden={activeTab !== "warnings" || tabLoading}>
        <StudentWarningWorkspace
          key={student.id}
          student={{ id: student.id, fullName: sName, studentCode: sCode, classCode: sClass, programCode: sProgram, advisorName: student.advisor?.fullName ?? null, isInClass: student.isInClass, isSuspended: student.isSuspended, suspension: student.suspension }}
          warning={warningData}
          interventionCase={activeInterventionCase}
          decisions={decisionsData}
          context={termSummaryCards}
          onDraftChange={setSupportDraft}
          recordRequested={recordRequested && activeTab === "warnings" && !tabLoading}
          onRecordStarted={() => setRecordRequested(false)}
          warningFailed={failedResources.includes("warnings")}
          caseFailed={failedResources.includes("interventions")}
          onRetry={retryFailed}
          onUpdated={(warning, interventionCase) => { setWarningData(warning); setActiveInterventionCase(interventionCase); }}
        />
        </div>
      )}

      </div>

      {/* SlideOver Drawer: Toàn văn Quyết định */}
      <SlideOverDrawer
        isOpen={Boolean(selectedDecisionDetail)}
        onClose={() => setSelectedDecisionDetail(null)}
        title={selectedDecisionDetail?.title || selectedDecisionDetail?.decisionName || "Chi tiết Quyết định"}
        subtitle={`Số: ${selectedDecisionDetail?.decisionNumber || selectedDecisionDetail?.sDecisionNumber || "—"}`}
        width="xl"
      >
        {selectedDecisionDetail && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-600 block text-xs uppercase font-bold">Ngày ban hành</span>
                <span className="font-bold text-slate-800">
                  {selectedDecisionDetail.signDate ? formatDate(selectedDecisionDetail.signDate) : "—"}
                </span>
              </div>
              {selectedDecisionDetail.signStaff && <div>
                <span className="text-slate-600 block text-xs uppercase font-bold">Người ký</span>
                <span className="font-bold text-slate-800">{selectedDecisionDetail.signStaff}</span>
              </div>}
              <div>
                <span className="text-slate-600 block text-xs uppercase font-bold">Học kỳ ghi nhận</span>
                <span className="font-bold text-slate-800">{decisionTermLabel(selectedDecisionDetail.termId, selectedDecisionDetail.yearStudy)}</span>
              </div>
              <div>
                <span className="text-slate-600 block text-xs uppercase font-bold">Phân loại</span>
                <span className={selectedDecisionDetail.isAcademicWarning ? "text-red-700 font-bold" : "text-slate-700 font-bold"}>
                  {decisionKindLabel(selectedDecisionDetail.isAcademicWarning, selectedDecisionDetail)}
                </span>
              </div>
            </div>

            {selectedDecisionDetail.reason && (
              <div className="space-y-1">
                <span className="font-bold text-slate-800">Lý do ban hành / Căn cứ:</span>
                <p className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-xl text-amber-900 leading-relaxed">
                  {selectedDecisionDetail.reason}
                </p>
              </div>
            )}

            {decisionSummary(selectedDecisionDetail.title, selectedDecisionDetail.fullText) ? <div className="space-y-1">
              <span className="font-bold text-slate-800">Toàn văn nội dung quyết định:</span>
              <div className="p-4 bg-white border border-slate-200 rounded-xl font-mono text-xs text-slate-700 leading-relaxed whitespace-pre-wrap max-h-80 overflow-y-auto">
                {selectedDecisionDetail.fullText}
              </div>
            </div> : <p className="text-slate-600">Dữ liệu của Trường không kèm nội dung nào ngoài tên quyết định.</p>}
          </div>
        )}
      </SlideOverDrawer>

    </div>
  );
}
