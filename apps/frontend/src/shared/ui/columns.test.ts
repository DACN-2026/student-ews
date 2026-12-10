import { describe, expect, it } from "vitest";
import { centerColumn, numberColumn, wideNumberColumn } from "./columns";

const sources = import.meta.glob(["../../features/**/*.tsx", "./*.tsx", "!../../**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

// Headers whose values are short everywhere in the app: figures, codes, terms, dates, tags and actions.
const short = [
  "Lớp", "Mã khóa", "Mã CTĐT", "CTĐT", "Chuyên ngành", "Nhánh", "Mã khung", "Mã diện", "Khối cha", "Cha",
  "Kỳ", "Học kỳ", "Năm học", "Đọc ở kỳ", "Ngày ký", "Thời điểm", "Đăng nhập gần nhất", "Đánh giá lúc", "Điện thoại cập nhật",
  "Phiên bản", "Trạng thái", "Tình trạng", "Phân loại", "Vai trò", "Thao tác", "Mặc định", "Cách tạo", "Cách thêm",
  "Cần đối chiếu", "Đối chiếu", "Phần", "Phần kế hoạch", "Yêu cầu", "Theo kế hoạch", "Khác biệt",
  "Mức", "Mức cảnh báo", "Xếp loại", "Xếp loại (TB TL)", "QĐ cảnh báo", "QĐ của Trường", "Xem xét",
  "Chữ", "Kết quả", "Tích lũy", "Đang học lại", "Đạt", "Còn lại", "Phần chung", "Phần chuyên ngành",
  "TC", "TC tính vào khung", "TC tính vào khung / tốt nghiệp", "TC trung bình / yêu cầu", "TC đạt trung bình / tối thiểu",
];

describe("table columns", () => {
  it("centres short values and keeps long headers to a width of their own", () => {
    for (const column of [centerColumn, numberColumn, wideNumberColumn]) expect(column.align).toBe("center");
    expect(wideNumberColumn.className).toBe("col-wide");
  });

  it("centres every column of short values", () => {
    const left: string[] = [];
    for (const [path, source] of Object.entries(sources)) {
      for (const [, before, title] of source.matchAll(/\{([^{}]*?)\btitle: "([^"]+)"\s*,\s*(?:dataIndex|key|render|width|sorter|fixed|children|filters)\b/g)) {
        if (short.includes(title!) && !/\.\.\.(centerColumn|numberColumn|wideNumberColumn)/.test(before!)) left.push(`${path} · ${title}`);
      }
    }
    expect(left).toEqual([]);
  });
});
