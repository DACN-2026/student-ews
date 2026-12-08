import assert from "node:assert/strict";
import test from "node:test";
import { standingEvidenceNote } from "../lib/warning-standing-note";

test("only non-registration rules talk about non-registration", () => {
  assert.match(standingEvidenceNote("EARLY_NO_REGISTRATION", false)!, /không đăng ký/);
  assert.match(standingEvidenceNote("EARLY_MISSING_TERM_DATA", false)!, /không đăng ký/);
  for (const code of ["ACADEMIC_WARNING_SEQUENCE_REVIEW", "ACADEMIC_WARNING_DECISION", "ACADEMIC_STUDY_DURATION_REVIEW"]) {
    assert.equal(standingEvidenceNote(code, false),
      "Đối chiếu kết quả học vụ và quyết định có hiệu lực trong kỳ xét. Số liệu trùng khớp chưa phải quyết định của Trường.");
  }
});

test("changed data is reported for every standing rule, and other rules get nothing", () => {
  assert.match(standingEvidenceNote("ACADEMIC_WARNING_DECISION", true)!, /đã thay đổi/);
  assert.equal(standingEvidenceNote("QD600_TERM_GPA", false), null);
});
