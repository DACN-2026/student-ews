import assert from "node:assert/strict";
import test from "node:test";
import type { Actor } from "../lib/auth/types";
import { observedDebtCredits } from "../lib/services/reports";
import { parseStudentFilter } from "../lib/services/student-filters";
import { parseSignalFilters } from "../lib/services/term-signals";

const actor = { userId: "u", grants: [] } as unknown as Actor;

test("debt credits come only from an evaluated debt rule; unknown is never zero", () => {
  const debt = (extra: object) => [{ ruleCode: "QD600_TERM_GPA", evaluationStatus: "EVALUATED", observedValue: 3 },
    { ruleCode: "QD600_ACCUMULATED_DEBT_CREDITS", ...extra }];
  assert.equal(observedDebtCredits(debt({ evaluationStatus: "EVALUATED", observedValue: 0 })), 0);
  assert.equal(observedDebtCredits(debt({ evaluationStatus: "EVALUATED", observedValue: 12 })), 12);
  assert.equal(observedDebtCredits(debt({ evaluationStatus: "NOT_EVALUATED", observedValue: null })), null);
  assert.equal(observedDebtCredits(undefined), null);
  assert.equal(observedDebtCredits([]), null);
});

test("the student list can be narrowed to paused students", () => {
  assert.equal(parseStudentFilter(new URLSearchParams("status=suspended"), actor).suspended, true);
  assert.equal(parseStudentFilter(new URLSearchParams(""), actor).suspended, undefined);
  assert.throws(() => parseStudentFilter(new URLSearchParams("status=khac"), actor), { status: 400 });
});

test("signal filters are checked before the list is read", () => {
  assert.deepEqual(parseSignalFilters(new URLSearchParams("level=URGENT&code=CHAIN&classId=c&search=an")),
    { level: "URGENT", code: "CHAIN", classId: "c", search: "an" });
  assert.throws(() => parseSignalFilters(new URLSearchParams("level=XXX")), { status: 400 });
  assert.throws(() => parseSignalFilters(new URLSearchParams("code=XXX")), { status: 400 });
});

