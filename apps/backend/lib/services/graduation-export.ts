import type { ExportTable } from "./export";
import type { ExpectedRank } from "../graduation-standing";

// Same words as the status labels of the graduation list on screen.
const finalStatusLabel: Record<string, string> = {
  EXPECTED_ELIGIBLE: "Đủ yêu cầu",
  PENDING_GRADE: "Chỉ chờ điểm",
  PENDING_REQUIREMENT: "Chờ bổ sung điều kiện",
  NOT_ELIGIBLE: "Còn thiếu",
  MANUAL_REVIEW: "Cần kiểm tra điều kiện",
};

// Same words as the student's graduation detail on screen.
const requirementLabel: Record<string, string> = {
  PASSED: "Đã đạt",
  NOT_PASSED: "Chưa đạt",
  FAILED: "Chưa đạt",
  PENDING: "Chờ hoàn thành / xác nhận",
  PENDING_CONFIRMATION: "Chờ xác nhận",
  NOT_AVAILABLE: "Chưa thể đánh giá",
};
const requirement = (status: string) => requirementLabel[status] || requirementLabel.NOT_AVAILABLE;

// Saved sentences may open with a rule code; the screen drops it too.
const sentence = (message = "") => message.replace(/\b(?:MISSING_RULE|UNKNOWN_REQUIREMENT):\s*/g, "");

type Evaluation = {
  evaluationCode: string;
  cohortCode: string | null;
  programCode: string | null;
  ruleVersion: string | number;
  totalStudents: number;
  expectedEligibleStudents: number;
  pendingGradeStudents: number;
  notEligibleStudents: number;
};

type EvaluatedStudent = {
  sStudentId: string;
  sStudentName: string;
  sClassName: string | null;
  totalCredits: unknown;
  cumulativeGpa4: unknown;
  curriculumStatus: string;
  physicalEducationStatus: string;
  nationalDefenseStatus: string;
  finalStatus: string;
  reasons: unknown;
  expectedRank?: ExpectedRank | null;
};

export function rankSentence(rank: ExpectedRank | null | undefined) {
  if (!rank) return "";
  return rank.reducedFrom
    ? `${rank.rank} (hạ từ ${rank.reducedFrom}: học lại ${rank.retakenCredits} tín chỉ, quá 5% của ${rank.programCredits})`
    : rank.rank;
}

const cell = (value: unknown) => value == null ? null : Number(value);

/** The cohort and term the file is about; the run code stands in when either is unknown. */
export function graduationExportName(evaluation: Evaluation, termLabel: string | null | undefined) {
  return `xet_tot_nghiep_${[evaluation.cohortCode, termLabel].filter(Boolean).join("_") || evaluation.evaluationCode}`;
}

export function graduationExportTable(evaluation: Evaluation, students: EvaluatedStudent[], options?: { showRank: boolean; termLabel?: string | null }): ExportTable {
  return {
    title: "XÉT TỐT NGHIỆP",
    subtitle: [options?.termLabel, evaluation.cohortCode || "Chưa rõ khóa", evaluation.programCode || "Chưa rõ CTĐT",
      `Phiên bản quy tắc ${evaluation.ruleVersion}`, `Mã đợt ${evaluation.evaluationCode}`].filter(Boolean).join(" | "),
    sheetName: "Xét tốt nghiệp",
    columns: [
      { header: "MSSV", key: "studentCode", width: 16 },
      { header: "Họ tên", key: "studentName", width: 30 },
      { header: "Lớp", key: "className", width: 20 },
      { header: "TC đạt", key: "credits", width: 12 },
      { header: "GPA hệ 4", key: "gpa", width: 12 },
      ...(options?.showRank ? [{ header: "Hạng dự kiến", key: "rank", width: 28 }] : []),
      { header: "CTĐT", key: "curriculum", width: 16 },
      { header: "GDTC", key: "physical", width: 16 },
      { header: "GDQP", key: "defense", width: 16 },
      { header: "Kết luận", key: "status", width: 24 },
      { header: "Lý do", key: "reasons", width: 54 },
    ],
    rows: students.map((student) => ({
      studentCode: student.sStudentId,
      studentName: student.sStudentName,
      className: student.sClassName,
      credits: cell(student.totalCredits),
      gpa: cell(student.cumulativeGpa4),
      ...(options?.showRank ? { rank: rankSentence(student.expectedRank) } : {}),
      curriculum: requirement(student.curriculumStatus),
      physical: requirement(student.physicalEducationStatus),
      defense: requirement(student.nationalDefenseStatus),
      status: finalStatusLabel[student.finalStatus] || finalStatusLabel.MANUAL_REVIEW,
      reasons: Array.isArray(student.reasons)
        ? (student.reasons as Array<{ message?: string }>).map((reason) => sentence(reason.message)).filter(Boolean).join("; ")
        : "",
    })),
    summary: [
      ["Tổng sinh viên", evaluation.totalStudents],
      [finalStatusLabel.EXPECTED_ELIGIBLE, evaluation.expectedEligibleStudents],
      [finalStatusLabel.PENDING_GRADE, evaluation.pendingGradeStudents],
      [finalStatusLabel.NOT_ELIGIBLE, evaluation.notEligibleStudents],
    ],
  };
}
