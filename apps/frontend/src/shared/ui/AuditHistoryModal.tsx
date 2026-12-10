import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Modal, Table, Typography } from "antd";
import { centerColumn } from "./columns";

const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

type AuditHistoryPage = {
  items: { id: number; action: string; admin_id: number; occurred_at: string; before_data: unknown; after_data: unknown }[];
  pagination: { total_count: number };
};

export default function AuditHistoryModal({ queryKey, load, title, onClose }: {
  queryKey: readonly unknown[];
  load: (page: number) => Promise<AuditHistoryPage>;
  title: string;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: [...queryKey, page],
    queryFn: () => load(page),
  });
  return (
    <Modal
      open
      title={`Lịch sử — ${title}`}
      className="catalog-history-modal"
      onCancel={onClose}
      footer={<Button onClick={onClose}>Đóng</Button>}
      width={900}
    >
      {history.isError && (
        <Alert type="error" showIcon title={history.error.message} action={<Button onClick={() => void history.refetch()}>Thử lại</Button>} />
      )}
      <div className="catalog-table-scroll">
        <Table
          rowKey="id"
          loading={history.isPending}
          dataSource={history.data?.items ?? []}
          scroll={{ x: true }}
          columns={[
            { ...centerColumn, title: "Thời điểm", dataIndex: "occurred_at", render: formatTime },
            { ...centerColumn, title: "Thao tác", dataIndex: "action" },
            { title: "Admin", dataIndex: "admin_id" },
          ]}
          pagination={{ current: page, pageSize: 20, total: history.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: setPage }}
          expandable={{ expandedRowRender: (row) => <>
            <Typography.Text>Trước</Typography.Text>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(row.before_data, null, 2)}</pre>
            <Typography.Text>Sau</Typography.Text>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(row.after_data, null, 2)}</pre>
          </> }}
        />
      </div>
    </Modal>
  );
}
