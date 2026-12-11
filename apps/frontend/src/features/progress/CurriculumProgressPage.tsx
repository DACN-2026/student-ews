import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Form, Modal, Progress, Select, Space, Table, Tabs, Tag, Typography } from "antd";
import { Link, useLocation, useSearchParams } from "react-router";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { useCan } from "../auth/session";
import { conductCatalogOptions } from "../conduct/api";
import { termScoreStatus } from "../scores/api";
import CohortComparison from "./CohortComparison";
import { createProgressRun, curriculumProgress, type CurriculumProgressRun, type CurriculumProgressSummary, type RunScope } from "./api";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import FallbackTermTag from "../../shared/ui/FallbackTermTag";
import { FilterBar } from "../../shared/ui/FilterBar";
import { centerColumn, nowrapColumn, numberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";
import { foldText } from "../../shared/text";

export const curriculumStatus: Record<string, { label: string; color?: string }> = {
  IN_PROGRESS: { label: "Đang thực hiện", color: "blue" },
  COMPLETED: { label: "Hoàn thành", color: "green" },
  UNDETERMINED: { label: "Chưa xác định", color: "gold" },
  NO_DATA: { label: "Chưa có dữ liệu" },
  NOT_RUN: { label: "Chưa kiểm tra" },
};
// A completed student met every requirement of the part compared: the whole framework or the common part.
export const statusLabel = (row: { status: string; scope: string }) =>
  row.status === "COMPLETED" ? row.scope === "COMMON" ? "Hoàn thành phần chung" : "Hoàn thành khung" : curriculumStatus[row.status]?.label ?? row.status;
export const programStatus: Record<string, string> = {
  NO_PROGRAM: "Không có CTĐT áp dụng đã công bố cho mã CTĐT của sinh viên",
  NO_FRAMEWORK: "CTĐT áp dụng chưa liên kết khung",
  NO_TRACK: "Chưa xác định được nhánh khung của CTĐT chuyên ngành",
};
export const scopeLabel: Record<string, string> = { COMMON: "Phần chung", TRACK: "Phần chung + chuyên ngành" };
export const trackLabel: Record<string, string> = { SOFTWARE_ENGINEERING: "Kỹ thuật phần mềm", NETWORK: "Mạng máy tính", DATA_SCIENCE: "Khoa học dữ liệu" };

export function CreditProgress({ counted, graduation }: { counted: number; graduation: number | null }) {
  if (!graduation) return <>{counted} / —</>;
  const percent = Math.min(100, Math.round((counted / graduation) * 1000) / 10);
  return <Space orientation="vertical" size={0} style={{ minWidth: 120 }}>
    <span>{counted} / {graduation} TC · {percent}%</span>
    <Progress percent={percent} size="small" showInfo={false} />
  </Space>;
}

// PartCredits shows the counted credits of the common part or the track against what it requires.
export function PartCredits({ counted, required, empty }: { counted: number; required: number; empty?: string }) {
  if (required === 0) return <Typography.Text type="secondary">{empty ?? "—"}</Typography.Text>;
  return <>{counted} / {required} <Typography.Text type="secondary">({Math.round((counted / required) * 1000) / 10}%)</Typography.Text></>;
}

export const progressDetailPath = (studentId: string, termId?: number) =>
  `/doi-chieu-tien-do/${encodeURIComponent(studentId)}${termId === undefined ? "" : `?term=${termId}`}`;

const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN");
const runScopeLabel = (run: CurriculumProgressRun) => [...run.cohort_codes, ...run.class_codes].join(", ") || "toàn Khoa";

// RunModal picks a finalized term and the cohorts or classes to check (SPEC 11 §5).
function RunModal({ initial, onClose, onCreated }: { initial: { yearId?: number; termId?: number }; onClose: () => void; onCreated: (run: CurriculumProgressRun) => void }) {
  const [target, setTarget] = useState(initial);
  const [scope, setScope] = useState<RunScope>({ cohort_ids: [], student_class_ids: [] });
  const years = useQuery({ queryKey: ["catalog", "academic-years", "curriculum-progress"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "curriculum-progress", target.yearId], queryFn: () => conductCatalogOptions("academic-terms", target.yearId), enabled: target.yearId !== undefined });
  const cohorts = useQuery({ queryKey: ["catalog", "cohorts", "curriculum-progress"], queryFn: () => conductCatalogOptions("cohorts") });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "curriculum-progress"], queryFn: () => conductCatalogOptions("student-classes") });
  const finalization = useQuery({ queryKey: ["course-scores", "finalization", target.termId], queryFn: () => termScoreStatus(target.termId as number), enabled: target.termId !== undefined });
  const run = useMutation({ mutationFn: () => createProgressRun(target.termId as number, scope), onSuccess: onCreated });
  const finalized = finalization.data?.finalized === true;
  const classOptions = (classes.data ?? [])
    .filter((item) => scope.cohort_ids.length === 0 || scope.cohort_ids.includes(item.cohort_id ?? -1))
    .map((item) => ({ value: item.id, label: item.code })).sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Modal open width={720} title="Chạy kiểm tra hoàn thành khung CTĐT" onCancel={() => !run.isPending && onClose()}
      footer={<Space><Button onClick={onClose} disabled={run.isPending}>Hủy</Button><Button type="primary" loading={run.isPending} disabled={!finalized} onClick={() => run.mutate()}>Chạy kiểm tra</Button></Space>}>
      <Space orientation="vertical" size="middle" className="w-full">
        <Form layout="vertical" component="div" className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <Form.Item label="Năm học" required>
            <Select aria-label="Năm học kiểm tra" className="w-full" placeholder="Chọn năm học" showSearch optionFilterProp="label" loading={years.isPending} value={target.yearId}
              options={(years.data ?? []).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => b.label.localeCompare(a.label))}
              onChange={(value: number) => setTarget({ yearId: value, termId: undefined })} />
          </Form.Item>
          <Form.Item label="Học kỳ" required>
            <Select aria-label="Học kỳ kiểm tra" className="w-full" placeholder="Chọn học kỳ" disabled={target.yearId === undefined} loading={target.yearId !== undefined && terms.isPending} value={target.termId}
              options={(terms.data ?? []).filter((item) => item.academic_year_id === target.yearId).map((item) => ({ value: item.id, label: item.code }))}
              onChange={(value: number) => setTarget({ ...target, termId: value })} />
          </Form.Item>
          <Form.Item label="Khóa">
            <Select aria-label="Khóa kiểm tra" className="w-full" mode="multiple" allowClear placeholder="Tất cả khóa" optionFilterProp="label" loading={cohorts.isPending} value={scope.cohort_ids}
              options={(cohorts.data ?? []).map((item) => ({ value: item.id, label: item.name ? `${item.code} — ${item.name}` : item.code })).sort((a, b) => b.label.localeCompare(a.label))}
              onChange={(value: number[]) => {
                const inCohorts = (id: number) => value.length === 0 || value.includes(classes.data?.find((item) => item.id === id)?.cohort_id ?? -1);
                setScope({ cohort_ids: value, student_class_ids: scope.student_class_ids.filter(inCohorts) });
              }} />
          </Form.Item>
          <Form.Item label="Lớp">
            <Select aria-label="Lớp kiểm tra" className="w-full" mode="multiple" allowClear placeholder={scope.cohort_ids.length ? "Tất cả lớp của khóa đã chọn" : "Tất cả lớp"} optionFilterProp="label" loading={classes.isPending} value={scope.student_class_ids}
              options={classOptions} onChange={(value: number[]) => setScope({ ...scope, student_class_ids: value })} />
          </Form.Item>
        </Form>
        {finalization.data && !finalized && <Alert type="warning" showIcon title="Học kỳ chưa chốt điểm." description="Chỉ chạy kiểm tra trên học kỳ đã chốt điểm. Chốt điểm kỳ ở trang Điểm học phần rồi chạy lại." />}
        {finalization.isError && <Alert type="error" showIcon title={finalization.error.message} />}
        <Typography.Text type="secondary">Chạy lại sẽ ghi đè kết quả của sinh viên trong phạm vi tại học kỳ đó. <InfoHint text="Mỗi sinh viên được đối chiếu theo mã CTĐT trong hồ sơ: CTĐT chuyên ngành với phần chung và chuyên ngành của khung, CTĐT chung với phần chung. Chỉ xét lượt học đến hết học kỳ đã chọn." /></Typography.Text>
        {(years.isError || cohorts.isError || classes.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, khóa hoặc lớp." />}
        {run.isError && <Alert type="error" showIcon title={run.error.message} />}
      </Space>
    </Modal>
  );
}

// The stored results of a term, for the whole faculty or a cohort or class; filters live in the URL.
function TermResults() {
  const location = useLocation();
  const client = useQueryClient();
  const canRun = useCan("curriculum_progress.run");
  const [runOpen, setRunOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["course-registrations", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentYear = current.data?.academic_year_id;
  // Set when the current term cannot be checked yet; only a page opened without a term reads it.
  const [latestAssessed, setLatestAssessed] = useState<{ academic_year_id: number; academic_term_id: number } | null>(null);
  const fallback = yearParam === null ? latestAssessed : null;
  const usesCurrent = yearParam === null && typeof currentYear === "number";
  const yearId = fallback ? fallback.academic_year_id : usesCurrent ? currentYear as number : yearParam ? Number(yearParam) : undefined;
  const termId = fallback ? fallback.academic_term_id : usesCurrent ? current.data?.id : params.get("term") ? Number(params.get("term")) : undefined;
  const cohortId = params.get("cohort") ? Number(params.get("cohort")) : undefined;
  const classId = params.get("class") ? Number(params.get("class")) : undefined;
  const status = params.get("status") ?? "";
  const search = foldText((params.get("search") ?? "").trim());
  const update = (changes: Record<string, string | number | undefined | null>) => {
    const next = new URLSearchParams(params);
    if (yearId !== undefined) next.set("year", String(yearId));
    if (termId !== undefined) next.set("term", String(termId));
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === null || value === "") next.delete(key); else next.set(key, String(value));
    }
    setParams(next, { replace: true });
  };
  const years = useQuery({ queryKey: ["catalog", "academic-years", "curriculum-progress"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "curriculum-progress", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const cohorts = useQuery({ queryKey: ["catalog", "cohorts", "curriculum-progress"], queryFn: () => conductCatalogOptions("cohorts") });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "curriculum-progress", cohortId], queryFn: () => conductCatalogOptions("student-classes", cohortId) });
  const query = new URLSearchParams({ academic_term_id: String(termId) });
  if (cohortId !== undefined) query.set("cohort_id", String(cohortId));
  if (classId !== undefined) query.set("student_class_id", String(classId));
  const report = useQuery({
    queryKey: ["curriculum-progress", query.toString()],
    queryFn: () => curriculumProgress(query),
    enabled: termId !== undefined,
  });
  const data = report.data;
  const run = data?.latest_run;
  const assessed = data?.latest_assessed_term;
  // A finalized term that is not checked yet stays: that is where the check is run.
  if (yearParam === null && !fallback && data && !data.scores_finalized && !run && assessed) setLatestAssessed(assessed);
  const rows = (data?.items ?? []).filter((row) =>
    (status === "" || row.status === status) && (search === "" || foldText(row.student_id).includes(search) || foldText(row.name).includes(search)));
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <div className="catalog-toolbar">
        {canRun && <Button type="primary" onClick={() => setRunOpen(true)}>Chạy kiểm tra</Button>}
        {run && <Typography.Text type="secondary">Lần chạy gần nhất: #{run.id} lúc {dateTime(run.created_at)}{run.created_by && ` bởi ${run.created_by}`}, {runScopeLabel(run)}{!run.totals_hidden && `, ${run.student_count} sinh viên`}</Typography.Text>}
      </div>
      <FilterBar hint={<InfoHint text="Kết quả đã lưu của lần kiểm tra gần nhất trên học kỳ, đối chiếu với khung CTĐT qua ánh xạ học phần đã duyệt của CTĐT áp dụng. TC tính vào khung gồm học phần bắt buộc đã đạt và tín chỉ tự chọn trong giới hạn tối thiểu của từng nhóm; không gồm GDTC, GDQP–AN. “Hoàn thành khung” không phải kết luận đủ điều kiện tốt nghiệp." />} onClear={(cohortId !== undefined || classId !== undefined || status !== "" || search !== "") && (() => update({ cohort: undefined, class: undefined, status: undefined, search: undefined }))} total={data && run ? rows.length : undefined}>
        <DebouncedInput className="catalog-filter catalog-filter-wide" aria-label="Tìm sinh viên" prefix={<SearchOutlined aria-hidden="true" />} placeholder="MSSV, họ tên" allowClear value={params.get("search") ?? ""} onValueChange={(search) => update({ search })} />
        <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Chọn" showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
          options={(years.data ?? []).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => b.label.localeCompare(a.label))}
          onChange={(value) => update({ year: value, term: undefined })} />
        <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Chọn" disabled={yearId === undefined} loading={yearId !== undefined && terms.isPending} value={termId}
          options={(terms.data ?? []).filter((item) => item.academic_year_id === yearId).map((item) => ({ value: item.id, label: item.code }))}
          onChange={(value) => update({ term: value })} />
        <Select className="catalog-filter" aria-label="Khóa" prefix="Khóa" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={cohorts.isPending} value={cohortId}
          options={(cohorts.data ?? []).map((item) => ({ value: item.id, label: item.name ? `${item.code} — ${item.name}` : item.code })).sort((a, b) => b.label.localeCompare(a.label))}
          onChange={(value) => update({ cohort: value, class: undefined })} />
        <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending} value={classId}
          options={(classes.data ?? []).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => a.label.localeCompare(b.label))}
          onChange={(value) => update({ class: value })} />
        {fallback && <FallbackTermTag onCurrent={() => update({ year: currentYear as number, term: current.data?.id })} />}
      </FilterBar>
      {(years.isError || terms.isError || cohorts.isError || classes.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ, khóa hoặc lớp." />}
      {termId === undefined && <Alert type="info" showIcon title="Chọn năm học và học kỳ để xem kết quả kiểm tra hoàn thành khung." />}
      {report.isError && <Alert type="error" showIcon title={report.error.message} action={<Button onClick={() => void report.refetch()}>Thử lại</Button>} />}
      {data && !run && <Alert type="info" showIcon title={data.scores_finalized ? "Học kỳ này chưa được kiểm tra. Bấm “Chạy kiểm tra” để đối chiếu sinh viên với khung CTĐT." : "Học kỳ này chưa chốt điểm nên chưa chạy được kiểm tra."}
        action={assessed && <Button onClick={() => update({ year: assessed.academic_year_id, term: assessed.academic_term_id, status: undefined })}>Xem {assessed.term_code} ({assessed.year_study}), kỳ gần nhất đã kiểm tra</Button>} />}
      {data && data.items.length > 0 && <Space wrap size={[4, 8]} aria-label="Lọc theo trạng thái">
        <Tag.CheckableTag checked={status === ""} onChange={() => update({ status: undefined })}>Tất cả ({data.items.length})</Tag.CheckableTag>
        {Object.entries(curriculumStatus).filter(([key]) => data.counts[key]).map(([key, { label }]) =>
          <Tag.CheckableTag key={key} checked={status === key} onChange={(checked) => update({ status: checked ? key : undefined })}>{label} ({data.counts[key]})</Tag.CheckableTag>)}
      </Space>}
      {data && data.items.length > 0 && <div className="catalog-table-scroll">
        <Table<CurriculumProgressSummary>
          rowKey="student_id"
          dataSource={rows}
          scroll={{ x: 1200 }}
          pagination={rows.length > 100 ? { pageSize: 100, showSizeChanger: false } : false}
          locale={{ emptyText: "Không có sinh viên phù hợp." }}
          columns={[
            { title: "MSSV", key: "student", render: (_, row) => <Link to={progressDetailPath(row.student_id, data.academic_term_id)} state={{ from: location.search }}>{row.student_id}</Link> },
            { ...nowrapColumn, title: "Họ tên", key: "name", render: (_, row) => <>{row.name}{!row.active && <><br /><Typography.Text type="secondary">Không còn học</Typography.Text></>}</> },
            { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
            { ...centerColumn, title: "CTĐT", key: "program", render: (_, row) => <>{row.study_program_code || "—"}{programStatus[row.program_status] && <><br /><Typography.Text type="secondary">{programStatus[row.program_status]}</Typography.Text></>}</> },
            { title: "Phạm vi đối chiếu", key: "scope", render: (_, row) => row.scope === "TRACK" ? trackLabel[row.track] ?? (row.track || scopeLabel.TRACK) : row.scope ? scopeLabel[row.scope] : "—" },
            { ...numberColumn, title: "Kỳ thứ", key: "semester", render: (_, row) => row.evaluation_semester ?? "—" },
            { ...centerColumn, title: "TC tính vào khung / tốt nghiệp", key: "credits", render: (_, row) => <CreditProgress counted={row.counted_credits} graduation={row.graduation_credits} /> },
            { ...centerColumn, title: "Phần chung", key: "common", render: (_, row) => <PartCredits counted={row.common_counted_credits} required={row.common_required_credits} /> },
            { ...centerColumn, title: "Phần chuyên ngành", key: "track", render: (_, row) => <PartCredits counted={row.track_counted_credits} required={row.track_required_credits} empty={row.scope === "COMMON" ? "Chưa chọn chuyên ngành" : "—"} /> },
            { ...centerColumn, title: "Còn lại", key: "remaining", render: (_, row) => row.status === "NO_DATA" || row.program_status !== "OK" ? "—" : `${row.remaining_required} học phần · ${row.remaining_groups} nhóm` },
            { ...numberColumn, title: "Vấn đề dữ liệu", key: "issues", render: (_, row) => row.data_issues > 0 && <Tag color="gold">{row.data_issues}</Tag> },
            { ...centerColumn, title: "Trạng thái", key: "status", render: (_, row) => <Tag color={curriculumStatus[row.status]?.color}>{statusLabel(row)}</Tag> },
          ]}
        />
      </div>}
      {report.isFetching && !data && <Typography.Text>Đang tải…</Typography.Text>}
      {runOpen && <RunModal initial={{ yearId, termId }} onClose={() => setRunOpen(false)} onCreated={(created) => {
        setRunOpen(false);
        void client.invalidateQueries({ queryKey: ["curriculum-progress"] });
        update({ year: created.academic_year_id, term: created.academic_term_id });
      }} />}
    </Space>
  );
}

export default function CurriculumProgressPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "so-sanh" ? "so-sanh" : "ket-qua";
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Kiểm tra hoàn thành khung CTĐT</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Tabs activeKey={view} onChange={(key) => setParams(key === "so-sanh" ? { view: key } : {}, { replace: true })} items={[
            { key: "ket-qua", label: "Kết quả theo học kỳ", children: view === "ket-qua" && <TermResults /> },
            { key: "so-sanh", label: "So sánh khóa", children: view === "so-sanh" && <CohortComparison /> },
          ]} />
        </Card>
      </Space>
    </div>
  );
}
