import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Checkbox, Descriptions, Form, Modal, Popconfirm, Radio, Select, Space, Spin, Table, Tag, Typography } from "antd";
import { Link, useLocation, useSearchParams } from "react-router";
import { studentProfilePath } from "../students/studentNavigation";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { conductCatalogOptions } from "../conduct/api";
import { termScoreStatus } from "../scores/api";
import {
  atRiskLevel, copiedByDefault, copyCriteria, createRun, scorePercent, criterionNames, criterionRule, levelRanges, levels, listAssessments, listCriteriaSets, listRuns, previewRun, reviewStatuses, scoreHelp, termName,
  type CopySource, type Run, type RunScope, type WarningResult,
} from "./api";
import LevelTag, { ActionTag, CriterionTags } from "./LevelTag";
import ReviewTag from "./ReviewTag";
import ReviewModal from "./ReviewModal";
import ConductScore from "./ConductScore";
import ActivityCount from "./ActivityCount";
import { useCan } from "../auth/session";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import { FilterBar } from "../../shared/ui/FilterBar";
import { centerColumn, nowrapColumn, wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN");
const runScopeLabel = (run: Run) => [...run.cohort_codes, ...run.class_codes].join(", ") || "Tất cả sinh viên";
// One criterion at any level or at one, worded as the chips of the list are.
const criterionOptions = Object.entries(criterionNames).map(([type, name]) => ({
  label: name,
  options: [{ value: type, label: `${name}: mọi mức` }, ...[4, 3, 2, 1].map((l) => ({ value: `${type}:${l}`, label: `${name}: ${levels[l]!.label}` }))],
}));

const activityHelp = [
  "Số hoạt động sinh viên đã tham gia trên số đã diễn ra tới lúc chạy đánh giá.",
  "Tham gia là có mặt và đã nộp minh chứng không bị từ chối.",
  "Sinh viên Theo dõi, Chú ý không tham gia hoạt động nào được gắn nhãn Ưu tiên rà soát.",
];

type RunTarget = { yearId?: number; termId?: number };

const criteriaList = (types: string[]) => types.map((type) => criterionNames[type] ?? type).join(", ");
// The default source is the latest main term; the summer term only when there is no other (SPEC 09 §5.1).
const defaultSource = (sources: CopySource[]) => sources.find((source) => source.term_code !== "HK03") ?? sources[0];

// RunModal picks the target term and the cohorts or classes to evaluate, shows the criteria that
// will apply and how complete the term's data is, so the run waits until scores are in.
function RunModal({ initial, onClose, onCreated }: { initial: RunTarget; onClose: () => void; onCreated: (run: Run) => void }) {
  const [target, setTarget] = useState(initial);
  const [scope, setScope] = useState<RunScope>({ cohort_ids: [], student_class_ids: [] });
  const [setId, setSetId] = useState<number>();
  const years = useQuery({ queryKey: ["catalog", "academic-years", "academic-warnings"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "academic-warnings", target.yearId], queryFn: () => conductCatalogOptions("academic-terms", target.yearId), enabled: target.yearId !== undefined });
  const cohorts = useQuery({ queryKey: ["catalog", "cohorts", "academic-warnings"], queryFn: () => conductCatalogOptions("cohorts") });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "academic-warnings"], queryFn: () => conductCatalogOptions("student-classes") });
  const sets = useQuery({ queryKey: ["academic-warnings", "criteria-sets"], queryFn: listCriteriaSets });
  const preview = useQuery({
    queryKey: ["academic-warnings", "run-preview", target.termId, scope],
    queryFn: () => previewRun(target.termId as number, scope),
    enabled: target.termId !== undefined,
  });
  const selected = sets.data?.find((set) => set.id === setId) ?? sets.data?.find((set) => set.is_default);
  const targetRuns = useQuery({ queryKey: ["academic-warnings", "runs", target.termId], queryFn: () => listRuns(target.termId as number), enabled: target.termId !== undefined });
  // On a term not finalized, the score criteria may be copied from a finalized term (SPEC 09 §5.1).
  // The dialog starts from what the term's last early run copied, so running again keeps the same
  // criteria. Without one, copying is on with the latest main term and every enabled score criterion;
  // outstanding credits are evaluated on the term unless ticked.
  const latest = targetRuns.data?.[0];
  const last = latest && !latest.scores_finalized ? latest : undefined;
  const [copyChoice, setCopyOn] = useState<boolean>();
  const copyOn = copyChoice ?? (last === undefined || last.copy_source !== null);
  const [sourceId, setSourceId] = useState<number>();
  const [copied, setCopied] = useState<string[]>();
  const sources = preview.data && !preview.data.scores_finalized ? preview.data.copy_sources : [];
  const source = sources.find((item) => item.academic_term_id === (sourceId ?? last?.copy_source?.academic_term_id)) ?? defaultSource(sources);
  const copyable = copyCriteria.filter((type) => selected?.criteria.some((c) => c.criterion_type === type && c.is_enabled));
  const copiedCriteria = (copied ?? last?.copy_source?.criteria ?? copyable.filter(copiedByDefault)).filter((type) => copyable.includes(type));
  const copying = copyOn && source !== undefined;
  const sourcePreview = useQuery({
    queryKey: ["academic-warnings", "run-preview", target.termId, scope, source?.academic_term_id],
    queryFn: () => previewRun(target.termId as number, scope, source?.academic_term_id),
    enabled: target.termId !== undefined && copying,
  });
  const run = useMutation({
    mutationFn: () => createRun(target.termId as number, selected?.id ?? 0, scope,
      copying ? { copy_source_term_id: source.academic_term_id, copied_criteria: copiedCriteria } : undefined),
    onSuccess: onCreated,
  });
  const year = years.data?.find((item) => item.id === target.yearId);
  const term = terms.data?.find((item) => item.id === target.termId);
  const classOptions = (classes.data ?? [])
    .filter((item) => scope.cohort_ids.length === 0 || scope.cohort_ids.includes(item.cohort_id ?? -1))
    .map((item) => ({ value: item.id, label: item.code })).sort((a, b) => a.label.localeCompare(b.label));
  const p = preview.data;
  const readiness = () => {
    if (!p) return null;
    if (!p.scores_finalized) return <Alert type="warning" showIcon title="Kỳ chưa chốt điểm: đây là sàng lọc đầu kỳ." description="TC nợ đọng và không đăng ký học phần được đánh giá trên kỳ này. TC không đạt, TB học kỳ, TB tích lũy (và TC nợ đọng, nếu tick) được chép từ kết quả của kỳ đã chốt nếu chọn bên dưới; tiêu chí theo điểm không chép ghi “Kỳ chưa chốt điểm”. Chốt điểm kỳ ở trang Điểm học phần rồi chạy lại để có đủ các tiêu chí trên dữ liệu của kỳ." />;
    if (p.student_count === 0) return <Alert type="warning" showIcon title="Chưa có dữ liệu đăng ký hoặc kết quả học kỳ trong phạm vi đã chọn; đợt đánh giá sẽ không có sinh viên." />;
    if (p.pending_students > 0) return <Alert type="warning" showIcon title={`${p.pending_students} sinh viên còn học phần chờ điểm trong kỳ.`} description="TB học kỳ, TB tích lũy và TC không đạt có thể chưa chính thức. Nên chạy đánh giá khi học kỳ đã đủ điểm." />;
    if (p.term_result_students < p.registered_students) return <Alert type="info" showIcon title={`${p.registered_students - p.term_result_students} sinh viên có đăng ký nhưng chưa có TB học kỳ; tiêu chí TB học kỳ sẽ ghi “Chưa đủ dữ liệu”.`} />;
    return <Alert type="success" showIcon title="Học kỳ đã có điểm cho các sinh viên đăng ký học phần." />;
  };
  // A run on a term that is open again replaces the results computed while it was closed.
  const overwrites = p !== undefined && !p.scores_finalized && (targetRuns.data ?? []).some((item) => item.scores_finalized);
  const waiting = target.termId !== undefined && (preview.isPending || targetRuns.isPending);
  const submit = <Button type="primary" loading={run.isPending} disabled={selected === undefined || target.termId === undefined || waiting} onClick={overwrites ? undefined : () => run.mutate()}>Chạy đánh giá</Button>;
  return (
    <Modal open width={820} title="Chạy đánh giá cảnh báo học tập" onCancel={() => !run.isPending && onClose()}
      footer={<Space><Button onClick={onClose} disabled={run.isPending}>Hủy</Button>{overwrites
        ? <Popconfirm title="Ghi đè kết quả đã tính lúc chốt điểm?" description="Kỳ đang được mở lại. Chạy bây giờ sẽ thay kết quả của sinh viên trong phạm vi bằng sàng lọc đầu kỳ." okText="Ghi đè" cancelText="Hủy" onConfirm={() => run.mutate()}>{submit}</Popconfirm>
        : submit}</Space>}>
      <Space orientation="vertical" size="middle" className="w-full">
        <Form layout="vertical" component="div" className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <Form.Item label="Năm học" required>
            <Select aria-label="Năm học đánh giá" className="w-full" placeholder="Chọn năm học" showSearch optionFilterProp="label" loading={years.isPending} value={target.yearId}
              options={(years.data ?? []).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => b.label.localeCompare(a.label))}
              onChange={(value: number) => setTarget({ yearId: value, termId: undefined })} />
          </Form.Item>
          <Form.Item label="Học kỳ" required>
            <Select aria-label="Học kỳ đánh giá" className="w-full" placeholder="Chọn học kỳ" disabled={target.yearId === undefined} loading={target.yearId !== undefined && terms.isPending} value={target.termId}
              options={(terms.data ?? []).filter((item) => item.academic_year_id === target.yearId).map((item) => ({ value: item.id, label: String(item.code) }))}
              onChange={(value: number) => setTarget({ ...target, termId: value })} />
          </Form.Item>
          <Form.Item label="Bộ tiêu chí" required className="sm:col-span-2">
            <Select aria-label="Bộ tiêu chí" className="w-full" loading={sets.isPending} value={selected?.id} onChange={setSetId}
              options={(sets.data ?? []).map((set) => ({ value: set.id, label: `${set.code} — ${set.name}${set.is_default ? " (mặc định)" : ""}` }))} />
          </Form.Item>
          <Form.Item label="Khóa">
            <Select aria-label="Khóa đánh giá" className="w-full" mode="multiple" allowClear placeholder="Tất cả khóa" optionFilterProp="label" loading={cohorts.isPending} value={scope.cohort_ids}
              options={(cohorts.data ?? []).map((item) => ({ value: item.id, label: item.name ? `${item.code} — ${item.name}` : item.code })).sort((a, b) => b.label.localeCompare(a.label))}
              onChange={(value: number[]) => {
                const inCohorts = (id: number) => value.length === 0 || value.includes(classes.data?.find((item) => item.id === id)?.cohort_id ?? -1);
                setScope({ cohort_ids: value, student_class_ids: scope.student_class_ids.filter(inCohorts) });
              }} />
          </Form.Item>
          <Form.Item label="Lớp">
            <Select aria-label="Lớp đánh giá" className="w-full" mode="multiple" allowClear placeholder={scope.cohort_ids.length ? "Tất cả lớp của khóa đã chọn" : "Tất cả lớp"} optionFilterProp="label" loading={classes.isPending} value={scope.student_class_ids}
              options={classOptions} onChange={(value: number[]) => setScope({ ...scope, student_class_ids: value })} />
          </Form.Item>
        </Form>
        {selected && (
          <Card size="small" title={<>{`Tiêu chí của bộ ${selected.code}`} <InfoHint text={`Mức của sinh viên là mức cao nhất trong các tiêu chí đang dùng; mức ${levels[4].label} là đúng điều kiện cảnh báo của quy chế.`} /></>}>
            <Table
              rowKey="criterion_type" size="small" pagination={false}
              dataSource={[...selected.criteria].sort((a, b) => a.sort_order - b.sort_order)}
              rowClassName={(c) => c.is_enabled ? "" : "opacity-50"}
              columns={[
                { title: "Tiêu chí", dataIndex: "criterion_type", render: (value: string) => criterionNames[value] ?? value },
                { title: `${levels[4].label} khi`, key: "rule", render: (_, c) => c.is_enabled ? criterionRule(c) : "Không dùng trong bộ này" },
                { title: `${levels[1].label} / ${levels[2].label} / ${levels[3].label}`, key: "levels", render: (_, c) => c.is_enabled ? levelRanges(c).join(" · ") || "—" : "—" },
              ]}
            />
            <Typography.Paragraph className="mt-3 mb-0">{`Ưu tiên rà soát: sinh viên Theo dõi, Chú ý có điểm rèn luyện dưới ${selected.conduct_score_threshold ?? 65}.`}</Typography.Paragraph>
          </Card>
        )}
        <Card size="small" title={year && term ? `Dữ liệu đến hết học kỳ ${year.code}/${term.code}` : "Dữ liệu học kỳ"}>
          {target.termId === undefined ? <Typography.Text type="secondary">Chọn năm học và học kỳ để xem dữ liệu sẽ được đánh giá.</Typography.Text> : (
            <Spin spinning={preview.isFetching}>
              <Space orientation="vertical" size="small" className="w-full">
                {p && <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={[
                  { key: "students", label: "Sinh viên sẽ được đánh giá", children: p.student_count },
                  { key: "registered", label: "Có đăng ký học phần trong kỳ", children: p.registered_students },
                  { key: "results", label: "Có TB học kỳ", children: p.term_result_students },
                  { key: "pending", label: "Còn học phần chờ điểm", children: p.pending_students },
                ]} />}
                {readiness()}
                {preview.isError && <Alert type="error" showIcon title={preview.error.message} />}
              </Space>
            </Spin>
          )}
        </Card>
        {p && !p.scores_finalized && (
          <Card size="small" title="Chép tiêu chí từ kỳ đã chốt">
            {sources.length === 0 ? <Alert type="info" showIcon title="Chưa có kỳ nào trước kỳ này đã chốt điểm và có kết quả đánh giá trên điểm đã chốt; các tiêu chí theo điểm sẽ ghi “Kỳ chưa chốt điểm”." /> : (
              <Space orientation="vertical" size="small" className="w-full">
                <Checkbox checked={copyOn} onChange={(event) => setCopyOn(event.target.checked)}>Chép dữ liệu tiêu chí từ kết quả đã lưu của kỳ đã chốt</Checkbox>
                <InfoHint text="Mức cảnh báo, mức rủi ro và căn cứ được chép nguyên từ kết quả của kỳ được chép (theo bộ tiêu chí lúc chạy kỳ đó), có ghi rõ chép từ kỳ nào và tham gia tính mức của sinh viên. Tiêu chí không tick được đánh giá trên kỳ này (TC nợ đọng tính từ các kỳ đã có kết quả; tiêu chí theo điểm ghi “Kỳ chưa chốt điểm”). Không đăng ký học phần luôn đánh giá trên kỳ này." />
                {copyOn && <>
                  <Form layout="vertical" component="div">
                    <Form.Item label="Chép từ kỳ" required className="mb-2">
                      <Select aria-label="Chép từ kỳ" className="w-full" value={source?.academic_term_id} onChange={setSourceId}
                        options={sources.map((item) => ({ value: item.academic_term_id, label: `${termName(item)} — ${item.student_count} kết quả` }))} />
                    </Form.Item>
                    <Form.Item label="Tiêu chí chép" required className="mb-2">
                      <Checkbox.Group aria-label="Tiêu chí chép" value={copiedCriteria} onChange={(value) => setCopied(value as string[])}
                        options={copyCriteria.map((type) => ({ value: type, label: criterionNames[type], disabled: !copyable.includes(type) }))} />
                    </Form.Item>
                  </Form>
                  {sourcePreview.data && <Typography.Text>{sourcePreview.data.copy_source_students}/{sourcePreview.data.student_count} sinh viên trong phạm vi có kết quả ở kỳ {source && termName(source)}; sinh viên còn lại được ghi là không có kết quả ở kỳ đó cho các tiêu chí chép.</Typography.Text>}
                  {sourcePreview.isError && <Alert type="error" showIcon title={sourcePreview.error.message} />}
                </>}
              </Space>
            )}
          </Card>
        )}
        <Typography.Text type="secondary">Chạy lại sẽ cập nhật kết quả cũ và giữ trạng thái xem xét. <InfoHint text="Hệ thống chỉ dùng dữ liệu đến hết học kỳ đã chọn. Kết quả lưu theo từng sinh viên của học kỳ: chạy lại sẽ cập nhật kết quả của sinh viên trong phạm vi và giữ trạng thái xem xét. Mỗi lần chạy được ghi lại cùng cấu hình bộ tiêu chí lúc chạy." /></Typography.Text>
        {(sets.isError || years.isError || cohorts.isError || classes.isError) && <Alert type="error" showIcon title="Không tải được bộ tiêu chí hoặc danh mục năm học, khóa, lớp." />}
        {run.isError && <Alert type="error" showIcon title={run.error.message} />}
      </Space>
    </Modal>
  );
}

// Without a year the page opens on the current term, like the other term lists.
export default function AcademicWarningsPage() {
  const canRun = useCan("warnings.run");
  const client = useQueryClient();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [runOpen, setRunOpen] = useState(false);
  const [reviewing, setReviewing] = useState<WarningResult>();
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["academic-warnings", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentYear = current.data?.academic_year_id;
  const usesCurrent = yearParam === null && typeof currentYear === "number";
  const yearId = usesCurrent ? currentYear as number : yearParam && yearParam !== "all" ? Number(yearParam) : undefined;
  const termId = usesCurrent ? current.data?.id : params.get("term") ? Number(params.get("term")) : undefined;
  const page = Number(params.get("page")) || 1;
  const level = params.get("level") ?? "";
  const update = (changes: Record<string, string | number | undefined>, resetPage = true) => {
    const next = new URLSearchParams(params);
    next.set("year", yearId === undefined ? "all" : String(yearId));
    if (termId === undefined) next.delete("term"); else next.set("term", String(termId));
    if (resetPage) next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key); else next.set(key, String(value));
    }
    setParams(next, { replace: true });
  };
  const years = useQuery({ queryKey: ["catalog", "academic-years", "academic-warnings"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "academic-warnings", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "academic-warnings"], queryFn: () => conductCatalogOptions("student-classes") });
  const runs = useQuery({ queryKey: ["academic-warnings", "runs", termId], queryFn: () => listRuns(termId as number), enabled: typeof termId === "number" });
  const query = new URLSearchParams({ academic_term_id: String(termId ?? ""), page: String(page), page_size: "20", level, review_status: params.get("review") ?? "", priority: params.get("priority") ?? "", activity: params.get("activity") ?? "", criterion: params.get("criterion") ?? "", class_code: params.get("class") ?? "", search: params.get("search") ?? "" });
  const results = useQuery({
    queryKey: ["academic-warnings", "results", query.toString()],
    queryFn: () => listAssessments(query),
    enabled: typeof termId === "number",
  });
  const run = runs.data?.[0];
  const finalization = useQuery({ queryKey: ["course-scores", "finalization", termId], queryFn: () => termScoreStatus(termId as number), enabled: typeof termId === "number" });
  // Results computed while the term was closed stay stored after it is opened again.
  const reopened = finalization.data?.finalized === false && (run?.scores_finalized || results.data?.items.some((item) => item.scores_finalized));
  const counts = results.data?.level_counts ?? [];
  // Named in the heading only when the assessed term has no conduct score of its own.
  const conductTerm = results.data?.items[0]?.conduct_term;
  const borrowed = conductTerm && run && (conductTerm.term_code !== run.term_code || conductTerm.year_code !== run.year_code) ? conductTerm : undefined;
  // The thresholds behind the rows shown; runs of different scopes may have used different ones.
  const thresholds = [...new Set(results.data?.items.map((item) => item.conduct_score_threshold ?? 65))].sort((a, b) => a - b);
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Cảnh báo học tập</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <div className="catalog-toolbar">
              {canRun && <Button type="primary" onClick={() => setRunOpen(true)}>Chạy đánh giá</Button>}
              <Link to="/bo-tieu-chi-canh-bao">Bộ tiêu chí</Link>
              {run && <Typography.Text type="secondary">Lần chạy gần nhất lúc {dateTime(run.created_at)}, bộ {run.criteria_set_code}, {runScopeLabel(run)}{!run.totals_hidden && `, ${run.student_count} sinh viên`}</Typography.Text>}
              {(run?.scores_finalized === false || results.data?.items.some((item) => !item.scores_finalized)) && <InfoHint text={run?.copy_source
                ? `Kết quả của kỳ là sàng lọc đầu kỳ: dữ liệu tiêu chí ${criteriaList(run.copy_source.criteria)} lấy từ kết quả đã chốt của kỳ ${termName(run.copy_source)}; các tiêu chí khác đánh giá trên kỳ hiện tại. Chạy lại sau khi chốt điểm kỳ.`
                : "Kết quả của kỳ là sàng lọc đầu kỳ: kỳ chưa chốt điểm khi chạy, chỉ TC nợ đọng và không đăng ký học phần được đánh giá. Chạy lại sau khi chốt điểm kỳ."}>Đầu kỳ</InfoHint>}
              <InfoHint label="Cách xếp mức" text={`Kết quả dùng để theo dõi, không phải quyết định cảnh báo học vụ. Mỗi tiêu chí xếp sinh viên từ ${levels[0].label} đến ${levels[4].label} (${levels[4].label} là đúng điều kiện cảnh báo của quy chế); mức của sinh viên là mức cao nhất. Sinh viên từ mức ${levels[atRiskLevel].label} cần được chú ý.`} />
            </div>
            <FilterBar onClear={["level", "criterion", "review", "priority", "activity", "class", "search"].some((key) => params.get(key)) && (() => update({ level: undefined, criterion: undefined, review: undefined, priority: undefined, activity: undefined, class: undefined, search: undefined }))} total={typeof termId === "number" ? results.data?.pagination.total_count : undefined}>
              <DebouncedInput className="catalog-filter catalog-filter-wide" aria-label="Tìm sinh viên" prefix={<SearchOutlined aria-hidden="true" />} placeholder="MSSV, họ tên" allowClear value={params.get("search") ?? ""} onValueChange={(search) => update({ search })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Chọn" allowClear showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
                options={(years.data ?? []).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => b.label.localeCompare(a.label))}
                onChange={(value) => update({ year: value ?? "all", term: undefined })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Chọn" allowClear disabled={yearId === undefined} loading={yearId !== undefined && terms.isPending} value={termId}
                options={(terms.data ?? []).filter((item) => item.academic_year_id === yearId).map((item) => ({ value: item.id, label: String(item.code) }))}
                onChange={(value) => update({ term: value })} />
              <Select className="catalog-filter catalog-filter-wide" aria-label="Tiêu chí" prefix="Tiêu chí" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" popupMatchSelectWidth={false} value={params.get("criterion") ?? undefined}
                options={criterionOptions} onChange={(value) => update({ criterion: value })} />
              <Select className="catalog-filter" aria-label="Xem xét" prefix="Xem xét" placeholder="Tất cả" allowClear value={params.get("review") ?? undefined}
                options={Object.entries(reviewStatuses).map(([value, item]) => ({ value, label: item.label }))} onChange={(value) => update({ review: value })} />
              <Select className="catalog-filter" aria-label="Rèn luyện" prefix="Rèn luyện" placeholder="Tất cả" allowClear popupMatchSelectWidth={false} value={params.get("priority") ?? undefined}
                options={[{ value: "1", label: "Ưu tiên rà soát" }]} onChange={(value) => update({ priority: value })} />
              <Select className="catalog-filter" aria-label="Hoạt động" prefix="Hoạt động" placeholder="Tất cả" allowClear popupMatchSelectWidth={false} value={params.get("activity") ?? undefined}
                options={[{ value: "1", label: "Ưu tiên rà soát" }]} onChange={(value) => update({ activity: value })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending} value={params.get("class") ?? undefined}
                options={(classes.data ?? []).map((item) => ({ value: String(item.code), label: String(item.code) }))} onChange={(value) => update({ class: value })} />
            </FilterBar>
            {(years.isError || classes.isError || terms.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ hoặc lớp." />}
            {termId === undefined && <Alert type="info" showIcon title="Chọn năm học và học kỳ để xem hoặc chạy đánh giá." />}
            {termId !== undefined && runs.data?.length === 0 && <Alert type="info" showIcon title="Học kỳ này chưa được đánh giá. Bấm “Chạy đánh giá” để xếp mức cho sinh viên." />}
            {(runs.isError || results.isError) && <Alert type="error" showIcon title={(runs.error ?? results.error)?.message} action={<Button onClick={() => void (runs.isError ? runs.refetch() : results.refetch())}>Thử lại</Button>} />}
            {reopened && <Alert type="warning" showIcon title="Kỳ đã được mở lại: kết quả dưới đây được tính khi kỳ còn chốt điểm." description={canRun ? "Chạy đánh giá bây giờ sẽ ghi đè bằng sàng lọc đầu kỳ. Chốt điểm lại rồi chạy đánh giá nếu điểm của kỳ có thay đổi." : undefined} />}
            {results.data && (
              <Radio.Group optionType="button" aria-label="Mức cảnh báo" value={level} onChange={(event) => update({ level: event.target.value as string })}
                options={[
                  { value: "", label: `Tất cả (${counts.reduce((sum, n) => sum + n, 0) + results.data.unleveled})` },
                  ...[4, 3, 2, 1, 0].map((l) => ({ value: String(l), label: `${levels[l].label} (${counts[l] ?? 0})` })),
                  ...(results.data.unleveled > 0 ? [{ value: "NONE", label: `Chưa đủ dữ liệu (${results.data.unleveled})` }] : []),
                ]} />
            )}
            <div className="catalog-table-scroll">
              <Table<WarningResult>
                rowKey="id"
                loading={results.isFetching && !results.data}
                dataSource={typeof termId === "number" ? results.data?.items ?? [] : []}
                scroll={{ x: 1086 }}
                locale={{ emptyText: "Không có sinh viên phù hợp." }}
                onRow={(row) => ({ onClick: () => setReviewing(row), style: { cursor: "pointer" } })}
                columns={[
                  { ...nowrapColumn, width: 80, title: "MSSV", dataIndex: "student_id", render: (id: string) => <Link to={studentProfilePath(id, "canh-bao")} state={{ back: { to: `/canh-bao-hoc-tap${location.search}`, label: "Danh sách cảnh báo" } }} onClick={(e) => e.stopPropagation()}>{id}</Link> },
                  { title: "Họ tên", width: 96, dataIndex: "student_name" },
                  { ...centerColumn, width: 66, title: "Lớp", dataIndex: "class_code", render: (value: string) => value || "—" },
                  { ...wideNumberColumn, width: 86, title: "Mức cảnh báo", dataIndex: "level", render: (value: number | null) => <LevelTag level={value} /> },
                  { ...wideNumberColumn, width: 80, title: <>Mức rủi ro <InfoHint label="Mức rủi ro là gì" text={scoreHelp} /></>, dataIndex: "score", render: (value: number | null) => scorePercent(value) },
                  { ...wideNumberColumn, width: 92, title: <>Rèn luyện{borrowed && ` ${termName(borrowed)}`} <InfoHint label="Điểm rèn luyện dùng thế nào" text={`Điểm rèn luyện không làm đổi mức cảnh báo. Điểm dưới ${thresholds.length > 1 ? `ngưỡng lúc chạy đánh giá (${thresholds.join(", ")})` : thresholds[0] ?? "ngưỡng của bộ tiêu chí"}: sinh viên Theo dõi, Chú ý được gắn nhãn Ưu tiên rà soát và xếp ngay sau sinh viên Nguy cơ, Vi phạm. Học kỳ chưa có điểm rèn luyện dùng điểm của học kỳ gần nhất trước đó, ghi trên đầu cột.`} /></>, key: "conduct", render: (_, row) => <ConductScore row={row} /> },
                  { ...wideNumberColumn, width: 92, title: <>Hoạt động <InfoHint label="Hoạt động tính thế nào" text={activityHelp.map((line) => <div key={line}>{line}</div>)} /></>, key: "activity", render: (_, row) => <ActivityCount row={row} /> },
                  { ...centerColumn, width: 116, title: "Việc cần làm", key: "action", render: (_, row) => <ActionTag row={row} /> },
                  { title: "Tiêu chí theo mức", width: 192, key: "criteria", className: "warning-criteria-cell", render: (_, row) => <CriterionTags evidence={row.evidence} /> },
                  { ...wideNumberColumn, width: 88, title: "QĐ cảnh báo", dataIndex: "has_official_warning", render: (value: boolean) => value ? <Tag color="orange">Đã có QĐ</Tag> : "—" },
                  { ...centerColumn, width: 98, title: "Xem xét", key: "review", fixed: "right", render: (_, row) => <ReviewTag row={row} /> },
                ]}
                pagination={{ current: page, pageSize: 20, total: results.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (value) => update({ page: value }, false) }}
              />
            </div>
          </Space>
        </Card>
      </Space>
      {runOpen && (
        <RunModal initial={{ yearId, termId }} onClose={() => setRunOpen(false)} onCreated={(created) => {
          setRunOpen(false);
          void client.invalidateQueries({ queryKey: ["academic-warnings", "runs"] });
          void client.invalidateQueries({ queryKey: ["academic-warnings", "results"] });
          const next = new URLSearchParams({ year: String(created.academic_year_id), term: String(created.academic_term_id) });
          setParams(next, { replace: true });
        }} />
      )}
      {reviewing && <ReviewModal row={reviewing} termId={termId} onClose={() => setReviewing(undefined)} />}
    </div>
  );
}
