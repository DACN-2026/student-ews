import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProfileFigures from "../components/students/ProfileFigures";

const figures = { gpa4: "2,18", gpa10: "6,42", credits: "111", conduct: { score: "74", grade: "Khá", note: "HK02 2025-2026", tone: "text-lime-900" } as { score: string; grade: string; note: string; tone: string } | null,
  progress: { status: "Chậm tiến độ", note: "Theo đợt đánh giá HK01 2026-2027" } as { status: string; note: string } | null, onConduct: () => {} };
const render = (change: Partial<typeof figures> = {}) => renderToStaticMarkup(createElement(ProfileFigures, { ...figures, ...change }));
const text = (html: string) => html.replace(/<[^>]+>/g, "|").split("|").map(part => part.trim()).filter(Boolean);

test("every figure of the header is written the same way: its name, its value, then what it refers to", () => {
  const html = render();
  assert.deepEqual(text(html), ["GPA tích lũy (hệ 4)", "2,18", "Hệ 10: 6,42", "Tín chỉ đạt", "111",
    "Điểm rèn luyện", "74", "Khá", "HK02 2025-2026", ". Xem điểm rèn luyện",
    "Tiến độ đào tạo", "Chậm tiến độ", "Theo đợt đánh giá", "HK01 2026-2027"]);
  assert.equal(html.match(/<dt /g)?.length, 4);
  // No punctuation holds the line together any more.
  assert.doesNotMatch(html, / · |\(hệ 10|đào tạo:/);
});

test("only the conduct figure opens another tab, and it is tall enough for a thumb", () => {
  const html = render();
  assert.equal(html.match(/<button/g)?.length, 1);
  assert.match(html, /<button type="button"[^>]*max-md:min-h-11/);
});

test("a term never breaks across two lines in a narrow column", () => {
  assert.match(render(), /<span class="whitespace-nowrap">HK01 2026-2027<\/span>/);
});

test("on a wide screen the figures sit beside the name instead of leaving the right half empty", () => {
  assert.match(render(), /<dl class="[^"]*xl:flex-1[^"]*xl:justify-between[^"]*xl:border-l/);
  const page = readFileSync("app/(dashboard)/students/[id]/page.tsx", "utf8");
  assert.match(page, /xl:flex-row xl:items-center[^>]*>\s*<div className="min-w-0 xl:max-w-\[24rem\] xl:shrink-0">[\s\S]{0,1500}<ProfileFigures/);
});

test("a student on leave shows only the results that stand: no conduct score, no training progress", () => {
  const html = render({ conduct: null, progress: null });
  assert.deepEqual(text(html), ["GPA tích lũy (hệ 4)", "2,18", "Hệ 10: 6,42", "Tín chỉ đạt", "111"]);
  assert.doesNotMatch(html, /<button/);
  // Two figures share the row in halves rather than huddling at one end of it.
  assert.match(html, /<dl class="[^"]*xl:flex-1[^"]*xl:grid-cols-2[^"]*xl:border-l/);
  assert.doesNotMatch(html, /xl:justify-between|lg:grid-cols-4/);
  const page = readFileSync("app/(dashboard)/students/[id]/page.tsx", "utf8");
  assert.match(page, /conduct=\{frozen === "SUSPENDED" \? null : \{/);
  assert.match(page, /progress=\{frozen === "SUSPENDED" \? null : \{/);
  assert.doesNotMatch(page, /Tạm dừng trong thời gian nghỉ/);
});

test("a progress behind schedule stands out, and an unknown one stays neutral", () => {
  assert.match(render(), /text-amber-800[^>]*>Chậm tiến độ/);
  assert.match(render({ progress: { status: "Đúng tiến độ", note: "" } }), /text-emerald-800[^>]*>Đúng tiến độ/);
  assert.match(render({ progress: { status: "Chờ kết quả", note: "" } }), /text-slate-900[^>]*>Chờ kết quả/);
});
