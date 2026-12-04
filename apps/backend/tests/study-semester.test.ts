import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { studySemesterLabel } from "../lib/study-semester";
import { stuckExportTable, stuckHoldings, stuckRows } from "../lib/services/progress-stuck-courses";

test("a curriculum semester is named by its study year and term", () => {
  assert.deepEqual([1, 2, 6, 9].map(studySemesterLabel), ["Năm 1 - HK1", "Năm 1 - HK2", "Năm 3 - HK2", "Năm 5 - HK1"]);
});

// Made-up course and student.
test("the stuck-courses workbook names a course's semester by study year and term", () => {
  const failed = { courseCode: "A1", courseName: "Học phần A1", semesterNo: 6, credits: 3, requirementType: "mandatory", isConditional: false,
    status: "FAILED", isCurrentlyStudying: false, hasPendingAttempt: false };
  const holdings = stuckHoldings({ programCode: "P", missingRequiredCourses: [], electiveGroups: [], failedCourses: [failed] });
  const table = stuckExportTable("HK", "K", stuckRows([{ id: "id1", studentId: "S1", fullName: "Sinh viên 1", className: "Lớp A", cohortCode: "K47", holdings }]));
  assert.deepEqual(table.rows.map(row => row.semester), ["Năm 3 - HK2"]);
});

test("no message or export names a curriculum semester by its running number", () => {
  for (const file of ["student-training-progress", "academic-warning-qd600-rules", "export", "training-progress"]) {
    const source = fs.readFileSync(`lib/services/${file}.ts`, "utf8");
    assert.doesNotMatch(source, /(HK|Học kỳ|học kỳ|học kỳ kế hoạch|học kỳ lộ trình|Học kỳ lộ trình) ?\$\{[\w.]*([sS]emesterNo|latestCompletedSemester|semNo)\}/, file);
    assert.ok(source.includes("studySemesterLabel("), file);
  }
});
