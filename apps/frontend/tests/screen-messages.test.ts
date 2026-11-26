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
