import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { profileLinkFromWarnings } from "../lib/profile-return";
import { termNote } from "../lib/term-signals";
import { EMPTY_QUEUE_FILTERS, chipLabel, queueApiQuery, queueCountLine, queueFiltersFromSearch, queueFiltersToSearch } from "../lib/warning-queue";

const read = (file: string) => fs.readFileSync(file, "utf8");
const page = () => read("app/(dashboard)/reports/page.tsx");
const queue = () => read("components/warnings/WarningQueueTab.tsx");
const signal = (code: string, level: "URGENT" | "ATTENTION" | "NOTE", text = code) => ({ code, level, text });

test("there is one student list: no second tab, and its old address opens the list", () => {
  assert.doesNotMatch(page(), /EarlySignals|Tín hiệu trong kỳ|id: "signals"/);
  assert.equal(fs.existsSync("components/warnings/EarlySignals.tsx"), false);
  assert.match(page(), /requestedTab === "signals" \|\| requestedTab === "history"/);
});

test("the list can be narrowed to one kind of thing seen this term, kept in the address", () => {
  const filters = queueFiltersFromSearch("?tab=queue&signal=NO_REGISTRATION");
  assert.equal(filters.signal, "NO_REGISTRATION");
  assert.equal(queueFiltersFromSearch("?signal=SOON").signal, "");
  assert.equal(queueFiltersToSearch(filters, "?tab=queue").toString(), "tab=queue&signal=NO_REGISTRATION");
  assert.equal(new URLSearchParams(queueApiQuery(filters, "t", 20)).get("signal"), "NO_REGISTRATION");
  assert.equal(EMPTY_QUEUE_FILTERS.signal, "");
  assert.match(queue(), /aria-label="Việc kỳ này"/);
});

test("under the level a row names only what makes a student urgent", () => {
  const note = (signals: ReturnType<typeof signal>[], caseless = false, filter = "") => termNote(signals, { caseless, filter });
  // The wording is that of the filter, so the same thing has one name on the screen.
  assert.equal(note([signal("NO_REGISTRATION", "ATTENTION", "Chưa ghi nhận đăng ký học phần ở HK01")]), "Chưa đăng ký học phần");
  assert.equal(note([signal("LEAVE_EXPIRED", "URGENT"), signal("NO_REGISTRATION", "ATTENTION")]), "Hết hạn nghỉ");
  assert.equal(note([signal("NO_REGISTRATION_TWO_TERMS", "URGENT")]), "Chưa đăng ký hai học kỳ liền");
  assert.equal(note([signal("CHAIN_DISMISSAL", "URGENT", "Chuỗi cảnh báo: 1 lần + 1 dự kiến — có thể bị xét thôi học theo Thông báo 1270 (chưa phải quyết định thôi học)")]),
    "Có thể bị xét thôi học");
  assert.equal(note([signal("CONDUCT_WEAK", "ATTENTION", "Rèn luyện yếu, kém 2 học kỳ liền: HK01 (45)")]), null);
  assert.equal(termNote(undefined, { caseless: false, filter: "" }), null);
  // A student with no warning is on the list for this term alone, so the row always says what for.
  assert.equal(note([signal("CONDUCT_WEAK", "ATTENTION", "Rèn luyện yếu, kém 2 học kỳ liền: HK01 (45)")], true), "Rèn luyện yếu, kém 2 học kỳ liền");
  assert.equal(note([signal("CONDUCT_WEAK", "ATTENTION", "Rèn luyện"), signal("UNDER_MIN", "NOTE", "Đăng ký 8 tín chỉ")], true, "UNDER_MIN"), "Đăng ký 8 tín chỉ");
});

test("the list has no column of reasons; the panel keeps them", () => {
  assert.doesNotMatch(queue(), /Lý do chính|lý do khác/);
  assert.match(read("components/warnings/WarningCaseReasons.tsx"), /Lý do cảnh báo/);
  // One line under the level: a dismissal line already shown there is not followed by a second one.
  assert.match(queue(), /const note = \(item: QueueItem\) => item\.dismissal \? null : termNote\(item\.thisTerm, \{ caseless: Boolean\(item\.caseless\), filter: filters\.signal \}\);/);
  assert.equal((queue().match(/<LevelBadge item=\{item\} note=\{note\(item\)\} \/>/g) ?? []).length, 2);
});

test("the count line keeps the warnings and the students added for this term apart", () => {
  const counts = { level: "", matched: 325, total: 324, contacted: 12, signal: "", termOnly: 1, termLabel: "HK01 2026-2027" };
  assert.equal(queueCountLine(counts), "324 sinh viên cần liên hệ · Đã liên hệ 12/324 · thêm 1 em chỉ có việc của HK01 2026-2027");
  assert.equal(queueCountLine({ ...counts, termOnly: 0 }), "324 sinh viên cần liên hệ · Đã liên hệ 12/324");
  assert.equal(queueCountLine({ ...counts, signal: "CONDUCT_WEAK", matched: 7 }), "Đang lọc việc kỳ này “Rèn luyện yếu, kém”: 7 sinh viên khớp bộ lọc");
  assert.equal(chipLabel("Tất cả", 325, ""), "Tất cả (325)");
  assert.match(queue(), /chipLabel\("Tất cả", total \+ termOnly, narrowed\)/);
  assert.match(queue(), /const narrowed = level \|\| filters\.signal;/);
});

test("a student with nothing but this term's items has no contact button, and the panel says why", () => {
  assert.match(queue(), /item\.caseless\s*\?\s*<span[^>]*>Chỉ có việc kỳ này<\/span>/);
  assert.match(queue(), /chưa đánh dấu đã liên hệ được/);
  assert.match(queue(), /NOTE: "Lưu ý"/);
  // The panel of a warned student also lists this term, so nothing has to be looked up elsewhere.
  assert.match(queue(), /<TermSection /);
  assert.match(queue(), /Chưa có việc của kỳ đang học/);
});

test("only a warned student's profile opens on the warnings tab", () => {
  const warned = new URL(profileLinkFromWarnings("s1", "?tab=queue", true), "http://x");
  assert.equal(warned.searchParams.get("tab"), "warnings");
  const termOnly = new URL(profileLinkFromWarnings("s2", "?tab=signals&level=URGENT", false), "http://x");
  assert.equal(termOnly.searchParams.get("tab"), null);
  assert.equal(termOnly.searchParams.get("from"), "/reports?tab=queue&level=URGENT");
});

test("the dashboard counts the one list only", () => {
  const block = read("components/dashboard/ContactToday.tsx") + read("lib/contact-today.ts");
  assert.doesNotMatch(block, /signals|URGENT/);
});
