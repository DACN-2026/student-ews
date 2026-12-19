import { Table, Tag, type TableProps } from "antd";
import { centerColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";
import type { StudentActivity } from "./api";
import { activityDate, attendanceName, evidenceName, reviewName, upcoming } from "./format";

function outcome(row: StudentActivity) {
  if (upcoming(row.ended_at)) return <Tag>Chưa diễn ra</Tag>;
  if (!row.attendance_recorded) return <Tag>Chưa điểm danh</Tag>;
  return row.joined ? <Tag color="green">Đã tham gia</Tag> : <Tag>Không tham gia</Tag>;
}

// Every activity of a term and what one student did in it, on the profile tab and in the review dialog.
export default function ActivityTable({ items, loading, scroll }: { items: StudentActivity[]; loading: boolean; scroll: TableProps["scroll"] }) {
  return <Table<StudentActivity>
    size="small"
    rowKey="activity_id"
    loading={loading}
    dataSource={items}
    pagination={false}
    scroll={scroll}
    locale={{ emptyText: "Chưa có dữ liệu hoạt động" }}
    columns={[
      { title: "Hoạt động", dataIndex: "name" },
      { ...centerColumn, title: "Ngày", dataIndex: "ended_at", render: activityDate },
      { ...centerColumn, title: "Đăng ký", key: "registration", render: (_, row) => row.registration_status ? reviewName(row.registration_status) : "Không đăng ký" },
      { ...centerColumn, title: "Có mặt", key: "attendance", render: (_, row) => attendanceName(row, row) },
      { ...centerColumn, title: "Minh chứng", key: "evidence", render: (_, row) => evidenceName(row) },
      { ...centerColumn, title: <>Kết quả <InfoHint label="Kết quả tính thế nào" text="Đã tham gia là có mặt và minh chứng đã duyệt hoặc đang chờ duyệt." /></>, key: "outcome", render: (_, row) => outcome(row) },
    ]}
  />;
}
