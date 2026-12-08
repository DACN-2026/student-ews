import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (file: string) => fs.readFileSync(file, "utf8");
const contact = read("components/warnings/ContactButton.tsx");
const queue = read("components/warnings/WarningQueueTab.tsx");
const classes = read("components/warnings/WarningClassesTab.tsx");
const dialog = read("components/warnings/AdvisorAssignmentDialog.tsx");
const table = read("components/ui/DataTable.tsx");
const screens = { contact, queue, classes, dialog };

test("the contact button is outlined, so a page of them does not outshout the names", () => {
  assert.match(contact, /border border-slate-300 bg-white [^"]*">Đánh dấu đã liên hệ<\/button>/);
});

test("marking a contact keeps the column the same width", () => {
  // Fixed unless a screen without a column asks it to fit its words.
  assert.match(contact, /<div className=\{`flex max-w-full flex-col items-start gap-1 \$\{fit \? "" : "w-\[200px\]"\}`\}/);
});

test("the warning screens are set in the app's 12px, with 14px kept for section headings", () => {
  for (const [name, file] of Object.entries(screens)) {
    const body = file.replace(/<h[23] className="[^"]*"/g, "");
    assert.doesNotMatch(body, /\btext-sm\b/, name);
  }
  assert.doesNotMatch(read("app/(dashboard)/reports/page.tsx"), /role="status" className="[^"]*\btext-sm\b[^"]*bg-amber|bg-amber-50 [^"]*\btext-sm\b/);
  assert.doesNotMatch(table, /readable/);
});

test("controls are as tall as elsewhere; only a phone gets the larger touch target", () => {
  for (const [name, file] of Object.entries(screens)) assert.doesNotMatch(file, /(?<!max-md:)\bmin-h-(9|10)\b/, name);
  for (const file of [contact, queue]) assert.match(file, /max-md:min-h-10/);
});

test("the class table is headed like every other table", () => {
  assert.match(table, /text-slate-500 font-semibold uppercase text-xs tracking-wider/);
  assert.match(classes, /<tr className="border-b border-slate-200 bg-slate-50\/80 text-xs font-semibold uppercase tracking-wider text-slate-500">/);
  // A button does not inherit capitals from its cell.
  assert.match(classes, /<button type="button" onClick=\{\(\) => setSort\([^]*?className="[^"]*\buppercase\b/);
});

test("the student list filters sit in the same bar as the other lists", () => {
  assert.match(queue, /<FilterBar onReset=\{/);
});

test("the theme colour marks what is chosen, and a level is plain coloured text", () => {
  for (const [name, file] of Object.entries(screens)) assert.doesNotMatch(file, /bg-slate-900/, name);
  assert.doesNotMatch(queue, /h-2 w-2 rounded-full/);
});

test("a class row shows that it opens, and a zero can still be read", () => {
  assert.match(classes, /\{code\}<ChevronRight /);
  assert.doesNotMatch(classes, /text-slate-400/);
});

test("on a phone card the number gets a whole row", () => {
  assert.match(queue, /key: "phone", title: "[^"]*", cardFull: true,/);
});
