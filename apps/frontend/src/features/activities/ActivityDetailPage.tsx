import { useQuery } from "@tanstack/react-query";
import { Card, Space, Table, Tag, Typography } from "antd";
import { Link, useParams } from "react-router";
import { studentProfilePath } from "../students/studentNavigation";
import { termName } from "../warnings/api";
import { centerColumn, nowrapColumn } from "../../shared/ui/columns";
import DetailNav from "../../shared/ui/DetailNav";
import LoadError from "../../shared/ui/LoadError";
import { activitiesPath } from "./ActivitiesPage";
import { getActivity, type ActivityParticipant } from "./api";
import { activityDate, attendanceName, evidenceName, reviewName, upcoming } from "./format";

// Who registered for one activity. Read only: the data belongs to the School.
export default function ActivityDetailPage() {
  const { activityId = "" } = useParams();
  const activity = useQuery({ queryKey: ["activities", "detail", activityId], queryFn: () => getActivity(activityId) });
  const data = activity.data;
  const back = data ? `${activitiesPath}?term=${data.term.academic_term_id}` : activitiesPath;
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Người đăng ký hoạt động</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <DetailNav back={{ to: back, label: "Danh sách hoạt động" }} />
            {activity.isError && <LoadError error={activity.error} onRetry={() => void activity.refetch()} />}
            {data && <>
              <Typography.Title level={4} style={{ margin: 0 }}>{data.name}</Typography.Title>
              <Space wrap>
                <Typography.Text type="secondary">{`${activityDate(data.ended_at)} · ${termName(data.term)} · ${data.items.length} người đăng ký`}</Typography.Text>
                {upcoming(data.ended_at) ? <Tag>Chưa diễn ra</Tag> : !data.attendance_recorded && <Tag>Chưa điểm danh</Tag>}
              </Space>
            </>}
            <div className="catalog-table-scroll">
              <Table<ActivityParticipant>
                rowKey="student_id"
                loading={activity.isPending}
                dataSource={data?.items ?? []}
                pagination={{ pageSize: 20, showSizeChanger: false, hideOnSinglePage: true }}
                scroll={{ x: 700 }}
                locale={{ emptyText: "Chưa có sinh viên đăng ký." }}
                columns={[
                  { ...nowrapColumn, title: "MSSV", key: "student", render: (_, row) => <Link to={studentProfilePath(row.student_id, "hoat-dong", data?.term.academic_term_id)}>{row.student_id}</Link> },
                  { ...nowrapColumn, title: "Họ tên", dataIndex: "name" },
                  { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
                  { ...centerColumn, title: "Đăng ký", dataIndex: "registration_status", render: reviewName },
                  { ...centerColumn, title: "Có mặt", key: "attendance", render: (_, row) => data && attendanceName(row, data) },
                  { ...centerColumn, title: "Minh chứng", key: "evidence", render: (_, row) => evidenceName(row) },
                ]}
              />
            </div>
          </Space>
        </Card>
      </Space>
    </div>
  );
}
