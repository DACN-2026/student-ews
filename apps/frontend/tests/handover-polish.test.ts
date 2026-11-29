import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ThesisList from "../components/graduation/ThesisList";
import { THESIS_VIEW } from "../lib/thesis-view";
import { decimal } from "../lib/format-number";
import DataTable from "../components/ui/DataTable";
import { warningThresholdLabel } from "../lib/student-warning-view";
import { buildStudentWarningTimeline } from "../lib/warning-history";
import { urgentEmptyText } from "../lib/contact-today";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const sources = (folder: string): string[] => readdirSync(new URL(`../${folder}`, import.meta.url), { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? sources(`${folder}/${entry.name}`) : /\.tsx?$/.test(entry.name) ? [`${folder}/${entry.name}`] : []);

test("every figure with decimals is written with a comma", () => {
  assert.equal(decimal(2.5), "2,50");
  assert.equal(decimal(7, 1), "7,0");
  assert.equal(warningThresholdLabel({ reasonCode: "QD600_TERM_GPA", severity: "high", title: null, details: { thresholdValue: 1 } }), "< 1,00");
  assert.equal(warningThresholdLabel({ reasonCode: "EARLY_TERM_GPA_DROP", severity: "medium", title: null, details: { thresholdValue: 0.5 } }), "giảm từ 0,5 GPA");
  const [row] = buildStudentWarningTimeline([], [{ id: "s", runId: "r", createdAt: "2026-01-01T00:00:00Z", termGpa4: 1.5, cumulativeGpa4: 2 }]);
  assert.match(row.detail, /GPA kỳ 1,50 · GPA tích lũy 2,00/);
  // `toFixed` writes a dot; screens go through `decimal` instead. The settings form needs the number itself.
  const dotted = ["app", "components", "lib"].flatMap(sources)
    .filter((file) => !["lib/format-number.ts", "lib/early-warning-configuration.ts"].includes(file))
    .filter((file) => read(file).includes(".toFixed("));
  assert.deepEqual(dotted, []);
});

test("profile tables become cards on a phone instead of squeezing seven columns", () => {
  const profile = read("app/(dashboard)/students/[id]/page.tsx");
  assert.doesNotMatch(profile, /<table/);
  assert.equal(profile.match(/<DataTable[^]*?\bcards\b/g)?.length, 3);
});

test("the queue lists the three gravest reasons and says how many more there are", () => {
  const reports = read("app/(dashboard)/reports/page.tsx");
  assert.match(reports, /record\.reasons\.slice\(0, 3\)/);
  assert.match(reports, /\+\{record\.reasons\.length - 3\} lý do khác/);
});

test("headings and cards carry no leftover numbering or made-up role list", () => {
  assert.doesNotMatch(read("components/training-progress/StudentProgressDetail.tsx"), /"Phần C:/);
  assert.doesNotMatch(read("app/(dashboard)/rbac/page.tsx"), /GVCN, Quản trị\.\.\./);
});

test("a student code stays on one line in the graduation list", () => {
  assert.match(read("app/(dashboard)/graduation-forecast/page.tsx"), /whitespace-nowrap font-mono text-xs text-slate-500 mt-0\.5">MSSV: \{student\.sStudentId\}/);
});

test("no class dropdown writes the same code twice", () => {
  for (const page of ["dashboard", "students", "rbac"]) {
    const source = read(`app/(dashboard)/${page}/page.tsx`);
    assert.doesNotMatch(source, /\{c\.classId\} - \{c\.className\}/, page);
    assert.match(source, /classLabel\(c\.classId, c\.className\)/, page);
  }
});

test("the thesis list shows the filters the page kept for it", () => {
  const html = renderToStaticMarkup(createElement(ThesisList, {
    term: null, view: { ...THESIS_VIEW, status: "unregistered", keyword: "thử" }, onViewChange: () => {},
  }));
  assert.match(html, /<option value="unregistered" selected="">/);
  assert.match(html, /value="thử"/);
});

test("changing tabs keeps what was chosen on each graduation tab", () => {
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  // The thesis filters live on the page, and belong to the term they were chosen for.
  assert.match(page, /view=\{thesisView\.termKey === termKey \? thesisView : THESIS_VIEW\}/);
  assert.match(page, /onViewChange=\{\(view\) => setThesisView\(\{ \.\.\.view, termKey \}\)\}/);
  // Coming back from the thesis tab must not load the runs again, which clears the list filters.
  assert.match(page, /if \(loadedForRef\.current === loadInitial\) return;/);
});

test("a graduation status is not broken into a column of words on a phone", () => {
  assert.match(read("app/(dashboard)/graduation-forecast/page.tsx"), /\{\/\* Trạng thái \*\/\}\s*<td className="[^"]*whitespace-nowrap/);
});

test("the intervention queue keeps its action in view by writing class and phone under the name", () => {
  const reports = read("app/(dashboard)/reports/page.tsx");
  assert.doesNotMatch(reports, /title: "Số điện thoại"/);
  assert.match(reports, /\[record\.student\?\.studentCode, !hideClassContext && record\.student\?\.classCode\]\.filter\(Boolean\)\.join\(" · "\)/);
  assert.match(reports, /queueData\.canViewPhone && record\.phone && \(/);
});

test("a refused record export says why instead of saving the server's answer as a file", () => {
  const profile = read("app/(dashboard)/students/[id]/page.tsx");
  assert.doesNotMatch(profile, /href=\{`\/api\/v1\//);
  assert.match(profile, /exportRecords\("decisions", "quyet_dinh"\)/);
  assert.match(profile, /exportRecords\("fee-policies", "mien_giam_hoc_phi"\)/);
  assert.match(profile, /await downloadFile\(/);
});

test("on a phone a work list shows each student as a card, headed by the name beside the tick box", () => {
  const html = renderToStaticMarkup(createElement(DataTable<Record<string, unknown>>, {
    cards: true, rowKey: () => "1", data: [{}],
    columns: [
      { key: "select", title: "chọn", render: () => "[x]" },
      { key: "student", title: "Sinh viên", render: () => "Sinh viên thử" },
      { key: "level", title: "Mức", render: () => "Cần chú ý" },
    ],
  }));
  const card = html.slice(0, html.indexOf("<table"));
  assert.doesNotMatch(card, /<dt[^>]*>(chọn|Sinh viên)<\/dt>/);
  assert.match(card, /\[x\][\s\S]*Sinh viên thử[\s\S]*<dt[^>]*>Mức<\/dt>/);
  // Both the work queue and the support history opt in.
  assert.equal(read("app/(dashboard)/reports/page.tsx").match(/<DataTable<InterventionCaseItem[^\n]*\n\s*cards\r?\n/g)?.length, 2);
});

test("the graduation and thesis lists stack into cards on a phone, every figure under its column name", () => {
  assert.match(read("app/globals.css"), /@media \(max-width: 767px\) \{\s*table\.table-cards,/);
  const labels = (file: string) => [...read(file).matchAll(/data-label="([^"]+)"/g)].map((found) => found[1]);
  for (const file of ["app/(dashboard)/graduation-forecast/page.tsx", "components/graduation/ThesisList.tsx"]) {
    assert.match(read(file), /<table className="table-cards /);
  }
  assert.deepEqual(labels("app/(dashboard)/graduation-forecast/page.tsx"),
    ["Khóa / Lớp", "Tích lũy / Tổng CTĐT", "Còn vướng gì", "Hạng dự kiến", "Trạng thái"]);
  assert.deepEqual(labels("components/graduation/ThesisList.tsx"), ["Lớp", "TC tích lũy", "GPA tích lũy", "Đồ án", "Điều kiện"]);
});

test("the academic band legend is read in full on a phone", () => {
  assert.doesNotMatch(read("app/(dashboard)/dashboard/page.tsx"), /className="truncate"/);
});

test("the next follow-up cannot be set in the past", () => {
  assert.match(read("components/warnings/StudentWarningWorkspace.tsx"), /id="profile-follow-up" type="datetime-local" min=\{localDateTime\(\)\}/);
});

test("every file download renews an expired session and says why it was refused", () => {
  // A plain link to the API shows the raw refusal once the 15-minute access token has run out.
  const links = ["app", "components"].flatMap(sources)
    .filter((file) => /href=\{\s*(`\/api\/|thesisUrl|blockingUrl)/.test(read(file)));
  assert.deepEqual(links, []);
  assert.match(read("components/ui/DownloadButton.tsx"), /await downloadFile\(path, fileName\)/);
});

test("the remaining wide tables become cards on a phone, each figure under its column name", () => {
  const tables: Array<[string, number, string[]]> = [
    ["app/(dashboard)/academics/page.tsx", 2, ["Số tín chỉ", "Lý thuyết / Thực hành"]],
    ["app/(dashboard)/academics/page.tsx", 3, ["Ngành đào tạo", "Bậc / Hệ đào tạo", "Số học phần"]],
    ["app/(dashboard)/academics/page.tsx", 6, ["Học kỳ", "Lộ trình", "Phiên bản", "Trạng thái"]],
    ["app/(dashboard)/academics/page.tsx", 7, ["Số TC", "Nhóm môn", "Đăng ký"]],
    ["app/(dashboard)/rbac/page.tsx", 0, ["Vai trò", "Phạm vi dữ liệu", "Trạng thái"]],
    ["app/(dashboard)/rbac/page.tsx", 1, ["Mã hệ thống", "Phạm vi dữ liệu", "Số quyền truy cập", "Trạng thái"]],
    ["app/(dashboard)/rbac/page.tsx", 2, ["Lớp phụ trách", "Năm học", "Học kỳ", "Trạng thái"]],
    ["components/settings/DataSyncPanel.tsx", 0, ["Dòng dữ liệu", "Giá trị thay đổi"]],
    ["components/settings/DataSyncPanel.tsx", 1, ["Người chạy", "Trạng thái", "Số thay đổi"]],
    ["components/graduation/GraduationStudentSummary.tsx", 0, ["Học kỳ CTĐT", "Số TC", "Tình trạng"]],
  ];
  for (const [file, index, labels] of tables) {
    const table = [...read(file).matchAll(/<table\b[^]*?<\/table>/g)][index]?.[0] ?? "";
    assert.match(table, /^<table className="table-cards /, `${file} table ${index}`);
    assert.deepEqual([...table.matchAll(/<td\b[^>]*?data-label="([^"]+)"/g)].map((found) => found[1]), labels, `${file} table ${index}`);
    // A fixed minimum width would push the card off a phone screen.
    assert.doesNotMatch(table.slice(0, table.indexOf(">")), /(?<!md:)min-w-\[/);
  }
  const styles = read("app/globals.css");
  assert.match(styles, /td\[data-wide\] > \* \{ min-width: 0; margin-inline: 0; \}/);
  assert.match(styles, /td:not\(\[data-label\]\) > div \{ margin-inline: 0; justify-content: flex-start; \}/);
});

test("a phone shows each course of the progress detail in a short card, and a semester states its standing once", () => {
  const detail = read("components/training-progress/StudentProgressDetail.tsx");
  const tables = [...detail.matchAll(/<table\b[^]*?<\/table>/g)].map((found) => found[0]);
  const labels = [["TC", "Thuộc kỳ", "Tình trạng"], ["TC", "Loại", "Trạng thái", "Điểm 10", "Điểm 4", "Chữ", "Kỳ hoàn thành"]];
  assert.equal(tables.length, labels.length);
  tables.forEach((table, index) => {
    assert.match(table, /^<table className="table-cards table-compact /);
    assert.deepEqual([...table.matchAll(/<td\b[^>]*?data-label="([^"]+)"/g)].map((found) => found[1]), labels[index]);
  });
  assert.match(read("app/globals.css"), /table\.table-cards\.table-compact tbody tr \{ display: flex; flex-wrap: wrap;/);
  // The heading beside the semester name says how it stands; the figures on the right do not repeat it.
  assert.equal(detail.match(/\{semesterLabel\}/g)?.length, 1);
  assert.equal(detail.match(/\{display\.label\}/g)?.length, 2);
  assert.doesNotMatch(detail, /Kỳ sau\n\s*<\/>/);
});

test("the warnings-by-class table fits a phone without sliding sideways", () => {
  const page = read("app/(dashboard)/reports/page.tsx");
  const table = [...page.matchAll(/<table\b[^]*?<\/table>/g)].map((found) => found[0]).find((found) => found.includes(">Nguy cơ cao</th>")) ?? "";
  const cells = [...table.matchAll(/<t[hd]\b[^>]*?className="([^"]*)"/g)].map((found) => found[1]);
  assert.equal(cells.length, 10);
  for (const classes of cells) assert.match(classes, /(^| )px-2 sm:px-4( |$)/);
});

test("the sidebar footer states the data scope without a second label that looks like a link", () => {
  const sidebar = read("components/Sidebar.tsx");
  const footer = sidebar.slice(sidebar.indexOf("Access context footer"));
  assert.match(footer, /Dữ liệu theo quyền được cấp/);
  assert.doesNotMatch(footer, /<TextLabel/);
});

test("the student list names the assessed term over every figure taken from it", () => {
  const page = read("app/(dashboard)/students/page.tsx");
  assert.match(page, /title: termTitle\("Mức cảnh báo"\)/);
  assert.match(page, /title: termTitle\("GPA tích lũy"\)/);
  assert.match(page, /title: termTitle\("Tín chỉ nợ"\)/);
  assert.match(page, /const termTitle = \(name: string\) => <>\{name\}\{warningTermLabel &&/);
});

test("a term assessed only as short of data is shown, not called unassessed", () => {
  const page = read("app/(dashboard)/reports/page.tsx");
  assert.match(page, /Math\.max\(report\.counts\.evaluated, report\.evaluationState\.persistedResultCount\)/);
});

test("without a current term the urgent column says so instead of reporting nobody", () => {
  assert.equal(urgentEmptyText({ term: { id: "t" } }), "Không có tín hiệu khẩn.");
  assert.equal(urgentEmptyText({ term: null }), "Chưa xác định được học kỳ đang học nên chưa có tín hiệu.");
  assert.equal(urgentEmptyText(null), "Không có tín hiệu khẩn.");
  assert.match(read("components/dashboard/ContactToday.tsx"), /emptyText=\{urgentEmptyText\(signals\.data\)\}/);
});

test("a phone keeps the four-point score of a term's courses under the course name", () => {
  const history = read("components/students/TermHistory.tsx");
  assert.match(history, /attempt\.score10 != null && `Điểm 10: \$\{number\(attempt\.score10\)\}`, attempt\.score4 != null && `Điểm 4: \$\{number\(attempt\.score4\)\}`/);
});

test("a long term heading wraps beside its disclosure arrow instead of dropping below it", () => {
  const history = read("components/students/TermHistory.tsx");
  assert.match(history, /<span className="inline-flex max-w-\[calc\(100%-1\.5rem\)\] flex-wrap items-center gap-x-3 gap-y-1 align-top">/);
});

test("the dashboard does not call figures from the last source update real-time", () => {
  const page = read("app/(dashboard)/dashboard/page.tsx");
  assert.doesNotMatch(page, /thời gian thực/);
  assert.match(page, /Các chỉ số học vụ và tiến độ đào tạo trong phạm vi đang chọn/);
});
