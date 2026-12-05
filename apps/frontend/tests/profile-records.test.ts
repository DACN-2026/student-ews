import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { missingCurrentFeePolicy } from "../lib/fee-policy-term";
import { gpaGaps } from "../lib/gpa-trend";
import type { TermSummary } from "../lib/term-transcript";

const source = (path: string) => readFileSync(path, "utf8");
const profile = source("app/(dashboard)/students/[id]/page.tsx");
const summary = (academicYear: string, termCode: string, gpa4: number | null, isSummer = false): TermSummary => ({
  academicYear, termCode, isSummer, gpa4, cumulativeGpa4: 2, gpa10: null, cumulativeGpa10: null, classificationName: null, conductScore: null });

test("the chart names the main terms it cannot draw", () => {
  assert.deepEqual(gpaGaps([summary("2025-2026", "HK02", null), summary("2025-2026", "HK03", null, true), summary("2026-2027", "HK01", 2)]), ["HK02 2025-2026"]);
});

test("the fee tab says when nothing is recorded for the term in progress", () => {
  const terms = [{ academicYear: "2026-2027", termCode: "HK01", isCurrent: true }];
  assert.equal(missingCurrentFeePolicy([{ termId: "HK02", yearStudy: "2025-2026" }], terms), "HK01 2026-2027");
  assert.equal(missingCurrentFeePolicy([{ termId: "1", yearStudy: "2026-2027" }], terms), null);
  assert.equal(missingCurrentFeePolicy([], []), null);
});

test("the conduct chart draws straight lines, labels every term and can be read aloud", () => {
  assert.doesNotMatch(profile, /type="monotone"/);
  assert.match(profile, /interval=\{0\}/);
  assert.match(profile, /aria-label=\{`Điểm rèn luyện được công nhận/);
  assert.match(profile, /aria-label=\{`GPA học kỳ và GPA tích lũy/);
});

test("the overview does not repeat itself and decisions name their recording term", () => {
  assert.doesNotMatch(profile, /Học kỳ áp dụng|"Điểm rèn luyện gần nhất"|"Lớp sinh viên"|: "Sinh viên"\]/);
  assert.doesNotMatch(profile, />Điểm rèn luyện gần nhất</);
  assert.match(profile, /Học kỳ ghi nhận/);
});

test("the progress detail of a past term does not claim nothing is being studied", () => {
  assert.match(source("components/training-progress/StudentProgressDetail.tsx"), /const pastView = Boolean\(warningResultId \|\| academicTermId\)/);
});

test("profile tables turn into cards below the wide layout", () => {
  assert.equal(profile.match(/cards="lg"/g)?.length, 3);
});

test("the overview says each thing once: one panel to act on, no second status card", () => {
  // An advisor only sees their own classes, so the profile does not name the advisor either.
  assert.doesNotMatch(profile, /Tình trạng Học vụ Hiện tại|Mức độ cảnh báo:|Trạng thái sinh viên:|Rèn luyện gần nhất:|Số quyết định:|Cố vấn học tập \(GVCN\)/);
  assert.match(profile, /<NeedsActionPanel/);
  assert.doesNotMatch(profile, /ProfileAttention/);
  for (const kept of ["<ProfileFigures", "Dự kiến rời lớp"]) assert.ok(profile.includes(kept), kept);
  // The header is for reading: no call link and no PDF of the whole profile.
  assert.doesNotMatch(profile, /tel:|Gọi \{phone\}|Xuất PDF hồ sơ|type=student-profile/);
  assert.doesNotMatch(source("components/warnings/StudentTermSignalsCard.tsx"), /Số điện thoại/);
});

test("the warning level and the conduct score each name their term", () => {
  assert.match(profile, /evaluationTerm=\{warningTerm \? shortTerm\(warningTerm\.termCode, warningTerm\.academicYear\) : null\}/);
  assert.match(profile, /note: latestConduct \? conductPeriodLabel\(latestConduct\)/);
});
