import assert from "node:assert/strict";
import test from "node:test";
import { forecastCardView, warningCardView } from "../lib/dashboard-cards";

const anchor = { academicYear: "2024-2025", termCode: "HK02", label: "HK02 2024-2025", academicTermId: "t" };

test("unassessed and summer periods show a reason, not zero", () => {
  assert.deepEqual(warningCardView({ metrics: { warningStudents: { status: "unavailable", value: null, reason: "Chưa đánh giá" } } }),
    { value: "—", caption: "Chưa đánh giá" });
  const summer = warningCardView({ metrics: { warningStudents: { status: "unavailable", value: null, reason: "Xét theo kỳ chính HK02 2024-2025" } }, summerContext: { anchor } });
  assert.equal(summer.anchor?.termCode, "HK02");
  assert.deepEqual(forecastCardView({ metrics: { graduationForecastRate: { status: "unavailable", value: null, reason: "Chưa có đợt" } } }),
    { value: "—", caption: "Chưa có đợt" });
  assert.equal(warningCardView(null).value, "—");
});

test("evaluated periods keep their numbers and say how many are missing", () => {
  assert.deepEqual(warningCardView({ metrics: { warningStudents: { status: "available", value: 5, unassessed: 22 } }, counts: { red: 2, yellow: 3 } }),
    { value: "5", caption: "2 Đỏ · 3 Vàng · 22 chưa đánh giá" });
  assert.deepEqual(forecastCardView({ metrics: { graduationForecastRate: { status: "available", value: 73.0769, numerator: 76, denominator: 104, scopeLabel: "Khóa tốt nghiệp" } } }),
    { value: "73.1%", caption: "76/104 SV · Khóa tốt nghiệp" });
});
