import { expect, it } from "vitest";
import { foldText } from "./text";

it("bỏ dấu và chữ hoa để tìm được tên gõ không dấu", () => {
  expect(foldText("Nguyễn Văn Đạt")).toBe("nguyen van dat");
  expect(foldText("TRẦN THỊ HỒNG")).toBe("tran thi hong");
  // Tên gõ tổ hợp (NFD) cho cùng kết quả.
  expect(foldText("Đỗ Đức".normalize("NFD"))).toBe("do duc");
});
