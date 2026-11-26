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

/** One bar for every class in scope; the chart grows so none is cut off. */
export function warningChartLayout<T>(rows: T[] | undefined) {
  const all = rows ?? [];
  return { rows: all, height: Math.max(250, all.length * 28 + 60) };
}
