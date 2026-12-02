import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { dueElectiveShortfalls, electiveBlockLabel, surplusInOtherBlocks } from "../lib/elective-shortfall";

const group = (code: string, requiredCredits: number, passedCredits: number, dueShortfallCredits: number, dueSemesterNo: number) =>
  ({ code, requiredCredits, passedCredits, extraCredits: Math.max(0, passedCredits - requiredCredits), dueShortfallCredits, dueSemesterNo });

// Made-up figures: one block short while the others are over their minimum.
const groups = [group("A6:9", 9, 6, 3, 3), group("A7:6", 6, 15, 0, 4), group("B2:25", 25, 28, 0, 8), group("B3:6", 6, 9, 0, 6)];

test("a block that is short once due is named with its minimum, what was passed and the semester it fell due", () => {
  assert.deepEqual(dueElectiveShortfalls(groups), [
    { label: "A6 · Toán học, Tin học, KH Tự nhiên", requiredCredits: 9, passedCredits: 6, shortCredits: 3, dueSemesterNo: 3 },
  ]);
});

test("a block that is not due yet, or is met, is not listed", () => {
  assert.deepEqual(dueElectiveShortfalls([group("B2:25", 25, 10, 0, 8)]), []);
  assert.deepEqual(dueElectiveShortfalls([]), []);
  assert.deepEqual(dueElectiveShortfalls(undefined), []);
});

test("credits over the minimum in other blocks are counted, because they do not make up for a short block", () => {
  assert.equal(surplusInOtherBlocks(groups), 15);
  assert.equal(surplusInOtherBlocks([group("A6:9", 9, 6, 3, 3)]), 0);
  assert.equal(surplusInOtherBlocks(undefined), 0);
});

test("block names follow the curriculum table; an unknown block shows its code only", () => {
  assert.equal(electiveBlockLabel("A7:6"), "A7 · Khoa học xã hội và Nhân văn");
  assert.equal(electiveBlockLabel("B2:25"), "B2 · Kiến thức chuyên ngành");
  assert.equal(electiveBlockLabel("B3:6"), "B3 · Kiến thức bổ trợ");
  assert.equal(electiveBlockLabel("CHUNG"), "CHUNG");
});

test("the detail says why a student is behind with every required course passed", () => {
  const detail = fs.readFileSync("components/training-progress/StudentProgressDetail.tsx", "utf8");
  assert.match(detail, /dueElectiveShortfalls\(/);
  assert.match(detail, /surplusInOtherBlocks\(/);
  assert.match(detail, /không bù cho khối/);
});
