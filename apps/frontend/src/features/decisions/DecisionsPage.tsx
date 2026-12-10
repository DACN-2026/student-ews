import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Drawer, Input, Modal, Select, Space, Table, Tag, Typography, DatePicker } from "antd";
import type { RangePickerProps } from "antd/es/date-picker";
import { FilterBar } from "../../shared/ui/FilterBar";
import { decisionHistory, getDecision, listDecisions, type Decision } from "./api";
import DecisionImport from "./DecisionImport";
import { useCan } from "../auth/session";
import { nowrapColumn } from "../../shared/ui/columns";

const labels: Record<string, string> = {
  YearStudy: "Năm học nguồn", TermID: "Học kỳ nguồn", StudentID: "MSSV nguồn", DecisionNumber: "Số quyết định nguồn",
  DecisionAlias: "Alias", SignStaff: "Người ký", SignDate: "Ngày ký", DecisionTypeID: "Mã loại", DecisionName: "Tên loại",
  Reason: "Lý do", FullText: "Nội dung nguồn", UpdateStaff: "Người cập nhật nguồn", UpdateDate: "Ngày cập nhật nguồn",
};
const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const formatDate = (value: string) => value.slice(0, 10).split("-").reverse().join("/");

function DecisionDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const detail = useQuery({ queryKey: ["student-decisions", "detail", id], queryFn: () => getDecision(id) });
  const canReadLog = useCan("accounts.manage");
  return <Drawer open title="Chi tiết quyết định" onClose={onClose} size="large">
    {detail.isPending && <Typography.Text>Đang tải quyết định…</Typography.Text>}
    {detail.isError && <Alert type="error" showIcon title={detail.error.message} action={<Button onClick={() => void detail.refetch()}>Thử lại</Button>} />}
    {detail.data && <>
      <Descriptions column={1} items={[
        { key: "student", label: "Sinh viên hiện tại", children: `${detail.data.student_id} · ${detail.data.name}` },
        { key: "classification", label: "Phân loại nội bộ", children: detail.data.is_academic_warning ? <Tag color="orange">Cảnh báo học vụ</Tag> : "Khác" },
        ...Object.entries(detail.data.source_data).map(([key, value]) => ({ key, label: labels[key] ?? key, children: <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{value === null ? "null" : value === "" ? "(rỗng)" : String(value)}</span> })),
        { key: "created", label: "Nhập lần đầu", children: formatTime(detail.data.created_at) },
        { key: "updated", label: "Lần nhập thay đổi gần nhất", children: formatTime(detail.data.updated_at) },
        ...(canReadLog ? [{ key: "admin", label: "Admin nhập gần nhất", children: detail.data.imported_by }] : []),
      ]} />
    </>}
  </Drawer>;
}

function DecisionHistory({ decision, onClose }: { decision: Decision; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ["student-decisions", "history", decision.id, page],
    queryFn: () => decisionHistory(decision.id, page),
  });
  return (
    <Modal
      open
      title={`Lịch sử — ${decision.decision_number} · ${decision.student_id}`}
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
            { ...nowrapColumn, title: "Thời điểm", dataIndex: "occurred_at", render: formatTime },
            { title: "Thao tác", dataIndex: "action" },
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

export default function DecisionsPage({ studentId }: { studentId?: string }) {
  const canImport = useCan("decisions.import");
  const canReadLog = useCan("accounts.manage");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [signed, setSigned] = useState<RangePickerProps["value"]>(null);
  const [warning, setWarning] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [historySelection, setHistorySelection] = useState<Decision | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const params = new URLSearchParams({ page: String(page), page_size: "20", search, year_study: year, term_id: term });
  if (warning) params.set("is_academic_warning", warning);
  const [from, to] = signed ?? [];
  if (from) params.set("sign_from", from.format("YYYY-MM-DD"));
  if (to) params.set("sign_to", to.format("YYYY-MM-DD"));
  const decisions = useQuery({ queryKey: ["student-decisions", "list", studentId ?? "", params.toString()], queryFn: () => listDecisions(params, studentId) });
  const reset = () => setPage(1);
  const clearFilters = () => { setSearch(""); setYear(""); setTerm(""); setSigned(null); setWarning(""); reset(); };
  const content = (
    <Space orientation="vertical" size="middle" className="w-full">
      <div className="catalog-toolbar">
        {!studentId && canImport && <Button type="primary" onClick={() => setImportOpen(true)}>Nhập JSON</Button>}
        <FilterBar onClear={Boolean(search || year || term || signed || warning) && clearFilters}>
          <Input
            className="catalog-filter catalog-filter-wide"
            aria-label="Tìm quyết định"
            prefix={<SearchOutlined aria-hidden="true" />}
            placeholder={studentId ? "Số quyết định" : "MSSV, họ tên, số quyết định"}
            allowClear
            value={search}
            onChange={(event) => { setSearch(event.target.value); reset(); }}
          />
          <Input
            className="catalog-filter"
            aria-label="Năm học nguồn"
            prefix="Năm học"
            placeholder="VD: 2025-2026"
            allowClear
            value={year}
            onChange={(event) => { setYear(event.target.value); setTerm(""); reset(); }}
          />
          <Input
            className="catalog-filter catalog-filter-narrow"
            aria-label="Học kỳ nguồn"
            prefix="Học kỳ"
            placeholder="VD: HK01"
            allowClear
            value={term}
            disabled={!year}
            onChange={(event) => { setTerm(event.target.value); reset(); }}
          />
          <Select
            className="catalog-filter"
            aria-label="Phân loại quyết định"
            prefix="Phân loại"
            value={warning}
            onChange={(value) => { setWarning(value); reset(); }}
            options={[
              { value: "", label: "Tất cả" },
              { value: "true", label: "Cảnh báo học vụ" },
              { value: "false", label: "Khác" },
            ]}
          />
          <DatePicker.RangePicker
            className="catalog-filter catalog-filter-wide"
            aria-label="Ngày ký"
            prefix="Ngày ký"
            placeholder={["Từ ngày", "Đến ngày"]}
            format="DD/MM/YYYY"
            // At most 30 days, both ends included.
            disabledDate={(day, { from }) => from !== undefined && Math.abs(day.startOf("day").diff(from.startOf("day"), "day")) >= 30}
            value={signed}
            onChange={(value) => { setSigned(value); reset(); }}
          />
        </FilterBar>
      </div>
      {decisions.isError && <Alert type="error" showIcon title={decisions.error.message} action={<Button onClick={() => void decisions.refetch()}>Thử lại</Button>} />}
      <div className="catalog-table-scroll">
        <Table<Decision>
          rowKey="id"
          loading={decisions.isPending}
          dataSource={decisions.data?.items ?? []}
          scroll={{ x: studentId ? 1000 : 1450 }}
          locale={{ emptyText: "Chưa có quyết định phù hợp." }}
          columns={[
            // Inside a student's record the page header already says who this is.
            ...(studentId ? [] : [
              { title: "MSSV", dataIndex: "student_id" },
              { ...nowrapColumn, title: "Họ tên hiện tại", dataIndex: "name" },
            ]),
            { title: "Số quyết định", dataIndex: "decision_number" },
            { title: "Loại quyết định", render: (_, row) => row.source_data.DecisionName },
            { title: "Phân loại", render: (_, row) => row.is_academic_warning ? <Tag color="orange">Cảnh báo học vụ</Tag> : "—" },
            { title: "Nội dung", render: (_, row) => row.source_data.FullText },
            { title: "Năm học", dataIndex: "year_study" },
            { title: "Học kỳ", dataIndex: "term_id" },
            { ...nowrapColumn, title: "Ngày ký", dataIndex: "sign_date", render: formatDate },
            {
              title: "Thao tác",
              key: "actions",
              render: (_, row) => (
                <Space wrap>
                  <Button size="small" onClick={() => setSelected(row.id)}>Chi tiết</Button>
                  {canReadLog && <Button size="small" onClick={() => setHistorySelection(row)}>Lịch sử</Button>}
                </Space>
              ),
            },
          ]}
          pagination={{ current: page, pageSize: 20, total: decisions.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: setPage }}
        />
      </div>
      {decisions.data && (
        <Space wrap>
          <Typography.Text type="secondary">{decisions.data.pagination.total_count} quyết định</Typography.Text>
          <Typography.Text type="secondary">
            Cảnh báo học vụ: {decisions.data.summary.academic_warning_count} quyết định · {decisions.data.summary.academic_warning_student_count} sinh viên
          </Typography.Text>
        </Space>
      )}
      <Typography.Text type="secondary">Mỗi dòng là một quyết định của một sinh viên. Dữ liệu quyết định không tự cập nhật trạng thái học tập.</Typography.Text>
    </Space>
  );
  return (
    <>
      {studentId ? content : (
        <div className="admin-page catalog-page">
          <h1 className="admin-visually-hidden">Quyết định sinh viên</h1>
          <Space orientation="vertical" size="large" className="catalog-page-content">
            <Card className="catalog-card">{content}</Card>
          </Space>
        </div>
      )}
      {selected !== null && <DecisionDetail key={selected} id={selected} onClose={() => setSelected(null)} />}
      {historySelection && <DecisionHistory key={historySelection.id} decision={historySelection} onClose={() => setHistorySelection(null)} />}
      {importOpen && <DecisionImport onClose={() => setImportOpen(false)} />}
    </>
  );
}
