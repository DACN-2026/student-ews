import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { academicExplanation } from "../lib/academic-explanation";
import { loadIssueSummary } from "../lib/api-data";
import { classFilterOptions } from "../lib/class-filter-options";
import { formatDate, localDateStamp } from "../lib/dates";
import { runOnScreen } from "../lib/graduation-run-view";
import { advisorPageTitle, dashboardHeading, isAdvisorWithoutClass, roleLabel } from "../lib/user-role";
import { setApiCacheScope } from "../lib/api-client";
import { useAuthStore } from "../stores/authStore";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("a graduation run is shown only while it belongs to the group on screen", () => {
  const run = { id: "k46" };
  assert.equal(runOnScreen(run, [{ id: "k45" }, run]), run);
  assert.equal(runOnScreen(run, [{ id: "k45" }]), null);
  assert.equal(runOnScreen(run, []), null);
  assert.equal(runOnScreen(null, [run]), null);
  assert.match(read("app/(dashboard)/graduation-forecast/page.tsx"), /\{shownRun && \(/);
});

test("each role is greeted by its own name, and nobody is called administrator while loading", () => {
  assert.equal(dashboardHeading({ role: "SYSTEM_ADMIN" }).title, "Dashboard Quản trị Hệ thống");
  assert.equal(dashboardHeading({ role: "FACULTY_BOARD" }).title, "Dashboard Ban chủ nhiệm Khoa");
  assert.equal(dashboardHeading({ role: "CLASS_ADVISOR", className: "CTK46" }).title, "Dashboard Lớp CTK46");
  assert.equal(dashboardHeading({ role: "CLASS_ADVISOR" }).title, "Dashboard lớp phụ trách");
  assert.equal(dashboardHeading({ role: "STUDENT_AFFAIRS_ASSISTANT" }).title, "Dashboard Công tác sinh viên");
  assert.equal(dashboardHeading({ role: "OTHER" }).title, "Dashboard");
  assert.equal(dashboardHeading(null).title, "Dashboard");
  assert.equal(roleLabel("STUDENT_AFFAIRS_ASSISTANT"), "Trợ lý CTSV");
  assert.equal(roleLabel("OTHER"), "Người dùng");
  assert.equal(roleLabel(undefined), "");
  assert.doesNotMatch(read("components/Header.tsx"), /Quản trị viên|"Quản trị hệ thống"/);
  assert.doesNotMatch(read("components/Sidebar.tsx"), /\|\| "SYSTEM_ADMIN"|\|\| roleLabels\.SYSTEM_ADMIN/);
});

test("a role the screen does not know is not passed off as faculty staff", context => {
  context.after(() => setApiCacheScope(""));
  const signIn = (role: string) => {
    useAuthStore.getState().initializeSession({ user: { id: "u", username: "u", fullName: "U" }, actor: { grants: [{ role, scope: "faculty", permission: "student.read" }] } });
    return useAuthStore.getState().user?.role;
  };
  assert.equal(signIn("view_only"), "OTHER");
  assert.equal(signIn("faculty_staff"), "FACULTY_STAFF");
  assert.equal(signIn("ctsv_staff"), "STUDENT_AFFAIRS_ASSISTANT");
});

test("an advisor without a class gets a whole title and an explanation", () => {
  assert.equal(advisorPageTitle("Cảnh báo học tập", "CTK46"), "Cảnh báo học tập • Lớp CTK46");
  assert.equal(advisorPageTitle("Cảnh báo học tập", ""), "Cảnh báo học tập");
  assert.equal(advisorPageTitle("Cảnh báo học tập", null), "Cảnh báo học tập");
  assert.equal(isAdvisorWithoutClass({ role: "CLASS_ADVISOR" }), true);
  assert.equal(isAdvisorWithoutClass({ role: "CLASS_ADVISOR", className: "CTK46" }), false);
  assert.equal(isAdvisorWithoutClass({ role: "SYSTEM_ADMIN" }), false);
  assert.equal(isAdvisorWithoutClass(null), false);
  assert.match(read("components/DashboardShell.tsx"), /isAdvisorWithoutClass\(/);
  assert.match(read("components/Header.tsx"), /"Chưa được phân lớp"/);
  for (const page of ["graduation-forecast", "reports", "students", "training-progress"]) {
    const source = read(`app/(dashboard)/${page}/page.tsx`);
    assert.match(source, /advisorPageTitle\(/, page);
    assert.doesNotMatch(source, /• Lớp \$\{user\?\.className \|\| ""\}/, page);
  }
});

test("birth dates read the Vietnamese way and file names carry today's local date", () => {
  assert.equal(formatDate("2003-01-05T00:00:00.000Z"), "5/1/2003");
  assert.equal(formatDate(""), "Chưa cập nhật");
  assert.equal(formatDate("không rõ"), "không rõ");
  assert.equal(localDateStamp(new Date(2026, 8, 20, 0, 30)), "2026-09-20");
  assert.equal(localDateStamp(new Date(2026, 0, 2, 23, 59)), "2026-01-02");
  const page = read("app/(dashboard)/students/page.tsx");
  assert.match(page, /birthDate: s\.birthDate \? formatDate\(s\.birthDate\)/);
  assert.doesNotMatch(page, /dBirthDate/); // a name the server never sends
  assert.match(page, /Danh_sach_sinh_vien_\$\{localDateStamp\(new Date\(\)\)\}/);
});

test("a class appears once in the warning filter, whichever list named it", () => {
  assert.deepEqual(classFilterOptions([
    { classId: "id-2", classCode: "CTK47" },
    { classCode: "ITK46A" },
    { classId: "id-1", classCode: "ITK46A" },
    { classId: "id-3", classCode: null, className: "Lớp chưa có mã" },
    { classId: null, classCode: null },
  ]), [
    { value: "CTK47", label: "CTK47" },
    { value: "ITK46A", label: "ITK46A" },
    { value: "id-3", label: "Lớp chưa có mã" },
  ]);
  assert.match(read("app/(dashboard)/reports/page.tsx"), /classFilterOptions\(/);
});

test("error and access messages say only what is known", () => {
  const profile = read("app/(dashboard)/students/[id]/page.tsx");
  assert.doesNotMatch(profile, /kiểm tra quyền truy cập/);
  assert.match(profile, /loadIssueSummary\(loadIssues\)/);
  assert.equal(loadIssueSummary(["Hệ thống gặp lỗi. Vui lòng thử lại.", "Không thể tải grades", "Hệ thống gặp lỗi. Vui lòng thử lại."]), "Hệ thống gặp lỗi. Vui lòng thử lại; Không thể tải grades.");
  assert.equal(academicExplanation("UNKNOWN_REQUIREMENT: Chưa có GPA."), "Chưa có GPA.");
  const permissions = read("app/(dashboard)/rbac/page.tsx");
  assert.match(permissions, /if \(!canAccess\) return;\s*const timeout/);
  assert.doesNotMatch(permissions, />\+ Thêm người dùng</);
  assert.doesNotMatch(read("components/ui/ForbiddenState.tsx"), /403/);
});
