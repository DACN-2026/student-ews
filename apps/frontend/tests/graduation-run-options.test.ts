import assert from "node:assert/strict";
import test from "node:test";
import { cohortOptionLabel, programOptionLabel, termOptionLabel, graduationRunDefaults } from "../lib/graduation-run-options";

const cohort = { id: "c", cohortCode: "K48", cohortName: "Khóa 48" };
const program = { id: "p", programCode: "CQ22CT", programName: "Công nghệ thông tin" };
const term = (id: string, over = {}) => ({ id, termCode: "HK01", termName: "Học kỳ 1", isCurrent: false, isSummer: false, ...over });

test("graduation run options read the API field names", () => {
  assert.equal(cohortOptionLabel(cohort), "K48 - Khóa 48");
  assert.equal(programOptionLabel(program), "CQ22CT - Công nghệ thông tin");
  assert.equal(termOptionLabel(term("t")), "HK01 - Học kỳ 1");
});

test("defaults pick the current year and term, otherwise the first main term", () => {
  const old = { id: "y25", yearCode: "2025-2026", terms: [term("old-summer", { isSummer: true }), term("old-main")] };
  const current = { id: "y26", yearCode: "2026-2027", isCurrent: true, terms: [term("a"), term("b", { isCurrent: true })] };
  assert.deepEqual(graduationRunDefaults([cohort], [program], [old, current]), { cohortId: "c", programId: "p", yearId: "y26", termId: "b" });
  assert.equal(graduationRunDefaults([cohort], [program], [old]).termId, "old-main");
  assert.deepEqual(graduationRunDefaults([], [], []), { cohortId: "", programId: "", yearId: "", termId: "" });
});
