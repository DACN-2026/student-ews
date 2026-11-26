import assert from "node:assert/strict";
import test from "node:test";
import { mapSource } from "../lib/sync/map-source";
import { TABLE_ORDER } from "../lib/sync/dataset";
import { sample } from "./fixtures/sync-sample";

const find = (rows: ReturnType<typeof mapSource>["students"], key: string) => rows.find(row => row.key === key)!;

test("curriculum rows are exactly the source rows", () => {
  const rows = mapSource(sample).trainingProgramCourses;
  assert.deepEqual(rows.map(row => row.key).sort(), sample.curricula.map(row => `${row.MaCTDT}|${row.MaHP}`).sort());
  const branch = find(rows, "CQ23CT-PM|20CT2101");
  assert.equal(branch.data.sSemesterNo, 5);
  assert.deepEqual(branch.refs.academicTermId, ["academicTerms", "2025-2026|HK01"]);
});

test("derived columns follow the existing import rules", () => {
  const data = mapSource(sample);
  const summary = find(data.studentTermSummaries, "SV01|CQ23CT-PM|2025-2026|HK02");
  assert.equal(summary.data.registeredCredits, 3, "conditional courses are not counted");
  assert.equal(summary.data.conductScore, 80, "approved conduct score");
  assert.equal(find(data.studentCumulativeSummaries, "SV01|CQ23CT-PM").data.cumulativeRegisteredCredits, 6);
  assert.deepEqual(find(data.studentCumulativeSummaries, "SV01|CQ23CT-PM").refs.sourceTermSummaryId, ["studentTermSummaries", summary.key]);
  assert.equal(data.studentDecisions[0].data.isAcademicWarning, true);
  assert.equal(data.academicTerms.filter(row => row.data.isCurrent).map(row => row.key).join(), "2025-2026|HK02");
  assert.equal(data.academicTerms.length, 3, "a year always has its three terms");
  assert.equal(find(data.studentCourseGrades, "SV01|2025-2026|HK02|20CT1102|20CT1102-U|").data.scoreStatus, "graded");
  assert.deepEqual(data.cohorts.map(row => row.key), ["K47"]);
});

test("every reference names a row that exists, once per key", () => {
  const data = mapSource(sample);
  for (const table of TABLE_ORDER) {
    const keys = data[table].map(row => row.key);
    assert.equal(new Set(keys).size, keys.length, `${table} repeats a key`);
    for (const row of data[table]) for (const [target, key] of Object.values(row.refs)) assert.ok(data[target].some(item => item.key === key), `${table} ${row.key} -> ${target} ${key}`);
  }
});

test("mapping the same source twice gives identical rows", () => {
  assert.deepEqual(mapSource(sample), mapSource(structuredClone(sample)));
});

test("two different source attempts under one key stop the sync", () => {
  const conflicting = structuredClone(sample);
  conflicting.gradeRows.push({ ...conflicting.gradeRows[0], grade: { ...conflicting.gradeRows[0].grade, DiemTK_10: "9" } });
  assert.throws(() => mapSource(conflicting), /Conflicting source attempt/);
});
