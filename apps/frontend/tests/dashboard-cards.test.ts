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
});

const forecast = (extra: object) => forecastCardView({ metrics: { graduationForecastRate:
  { status: "available", value: 73, eligible: 0, pendingGrade: 76, incomplete: 28, conditional: 0, cannotDetermine: 0, ...extra } } });

test("the forecast card leads with the students who meet every requirement", () => {
  assert.deepEqual(forecast({}), { value: "0", unit: "đủ yêu cầu", caption: "76 chỉ chờ điểm · 28 còn thiếu" });
  assert.equal(forecast({ conditional: 2, cannotDetermine: 1 }).caption, "76 chỉ chờ điểm · 28 còn thiếu · 2 chờ bổ sung · 1 cần kiểm tra");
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
