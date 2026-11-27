import assert from "node:assert/strict";
import fs from "node:fs";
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

test("the forecast card does not count students still waiting for grades as eligible", () => {
  assert.deepEqual(forecastCardView({ metrics: { graduationForecastRate: { status: "available", value: 73.0769, numerator: 76, denominator: 104, eligible: 5, pendingGrade: 71, scopeLabel: "Khóa tốt nghiệp" } } }),
    { value: "73.1%", caption: "5 đủ yêu cầu · 71 đang hoàn thiện / 104 SV · Khóa tốt nghiệp" });
});

test("one measure has one name wherever it appears", () => {
  const dashboard = fs.readFileSync("app/(dashboard)/dashboard/page.tsx", "utf8");
  const profile = fs.readFileSync("app/(dashboard)/students/[id]/page.tsx", "utf8");
  for (const page of [dashboard, profile]) {
    assert.doesNotMatch(page, /["'>]Đúng (hạn|tiến độ)["'<]|tốt nghiệp đúng hạn/);
    assert.match(page, /"Đáp ứng yêu cầu đến mốc"/);
  }
});

test("a term without a graduation run offers the latest one instead of borrowing its number", () => {
  const view = forecastCardView({ metrics: { graduationForecastRate: { status: "unavailable", value: null, reason: "Chưa có đợt" } },
    dataContext: { graduationForecast: { latest: anchor } } });
  assert.deepEqual(view, { value: "—", caption: "Chưa có đợt", anchor });
});
