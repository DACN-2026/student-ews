import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// The data of the Đào tạo page comes from the School's data API: the page shows it and does not change it.
const page = fs.readFileSync("app/(dashboard)/academics/page.tsx", "utf8");

test("the training page sends no write request and offers no action on a term or a plan", () => {
  assert.equal(page.match(/method: "(POST|PUT|PATCH|DELETE)"/g), null);
  assert.doesNotMatch(page, /finalize-grades|termWarningAction|Tính lại cảnh báo|PlanEditor|Tạo kế hoạch|Khóa kế hoạch|Kích hoạt|Lưu trữ kế hoạch|Quản trị/);
});
