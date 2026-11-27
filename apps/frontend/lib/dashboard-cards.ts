export type PeriodAnchor = { academicTermId?: string; academicYear: string; termCode: string; label: string };
export type CardView = { value: string; caption: string; anchor?: PeriodAnchor };
type Metric = { status?: string; value?: number | null; reason?: string; numerator?: number; denominator?: number; scopeLabel?: string; unassessed?: number; eligible?: number; pendingGrade?: number };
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

export function forecastCardView(summary: DashboardCardSource): CardView {
  const metric = summary?.metrics?.graduationForecastRate;
  if (metric?.status !== "available" || typeof metric.value !== "number") {
    const view = unavailable(summary, metric);
    const latest = summary?.dataContext?.graduationForecast?.latest;
    return view.anchor || !latest ? view : { ...view, anchor: latest };
  }
  const scope = metric.scopeLabel ? ` · ${metric.scopeLabel}` : "";
  const counted = metric.eligible === undefined ? `${metric.numerator ?? 0}`
    : `${metric.eligible} đủ yêu cầu · ${metric.pendingGrade ?? 0} đang hoàn thiện `;
  return { value: `${metric.value.toFixed(1)}%`, caption: `${counted}/${metric.eligible === undefined ? "" : " "}${metric.denominator ?? 0} SV${scope}` };
}
