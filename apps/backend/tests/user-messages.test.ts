import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { requireAuth } from "../lib/auth/authorize";
import { apiErrorResponse, readJsonBody, ApiError } from "../lib/utils/api-error";
import { errorResponse } from "../lib/utils/api-response";

const vietnamese = /[^\x00-\x7F]/;
const messageOf = async (response: Response) => ((await response.json()) as { error: { message: string } }).error.message;

test("a server error reaches the screen in Vietnamese whatever the route wrote", async context => {
  const log = console.error;
  context.after(() => { console.error = log; });
  console.error = () => {};
  const generic = "Hệ thống gặp lỗi khi xử lý yêu cầu. Vui lòng thử lại.";
  assert.equal(await messageOf(apiErrorResponse(new Error("boom"), "Failed to list things")), generic);
  assert.equal(await messageOf(apiErrorResponse(new Error("boom"))), generic);
  assert.equal(await messageOf(errorResponse("Internal server error", "INTERNAL_ERROR", 500)), generic);
  assert.equal(await messageOf(apiErrorResponse(new Error("boom"), "Không thể xuất danh sách.")), "Không thể xuất danh sách.");
  assert.equal(await messageOf(errorResponse("kept as written", "SOMETHING", 400)), "kept as written");
});

test("shared request and sign-in failures read in Vietnamese", async () => {
  const post = (body: string) => new Request("http://localhost/api", { method: "POST", body });
  for (const attempt of [readJsonBody(post("{"), 1024), readJsonBody(post("123456"), 2)]) {
    await assert.rejects(attempt, (error: unknown) => error instanceof ApiError && vietnamese.test(error.message));
  }
  const denied = await requireAuth(new Request("http://localhost/api/v1/students"));
  assert.equal(denied.authorized, false);
  if (!denied.authorized) assert.match(await messageOf(denied.response), vietnamese);
});

test("requests turned away before reaching a route are explained in Vietnamese", async () => {
  const turnedAway = [
    { url: "/api/v1/students", init: {}, status: 401, code: "UNAUTHORIZED", message: /Phiên đăng nhập không hợp lệ/ },
    { url: "/api/v1/auth/login", init: { method: "POST", headers: { origin: "http://nowhere.invalid" } }, status: 403, code: "INVALID_ORIGIN", message: /địa chỉ không được phép/ },
    { url: "/api/v1/rbac/users/khong-phai-ma", init: {}, status: 400, code: "INVALID_ID", message: /Mã định danh không hợp lệ/ },
  ];
  for (const attempt of turnedAway) {
    const response = await proxy(new NextRequest(`http://localhost${attempt.url}`, attempt.init));
    const body = (await response.json()) as { error: { code: string; message: string } };
    assert.deepEqual([response.status, body.error.code], [attempt.status, attempt.code]);
    assert.match(body.error.message, attempt.message);
  }
});

test("sign-in, support and permission screens receive no English message", () => {
  const routes = (folder: string) => (fs.readdirSync(folder, { recursive: true }) as string[])
    .filter(name => name.endsWith("route.ts")).map(name => path.join(folder, name));
  const files = [...routes("app/api/v1/auth"), ...routes("app/api/v1/rbac"), ...routes("app/api/v1/academic-warnings/interventions"),
    "lib/auth/authorize.ts", "lib/auth/data-scope.ts", "lib/utils/api-error.ts", "lib/services/rbac.ts",
    "lib/services/intervention-cases.ts", "lib/services/warning-actions.ts"];
  const english: string[] = [];
  for (const file of files) {
    for (const match of fs.readFileSync(file, "utf8").matchAll(/(?:errorResponse|new ApiError|new Error)\(\s*(["`])((?:(?!\1).)*)\1/g)) {
      if (!vietnamese.test(match[2])) english.push(`${file}: ${match[2]}`);
    }
  }
  assert.deepEqual(english, []);
});
