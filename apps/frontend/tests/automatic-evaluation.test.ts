// Evaluations run by themselves: after a data update and after saving the thresholds (design of 27/11/2026).
import assert from "node:assert/strict";
import test from "node:test";
import { activeSettingsTab, settingsTabs, SETTINGS_PERMISSIONS } from "../lib/settings-tabs";
import { blocksClick, dimOutside, UNSAVED_ALLOWED, UNSAVED_LOCKED } from "../lib/unsaved-lock";
import { outdatedNotice, recalculationAfterRetry, savedNotice, type WarningRecalculation } from "../lib/warning-recalculation";

const holder = (...permissions: string[]) => (permission: string) => permissions.includes(permission);
const ids = (...permissions: string[]) => settingsTabs(holder(...permissions)).map(tab => tab.id);

test("settings offers data and warning thresholds only", () => {
  assert.deepEqual(ids("data.sync", "academic_warning.policy.manage", "academic_warning.calculate"), ["data", "warning"]);
  assert.deepEqual(ids("data.sync"), ["data"]);
  assert.deepEqual(ids("academic_warning.policy.manage"), ["warning"]);
  assert.deepEqual(ids("academic_warning.calculate"), []);
});

test("the menu shows Settings to anyone who has one of its tabs", () => {
  for (const permission of SETTINGS_PERMISSIONS) assert.equal(settingsTabs(holder(permission)).length, 1, permission);
});

test("the requested tab opens when it is allowed, otherwise the first one", () => {
  const tabs = settingsTabs(holder("data.sync", "academic_warning.policy.manage"));
  assert.equal(activeSettingsTab(tabs, "warning"), "warning");
  assert.equal(activeSettingsTab(tabs, "evaluation"), "data");
  assert.equal(activeSettingsTab([], "data"), "");
});

const done: NonNullable<WarningRecalculation> = { termId: "term", termLabel: "HK02 (2025-2026)", scopeCount: 7, completed: 7, skipped: 0, failed: 0, error: null };

test("saving says which warnings were recalculated", () => {
  assert.deepEqual(savedNotice(5, done), {
    message: "Đã lưu phiên bản 5 và tính lại cảnh báo HK02 (2025-2026) cho 7 nhóm. Kết quả các học kỳ trước không đổi.",
    problem: false, retryTermId: null,
  });
  // A retry finds the groups that already succeeded and skips them.
  assert.match(savedNotice(5, { ...done, completed: 2, skipped: 5 }).message, /cho 7 nhóm/);
});

test("a failed recalculation keeps the saved version and can be tried again", () => {
  assert.deepEqual(savedNotice(5, { ...done, completed: 5, failed: 2, error: "Thiếu kế hoạch đào tạo." }), {
    message: "Đã lưu phiên bản 5. Cảnh báo HK02 (2025-2026) chưa tính lại xong (2/7 nhóm lỗi): Thiếu kế hoạch đào tạo.",
    problem: true, retryTermId: "term",
  });
  assert.deepEqual(savedNotice(5, { ...done, scopeCount: 0, completed: 0, error: "Không tính lại được cảnh báo." }), {
    message: "Đã lưu phiên bản 5. Cảnh báo HK02 (2025-2026) chưa tính lại xong: Không tính lại được cảnh báo.",
    problem: true, retryTermId: "term",
  });
  assert.deepEqual(savedNotice(5, { ...done, termId: null, termLabel: null, scopeCount: 0, completed: 0, error: "Không tính lại được cảnh báo." }), {
    message: "Đã lưu phiên bản 5. Chưa tính lại được cảnh báo: Không tính lại được cảnh báo.",
    problem: true, retryTermId: null,
  });
});

test("saving explains when there is nothing to recalculate", () => {
  assert.deepEqual(savedNotice(5, null), {
    message: "Đã lưu phiên bản 5. Chưa có học kỳ chính nào đã chốt điểm để tính lại cảnh báo.", problem: false, retryTermId: null,
  });
  assert.equal(savedNotice(5, { ...done, scopeCount: 0, completed: 0 }).message,
    "Đã lưu phiên bản 5. HK02 (2025-2026) không có nhóm nào để tính cảnh báo.");
});

test("a retry replaces the outcome and keeps the term", () => {
  const failed = { ...done, completed: 5, failed: 2, error: "Lỗi cũ" };
  assert.deepEqual(recalculationAfterRetry(failed, { ok: true, body: { evaluation: { scopeCount: 7, completed: 2, skipped: 5, failed: 0, results: [] } } }),
    { ...done, completed: 2, skipped: 5 });
  assert.deepEqual(recalculationAfterRetry(failed, { ok: true, body: { scopeCount: 7, completed: 0, skipped: 5, failed: 2, results: [{ status: "failed", errorMessage: "Lỗi mới" }] } }),
    { ...done, completed: 0, skipped: 5, failed: 2, error: "Lỗi mới" });
  assert.deepEqual(recalculationAfterRetry(failed, { ok: false, body: { error: { message: "Không đủ quyền." } } }),
    { ...failed, error: "Không đủ quyền." });
});

/** Just enough of the DOM for the lock: parents, children, attributes and the two selectors it uses. */
class Node {
  parentElement: Node | null = null;
  children: Node[] = [];
  attributes = new Map<string, string>();
  constructor(public tagName: string, attributes: Record<string, string> = {}, ...children: Node[]) {
    for (const [name, value] of Object.entries(attributes)) this.attributes.set(name, value);
    for (const child of children) { child.parentElement = this; this.children.push(child); }
  }
  matches(selector: string) {
    if (selector === "a[href]") return this.tagName === "A" && this.attributes.has("href");
    return this.attributes.has(selector.slice(1, -1));
  }
  closest(selector: string): Node | null { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
  querySelector(selector: string): Node | null {
    for (const child of this.children) { const found = child.matches(selector) ? child : child.querySelector(selector); if (found) return found; }
    return null;
  }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  removeAttribute(name: string) { this.attributes.delete(name); }
}

function screen() {
  const field = new Node("INPUT"), save = new Node("BUTTON"), icon = new Node("SVG");
  save.children.push(icon); icon.parentElement = save;
  const errorLink = new Node("A", { href: "#configuration-error" }), regulation = new Node("A", { href: "/quy-che.pdf" });
  const form = new Node("FORM", { [UNSAVED_ALLOWED]: "" }, field, save, errorLink, regulation);
  const header = new Node("HEADER"), back = new Node("A", { href: "/reports" }), pageTitle = new Node("DIV", {}, back);
  const page = new Node("DIV", {}, pageTitle, form);
  const menuButton = new Node("BUTTON"), menu = new Node("NAV", {}, menuButton);
  const toasts = new Node("DIV", { [UNSAVED_ALLOWED]: "" });
  const column = new Node("DIV", {}, header, page);
  const shell = new Node("DIV", {}, toasts, menu, column);
  const body = new Node("BODY", {}, shell);
  new Node("HTML", {}, new Node("HEAD"), body);
  return { body, shell, column, header, page, pageTitle, back, form, field, save, icon, errorLink, regulation, menu, menuButton, toasts };
}
const blocks = (node: Node) => blocksClick(node as unknown as Element);

test("with unsaved thresholds only the form and messages can be clicked", () => {
  const view = screen();
  for (const node of [view.field, view.save, view.icon, view.errorLink, view.toasts]) assert.equal(blocks(node), false, node.tagName);
  for (const node of [view.menuButton, view.header, view.back, view.page]) assert.equal(blocks(node), true, node.tagName);
});

test("a link that leaves the page is locked even inside the form", () => {
  assert.equal(blocks(screen().regulation), true);
});

test("everything around the form is dimmed, and released afterwards", () => {
  const view = screen();
  const release = dimOutside(view.form as unknown as Element);
  const dimmed = (node: Node) => node.attributes.has(UNSAVED_LOCKED);
  assert.deepEqual([view.menu, view.header, view.pageTitle].map(dimmed), [true, true, true]);
  // Neither the form, what contains it, nor the messages fade.
  assert.deepEqual([view.form, view.page, view.column, view.shell, view.body, view.toasts].map(dimmed), [false, false, false, false, false, false]);
  release();
  assert.deepEqual([view.menu, view.header, view.pageTitle].map(dimmed), [false, false, false]);
});

test("results computed under old rules are announced until they are recalculated", () => {
  assert.deepEqual(outdatedNotice("HK02 2025-2026", null), { message: "Kết quả cảnh báo HK02 2025-2026 đang tính theo quy tắc cũ.", problem: true, canRetry: true });
  const attempt = { termId: "t", termLabel: "HK02 2025-2026", scopeCount: 7, completed: 7, skipped: 0, failed: 0, error: null };
  assert.deepEqual(outdatedNotice("HK02 2025-2026", attempt), { message: "Đã tính lại cảnh báo HK02 2025-2026 theo quy tắc mới cho 7 nhóm.", problem: false, canRetry: false });
  assert.deepEqual(outdatedNotice("HK02 2025-2026", { ...attempt, completed: 5, failed: 2, error: "Thiếu kế hoạch đào tạo." }),
    { message: "Chưa tính lại xong cảnh báo HK02 2025-2026: Thiếu kế hoạch đào tạo.", problem: true, canRetry: true });
});
