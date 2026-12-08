import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { academicExplanation } from "../lib/academic-explanation";
import { warningSequenceText, type StudentWarningSequenceView } from "../lib/warning-sequence";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("the contact button names the action, so it is not read as already done", () => {
  const button = read("components/warnings/ContactButton.tsx");
  assert.match(button, />Đánh dấu đã liên hệ<\/button>/);
  assert.doesNotMatch(button, />Đã liên hệ<\/button>/);
});

test("the whole list is the students to contact; \"Cần chú ý\" is only the name of one level", () => {
  for (const file of ["components/warnings/WarningQueueTab.tsx", "components/warnings/WarningClassesTab.tsx",
    "app/(dashboard)/reports/page.tsx", "components/dashboard/ContactToday.tsx", "lib/profile-attention.ts"]) {
    assert.doesNotMatch(read(file), /sinh viên(?: nào)? cần chú ý|danh sách cần chú ý/i, file);
  }
  assert.match(read("lib/warning-queue.ts"), /sinh viên cần liên hệ/);
  assert.match(read("app/(dashboard)/reports/page.tsx"), /sinh viên cần liên hệ/);
});

test("the saved note on a missed exam tells what to do, without the words of the developers", () => {
  assert.equal(
    academicExplanation("Kỳ xét ghi nhận 1 lượt vắng thi VT (3 tín chỉ). Kết quả đạt/không đạt dùng isPass của API Trường; VT là thông tin vắng thi, không phải dấu hiệu thiếu dữ liệu. Theo dõi việc thi bổ sung hoặc học lại theo kết quả nguồn; không tự đổi VT thành điểm F/0 hoặc tính lại GPA."),
    "Kỳ xét ghi nhận 1 lượt vắng thi (3 tín chỉ). Hãy hỏi sinh viên về việc thi bổ sung hoặc học lại.");
});

test("the saved note on the warning chain is not read as a dismissal already made", () => {
  const saved = "Chuỗi cảnh báo: 2 lần theo quyết định. TB 1270/TB-ĐHĐL (06/08/2025) nêu từ 2 học kỳ liên tiếp. Từ 2 kỳ cần ưu tiên hỗ trợ; không đếm màu cảnh báo nội bộ hoặc các lần chạy lại cùng kỳ.";
  const start = "Chuỗi cảnh báo: 2 lần theo quyết định. Thông báo 1270/TB-ĐHĐL (06/08/2025) nêu từ 2 học kỳ liên tiếp. Từ 2 kỳ cần ưu tiên hỗ trợ.";
  assert.equal(academicExplanation(`${saved} Thuộc diện buộc thôi học, cần xét.`), `${start} Cần xét thôi học; đây chưa phải quyết định thôi học.`);
  assert.equal(academicExplanation(`${saved} Dự kiến thuộc diện buộc thôi học nếu tính cả kỳ chưa có quyết định.`),
    `${start} Có thể bị xét thôi học nếu tính cả kỳ chưa có quyết định; đây chưa phải quyết định thôi học.`);
  assert.equal(academicExplanation("Hai kỳ chính liền nhau không đăng ký học phần và chưa có quyết định nghỉ hợp lệ: thuộc diện buộc thôi học theo TB 1270, cần xét."),
    "Hai kỳ chính liền nhau không đăng ký học phần và chưa có quyết định nghỉ hợp lệ: cần xét thôi học theo Thông báo 1270; đây chưa phải quyết định thôi học.");
});

test("the evidence in the student panel is shown through the plain wording", () => {
  assert.match(read("components/warnings/WarningCaseReasons.tsx"), /\{warningReasonSummary\(reason\)\}/);
});

test("the profile card says the student is to be considered, not dismissed", () => {
  const badge = (official: number, provisional: number) => warningSequenceText({
    sequence: { official, provisional, level: official + provisional, threshold: 2, status: "DISMISSAL_RISK", endTermOutcome: null },
    lastIssuedTermLabel: "HK02 2025-2026", evaluatedTermLabel: "HK02 2025-2026", insufficientTermLabels: [], appealedTermLabels: [],
  } satisfies StudentWarningSequenceView).badge;
  assert.equal(badge(2, 0), "Cần xét thôi học (chưa phải quyết định thôi học)");
  assert.equal(badge(1, 1), "Có thể bị xét thôi học (chưa phải quyết định thôi học)");
});
