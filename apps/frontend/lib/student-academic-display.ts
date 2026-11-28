export type DisplayGrade = {
  isPass?: boolean | null; isPassed?: boolean | null; scoreStatus?: string | null; notScore?: boolean | null;
  score10?: number | string | null; score4?: number | string | null; specialCode?: string | null;
  letterCode?: string | null; letterGrade?: string | null; isRecognized?: boolean;
};

/** Attendance, pending flags and a confirmed outcome are separate source facts. */
export function displayedCourseOutcome(grade: DisplayGrade): "passed" | "failed" | "pending" | "unknown" {
  const marker = (grade.specialCode || grade.letterCode || grade.letterGrade || "").trim().toUpperCase();
  const pass = grade.isPass ?? grade.isPassed;
  // I (exam deferred) and X (marks incomplete) are not results yet.
  if ((marker === "I" || marker === "X") && pass !== true) return "pending";
  if ((marker === "VT" || grade.isRecognized) && typeof pass === "boolean") return pass ? "passed" : "failed";
  if (grade.notScore === true || grade.scoreStatus === "pending") return "pending";
  if (marker === "VT") return "unknown";
  if (grade.notScore === false && typeof pass === "boolean") return pass ? "passed" : "failed";
  if (grade.scoreStatus === "graded" && pass === true) return "passed";
  if (grade.scoreStatus === "graded" && pass === false && (grade.score10 != null || grade.score4 != null || marker)) return "failed";
  return "unknown";
}

const RESULT_LABELS = { passed: "Đạt", failed: "Không đạt", pending: "Chờ điểm", unknown: "Chưa rõ kết quả" };

/** VT says the student missed the exam; the outcome beside it is the one the School recorded. */
export function courseResultLabel(outcome: keyof typeof RESULT_LABELS, mark: string | null) {
  if (mark?.trim().toUpperCase() !== "VT") return RESULT_LABELS[outcome];
  return outcome === "failed" ? "Vắng thi — Trường ghi không đạt"
    : outcome === "passed" ? "Vắng thi — Trường ghi đạt" : "Vắng thi — chưa rõ kết quả";
}

export function courseFailureLabel(grade?: DisplayGrade | null) {
  const marker = (grade?.specialCode || grade?.letterCode || grade?.letterGrade || "").trim().toUpperCase();
  if (grade && marker === "VT") return courseResultLabel(displayedCourseOutcome(grade), marker);
  return marker === "F" ? "Chưa đạt (F)" : "Chưa đạt";
}

export function completionCoursePresentation(course: { passed: boolean; pendingResult: boolean; requirementType: string; isRegistrationRequired: boolean }, isDue: boolean, needsReview = false) {
  if (course.passed) return { tone: "passed", label: "Đã tích lũy" };
  if (needsReview) return { tone: "neutral", label: "Chưa kết luận" };
  if (!isDue) return { tone: "neutral", label: "Chưa đến hạn" };
  if (course.pendingResult) return { tone: "pending", label: "Chờ kết quả" };
  if (course.requirementType === "elective" && !course.isRegistrationRequired) return { tone: "neutral", label: "Môn lựa chọn — chưa tích lũy" };
  return { tone: "required", label: "Chưa hoàn thành yêu cầu" };
}

export function latestTermWithGpa<T extends { gpa4?: number | null; gpa10?: number | null; programCode?: string | null; isSummer?: boolean }>(terms: T[], programCode?: string | null): T | undefined {
  // The API supplies chronological order; never call an ungraded term a result, nor a summer the latest term.
  return terms.filter(term => !term.isSummer && (!programCode || term.programCode === programCode) && (term.gpa4 != null || term.gpa10 != null)).at(-1);
}
