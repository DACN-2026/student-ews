import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DashboardTrendPoint } from "./api";
import { termLabel } from "./TrendChart";

// Four ordinal steps of one orange hue for levels 1–4 (Theo dõi → Vi phạm), darker with the level, as on
// the warning pages; validated with the dataviz palette script (--ordinal, light surface). Level 0
// (An toàn) is the unfilled rest of each bar and is named in the tooltip.
export const levelColors = ["#f09c6c", "#e2733f", "#c4521f", "#963712"];
export const levelLabels = ["An toàn", "Theo dõi", "Chú ý", "Nguy cơ", "Vi phạm"];
const inkSecondary = "#475569";

type Row = { point: DashboardTrendPoint; label: string; evaluated: number } & Record<string, unknown>;

// Share of the evaluated students at levels 1–4 per term. Terms without a run keep their place on the
// axis without a bar, so a gap never reads as 0%; early screenings are drawn and named under the chart.
export default function WarningLevelChart({ points, onSelect }: { points: DashboardTrendPoint[]; onSelect: (point: DashboardTrendPoint, level: number) => void }) {
  const missing: string[] = [];
  const screening: string[] = [];
  const rows: Row[] = points.map((point) => {
    const label = termLabel(point);
    const evaluated = point.warning_levels.reduce((sum, n) => sum + n, 0);
    const row: Row = { point, label, evaluated };
    if (!point.warning_run || evaluated === 0) { missing.push(label); return row; }
    if (!point.warning_scores_finalized) screening.push(label);
    for (let level = 1; level <= 4; level++) row[`l${level}`] = Math.round((point.warning_levels[level] / evaluated) * 1000) / 10;
    return row;
  });
  const plotted = rows.some((row) => row.l4 !== undefined);
  return <figure className="dashboard-trend" aria-label="Phân bố mức cảnh báo theo học kỳ">
    {!plotted ? <div className="dashboard-empty">Chưa có học kỳ nào được đánh giá</div> : <div className="dashboard-trend-plot" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#eef0f3" />
          <XAxis dataKey="label" tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} interval="preserveStartEnd" padding={{ left: 12, right: 12 }} />
          <YAxis width={44} tickFormatter={(value: number) => `${value}%`} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: "rgba(42, 120, 214, 0.08)" }} content={({ active, payload }) => {
            const row = payload?.[0]?.payload as Row | undefined;
            if (!active || !row || row.l4 === undefined) return null;
            return <div className="dashboard-tooltip">
              <strong>{row.point.term_code} · {row.point.year_study}{row.point.warning_scores_finalized ? "" : " (đầu kỳ)"}</strong>
              {[4, 3, 2, 1, 0].map((level) => <div key={level}>{levelLabels[level]}: {row.point.warning_levels[level]} SV ({Math.round((row.point.warning_levels[level] / row.evaluated) * 1000) / 10}%)</div>)}
              <div className="dashboard-tooltip-muted">Trên {row.evaluated} SV hiện còn học được đánh giá</div>
            </div>;
          }} />
          <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span style={{ color: inkSecondary }}>{value}</span>} />
          {[4, 3, 2, 1].map((level) => <Bar key={level} dataKey={`l${level}`} name={levelLabels[level]} stackId="levels" fill={levelColors[level - 1]} stroke="#fff" strokeWidth={2} maxBarSize={32}
            cursor="pointer" onClick={(entry) => onSelect((entry.payload as Row).point, level)} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>}
    {(missing.length > 0 || screening.length > 0) && <figcaption className="dashboard-tooltip-muted">
      {missing.length > 0 && `Chưa đánh giá: ${missing.join(", ")}. `}
      {screening.length > 0 && `Đánh giá đầu kỳ (kỳ chưa chốt điểm khi chạy): ${screening.join(", ")}.`}
    </figcaption>}
  </figure>;
}
