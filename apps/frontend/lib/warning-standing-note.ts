/** The sentence under a rule checked against the academic-standing records; null for other rules. */
export function standingEvidenceNote(ruleCode: string, changed: boolean): string | null {
  const registration = ruleCode.includes("NO_REGISTRATION") || ruleCode === "EARLY_MISSING_TERM_DATA";
  if (!registration && !ruleCode.startsWith("ACADEMIC_")) return null;
  if (changed) return "Thông tin đăng ký, kết quả học tập hoặc quyết định của kỳ xét đã thay đổi. Kiểm tra thay đổi rồi thực hiện đánh giá lại cảnh báo.";
  return registration
    ? "Kiểm tra thông tin đăng ký và quyết định có hiệu lực trong kỳ xét. Số liệu trùng khớp chưa xác nhận lý do sinh viên không đăng ký; CVHT cần liên hệ sinh viên để làm rõ."
    : "Đối chiếu kết quả học vụ và quyết định có hiệu lực trong kỳ xét. Số liệu trùng khớp chưa phải quyết định của Trường.";
}
