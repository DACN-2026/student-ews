import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatDate } from "../lib/dates";
import { conductTone } from "../lib/student-profile";
import { formatWarningHistoryEvent } from "../lib/warning-history";

const source = (path: string) => readFileSync(path, "utf8");
const profile = source("app/(dashboard)/students/[id]/page.tsx");

test("a date always has two digits for the day and the month", () => {
  assert.equal(formatDate("2026-04-03T12:00:00"), "03/04/2026");
});

test("the support log names risk levels as the rest of the profile does", () => {
  const event = { id: "1", eventType: "RISK_STATUS_CHANGED", createdAt: "2026-04-03T12:00:00Z", details: { from: "NORMAL", to: "VERIFY_REQUIRED" } };
  assert.equal(formatWarningHistoryEvent(event as never).detail, "Cần xác minh (lần đánh giá trước: Chưa ghi nhận nguy cơ)");
});

test("the conduct colour follows the classification, and none is neutral", () => {
  assert.match(conductTone("Xuất sắc").box, /emerald/);
  assert.match(conductTone("Tốt").box, /emerald/);
  assert.match(conductTone("Khá").box, /lime/);
  assert.match(conductTone("Trung bình").box, /amber/);
  assert.match(conductTone("Yếu").box, /red/);
  assert.match(conductTone("Kém").box, /red/);
  assert.match(conductTone(null).box, /slate/);
});

test("the early warning is 'học tập'; 'học vụ' is kept for the School's decisions", () => {
  assert.match(source("lib/student-profile.ts"), /\["warnings", "Cảnh báo học tập"\]/);
  assert.match(profile, /Các quyết định học vụ, khen thưởng, kỷ luật, cảnh báo học vụ/);
});

test("small text on the profile is dark enough to read", () => {
  assert.doesNotMatch(profile, /text-slate-400 block|font-bold text-slate-400|text-xs text-slate-400">Dữ liệu|text-emerald-600/);
  assert.doesNotMatch(source("components/warnings/StudentWarningWorkspace.tsx"), /text-lime-600"><span/);
});

test("accessible names say what the control shows", () => {
  assert.match(source("components/ui/SlideOverDrawer.tsx"), /aria-label="Đóng bảng chi tiết"/);
  // A label on these cards would hide the credits, the threshold and the check from a screen reader.
  assert.doesNotMatch(source("components/warnings/WarningVerification.tsx"), /aria-label="(Tín chỉ còn nợ|Thiếu so với lộ trình)/);
  assert.match(source("components/students/ProfileFigures.tsx"), /<span className="sr-only">\. Xem điểm rèn luyện<\/span>/);
});

test("keyboard users can skip the menu, and the browser tab names the student", () => {
  const shell = source("components/DashboardShell.tsx");
  assert.match(shell, /href="#noi-dung"/);
  assert.match(shell, /<main id="noi-dung" tabIndex=\{-1\}/);
  assert.match(profile, /document\.title = `\$\{/);
});

test("the small controls of a student record are tall enough for a thumb", () => {
  for (const path of ["app/(dashboard)/students/[id]/page.tsx", "components/students/TermTranscript.tsx", "components/students/NeedsActionPanel.tsx",
    "components/warnings/StudentTermSignalsCard.tsx", "components/warnings/StudentWarningSequenceCard.tsx"]) {
    assert.match(source(path), /max-md:min-h-11/, path);
  }
});
