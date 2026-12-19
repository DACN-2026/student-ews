import { Tag } from "antd";
import type { StudentActivity } from "./api";
import { upcoming } from "./format";

// What one activity counts as for the student; an open one counts neither way.
export default function ActivityOutcome({ row }: { row: StudentActivity }) {
  if (upcoming(row.ended_at)) return <Tag>Chưa diễn ra</Tag>;
  if (!row.attendance_recorded) return <Tag>Chưa điểm danh</Tag>;
  return row.joined ? <Tag color="green">Đã tham gia</Tag> : <Tag>Không tham gia</Tag>;
}
