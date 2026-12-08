import assert from "node:assert/strict";
import test from "node:test";
import { ACADEMIC_BANDS, academicBandColor, warningRows } from "../lib/dashboard-charts";

test("the warning chart draws every class", () => {
  const rows = ["46A", "46B", "47A", "47B", "47C", "48A", "48B", "49A", "49B", "49C"].map(classId => ({ classId, red: 1, yellow: 1 }));
  assert.deepEqual(warningRows(rows).map(row => row.key), rows.map(row => row.classId));
  assert.deepEqual(warningRows([]), []);
});

test("academic bands follow Điều 15.6 and each has its own colour", () => {
  assert.deepEqual(ACADEMIC_BANDS.map(band => band.name), ["Xuất sắc", "Giỏi", "Khá", "Trung bình", "Yếu", "Kém"]);
  assert.equal(new Set(ACADEMIC_BANDS.map(band => band.color)).size, 6);
  // The colour belongs to the band, not to its position in the data.
  assert.equal(academicBandColor("Kém"), ACADEMIC_BANDS[5].color);
  assert.equal(academicBandColor("Yếu"), ACADEMIC_BANDS[4].color);
});
