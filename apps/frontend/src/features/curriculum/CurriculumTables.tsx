import { Space, Statistic, Table, Tag, Button } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { Detail, Item, Issue } from "./api";
import { centerColumn, numberColumn } from "../../shared/ui/columns";
import { trackLabel } from "../progress/CurriculumProgressPage";
export const labels: Record<string, string> = {
  FRAMEWORK: "Khung chương trình",
  APPLIED: "CTĐT áp dụng",
  PLAN: "Kế hoạch học kỳ",
  COURSES: "Học phần",
};
export const statusLabels: Record<string, string> = {
  DRAFT: "Bản nháp",
  IN_REVIEW: "Đang duyệt",
  APPROVED: "Đã duyệt",
  PUBLISHED: "Đã công bố",
  ARCHIVED: "Đã lưu trữ",
};
const statusColors: Record<string, string> = {
  DRAFT: "default",
  IN_REVIEW: "gold",
  APPROVED: "blue",
  PUBLISHED: "green",
  ARCHIVED: "purple",
};
export const StatusTag = ({ status }: { status: string }) => (
  <Tag color={statusColors[status]}>{statusLabels[status] ?? status}</Tag>
);
// A clone of the common part (SPEC 18) marks copied, own and edited copied rows.
export const originLabels: Record<string, string> = {
  DIRECT: "Trực tiếp",
  INHERITED: "Từ phần chung",
  REPLACED: "Chuyên ngành",
  ADJUSTED: "Đã điều chỉnh",
};
const originColors: Record<string, string> = {
  INHERITED: "default",
  REPLACED: "blue",
  ADJUSTED: "gold",
};
export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Không thể xử lý dữ liệu.";
export const itemColumns: ColumnsType<Item> = [
  {
    ...numberColumn, title: "Kỳ",
    dataIndex: "semester",
    width: 65,
    render: (v: number) => v || "—",
  },
  { title: "Mã học phần", dataIndex: "course_code" },
  { title: "Tên học phần", dataIndex: "course_name" },
  { ...numberColumn, title: "TC", dataIndex: "credits", width: 65 },
  {
    ...centerColumn, title: "Yêu cầu",
    dataIndex: "requirement",
    render: (v: string) => (v === "REQUIRED" ? "Bắt buộc" : "Tự chọn"),
  },
  { ...centerColumn, title: "Khối", dataIndex: "block_code" },
  { ...centerColumn, title: "Chuyên ngành", dataIndex: "track", render: (value: string | null) => value ? trackLabel[value] ?? value : "" },
  {
    ...centerColumn, title: "Cách thêm",
    dataIndex: "origin",
    render: (v: string) => (
      <Tag color={originColors[v]}>{originLabels[v] ?? v}</Tag>
    ),
  },
  {
    title: "Không tích lũy",
    dataIndex: "is_non_accumulating",
    render: (v: boolean) => (v ? "Có" : ""),
  },
];
export function CreditSummary({ detail }: { detail: Pick<Detail, "totals"> }) {
  return (
    <Space wrap size="large">
      <Statistic title="TC cung cấp" value={detail.totals.offered} />
      <Statistic
        title="TC bắt buộc sau loại môn không tích lũy"
        value={detail.totals.required}
      />
      <Statistic
        title="TC tự chọn cung cấp"
        value={detail.totals.elective_offered}
      />
      <Statistic
        title="TC phải chọn"
        value={detail.totals.required_to_select ?? "Chưa xác định"}
      />
      <Statistic
        title="TC không tích lũy"
        value={detail.totals.non_accumulating}
      />
    </Space>
  );
}

const issueStates: Record<string, string> = { OPEN: "Chưa xử lý", RESOLVED: "Đã xử lý", WAIVED_WITH_REASON: "Đã xác nhận" };

export function IssueTable({
  issues,
  resolve,
}: {
  issues: Issue[];
  resolve?: (i: Issue) => void;
}) {
  return (
    <Table<Issue>
      rowKey="key"
      dataSource={issues}
      pagination={{ pageSize: 10 }}
      columns={[
        {
          ...centerColumn, title: "Mức",
          dataIndex: "severity",
          render: (v: string) => (
            <Tag color={v === "BLOCKER" ? "red" : "orange"}>{v === "BLOCKER" ? "Phải sửa" : "Cảnh báo"}</Tag>
          ),
        },
        { title: "Nội dung", dataIndex: "message" },
        { ...centerColumn, title: "Trạng thái", dataIndex: "status", render: (v: string) => issueStates[v] ?? v },
        { title: "Lý do", dataIndex: "reason" },
        {
          ...centerColumn, title: "",
          render: (_, i) =>
            resolve && i.severity !== "BLOCKER" && i.status === "OPEN" ? (
              <Button onClick={() => resolve(i)}>Xác nhận cảnh báo</Button>
            ) : null,
        },
      ]}
    />
  );
}
