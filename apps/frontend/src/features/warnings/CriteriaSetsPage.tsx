import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Space, Table, Tag, Typography } from "antd";
import { Link, useNavigate } from "react-router";
import { criterionNames, listCriteriaSets, listCriterionTypes, saveCriteriaSet, type CriteriaSet } from "./api";
import CriteriaSetModal from "./CriteriaSetModal";
import { criteriaInput, initialRows } from "./CriterionDrawer";
import { useCan } from "../auth/session";
import { centerColumn, longColumn } from "../../shared/ui/columns";

export const criteriaSetPath = (id: number) => `/bo-tieu-chi-canh-bao/${id}`;

export default function CriteriaSetsPage() {
  const canWrite = useCan("warnings.criteria.write");
  const client = useQueryClient();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const types = useQuery({ queryKey: ["academic-warnings", "criteria-types"], queryFn: listCriterionTypes });
  const sets = useQuery({ queryKey: ["academic-warnings", "criteria-sets"], queryFn: listCriteriaSets });
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Bộ tiêu chí cảnh báo học tập</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <div className="catalog-toolbar">
              {canWrite && <Button type="primary" disabled={!types.data} onClick={() => setCreating(true)}>Thêm bộ tiêu chí</Button>}
              <Link to="/canh-bao-hoc-tap">Về danh sách cảnh báo</Link>
            </div>
            {(types.isError || sets.isError) && <Alert type="error" showIcon title="Không tải được bộ tiêu chí." action={<Button onClick={() => void sets.refetch()}>Thử lại</Button>} />}
            <div className="catalog-table-scroll">
              <Table<CriteriaSet>
                rowKey="id" loading={sets.isPending} dataSource={sets.data ?? []} pagination={false} scroll={{ x: 900 }}
                locale={{ emptyText: "Chưa có bộ tiêu chí." }}
                onRow={(set) => ({ className: "cursor-pointer", onClick: () => void navigate(criteriaSetPath(set.id)) })}
                columns={[
                  { title: "Mã", key: "code", render: (_, set) => <Link to={criteriaSetPath(set.id)} onClick={(event) => event.stopPropagation()}>{set.code}</Link> },
                  { ...longColumn, title: "Tên", key: "name", render: (_, set) => <Space orientation="vertical" size={0}><span>{set.name}</span>{set.description && <Typography.Text type="secondary">{set.description}</Typography.Text>}</Space> },
                  {
                    title: "Tiêu chí bật", key: "enabled", render: (_, set) => (
                      <Space orientation="vertical" size={4}>
                        <span>{`${set.criteria.filter((c) => c.is_enabled).length}/${set.criteria.length}`}</span>
                        <Space wrap size={4}>{set.criteria.filter((c) => c.is_enabled).map((c) => <Tag key={c.criterion_type}>{criterionNames[c.criterion_type] ?? c.criterion_type}</Tag>)}</Space>
                      </Space>
                    ),
                  },
                  { ...centerColumn, title: "Mặc định", key: "default", render: (_, set) => set.is_default ? <Tag color="green">Mặc định</Tag> : null },
                ]}
              />
            </div>
          </Space>
        </Card>
      </Space>
      {creating && types.data && (
        <CriteriaSetModal mode="create" onCancel={() => setCreating(false)}
          onSave={async (fields) => {
            const created = await saveCriteriaSet(undefined, { ...fields, conduct_score_threshold: 65, criteria: criteriaInput(initialRows(types.data)) });
            await client.invalidateQueries({ queryKey: ["academic-warnings", "criteria-sets"] });
            void navigate(criteriaSetPath(created.id));
          }} />
      )}
    </div>
  );
}
