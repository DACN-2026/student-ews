import assert from "node:assert/strict";
import test from "node:test";
import { orderByOwed, owedCredits } from "../lib/services/progress-owed-order";

const item = (studentId: string, missingRequiredCredits: number, electiveCreditDeficit: number, progressStatus: "ON_TRACK" | "BEHIND" | "UNKNOWN" = "BEHIND") =>
  ({ studentId, missingRequiredCredits, electiveCreditDeficit, progressStatus });

test("owed credits are the required credits plus the elective credits still short", () => {
  assert.equal(owedCredits(item("A", 10, 6)), 16);
  assert.equal(owedCredits(item("A", 0, 0, "ON_TRACK")), 0);
});

test("the student owing the most comes first; ties and the rest keep student-code order", () => {
  const ordered = orderByOwed([
    item("0003", 0, 0, "ON_TRACK"),
    item("0002", 4, 0),
    item("0005", 10, 6),
    item("0001", 4, 0),
    item("0004", 0, 0, "UNKNOWN"),
  ]);
  assert.deepEqual(ordered.map(row => row.studentId), ["0005", "0001", "0002", "0003", "0004"]);
});

test("ordering never changes the list it is given", () => {
  const input = [item("B", 1, 0), item("A", 5, 0)];
  orderByOwed(input);
  assert.deepEqual(input.map(row => row.studentId), ["B", "A"]);
});
