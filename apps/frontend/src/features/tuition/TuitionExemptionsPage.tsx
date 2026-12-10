import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Drawer, Input, Modal, Select, Space, Table, Typography } from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import { tuitionExemptionHistory, getTuitionExemption, listTuitionExemptions, type TuitionExemption, exemptionCategories } from "./api";
import TuitionExemptionImport from "./TuitionExemptionImport";
import { useCan } from "../auth/session";
import { nowrapColumn, wideNumberColumn } from "../../shared/ui/columns";

const labels: Record<string,string> = {
 StudentID:"MSSV nguồn",FeeObjectID:"ID bản ghi nguồn",YearStudy:"Năm học nguồn",TermID:"Học kỳ nguồn",
 FeeObjectDicID:"Mã diện",FeeObjectDicName:"Tên diện",Coefficient:"Mức miễn giảm",DecisionNumber:"Số quyết định nguồn",
};
const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

function TuitionExemptionDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const detail = useQuery({ queryKey: ["tuition-exemptions", "detail", id], queryFn: () => getTuitionExemption(id) });
  const canReadLog = useCan("accounts.manage");
  return <Drawer open title="Chi tiết miễn giảm học phí" onClose={onClose} size="large">
    {detail.isPending && <Typography.Text>Đang tải miễn giảm học phí…</Typography.Text>}
    {detail.isError && <Alert type="error" showIcon title={detail.error.message} action={<Button onClick={() => void detail.refetch()}>Thử lại</Button>} />}
    {detail.data && <>
      <Descriptions column={1} items={[
        { key: "student", label: "Sinh viên hiện tại", children: `${detail.data.student_id} · ${detail.data.name}` },
        ...Object.entries(detail.data.source_data).map(([key, value]) => ({ key, label: labels[key] ?? key, children: <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{value === null ? "null" : value === "" ? "(rỗng)" : String(value)}</span> })),
        { key: "created", label: "Nhập lần đầu", children: formatTime(detail.data.created_at) },
        { key: "updated", label: "Lần nhập thay đổi gần nhất", children: formatTime(detail.data.updated_at) },
        ...(canReadLog ? [{ key: "admin", label: "Admin nhập gần nhất", children: detail.data.imported_by }] : []),
      ]} />
    </>}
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

export default function TuitionExemptionsPage({ studentId }: { studentId?: string }) {
  const canImport = useCan("tuition.import");
  const canReadLog = useCan("accounts.manage");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState("");
  const categories = useQuery({ queryKey:["tuition-exemptions","categories"], queryFn:exemptionCategories });
  const [selected, setSelected] = useState<number | null>(null);
  const [historySelection, setHistorySelection] = useState<TuitionExemption | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const params = new URLSearchParams({ page: String(page), page_size: "20", search, year_study: year, term_id: term, fee_object_dic_id: category });
  const exemptions = useQuery({ queryKey: ["tuition-exemptions", "list", studentId ?? "", params.toString()], queryFn: () => listTuitionExemptions(params, studentId) });
  const reset = () => setPage(1);
  const clearFilters = () => { setSearch(""); setYear(""); setTerm(""); setCategory(""); reset(); };
  const content = (
    <Space orientation="vertical" size="middle" className="w-full">
      <div className="catalog-toolbar">
        {!studentId && canImport && <Button type="primary" onClick={() => setImportOpen(true)}>Nhập JSON</Button>}
        <FilterBar onClear={Boolean(search || year || term || category) && clearFilters} total={exemptions.data?.pagination.total_count}>
          <Input
            className="catalog-filter catalog-filter-wide"
            aria-label="Tìm miễn giảm học phí"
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
            className="catalog-filter" aria-label="Diện miễn giảm" prefix="Diện" value={category}
            loading={categories.isPending}
            onChange={(value) => { setCategory(value); reset(); }}
            options={[{value:"",label:"Tất cả"}, ...Array.from(new Set((categories.data ?? []).map((row) => row.code))).map((code) => ({value:code,label:code + " · " + (categories.data ?? []).filter((row) => row.code===code).map((row) => row.name).join(" / ")}))]}
          />
        </FilterBar>
      </div>
      {categories.isError && <Alert type="error" showIcon title={categories.error.message} action={<Button onClick={() => void categories.refetch()}>Tải lại diện</Button>} />}
      {exemptions.isError && <Alert type="error" showIcon title={exemptions.error.message} action={<Button onClick={() => void exemptions.refetch()}>Thử lại</Button>} />}
      <div className="catalog-table-scroll">
        <Table<TuitionExemption>
          rowKey="id"
          loading={exemptions.isPending}
          dataSource={exemptions.data?.items ?? []}
          scroll={{ x: studentId ? 1000 : 1450 }}
          locale={{ emptyText: "Chưa có miễn giảm học phí phù hợp." }}
          columns={[
            // Inside a student's record the page header already says who this is.
            ...(studentId ? [] : [
              { title: "MSSV", dataIndex: "student_id" },
              { ...nowrapColumn, title: "Họ tên hiện tại", dataIndex: "name" },
            ]),
            { title: "Số quyết định", dataIndex: "decision_number" },
            { title: "Mã diện", dataIndex: "fee_object_dic_id" },
            { title: "Tên diện", render: (_, row) => row.source_data.FeeObjectDicName },
            { ...wideNumberColumn, title: "Mức miễn giảm", render: (_, row) => row.source_data.Coefficient },
            { title: "Năm học", dataIndex: "year_study" },
            { title: "Học kỳ", dataIndex: "term_id" },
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
          pagination={{ current: page, pageSize: 20, total: exemptions.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: setPage }}
        />
      </div>
      <Typography.Text type="secondary">Mỗi dòng là một kết quả miễn giảm theo nguồn. Các mức hưởng được giữ riêng, không cộng tỷ lệ hoặc chọn mức chung.</Typography.Text>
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
