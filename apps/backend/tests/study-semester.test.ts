import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { studySemesterLabel } from "../lib/study-semester";

test("a curriculum semester is named by its study year and term", () => {
  assert.deepEqual([1, 2, 6, 9].map(studySemesterLabel), ["Năm 1 - HK1", "Năm 1 - HK2", "Năm 3 - HK2", "Năm 5 - HK1"]);
});

test("no message names a curriculum semester by its running number", () => {
  for (const file of ["student-training-progress", "academic-warning-qd600-rules", "training-progress"]) {
    const source = fs.readFileSync(`lib/services/${file}.ts`, "utf8");
    assert.doesNotMatch(source, /(HK|Học kỳ|học kỳ|học kỳ kế hoạch|học kỳ lộ trình|Học kỳ lộ trình) ?\$\{[\w.]*([sS]emesterNo|latestCompletedSemester|semNo)\}/, file);
    assert.ok(source.includes("studySemesterLabel("), file);
  }
});
