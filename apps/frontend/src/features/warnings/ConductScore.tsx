import { Typography } from "antd";

export default function ConductScore({ row }: { row: { conduct_score: number | null; conduct_priority: boolean } }) {
  if (row.conduct_score === null) return <Typography.Text type="secondary">Chưa có điểm rèn luyện</Typography.Text>;
  // The score behind "Ưu tiên rà soát" wears the label's colour, so the two are read together.
  return row.conduct_priority ? <span className="conduct-priority">{row.conduct_score}</span> : <>{row.conduct_score}</>;
}
