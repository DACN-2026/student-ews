import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Drawer, Modal, Select, Space, Table, Tag, Typography, DatePicker } from "antd";
import type { RangePickerProps } from "antd/es/date-picker";
import { FilterBar } from "../../shared/ui/FilterBar";
import { useUrlFilters } from "../../shared/ui/useUrlFilters";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import dayjs from "dayjs";
import { YearTermFilter } from "../catalog/YearTermFilter";
import { DetailList, type DetailRow } from "../../shared/ui/DetailList";
import { decisionHistory, getDecision, listDecisions, type Decision } from "./api";
import DecisionImport from "./DecisionImport";
import { useCan } from "../auth/session";
import { centerColumn, longColumn, nowrapColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const formatDate = (value: string) => value.slice(0, 10).split("-").reverse().join("/");

function DecisionDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const detail = useQuery({ queryKey: ["student-decisions", "detail", id], queryFn: () => getDecision(id) });
  const canReadLog = useCan("accounts.manage");
  return <Drawer open title="Chi tiết quyết định" onClose={onClose} size="large">
    {detail.isPending && <Typography.Text>Đang tải quyết định…</Typography.Text>}
    {detail.isError && <Alert type="error" showIcon title={detail.error.message} action={<Button onClick={() => void detail.refetch()}>Thử lại</Button>} />}
    {detail.data && <DetailList rows={[
      ["MSSV", detail.data.student_id],
      ["Họ tên", detail.data.name],
      ["Số quyết định", detail.data.source_data.DecisionNumber],
      ["Loại quyết định", detail.data.source_data.DecisionName],
      ["Phân loại", detail.data.is_academic_warning ? <Tag color="orange">Cảnh báo học vụ</Tag> : "Khác"],
      ["Nội dung", detail.data.source_data.FullText],
      ["Lý do", detail.data.source_data.Reason],
      ["Năm học", detail.data.source_data.YearStudy],
      ["Học kỳ", detail.data.source_data.TermID],
      ["Ngày ký", detail.data.source_data.SignDate],
      ["Người ký", detail.data.source_data.SignStaff],
      // Import times and accounts are system log: administrators only.
      ...(canReadLog ? [
        ["Nhập lần đầu", formatTime(detail.data.created_at)],
        ["Lần nhập thay đổi gần nhất", formatTime(detail.data.updated_at)],
        ["Admin nhập gần nhất", detail.data.imported_by],
      ] satisfies DetailRow[] : []),
    ]} />}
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

export default function DecisionsPage({ studentId }: { studentId?: string }) {
  const canImport = useCan("decisions.import");
  const canReadLog = useCan("accounts.manage");
  const [read, update] = useUrlFilters();
  const page = Number(read("page")) || 1;
  const search = read("search");
  // The profile page already uses "year" and "term", so these carry the names the request uses.
  const year = read("year_study");
  const term = read("term_id");
  const warning = read("is_academic_warning");
  const from = read("sign_from");
  const to = read("sign_to");
  const signed: RangePickerProps["value"] = from || to ? [from ? dayjs(from) : null, to ? dayjs(to) : null] : null;
  const [selected, setSelected] = useState<number | null>(null);
  const [historySelection, setHistorySelection] = useState<Decision | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const params = new URLSearchParams({ page: String(page), page_size: "20", search, year_study: year, term_id: term });
  if (warning) params.set("is_academic_warning", warning);
  if (from) params.set("sign_from", from);
  if (to) params.set("sign_to", to);
  const decisions = useQuery({ queryKey: ["student-decisions", "list", studentId ?? "", params.toString()], queryFn: () => listDecisions(params, studentId) });
  const clearFilters = () => update({ search: undefined, year_study: undefined, term_id: undefined, is_academic_warning: undefined, sign_from: undefined, sign_to: undefined });
  const content = (
    <Space orientation="vertical" size="middle" className="w-full">
      {!studentId && canImport && <div className="catalog-toolbar">
        <Button type="primary" onClick={() => setImportOpen(true)}>Nhập dữ liệu</Button>
      </div>}
      <FilterBar onClear={Boolean(search || year || term || signed || warning) && clearFilters} total={decisions.data?.pagination.total_count}>
        <DebouncedInput
          className="catalog-filter catalog-filter-wide"
          aria-label="Tìm quyết định"
          prefix={<SearchOutlined aria-hidden="true" />}
          placeholder={studentId ? "Số quyết định" : "MSSV, họ tên, số quyết định"}
          allowClear
          value={search}
          onValueChange={(value) => update({ search: value })}
            />
        <YearTermFilter year={year} term={term} onChange={(nextYear, nextTerm) => update({ year_study: nextYear, term_id: nextTerm })} />
        <Select
          className="catalog-filter"
          aria-label="Phân loại quyết định"
          prefix="Phân loại"
          placeholder="Tất cả"
          allowClear
          value={warning || undefined}
          onChange={(value) => update({ is_academic_warning: value })}
          options={[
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
          onChange={(value) => update({ sign_from: value?.[0]?.format("YYYY-MM-DD"), sign_to: value?.[1]?.format("YYYY-MM-DD") })}
        />
      </FilterBar>
      {decisions.isError && <Alert type="error" showIcon title={decisions.error.message} action={<Button onClick={() => void decisions.refetch()}>Thử lại</Button>} />}
      <div className="catalog-table-scroll">
        <Table<Decision>
          rowKey="id"
          loading={decisions.isPending}
          dataSource={decisions.data?.items ?? []}
          scroll={{ x: 900 }}
          locale={{ emptyText: "Chưa có quyết định phù hợp." }}
          columns={[
            // Inside a student's record the page header already says who this is.
            ...(studentId ? [] : [
              { title: "MSSV", dataIndex: "student_id" },
              { ...nowrapColumn, title: "Họ tên hiện tại", dataIndex: "name" },
            ]),
            { ...nowrapColumn, title: "Số quyết định", dataIndex: "decision_number" },
            { ...nowrapColumn, title: "Loại quyết định", render: (_, row) => row.source_data.DecisionName },
            { ...centerColumn, title: "Phân loại", render: (_, row) => row.is_academic_warning ? <Tag color="orange">Cảnh báo học vụ</Tag> : "—" },
            { ...longColumn, title: "Nội dung", render: (_, row) => row.source_data.FullText },
            { ...centerColumn, title: "Năm học", dataIndex: "year_study" },
            { ...centerColumn, title: "Học kỳ", dataIndex: "term_id" },
            { ...centerColumn, title: "Ngày ký", dataIndex: "sign_date", render: formatDate },
            {
              ...centerColumn, title: "Thao tác",
              key: "actions",
              render: (_, row) => (
                <Space wrap>
                  <Button size="small" onClick={() => setSelected(row.id)}>Chi tiết</Button>
                  {canReadLog && <Button size="small" onClick={() => setHistorySelection(row)}>Lịch sử</Button>}
                </Space>
              ),
            },
          ]}
          pagination={{ current: page, pageSize: 20, total: decisions.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (next) => update({ page: next }) }}
        />
      </div>
      {decisions.data && (
        <Space wrap>
          <Typography.Text type="secondary">
            Cảnh báo học vụ: {decisions.data.summary.academic_warning_count} quyết định · {decisions.data.summary.academic_warning_student_count} sinh viên
          </Typography.Text>
          <InfoHint text={["Mỗi dòng là một quyết định dành cho một sinh viên.", "Có quyết định không làm trạng thái học tập của sinh viên tự đổi."]} />
        </Space>
      )}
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
