import assert from "node:assert/strict";
import test from "node:test";
import { isBeforeTransferArrival } from "../lib/services/academic-standing-rules";
import { awaitingTransferCredit, transferAwaitingReason } from "../lib/services/transfer-credit";

// Made-up student and decisions.
const terms = ["2024-2025:1", "2025-2026:2", "2025-2026:3", "2026-2027:1"].map(id => { const [year, order] = id.split(":");
  return { id, label: `HK0${order} ${year}`, academicYearId: year, academicYearCode: year, termOrder: Number(order), isSummer: order === "3" }; });
const decision = (extra: object = {}) => ({ id: "d", termId: "2025-2026:3", number: "7/QĐ", signedAt: "2026-06-25T00:00:00.000Z",
  name: "Tiếp nhận Chuyển trường", typeName: "Khác", fullText: "Chuyển trường đến (CTK47A -> CTK47A)", ...extra });
const student = (extra: Partial<Parameters<typeof awaitingTransferCredit>[0]> = {}) =>
  ({ decisions: [decision()], terms, registrationTermIds: ["2026-2027:1"], recognizedRecordCount: 0, hasConfiguredCohort: false, ...extra });

test("a student who transferred in with nothing recognised yet is waiting", () => {
  assert.deepEqual(awaitingTransferCredit(student()), { decisionNumber: "7/QĐ", signedAt: "2026-06-25T00:00:00.000Z",
    academicYear: "2025-2026", termCode: "HK03" });
  assert.equal(transferAwaitingReason(awaitingTransferCredit(student())!),
    "Chuyển trường đến từ HK03 2025-2026 (QĐ 7/QĐ), chưa có kết quả công nhận tín chỉ nên chưa xét tiến độ.");
});

test("recognised credits, a configured study cohort or an earlier registration end the waiting", () => {
  assert.equal(awaitingTransferCredit(student({ recognizedRecordCount: 7 })), null);
  assert.equal(awaitingTransferCredit(student({ hasConfiguredCohort: true })), null);
  assert.equal(awaitingTransferCredit(student({ registrationTermIds: ["2025-2026:2"] })), null);
  assert.notEqual(awaitingTransferCredit(student({ registrationTermIds: ["2025-2026:3"] })), null);
});

test("only a signed, standing transfer into the School counts", () => {
  const none = (extra: object) => assert.equal(awaitingTransferCredit(student({ decisions: [decision(extra)] })), null);
  none({ name: "Tiếp nhận Nghỉ học tạm thời", fullText: "Tiếp nhận học lại" });
  none({ name: "Chuyển trường đi", fullText: "Chuyển trường đi" });
  none({ number: " " });
  none({ signedAt: null });
  none({ fullText: "[Xóa quyết định] Chuyển trường đến" });
  assert.equal(awaitingTransferCredit(student({ decisions: [] })), null);
});

test("terms before the transfer into the School are not the student's own", () => {
  const before = (id: string, list = [decision()]) => isBeforeTransferArrival(terms.find(term => term.id === id)!, list, terms);
  assert.equal(before("2025-2026:2"), true);
  assert.equal(before("2025-2026:3"), false);
  assert.equal(before("2026-2027:1"), false);
  assert.equal(before("2025-2026:2", []), false);
  assert.equal(before("2025-2026:2", [decision({ signedAt: null })]), false);
});
