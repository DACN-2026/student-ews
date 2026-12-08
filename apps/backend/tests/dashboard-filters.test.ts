import assert from "node:assert/strict";
import test from "node:test";
import { classFilterWhere, filterOptionCodes } from "../lib/services/dashboard";

const students = [
  { sClassStudentId: "46A", sStudyProgramId: "P1" }, { sClassStudentId: "47A", sStudyProgramId: "P2" }, { sClassStudentId: null, sStudyProgramId: "P1" },
];

test("the filter lists describe everyone in reach, not only the chosen class", () => {
  const codes = filterOptionCodes(students, undefined);
  assert.deepEqual([...codes.classes], ["46A", "47A"]);
  assert.deepEqual([...codes.programs], ["P1", "P2"]);
});

test("a chosen programme narrows the classes but keeps the other programmes selectable", () => {
  const codes = filterOptionCodes(students, "P2");
  assert.deepEqual([...codes.classes], ["47A"]);
  assert.deepEqual([...codes.programs], ["P1", "P2"]);
});

test("a class is filtered by its code, or by its id", () => {
  assert.deepEqual(classFilterWhere("ITK46A"), { classId: "ITK46A" });
  const id = "11111111-1111-4111-8111-111111111111";
  assert.deepEqual(classFilterWhere(id), { id });
});
