import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Space, Table, Typography } from "antd";
import { Link } from "react-router";
import { studentRegistrationTerms } from "./api";
import ComparisonBadge from "./ComparisonBadge";
import { registrationDetailPath } from "./CourseRegistrationsPage";

export default function StudentRegistrationTerms({ studentId }: { studentId: string }) {
  const terms = useQuery({ queryKey: ["course-registrations", "terms", studentId], queryFn: () => studentRegistrationTerms(studentId) });
  return <Space orientation="vertical" size="middle" className="w-full">
    {terms.isError && <Alert type="error" showIcon title={terms.error.message} action={<Button onClick={() => void terms.refetch()}>Thử lại</Button>} />}
    <Link to={`/dang-ky-hoc-phan/${encodeURIComponent(studentId)}`}>Xem chi tiết đăng ký học phần</Link>
    <div className="catalog-table-scroll"><Table
      size="small"
      rowKey="academic_term_id"
      loading={terms.isPending}
      dataSource={terms.data?.terms ?? []}
      pagination={false}
      scroll={{ x: 700 }}
      locale={{ emptyText: "Chưa có dữ liệu đăng ký học phần." }}
      columns={[
        { title: "Kỳ", key: "term", render: (_, row) => <Link to={registrationDetailPath(row)}>{row.year_study} / {row.term_code}</Link> },
        { title: "Số môn", dataIndex: "course_count" },
        { title: "TC đăng ký tích lũy", dataIndex: "accumulating_credits" },
        { title: "TC đăng ký không tích lũy", dataIndex: "non_accumulating_credits" },
        { title: "Chưa có điểm", dataIndex: "without_score" },
        { title: "Không đạt", dataIndex: "not_passed" },
        { title: "Đối chiếu", key: "comparison", render: (_, row) => <ComparisonBadge summary={row.comparison} /> },
      ]}
    /></div>
    <Typography.Text type="secondary">Số môn không tính SHCD.</Typography.Text>
  </Space>;
}
