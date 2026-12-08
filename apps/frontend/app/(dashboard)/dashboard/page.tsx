"use client";

import LoadingState from "@/components/ui/LoadingState";

import TextLabel from "@/components/ui/TextLabel";
import { Suspense, useState, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import FilterBar from "@/components/ui/FilterBar";
import ContactToday from "@/components/dashboard/ContactToday";
import BarRows from "@/components/dashboard/BarRows";
import { shortYear, TermTick } from "@/components/students/GpaTrendChart";
import TermSelect from "@/components/TermSelect";
import { formatTermParam, latestOptionLabel, termDot, withTerm } from "@/lib/term-choice";
import { useTermChoice } from "@/lib/use-term-choice";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { dashboardHeading } from "@/lib/user-role";
import { readApiJson } from "@/lib/api-data";
import { lockedClassName } from "@/lib/class-filter-options";
import { classLabel } from "@/lib/academic-labels";
import { dashboardFilterQuery, dashboardLatestTerm, progressCardTerm, progressListLink, studentListLink, warningCardView, type PeriodAnchor } from "@/lib/dashboard-cards";
import { academicBandColor, bandRows, gpaDomain, progressRows, warningRows } from "@/lib/dashboard-charts";
import { useAuthStore } from "@/stores/authStore";
import { decimal } from "@/lib/format-number";

interface DashboardMetric {
  value: number | null;
  numerator?: number;
  denominator?: number;
  status: "available" | "unavailable";
}

interface FilterOption {
  value: string;
  label: string;
}

type GpaPoint = { academicYear: string; termCode: string; average: number | null; studentCount: number };

const selectClass = "min-w-0 max-w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]";

/** One figure; with `href` the whole card opens the list behind it. */
function StatCard({ label, value, caption, href, action, children }: {
  label: string; value: ReactNode; caption: string; href?: string; action?: string; children?: ReactNode;
}) {
  const body = (
    <>
      <span className="block text-xs font-semibold text-slate-600">{label}</span>
      <span className="mt-1 block text-2xl font-bold tabular-nums text-slate-900">{value}</span>
      <span className="mt-1 block text-xs text-slate-500">{caption}</span>
      {href && <span className="mt-auto flex items-center gap-1 pt-2 text-xs font-semibold text-emerald-800">{action}<ArrowRight className="size-3.5" aria-hidden="true" /></span>}
      {children}
    </>
  );
  const surface = "flex min-w-0 flex-1 basis-[130px] flex-col rounded-2xl border border-slate-200 bg-white p-4";
  return href
    ? <Link href={href} className={`${surface} transition-colors hover:border-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]`}>{body}</Link>
    : <div className={surface}>{body}</div>;
}

function Panel({ title, note, aside, wide, children }: { title: string; note?: string; aside?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 ${wide ? "xl:col-span-2" : ""}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          {note && <p className="text-xs text-slate-500">{note}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-xs text-slate-500">{children}</p>;

export default function DashboardPage() {
  return (
    <Suspense fallback={<LoadingState variant="page" label="Đang tải thống kê tổng quan…" />}>
      <DashboardContent />
    </Suspense>
  );
}

function DashboardContent() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const term = useTermChoice();
  const { ready: termReady, selected: selectedTerm } = term;
  const { user, can } = useAuthStore();
  const canReadWarnings = can("academic_warning.read");
  const canReadStudents = can("student.read");
  const canReadProgress = can("progress.read");

  const isClassAdvisor = user?.role === "CLASS_ADVISOR";
  const isFacultyBoard = user?.role === "FACULTY_BOARD";

  const { title: dashboardTitle, subtitle: dashboardSubtitle } = dashboardHeading(user);
  const scopeText = isFacultyBoard ? ` · Phạm vi: ${user?.facultyCode ? `Khoa ${user.facultyCode}` : "Phạm vi Khoa"}` : "";

  // The chosen programme and class travel in the address, so a reload or a shared link keeps them.
  const programCode = isClassAdvisor ? "" : params.get("program") ?? "";
  const classCode = isClassAdvisor ? "" : params.get("class") ?? "";
  const choose = (changes: Record<string, string>) => {
    const query = dashboardFilterQuery(params.toString(), changes);
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const [completionBreakdown, setCompletionBreakdown] = useState<"class" | "cohort">("class");

  // Options
  const [programs, setPrograms] = useState<FilterOption[]>([]);
  const [classes, setClasses] = useState<FilterOption[]>([]);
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
        const query = new URLSearchParams({ gpaScope: "cumulative", gpaAggregation: "average" });
        if (selectedTerm) {
          query.set("academicYear", selectedTerm.academicYear);
          query.set("termCode", selectedTerm.termCode);
        }
        if (programCode) query.set("programCode", programCode);
        if (classCode) query.set("classId", classCode);
        const response = await apiFetch(`/api/v1/dashboard/summary?${query.toString()}`, { signal: controller.signal });
        const data = await readApiJson<ApiData>(response);
        setSummaryData(data);
        setLoadedFor(selectedTerm ? formatTermParam(selectedTerm) : "");
        const options = data.filterOptions || {};
        setPrograms(options.programs || []);
        setClasses(options.classes || []);
      } catch (err) {
        if (!(err instanceof Error && err.name === "AbortError")) {
          // Figures of another filter must not stay on screen as if they answered this one.
          setLoadedFor(null);
          setSummaryData(null);
          setSummaryError(err instanceof Error ? err.message : "Không thể tải dữ liệu tổng quan");
        }
      }
    }
    void loadSummary();
    return () => controller.abort();
  }, [programCode, classCode, summaryReload, termReady, selectedTerm]);

  // Derived metrics
  const totalStudents = summaryData?.totalStudents ?? 0;
  const warningCard = warningCardView(summaryData);
  const latestTerm = dashboardLatestTerm(summaryData, loadedFor, term.value);
  const progressTerm = progressCardTerm(term.value, latestTerm);
  const gpaMetric = summaryData?.metrics?.averageGpa as DashboardMetric | undefined;
  const completionMetric = summaryData?.metrics?.completionRate as DashboardMetric | undefined;
  const conductMetric = summaryData?.metrics?.averageConductScore as DashboardMetric | undefined;
  const ownClasses = classes.map((item) => ({ classId: item.value, className: item.label }));
  const lockedClass = isClassAdvisor ? lockedClassName(isClassAdvisor, ownClasses, user?.className) : null;
  const shownClass = isClassAdvisor ? ownClasses[0]?.classId ?? "" : classCode;
  const metricNumber = (metric: DashboardMetric | undefined, digits?: number) =>
    metric?.status === "available" && typeof metric.value === "number" ? decimal(metric.value, digits) : "—";

  const byClass = isClassAdvisor || completionBreakdown === "class";
  const progress = progressRows((byClass ? summaryData?.classProgress : summaryData?.cohortProgress) ?? [], byClass);
  const warnings = warningRows(summaryData?.warningByClass ?? []);
  const academic = bandRows(summaryData?.gradeDistribution ?? [], academicBandColor);
  const conduct = bandRows(summaryData?.conductDistribution ?? [], () => "#7C3AED");
  const gpaPoints = ((summaryData?.gpaTrend ?? []) as GpaPoint[]).map((point) => ({ ...point, term: termDot(point.termCode, point.academicYear) }));
  const gpaRange = gpaDomain(gpaPoints.flatMap((point) => point.average == null ? [] : [point.average]));
  const currentTerm = summaryData?.currentTerm;
  const termText = currentTerm?.academicYear ? termDot(currentTerm.termCode, currentTerm.academicYear) : "";
  const summerContext = summaryData?.summerContext;
  // A summer term has no warnings of its own; its main term is named the way this page writes terms.
  const warningCaption = warningCard.anchor ? `Xét theo kỳ chính ${termDot(warningCard.anchor.termCode, warningCard.anchor.academicYear)}` : warningCard.caption;
  const anchorButton = (anchor?: PeriodAnchor | null) => anchor ? (
    <button
      type="button"
      onClick={() => term.select(formatTermParam(anchor))}
      className="mt-1 min-h-8 cursor-pointer self-start text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
    >
      Xem {termDot(anchor.termCode, anchor.academicYear)}
    </button>
  ) : null;

  if (!summaryData && !summaryError && term.state !== "failed") return <div className="mx-auto max-w-7xl p-4 sm:p-6"><LoadingState variant="page" label="Đang tải thống kê tổng quan…" /><div className="mt-5"><LoadingState variant="chart" label="Đang tải biểu đồ…" /></div></div>;

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
          {dashboardTitle}
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">{dashboardSubtitle}{scopeText}</p>
      </div>

      <FilterBar onReset={() => choose({ term: "", program: "", class: "" })}>
        <TermSelect id="dashboard-term" label="Học kỳ" options={term.options} value={term.value} state={term.state}
          onChange={term.select} onRetry={term.retry} latestLabel={latestOptionLabel(latestTerm)} />

        {isClassAdvisor && programs.length <= 1 ? (
          <TextLabel className="inline-flex items-center text-xs font-semibold text-slate-700">
            CTĐT: {programs[0]?.label || programs[0]?.value || "—"}
          </TextLabel>
        ) : (
          <select aria-label="Chương trình đào tạo" value={programCode} className={selectClass}
            onChange={(e) => choose({ program: e.target.value, class: "" })}>
            <option value="">Tất cả CTĐT</option>
            {programs.map((item) => <option key={item.value} value={item.value}>{classLabel(item.value, item.label)}</option>)}
          </select>
        )}

        {lockedClass ? (
          <TextLabel className="inline-flex items-center text-xs font-bold text-emerald-800">Lớp: {lockedClass}</TextLabel>
        ) : (
          <select aria-label="Lớp học" value={classCode} className={selectClass} onChange={(e) => choose({ class: e.target.value })}>
            <option value="">Tất cả lớp học</option>
            {classes.map((item) => <option key={item.value} value={item.value}>{classLabel(item.value, item.label)}</option>)}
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
                {summerContext.anchor && <> Cảnh báo xét theo kỳ chính {termDot(summerContext.anchor.termCode, summerContext.anchor.academicYear)}.</>}
              </p>
              {anchorButton(summerContext.anchor)}
            </div>
          </div>
        </section>
      )}

      {summaryData && (
        <section aria-label="Chỉ số chính" className="flex flex-wrap gap-3">
          <StatCard label="Sinh viên" value={totalStudents} caption="Không tính người đã rời lớp, nghỉ học"
            href={canReadStudents ? studentListLink(shownClass) : undefined} action="Danh sách" />
          <StatCard label="Điểm rèn luyện TB" value={metricNumber(conductMetric, 1)} caption={`${conductMetric?.numerator ?? 0}/${totalStudents} SV đã công nhận`} />
          <StatCard label="GPA tích lũy TB" value={metricNumber(gpaMetric)}
            caption={gpaMetric?.status === "available" ? `${gpaMetric.denominator}/${totalStudents} SV · Hệ 4` : "Chưa có dữ liệu GPA"} />
          <StatCard label="Tiến độ CTĐT" value={metricNumber(completionMetric, 1) === "—" ? "—" : `${metricNumber(completionMetric, 1)}%`}
            caption={completionMetric?.status === "available" ? `${completionMetric.numerator ?? 0}/${completionMetric.denominator ?? 0} SV · ${"Đúng tiến độ"}` : "Chưa có lần tính tiến độ"}
            href={canReadProgress ? progressListLink(progressTerm, shownClass) : undefined} action="Chi tiết" />
          {canReadWarnings && (
            <StatCard label="Cảnh báo học tập" value={<span className="text-amber-700">{warningCard.value}</span>} caption={warningCaption}
              href={warningCard.value === "—" ? undefined : shownClass && canReadStudents ? studentListLink(shownClass) : withTerm("/reports", progressTerm)} action="Chi tiết">
              {anchorButton(warningCard.anchor)}
            </StatCard>
          )}
        </section>
      )}

      <ContactToday />

      {summaryData && (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <Panel title="Tiến độ hoàn thành CTĐT" wide={!canReadWarnings}
            note={[summaryData.dataContext?.progress?.label, termText].filter(Boolean).join(" · ")}
            aside={!isClassAdvisor && (
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs" role="group" aria-label="Gộp tiến độ theo">
                {([["class", "Lớp"], ["cohort", "Khóa"]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={completionBreakdown === value} onClick={() => setCompletionBreakdown(value)}
                    className={`min-h-8 cursor-pointer rounded-lg px-3 font-semibold ${completionBreakdown === value ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}>
            {progress.length === 0 ? <Empty>Chưa có lần tính tiến độ phù hợp</Empty>
              : <BarRows rows={progress} scale="row" legend hrefFor={byClass && canReadProgress ? (row) => progressListLink(progressTerm, row.key) : undefined} />}
          </Panel>

          {canReadWarnings && (
            <Panel title={isClassAdvisor ? "Cảnh báo của lớp phụ trách" : "Sinh viên cảnh báo theo lớp"} note="Lớp nhiều sinh viên nguy cơ cao xếp trên">
              {warnings.length === 0 ? <Empty>{warningCard.value === "—" ? warningCaption : "Chưa có cảnh báo theo lớp trong phạm vi đã chọn"}</Empty>
                : <BarRows rows={warnings} scale="max" legend hrefFor={canReadStudents ? (row) => studentListLink(row.key) : undefined} />}
            </Panel>
          )}

          <Panel title="Phân bổ học lực" note="Xếp loại theo GPA tích lũy mới nhất của từng sinh viên, không đổi theo học kỳ">
            {academic.every((row) => row.total === 0) ? <Empty>Chưa có dữ liệu GPA cho phạm vi đã chọn</Empty> : <BarRows rows={academic} scale="max" />}
          </Panel>

          <Panel title="Xu hướng GPA nhiều học kỳ" note="GPA học kỳ trung bình hệ 4, tối đa 8 kỳ gần nhất, không gồm HK3">
            {gpaPoints.length === 0 ? <Empty>Chọn một học kỳ có dữ liệu để xem GPA</Empty> : (
              <>
                <div className="h-[230px] w-full" aria-hidden="true">
                  {mounted && (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={gpaPoints} margin={{ top: 10, right: 8, left: -20, bottom: 0 }} accessibilityLayer={false}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                        <XAxis dataKey="term" tick={TermTick} tickFormatter={shortYear} height={40} minTickGap={2} padding={{ left: 18, right: 18 }} tickLine={false} />
                        <YAxis domain={gpaRange} tickCount={(gpaRange[1] - gpaRange[0]) * 2 + 1} tickFormatter={(value) => decimal(value, 1)} tick={{ fontSize: 12, fill: "#64748B" }} tickLine={false} axisLine={false} />
                        <Tooltip formatter={(value, _name, item) => [`${decimal(Number(value))} · ${item?.payload?.studentCount || 0} SV`, "GPA trung bình"]}
                          contentStyle={{ borderRadius: 12, border: "1px solid #E2E8F0", fontSize: 12 }} />
                        <Line dataKey="average" stroke="#4D7C0F" strokeWidth={3} dot={{ r: 4, fill: "#4D7C0F" }} activeDot={{ r: 6 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
                <table className="sr-only">
                  <caption>GPA học kỳ trung bình</caption>
                  <tbody>{gpaPoints.map((point) => <tr key={point.term}><th scope="row">{point.term}</th><td>{decimal(Number(point.average))}</td><td>{point.studentCount} SV</td></tr>)}</tbody>
                </table>
              </>
            )}
          </Panel>

          <Panel title="Phân bố điểm rèn luyện" note="Chỉ tính điểm rèn luyện đã được công nhận trong học kỳ, thang 100" wide>
            {conduct.every((row) => row.total === 0) ? <Empty>Chưa có điểm rèn luyện đã công nhận trong kỳ</Empty> : <BarRows rows={conduct} scale="max" />}
          </Panel>
        </div>
      )}
    </div>
  );
}
