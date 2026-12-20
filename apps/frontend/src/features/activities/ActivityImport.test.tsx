import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { actionLabels, entityLabels } from "../access/auditLabels";
import ActivityImport from "./ActivityImport";
import { mergePages } from "./mergePages";

const page = (total: number, ...data: unknown[]) => JSON.stringify({ total, data });
const preview = { activities: 1, participations: 2, evidence: 0, replaced: 5, errors: [], confirmed: false };

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

function mount(answer: object = preview) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(url.endsWith("/confirm") ? { ...answer, confirmed: true } : answer), { headers: { "Content-Type": "application/json" } });
  });
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><ActivityImport onClose={() => {}} /></ConfigProvider></QueryClientProvider>);
  return { calls, invalidate };
}
function choose(list: string, ...contents: string[]) {
  fireEvent.change(screen.getByLabelText(`Tệp ${list}`), { target: { files: contents.map((text, index) => new File([text], `${list}-${index + 1}.json`)) } });
}
async function chooseAll() {
  choose("Hoạt động", JSON.stringify([{ activity_id: 1 }]));
  choose("Tham gia", page(2, { participation_id: 1 }), page(2, { participation_id: 2 }));
  choose("Minh chứng", "[]");
  await waitFor(() => expect(screen.getByRole("button", { name: "Xem trước" })).toBeEnabled());
}
const confirmButton = () => screen.getByRole("button", { name: "Xác nhận nhập" });

it("joins the pages of a list and refuses a list with a page missing", () => {
  expect(mergePages([page(3, 1, 2), page(3, 3)])).toEqual([1, 2, 3]);
  expect(mergePages(["[1]", "[2]"])).toEqual([1, 2]);
  expect(() => mergePages([page(3, 1, 2)])).toThrow("Tệp chưa đủ: có 2/3 dòng. Chọn đủ các trang.");
  expect(() => mergePages(["activity_id,name"])).toThrow("Không đọc được file JSON.");
  expect(() => mergePages(['{"rows":[]}'])).toThrow("Không đọc được file JSON.");
});

it("previews the three lists before they can be imported", async () => {
  const { calls, invalidate } = mount();
  expect(screen.getByRole("button", { name: "Xem trước" })).toBeDisabled();
  await chooseAll();
  expect(screen.getByText("Tham gia-1.json, Tham gia-2.json")).toBeInTheDocument();
  expect(confirmButton()).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  expect(await screen.findByText("1 hoạt động, 2 lượt tham gia, 0 minh chứng.")).toBeInTheDocument();
  expect(screen.getByText("Thay 5 lượt tham gia đang lưu của các học kỳ trong tệp.")).toBeInTheDocument();
  expect(calls).toEqual([{ url: "/api/v1/activities/imports/preview", body: {
    activities: [{ activity_id: 1 }], participations: [{ participation_id: 1 }, { participation_id: 2 }], evidence: [],
  } }]);
  fireEvent.click(confirmButton());
  expect(await screen.findByText("Đã nhập dữ liệu hoạt động.")).toBeInTheDocument();
  expect(calls[1].url).toBe("/api/v1/activities/imports/confirm");
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["academic-warnings"] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["activities"] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["student-activities"] });
  expect(confirmButton()).toBeDisabled();
  // The change log shows what the import writes to it, not the codes.
  expect(entityLabels.activity_import).toBe("Dữ liệu hoạt động");
  expect(actionLabels.import_replace).toBe("Nhập thay thế");
});

it("keeps the confirmation locked while the preview has a bad row", async () => {
  mount({ ...preview, errors: [{ row: 3, message: "Tham gia: MSSV chưa có hồ sơ." }] });
  await chooseAll();
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  expect(await screen.findByText("Tham gia: MSSV chưa có hồ sơ. (dòng 3)")).toBeInTheDocument();
  expect(confirmButton()).toBeDisabled();
});

it("drops the preview when a file changes and names what is wrong with it", async () => {
  mount();
  await chooseAll();
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  await waitFor(() => expect(confirmButton()).toBeEnabled());
  choose("Tham gia", page(2, { participation_id: 1 }));
  expect(await screen.findByText("Tệp chưa đủ: có 1/2 dòng. Chọn đủ các trang.")).toBeInTheDocument();
  expect(screen.queryByText(/lượt tham gia, 0 minh chứng/)).not.toBeInTheDocument();
  expect(confirmButton()).toBeDisabled();
  expect(screen.getByRole("button", { name: "Xem trước" })).toBeDisabled();
});
