/** The whole-programme figures shown above a student's progress. */
import { decimal } from "@/lib/format-number";
import { shortTerm } from "@/lib/term-choice";
import type { CertificateOverview, StudentStanding } from "../components/training-progress/types";

export type { CertificateOverview, StudentStanding };
export type StandingCard = { label: string; value: string; note: string | null };

export function certificateText(certificate: CertificateOverview): string {
  if (certificate.state === "PASSED") return "Đã đạt";
  if (certificate.state === "RECOGNIZED") return "Đã đạt (công nhận hoặc miễn)";
  if (certificate.state === "PENDING") return "Đang chờ điểm";
  if (certificate.state === "NOT_PASSED") return `Còn thiếu ${certificate.remainingParts}/${certificate.totalParts} học phần`;
  return "Chưa có dữ liệu";
}

export function standingCards(credits: { completedCredits: number; requiredCredits: number | null }, standing: StudentStanding,
  awaitingTransferCredit = false): StandingCard[] {
  return [
    awaitingTransferCredit && !credits.completedCredits
      ? { label: "Tín chỉ đã đạt", value: credits.requiredCredits ? `— / ${credits.requiredCredits} TC` : "—", note: "Chưa có tín chỉ được công nhận" }
      : credits.requiredCredits
      ? { label: "Tín chỉ đã đạt", value: `${credits.completedCredits} / ${credits.requiredCredits} TC`, note: null }
      : { label: "Tín chỉ đã đạt", value: `${credits.completedCredits} TC`, note: "CTĐT chưa ghi tổng tín chỉ yêu cầu" },
    { label: "GPA tích lũy (hệ 4)", value: standing.cumulativeGpa4 === null ? "Chưa xác định" : decimal(standing.cumulativeGpa4),
      note: standing.gpaTerm ? `Theo tổng kết ${shortTerm(standing.gpaTerm.termCode, standing.gpaTerm.academicYear)}` : null },
    { label: "Giáo dục thể chất", value: certificateText(standing.physical), note: null },
    { label: "Giáo dục quốc phòng", value: certificateText(standing.defense), note: null },
  ];
}
