import assert from "node:assert/strict";
import test from "node:test";
import type { Actor } from "../lib/auth/types";
import { observedDebtCredits } from "../lib/services/reports";
import { parseStudentFilter } from "../lib/services/student-filters";
import { parseSignalFilters, signalExportTable, type StudentSignals } from "../lib/services/term-signals";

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

test("signal filters are checked once for the screen and the file", () => {
  assert.deepEqual(parseSignalFilters(new URLSearchParams("level=URGENT&code=CHAIN&classId=c&search=an")),
    { level: "URGENT", code: "CHAIN", classId: "c", search: "an" });
  assert.throws(() => parseSignalFilters(new URLSearchParams("level=XXX")), { status: 400 });
  assert.throws(() => parseSignalFilters(new URLSearchParams("code=XXX")), { status: 400 });
});

test("the signal file names the advisor and holds no phone number", () => {
  const rows = [{ studentId: "a", studentCode: "SV01", fullName: "Sinh viên Một", classId: "c", classCode: "K1", level: "URGENT",
    signals: [{ code: "LEAVE_EXPIRED", level: "URGENT", text: "Hết hạn nghỉ." }, { code: "CONDUCT_WEAK", level: "ATTENTION", text: "Rèn luyện yếu." }],
    forecast: null, advisorName: "Cố vấn A", phone: "0000" }, {
    studentId: "b", studentCode: "SV02", fullName: "Sinh viên Hai", classId: null, classCode: null, level: "ATTENTION",
    signals: [{ code: "LEAVE_CHECK", level: "ATTENTION", text: "Chưa rõ hạn nghỉ." }], forecast: null, advisorName: null,
  }] as unknown as Array<StudentSignals & { advisorName: string | null }>;
  const table = signalExportTable({ label: "HK01 2026-2027", dataUpdatedAt: null }, rows);
  assert.deepEqual(table.columns.map(column => column.header), ["MSSV", "Họ và tên", "Lớp", "Cố vấn", "Mức", "Tín hiệu"]);
  assert.deepEqual(table.rows.map(row => table.columns.map(column => row[column.key])), [
    ["SV01", "Sinh viên Một", "K1", "Cố vấn A", "Khẩn", "Hết hạn nghỉ.\nRèn luyện yếu."],
    ["SV02", "Sinh viên Hai", "—", "Chưa phân công", "Cần chú ý", "Chưa rõ hạn nghỉ."],
  ]);
  assert.match(table.subtitle!, /^Học kỳ đang học HK01 2026-2027 · 2 sinh viên/);
  assert.equal(JSON.stringify(table).includes("0000"), false);
});
