import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Space, Table, Typography } from "antd";
import { Link } from "react-router";
import { studentConductScores, type ConductScore } from "./api";
import { conductDetailPath, conductValue, labels, scoreKeys } from "./ConductScoresPage";
import { centerColumn, wideNumberColumn } from "../../shared/ui/columns";

export default function StudentConductScores({ studentId }: { studentId: string }) {
  const scores = useQuery({ queryKey: ["conduct-scores", "student", studentId], queryFn: () => studentConductScores(studentId) });
  return <Space orientation="vertical" size="middle" className="w-full">
    {scores.isError && <Alert type="error" showIcon title={scores.error.message} action={<Button onClick={() => void scores.refetch()}>Thử lại</Button>} />}
    <Link to={`/ren-luyen/${encodeURIComponent(studentId)}`}>Xem chi tiết điểm rèn luyện</Link>
    <div className="catalog-table-scroll"><Table<ConductScore>
      size="small"
      rowKey="id"
      loading={scores.isPending}
      dataSource={scores.data?.items ?? []}
      pagination={false}
      scroll={{ x: 700 }}
      locale={{ emptyText: "Chưa có điểm rèn luyện." }}
      columns={[
        { ...centerColumn, title: "Kỳ", key: "term", render: (_, row) => <Link to={conductDetailPath(row)}>{row.year_study} / {row.term_id}</Link> },
        { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
        ...scoreKeys.map((key) => ({ ...wideNumberColumn, title: labels[key], key, render: (_: unknown, row: ConductScore) => conductValue(row.source_data[key]) })),
      ]}
    /></div>
    <Typography.Text type="secondary">Chưa có điểm khác với 0 điểm. Lớp là lớp ghi trên kết quả, có thể khác lớp hiện tại.</Typography.Text>
  </Space>;
}
