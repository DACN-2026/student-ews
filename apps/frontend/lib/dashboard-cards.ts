export type PeriodAnchor = { academicTermId?: string; academicYear: string; termCode: string; label: string };
export type CardView = { value: string; unit?: string; caption: string; anchor?: PeriodAnchor };
type Metric = { status?: string; value?: number | null; reason?: string; unassessed?: number; eligible?: number; pendingGrade?: number; incomplete?: number; conditional?: number; cannotDetermine?: number };
export type DashboardCardSource = {
  metrics?: { warningStudents?: Metric; graduationForecastRate?: Metric };
  counts?: { red?: number; yellow?: number };
  summerContext?: { anchor?: PeriodAnchor | null } | null;
  dataContext?: { graduationForecast?: { latest?: PeriodAnchor | null } | null } | null;
} | null | undefined;

/** An unavailable metric keeps its reason; it is never turned into a number. */
function unavailable(summary: DashboardCardSource, metric: Metric | undefined): CardView {
  const anchor = summary?.summerContext?.anchor;
  return { value: "—", caption: metric?.reason || "Chưa có dữ liệu", ...(anchor ? { anchor } : {}) };
}

export function warningCardView(summary: DashboardCardSource): CardView {
  const metric = summary?.metrics?.warningStudents;
  if (metric?.status !== "available" || typeof metric.value !== "number") return unavailable(summary, metric);
  const missing = metric.unassessed ? ` · ${metric.unassessed} chưa đánh giá` : "";
  return { value: String(metric.value), caption: `${summary?.counts?.red ?? 0} Đỏ · ${summary?.counts?.yellow ?? 0} Vàng${missing}` };
}

/** The count that matters leads; the rare states appear only when someone is in them. */
export function forecastCardView(summary: DashboardCardSource): CardView {
  const metric = summary?.metrics?.graduationForecastRate;
  if (metric?.status !== "available" || typeof metric.eligible !== "number") {
    const view = unavailable(summary, metric);
    const latest = summary?.dataContext?.graduationForecast?.latest;
    return view.anchor || !latest ? view : { ...view, anchor: latest };
  }
  const rare = [[metric.conditional, "chờ bổ sung"], [metric.cannotDetermine, "cần kiểm tra"]]
    .flatMap(([count, label]) => (count ? [`${count} ${label}`] : []));
  const caption = [`${metric.pendingGrade ?? 0} chỉ chờ điểm`, `${metric.incomplete ?? 0} còn thiếu`, ...rare].join(" · ");
  return { value: String(metric.eligible), unit: "đủ yêu cầu", caption };
}
