"use client";

import LoadingState, { LoadingIndicator, TableSkeletonRows } from "@/components/ui/LoadingState";

import TableAction from "@/components/ui/TableAction";
import TextLabel, { plainTextClasses } from "@/components/ui/TextLabel";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, CircleHelp, Clock, FileCheck2, Filter, GraduationCap, Info, Search, ShieldAlert, X, FileSpreadsheet, Eye } from "lucide-react";
import { studyTimeline } from "@/lib/academic-timeline";
import Link from "next/link";
import { DATA_TAB_HREF } from "@/lib/settings-tabs";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import DownloadButton from "@/components/ui/DownloadButton";
import { advisorPageTitle } from "@/lib/user-role";
import { finalCohortRuns, runForClass, runOnScreen } from "@/lib/graduation-run-view";
import type { BlockingClass } from "@/lib/graduation-blocking-view";
import BlockingCourses from "@/components/graduation/BlockingCourses";
import { blockerSummary } from "@/lib/graduation-blockers";
import { progressHref } from "@/lib/student-progress-context";
import Modal from "@/components/ui/Modal";
import dynamic from "next/dynamic";
const GraduationStudentSummary = dynamic(() => import("@/components/graduation/GraduationStudentSummary"), { loading: () => <LoadingState variant="detail" label="Đang tải chi tiết tốt nghiệp…" /> });
const GraduationTranscript = dynamic(() => import("@/components/graduation/GraduationTranscript"), { loading: () => <LoadingState variant="detail" label="Đang tải bảng điểm…" /> });
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useAuthStore } from "@/stores/authStore";
import TermSelect from "@/components/TermSelect";
import { useTermChoice } from "@/lib/use-term-choice";
import { formatTermParam, latestOptionLabel, shortTerm, termTitle, withTerm, type TermOption } from "@/lib/term-choice";
import { graduationListUrl, graduationShownTerm, latestRunTerm } from "@/lib/assessment-period-view";
import Tabs from "@/components/ui/Tabs";
import ThesisList from "@/components/graduation/ThesisList";
import { THESIS_VIEW } from "@/lib/thesis-view";
import { rankText } from "@/lib/graduation-rank-view";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const SCREEN_TABS = [
  { id: "graduation", label: "Danh sách" },
  { id: "blocking", label: "Môn còn vướng" },
  { id: "thesis", label: "Làm đồ án" },
];

const STATUS_META: Record<
  string,
  { label: string; short: string; pillBg: string; textColor: string; card: string; cardActive: string; icon: typeof Check }
> = {
  EXPECTED_ELIGIBLE: {
    label: "Đủ yêu cầu",
    short: "Đủ yêu cầu",
    pillBg: "bg-emerald-100 text-emerald-800 border-emerald-300",
    textColor: "text-emerald-700",
    card: "border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/50",
    cardActive: "border-emerald-600 bg-emerald-100/60 ring-2 ring-emerald-500",
    icon: Check,
  },
  PENDING_GRADE: {
    label: "Chỉ chờ điểm",
    short: "Chỉ chờ điểm",
    pillBg: "bg-sky-100 text-sky-800 border-sky-300",
    textColor: "text-sky-700",
    card: "border-sky-200 bg-sky-50/50 hover:bg-sky-100/50",
    cardActive: "border-sky-600 bg-sky-100/60 ring-2 ring-sky-500",
    icon: Clock,
  },
  PENDING_REQUIREMENT: {
    label: "Chờ bổ sung điều kiện",
    short: "Chờ bổ sung",
    pillBg: "bg-sky-100 text-sky-800 border-sky-300",
    textColor: "text-sky-700",
    card: "border-sky-200 bg-sky-50/50 hover:bg-sky-100/50",
    cardActive: "border-sky-600 bg-sky-100/60 ring-2 ring-sky-500",
    icon: CircleHelp,
  },
  NOT_ELIGIBLE: {
    label: "Còn thiếu",
    short: "Còn thiếu",
    pillBg: "bg-amber-100 text-amber-800 border-amber-300",
    textColor: "text-amber-700",
    card: "border-amber-200 bg-amber-50/50 hover:bg-amber-100/50",
    cardActive: "border-amber-600 bg-amber-100/60 ring-2 ring-amber-500",
    icon: AlertTriangle,
  },
  MANUAL_REVIEW: {
    label: "Cần kiểm tra điều kiện",
    short: "Cần kiểm tra",
    pillBg: "bg-slate-200 text-slate-700 border-slate-300",
    textColor: "text-slate-600",
    card: "border-slate-200 bg-slate-50/70 hover:bg-slate-100",
    cardActive: "border-slate-600 bg-slate-100 ring-2 ring-slate-400",
    icon: ShieldAlert,
  },
};

// The last two are rare, so their cards appear only when someone is in them.
const STATUS_ORDER = ["EXPECTED_ELIGIBLE", "PENDING_GRADE", "NOT_ELIGIBLE", "PENDING_REQUIREMENT", "MANUAL_REVIEW"] as const;
const ALWAYS_SHOWN_STATUSES = 3;

function statusMeta(status: string) {
  return STATUS_META[status] || STATUS_META.MANUAL_REVIEW;
}

function formatNumber(value: unknown, digits = 0) {
  if (value === null || value === undefined || value === "") return "—";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString("vi-VN", { maximumFractionDigits: digits, minimumFractionDigits: digits }) : "—";
}

function configuredThreshold(sourceSnapshot: ApiData, ruleCode: string, fallback: number | null) {
  const rules = Array.isArray(sourceSnapshot?.rules) ? sourceSnapshot.rules : [];
  const raw = rules.find((rule: ApiData) => rule.code === ruleCode)?.requiredValue;
  const value = raw == null || typeof raw === "string" && !raw.trim() ? NaN : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export default function GraduationForecastPage() {
  return (
    <Suspense fallback={<LoadingState variant="cards" label="Đang tải các đợt xét tốt nghiệp…" />}>
      <GraduationForecastContent />
    </Suspense>
  );
}

function GraduationForecastContent() {
  const { user, can, status } = useAuthStore();
  const term = useTermChoice();
  const chosen = term.selected;
  // Only needed to name another term, so a page without a choice does not reload when the list arrives.
  const termOptions = chosen ? term.options : null;
  const termReady = term.ready;
  const summerSelected = Boolean(chosen?.isSummer);
  const summerAnchor = chosen?.isSummer ? chosen.anchor : null;
  const isClassAdvisor = user?.role === "CLASS_ADVISOR";
  const isFacultyBoard = user?.role === "FACULTY_BOARD";

  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tabParam = params.get("tab");
  const activeTab = tabParam === "blocking" || tabParam === "thesis" ? tabParam : "graduation";
  const thesisTab = activeTab === "thesis";
  const changeTab = (tab: string) => {
    const next = new URLSearchParams(params.toString());
    if (tab === "graduation") next.delete("tab"); else next.set("tab", tab);
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  const scopeBadgeText = isClassAdvisor
    ? null
    : isFacultyBoard
    ? `Phạm vi: ${user?.facultyCode ? `Khoa ${user.facultyCode}` : "Phạm vi Khoa"}`
    : null;

  const pageTitle = isClassAdvisor
    ? advisorPageTitle("Xét tốt nghiệp", user?.className)
    : isFacultyBoard
    ? "Xét tốt nghiệp Khoa"
    : "Xét tốt nghiệp";

  const [runs, setRuns] = useState<ApiData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  // The term choice the runs on screen were loaded for, and where to look when it has none.
  const [runsTerm, setRunsTerm] = useState<string | null>(null);
  const [latestTerm, setLatestTerm] = useState<TermOption | null>(null);
  const runsRequestRef = useRef(0);
  const awaitingTerm = !termReady || runsTerm !== (chosen?.id ?? "");

  // Selected batch
  const [selectedRun, setSelectedRun] = useState<ApiData | null>(null);

  // Student list in selected batch
  const [students, setStudents] = useState<ApiData[]>([]);
  const [studentPage, setStudentPage] = useState(1);
  const studentPageSize = 20;
  const [studentTotal, setStudentTotal] = useState(0);
  const [batchClasses, setBatchClasses] = useState<ApiData[]>([]);
  const [statusCounts, setStatusCounts] = useState({ all: 0, EXPECTED_ELIGIBLE: 0, PENDING_GRADE: 0, NOT_ELIGIBLE: 0, PENDING_REQUIREMENT: 0, MANUAL_REVIEW: 0 });
  const [studentsError, setStudentsError] = useState("");
  const [statisticsError, setStatisticsError] = useState("");
  const [statisticsScope, setStatisticsScope] = useState("");
  // The run and class whose list asked for the rank column.
  const [rankScope, setRankScope] = useState("");
  const [studentsRetry, setStudentsRetry] = useState(0);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [keyword, setKeyword] = useState("");

  // Class filter (Lớp)
  const [classFilter, setClassFilter] = useState("all");

  const statisticsReady = statisticsScope === `${selectedRun?.id}:${classFilter}`;
  const showRank = rankScope === `${selectedRun?.id}:${classFilter}`;
  const columns = showRank ? 7 : 6;
  // A count not yet known shows as loading; after a failed load nothing is on its way.
  const uncounted = studentsError ? "—" : "…";

  // Student Detail Modal
  const [selectedStudent, setSelectedStudent] = useState<ApiData | null>(null);
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentError, setStudentError] = useState("");
  const studentRequestRef = useRef<AbortController | null>(null);
  useEffect(() => () => studentRequestRef.current?.abort(), []);
  const closeStudent = () => { studentRequestRef.current?.abort(); setSelectedStudent(null); setStudentLoading(false); };
  const [studentModalTab, setStudentModalTab] = useState<"summary" | "transcript">("summary");

  const changeStatusFilter = (value: string) => { setStatusFilter(value); setStudentPage(1); };
  const changeClassFilter = (value: string) => { setClassFilter(value); setStudentPage(1); };
  const changeKeyword = (value: string) => { setKeyword(value); setStudentPage(1); };

  useEffect(() => {
    if (!selectedRun) return;
    const controller = new AbortController();
    // This effect starts an API request for the selected page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStudentsLoading(true);
    setStudentsError("");
    setStatisticsError("");
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ page: String(studentPage), pageSize: String(studentPageSize) });
        if (statusFilter !== "all") params.set("status", statusFilter);
        if (classFilter !== "all") params.set("classId", classFilter);
        if (keyword.trim()) params.set("keyword", keyword.trim());
        const response = await apiFetch(`/api/v1/graduation-evaluations/${selectedRun.id}/students?${params}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || "Không thể tải danh sách sinh viên.");
        if (controller.signal.aborted) return;
        setStudents(data.items || []);
        setStudentTotal(data.total ?? 0);
        setRankScope(data.showRank ? `${selectedRun.id}:${classFilter}` : "");
        if (typeof data.statusCounts?.all === "number") {
          setBatchClasses(data.classes || []);
          setStatusCounts({ all: 0, EXPECTED_ELIGIBLE: 0, PENDING_GRADE: 0, NOT_ELIGIBLE: 0, PENDING_REQUIREMENT: 0, MANUAL_REVIEW: 0, ...data.statusCounts });
          setStatisticsScope(`${selectedRun.id}:${classFilter}`);
        } else {
          setStatisticsScope("");
          setStatisticsError("Chưa nhận được thống kê từ máy chủ. Vui lòng tải lại dữ liệu.");
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setStudents([]);
          setStudentTotal(0);
          setRankScope("");
          setStudentsError(error instanceof Error ? error.message : "Không thể tải danh sách sinh viên.");
        }
      } finally {
        if (!controller.signal.aborted) setStudentsLoading(false);
      }
    }, keyword.trim() ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [selectedRun, studentPage, statusFilter, classFilter, keyword, studentsRetry]);

  const loadInitial = useCallback(async () => {
    const request = ++runsRequestRef.current;
    setLoading(true);
    setLoadError("");
    // Nothing picked under the previous choice carries over.
    studentRequestRef.current?.abort();
    setSelectedStudent(null);
    setStudentLoading(false);
    setRuns([]);
    setSelectedRun(null);
    setLatestTerm(null);
    setStudents([]);
    setStudentTotal(0);
    setStudentsLoading(false);
    setStudentsError("");
    setStatisticsError("");
    setStatisticsScope("");
    setRankScope("");
    try {
      const runResponse = await apiFetch(graduationListUrl(chosen));
      if (!runResponse.ok) throw new Error("Không thể tải danh sách đợt xét tốt nghiệp.");
      const runData = await runResponse.json();
      if (request !== runsRequestRef.current) return;
      const fetchedRuns: ApiData[] = Array.isArray(runData.items) ? runData.items : [];
      setRuns(fetchedRuns);

      if (fetchedRuns.length === 0 && termOptions) {
        // Without this list there is simply no other term to offer.
        const everyRun = await apiFetch(graduationListUrl(null)).catch(() => null);
        if (everyRun?.ok) {
          const body = await everyRun.json();
          if (request === runsRequestRef.current) setLatestTerm(latestRunTerm(body.items ?? [], termOptions));
        }
      }

      // Only the final cohort and overdue cohorts are reviewed for graduation.
      const [firstFinalRun] = finalCohortRuns(fetchedRuns);
      if (firstFinalRun) {
        setSelectedRun(firstFinalRun);
        setStudentPage(1);
        setStatusFilter("all");
        setClassFilter("all");
        setKeyword("");
      }
    } catch (error) {
      if (request === runsRequestRef.current) setLoadError(error instanceof Error ? error.message : "Không thể tải dữ liệu.");
    } finally {
      if (request === runsRequestRef.current) {
        setLoading(false);
        setRunsTerm(chosen?.id ?? "");
      }
    }
  }, [chosen, termOptions]);

  // The choice the runs were last asked for. Coming back to a tab does not ask again.
  const loadedForRef = useRef<typeof loadInitial | null>(null);

  // Summer is never assessed for graduation, so there is no list to ask for.
  useEffect(() => {
    if (!termReady || summerSelected || thesisTab) return;
    if (loadedForRef.current === loadInitial) return;
    const timer = window.setTimeout(() => {
      loadedForRef.current = loadInitial;
      void loadInitial();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInitial, termReady, summerSelected, thesisTab]);

  const selectRun = async (run: ApiData) => {
    setSelectedRun(run);
    setStatusFilter("all");

    setClassFilter("all");

    setKeyword("");
    setStudentPage(1);
  };

  const openStudent = async (student: ApiData, defaultTab: "summary" | "transcript" = "summary") => {
    if (!selectedRun) return;
    studentRequestRef.current?.abort();
    const controller = new AbortController();
    studentRequestRef.current = controller;
    setSelectedStudent({ student });
    setStudentError("");
    setStudentLoading(true);
    setStudentModalTab(defaultTab);
    try {
      const response = await apiFetch(`/api/v1/graduation-evaluations/${selectedRun.id}/students/${student.studentId}`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || "Không thể tải chi tiết sinh viên.");
      if (!controller.signal.aborted) setSelectedStudent(data);
    } catch (error) {
      if (!controller.signal.aborted) setStudentError(error instanceof Error ? error.message : "Không thể tải chi tiết sinh viên.");
    } finally {
      if (!controller.signal.aborted) setStudentLoading(false);
    }
  };

  const finalRuns = useMemo(() => finalCohortRuns(runs), [runs]);

  // Figures belong to a run in the list on screen.
  const shownRun = awaitingTerm || summerSelected ? null : runOnScreen(selectedRun, finalRuns);
  const selectedTotalCreditsThreshold = configuredThreshold(shownRun?.sourceSnapshot, "TOTAL_CREDITS", null);
  const classLabel = batchClasses.find((cls) => cls.classId === classFilter)?.className ?? "đã chọn";

  // At "Mới nhất" each tab names the term its own figures belong to.
  const [thesisLatest, setThesisLatest] = useState<string | null>(null);
  const termKey = chosen?.id ?? "latest";
  const [thesisView, setThesisView] = useState({ ...THESIS_VIEW, termKey: "" });
  const [blockingLatest, setBlockingLatest] = useState<string | null>(null);
  const latestShown = activeTab === "graduation"
    ? awaitingTerm || loading ? null : graduationShownTerm(shownRun, runs, term.options)
    : term.options.find(option => option.id === (thesisTab ? thesisLatest : blockingLatest)) ?? null;

  // A class chosen on the blocking tab stays chosen on the list, with the run that holds it.
  const chooseBlockingClass = (classId: string, classes: BlockingClass[]) => {
    changeClassFilter(classId);
    setSelectedRun(runForClass(finalRuns, classes, classId, selectedRun));
  };

  // Graduation status cards and options, counted within the selected class scope.
  const shownStatuses = STATUS_ORDER.filter((key, index) =>
    index < ALWAYS_SHOWN_STATUSES || statusFilter === key || (statisticsReady && statusCounts[key] > 0));
  const statusOptions = [
    { key: "all", label: "Tất cả", count: statisticsReady ? statusCounts.all : uncounted },
    ...shownStatuses.map((key) => ({ key, label: STATUS_META[key].label, count: statisticsReady ? statusCounts[key] : uncounted })),
  ];

  // ==========================================
  // FILTERED STUDENTS LIST
  // ==========================================
  const filteredStudents = students;

  if (status !== "loading" && status !== "idle" && !can("graduation.read")) {
    return <ForbiddenState />;
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto text-slate-800">
      {/* 1. Header & Actions */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 pb-5">
        <div>
          <div className="flex items-center gap-2 flex-wrap text-xs font-semibold uppercase tracking-wider text-lime-700">
            <GraduationCap size={18} className="text-lime-600" />
            <span>Đại học Đà Lạt • Quản lý Đào tạo</span>
            {scopeBadgeText && (
              <>
                <span className="text-slate-300">•</span>
                <TextLabel className="inline-flex items-center text-xs font-medium text-emerald-700 lowercase first-letter:uppercase">
                  {scopeBadgeText}
                </TextLabel>
              </>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {pageTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {thesisTab
              ? "Ai được làm đồ án tốt nghiệp ở kỳ đang xem, ai chưa đăng ký."
              : "Sinh viên khóa cuối ở kỳ đang xem (từ học kỳ thứ 9 theo năm nhập học): ai đủ yêu cầu, ai còn vướng gì."}
          </p>
        </div>
        <TermSelect id="graduation-term" label="Kỳ xét tốt nghiệp" options={term.options} value={term.value} state={term.state} onChange={term.select} onRetry={term.retry}
          latestLabel={latestOptionLabel(term.value ? null : latestShown)} />
      </header>

      <Tabs tabs={SCREEN_TABS} activeTab={activeTab} onChange={changeTab} />

      {summerSelected ? (
        <div role="status" className="rounded-2xl border border-slate-200 bg-white px-5 py-6 text-sm text-slate-700 shadow-xs">
          <p>Học kỳ hè không xét tốt nghiệp.{summerAnchor ? ` Xét theo kỳ chính ${termTitle(summerAnchor)}.` : ""}</p>
          {summerAnchor && (
            <button type="button" onClick={() => term.select(formatTermParam(summerAnchor))} className="mt-3 rounded-lg bg-lime-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">Xem {termTitle(summerAnchor)}</button>
          )}
        </div>
      ) : !termReady && term.state === "failed" ? null : thesisTab ? (
        termReady ? <ThesisList key={chosen?.id ?? "latest"} term={chosen} onLatestTerm={setThesisLatest}
          view={thesisView.termKey === termKey ? thesisView : THESIS_VIEW} onViewChange={(view) => setThesisView({ ...view, termKey })} /> : <LoadingState variant="table" label="Đang tải danh sách xét làm đồ án…" />
      ) : activeTab === "blocking" ? (
        !termReady || awaitingTerm || loading ? <LoadingState variant="table" label="Đang tải danh sách môn còn vướng…" />
          : <BlockingCourses key={chosen?.id ?? "latest"} term={chosen} classId={classFilter} onClassChange={chooseBlockingClass} onLatestTerm={setBlockingLatest} />
      ) : (
        <>
      {studentsError && <div role="alert" className="text-sm text-rose-700">{studentsError} <button type="button" onClick={() => setStudentsRetry((value) => value + 1)} className="font-semibold underline">Thử lại</button></div>}
      {/* 2. CHỌN CHƯƠNG TRÌNH CỦA KHÓA CUỐI */}
      <section aria-labelledby="batch-selector-heading" className="space-y-3.5">
        <h2 id="batch-selector-heading" className="text-base font-bold text-slate-900">
          Chọn chương trình
        </h2>

        {loading || awaitingTerm ? (
          <LoadingState variant="cards" label="Đang tải các đợt xét tốt nghiệp…" />
        ) : loadError ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800">
            <AlertTriangle className="mx-auto mb-2 text-rose-600" size={24} />
            <p className="font-semibold">{loadError}</p>
            <button
              type="button"
              onClick={() => { invalidateApiCache(); void loadInitial(); }}
              className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : runs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-8 text-center">
            <FileCheck2 size={36} className="mx-auto text-slate-400 mb-2" />
            <p className="font-bold text-slate-800">{chosen ? `Chưa có đợt xét tốt nghiệp ở ${termTitle(chosen)}.` : "Chưa có đợt xét tốt nghiệp."}</p>
            {latestTerm ? (
              <button type="button" onClick={() => term.select(formatTermParam(latestTerm))} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">Xem {termTitle(latestTerm)}</button>
            ) : !chosen && (
              <p className="mt-1 text-xs text-slate-500">
                Đợt mới được tạo khi dữ liệu được cập nhật.
                {can("data.sync") && <> <Link href={DATA_TAB_HREF} className="font-semibold text-lime-800 underline underline-offset-4">Mở Cập nhật dữ liệu</Link></>}
              </p>
            )}
          </div>
        ) : finalRuns.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-8 text-center">
            <FileCheck2 size={36} className="mx-auto text-slate-400 mb-2" />
            <p className="font-bold text-slate-800">{chosen ? `Chưa có khóa năm cuối ở ${termTitle(chosen)}` : "Các đợt xét hiện có chưa có khóa năm cuối"}</p>
            {can("progress.read") && (
              <Link href={withTerm("/training-progress", term.value)} className="mt-2 inline-block text-xs font-semibold text-lime-800 underline underline-offset-4">Xem Tiến độ đào tạo</Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {finalRuns.map((run) => {
              const isSelected = selectedRun?.id === run.id;

              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => void selectRun(run)}
                  className={`group relative flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    isSelected
                      ? "border-lime-500 bg-lime-50/40 shadow-xs ring-2 ring-lime-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <TextLabel className="inline-flex font-mono text-xs font-bold text-slate-700 shrink-0">
                      {run.cohortCode || "Khóa"}
                    </TextLabel>
                    <span className="text-sm font-bold text-slate-900 truncate">
                      {run.programName || run.programCode}
                    </span>
                  </div>

                  <div className="shrink-0">
                    {isSelected ? (
                      <TextLabel className="inline-flex items-center gap-1 text-xs font-bold text-lime-700">

                        Đang xem
                      </TextLabel>
                    ) : (
                      <TextLabel className="inline-flex items-center text-xs font-medium text-slate-400 group-hover:text-slate-700 group-hover:bg-slate-100 transition">
                        Bấm để xem
                      </TextLabel>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. KHU VỰC THỐNG KÊ TỔNG QUAN & DANH SÁCH SINH VIÊN */}
      {shownRun && (
        <section
          aria-labelledby="student-list-heading"
          className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
        >
          {/* Header đợt đang xem & Nút tải xuất file */}
          <div className="border-b border-slate-200 bg-slate-50/80 p-4 sm:p-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 id="student-list-heading" className="text-base font-bold text-slate-900">
                Danh sách xét: {shownRun.cohortCode} • {shownRun.programName || shownRun.programCode}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Đợt xét: {shortTerm(shownRun.assessmentTermCode, shownRun.assessmentAcademicYear)} • Tổng số:{" "}
                <strong className="text-slate-800">{statisticsReady ? statusCounts.all : uncounted} sinh viên {classFilter !== "all" && `(Lớp ${classLabel})`}</strong>
                {" • "}Chuẩn CTĐT: <strong className="text-slate-800">{selectedTotalCreditsThreshold == null ? "Chưa có định mức" : `${selectedTotalCreditsThreshold} tín chỉ`}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">

              {can("graduation.export") && (
                <div className="flex items-center gap-1.5 ml-2">
                  <DownloadButton
                    path={`/api/v1/graduation-evaluations/${shownRun.id}/export?format=xlsx`}
                    fileName="xet_tot_nghiep.xlsx"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-emerald-700 cursor-pointer"
                  >
                    Xuất Excel
                  </DownloadButton>
                  <DownloadButton
                    path={`/api/v1/graduation-evaluations/${shownRun.id}/export?format=pdf`}
                    fileName="xet_tot_nghiep.pdf"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-rose-700 cursor-pointer"
                  >
                    Xuất PDF
                  </DownloadButton>
                </div>
              )}
            </div>
          </div>

          {/* ========================================================= */}
          {/* ĐÁNH GIÁ ĐIỀU KIỆN TỐT NGHIỆP                   */}
          {/* ========================================================= */}
            <div className="p-4 sm:p-5 space-y-5 bg-white">
              {statisticsError ? (
                <div role="alert" className="flex items-center justify-between gap-3 text-xs text-rose-700">
                  <span>{statisticsError}</span>
                  <button type="button" disabled={studentsLoading} onClick={() => setStudentsRetry((value) => value + 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-50">
                    Thử lại thống kê
                  </button>
                </div>
              ) : !statisticsReady && !studentsError && (
                <LoadingIndicator label="Đang tải thống kê đợt đánh giá…" />
              )}
              {/* THẺ ĐẾM THEO TRẠNG THÁI: BẤM ĐỂ LỌC, BẤM LẠI ĐỂ XEM TẤT CẢ */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {shownStatuses.map((key) => {
                  const meta = STATUS_META[key];
                  const active = statusFilter === key;
                  const Icon = meta.icon;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => changeStatusFilter(active ? "all" : key)}
                      className={`rounded-xl border p-4 text-left transition cursor-pointer ${active ? meta.cardActive : meta.card}`}
                    >
                      <span className={`flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider ${meta.textColor}`}>
                        {meta.label}
                        <Icon size={18} aria-hidden="true" className="shrink-0" />
                      </span>
                      <span className={`mt-2 block font-mono text-3xl font-extrabold ${meta.textColor}`}>{statisticsReady ? statusCounts[key] : uncounted}</span>
                      <span className={`mt-1 block text-xs ${meta.textColor}`}>{active ? "Bấm để xem tất cả" : "Bấm để lọc"}</span>
                    </button>
                  );
                })}
              </div>

              {/* BỘ LỌC TRẠNG THÁI, CHỌN LỚP VÀ Ô TÌM KIẾM */}
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between pt-2">
                <div className="flex items-center gap-2">
                  <label htmlFor="graduation-status-filter" className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                    Trạng thái:
                  </label>
                  <select
                    id="graduation-status-filter"
                    value={statusFilter}
                    onChange={(e) => changeStatusFilter(e.target.value)}
                    className="h-10 min-w-0 flex-1 sm:flex-none rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-lime-500 focus:ring-2 focus:ring-lime-100 cursor-pointer"
                  >
                    {statusOptions.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label} ({option.count})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
                  {batchClasses.length > 1 ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-500 font-semibold whitespace-nowrap">Lớp:</span>
                      <select aria-label="Lớp học"
                        value={classFilter}
                        onChange={(e) => changeClassFilter(e.target.value)}
                        className="h-10 rounded-xl border border-slate-200 bg-slate-50/50 px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-lime-500 focus:bg-white focus:ring-2 focus:ring-lime-100 cursor-pointer"
                      >
                        <option value="all">Tất cả lớp ({batchClasses.reduce((sum, cls) => sum + cls.count, 0)} SV)</option>
                        {batchClasses.map((cls) => {
                          const count = cls.count;
                          return (
                            <option key={cls.classId || cls.className} value={cls.classId || ""}>
                              {cls.className} ({count} SV)
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ) : (batchClasses[0]?.className || user?.className) && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-500 font-semibold whitespace-nowrap">Lớp:</span>
                      <TextLabel className="h-10 flex items-center text-xs font-bold text-slate-800">
                        {batchClasses[0]?.className || user?.className}
                      </TextLabel>
                    </div>
                  )}

                  <div className="relative w-full sm:w-72">
                    <Search size={15} className="pointer-events-none absolute left-3.5 top-3 text-slate-400" />
                    <input aria-label="Tìm sinh viên"
                      value={keyword}
                      onChange={(e) => changeKeyword(e.target.value)}
                      placeholder="Tìm họ tên, MSSV..."
                      className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-8 text-xs outline-none transition focus:border-lime-500 focus:bg-white focus:ring-2 focus:ring-lime-100"
                    />
                    {keyword && (
                      <button
                        type="button"
                        onClick={() => changeKeyword("")}
                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* THANH THÔNG TIN BỘ LỌC ĐANG ÁP DỤNG */}
              {(classFilter !== "all" || statusFilter !== "all" || keyword) && (
                <div className="flex flex-wrap items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                  <span className="font-semibold text-slate-500 flex items-center gap-1">
                    <Filter size={13} /> Đang lọc:
                  </span>
                  {classFilter !== "all" && (
                    <TextLabel className="inline-flex items-center gap-1 font-medium text-slate-700">
                      Lớp: {classLabel}

                    </TextLabel>
                  )}
                  {statusFilter !== "all" && (
                    <TextLabel className="inline-flex items-center gap-1 font-medium text-slate-700">
                      Trạng thái: {statusMeta(statusFilter).label}

                    </TextLabel>
                  )}

                  {keyword && (
                    <TextLabel className="inline-flex items-center gap-1 font-medium text-slate-700">
                      Từ khóa: &quot;{keyword}&quot;

                    </TextLabel>
                  )}
                  <span className="text-slate-400">({studentsError ? "—" : studentTotal} sinh viên)</span>
                  <button
                    type="button"
                    onClick={() => {
                      changeClassFilter("all");
                      changeStatusFilter("all");

                      changeKeyword("");
                    }}
                    className="ml-auto font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                  >
                    Xóa tất cả bộ lọc
                  </button>
                </div>
              )}

              {/* BẢNG DANH SÁCH SINH VIÊN */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="table-cards w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-3.5 text-left table-cell-left">Họ tên & MSSV</th>
                      <th scope="col" className="px-3 py-3.5 text-center table-cell-center">Khóa / Lớp</th>
                      <th scope="col" className="px-3 py-3.5 text-center table-cell-center">Tích lũy / Tổng CTĐT</th>
                      <th scope="col" className="px-3 py-3.5 text-left table-cell-left">Còn vướng gì</th>
                      {showRank && <th scope="col" className="px-3 py-3.5 text-center table-cell-center">Hạng dự kiến</th>}
                      <th scope="col" className="px-3 py-3.5 text-center table-cell-center">Trạng thái</th>
                      <th scope="col" className="px-4 py-3.5 text-center table-cell-center">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentsLoading ? (
                        <TableSkeletonRows columns={columns} />
                    ) : studentsError ? (
                      <tr>
                        <td colSpan={columns} className="py-16 text-center text-sm text-slate-500">
                          Chưa tải được danh sách sinh viên. Bấm &quot;Thử lại&quot; ở đầu trang.
                        </td>
                      </tr>
                    ) : filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={columns} className="py-16 text-center text-slate-500">
                          <p className="font-semibold text-slate-700">Không có sinh viên nào phù hợp bộ lọc</p>
                          <p className="text-xs text-slate-400 mt-1">Hãy thử xóa từ khóa tìm kiếm hoặc bấm &quot;Xóa tất cả bộ lọc&quot;.</p>
                          <button
                            type="button"
                            onClick={() => {
                              changeClassFilter("all");
                              changeStatusFilter("all");

                              changeKeyword("");
                            }}
                            className={`table-text-action text-filter ${plainTextClasses(`table-text-action ${plainTextClasses("mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs")}`)}`}
                          >
                            Xóa bộ lọc
                          </button>
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map((student) => {
                        const meta = statusMeta(student.finalStatus);
                        const credits = student.totalCredits == null ? null : Number(student.totalCredits);
                        const completionPercent = credits != null && selectedTotalCreditsThreshold != null && selectedTotalCreditsThreshold > 0 ? Math.min(100, Math.round((credits / selectedTotalCreditsThreshold) * 100)) : null;
                        const rank = rankText(student.expectedRank);

                        return (
                          <tr
                            key={student.id}
                            onClick={() => void openStudent(student, "summary")}
                            className="transition hover:bg-lime-50/20 cursor-pointer"
                          >
                            {/* Họ tên & MSSV */}
                            <td className="px-4 py-3.5 text-left table-cell-left">
                              <p className="font-bold text-slate-900 text-sm hover:text-lime-700 transition">
                                {student.sStudentName}
                              </p>
                              <p className="whitespace-nowrap font-mono text-xs text-slate-500 mt-0.5">MSSV: {student.sStudentId}</p>
                            </td>

                            {/* Khóa / Lớp */}
                            <td className="px-3 py-3.5 text-center table-cell-center" data-label="Khóa / Lớp">
                              <TextLabel className="inline-block font-mono text-xs font-semibold text-slate-700">
                                {student.sClassName || shownRun.cohortCode || "—"}
                              </TextLabel>
                            </td>

                            {/* Tín chỉ tích lũy / Tổng CTĐT */}
                            <td className="px-3 py-3.5 text-center table-cell-center" data-label="Tích lũy / Tổng CTĐT">
                              <div className="inline-flex flex-col items-center">
                                <div>
                                  <span className="font-mono text-sm font-bold text-slate-900">{formatNumber(credits)}</span>
                                  <span className="text-slate-400 text-xs"> / {selectedTotalCreditsThreshold ?? "—"}</span>
                                </div>
                                {completionPercent != null ? <div className="w-20 bg-slate-100 rounded-full h-1.5 mt-1 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      completionPercent >= 100
                                        ? "bg-emerald-500"
                                        : completionPercent >= 80
                                          ? "bg-sky-500"
                                          : "bg-amber-500"
                                    }`}
                                    style={{ width: `${completionPercent}%` }}
                                  />
                                </div> : <span className="mt-1 text-xs text-slate-500">Chưa đủ căn cứ tính tỷ lệ</span>}
                              </div>
                            </td>

                            {/* Còn vướng gì */}
                            <td className="px-3 py-3.5 text-left table-cell-left" data-label="Còn vướng gì" data-wide>
                              <p className="min-w-52 text-slate-700">{blockerSummary(student)}</p>
                            </td>

                            {/* Hạng dự kiến */}
                            {showRank && (
                              <td className="px-3 py-3.5 text-center table-cell-center" data-label="Hạng dự kiến">
                                <span className="font-bold text-slate-900">{rank.label}</span>
                                {rank.note && <p className="mx-auto mt-0.5 min-w-44 text-xs text-amber-700">{rank.note}</p>}
                              </td>
                            )}

                            {/* Trạng thái */}
                            <td className="px-3 py-3.5 text-center table-cell-center whitespace-nowrap" data-label="Trạng thái">
                              <TextLabel className={`inline-flex items-center gap-1.5     text-xs font-bold ${meta.pillBg}`}>

                                {meta.short}
                              </TextLabel>
                            </td>

                            {/* Thao tác */}
                            <td className="px-4 py-3.5 text-center table-cell-center" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-center gap-1.5">
                                <TableAction
                                  icon={FileSpreadsheet}
                                  label="Bảng điểm"
                                  tone="lime"
                                  disabled={studentLoading}
                                  onClick={() => void openStudent(student, "transcript")}
                                />
                                <TableAction
                                  icon={Eye}
                                  label="Xem chi tiết"
                                  disabled={studentLoading}
                                  onClick={() => void openStudent(student, "summary")}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {studentTotal > studentPageSize && (
                <div className="flex items-center justify-end gap-2 text-xs">
                  <button type="button" disabled={studentsLoading || studentPage <= 1} onClick={() => setStudentPage((value) => value - 1)} className="rounded-lg border px-2 py-1 disabled:opacity-40">Trang trước</button>
                  <span>{studentPage} / {Math.ceil(studentTotal / studentPageSize)}</span>
                  <button type="button" disabled={studentsLoading || studentPage * studentPageSize >= studentTotal} onClick={() => setStudentPage((value) => value + 1)} className="rounded-lg border px-2 py-1 disabled:opacity-40">Trang sau</button>
                </div>
              )}
            </div>
        </section>
      )}
        </>
      )}

      {/* 4. MODAL CHI TIẾT ĐIỀU KIỆN TỐT NGHIỆP */}
      <Modal
        isOpen={Boolean(selectedStudent)}
        onClose={closeStudent}
        title={
          selectedStudent ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-slate-900">
                {selectedStudent.student?.sStudentName || selectedStudent.student?.studentName || "Hồ sơ sinh viên"}
              </span>
              <TextLabel className="font-mono text-xs font-semibold text-slate-700">
                MSSV: {selectedStudent.student?.sStudentId || selectedStudent.student?.studentId}
              </TextLabel>
            </div>
          ) : (
            "Hồ sơ sinh viên"
          )
        }
        description={
          selectedStudent ? (() => {
            const s = selectedStudent.student;
            const cohortMatch =
              s?.sClassName?.match(/K(\d{2})/i) ||
              s?.cohortCode?.match(/K(\d{2})/i) ||
              s?.sStudentId?.match(/^\d{2}(\d{2})/i);
            const cohortNum = cohortMatch ? Number(cohortMatch[1]) : null;
            const timeline = studyTimeline(cohortNum, s?.assessmentAcademicYear, s?.assessmentTermCode);
            const isOngoing = timeline?.isOngoing ?? false;
            const sYear = timeline?.studyYear ?? null;

            return (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1">
                <span>Lớp: <strong className="font-medium text-slate-700">{s?.sClassName || s?.className || "Chưa có"}</strong></span>
                <span>•</span>
                <span>Ngành: <strong className="font-medium text-slate-700">{s?.sProgramCode || s?.programName || "—"}</strong></span>
                {cohortNum && (
                  <>
                    <span>•</span>
                    <span>Khóa: <strong className="font-medium text-slate-700">K{cohortNum} {isOngoing ? `(Năm ${sYear})` : "(Năm cuối)"}</strong></span>
                  </>
                )}
              </div>
            );
          })() : undefined
        }
        maxWidth="6xl"
        footer={
          <button
            type="button"
            onClick={closeStudent}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-600"
          >
            Đóng
          </button>
        }
      >
        {(() => {
          if (!selectedStudent) return null;
          if (studentLoading) return <LoadingState variant="detail" label="Đang tải chi tiết sinh viên…" />;
          if (studentError) return <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><p>{studentError}</p><button type="button" onClick={() => void openStudent(selectedStudent.student, studentModalTab)} className="mt-2 font-semibold underline cursor-pointer">Thử lại</button></div>;
          const { grades: rawGrades = [], forecast } = selectedStudent;
          const cleanGrades = (rawGrades || []).filter((g: ApiData) => {
            const code = String(g.courseCode || g.sCurriculumId || "").toUpperCase();
            const name = String(g.courseName || g.sCourseName || "").toLowerCase();
            return !code.startsWith("SHCD") && !name.includes("sinh hoạt công dân");
          });

          const grades = cleanGrades;

          return (
            <div className="space-y-4">
              <div className="flex w-fit gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold">
                {([["summary", "Điều kiện"], ["transcript", "Bảng điểm"]] as const).map(([tab, label]) => (
                  <button key={tab} type="button" aria-pressed={studentModalTab === tab} onClick={() => setStudentModalTab(tab)}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${studentModalTab === tab ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"}`}>
                    {label}
                  </button>
                ))}
              </div>
              {studentModalTab === "transcript" ? <GraduationTranscript grades={grades} /> : forecast ? (
                <GraduationStudentSummary
                  forecast={forecast}
                  student={selectedStudent.student}
                  requirements={Array.isArray(selectedStudent.requirements) ? selectedStudent.requirements : []}
                  progressHref={can("progress.read") ? progressHref(selectedStudent.student.studentId, term.value) : null}
                />
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-slate-600">
                  <Info size={24} className="mx-auto text-slate-400 mb-2" />
                  <p className="font-bold text-slate-800">Chưa có danh mục chương trình đào tạo để đối chiếu</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Vui lòng cấu hình danh mục môn học của CTĐT hoặc liên hệ quản trị viên để cập nhật dữ liệu.
                  </p>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

    </div>
  );
}
