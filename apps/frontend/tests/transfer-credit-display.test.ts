import assert from "node:assert/strict";
import test from "node:test";
import type { StudentStanding } from "../components/training-progress/types";
import { awaitingCreditSemester } from "../lib/semester-progress-display";
import { standingCards } from "../lib/student-standing-view";
import { forecastLines } from "../lib/term-signals";
import { warningSequenceText } from "../lib/warning-sequence";

// A made-up student who transferred in.
test("a transfer student with no closed term since arriving has nothing to count yet", () => {
  const view = { sequence: null, lastIssuedTermLabel: null, evaluatedTermLabel: null, insufficientTermLabels: [], appealedTermLabels: [], arrivedTermLabel: "HK03 2025-2026" };
  assert.deepEqual(warningSequenceText(view), { headline: "Chưa có kỳ để xét", badge: null,
    notes: ["Chuyển trường đến từ HK03 2025-2026, từ đó chưa có học kỳ chính nào kết thúc."] });
});

test("a debt line that this term's registrations cannot reach is left out", () => {
  assert.deepEqual(forecastLines({ registeredCredits: 10, failHalfFrom: 6, debtCredits: 0, debtOver24From: 25 }),
    ["Không đạt từ 6 tín chỉ trong kỳ này thì quá 50% khối lượng đăng ký (10 tín chỉ)."]);
});

test("a semester awaiting recognition states only what was earned, never a shortfall", () => {
  const semester = (completedCredits: number) => ({ semesterNo: 1, completedCredits, plannedCredits: 13, courses: [] }) as unknown as Parameters<typeof awaitingCreditSemester>[0];
  assert.deepEqual(awaitingCreditSemester(semester(0)), { label: "Chưa có kết quả", credits: "— / 13 TC" });
  assert.deepEqual(awaitingCreditSemester(semester(10)), { label: "10 TC đã đạt", credits: "10 / 13 TC" });
});

test("programme credits of a transfer student say they leave out unrecognised credits", () => {
  const standing = { cumulativeGpa4: null, gpaTerm: null, physical: { state: "NONE" }, defense: { state: "NONE" } } as unknown as StudentStanding;
  assert.equal(standingCards({ completedCredits: 0, requiredCredits: 150 }, standing)[0].note, null);
  assert.deepEqual(standingCards({ completedCredits: 0, requiredCredits: 150 }, standing, true)[0],
    { label: "Tín chỉ đã đạt", value: "— / 150 TC", note: "Chưa có tín chỉ được công nhận" });
});
