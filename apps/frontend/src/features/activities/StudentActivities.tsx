import { useQuery } from "@tanstack/react-query";
import { Select, Space, Table, Tag } from "antd";
import { studentActivities, type StudentActivity } from "./api";
import { termName } from "../warnings/api";
import { centerColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";
import LoadError from "../../shared/ui/LoadError";
import { activityDate, attendanceName, evidenceName, reviewName, upcoming } from "./format";

function outcome(row: StudentActivity) {
  if (upcoming(row.ended_at)) return <Tag>Chưa diễn ra</Tag>;
  if (!row.attendance_recorded) return <Tag>Chưa điểm danh</Tag>;
  return row.joined ? <Tag color="green">Đã tham gia</Tag> : <Tag>Không tham gia</Tag>;
}

// Tab "Hoạt động" of the 360 profile: every activity of a term and what the student did in it.
export default function StudentActivities({ studentId, termId, onTermChange }: { studentId: string; termId?: number; onTermChange: (id: number) => void }) {
  const activities = useQuery({ queryKey: ["student-activities", studentId, termId], queryFn: () => studentActivities(studentId, termId) });
  if (activities.isError) return <LoadError error={activities.error} onRetry={() => void activities.refetch()} />;
  return <Space orientation="vertical" size="middle" className="w-full">
    <div className="catalog-toolbar">
      <Select className="catalog-filter" aria-label="Học kỳ hoạt động" prefix="Học kỳ" placeholder="Chọn" loading={activities.isPending}
        value={activities.data?.term?.academic_term_id} onChange={onTermChange}
        options={(activities.data?.terms ?? []).map((term) => ({ value: term.academic_term_id, label: termName(term) }))} />
    </div>
    <div className="catalog-table-scroll"><Table<StudentActivity>
      size="small"
      rowKey="activity_id"
      loading={activities.isPending}
      dataSource={activities.data?.items ?? []}
      pagination={false}
      scroll={{ x: 800 }}
      locale={{ emptyText: "Chưa có dữ liệu hoạt động" }}
      columns={[
        { title: "Hoạt động", dataIndex: "name" },
        { ...centerColumn, title: "Ngày", dataIndex: "ended_at", render: activityDate },
        { ...centerColumn, title: "Đăng ký", key: "registration", render: (_, row) => row.registration_status ? reviewName(row.registration_status) : "Không đăng ký" },
        { ...centerColumn, title: "Có mặt", key: "attendance", render: (_, row) => attendanceName(row, row) },
        { ...centerColumn, title: "Minh chứng", key: "evidence", render: (_, row) => evidenceName(row) },
        { ...centerColumn, title: <>Kết quả <InfoHint label="Kết quả tính thế nào" text="Đã tham gia là có mặt và minh chứng đã duyệt hoặc đang chờ duyệt." /></>, key: "outcome", render: (_, row) => outcome(row) },
      ]}
    /></div>
  </Space>;
}
