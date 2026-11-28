import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { registrationText, thesisStatusText, thesisUrl } from "../lib/thesis-view";

const none = { classId: "all", status: "all", keyword: "" };

test("the thesis list address carries only the filters that are set", () => {
  assert.equal(thesisUrl(null, none, 1), "/api/v1/graduation-evaluations/thesis?page=1&pageSize=20");
  assert.equal(thesisUrl("t1", { classId: "c1", status: "unregistered", keyword: " an " }, 2),
    "/api/v1/graduation-evaluations/thesis?assessmentAcademicTermId=t1&classId=c1&status=unregistered&keyword=an&page=2&pageSize=20");
});

test("an export takes every matching row, so it has no page", () => {
  assert.equal(thesisUrl("t1", none, undefined, "pdf"), "/api/v1/graduation-evaluations/thesis/export?assessmentAcademicTermId=t1&format=pdf");
  assert.equal(thesisUrl("t1", { ...none, status: "eligible" }, 3, "xlsx"),
    "/api/v1/graduation-evaluations/thesis/export?assessmentAcademicTermId=t1&status=eligible&format=xlsx");
});

test("conditions and registrations are named as in the exported file", () => {
  assert.equal(thesisStatusText("ELIGIBLE"), "Đủ điều kiện");
  assert.equal(thesisStatusText("LOW_GPA"), "GPA tích lũy dưới 2,00");
  assert.equal(thesisStatusText("NO_GPA"), "Chưa có GPA tích lũy");
  assert.equal(registrationText({ state: "PASSED", term: "HK02 2025-2026" }), "Đã đạt");
  assert.equal(registrationText({ state: "REGISTERED", term: "HK01 2026-2027" }), "Đã đăng ký HK01 2026-2027");
  assert.equal(registrationText({ state: "FAILED", term: "HK02 2025-2026" }), "Chưa đạt (HK02 2025-2026)");
  assert.equal(registrationText({ state: "NONE", term: null }), "Chưa đăng ký");
});

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the graduation screen keeps both tabs in the address and loads runs only for its own tab", () => {
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  assert.match(page, /\{ id: "graduation", label: "Điều kiện tốt nghiệp" \}/);
  assert.match(page, /\{ id: "thesis", label: "Làm đồ án" \}/);
  assert.match(page, /if \(!termReady \|\| summerSelected \|\| thesisTab\) return;/);
  assert.match(page, /<ThesisList key=\{chosen\?\.id \?\? "latest"\} term=\{chosen\} \/>/);
});

test("a thesis list that failed or is still loading shows no earlier figures", () => {
  const list = read("components/graduation/ThesisList.tsx");
  // Figures belong to the request on screen, so a new term, filter or retry drops them at once.
  assert.match(list, /const current = loaded\?\.key === requestKey \? loaded : null;/);
  assert.match(list, /controller\.abort\(\)/);
  assert.match(list, /Thử lại/);
  for (const message of ["Chưa có đợt xét tốt nghiệp ở", "Không có sinh viên năm thứ 4 trong học kỳ này.", "Không có sinh viên nào phù hợp bộ lọc."]) {
    assert.ok(list.includes(message), message);
  }
});

test("on a narrow screen the table scrolls instead of breaking each value into a column of words", () => {
  assert.match(read("components/graduation/ThesisList.tsx"), /<table className="w-full whitespace-nowrap text-left text-xs">/);
});
