import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { seriesColors, termLabel } from "../dashboard/TrendChart";
import { scorePercent, type HistoryTerm } from "./api";
import { useWarningKind } from "./kind";

const inkSecondary = "#475569";
const grid = "#eef0f3";
// Level bands behind the line: the ordinal ramp of the level chips, light enough for the line on top.
const bandFills = ["#ffffff", "#f2a477", "#e8794a", "#cc5426", "#9c3a14"];
const officialRing = "#9c3a14";

export type ScorePoint = { term: HistoryTerm; score: number | null; level: number | null; detail?: string };

// ScoreTrend draws a warning score (0–100%) per term over the five level bands, so the line shows
// movement inside a level as well as across levels (SPEC 21 §8). A term with an official warning
// decision has a ringed dot when markOfficial is set.
export default function ScoreTrend({ title, points, compact = false, markOfficial = false, onSelect }: {
  title: string; points: ScorePoint[]; compact?: boolean; markOfficial?: boolean; onSelect: (term: HistoryTerm) => void;
}) {
  const { levels } = useWarningKind();
  const data = points.map((point) => ({ ...point, label: termLabel(point.term), percent: point.score === null ? null : Math.round(point.score * 1000) / 10 }));
  if (!points.some((point) => point.score !== null)) {
    return <div className={`dashboard-empty${compact ? " dashboard-empty-short" : ""}`}>Chưa có chỉ số trong {points.length} học kỳ</div>;
  }
  return <figure className="dashboard-trend" aria-label={title}>
    <div className={compact ? "warning-score-plot-compact" : "dashboard-trend-plot"} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: compact ? 28 : 64, bottom: 0, left: 0 }} onClick={(state) => {
          const index = Number(state?.activeTooltipIndex);
          if (Number.isInteger(index) && data[index]) onSelect(data[index].term);
        }}>
          {bandFills.map((fill, level) => <ReferenceArea key={level} y1={level * 20} y2={(level + 1) * 20} fill={fill} fillOpacity={level === 0 ? 0 : 0.26} ifOverflow="hidden"
            label={compact ? undefined : { value: levels[level].label, position: "right", fill: inkSecondary, fontSize: 11 }} />)}
          <CartesianGrid vertical={false} stroke={grid} />
          <XAxis dataKey="label" tick={{ fill: inkSecondary, fontSize: compact ? 11 : 12 }} axisLine={false} tickLine={false} interval="preserveStartEnd" padding={{ left: 12, right: 12 }} />
          <YAxis domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} width={compact ? 34 : 40} tickFormatter={(value: number) => `${value}%`} tick={{ fill: inkSecondary, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} content={({ active, payload }) => {
            const point = payload?.[0]?.payload as ScorePoint | undefined;
            if (!active || !point) return null;
            return <div className="dashboard-tooltip">
              <strong>{point.term.term_code} · {point.term.year_study}</strong>
              <div>{point.score === null ? "Chưa có chỉ số" : `Chỉ số ${scorePercent(point.score)} · ${point.level === null ? "chưa đủ dữ liệu" : levels[point.level].label}`}</div>
              {point.detail && <div className="dashboard-tooltip-muted">{point.detail}</div>}
              {markOfficial && point.term.has_official_warning && <div>Có quyết định cảnh báo của Trường</div>}
            </div>;
          }} />
          <Line dataKey="percent" name={title} stroke={seriesColors[0]} strokeWidth={2} connectNulls={false} isAnimationActive={false} activeDot={{ r: 6, cursor: "pointer" }}
            dot={(props: { cx?: number; cy?: number; index?: number }) => {
              const point = data[props.index ?? 0];
              if (props.cx === undefined || props.cy === undefined || point?.percent === null) return <g key={props.index} />;
              const official = markOfficial && point.term.has_official_warning;
              return <circle key={props.index} cx={props.cx} cy={props.cy} r={official ? 6 : 4} fill={seriesColors[0]} stroke={official ? officialRing : "#fff"} strokeWidth={official ? 3 : 2} />;
            }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  </figure>;
}

// ScoreLegend explains the bands of the score charts and, when shown, the official decision ring.
export function ScoreLegend({ official = false }: { official?: boolean }) {
  const { levels } = useWarningKind();
  return <ul className="warning-level-legend" aria-label="Chú giải mức">
    {levels.map((level, index) => <li key={level.label}><span className={`warning-level-swatch warning-level-${index}`} aria-hidden="true" />{level.label} ({index * 20}–{(index + 1) * 20}%)</li>)}
    {official && <li><span className="warning-official-swatch" aria-hidden="true" />Có quyết định cảnh báo của Trường</li>}
  </ul>;
}
