import assert from "node:assert/strict";
import test from "node:test";
import { academicExplanation } from "../lib/academic-explanation";

test("a saved early-warning band reads as Vietnamese with two decimals", () => {
  assert.equal(
    academicExplanation("GPA tích lũy nằm trong khoảng cảnh báo sớm [1.4, 1.5999999999999999); đây là advisory, không phải ngưỡng QĐ600."),
    "GPA tích lũy nằm trong khoảng cảnh báo sớm (từ 1,40 đến dưới 1,60). Đây là mức theo dõi của hệ thống, không phải ngưỡng QĐ600.");
  assert.equal(academicExplanation("GPA tích lũy nằm ngoài khoảng cảnh báo sớm advisory."), "GPA tích lũy nằm ngoài khoảng cảnh báo sớm.");
  assert.equal(academicExplanation("Advisory near-threshold không thể đánh giá khi rule GPA tích lũy nền chưa được đánh giá."),
    "Chưa xét được mức tiệm cận vì chưa đối chiếu được GPA tích lũy.");
});

test("saved GPA sentences use a decimal comma", () => {
  const cases: Array<[string, string]> = [
    ["GPA tích lũy 0 thấp hơn ngưỡng 1.2 của năm học đã phân loại.", "GPA tích lũy 0,00 thấp hơn ngưỡng 1,20 của năm học đã phân loại."],
    ["GPA học kỳ 2.5 không thấp hơn ngưỡng 0.8.", "GPA học kỳ 2,50 không thấp hơn ngưỡng 0,80."],
    ["GPA học kỳ 0.11 được so với ngưỡng theo dõi nội bộ 2.", "GPA học kỳ 0,11 được so với ngưỡng theo dõi nội bộ 2,00."],
    ["GPA học kỳ giảm từ 1.5 xuống 0.11 so với kỳ chính liền trước.", "GPA học kỳ giảm từ 1,50 xuống 0,11 so với kỳ chính liền trước."],
    ["Tham khảo GPA tích lũy 2.45, 30 tín chỉ từ HK1 (2024-2025).", "Tham khảo GPA tích lũy 2,45, 30 tín chỉ từ HK1 (2024-2025)."],
  ];
  for (const [saved, shown] of cases) assert.equal(academicExplanation(saved), shown);
});

test("a saved failed-credit ratio reads as a percentage", () => {
  assert.equal(academicExplanation("Tỷ lệ tín chỉ không đạt 0.6666666666666666 lớn hơn ngưỡng 0.5."),
    "Tỷ lệ tín chỉ không đạt 66,7% lớn hơn ngưỡng 50%.");
  assert.equal(academicExplanation("Tỷ lệ tín chỉ không đạt 0 không lớn hơn ngưỡng 0.5."),
    "Tỷ lệ tín chỉ không đạt 0% không lớn hơn ngưỡng 50%.");
});

test("numbers that are not GPA or ratios are left as written", () => {
  const text = "Mức nguy cơ cao: từ 12 tín chỉ; xem Điều 18.2 của QĐ600.";
  assert.equal(academicExplanation(text), text);
});
