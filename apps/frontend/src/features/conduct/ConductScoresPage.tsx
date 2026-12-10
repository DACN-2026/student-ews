import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Select, Space, Table, Typography } from "antd";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { conductCatalogOptions, listConductScores, type ConductScore } from "./api";
import ConductScoreImport from "./ConductScoreImport";
import { useCan } from "../auth/session";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import { FilterBar } from "../../shared/ui/FilterBar";
import FallbackTermTag from "../../shared/ui/FallbackTermTag";
import { centerColumn, nowrapColumn, wideNumberColumn } from "../../shared/ui/columns";

export const labels: Record<string,string> = {
 StudentScore:"Tự đánh giá",ClassScore:"Lớp đánh giá",DepartmentScore:"GVCN đánh giá",LastScore:"Điểm chính thức",
};
export const scoreKeys = ["StudentScore","ClassScore","DepartmentScore","LastScore"] as const;
export const conductValue = (value: number | null) => value === null ? "Chưa có điểm" : value;
export const conductDetailPath = (row: Pick<ConductScore, "student_id" | "academic_term_id">) =>
  `/ren-luyen/${encodeURIComponent(row.student_id)}/${row.academic_term_id}`;

// Same filter rules as the registration list: without a year the page opens on the current term.
export default function ConductScoresPage() {
  const canImport = useCan("conduct.import");
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [importOpen, setImportOpen] = useState(false);
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["conduct-scores", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentYear = current.data?.academic_year_id;
  // Set when the current term turns out to have no scores; only a page opened without a term reads it.
  const [latestWithScores, setLatestWithScores] = useState<{ academic_year_id: number; academic_term_id: number } | null>(null);
  const fallback = yearParam === null ? latestWithScores : null;
  const usesCurrent = yearParam === null && typeof currentYear === "number";
  const yearId = fallback ? fallback.academic_year_id : usesCurrent ? currentYear as number : yearParam && yearParam !== "all" ? Number(yearParam) : undefined;
  const termId = fallback ? fallback.academic_term_id : usesCurrent ? current.data?.id : params.get("term") ? Number(params.get("term")) : undefined;
  const page = Number(params.get("page")) || 1;
  const search = params.get("search") ?? "";
  const classCode = params.get("class") ?? "";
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
  const years = useQuery({ queryKey: ["catalog", "academic-years", "conduct-scores"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "conduct-scores", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "conduct-scores"], queryFn: () => conductCatalogOptions("student-classes") });
  const query = new URLSearchParams({ page: String(page), page_size: "20", search, class_code: classCode });
  if (yearId !== undefined) query.set("academic_year_id", String(yearId));
  if (termId !== undefined) query.set("academic_term_id", String(termId));
  const scores = useQuery({
    queryKey: ["conduct-scores", "list", query.toString()],
    queryFn: () => listConductScores(query),
    enabled: yearParam !== null || !current.isPending,
  });
  const latest = scores.data?.latest_term;
  if (yearParam === null && !fallback && latest) setLatestWithScores(latest);
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Điểm rèn luyện</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <div className="catalog-toolbar">
              {canImport && <Button type="primary" onClick={() => setImportOpen(true)}>Nhập JSON</Button>}
            </div>
            <FilterBar onClear={(search !== "" || classCode !== "") && (() => update({ search: undefined, class: undefined }))} total={scores.data?.pagination.total_count}>
              <DebouncedInput className="catalog-filter catalog-filter-wide" aria-label="Tìm sinh viên" prefix={<SearchOutlined aria-hidden="true" />} placeholder="MSSV, họ tên" allowClear value={search} onValueChange={(next) => update({ search: next })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
                options={(years.data ?? []).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => b.label.localeCompare(a.label))}
                onChange={(value) => update({ year: value ?? "all", term: undefined })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Tất cả" allowClear disabled={yearId === undefined} loading={yearId !== undefined && terms.isPending} value={termId}
                options={(terms.data ?? []).filter((item) => item.academic_year_id === yearId).map((item) => ({ value: item.id, label: item.code }))}
                onChange={(value) => update({ term: value })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending} value={classCode || undefined}
                options={(classes.data ?? []).map((item) => ({ value: item.code, label: item.code }))}
                onChange={(value) => update({ class: value })} />
              {fallback && <FallbackTermTag onCurrent={() => update({ year: currentYear as number, term: current.data?.id })} />}
            </FilterBar>
            {(years.isError || classes.isError || terms.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ hoặc lớp." />}
            {scores.isError && <Alert type="error" showIcon title={scores.error.message} action={<Button onClick={() => void scores.refetch()}>Thử lại</Button>} />}
            {latest && <Alert type="info" showIcon title="Học kỳ này chưa có điểm rèn luyện."
              action={<Button onClick={() => update({ year: latest.academic_year_id, term: latest.academic_term_id })}>Xem {latest.term_code} ({latest.year_study}), kỳ gần nhất có điểm rèn luyện</Button>} />}
            <div className="catalog-table-scroll">
              <Table<ConductScore>
                rowKey="id"
                loading={scores.isFetching && !scores.data}
                dataSource={scores.data?.items ?? []}
                scroll={{ x: 900 }}
                locale={{ emptyText: "Chưa có điểm rèn luyện phù hợp." }}
                onRow={(row) => ({ onClick: () => void navigate(conductDetailPath(row), { state: { from: location.search } }), style: { cursor: "pointer" } })}
                columns={[
                  { title: "MSSV", key: "student", render: (_, row) => <Link to={conductDetailPath(row)} state={{ from: location.search }} onClick={(event) => event.stopPropagation()}>{row.student_id}</Link> },
                  { ...nowrapColumn, title: "Họ tên hiện tại", dataIndex: "name" },
                  { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
                  { ...centerColumn, title: "Kỳ", key: "term", render: (_, row) => `${row.year_study} / ${row.term_id}` },
                  ...scoreKeys.map((key) => ({ ...wideNumberColumn, title: labels[key], key, render: (_: unknown, row: ConductScore) => conductValue(row.source_data[key]) })),
                ]}
                pagination={{ current: page, pageSize: 20, total: scores.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (value) => update({ page: value }, false) }}
              />
            </div>
            <Typography.Text type="secondary">Mỗi dòng là kết quả một sinh viên/kỳ. Điểm thiếu khác 0; chưa diễn giải trạng thái hoặc tính xếp loại.</Typography.Text>
          </Space>
        </Card>
      </Space>
      {importOpen && <ConductScoreImport onClose={() => setImportOpen(false)} />}
    </div>
  );
}
