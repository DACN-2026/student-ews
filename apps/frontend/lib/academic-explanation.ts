import { decimal } from "./format-number";

const NUMBER = String.raw`(\d+(?:\.\d+)?)`;
const gpa = (value: string) => decimal(Number(value));
const percent = (value: string) => `${String(Math.round(Number(value) * 1000) / 10).replace(".", ",")}%`;

/** Saved GPA and ratio sentences were written with raw numbers; each shape is rewritten, other numbers stay. */
const NUMERIC_SENTENCES: Array<[RegExp, (...found: string[]) => string]> = [
  [new RegExp(String.raw`khoảng cảnh báo sớm \[${NUMBER}, ${NUMBER}\); đây là advisory, không phải ngưỡng QĐ600\.`, "g"),
    (_, from, to) => `khoảng cảnh báo sớm (từ ${gpa(from)} đến dưới ${gpa(to)}). Đây là mức theo dõi của hệ thống, không phải ngưỡng QĐ600.`],
  [new RegExp(String.raw`(GPA (?:học kỳ|tích lũy)) giảm từ ${NUMBER} xuống ${NUMBER}`, "g"),
    (_, label, from, to) => `${label} giảm từ ${gpa(from)} xuống ${gpa(to)}`],
  [new RegExp(String.raw`(GPA (?:học kỳ|tích lũy)) ${NUMBER} (không thấp hơn|thấp hơn|được so với) (ngưỡng(?: theo dõi nội bộ)?) ${NUMBER}`, "g"),
    (_, label, value, verb, threshold, limit) => `${label} ${gpa(value)} ${verb} ${threshold} ${gpa(limit)}`],
  [new RegExp(String.raw`Tham khảo GPA tích lũy ${NUMBER},`, "g"), (_, value) => `Tham khảo GPA tích lũy ${gpa(value)},`],
  [new RegExp(String.raw`Tỷ lệ tín chỉ không đạt ${NUMBER} (không lớn hơn|lớn hơn) ngưỡng ${NUMBER}`, "g"),
    (_, value, verb, limit) => `Tỷ lệ tín chỉ không đạt ${percent(value)} ${verb} ngưỡng ${percent(limit)}`],
];

/** Translate technical wording in saved academic explanations without modifying stored evidence. */
export function academicExplanation(text: string) {
  return NUMERIC_SENTENCES.reduce((result, [shape, rewrite]) => result.replace(shape, rewrite), text)
    .replace(/Kết quả đạt\/không đạt dùng isPass của API Trường;[^]*?hoặc tính lại GPA\./g, "Hãy hỏi sinh viên về việc thi bổ sung hoặc học lại.")
    .replace(/Từ 2 kỳ cần ưu tiên hỗ trợ; không đếm [^.]*\./g, "Từ 2 kỳ cần ưu tiên hỗ trợ.")
    // Stored evidence keeps the regulation's wording; on screen it must not read as a dismissal already made.
    .replace(/Thuộc diện buộc thôi học, cần xét\./g, "Cần xét thôi học; đây chưa phải quyết định thôi học.")
    .replace(/Dự kiến thuộc diện buộc thôi học nếu tính cả kỳ chưa có quyết định\./g,
      "Có thể bị xét thôi học nếu tính cả kỳ chưa có quyết định; đây chưa phải quyết định thôi học.")
    .replace(/thuộc diện buộc thôi học theo TB 1270, cần xét\./g, "cần xét thôi học theo TB 1270; đây chưa phải quyết định thôi học.")
    .replace(/khoảng cảnh báo sớm advisory\./g, "khoảng cảnh báo sớm.")
    .replace(/Advisory near-threshold không thể đánh giá khi rule GPA tích lũy nền chưa được đánh giá\./g,
      "Chưa xét được mức tiệm cận vì chưa đối chiếu được GPA tích lũy.")
    .replace(/\b(?:MISSING_RULE|UNKNOWN_REQUIREMENT):\s*/g, "")
    .replace(/\bisPass của API Trường\b/gi, "kết quả đạt hoặc không đạt do Trường ghi nhận")
    .replace(/\bisPass\b/gi, "kết quả đạt hoặc không đạt")
    .replace(/theo API(?: Trường)?\b/g, "theo kết quả do Trường ghi nhận")
    .replace(/từ API(?: Trường)?\b/g, "từ hệ thống đào tạo của Trường")
    .replace(/dữ liệu API(?: Trường)?\b/g, "dữ liệu của Trường")
    .replace(/\bAPI Trường\b/g, "hệ thống đào tạo của Trường")
    .replace(/\bAPI chưa có\b/g, "Hệ thống đào tạo của Trường chưa ghi nhận")
    .replace(/semantics nguồn/g, "cách ghi nhận dữ liệu của Trường")
    .replace(/lượt vắng thi VT\b/g, "lượt vắng thi")
    .replace(/\bTB 1270\b/g, "Thông báo 1270");
}
