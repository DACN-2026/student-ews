import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { rankText } from "../lib/graduation-rank-view";

test("a student without an expected rank shows a dash", () => {
  assert.deepEqual(rankText(null), { label: "—", note: null });
  assert.deepEqual(rankText(undefined), { label: "—", note: null });
});

test("a lowered rank says which rank it came from and why", () => {
  assert.deepEqual(rankText({ rank: "Khá", reducedFrom: null, retakenCredits: 0, programCredits: 150 }), { label: "Khá", note: null });
  assert.deepEqual(rankText({ rank: "Khá", reducedFrom: "Giỏi", retakenCredits: 8, programCredits: 150 }),
    { label: "Khá", note: "Hạ từ Giỏi: học lại 8 tín chỉ, quá 5% của 150" });
});

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the rank column belongs to the run and class it was loaded for", () => {
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  assert.match(page, /setRankScope\(data\.showRank \? `\$\{selectedRun\.id\}:\$\{classFilter\}` : ""\);/);
  assert.match(page, /const showRank = rankScope === `\$\{selectedRun\?\.id\}:\$\{classFilter\}`;/);
  assert.match(page, /const columns = showRank \? 7 : 6;/);
  assert.match(page, /<TableSkeletonRows columns=\{columns\} \/>/);
  assert.doesNotMatch(page, /colSpan=\{6\}/);
  assert.match(page, /Hạng dự kiến/);
});

test("the student detail shows an expected rank only when there is one", () => {
  const detail = read("components/graduation/ForecastDetail.tsx");
  assert.match(detail, /\{student\?\.expectedRank && \(/);
  assert.match(detail, /Hạng dự kiến:/);
});

test("the reason for a lowered rank keeps a readable width on a narrow screen", () => {
  assert.match(read("app/(dashboard)/graduation-forecast/page.tsx"), /className="mx-auto mt-0\.5 min-w-44 text-xs text-amber-700"/);
});
