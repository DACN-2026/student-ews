import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Drawer, Modal, Select, Space, Table, Typography } from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import { useUrlFilters } from "../../shared/ui/useUrlFilters";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import { YearTermFilter } from "../catalog/YearTermFilter";
import { DetailList, type DetailRow } from "../../shared/ui/DetailList";
import { tuitionExemptionHistory, getTuitionExemption, listTuitionExemptions, type TuitionExemption, exemptionCategories } from "./api";
import TuitionExemptionImport from "./TuitionExemptionImport";
import { useCan } from "../auth/session";
import { centerColumn, longColumn, nowrapColumn, wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

function TuitionExemptionDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const detail = useQuery({ queryKey: ["tuition-exemptions", "detail", id], queryFn: () => getTuitionExemption(id) });
  const canReadLog = useCan("accounts.manage");
  return <Drawer open title="Chi tiết miễn giảm học phí" onClose={onClose} size="large">
    {detail.isPending && <Typography.Text>Đang tải miễn giảm học phí…</Typography.Text>}
    {detail.isError && <Alert type="error" showIcon title={detail.error.message} action={<Button onClick={() => void detail.refetch()}>Thử lại</Button>} />}
    {detail.data && <DetailList rows={[
      ["MSSV", detail.data.student_id],
      ["Họ tên", detail.data.name],
      ["Số quyết định", detail.data.source_data.DecisionNumber],
      ["Mã diện", detail.data.source_data.FeeObjectDicID],
      ["Tên diện", detail.data.source_data.FeeObjectDicName],
      ["Mức miễn giảm", detail.data.source_data.Coefficient],
      ["Năm học", detail.data.source_data.YearStudy],
      ["Học kỳ", detail.data.source_data.TermID],
      // Import times and accounts are system log: administrators only.
      ...(canReadLog ? [
        ["Nhập lần đầu", formatTime(detail.data.created_at)],
        ["Lần nhập thay đổi gần nhất", formatTime(detail.data.updated_at)],
        ["Admin nhập gần nhất", detail.data.imported_by],
      ] satisfies DetailRow[] : []),
    ]} />}
  </Drawer>;
}

function TuitionExemptionHistory({ exemption, onClose }: { exemption: TuitionExemption; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ["tuition-exemptions", "history", exemption.id, page],
    queryFn: () => tuitionExemptionHistory(exemption.id, page),
  });
  return (
    <Modal
      open
      title={`Lịch sử — ${exemption.decision_number} · ${exemption.student_id}`}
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

export default function TuitionExemptionsPage({ studentId }: { studentId?: string }) {
  const canImport = useCan("tuition.import");
  const canReadLog = useCan("accounts.manage");
  const [read, update] = useUrlFilters();
  const page = Number(read("page")) || 1;
  const search = read("search");
  const year = read("year_study");
  const term = read("term_id");
  const category = read("fee_object_dic_id");
  const categories = useQuery({ queryKey:["tuition-exemptions","categories"], queryFn:exemptionCategories });
  const [selected, setSelected] = useState<number | null>(null);
  const [historySelection, setHistorySelection] = useState<TuitionExemption | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const params = new URLSearchParams({ page: String(page), page_size: "20", search, year_study: year, term_id: term, fee_object_dic_id: category });
  const exemptions = useQuery({ queryKey: ["tuition-exemptions", "list", studentId ?? "", params.toString()], queryFn: () => listTuitionExemptions(params, studentId) });
  const clearFilters = () => update({ search: undefined, year_study: undefined, term_id: undefined, fee_object_dic_id: undefined });
  const content = (
    <Space orientation="vertical" size="middle" className="w-full">
      {!studentId && canImport && <div className="catalog-toolbar">
        <Button type="primary" onClick={() => setImportOpen(true)}>Nhập dữ liệu</Button>
      </div>}
      <FilterBar hint={<InfoHint text={["Mỗi dòng là một kết quả miễn giảm theo dữ liệu của trường.", "Sinh viên có nhiều mức hưởng thì mỗi mức để riêng; hệ thống không cộng tỷ lệ hay chọn một mức chung."]} />} onClear={Boolean(search || year || term || category) && clearFilters} total={exemptions.data?.pagination.total_count}>
        <DebouncedInput
          className="catalog-filter catalog-filter-wide"
          aria-label="Tìm miễn giảm học phí"
          prefix={<SearchOutlined aria-hidden="true" />}
          placeholder={studentId ? "Số quyết định" : "MSSV, họ tên, số quyết định"}
          allowClear
          value={search}
          onValueChange={(value) => update({ search: value })}
            />
        <YearTermFilter year={year} term={term} onChange={(nextYear, nextTerm) => update({ year_study: nextYear, term_id: nextTerm })} />
        <Select
          className="catalog-filter" aria-label="Diện miễn giảm" prefix="Diện" placeholder="Tất cả" allowClear value={category || undefined}
          loading={categories.isPending}
          onChange={(value) => update({ fee_object_dic_id: value })}
          options={Array.from(new Set((categories.data ?? []).map((row) => row.code))).map((code) => ({value:code,label:code + " · " + (categories.data ?? []).filter((row) => row.code===code).map((row) => row.name).join(" / ")}))}
        />
      </FilterBar>
      {categories.isError && <Alert type="error" showIcon title={categories.error.message} action={<Button onClick={() => void categories.refetch()}>Tải lại diện</Button>} />}
      {exemptions.isError && <Alert type="error" showIcon title={exemptions.error.message} action={<Button onClick={() => void exemptions.refetch()}>Thử lại</Button>} />}
      <div className="catalog-table-scroll">
        <Table<TuitionExemption>
          rowKey="id"
          loading={exemptions.isPending}
          dataSource={exemptions.data?.items ?? []}
          scroll={{ x: 900 }}
          locale={{ emptyText: "Chưa có miễn giảm học phí phù hợp." }}
          columns={[
            // Inside a student's record the page header already says who this is.
            ...(studentId ? [] : [
              { title: "MSSV", dataIndex: "student_id" },
              { ...nowrapColumn, title: "Họ tên hiện tại", dataIndex: "name" },
            ]),
            { ...nowrapColumn, title: "Số quyết định", dataIndex: "decision_number" },
            { ...centerColumn, title: "Mã diện", dataIndex: "fee_object_dic_id" },
            { ...longColumn, title: "Tên diện", render: (_, row) => row.source_data.FeeObjectDicName },
            { ...wideNumberColumn, title: "Mức miễn giảm", render: (_, row) => row.source_data.Coefficient },
            { ...centerColumn, title: "Năm học", dataIndex: "year_study" },
            { ...centerColumn, title: "Học kỳ", dataIndex: "term_id" },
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
          pagination={{ current: page, pageSize: 20, total: exemptions.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (next) => update({ page: next }) }}
        />
      </div>
    </Space>
  );
  return (
    <>
      {studentId ? content : (
        <div className="admin-page catalog-page">
          <h1 className="admin-visually-hidden">Miễn giảm học phí</h1>
          <Space orientation="vertical" size="large" className="catalog-page-content">
            <Card className="catalog-card">{content}</Card>
          </Space>
        </div>
      )}
      {selected !== null && <TuitionExemptionDetail key={selected} id={selected} onClose={() => setSelected(null)} />}
      {historySelection && <TuitionExemptionHistory key={historySelection.id} exemption={historySelection} onClose={() => setHistorySelection(null)} />}
      {importOpen && <TuitionExemptionImport onClose={() => setImportOpen(false)} />}
    </>
  );
}
