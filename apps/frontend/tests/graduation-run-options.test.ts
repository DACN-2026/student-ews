import assert from "node:assert/strict";
import test from "node:test";
import { defaultGroupKey, groupKey, groupOptionLabel, runTerms } from "../lib/graduation-run-options";

const group = (over = {}) => ({ cohortId: "k46", cohortCode: "K46", trainingProgramId: "pm", programCode: "CQ22CT-PM", programName: "CQ22CT-PM", studentCount: 84, ...over });

test("a group is named by cohort, specialization, program and size", () => {
  assert.equal(groupOptionLabel(group()), "K46 · Kỹ thuật phần mềm (CQ22CT-PM) · 84 sinh viên");
  assert.equal(groupOptionLabel(group({ programCode: "CQ22CT-MMT", programName: "CQ22CT-MMT", studentCount: 20 })), "K46 · Mạng máy tính (CQ22CT-MMT) · 20 sinh viên");
  assert.equal(groupOptionLabel(group({ cohortCode: "K48", programCode: "CQ24CT", programName: "CQ24CT", studentCount: 111 })), "K48 · Chưa chia chuyên ngành (CQ24CT) · 111 sinh viên");
  assert.equal(groupOptionLabel(group({ programName: "Kỹ thuật phần mềm nâng cao" })), "K46 · Kỹ thuật phần mềm nâng cao (CQ22CT-PM) · 84 sinh viên");
  assert.equal(groupOptionLabel(group({ programCode: "ABC", programName: "ABC" })), "K46 · ABC · 84 sinh viên");
});

test("the group on screen is preselected when it still exists", () => {
  const groups = [group(), group({ trainingProgramId: "mmt" })];
  assert.equal(defaultGroupKey(groups, { cohortId: "k46", trainingProgramId: "mmt" }), groupKey(groups[1]));
  assert.equal(defaultGroupKey(groups, { cohortId: "k46", trainingProgramId: "gone" }), groupKey(groups[0]));
  assert.equal(defaultGroupKey(groups), groupKey(groups[0]));
  assert.equal(defaultGroupKey([]), "");
});

test("terms run from the current one backwards and never into the future", () => {
  const term = (id: string, termCode: string, over = {}) => ({ id, termCode, termName: termCode, isCurrent: false, isSummer: false, ...over });
  const years = [
    { id: "y26", yearCode: "2026-2027", terms: [term("a", "HK01", { isCurrent: true }), term("b", "HK02"), term("c", "HK03", { isSummer: true })] },
    { id: "y25", yearCode: "2025-2026", terms: [term("d", "HK01"), term("e", "HK03", { isSummer: true }), term("f", "HK02")] },
  ];
  assert.deepEqual(runTerms(years).map(item => [item.id, item.label, item.isCurrent]), [
    ["a", "HK01 2026-2027 (kỳ hiện tại)", true], ["e", "HK03 2025-2026 · học kỳ hè", false], ["f", "HK02 2025-2026", false], ["d", "HK01 2025-2026", false],
  ]);
  assert.equal(runTerms([{ id: "y", yearCode: "2025-2026", terms: [term("d", "HK01")] }]).length, 1);
  assert.deepEqual(runTerms([]), []);
});
