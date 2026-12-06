// Remaining findings of the 26/11/2026 tests (plan of 27/11, batch B).
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { percentLabel } from "../lib/percent";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("S5: opening the warnings page only reads", () => {
  assert.doesNotMatch(read("app/(dashboard)/reports/page.tsx"), /academic-warnings\/reconcile/);
  // A failed evaluation is run again from the term itself, not by visiting another page.
  const academics = read("app/(dashboard)/academics/page.tsx");
  assert.doesNotMatch(academics, /chạy lại an toàn tại trang Cảnh báo học tập/);
  assert.match(read("lib/term-warning-action.ts"), /bấm “Tính lại cảnh báo” ở học kỳ này/);
});

test("S6, E23: a partial share is never shown as all or nothing", () => {
  assert.equal(percentLabel(622, 624), ">99%");
  assert.equal(percentLabel(1, 624), "<1%");
  assert.equal(percentLabel(624, 624), "100%");
  assert.equal(percentLabel(0, 624), "0%");
  assert.equal(percentLabel(1, 3), "33%");
  assert.equal(percentLabel(0, 0), "0%");
  for (const file of ["app/(dashboard)/reports/page.tsx", "components/training-progress/CompletionProgressTab.tsx", "components/training-progress/RegistrationProgressTab.tsx"]) {
    assert.match(read(file), /percentLabel\(/, file);
    assert.doesNotMatch(read(file), /Math\.round\(\([a-zA-Z.]+ \/ [a-zA-Z.]+\) \* 100\)\}?%/, file);
  }
});

test("S6: each student total says whom it counts", () => {
  assert.match(read("app/(dashboard)/dashboard/page.tsx"), /Không tính người đã rời lớp, nghỉ học/);
  assert.match(read("app/(dashboard)/reports/page.tsx"), /gồm cả người đang nghỉ học, không gồm người đã rời lớp/);
  assert.match(read("app/(dashboard)/students/page.tsx"), /filterInClass === "all" && " \(gồm cả người đã rời lớp, nghỉ học\)"/);
});

test("E24: closing a form asks about closing, not about leaving the page", () => {
  assert.match(read("components/ui/use-dialog-close.ts"), /window\.confirm\(DISCARD_FORM_MESSAGE\)/);
  assert.match(read("lib/use-unsaved-changes.ts"), /DISCARD_FORM_MESSAGE = "Bạn có thay đổi chưa lưu\. Đóng và bỏ các thay đổi này\?"/);
});

test("E25: a blocked page explains itself without permission codes", () => {
  assert.doesNotMatch(read("components/ui/ForbiddenState.tsx"), /requiredPermission|Yêu cầu quyền/);
});

test("S5, E13: the empty warnings page promises no background work and stays quiet for an advisor without a class", () => {
  const reports = read("app/(dashboard)/reports/page.tsx");
  assert.doesNotMatch(reports, /Hệ thống đang đánh giá cảnh báo/);
  assert.match(reports, /Kết quả có sau khi học kỳ chính được chốt điểm/);
  assert.match(reports, /!report\.hasCompletedOfficialRun && !\(isClassAdvisor && !user\?\.className\) && \(/);
});

test("E18: every form control has a name", () => {
  const unnamed: string[] = [];
  for (const root of ["app", "components"]) {
    for (const file of fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".tsx"))) {
      const text = read(`${root}/${file}`);
      for (const match of text.matchAll(/<(select|input|textarea)(?=[\s/>])/g)) {
        let end = match.index + match[0].length;
        for (let depth = 0; end < text.length && (text[end] !== ">" || depth > 0); end++) depth += text[end] === "{" ? 1 : text[end] === "}" ? -1 : 0;
        const before = text.slice(0, match.index);
        if (/aria-label|aria-labelledby|aria-hidden|\sid=|type="hidden"|\{\.\.\./.test(text.slice(match.index, end)) || before.lastIndexOf("<label") > before.lastIndexOf("</label>")) continue;
        unnamed.push(`${root}/${file}:${before.split("\n").length}`);
      }
    }
  }
  assert.deepEqual(unnamed, []);
});

test("E26: tabs say they are tabs, headers name their column and each page has one main heading", () => {
  for (const file of ["components/ui/Tabs.tsx", "app/(dashboard)/students/[id]/page.tsx", "app/(dashboard)/academics/training-programs/[id]/page.tsx"]) {
    assert.match(read(file), /role="tablist"/, file);
    assert.match(read(file), /role="tab"\s+aria-selected=/, file);
  }
  for (const root of ["app", "components"]) {
    for (const file of fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".tsx"))) {
      for (const head of read(`${root}/${file}`).match(/<thead[\s\S]*?<\/thead>/g) || []) assert.doesNotMatch(head, /<th(?![^>]*\bscope=)(?=[\s>])/, `${root}/${file}`);
    }
  }
  assert.doesNotMatch(read("components/Header.tsx"), /<h1/);
});

test("E26: the closed mobile menu is hidden from the keyboard and closes with Escape", () => {
  const shell = read("components/DashboardShell.tsx");
  assert.match(shell, /event\.key === "Escape"/);
  assert.match(shell, /"-translate-x-full invisible md:visible md:translate-x-0"/);
});

test("E26: each page has its own browser tab title", () => {
  assert.match(read("app/layout.tsx"), /template: "%s · SEWS"/);
  const titles = ["dashboard", "students", "students/[id]", "academics", "academics/training-programs/[id]", "training-progress", "reports", "rbac", "settings"]
    .map((route) => read(`app/(dashboard)/${route}/layout.tsx`).match(/title: (?:\{ absolute: )?"([^"]+)"/)?.[1]);
  assert.equal(new Set(titles).size, titles.length);
  assert.ok(titles.every(Boolean));
  // A page below another titled page loses the shared pattern, so it states its whole title.
  for (const route of ["students/[id]", "academics/training-programs/[id]"]) assert.match(read(`app/(dashboard)/${route}/layout.tsx`), /title: \{ absolute: "[^"]+ · SEWS" \}/, route);
});

test("E27: long class names stay inside charts and filters", () => {
  const dashboard = read("app/(dashboard)/dashboard/page.tsx");
  assert.match(read("components/dashboard/BarRows.tsx"), /className="truncate[^"]*" title=\{row\.label\}/);
  assert.match(dashboard, /const selectClass = "min-w-0 max-w-full/);
  assert.match(dashboard, /value=\{classCode\} className=\{selectClass\}/);
});

test("E18: no screen text is smaller than twelve pixels", () => {
  const small = /text-\[(?:9|10|11)px\]|fontSize: (?:9|10|11)\b|font-size: 0\.(?:5|6)\d*rem/;
  for (const root of ["app", "components"]) {
    for (const file of fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) => /\.(tsx|css)$/.test(name))) {
      assert.doesNotMatch(read(`${root}/${file}`), small, `${root}/${file}`);
    }
  }
});
