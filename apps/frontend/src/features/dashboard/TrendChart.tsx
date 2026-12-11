import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DashboardTrendPoint } from "./api";

// Categorical slots 1–2 of the dataviz reference palette, validated as an adjacent pair on the light surface.
export const seriesColors = ["#2a78d6", "#eb6834"];
const inkSecondary = "#475569";
const grid = "#eef0f3";

type TermPoint = Pick<DashboardTrendPoint, "term_code" | "year_study">;
export type TrendSeries<P extends TermPoint = DashboardTrendPoint> = { key: string; label: string; value: (point: P) => number | null };

export const termLabel = (point: TermPoint) => `${point.term_code} ${point.year_study.slice(2, 4)}-${point.year_study.slice(7, 9)}`;

// One measure per chart (no dual axis); averages are lines with gaps where a term has no data,
// counts are bars. A term opens its report where the page has one; the table under the charts is the
// accessible view.
export default function TrendChart<P extends TermPoint = DashboardTrendPoint>({ title, points, series, kind, domain, coverage, onSelect }: {
  title: string; points: P[]; series: TrendSeries<P>[]; kind: "line" | "bar";
  domain?: [number, number]; coverage?: (point: P) => string; onSelect?: (point: P) => void;
}) {
  const data = points.map((point) => ({ point, label: termLabel(point), ...Object.fromEntries(series.map((s) => [s.key, s.value(point)])) }));
  const hasData = points.some((point) => series.some((s) => {
    const value = s.value(point);
    return value !== null && (kind === "line" || value > 0);
  }));
  const select = (row: unknown) => {
    const point = (row as { payload?: { point?: P } } | undefined)?.payload?.point;
    if (point) onSelect?.(point);
  };
  const tooltip = <Tooltip key="tooltip" cursor={kind === "bar" ? { fill: "rgba(42, 120, 214, 0.08)" } : { stroke: "#94a3b8", strokeDasharray: "3 3" }} content={({ active, payload }) => {
    const point = (payload?.[0]?.payload as { point?: P } | undefined)?.point;
    if (!active || !point) return null;
    return <div className="dashboard-tooltip">
      <strong>{point.term_code} · {point.year_study}</strong>
      {series.map((s) => <div key={s.key}>{s.label}: {s.value(point) ?? "Chưa có dữ liệu"}</div>)}
      {coverage && <div className="dashboard-tooltip-muted">{coverage(point)}</div>}
    </div>;
  }} />;
  // recharts reads its direct children, so the shared parts are an array rather than a fragment.
  const axes = [
    <CartesianGrid key="grid" vertical={false} stroke={grid} />,
    <XAxis key="x" dataKey="label" tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} interval="preserveStartEnd" padding={{ left: 12, right: 12 }} />,
    <YAxis key="y" domain={domain} allowDecimals={kind === "line"} width={36} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} />,
    tooltip,
    series.length > 1 ? <Legend key="legend" iconType="square" wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span style={{ color: inkSecondary }}>{value}</span>} /> : null,
  ];
  return <figure className="dashboard-trend" aria-label={title}>
    {!hasData ? <div className="dashboard-empty">Chưa có dữ liệu trong {points.length} học kỳ</div> : <div className="dashboard-trend-plot" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        {kind === "line" ? <LineChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }} onClick={(state) => {
          const index = state?.activeTooltipIndex;
          if (typeof index === "number" && data[index]) onSelect?.(data[index].point);
        }}>
          {axes}
          {series.map((s, i) => <Line key={s.key} type="linear" dataKey={s.key} name={s.label} stroke={seriesColors[i]} strokeWidth={2} dot={{ r: 4, fill: seriesColors[i], stroke: "#fff", strokeWidth: 2 }} activeDot={{ r: 6, cursor: onSelect ? "pointer" : undefined }} connectNulls={false} isAnimationActive={false} />)}
        </LineChart> : <BarChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }} barGap={2}>
          {axes}
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={seriesColors[i]} maxBarSize={24} radius={[4, 4, 0, 0]} cursor={onSelect ? "pointer" : undefined} onClick={select} isAnimationActive={false} />)}
        </BarChart>}
      </ResponsiveContainer>
    </div>}
  </figure>;
}
