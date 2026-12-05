import { decimal } from "./format-number";

/** Academic bands of Điều 15.6, QĐ 600, from the highest down. The colour
 * belongs to the band and reads from good (green) to poor (red). */
export const ACADEMIC_BANDS = [
  { name: "Xuất sắc", color: "#047857" },
  { name: "Giỏi", color: "#10B981" },
  { name: "Khá", color: "#3B82F6" },
  { name: "Trung bình", color: "#F59E0B" },
  { name: "Yếu", color: "#F97316" },
  { name: "Kém", color: "#DC2626" },
];

export const academicBandColor = (name: string) => ACADEMIC_BANDS.find(band => band.name === name)?.color;

export type ChartSegment = { name: string; color: string; value: number };
/** One labelled bar: its parts, and the figure written beside it. */
export type ChartRow = { key: string; label: string; total: number; segments: ChartSegment[]; summary: string };
export type ProgressPoint = { code: string; name: string; total: number; pass: number; fail: number; pending: number; error: number };

const PROGRESS_PARTS = [
  { key: "pass", name: "Đúng tiến độ", color: "#059669" },
  { key: "fail", name: "Chậm tiến độ", color: "#DC2626" },
  { key: "pending", name: "Chờ kết quả", color: "#D97706" },
  { key: "error", name: "Chưa thể kết luận / chưa đến kỳ đánh giá", color: "#94A3B8" },
] as const;

const share = (value: number, total: number) => `${decimal(total ? value * 100 / total : 0, 1)}%`;
const byLabel = (left: ChartRow, right: ChartRow) => left.label.localeCompare(right.label, "vi");
const present = (segments: ChartSegment[]) => segments.filter(segment => segment.value > 0);

/** `worstFirst` puts the largest delayed share on top; otherwise the order given stays. */
export function progressRows(points: ProgressPoint[], worstFirst: boolean): ChartRow[] {
  const rows = points.filter(point => point.code !== "all" && Number(point.total) > 0).map(point => {
    const total = Number(point.total), delayed = Number(point.fail || 0);
    return {
      key: point.code, label: point.name, total, delayed: delayed / total,
      segments: present(PROGRESS_PARTS.map(part => ({ name: part.name, color: part.color, value: Number(point[part.key] || 0) }))),
      summary: `Chậm ${delayed}/${total} (${share(delayed, total)})`,
    };
  });
  if (worstFirst) rows.sort((left, right) => right.delayed - left.delayed || byLabel(left, right));
  return rows;
}

/** Classes with the most students at high risk come first, then those with the most to watch. */
export function warningRows(items: Array<{ classId: string; red: number; yellow: number }>): ChartRow[] {
  return [...items].sort((left, right) => right.red - left.red || right.yellow - left.yellow || left.classId.localeCompare(right.classId, "vi"))
    .map(item => ({
      key: item.classId, label: item.classId, total: item.red + item.yellow,
      segments: present([{ name: "Nguy cơ cao", color: "#DC2626", value: item.red }, { name: "Cần chú ý", color: "#D97706", value: item.yellow }]),
      summary: `${item.red} nguy cơ cao · ${item.yellow} cần chú ý`,
    }));
}

/** One bar per band, empty bands included, so the shape of the distribution stays readable. */
export function bandRows(items: Array<{ name: string; count: number }>, color: (name: string) => string | undefined): ChartRow[] {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  return items.map(item => ({
    key: item.name, label: item.name, total: item.count,
    segments: present([{ name: item.name, color: color(item.name) ?? "#64748B", value: item.count }]),
    summary: `${item.count} SV (${share(item.count, total)})`,
  }));
}

export const segmentText = (row: ChartRow, segment: ChartSegment) => `${segment.name}: ${segment.value} SV (${share(segment.value, row.total)})`;

/** Only the groups somebody is in. */
export function chartLegend(rows: ChartRow[]) {
  const seen = new Map<string, string>();
  for (const row of rows) for (const segment of row.segments) seen.set(segment.name, segment.color);
  return [...seen].map(([name, color]) => ({ name, color }));
}

/** A 4-point axis closed in to the half points around the values, so a change can be seen. */
export function gpaDomain(values: number[]): [number, number] {
  if (!values.length) return [0, 4];
  return [Math.max(0, Math.floor((Math.min(...values) - 0.25) * 2) / 2), Math.min(4, Math.ceil((Math.max(...values) + 0.25) * 2) / 2)];
}
