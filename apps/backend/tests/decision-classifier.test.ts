import assert from "node:assert/strict";
import test from "node:test";
import { classifyDecision, isOfficialWarningDecision } from "../lib/academic-decision-classifier.cjs";
import { standingDecisionEffect } from "../lib/services/academic-standing-rules";
import { planWarningFlagChanges } from "../scripts/backfill-warning-flags.cjs";

const d = (fullText: string, typeName = "Quyết định khác", name = typeName) => ({ number: "1/QĐ", signedAt: "2026-02-01", name, typeName, fullText });

test("source decision texts map to one category", () => {
  const cases: Array<[ReturnType<typeof d>, string]> = [
    [d("Cảnh báo học vụ(HK1, 2025-2026)"), "ACADEMIC_WARNING"],
    [d("Cảnh báo học vụ(HK 2, 2024-2025 - Cứu xét HKI, 2025-2026)"), "ACADEMIC_WARNING"],
    [d("Cảnh báo học vụ(Cứu xét HK2, 2025-2026)"), "REPRIEVE"],
    [d("[Xóa quyết định 931/QĐ-ĐHĐL_08082023]", "Quyết định khác", "Nghỉ học tạm thời"), "REVOKED"],
    [d("Chuyển Lớp (CTK45 -> CTK45B)", "Chuyển khóa ngành"), "CLASS_CHANGE"],
    [d("Chuyển ngành (HNK45 -> CTK45B)", "Chuyển khóa ngành"), "MAJOR_CHANGE"],
    [d("Trúng tuyển"), "ADMISSION"],
    [d("Xin thôi học", "Thôi học"), "LEFT_PROGRAM"],
    [d("Chuyển trường đến (CTK45A -> CTK45A)", "Tiếp nhận Chuyển trường"), "TRANSFER_IN"],
    [d("Tiếp nhận học lại (CTK45C -> CTK45C)", "Tiếp nhận Nghỉ học tạm thời"), "RETURNED"],
    [d("Nghỉ học tạm thời(NH 2025-2026) (Nghỉ 2 học kỳ)", "Nghỉ học tạm thời"), "APPROVED_LEAVE"],
  ];
  for (const [decision, category] of cases) assert.equal(classifyDecision(decision), category, decision.fullText);
});

test("only a live, signed, non-appeal warning is an official warning", () => {
  const warning = d("Cảnh báo học vụ(HK1, 2025-2026)");
  assert.equal(isOfficialWarningDecision(warning), true);
  assert.equal(isOfficialWarningDecision({ ...warning, signedAt: null }), false);
  assert.equal(isOfficialWarningDecision(d("Cảnh báo học vụ(Cứu xét HK2, 2025-2026)")), false);
  assert.equal(standingDecisionEffect({ id: "x", termId: "t", ...d("Cảnh báo học vụ(Cứu xét HK2, 2025-2026)") }), "REPRIEVE");
});

test("backfill changes only wrong flags", () => {
  const row = (id: string, sFullText: string, isAcademicWarning: boolean) => ({ id, sDecisionNumber: "1", sSignDate: new Date("2026-02-01"),
    sDecisionName: "Quyết định khác", sFullText, typeName: "Quyết định khác", sourcePayload: {}, isAcademicWarning });
  assert.deepEqual(planWarningFlagChanges([
    row("a", "Cảnh báo học vụ(HK1, 2025-2026)", false), row("b", "Trúng tuyển", true),
    row("c", "Cảnh báo học vụ(HK1, 2025-2026)", true), row("e", "Cảnh báo học vụ(Cứu xét HK2, 2025-2026)", false),
  ]), { set: ["a"], clear: ["b"] });
});
