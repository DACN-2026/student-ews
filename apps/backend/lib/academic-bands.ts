/** Điều 15.6 of QĐ 600 on the 4-point scale, from the highest band down. */
const BANDS = [
  { name: "Xuất sắc", min: 3.6 },
  { name: "Giỏi", min: 3.2 },
  { name: "Khá", min: 2.5 },
  { name: "Trung bình", min: 2 },
  { name: "Yếu", min: 1 },
  { name: "Kém", min: -Infinity },
] as const;

export function classifyCumulativeGpa4(value: number) {
  return BANDS.find((band) => value >= band.min)!.name;
}

/** Every band, empty ones included; nothing when there is no GPA at all. */
export function distributeAcademicBands(values: number[]) {
  if (!values.length) return [];
  return BANDS.map(({ name }) => {
    const count = values.filter((value) => classifyCumulativeGpa4(value) === name).length;
    return { name, count, rate: Number(((count * 100) / values.length).toFixed(1)) };
  });
}
