import { expect, it } from "vitest";
import { ApiClientError, retryQuery } from "./client";

// A refused request gets the same answer the next time, so only failures that may pass are repeated.
it("does not repeat a request the server refused", () => {
  expect(retryQuery(0, new ApiClientError("Không tìm thấy sinh viên.", "not_found", undefined, 404))).toBe(false);
  expect(retryQuery(0, new ApiClientError("Không kết nối được tới dịch vụ.", "network_error"))).toBe(true);
  expect(retryQuery(0, new ApiClientError("Lỗi máy chủ.", "request_failed", undefined, 503))).toBe(true);
  expect(retryQuery(3, new ApiClientError("Lỗi máy chủ.", "request_failed", undefined, 503))).toBe(false);
});
