import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { blockingClassOptions, blockingUrl } from "../lib/graduation-blocking-view";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the blocking address carries only the filters that are set", () => {
  assert.equal(blockingUrl(null, "all"), "/api/v1/graduation-evaluations/blocking-courses");
  assert.equal(blockingUrl("t1", "c1"), "/api/v1/graduation-evaluations/blocking-courses?assessmentAcademicTermId=t1&classId=c1");
  assert.equal(blockingUrl("t1", "all", "xlsx"), "/api/v1/graduation-evaluations/blocking-courses/export?assessmentAcademicTermId=t1&format=xlsx");
});

test("a class held by two runs is one option counting both", () => {
  assert.deepEqual(blockingClassOptions([
    { classId: "c1", className: "Lớp A", evaluationId: "r1", count: 3 },
    { classId: null, className: null, evaluationId: "r1", count: 9 },
    { classId: "c1", className: "Lớp A", evaluationId: "r2", count: 2 },
    { classId: "c2", className: "Lớp B", evaluationId: "r2", count: 1 },
  ]), [{ classId: "c1", className: "Lớp A", count: 5 }, { classId: "c2", className: "Lớp B", count: 1 }]);
});

test("a failed or stale blocking list shows no earlier figures", () => {
  const list = read("components/graduation/BlockingCourses.tsx");
  assert.match(list, /const current = loaded\?\.key === requestKey \? loaded : null;/);
  assert.match(list, /controller\.abort\(\)/);
  for (const message of ["Thử lại", "Chưa có đợt xét tốt nghiệp ở", "Chưa có khóa năm cuối ở kỳ này", "Không còn học phần hay nhóm tự chọn nào bị vướng.",
    "Chưa đạt, chưa đăng ký lại", "Đang học lại hoặc chờ điểm"]) assert.ok(list.includes(message), message);
  assert.match(list, /aria-expanded=/);
  assert.match(list, /can\("graduation\.export"\)/);
  assert.match(read("app/(dashboard)/graduation-forecast/page.tsx"), /<BlockingCourses key=\{chosen\?\.id \?\? "latest"\}/);
});

test("a class chosen on the blocking tab moves the list to the run that holds it", () => {
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  assert.match(page, /changeClassFilter\(classId\);\s*setSelectedRun\(runForClass\(finalRuns, classes, classId, selectedRun\)\);/);
  // The runs arrive with a reset of the class, so a class cannot be chosen before them.
  assert.match(page, /awaitingTerm \|\| loading \? <LoadingState[^]*?<BlockingCourses/);
});

// A table that cannot wrap pushes both counts off a phone screen.
test("the blocking tables wrap their text on a narrow screen", () => {
  assert.doesNotMatch(read("components/graduation/BlockingCourses.tsx"), /<table className="[^"]*whitespace-nowrap/);
});
