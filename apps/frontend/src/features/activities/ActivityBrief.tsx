import { useQuery } from "@tanstack/react-query";
import { Table } from "antd";
import LoadError from "../../shared/ui/LoadError";
import { centerColumn } from "../../shared/ui/columns";
import ActivityOutcome from "./ActivityOutcome";
import { studentActivities, type StudentActivity } from "./api";
import { activityDate } from "./format";

// The activities behind a student's figure, read without leaving the page. The profile tab has the rest.
export default function ActivityBrief({ studentId, termId }: { studentId: string; termId?: number }) {
  const activities = useQuery({ queryKey: ["student-activities", studentId, termId], queryFn: () => studentActivities(studentId, termId) });
  if (activities.isError) return <LoadError error={activities.error} onRetry={() => void activities.refetch()} />;
  return <Table<StudentActivity>
    size="small"
    rowKey="activity_id"
    loading={activities.isPending}
    dataSource={activities.data?.items ?? []}
    pagination={false}
    scroll={{ y: 240 }}
    locale={{ emptyText: "Chưa có dữ liệu hoạt động" }}
    columns={[
      { title: "Hoạt động", dataIndex: "name" },
      { ...centerColumn, width: 110, title: "Ngày", dataIndex: "ended_at", render: activityDate },
      { ...centerColumn, width: 150, title: "Kết quả", key: "outcome", render: (_, row) => <ActivityOutcome row={row} /> },
    ]}
  />;
}
