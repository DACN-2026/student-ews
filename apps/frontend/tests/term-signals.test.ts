import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { forecastLines, SIGNAL_FILTERS, signalFreshness } from "../lib/term-signals";

test("signals always say how fresh the School data is", () => {
  assert.equal(signalFreshness(null), "Chưa cập nhật dữ liệu lần nào");
  assert.equal(signalFreshness("2026-11-26T03:05:00.000Z"), "Theo dữ liệu cập nhật lúc 10:05 26/11/2026");
});

test("the debt line is left out when the debt signal already says it", () => {
  const forecast = { registeredCredits: 17, failHalfFrom: 9, debtCredits: 18, debtOver24From: 7 };
  const debt = { code: "DEBT_NEAR_LIMIT", level: "NOTE" as const, text: "Đang nợ 18 tín chỉ; không đạt thêm 7 tín chỉ thì nợ trên 24" };
  assert.deepEqual(forecastLines(forecast, [debt]),
    ["Không đạt từ 9 tín chỉ trong kỳ này thì quá 50% khối lượng đăng ký (17 tín chỉ)."]);
  assert.equal(forecastLines(forecast, [{ ...debt, code: "UNDER_MIN" }]).length, 2);
});

test("the forecast reads as the two Article 18 lines", () => {
  assert.deepEqual(forecastLines({ registeredCredits: 17, failHalfFrom: 9, debtCredits: 18, debtOver24From: 7 }), [
    "Không đạt từ 9 tín chỉ trong kỳ này thì quá 50% khối lượng đăng ký (17 tín chỉ).",
    "Không đạt thêm 7 tín chỉ thì nợ trên 24 tín chỉ.",
  ]);
  assert.deepEqual(forecastLines({ registeredCredits: 0, failHalfFrom: null, debtCredits: null, debtOver24From: null }), []);
  assert.deepEqual(forecastLines(null), []);
});

test("kinds are named, and both screens show the signals", () => {
  assert.equal(SIGNAL_FILTERS.find(filter => filter.value === "CHAIN")?.label, "Chuỗi cảnh báo");
  assert.match(fs.readFileSync("components/warnings/WarningQueueTab.tsx", "utf8"), /SIGNAL_FILTERS\.map\(/);
  assert.match(fs.readFileSync("components/warnings/StudentWarningWorkspace.tsx", "utf8"), /<TermSection studentId=/);
});
