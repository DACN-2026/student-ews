import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Space, Table, Tabs, Tag, Typography } from "antd";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { CriteriaSet } from "./api";
import { academicKind, conductKind, useWarningKind, WarningKindContext } from "./kind";
import CriteriaSetModal from "./CriteriaSetModal";
import { criteriaInput, initialRows } from "./CriterionDrawer";
import { useCan } from "../auth/session";
import { centerColumn, longColumn } from "../../shared/ui/columns";

const tabs = [
  { key: "hoc-tap", label: "Học tập", kind: academicKind },
  { key: "ren-luyen", label: "Rèn luyện", kind: conductKind },
];

// One page for the sets of both kinds of warnings, a tab each.
export default function CriteriaSetsPage() {
  const [params, setParams] = useSearchParams();
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Bộ tiêu chí cảnh báo</h1>
      <Tabs
        activeKey={params.get("tab") === "ren-luyen" ? "ren-luyen" : "hoc-tap"}
        onChange={(key) => setParams(key === "hoc-tap" ? {} : { tab: key }, { replace: true })}
        destroyOnHidden
        items={tabs.map(({ key, label, kind }) => ({ key, label, children: <WarningKindContext.Provider value={kind}><CriteriaSetList /></WarningKindContext.Provider> }))}
      />
    </div>
  );
}

function CriteriaSetList() {
  const { api, criterionNames, listPath, queryKey, setsPath } = useWarningKind();
  const canWrite = useCan("warnings.criteria.write");
  const client = useQueryClient();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const types = useQuery({ queryKey: [queryKey, "criteria-types"], queryFn: api.listCriterionTypes });
  const sets = useQuery({ queryKey: [queryKey, "criteria-sets"], queryFn: api.listCriteriaSets });
  return (
    <>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <div className="catalog-toolbar">
              {canWrite && <Button type="primary" disabled={!types.data} onClick={() => setCreating(true)}>Thêm bộ tiêu chí</Button>}
              <Link to={listPath}>Về danh sách cảnh báo</Link>
            </div>
            {(types.isError || sets.isError) && <Alert type="error" showIcon title="Không tải được bộ tiêu chí." action={<Button onClick={() => void sets.refetch()}>Thử lại</Button>} />}
            <div className="catalog-table-scroll">
              <Table<CriteriaSet>
                rowKey="id" loading={sets.isPending} dataSource={sets.data ?? []} pagination={false} scroll={{ x: 900 }}
                locale={{ emptyText: "Chưa có bộ tiêu chí." }}
                onRow={(set) => ({ className: "cursor-pointer", onClick: () => void navigate(setsPath(set.id)) })}
                columns={[
                  { title: "Mã", key: "code", render: (_, set) => <Link to={setsPath(set.id)} onClick={(event) => event.stopPropagation()}>{set.code}</Link> },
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
            const created = await api.saveCriteriaSet(undefined, { ...fields, criteria: criteriaInput(initialRows(types.data)) });
            await client.invalidateQueries({ queryKey: [queryKey, "criteria-sets"] });
            void navigate(setsPath(created.id));
          }} />
      )}
    </>
  );
}
