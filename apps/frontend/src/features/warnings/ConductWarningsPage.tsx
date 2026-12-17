import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Radio, Select, Space, Table, Typography } from "antd";
import { Link, useLocation, useSearchParams } from "react-router";
import { studentProfilePath } from "../students/studentNavigation";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { conductCatalogOptions } from "../conduct/api";
import { reviewStatuses, scorePercent, type Run, type WarningResult } from "./api";
import { conductCriterionLevels, conductKind, isConductTerm, WarningKindContext } from "./kind";
import LevelTag, { CriterionTags } from "./LevelTag";
import ReviewTag from "./ReviewTag";
import ReviewModal from "./ReviewModal";
import ConductRunModal from "./ConductRunModal";
import { useCan } from "../auth/session";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import { FilterBar } from "../../shared/ui/FilterBar";
import { centerColumn, nowrapColumn, numberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const { api, criterionNames, levels, listPath, queryKey, scoreHelp, setsPath } = conductKind;
const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN");
const runScopeLabel = (run: Run) => [...run.cohort_codes, ...run.class_codes].join(", ") || "Tất cả sinh viên";
// One criterion at any level or at one, worded as the chips of the list are.
const criterionOptions = Object.entries(criterionNames).map(([type, name]) => {
  const own = conductCriterionLevels(type).map((l) => ({ value: `${type}:${l}`, label: `${name}: ${levels[l]!.label}` }));
  return { label: name, options: own.length > 1 ? [{ value: type, label: `${name}: mọi mức` }, ...own] : own };
});

// The academic warnings page for conduct scores: same toolbar, filters, columns and review. Without
// a year it opens on the current term.
export default function ConductWarningsPage() {
  const canRun = useCan("warnings.run");
  const client = useQueryClient();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [runOpen, setRunOpen] = useState(false);
  const [reviewing, setReviewing] = useState<WarningResult>();
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: [queryKey, "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentYear = current.data?.academic_year_id;
  const usesCurrent = yearParam === null && typeof currentYear === "number";
  const yearId = usesCurrent ? currentYear as number : yearParam && yearParam !== "all" ? Number(yearParam) : undefined;
  const currentTermId = current.data && isConductTerm(current.data) ? current.data.id : undefined;
  const termId = usesCurrent ? currentTermId : params.get("term") ? Number(params.get("term")) : undefined;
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
  const runs = useQuery({ queryKey: [queryKey, "runs", termId], queryFn: () => api.listRuns(termId as number), enabled: typeof termId === "number" });
  const query = new URLSearchParams({ academic_term_id: String(termId ?? ""), page: String(page), page_size: "20", level, review_status: params.get("review") ?? "", criterion: params.get("criterion") ?? "", class_code: params.get("class") ?? "", search: params.get("search") ?? "" });
  const results = useQuery({
    queryKey: [queryKey, "results", query.toString()],
    queryFn: () => api.listAssessments(query),
    enabled: typeof termId === "number",
  });
  const run = runs.data?.[0];
  const counts = results.data?.level_counts ?? [];
  return (
    <WarningKindContext.Provider value={conductKind}>
      <div className="admin-page catalog-page">
        <h1 className="admin-visually-hidden">Cảnh báo rèn luyện</h1>
        <Space orientation="vertical" size="large" className="catalog-page-content">
          <Card className="catalog-card">
            <Space orientation="vertical" size="middle" className="w-full">
              <div className="catalog-toolbar">
                {canRun && <Button type="primary" onClick={() => setRunOpen(true)}>Chạy đánh giá</Button>}
                <Link to={setsPath()}>Bộ tiêu chí</Link>
                {run && <Typography.Text type="secondary">Lần chạy gần nhất lúc {dateTime(run.created_at)}, bộ {run.criteria_set_code}, {runScopeLabel(run)}{!run.totals_hidden && `, ${run.student_count} sinh viên`}</Typography.Text>}
                <InfoHint label="Cách xếp mức" text="Kết quả dùng để theo dõi và hỗ trợ, không phải quyết định kỷ luật. Mức của sinh viên là mức cao nhất trong các tiêu chí." />
              </div>
              <FilterBar onClear={["level", "criterion", "review", "class", "search"].some((key) => params.get(key)) && (() => update({ level: undefined, criterion: undefined, review: undefined, class: undefined, search: undefined }))} total={typeof termId === "number" ? results.data?.pagination.total_count : undefined}>
                <DebouncedInput className="catalog-filter catalog-filter-wide" aria-label="Tìm sinh viên" prefix={<SearchOutlined aria-hidden="true" />} placeholder="MSSV, họ tên" allowClear value={params.get("search") ?? ""} onValueChange={(search) => update({ search })} />
                <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Chọn" allowClear showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
                  options={(years.data ?? []).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => b.label.localeCompare(a.label))}
                  onChange={(value) => update({ year: value ?? "all", term: undefined })} />
                <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Chọn" allowClear disabled={yearId === undefined} loading={yearId !== undefined && terms.isPending} value={termId}
                  options={(terms.data ?? []).filter((item) => item.academic_year_id === yearId && isConductTerm(item)).map((item) => ({ value: item.id, label: String(item.code) }))}
                  onChange={(value) => update({ term: value })} />
                <Select className="catalog-filter catalog-filter-wide" aria-label="Tiêu chí" prefix="Tiêu chí" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" popupMatchSelectWidth={false} value={params.get("criterion") ?? undefined}
                  options={criterionOptions} onChange={(value) => update({ criterion: value })} />
                <Select className="catalog-filter" aria-label="Xem xét" prefix="Xem xét" placeholder="Tất cả" allowClear value={params.get("review") ?? undefined}
                  options={Object.entries(reviewStatuses).map(([value, item]) => ({ value, label: item.label }))} onChange={(value) => update({ review: value })} />
                <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending} value={params.get("class") ?? undefined}
                  options={(classes.data ?? []).map((item) => ({ value: String(item.code), label: String(item.code) }))} onChange={(value) => update({ class: value })} />
              </FilterBar>
              {(years.isError || classes.isError || terms.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ hoặc lớp." />}
              {termId === undefined && <Alert type="info" showIcon title="Chọn năm học và học kỳ để xem hoặc chạy đánh giá." />}
              {termId !== undefined && runs.data?.length === 0 && <Alert type="info" showIcon title="Học kỳ này chưa được đánh giá. Bấm “Chạy đánh giá” để xếp mức cho sinh viên." />}
              {(runs.isError || results.isError) && <Alert type="error" showIcon title={(runs.error ?? results.error)?.message} action={<Button onClick={() => void (runs.isError ? runs.refetch() : results.refetch())}>Thử lại</Button>} />}
              {results.data && (
                <Radio.Group optionType="button" aria-label="Mức cảnh báo" value={level} onChange={(event) => update({ level: event.target.value as string })}
                  options={[
                    { value: "", label: `Tất cả (${counts.reduce((sum, n) => sum + n, 0) + results.data.unleveled})` },
                    ...[4, 3, 2, 1, 0].map((l) => ({ value: String(l), label: `${levels[l]!.label} (${counts[l] ?? 0})` })),
                    ...(results.data.unleveled > 0 ? [{ value: "NONE", label: `Chưa đủ dữ liệu (${results.data.unleveled})` }] : []),
                  ]} />
              )}
              <div className="catalog-table-scroll">
                <Table<WarningResult>
                  rowKey="id"
                  loading={results.isFetching && !results.data}
                  dataSource={typeof termId === "number" ? results.data?.items ?? [] : []}
                  scroll={{ x: 900 }}
                  locale={{ emptyText: "Không có sinh viên phù hợp." }}
                  onRow={(row) => ({ onClick: () => setReviewing(row), style: { cursor: "pointer" } })}
                  columns={[
                    { ...nowrapColumn, title: "MSSV", dataIndex: "student_id", render: (id: string) => <Link to={studentProfilePath(id, "canh-bao") + "?loai=ren-luyen"} state={{ back: { to: `${listPath}${location.search}`, label: "Danh sách cảnh báo" } }} onClick={(e) => e.stopPropagation()}>{id}</Link> },
                    { ...nowrapColumn, title: "Họ tên", dataIndex: "student_name" },
                    { ...centerColumn, title: "Lớp", dataIndex: "class_code", render: (value: string) => value || "—" },
                    { ...centerColumn, title: "Mức", dataIndex: "level", render: (value: number | null) => <LevelTag level={value} /> },
                    { ...numberColumn, title: <>Chỉ số <InfoHint label="Chỉ số là gì" text={scoreHelp} /></>, dataIndex: "score", render: (value: number | null) => scorePercent(value) },
                    { title: "Tiêu chí theo mức", key: "criteria", render: (_, row) => <CriterionTags evidence={row.evidence} /> },
                    { ...centerColumn, title: "Xem xét", dataIndex: "review_status", render: (value: string, row) => <ReviewTag status={value} level={row.level} /> },
                  ]}
                  pagination={{ current: page, pageSize: 20, total: results.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (value) => update({ page: value }, false) }}
                />
              </div>
            </Space>
          </Card>
        </Space>
        {runOpen && (
          <ConductRunModal initial={{ yearId, termId }} onClose={() => setRunOpen(false)} onCreated={(created) => {
            setRunOpen(false);
            void client.invalidateQueries({ queryKey: [queryKey, "runs"] });
            void client.invalidateQueries({ queryKey: [queryKey, "results"] });
            const next = new URLSearchParams({ year: String(created.academic_year_id), term: String(created.academic_term_id) });
            setParams(next, { replace: true });
          }} />
        )}
        {reviewing && <ReviewModal row={reviewing} onClose={() => setReviewing(undefined)} />}
      </div>
    </WarningKindContext.Provider>
  );
}
