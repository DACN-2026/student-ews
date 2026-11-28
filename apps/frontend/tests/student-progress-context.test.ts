import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { linkedStudentId, progressHref, studentProgressEndpoint } from "../lib/student-progress-context";

test("warning evidence and manual refresh use the same pinned result; current progress is a separate request", () => {
  assert.equal(studentProgressEndpoint("student", "result"), "/api/v1/students/student/training-progress?warningResultId=result");
  assert.equal(studentProgressEndpoint("student"), "/api/v1/students/student/training-progress");
  assert.equal(studentProgressEndpoint("student", undefined, "t1"), "/api/v1/students/student/training-progress?academicTermId=t1");
  // A saved warning result fixes its own point in time.
  assert.equal(studentProgressEndpoint("student", "result", "t1"), "/api/v1/students/student/training-progress?warningResultId=result");
  const url = new URL(studentProgressEndpoint("student/x", "result&next=other"), "http://localhost");
  assert.equal(url.pathname, "/api/v1/students/student%2Fx/training-progress");
  assert.equal(url.searchParams.get("warningResultId"), "result&next=other");
  assert.equal(url.searchParams.has("next"), false);
});

test("a link opens one student's progress, and only a well formed one", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(linkedStudentId(`?student=${id}&term=2026-2027-HK01`), id);
  for (const search of ["", "?student=abc", "?student=", `?student=${id}/x`]) assert.equal(linkedStudentId(search), null, search);
  assert.equal(progressHref(id, "2026-2027-HK01"), `/training-progress?student=${id}&term=2026-2027-HK01`);
  assert.equal(progressHref(id, null), `/training-progress?student=${id}`);
  const page = readFileSync(new URL("../app/(dashboard)/training-progress/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<LinkedStudentProgress/);
});
