import { catalogs } from "../catalog/catalogConfig";

// Vietnamese names of the codes written to the change log. Read by the system log and by the change
// history of a student.
export const entityLabels: Record<string, string> = {
  account: "Tài khoản",
  advisor_assignment: "Phân công GVCN",
  student: "Hồ sơ sinh viên",
  student_note: "Ghi chú sinh viên",
  student_decision: "Quyết định sinh viên",
  student_tuition_exemption: "Miễn giảm học phí",
  student_conduct_score: "Điểm rèn luyện",
  activity_import: "Dữ liệu hoạt động",
  student_course_registration: "Đăng ký học phần",
  student_course_recognition: "Công nhận học phần",
  student_course_score: "Điểm học phần",
  student_term_result: "Kết quả học kỳ",
  academic_term_scores: "Chốt điểm học kỳ",
  course: "Học phần",
  curriculum: "CTĐT",
  curriculum_progress_run: "Đợt kiểm tra khung CTĐT",
  academic_warning_criteria_set: "Bộ tiêu chí cảnh báo",
  academic_warning_run: "Đợt đánh giá cảnh báo",
  academic_warning_result: "Kết quả cảnh báo",
  academic_warning_assessment: "Kết quả cảnh báo theo học kỳ",
  conduct_warning_criteria_set: "Bộ tiêu chí rèn luyện",
  conduct_warning_run: "Đợt đánh giá rèn luyện",
  conduct_warning_assessment: "Xem xét cảnh báo rèn luyện",
  report_export: "Xuất báo cáo (học kỳ)",
  ...Object.fromEntries(catalogs.map((item) => ["catalog." + item.resource, "Danh mục " + item.label.toLowerCase()])),
};
export const actionLabels: Record<string, string> = {
  create: "Tạo", update: "Sửa", delete: "Xóa", copy: "Sao chép", reset_password: "Đặt lại mật khẩu", set_current: "Đặt kỳ hiện tại",
  import: "Nhập", import_create: "Nhập mới", import_update: "Nhập cập nhật", import_replace: "Nhập thay thế", import_overview: "Nhập hồ sơ tổng quan", import_detail: "Nhập hồ sơ chi tiết",
  update_contacts: "Cập nhật liên hệ", mark_absent_from_class: "Đánh dấu không còn trong lớp", finalize: "Chốt điểm", reopen: "Mở lại điểm", purge: "Xóa vĩnh viễn",
  submit: "Gửi duyệt", approve: "Duyệt", return: "Trả lại", publish: "Ban hành", archive_superseded: "Lưu trữ bản cũ", resolve: "Xử lý vấn đề",
  mapping: "Ánh xạ", mapping_quick: "Ánh xạ nhanh", plan_mapping: "Ánh xạ kế hoạch", standard_course_link: "Liên kết học phần chuẩn",
  study_plan_backfill: "Bổ sung kế hoạch học kỳ", review: "Xem xét",
  statistics: "Báo cáo thống kê", statistics_students: "Danh sách SV theo chỉ số", curriculum: "Thống kê theo khung CTĐT", curriculum_students: "Danh sách SV theo khung CTĐT", student_report: "Báo cáo sinh viên",
};
export const label = (labels: Record<string, string>, code: string) => labels[code] ?? code;
