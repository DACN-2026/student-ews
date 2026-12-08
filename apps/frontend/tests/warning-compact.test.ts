import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { shortSignal } from "../lib/term-signals";

const read = (file: string) => fs.readFileSync(file, "utf8");
const queue = read("components/warnings/WarningQueueTab.tsx");
const reports = read("app/(dashboard)/reports/page.tsx");

test("the student panel starts with the level and what to do next", () => {
  const body = queue.slice(queue.indexOf("function CaseDrawerBody"), queue.indexOf("export default function WarningQueueTab"));
  const at = (text: string) => { const index = body.indexOf(text, body.indexOf("return (\n    <div")); assert.ok(index >= 0, text); return index; };
  assert.ok(at("<LevelBadge") < at("Việc cần làm"));
  assert.ok(at("Việc cần làm") < at("<ContactButton"));
  assert.ok(at("<ContactButton") < at("<CaseReasons"));
  assert.match(body, /warningSupportSuggestions\(reasons\.map\(reason => reason\.reasonCode\)\)\.slice\(0, 2\)/);
});

test("a signal is one short line in the list; the panel keeps the whole sentence", () => {
  const short = (code: string, text: string) => shortSignal({ code, level: "URGENT", text });
  assert.equal(short("DEBT_NOT_REGISTERED", "Chưa đăng ký lại 10 học phần còn nợ: Giải tích (MAT1) và 9 học phần khác"), "Chưa đăng ký lại 10 học phần còn nợ");
  assert.equal(short("CONDUCT_WEAK", "Rèn luyện yếu, kém 2 học kỳ liền: HK01 (45), HK02 (40)"), "Rèn luyện yếu, kém 2 học kỳ liền");
  assert.equal(short("NO_REGISTRATION_TWO_TERMS", "Chưa ghi nhận đăng ký hai học kỳ chính liền: HK02, HK01 — cần xác minh"), "Chưa ghi nhận đăng ký hai học kỳ chính liền");
  assert.equal(short("DEBT_NEAR_LIMIT", "Đang nợ 20 tín chỉ; không đạt thêm 5 tín chỉ thì nợ trên 24"), "Đang nợ 20 tín chỉ");
  assert.equal(short("CHAIN_DISMISSAL", "Chuỗi cảnh báo: 2 lần theo quyết định — cần xét thôi học theo Thông báo 1270 (chưa phải quyết định thôi học)"),
    "Cần xét thôi học (chưa phải quyết định thôi học)");
  assert.equal(short("UNDER_MIN", "Đăng ký 12 tín chỉ, dưới mức tối thiểu 15"), "Đăng ký 12 tín chỉ, dưới mức tối thiểu 15");
  const panel = fs.readFileSync("components/warnings/WarningCaseReasons.tsx", "utf8");
  assert.match(panel, />\{signal\.text\}<\/p>/);
  // A sentence naming only some courses is shortened, and opens onto all of them.
  assert.match(panel, /<Opening title=\{shortSignal\(signal\)\}>/);
});

test("on a phone the numbers come before the policy note and take little height", () => {
  assert.ok(reports.indexOf('aria-label="Tổng hợp kết quả đánh giá"') < reports.indexOf("Chính sách cảnh báo:"));
  assert.equal((reports.match(/className=\{`\$\{KPI_CARD\} /g) ?? []).length, 3);
  assert.match(reports, /const KPI_CARD = "[^"]*max-sm:flex /);
});

test("on a phone the tabs wrap instead of being cut, and a card drops the labels it does not need", () => {
  assert.match(reports, /<Tabs wrap /);
  assert.match(read("components/ui/Tabs.tsx"), /wrap \? "max-sm:grid max-sm:grid-cols-2/);
  assert.match(read("components/ui/DataTable.tsx"), /<dt className=\{column\.cardPlain \? "sr-only" : "text-slate-500"\}>/);
  assert.equal((queue.match(/cardPlain: true/g) ?? []).length, 2);
  // The level sits under the name on a card instead of taking a row of its own.
  assert.match(queue, /cardHidden: true/);
  assert.match(queue, /<div className="md:hidden"><LevelBadge item=\{item\} note=\{note\(item\)\} \/><\/div>/);
});
