import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { academicsTab, breadcrumbHref } from "../lib/page-links";
import { loadFailureMessage, loadRbacData } from "../lib/rbac-load";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("one failed request does not pass off its list as empty, and the rest still load", async () => {
  const result = await loadRbacData(async url => {
    if (url === "/api/v1/rbac/users") throw new TypeError("Failed to fetch");
    if (url === "/api/v1/rbac/roles") return new Response("{}", { status: 500 });
    if (url === "/api/v1/rbac/permissions") return new Response("not json");
    return new Response(JSON.stringify({ items: [{ id: url }] }));
  });
  assert.deepEqual(result.failed, ["users", "roles", "permissions"]);
  assert.deepEqual(Object.keys(result.data).sort(), ["advisors", "classes", "years"]);
  assert.deepEqual(result.data.classes, [{ id: "/api/v1/classes" }]);
  assert.equal(loadFailureMessage(["users", "roles"]), "Chưa tải được: tài khoản, vai trò. Số liệu trên trang có thể thiếu.");
  assert.equal(loadFailureMessage([]), "");
});

test("a plain list answer is accepted", async () => {
  const result = await loadRbacData(async () => new Response("[1]"));
  assert.deepEqual([result.failed, result.data.users], [[], [1]]);
});

test("the permissions page says when data is missing instead of calling every account ready", () => {
  const page = read("app/(dashboard)/rbac/page.tsx");
  assert.match(page, /loadRbacData<ApiData>\(apiFetch\)/);
  assert.match(page, /failed\.includes\("users"\)\s*\?\s*"Chưa tải được dữ liệu"/);
  assert.match(page, /role="alert"/);
});

test("the program breadcrumb leads to the program list, which exists", () => {
  assert.equal(breadcrumbHref("/academics/training-programs"), "/academics?tab=programs");
  assert.equal(breadcrumbHref("/students"), "/students");
  assert.equal(academicsTab("?tab=programs"), "programs");
  assert.equal(academicsTab("?tab=unknown"), null);
  assert.equal(academicsTab(""), null);
  assert.match(read("components/Breadcrumb.tsx"), /href=\{breadcrumbHref\(item\.href\)\}/);
  assert.match(read("app/(dashboard)/academics/page.tsx"), /academicsTab\(window\.location\.search\)/);
  assert.doesNotMatch(read("app/(dashboard)/academics/training-programs/[id]/page.tsx"), /router\.push\("\/academics"\)/);
});
