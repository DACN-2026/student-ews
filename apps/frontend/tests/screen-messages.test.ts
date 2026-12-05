import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { apiFetch, NETWORK_ERROR_MESSAGE } from "../lib/api-client";
import { useAuthStore } from "../stores/authStore";

const read = (file: string) => fs.readFileSync(file, "utf8");

function failingNetwork(context: { after(callback: () => void): void }, error: Error) {
  const original = globalThis.fetch;
  context.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => { throw error; };
}

test("a lost connection is explained in Vietnamese, a cancelled request stays cancelled", async context => {
  failingNetwork(context, new TypeError("Failed to fetch"));
  await assert.rejects(apiFetch("/api/v1/students"), { name: "TypeError", message: NETWORK_ERROR_MESSAGE });
  assert.match(NETWORK_ERROR_MESSAGE, /Không kết nối được máy chủ/);
  failingNetwork(context, new DOMException("cancelled", "AbortError"));
  await assert.rejects(apiFetch("/api/v1/students"), { name: "AbortError" });
});

test("signing in without a connection says so and leaves the form usable", async context => {
  failingNetwork(context, new TypeError("Failed to fetch"));
  await assert.rejects(useAuthStore.getState().login({ username: "someone", password: "irrelevant" }), { message: NETWORK_ERROR_MESSAGE });
  assert.equal(useAuthStore.getState().status, "anonymous");
});

test("an unknown address shows a Vietnamese page with a way back", () => {
  const page = read("app/not-found.tsx");
  assert.match(page, /Không tìm thấy trang/);
  assert.match(page, /href="\/dashboard"/);
});

test("screens use the menu's names, not field names", () => {
  assert.doesNotMatch(read("app/(dashboard)/dashboard/page.tsx"), /điểm lastScore/);
  assert.match(read("components/Breadcrumb.tsx"), /reports: "Cảnh báo học tập"/);
});

test("screens name the scope being viewed and offer no editing that does not exist", () => {
  const dashboard = read("app/(dashboard)/dashboard/page.tsx");
  const roles = read("lib/user-role.ts");
  const students = read("app/(dashboard)/students/page.tsx");
  assert.ok(dashboard.includes("Xếp loại theo GPA tích lũy mới nhất của từng sinh viên"));
  assert.ok(dashboard.includes("Các chỉ số là số liệu mô tả và có thể không đại diện cho cả phạm vi đang xem."));
  assert.ok(roles.includes("Theo dõi kết quả đào tạo, tiến độ và cảnh báo học vụ trong dữ liệu hiện có"));
  assert.ok(students.includes('"Hồ sơ Sinh viên";'));
  assert.ok(students.includes("Tra cứu hồ sơ sinh viên toàn Khoa"));
  assert.ok(students.includes("Tra cứu hồ sơ, lớp sinh viên và bảng điểm theo dữ liệu của Trường"));
  assert.doesNotMatch(dashboard + roles, /toàn khoa|toàn trường/i);
  assert.doesNotMatch(students, /cập nhật thông tin nhân thân|Quản trị Hồ sơ/);
});

test("support records and progress lists show the server's own reason when they fail", () => {
  const page = read("app/(dashboard)/reports/page.tsx");
  const tab = read("components/training-progress/StudentProgressLookupTab.tsx");
  assert.doesNotMatch(page, /!res\.ok\) throw new Error\(/);
  assert.equal(page.match(/await readApiJson<(InterventionListResponse|InterventionCaseDetail)>\(res\)/g)?.length, 3);
  assert.match(tab, /await readApiJson<DepartmentProgressOverviewResult>\(res\)/);
  assert.doesNotMatch(tab, /setOverviewError\("[^"]/);
});

test("each warning level filter says which cases it holds", () => {
  const page = read("app/(dashboard)/reports/page.tsx");
  assert.match(page, /HIGH_RISK_OR_VERIFY">Nguy cơ cao \(gồm cần xác minh\)<[\s\S]{0,80}HIGH_RISK">Nguy cơ cao đã xác định<[\s\S]{0,80}VERIFY_REQUIRED">Chỉ cần xác minh</);
  assert.equal(page.match(/VERIFY_REQUIRED">Chỉ cần xác minh</g)?.length, 2);
  assert.doesNotMatch(page, /Nguy cơ cao và cần xác minh|Cần xác minh \(Nguy cơ cao\)/);
});
