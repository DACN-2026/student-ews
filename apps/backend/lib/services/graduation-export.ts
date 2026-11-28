import type { ExportTable } from "./export";
import type { ExpectedRank } from "../graduation-standing";

const finalStatusLabel: Record<string, string> = {
  EXPECTED_ELIGIBLE: "Dự kiến đủ điều kiện",
  PENDING_GRADE: "Chờ kết quả điểm",
  PENDING_REQUIREMENT: "Chờ bổ sung điều kiện",
  NOT_ELIGIBLE: "Chưa đủ điều kiện",
  MANUAL_REVIEW: "Cần đối soát",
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

export function graduationExportTable(evaluation: Evaluation, students: EvaluatedStudent[], options?: { showRank: boolean }): ExportTable {
  return {
    title: "DỰ KIẾN SINH VIÊN TỐT NGHIỆP",
    subtitle: `${evaluation.evaluationCode} | ${evaluation.cohortCode || "Chưa rõ khóa"} | ${evaluation.programCode || "Chưa rõ CTĐT"} | Phiên bản quy tắc ${evaluation.ruleVersion}`,
    sheetName: "Dự kiến tốt nghiệp",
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
      status: finalStatusLabel[student.finalStatus] || "Cần đối soát",
      reasons: Array.isArray(student.reasons)
        ? (student.reasons as Array<{ message?: string }>).map((reason) => sentence(reason.message)).filter(Boolean).join("; ")
        : "",
    })),
    summary: [
      ["Tổng sinh viên", evaluation.totalStudents],
      ["Dự kiến đủ điều kiện", evaluation.expectedEligibleStudents],
      ["Chờ kết quả điểm", evaluation.pendingGradeStudents],
      ["Chưa đủ điều kiện", evaluation.notEligibleStudents],
    ],
  };
}
