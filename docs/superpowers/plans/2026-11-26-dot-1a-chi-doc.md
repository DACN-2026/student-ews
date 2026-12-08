# Đợt 1a — Dữ liệu của Trường chỉ đọc (E04): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Không còn đường nào trên giao diện hay API để người dùng thêm, sửa, xoá, nhập dữ liệu của Trường.

**Architecture:** Xoá các phương thức ghi trong tệp route (đường còn `GET` trả 405, đường chỉ có ghi trả 404), bỏ quyền tương ứng bằng một migration dữ liệu, rồi gỡ nút, biểu mẫu và hộp thoại ở giao diện. Test quét danh mục API và mã giao diện để giữ trạng thái đó.

**Tech Stack:** Next.js 16.3.4, React 19, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** `docs/superpowers/specs/2026-11-26-dong-thoi-gian-hoc-vu-design.md` (mục 6; mục 10 câu 4 đã chốt ngày 26/11: trang Đào tạo chỉ đọc). Lỗi: `docs/reports/KET_QUA_KIEM_THU_2026-11-26.md` mục E04.

## Global Constraints

- **Giữ nguyên** phần của hệ thống: tài khoản, phân quyền, phân công cố vấn, ngưỡng cảnh báo, hỗ trợ sinh viên, chạy đợt đánh giá, xét tốt nghiệp, kế hoạch đào tạo (`/training-progress/*`), xác minh quyết định, chốt điểm học kỳ.
- Mọi phương thức khác `GET` trên đường dữ liệu của Trường yêu cầu `academic_term.manage` (mặc định từ chối).
- Quyền bị bỏ, đúng 14 mã: `student.create`, `student.update`, `student.delete`, `student.import`, `grade.import`, `decision.create`, `decision.update`, `decision.delete`, `decision.import`, `fee_policy.create`, `fee_policy.update`, `fee_policy.delete`, `fee_policy.import`, `class.manage`.
- `academic_term.manage` đổi tên hiển thị thành "Chốt điểm học kỳ".
- Giữ các hàm ghi trong `lib/services/` (không còn đường gọi từ ngoài); không xoá trong đợt này.
- Không chạy lệnh ghi vào CSDL `cntt-portal`; migration chỉ chạy trên bản sao kiểm thử.
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js.
- Làm trên nhánh `claude/system-testing-plan-2c403d`. Không push.
- Commit đứng tên Cookie, không thêm dòng `Co-Authored-By` hay "Generated with":
  `GIT_COMMITTER_NAME=Cookie1109 GIT_COMMITTER_EMAIL=2312708@dlu.edu.vn git commit --author="Cookie1109 <2312708@dlu.edu.vn>" -m "<thông điệp>"`
- Test backend (trong `apps/backend`): `node scripts/run-tests.cjs <tệp...>`; tệp mới phải thêm vào danh sách trong đó. Test frontend (trong `apps/frontend`): `node --require ../../scripts/node-platform-shim.cjs --import tsx --test tests/<tệp>`.

## Review Focus

1. Trang cũ còn mở gọi API ghi đã bỏ → 405 hoặc 404, dữ liệu không đổi (Task 1, 4).
2. Vai trò đang được gán một quyền bị bỏ → migration gỡ sạch, trang Phân quyền vẫn mở và lưu được (Task 2, 4).
3. Quản trị vẫn chốt được điểm học kỳ và đợt cảnh báo vẫn chạy từ đó (Task 1).
4. Tạo, khoá, kích hoạt, lưu trữ kế hoạch đào tạo ở trang Đào tạo vẫn hoạt động (Task 3, 4).
5. Tìm kiếm, lọc, xuất tệp ở danh sách và hồ sơ sinh viên vẫn như cũ (Task 3, 4).

---

### Task 1: Bỏ 48 đường ghi dữ liệu của Trường

**Files:**
- Modify (xoá phương thức ghi, giữ `GET`), trong `apps/backend/app/api/v1/`: `students/route.ts`, `students/[id]/route.ts`, `students/[id]/decisions/route.ts`, `students/[id]/decisions/[decisionId]/route.ts`, `students/[id]/fee-policies/route.ts`, `students/[id]/fee-policies/[feePolicyId]/route.ts`, `decision-types/route.ts`, `fee-policy-types/route.ts`, `classes/route.ts`, `classes/[id]/route.ts`, `cohorts/route.ts`, `cohorts/[id]/route.ts`, `courses/route.ts`, `courses/[id]/route.ts`, `academic-years/route.ts`, `academic-years/[id]/route.ts`, `academic-years/[id]/terms/route.ts`, `academic-years/[id]/terms/[termId]/route.ts`, `training-programs/route.ts`, `training-programs/[id]/route.ts`, `training-programs/[id]/courses/route.ts`
- Delete: `students/import/route.ts`, `grades/import/route.ts`, `decisions/import/route.ts`, `decision-types/import/route.ts`, `decision-types/[id]/route.ts`, `fee-policies/import/route.ts`, `fee-policy-types/[id]/route.ts`, `classes/import/route.ts`, `classes/[id]/cohort/route.ts`, `training-programs/import/route.ts`, `training-programs/[id]/courses/[courseId]/route.ts`, `training-programs/[id]/status/route.ts`
- Giữ: `academic-years/[id]/terms/[termId]/finalize-grades/route.ts`
- Modify: `apps/backend/tests/fixtures/api-operations.json`, `apps/backend/tests/system-integrity.test.ts` (~l.8–52)
- Test: `apps/backend/tests/school-data-read-only.test.ts`

**Interfaces — Produces:** danh mục API chỉ còn một đường ghi trên dữ liệu Trường: `POST /academic-years/{param}/terms/{param}/finalize-grades`.

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const SCHOOL = /^[A-Z]+ \/(students|grades|decisions|decision-types|fee-policies|fee-policy-types|classes|cohorts|courses|academic-years|training-programs)(\/|$)/;
const operations: string[] = JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/fixtures/api-operations.json"), "utf8"));

test("school data has no write operation except finalizing a term's grades", () => {
  assert.deepEqual(operations.filter(item => SCHOOL.test(item) && !item.startsWith("GET ")),
    ["POST /academic-years/{param}/terms/{param}/finalize-grades"]);
});
```

- [ ] **Step 2:** Chạy `node scripts/run-tests.cjs tests/school-data-read-only.test.ts`. Mong đợi: FAIL, liệt kê 49 đường ghi.
- [ ] **Step 3:** Xoá phương thức và tệp như trên, bỏ import thừa; xoá 48 dòng tương ứng trong fixture.
- [ ] **Step 4:** Test phân quyền ở `system-integrity.test.ts` (~l.30–51) đang dùng `POST /courses` để kiểm quyền cấp mới và token cũ. Đổi sang `finalize-grades`: giả lập `AcademicWarningAutomationService.finalizeGradesAndRun`, giữ nguyên hai khẳng định (token cũ bị 403 và không gọi hàm; quyền `academic_term.manage` mới cấp được chấp nhận, trả 200), phần `GET /courses` giữ nguyên.
- [ ] **Step 5:** Chạy `npm test` (0 fail) và `npm run typecheck` (0 lỗi) trong `apps/backend`. Test cũ nào gọi route vừa xoá thì xoá đúng ca đó và ghi lại trong báo cáo thực hiện.
- [ ] **Step 6:** Commit `Sua E04: bo API ghi du lieu cua Truong`.

---

### Task 2: Bỏ 14 quyền ghi

**Files:**
- Create: `apps/backend/prisma/migrations/20261126000000_read_only_school_data/migration.sql`
- Modify: `apps/backend/lib/auth/api-permissions.ts`, `apps/backend/prisma/seed.ts` (~l.17–60, ~l.95–125)
- Test: `apps/backend/tests/school-data-read-only.test.ts`

**Interfaces — Produces:** `requiredPermission(pathname, method)`: trên 11 nhóm đường của Task 1, `GET` giữ quyền đọc hoặc xuất như cũ (lớp, khóa: `["student.read","progress.read"]`), mọi phương thức khác trả `"academic_term.manage"`.

- [ ] **Step 1: Thêm test**

```ts
import { requiredPermission } from "../lib/auth/api-permissions";

const REMOVED = ["student.create", "student.update", "student.delete", "student.import", "grade.import",
  "decision.create", "decision.update", "decision.delete", "decision.import",
  "fee_policy.create", "fee_policy.update", "fee_policy.delete", "fee_policy.import", "class.manage"];
const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

test("write permissions for school data no longer exist", () => {
  for (const file of ["prisma/seed.ts", "lib/auth/api-permissions.ts"]) {
    for (const code of REMOVED) assert.ok(!read(file).includes(`"${code}"`), `${file} still names ${code}`);
  }
  const migration = read("prisma/migrations/20261126000000_read_only_school_data/migration.sql");
  for (const code of REMOVED) assert.ok(migration.includes(`'${code}'`), `migration keeps ${code}`);
});

test("any write on school data is denied by default", () => {
  for (const route of ["/api/v1/students", "/api/v1/students/x/decisions", "/api/v1/students/x/fee-policies",
    "/api/v1/grades/import", "/api/v1/classes", "/api/v1/courses/x"]) assert.equal(requiredPermission(route, "POST"), "academic_term.manage", route);
  assert.equal(requiredPermission("/api/v1/students", "GET"), "student.read");
  assert.equal(requiredPermission("/api/v1/students/x/decisions", "GET"), "decision.read");
  assert.deepEqual(requiredPermission("/api/v1/classes", "GET"), ["student.read", "progress.read"]);
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: 2 test mới FAIL.
- [ ] **Step 3:** Sửa `api-permissions.ts` và `seed.ts`. Migration: xoá `role_permissions` theo `permissions.code` trong 14 mã, xoá 14 dòng `permissions`, rồi `UPDATE permissions SET name = 'Chốt điểm học kỳ' WHERE code = 'academic_term.manage';`.
- [ ] **Step 4:** Kiểm các kịch bản tham chiếu mã cũ: `grep -rnE "student\.(create|update|delete|import)|class\.manage|fee_policy\.(create|import)" scripts`; sửa chỗ tra cứu quyền theo mã trong CSDL, chỗ chỉ là chuỗi mô tả thì giữ.
- [ ] **Step 5:** `npm test`, `npm run typecheck` PASS. Commit `Bo quyen ghi du lieu cua Truong`.

---

### Task 3: Giao diện chỉ đọc

**Files:**
- Modify trong `apps/frontend`: `app/(dashboard)/students/page.tsx` (thêm, nhập JSON, sửa, xoá ~l.200–370 và hộp thoại tương ứng), `app/(dashboard)/students/[id]/page.tsx` (gán chính sách học phí ~l.1080–1160), `app/(dashboard)/academics/page.tsx` (tạo, xoá năm học, học kỳ, học phần, khóa, lớp ~l.160–330), `app/(dashboard)/academics/training-programs/[id]/page.tsx` (thêm, sửa, xoá học phần: ngăn kéo, hộp xác nhận, nút hàng), `app/(dashboard)/rbac/page.tsx`, `stores/authStore.ts`, `components/Sidebar.tsx` (bỏ 14 mã quyền)
- Test: `apps/frontend/tests/school-data-read-only.test.ts`

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const SYSTEM_WRITES = [/^\/api\/v1\/(auth|rbac|academic-warnings|graduation-evaluations|training-progress)\b/, /\/finalize-grades$/];
const REMOVED = /"(student\.(create|update|delete|import)|grade\.import|decision\.(create|update|delete|import)|fee_policy\.(create|update|delete|import)|class\.manage)"/;
function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sources(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}
const files = ["app", "components", "lib", "stores"].flatMap(sources);

test("the interface sends no write request for school data", () => {
  const offenders: string[] = [];
  for (const file of files) {
    for (const match of fs.readFileSync(file, "utf8").matchAll(/\b(?:apiFetch|fetch)\(\s*([`"'])(.*?)\1\s*,\s*\{[^{}]*?method:\s*["'](POST|PUT|PATCH|DELETE)["']/gs)) {
      const url = match[2].split("?")[0];
      if (!SYSTEM_WRITES.some(allowed => allowed.test(url))) offenders.push(`${file} ${match[3]} ${url}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("no screen asks for a removed write permission", () => {
  assert.deepEqual(files.filter(file => REMOVED.test(fs.readFileSync(file, "utf8"))), []);
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: cả hai FAIL, liệt kê các trang ở trên.
- [ ] **Step 3:** Gỡ nút, biểu mẫu, hộp thoại, trạng thái và hàm chỉ phục vụ việc ghi. Giữ: tìm kiếm, lọc, xuất tệp, "Xác nhận chốt điểm", toàn bộ kế hoạch đào tạo. Ở đầu bốn trang trên thêm dòng: "Dữ liệu lấy từ hệ thống của Trường, chỉ xem."
- [ ] **Step 4:** `npm test` (0 fail), `npm run typecheck`, `npm run lint` (0 lỗi; không tăng số cảnh báo so với 14).
- [ ] **Step 5:** Commit `Sua E04: giao dien chi doc du lieu cua Truong`.

---

### Task 4: Kiểm trên bản sao dữ liệu và ghi kết quả

**Files:** Modify `docs/reports/KET_QUA_KIEM_THU_2026-11-26.md` (thêm mục "Kiểm lại sau đợt 1a").

- [ ] **Step 1:** Chép tệp đã đổi sang `.codex-qa/qa-20261126/runtime/` (xoá cả tệp đã xoá), chạy `prisma migrate deploy` lên bản sao `real`, build webpack hai ứng dụng.
- [ ] **Step 2:** Trước và sau khi gọi thử, đếm dòng `students`, `student_decisions`, `courses`, `academic_terms`. Gọi bằng tài khoản quản trị thử: `POST /students`, `DELETE /students/{id}`, `POST /students/import`, `POST /courses`, `PATCH /academic-years/{id}`. Mong đợi: 404 hoặc 405, số dòng không đổi; 14 mã quyền không còn trong `permissions`.
- [ ] **Step 3:** Giao diện: bốn trang ở Task 3 không còn nút ghi; tạo và khoá một kế hoạch đào tạo trên bản sao chạy được; trang Phân quyền lưu được quyền của một vai trò; xuất danh sách sinh viên chạy được. Lưu ảnh `docs/reports/evidence-qa-20261126/dot1a-*.jpg`.
- [ ] **Step 4:** Dừng máy chủ và CSDL, ghi kết quả, kèm việc người vận hành cần làm trên CSDL thật: `npm run db:deploy` rồi build lại và khởi động lại hai ứng dụng.
- [ ] **Step 5:** Commit `Ghi ket qua kiem lai dot 1a`.
