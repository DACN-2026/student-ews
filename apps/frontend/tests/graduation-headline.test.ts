import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { forecastHeadline } from "../lib/graduation-headline";

const final = { actionCount: 0, isOngoing: false, remainingCredits: 18 };

test("only a saved eligible result says the programme is met", () => {
  assert.deepEqual(forecastHeadline({ ...final, finalStatus: "EXPECTED_ELIGIBLE", remainingCredits: 0 }),
    { text: "Đạt yêu cầu chương trình", tone: "ok" });
});

test("a final-year student with credits to come is not told the programme is met", () => {
  assert.deepEqual(forecastHeadline({ ...final, finalStatus: "PENDING_GRADE" }),
    { text: "Đang hoàn thiện, chờ điểm · còn thiếu 18 tín chỉ", tone: "pending" });
  assert.equal(forecastHeadline({ ...final, finalStatus: "NOT_ELIGIBLE", remainingCredits: null }).text, "Còn thiếu");
  assert.equal(forecastHeadline({ ...final, finalStatus: "PENDING_REQUIREMENT", remainingCredits: 0 }).text, "Chờ bổ sung điều kiện");
});

test("an unknown or absent status asks for a check", () => {
  for (const finalStatus of [undefined, null, "SOMETHING_NEW"]) {
    assert.equal(forecastHeadline({ ...final, finalStatus, remainingCredits: 0 }).text, "Cần kiểm tra điều kiện");
  }
});

test("open actions and ongoing students keep their wording", () => {
  assert.deepEqual(forecastHeadline({ ...final, actionCount: 3, finalStatus: "PENDING_GRADE" }),
    { text: "Có 3 yêu cầu cần xử lý", tone: "action" });
  assert.deepEqual(forecastHeadline({ ...final, isOngoing: true }),
    { text: "Không có yêu cầu tồn đọng từ kỳ trước", tone: "ok" });
});

test("the detail screen uses the shared headline", () => {
  const detail = fs.readFileSync("components/graduation/ForecastDetail.tsx", "utf8");
  assert.match(detail, /forecastHeadline\(/);
  assert.doesNotMatch(detail, /Đạt yêu cầu chương trình/);
});
