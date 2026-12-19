import { Typography } from "antd";

// The activities the student joined out of those held by the time of the run.
export default function ActivityCount({ row }: { row: { activity_held: number; activity_joined: number; activity_priority: boolean } }) {
  if (row.activity_held === 0) return <Typography.Text type="secondary">Chưa có dữ liệu hoạt động</Typography.Text>;
  const count = `${row.activity_joined}/${row.activity_held}`;
  // The count behind "Ưu tiên rà soát" wears the label's colour, like the conduct score.
  return row.activity_priority ? <span className="conduct-priority">{count}</span> : <>{count}</>;
}
