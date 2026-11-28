/** The expected degree rank the API computes from the School's cumulative GPA (Điều 15.6, 17.3 of QĐ 600). */
export type ExpectedRank = {
  rank: "Xuất sắc" | "Giỏi" | "Khá" | "Trung bình";
  reducedFrom: "Xuất sắc" | "Giỏi" | null;
  retakenCredits: number;
  programCredits: number | null;
};

export function rankText(rank: ExpectedRank | null | undefined): { label: string; note: string | null } {
  if (!rank) return { label: "—", note: null };
  const note = rank.reducedFrom
    ? `Hạ từ ${rank.reducedFrom}: học lại ${rank.retakenCredits} tín chỉ, quá 5% của ${rank.programCredits}`
    : null;
  return { label: rank.rank, note };
}
