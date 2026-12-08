import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { certificateText, standingCards } from "../lib/student-standing-view";

const certificate = (state: string, remainingParts = 0, totalParts = 4) => ({ state, remainingParts, totalParts }) as Parameters<typeof certificateText>[0];

test("a certificate line says passed, recognised, waiting, how much is short, or that there is no data", () => {
  assert.equal(certificateText(certificate("PASSED")), "Đã đạt");
  assert.equal(certificateText(certificate("RECOGNIZED")), "Đã đạt (công nhận hoặc miễn)");
  assert.equal(certificateText(certificate("PENDING", 1)), "Đang chờ điểm");
  assert.equal(certificateText(certificate("NOT_PASSED", 3)), "Còn thiếu 3/4 học phần");
  assert.equal(certificateText(certificate("NOT_AVAILABLE", 4)), "Chưa có dữ liệu");
});

const standing = { cumulativeGpa4: 2.5, gpaTerm: { termCode: "HK02", academicYear: "2025-2026" }, physical: certificate("PASSED", 0, 3), defense: certificate("PENDING", 1) };

test("the whole-programme cards give credits against the requirement, the GPA with its term, and both certificates", () => {
  assert.deepEqual(standingCards({ completedCredits: 120, requiredCredits: 150 }, standing).map(card => [card.label, card.value, card.note]), [
    ["Tín chỉ đã đạt", "120 / 150 TC", null],
    ["GPA tích lũy (hệ 4)", "2,50", "Theo tổng kết HK02 2025-2026"],
    ["Giáo dục thể chất", "Đã đạt", null],
    ["Giáo dục quốc phòng", "Đang chờ điểm", null],
  ]);
});

test("without a programme total or a GPA nothing is invented", () => {
  const cards = standingCards({ completedCredits: 12, requiredCredits: null }, { ...standing, cumulativeGpa4: null, gpaTerm: null });
  assert.deepEqual([cards[0].value, cards[0].note], ["12 TC", "CTĐT chưa ghi tổng tín chỉ yêu cầu"]);
  assert.deepEqual([cards[1].value, cards[1].note], ["Chưa xác định", null]);
});

test("the progress detail shows the whole-programme cards, and no expected rank", () => {
  const source = fs.readFileSync("components/training-progress/StudentProgressDetail.tsx", "utf8");
  assert.match(source, /standingCards\(/);
  assert.doesNotMatch(source, /Hạng dự kiến/);
});
