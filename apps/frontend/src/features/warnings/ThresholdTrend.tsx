import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { seriesColors, termLabel } from "../dashboard/TrendChart";
import type { HistoryTerm } from "./api";

const inkSecondary = "#475569";
const grid = "#eef0f3";
// The regulation threshold is a reference, drawn in ink rather than a series colour.
const thresholdInk = "#64748b";

export type ThresholdPoint = { term: HistoryTerm; value: number | null; threshold: number | null; note?: string };

// ThresholdTrend draws one measure per term against the regulation threshold of that term, as a
// step line that changes halfway between two terms with different thresholds (SPEC 21 §8).
export default function ThresholdTrend({ title, label, kind, points, domain, unit = "", onSelect }: {
  title: string; label: string; kind: "line" | "bar"; points: ThresholdPoint[]; domain?: [number, number]; unit?: string;
  onSelect: (term: HistoryTerm) => void;
}) {
  const data = points.map((point) => ({ ...point, label: termLabel(point.term) }));
  if (!points.some((point) => point.value !== null)) {
    return <div className="dashboard-empty">Chưa có dữ liệu trong {points.length} học kỳ</div>;
  }
  const format = (value: number | null) => value === null ? "Chưa có dữ liệu" : `${Math.round(value * 100) / 100}${unit}`;
  const select = (state: { activeTooltipIndex?: number | string | null } | null) => {
    const index = Number(state?.activeTooltipIndex);
    if (Number.isInteger(index) && data[index]) onSelect(data[index].term);
  };
  return <figure className="dashboard-trend" aria-label={title}>
    <div className="dashboard-trend-plot" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }} onClick={select}>
          <CartesianGrid vertical={false} stroke={grid} />
          <XAxis dataKey="label" tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} interval="preserveStartEnd" padding={{ left: 12, right: 12 }} />
          <YAxis domain={domain} allowDecimals={kind === "line"} width={36} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip cursor={kind === "bar" ? { fill: "rgba(42, 120, 214, 0.08)" } : { stroke: "#94a3b8", strokeDasharray: "3 3" }} content={({ active, payload }) => {
            const point = (payload?.[0]?.payload as ThresholdPoint | undefined);
            if (!active || !point) return null;
            return <div className="dashboard-tooltip">
              <strong>{point.term.term_code} · {point.term.year_study}</strong>
              <div>{label}: {format(point.value)}</div>
              <div>Ngưỡng quy chế: {format(point.threshold)}</div>
              {point.note && <div className="dashboard-tooltip-muted">{point.note}</div>}
            </div>;
          }} />
          <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span style={{ color: inkSecondary }}>{value}</span>} />
          {kind === "line"
            ? <Line dataKey="value" name={label} stroke={seriesColors[0]} strokeWidth={2} dot={{ r: 4, fill: seriesColors[0], stroke: "#fff", strokeWidth: 2 }} activeDot={{ r: 6, cursor: "pointer" }} connectNulls={false} isAnimationActive={false} />
            : <Bar dataKey="value" name={label} fill={seriesColors[0]} maxBarSize={24} radius={[4, 4, 0, 0]} cursor="pointer" isAnimationActive={false} />}
          <Line dataKey="threshold" name="Ngưỡng quy chế" type="step" stroke={thresholdInk} strokeWidth={2} dot={false} activeDot={false} connectNulls isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  </figure>;
}
