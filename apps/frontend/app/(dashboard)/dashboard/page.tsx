"use client";

import LoadingState from "@/components/ui/LoadingState";

import TextLabel from "@/components/ui/TextLabel";
import { Suspense, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, Line, PieChart, Pie, Cell, ComposedChart, Scatter,
} from "recharts";
import FilterBar from "@/components/ui/FilterBar";
import ContactToday from "@/components/dashboard/ContactToday";
import TermSelect from "@/components/TermSelect";
import { formatTermParam, latestOptionLabel, shortTerm, termTitle, withTerm } from "@/lib/term-choice";
import { useTermChoice } from "@/lib/use-term-choice";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { dashboardHeading } from "@/lib/user-role";
import { readApiJson } from "@/lib/api-data";
import { lockedClassName } from "@/lib/class-filter-options";
import { classLabel } from "@/lib/academic-labels";
import { dashboardLatestTerm, forecastCardView, progressCardTerm, warningCardView, type PeriodAnchor } from "@/lib/dashboard-cards";
import { ACADEMIC_BANDS, academicBandColor, warningChartLayout } from "@/lib/dashboard-charts";
import { useAuthStore } from "@/stores/authStore";
import { decimal } from "@/lib/format-number";

interface FilterState {
  programCode?: string;
  classId?: string;
  gpaScope: "cumulative" | "term";
  gpaAggregation: "average" | "median";
}
interface DashboardMetric {
  value: number | null;
  numerator?: number;
  denominator?: number;
  status: "available" | "unavailable";
}

interface FilterOption {
  value: string;
  label: string;
  isSummer?: boolean;
}

interface ProgressPoint {
  code: string;
  name: string;
  total: number;
  pass: number;
  fail: number;
  pending: number;
  error: number;
}

const THEME_COLORS = {
  primary: "#4D7C0F",
  active: "#F97316",
  red: "#EF4444",
  yellow: "#F59E0B",
  green: "#10B981",
  blue: "#3B82F6",
  purple: "#8B5CF6",
  slate: "#94A3B8",
};

/** Chart labels stay on one line; the tooltip still shows the full name. */
const shortTick = (name: string) => name.length > 14 ? `${name.slice(0, 13)}…` : name;

export default function DashboardPage() {
  return (
    <Suspense fallback={<LoadingState variant="page" label="Đang tải thống kê tổng quan…" />}>
      <DashboardContent />
    </Suspense>
  );
}

function DashboardContent() {
  const router = useRouter();
  const term = useTermChoice();
  const { ready: termReady, selected: selectedTerm } = term;
  const { user, can } = useAuthStore();
  const canReadWarnings = can("academic_warning.read");

  const isClassAdvisor = user?.role === "CLASS_ADVISOR";
  const isFacultyBoard = user?.role === "FACULTY_BOARD";

  const { title: dashboardTitle, subtitle: dashboardSubtitle } = dashboardHeading(user);

  const scopeBadgeText = isClassAdvisor
    ? null
    : isFacultyBoard
    ? `Phạm vi: ${user?.facultyCode ? `Khoa ${user.facultyCode}` : "Phạm vi Khoa"}`
    : null;

  // Filters state
  const [filters, setFilters] = useState<FilterState>({
    programCode: "",
    classId: "",
    gpaScope: "cumulative",
    gpaAggregation: "average",
  });

  const [completionBreakdown, setCompletionBreakdown] = useState<"class" | "cohort">("class");

  // Options
  const [programs, setPrograms] = useState<ApiData[]>([]);
  const [classes, setClasses] = useState<ApiData[]>([]);
  const [summaryData, setSummaryData] = useState<ApiData>(null);
  // The term choice the figures on screen were loaded for.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryReload, setSummaryReload] = useState(0);

  // Recharts needs to render after client hydration.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    // A term named in the address is only requested once it is known to be one of the listed terms.
    if (!termReady) return;
    const controller = new AbortController();
    async function loadSummary() {
      setSummaryError(null);
      try {
        const params = new URLSearchParams({
          gpaScope: filters.gpaScope,
          gpaAggregation: filters.gpaAggregation,
        });
        if (selectedTerm) {
          params.set("academicYear", selectedTerm.academicYear);
          params.set("termCode", selectedTerm.termCode);
        }
        if (filters.programCode) params.set("programCode", filters.programCode);
        if (filters.classId) params.set("classId", filters.classId);
        const response = await apiFetch(`/api/v1/dashboard/summary?${params.toString()}`, { signal: controller.signal });
        const data = await readApiJson<ApiData>(response);
        setSummaryData(data);
        setLoadedFor(selectedTerm ? formatTermParam(selectedTerm) : "");
        const options = data.filterOptions || {};
        setPrograms((options.programs || []).map((item: FilterOption) => ({
          id: item.value,
          programCode: item.value,
          programName: item.label,
        })));
        setClasses((options.classes || []).map((item: FilterOption) => ({
          id: item.value,
          classId: item.label,
          className: item.label,
        })));
      } catch (err) {
        if (!(err instanceof Error && err.name === "AbortError")) {
          // Figures of another filter must not stay on screen as if they answered this one.
          setLoadedFor(null);
          setSummaryData(null);
          setSummaryError(err instanceof Error ? err.message : "Không thể tải dữ liệu tổng quan");
        }
      } finally {
        // Loading placeholders are driven by the presence of summary data.
      }
    }
    void loadSummary();
    return () => controller.abort();
  }, [filters, summaryReload, termReady, selectedTerm]);

  // Derived metrics
  const totalStudents = summaryData?.totalStudents ?? 0;
  const warningCard = warningCardView(summaryData);
  const forecastCard = forecastCardView(summaryData);
  const latestTerm = dashboardLatestTerm(summaryData, loadedFor, term.value);
  const progressTerm = progressCardTerm(term.value, latestTerm);
  const gpaMetric = summaryData?.metrics?.averageGpa as DashboardMetric | undefined;
  const completionMetric = summaryData?.metrics?.completionRate as DashboardMetric | undefined;
  const conductMetric = summaryData?.metrics?.averageConductScore as DashboardMetric | undefined;
  const selectedClass = classes.find((item) => item.id === filters.classId);
  const lockedClass = lockedClassName(isClassAdvisor, classes, user?.className);
  const metricPercent = (metric?: DashboardMetric) => metric?.status === "available" && typeof metric.value === "number"
    ? `${decimal(metric.value, 1)}%`
    : "—";
  const metricRatio = (metric: DashboardMetric | undefined, unavailableLabel: string, suffix?: string) => metric?.status === "available"
    ? `${metric.numerator ?? 0}/${metric.denominator ?? 0} SV${suffix ? ` · ${suffix}` : ""}`
    : unavailableLabel;

  const gradeDistributionData = Array.isArray(summaryData?.gradeDistribution) ? summaryData.gradeDistribution : [];
  const gpaTrendData = Array.isArray(summaryData?.gpaTrend) ? summaryData.gpaTrend : [];
  const conductDistributionData = Array.isArray(summaryData?.conductDistribution)
    ? summaryData.conductDistribution.filter((item: { count: number }) => item.count > 0)
    : [];
  const toPercentages = (items: ProgressPoint[]) => items
    .filter((item) => item.code !== "all" && Number(item.total) > 0)
    .map((item) => ({
      ...item,
      pass: (Number(item.pass || 0) * 100) / Number(item.total),
      fail: (Number(item.fail || 0) * 100) / Number(item.total),
      pending: (Number(item.pending || 0) * 100) / Number(item.total),
      error: (Number(item.error || 0) * 100) / Number(item.total),
    }));
  const programProgressData = toPercentages(summaryData?.programProgress || []);
  const classProgressData = toPercentages(summaryData?.classProgress || []);
  const cohortProgressData = toPercentages(summaryData?.cohortProgress || []);
  const warningChart = warningChartLayout<ApiData>(Array.isArray(summaryData?.warningByClass) ? summaryData.warningByClass : []);
  const warningByClassData = warningChart.rows;
  const summerContext = summaryData?.summerContext;
  const anchorButton = (anchor?: PeriodAnchor | null) => anchor ? (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); term.select(formatTermParam(anchor)); }}
      onKeyDown={(e) => e.stopPropagation()}
      className="mt-1 cursor-pointer text-xs font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-900"
    >
      Xem {anchor.label}
    </button>
  ) : null;

  if (!summaryData && !summaryError && term.state !== "failed") return <div className="mx-auto max-w-7xl p-4 sm:p-6"><LoadingState variant="page" label="Đang tải thống kê tổng quan…" /><div className="mt-5"><LoadingState variant="chart" label="Đang tải biểu đồ…" /></div></div>;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--color-primary)] animate-pulse" />
            <span className="text-xs font-semibold text-[var(--color-primary)] uppercase tracking-wider">
              {summaryData?.currentTerm
                ? shortTerm(summaryData.currentTerm.termCode, summaryData.currentTerm.academicYear)
                : summaryData ? "TOÀN BỘ DỮ LIỆU HIỆN CÓ" : "CHƯA TẢI ĐƯỢC DỮ LIỆU"}
            </span>
            {scopeBadgeText && (
              <>
                <span className="text-xs text-slate-300">•</span>
                <TextLabel className="inline-flex items-center text-xs font-semibold text-slate-700">
                  {scopeBadgeText}
                </TextLabel>
              </>
            )}
          </div>
          <h1
            className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}
          >
            {dashboardTitle}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {dashboardSubtitle}
          </p>
        </div>

      </div>

      {/* 1. Filter Bar */}
      <ContactToday />

      <FilterBar
        onReset={() => {
          setFilters({
            programCode: "",
            classId: "",
            gpaScope: "cumulative",
            gpaAggregation: "average",
          });
          term.select("");
        }}
        actions={summaryData &&
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200/80">
            <span>Dữ liệu:</span>
            <span className="font-semibold text-slate-800">
              {summaryData?.currentTerm
                ? shortTerm(summaryData.currentTerm.termCode, summaryData.currentTerm.academicYear)
                : selectedTerm ? termTitle(selectedTerm) : "Tất cả dữ liệu hiện có"}
              {filters.programCode ? ` · ${filters.programCode}` : ""}
              {isClassAdvisor ? ` · ${user?.className || classes[0]?.className || "Lớp phụ trách"}` : (filters.classId ? ` · ${selectedClass?.classId || selectedClass?.className || filters.classId}` : "")}
            </span>
          </div>
        }
      >
        <TermSelect id="dashboard-term" label="Học kỳ" options={term.options} value={term.value} state={term.state}
          onChange={term.select} onRetry={term.retry} latestLabel={latestOptionLabel(latestTerm)} />

        {isClassAdvisor && programs.length <= 1 ? (
          <TextLabel className="inline-flex items-center text-xs font-semibold text-slate-700">
            CTĐT: {programs[0]?.programName || programs[0]?.programCode || "—"}
          </TextLabel>
        ) : (
          <select aria-label="Chương trình đào tạo"
            value={filters.programCode}
            onChange={(e) => setFilters({ ...filters, programCode: e.target.value })}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
          >
            <option value="">Tất cả CTĐT</option>
            {programs.map((p) => (
              <option key={p.id} value={p.programCode}>
                {p.programCode} - {p.programName}
              </option>
            ))}
          </select>
        )}

        {lockedClass ? (
          <TextLabel className="inline-flex items-center gap-1.5 text-emerald-800 text-xs font-bold">

            <span>Lớp: {lockedClass}</span>
          </TextLabel>
        ) : (
          <select aria-label="Lớp học"
            value={filters.classId}
            onChange={(e) => setFilters({ ...filters, classId: e.target.value })}
            className="min-w-0 max-w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
          >
            <option value="">Tất cả lớp học</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {classLabel(c.classId, c.className)}
              </option>
            ))}
          </select>
        )}
      </FilterBar>

      {summaryError && (
        <section className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" role="alert">
          <div>
            <h2 className="text-sm font-bold text-red-900">Chưa thể tải dữ liệu tổng quan</h2>
            <p className="mt-0.5 text-xs text-red-700">{summaryError}</p>
          </div>
          <button
            type="button"
            onClick={() => { invalidateApiCache(); setSummaryReload((value) => value + 1); }}
            className="w-fit rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
          >
            Thử lại
          </button>
        </section>
      )}

      {summerContext?.isSummer && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3" role="status" aria-label="Ngữ cảnh dữ liệu học kỳ hè">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-amber-100 text-sm font-bold text-amber-800" aria-hidden="true">i</span>
            <div>
              <h2 className="text-sm font-bold text-amber-950">Bạn đang xem dữ liệu học kỳ hè (kỳ phụ)</h2>
              <p className="mt-0.5 text-xs leading-5 text-amber-800">
                Có <strong>{summerContext.participantStudents}/{summerContext.scopedStudents} sinh viên</strong> trong phạm vi tham gia ({decimal(Number(summerContext.coverage || 0) * 100, 1)}%).
                Các chỉ số là số liệu mô tả và có thể không đại diện cho cả phạm vi đang xem.
                {summerContext.anchor && <> Cảnh báo và tốt nghiệp xét theo kỳ chính {summerContext.anchor.label}.</>}
              </p>
              {anchorButton(summerContext.anchor)}
            </div>
          </div>
        </section>
      )}

      {summaryData && (
        <>
      {/* 2. 6 KPI Metric Cards */}
      <div>
        <div className="mb-3">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
            Tổng quan chỉ số chính
          </h2>
          <p className="text-xs text-slate-500">Các chỉ số học vụ và tiến độ đào tạo trong phạm vi đang chọn</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-none xl:grid-flow-col xl:auto-cols-fr gap-3">
          {/* Card 1: Sinh viên */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs hover:border-[var(--color-primary)] transition-all">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Sinh viên</span>
            <div className="text-2xl font-bold text-slate-900 mt-1" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
              {totalStudents}
            </div>
            <p className="text-xs text-slate-400 mt-1">Không tính người đã rời lớp, nghỉ học</p>
          </div>

          {/* Card 2: Rèn luyện */}
          <div className="bg-violet-50/20 border border-violet-200/90 rounded-2xl p-4 shadow-xs hover:border-violet-400 transition-all">
            <span className="text-xs font-semibold text-violet-800 uppercase tracking-wider block">Điểm rèn luyện TB</span>
            <div className="text-2xl font-bold text-violet-700 mt-1 font-mono">
              {conductMetric?.status === "available" && typeof conductMetric.value === "number" ? decimal(conductMetric.value, 1) : "—"}
            </div>
            <p className="text-xs text-violet-700/80 mt-1">{conductMetric?.numerator ?? 0}/{totalStudents} SV đã công nhận</p>
          </div>

          {/* Card 3: GPA tích lũy TB */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs hover:border-[var(--color-primary)] transition-all">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
              GPA {filters.gpaScope === "term" ? "học kỳ" : "tích lũy"} {filters.gpaAggregation === "average" ? "TB" : "trung vị"}
            </span>
            <div className="text-2xl font-bold text-blue-600 mt-1" style={{ fontFamily: "JetBrains Mono, monospace" }}>
              {gpaMetric?.status === "available" && typeof gpaMetric.value === "number" ? decimal(gpaMetric.value) : "—"}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {gpaMetric?.status === "available" ? `${gpaMetric.denominator}/${totalStudents} SV · Hệ 4` : "Chưa có dữ liệu GPA"}
            </p>
          </div>

          {/* Card 4: Tiến độ CTĐT */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => router.push(withTerm("/training-progress", progressTerm))}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") router.push(withTerm("/training-progress", progressTerm)); }}
            className="group cursor-pointer bg-white border border-emerald-200/80 rounded-2xl p-4 shadow-xs bg-emerald-50/20 hover:border-emerald-400 hover:shadow-md transition-all relative"
            title="Nhấn để xem chi tiết Tiến độ CTĐT"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800 uppercase tracking-wider block">Tiến độ CTĐT</span>
              <span className="text-xs text-emerald-600 opacity-0 group-hover:opacity-100 transition-opacity flex items-center font-medium">
                Chi tiết →
              </span>
            </div>
            <div className="text-2xl font-bold text-emerald-600 mt-1" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
              {metricPercent(completionMetric)}
            </div>
            <p className="text-xs text-emerald-700/80 mt-1">
              {metricRatio(completionMetric, "Chưa có lần tính tiến độ", "Đáp ứng yêu cầu đến mốc")}
            </p>
          </div>

          {/* Card 5: Cảnh báo học tập */}
          {canReadWarnings && <div className="bg-white border border-amber-200/80 rounded-2xl p-4 shadow-xs bg-amber-50/20 hover:border-amber-400 transition-all">
            <span className="text-xs font-semibold text-amber-800 uppercase tracking-wider block">Cảnh báo học tập</span>
            <div className="text-2xl font-bold text-amber-600 mt-1" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
              {warningCard.value}
            </div>
            <p className="text-xs text-amber-700/80 mt-1">{warningCard.caption}</p>
            {anchorButton(warningCard.anchor)}
          </div>}

          {/* Card 6: Graduation forecast */}
          {can("graduation.read") && <div
            role="button"
            tabIndex={0}
            onClick={() => router.push(withTerm("/graduation-forecast", term.value))}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") router.push(withTerm("/graduation-forecast", term.value)); }}
            className="group cursor-pointer bg-white border border-cyan-200/80 rounded-2xl p-4 shadow-xs bg-cyan-50/20 hover:border-cyan-400 hover:shadow-md transition-all relative"
            title="Nhấn để xem Xét tốt nghiệp"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-cyan-800 uppercase tracking-wider block">Xét tốt nghiệp</span>
              <span className="text-xs text-cyan-600 opacity-0 group-hover:opacity-100 transition-opacity flex items-center font-medium">
                Chi tiết →
              </span>
            </div>
            <div className="text-2xl font-bold text-cyan-700 mt-1" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
              {forecastCard.value}
              {forecastCard.unit && <span className="ml-1.5 text-xs font-semibold">{forecastCard.unit}</span>}
            </div>
            <p className="text-xs text-cyan-700/80 mt-1">{forecastCard.caption}</p>
            {anchorButton(forecastCard.anchor)}
          </div>}
        </div>
      </div>

      {/* 4. Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chart 1: Phân bổ học lực (Pie Chart) - Col 5 */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                Phân bổ Học lực
              </h3>
              <p className="text-xs text-slate-500">Tỷ lệ xếp loại học lực trong phạm vi đang xem</p>
            </div>
            <TextLabel className="text-xs font-semibold text-slate-600">
              {ACADEMIC_BANDS.length} mức
            </TextLabel>
          </div>

          <div className="h-[260px] w-full">
            {!mounted ? (
              <div className="h-full w-full bg-slate-50/70 animate-pulse rounded-xl" />
            ) : gradeDistributionData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Chưa có dữ liệu GPA cho phạm vi đã chọn</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={gradeDistributionData}
                    dataKey="count"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={3}
                  >
                    {gradeDistributionData.map((item: { name: string }) => (
                      <Cell key={item.name} fill={academicBandColor(item.name)} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => {
                      const item = gradeDistributionData.find((group: { name: string }) => group.name === name);
                      return [`${value} SV (${decimal(Number(item?.rate || 0), 1)}%)`, String(name)];
                    }}
                    contentStyle={{ borderRadius: 12, border: "1px solid #E2E8F0", fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 mt-2 pt-3 border-t border-slate-100 text-xs text-slate-600 sm:grid-cols-2">
            {gradeDistributionData.map((item: { name: string; count: number; rate: number }) => (
              <div key={item.name} className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: academicBandColor(item.name) }}
                />
                <span>{item.name}: {item.count} SV ({decimal(Number(item.rate || 0), 1)}%)</span>
              </div>
            ))}
          </div>
        </div>

        {/* Chart 2: Xu hướng GPA tích lũy trung bình (Line Chart) - Col 7 */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                Xu hướng GPA nhiều học kỳ
              </h3>
              <p className="text-xs text-slate-500">GPA học kỳ trung bình, tối đa 8 kỳ gần nhất theo phạm vi</p>
            </div>
            <TextLabel className="text-xs font-semibold text-blue-700">
              Thang 4.0
            </TextLabel>
          </div>

          <div className="h-[280px] w-full">
            {!mounted ? (
              <div className="h-full w-full bg-slate-50/70 animate-pulse rounded-xl" />
            ) : gpaTrendData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Chọn một học kỳ có dữ liệu để xem GPA</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={gpaTrendData} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} />
                  <YAxis domain={[0, 4]} tick={{ fontSize: 12, fill: "#64748B" }} />
                  <Tooltip
                    formatter={(val: ApiData, name: ApiData, item: ApiData) => {
                      const point = item?.payload;
                      const suffix = point?.isSummer
                        ? `Số liệu mô tả, ${point.studentCount} SV (${decimal(Number(point.coverage || 0) * 100, 1)}%)`
                        : `${point?.studentCount || 0} SV`;
                      return [`${decimal(Number(val))} · ${suffix}`, String(name)];
                    }}
                    contentStyle={{ borderRadius: 12, border: "1px solid #E2E8F0", fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Line
                    type="monotone"
                    dataKey="officialAverage"
                    name="Kết quả kỳ chính"
                    stroke={THEME_COLORS.primary}
                    strokeWidth={3}
                    connectNulls
                    dot={{ r: 4, fill: THEME_COLORS.primary }}
                    activeDot={{ r: 6 }}
                  />
                  <Scatter
                    dataKey="descriptiveSummerAverage"
                    name="GPA hè mô tả"
                    fill="#F59E0B"
                    line={false}
                    shape="diamond"
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 3: Tiến độ CTĐT (Stacked Bar Chart) - Col 12 */}
        <div className="lg:col-span-12 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                Tiến độ Hoàn thành CTĐT
              </h3>
              <p className="text-xs text-slate-500">{summaryData?.dataContext?.progress?.label} · {summaryData?.dataContext?.progress?.periodLabel}</p>
            </div>

            {!isClassAdvisor && (
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setCompletionBreakdown("class")}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${completionBreakdown === "class"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                    }`}
                >
                  Lớp
                </button>
                <button
                  type="button"
                  onClick={() => setCompletionBreakdown("cohort")}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${completionBreakdown === "cohort"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                    }`}
                >
                  Khóa
                </button>
              </div>
            )}
          </div>

          <div className={`w-full ${isClassAdvisor ? "h-[160px]" : "h-[290px]"}`}>
            {!mounted ? (
              <div className="h-full w-full bg-slate-50/70 animate-pulse rounded-xl" />
            ) : (isClassAdvisor ? classProgressData : (completionBreakdown === "class" ? classProgressData : cohortProgressData)).length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Chưa có lần tính tiến độ phù hợp</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={isClassAdvisor ? classProgressData : (completionBreakdown === "class" ? classProgressData : cohortProgressData)}
                  layout="vertical"
                  margin={{ top: 10, right: 10, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12, fill: "#64748B" }} />
                  <YAxis type="category" dataKey="name" tickFormatter={shortTick} interval={0} tick={{ fontSize: 12, fill: "#64748B" }} width={96} />
                  <Tooltip
                    formatter={(val: ApiData) => [`${val}%`, ""]}
                    contentStyle={{ borderRadius: 12, border: "1px solid #E2E8F0", fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />
                  <Bar dataKey="pass" name="Đáp ứng yêu cầu đến mốc" stackId="a" fill={THEME_COLORS.green} maxBarSize={36} barSize={isClassAdvisor ? 28 : undefined} />
                  <Bar dataKey="fail" name="Chậm tiến độ" stackId="a" fill={THEME_COLORS.red} maxBarSize={36} barSize={isClassAdvisor ? 28 : undefined} />
                  <Bar dataKey="pending" name="Chờ kết quả" stackId="a" fill={THEME_COLORS.yellow} maxBarSize={36} />
                  <Bar dataKey="error" name="Chưa thể kết luận / chưa đến kỳ đánh giá" stackId="a" fill={THEME_COLORS.slate} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 4: Phân bố Cảnh báo theo Lớp - Col 6 */}
        {canReadWarnings && <div className="lg:col-span-6 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                {isClassAdvisor ? "Tình hình Cảnh báo Lớp phụ trách" : "Phân bố Sinh viên Cảnh báo theo Lớp"}
              </h3>
              <p className="text-xs text-slate-500">
                {isClassAdvisor ? "Số sinh viên nguy cơ cao và cần chú ý trong lớp" : "Số sinh viên nguy cơ cao và cần chú ý theo từng lớp"}
              </p>
            </div>
          </div>

          <div className="w-full" style={{ height: warningChart.height }}>
            {!mounted ? (
              <div className="h-full w-full bg-slate-50/70 animate-pulse rounded-xl" />
            ) : warningByClassData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">{warningCard.value === "—" ? warningCard.caption : "Chưa có cảnh báo theo lớp trong phạm vi đã chọn"}</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={warningByClassData} layout="vertical" margin={{ top: 10, right: 20, left: 20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis type="number" tick={{ fontSize: 12, fill: "#64748B" }} />
                  <YAxis type="category" dataKey="classId" interval={0} tick={{ fontSize: 12, fill: "#64748B" }} width={70} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: "1px solid #E2E8F0", fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="red" name="Nguy cơ cao" fill={THEME_COLORS.red} stackId="a" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="yellow" name="Cần chú ý" fill={THEME_COLORS.yellow} stackId="a" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>}

        {/* Chart 5: Conduct distribution - Col 6 */}
        <div className="lg:col-span-6 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                Phân bố điểm rèn luyện
              </h3>
              <p className="text-xs text-slate-500">Chỉ tính điểm rèn luyện đã được công nhận trong học kỳ</p>
            </div>
            <TextLabel className="text-xs font-semibold text-violet-700">Thang 100</TextLabel>
          </div>

          <div className="h-[250px] w-full">
            {!mounted ? (
              <div className="h-full w-full bg-slate-50/70 animate-pulse rounded-xl" />
            ) : conductDistributionData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Chưa có điểm rèn luyện đã công nhận trong kỳ</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={conductDistributionData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: "#64748B" }} />
                  <YAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#64748B" }} />
                  <Tooltip
                    formatter={(val: ApiData) => [val, "Sinh viên"]}
                    contentStyle={{ borderRadius: 12, border: "1px solid #E2E8F0", fontSize: 12 }}
                  />
                  <Bar dataKey="count" name="Sinh viên" fill={THEME_COLORS.purple} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>


      {/* Footer Meta */}
      <div className="text-center text-xs text-slate-400 pt-2" suppressHydrationWarning>
        {summaryData?.updatedAt ? `Dữ liệu tạo lúc ${new Date(summaryData.updatedAt).toLocaleString("vi-VN")} · ` : ""}
        Tổng hợp từ hồ sơ học vụ trong phạm vi được cấp
      </div>
        </>
      )}
    </div>
  );
}
