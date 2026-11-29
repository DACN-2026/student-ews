import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { EMPTY_STUDENT_LIST, readStudentList, rememberStudentList, studentListHref, studentListQuery } from "../lib/student-list-query";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("the address keeps the page and every filter of the student list", () => {
  const state = { page: 3, search: "Nguyễn & A", filterClass: "ITK46A", filterGender: "Nữ", filterInClass: "false", filterWarning: "red" };
  assert.deepEqual(readStudentList(studentListQuery(state)), state);
  assert.equal(studentListQuery(EMPTY_STUDENT_LIST), "");
  assert.deepEqual(readStudentList(""), EMPTY_STUDENT_LIST);
  assert.equal(readStudentList("?page=-2").page, 1);
  assert.equal(readStudentList("?page=abc").page, 1);
});

test("going back from a profile returns to the list as it was left", context => {
  const store = new Map<string, string>();
  const globals = globalThis as unknown as { sessionStorage?: unknown };
  const previous = globals.sessionStorage;
  context.after(() => { globals.sessionStorage = previous; });
  globals.sessionStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
  assert.equal(studentListHref(), "/students");
  rememberStudentList("?page=2&class=ITK46A");
  assert.equal(studentListHref(), "/students?page=2&class=ITK46A");
  globals.sessionStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  rememberStudentList("?page=2");
  assert.equal(studentListHref(), "/students");
});

test("the list, the profile and the breadcrumb use the kept filters", () => {
  const list = read("app/(dashboard)/students/page.tsx");
  assert.match(list, /readStudentList\(window\.location\.search\)/);
  assert.match(list, /window\.history\.replaceState\(null, "", `\/students\$\{query\}`\)/);
  const profile = read("app/(dashboard)/students/[id]/page.tsx");
  assert.doesNotMatch(profile, /router\.push\("\/students"\)/);
  assert.match(profile, /router\.push\(studentListHref\(\)\)/);
  assert.match(read("components/Breadcrumb.tsx"), /studentListHref\(\)/);
});

test("the filtered list downloads as an Excel file", () => {
  const list = read("app/(dashboard)/students/page.tsx");
  assert.match(list, /params\.set\("format", "xlsx"\)/);
  assert.match(list, /\.xlsx`/);
  assert.doesNotMatch(list, /JSON\)|\.json`/);
});
