import { useQuery } from "@tanstack/react-query";
import { Card, Select, Space, Table, Tag } from "antd";
import { Link, useNavigate, useSearchParams } from "react-router";
import { termName } from "../warnings/api";
import { centerColumn, numberColumn } from "../../shared/ui/columns";
import { FilterBar } from "../../shared/ui/FilterBar";
import LoadError from "../../shared/ui/LoadError";
import { listActivities, type ActivitySummary } from "./api";
import { activityDate, upcoming } from "./format";

export const activitiesPath = "/hoat-dong";

// A count of who came means nothing before the activity ends and attendance is taken.
function present(row: ActivitySummary) {
  if (upcoming(row.ended_at)) return <Tag>Chưa diễn ra</Tag>;
  return row.attendance_recorded ? row.present : <Tag>Chưa điểm danh</Tag>;
}

export default function ActivitiesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const termId = Number(params.get("term")) || undefined;
  const activities = useQuery({ queryKey: ["activities", "list", termId], queryFn: () => listActivities(termId) });
  const path = (row: ActivitySummary) => `${activitiesPath}/${row.activity_id}`;
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Hoạt động</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <FilterBar total={activities.data?.items.length}>
              <Select className="catalog-filter" aria-label="Học kỳ hoạt động" prefix="Học kỳ" placeholder="Chọn" loading={activities.isPending}
                value={activities.data?.term?.academic_term_id} onChange={(value) => setParams({ term: String(value) }, { replace: true })}
                options={(activities.data?.terms ?? []).map((term) => ({ value: term.academic_term_id, label: termName(term) }))} />
            </FilterBar>
            {activities.isError && <LoadError error={activities.error} onRetry={() => void activities.refetch()} />}
            <div className="catalog-table-scroll">
              <Table<ActivitySummary>
                rowKey="activity_id"
                loading={activities.isPending}
                dataSource={activities.data?.items ?? []}
                pagination={false}
                scroll={{ x: 700 }}
                locale={{ emptyText: "Chưa có dữ liệu hoạt động" }}
                onRow={(row) => ({ onClick: () => void navigate(path(row)), style: { cursor: "pointer" } })}
                columns={[
                  { title: "Hoạt động", key: "name", render: (_, row) => <Link to={path(row)} onClick={(event) => event.stopPropagation()}>{row.name}</Link> },
                  { ...centerColumn, title: "Ngày", dataIndex: "ended_at", render: activityDate },
                  { ...numberColumn, title: "Số đăng ký", dataIndex: "registered" },
                  { ...numberColumn, title: "Số có mặt", key: "present", render: (_, row) => present(row) },
                ]}
              />
            </div>
          </Space>
        </Card>
      </Space>
    </div>
  );
}
