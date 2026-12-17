import { Space, Tag, Typography } from "antd";

// The conduct score beside a warning result, with the label that puts the student first in line.
export default function ConductScore({ row }: { row: { conduct_score: number | null; review_priority: boolean } }) {
  if (row.conduct_score === null) return <Typography.Text type="secondary">Chưa có điểm rèn luyện</Typography.Text>;
  return <Space size={6}>{row.conduct_score}{row.review_priority && <Tag color="orange">Ưu tiên rà soát</Tag>}</Space>;
}
