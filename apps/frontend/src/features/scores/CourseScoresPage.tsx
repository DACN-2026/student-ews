import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Select, Space, Table } from "antd";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { conductCatalogOptions } from "../conduct/api";
import { amount, gpa, listTermResults, termScoreStatus, type TermResult } from "./api";
import CourseScoreImport from "./CourseScoreImport";
import TermScoreFinalization from "./TermScoreFinalization";
import { useCan } from "../auth/session";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import { FilterBar } from "../../shared/ui/FilterBar";
import { centerColumn, nowrapColumn, wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";
import { usePeriods } from "../catalog/usePeriods";

export const scoreDetailPath = (row: Pick<TermResult, "student_id" | "academic_term_id">) =>
  `/diem-so/${encodeURIComponent(row.student_id)}/${row.academic_term_id}`;

// Without a year the page opens on the latest finalized term, the last one whose scores count; the
// current term when none is finalized.
export default function CourseScoresPage() {
  const canImport = useCan("scores.import");
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [importOpen, setImportOpen] = useState(false);
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["course-scores", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentId = current.data?.id;
  const status = useQuery({ queryKey: ["course-scores", "finalization", currentId], queryFn: () => termScoreStatus(currentId as number), enabled: yearParam === null && currentId !== undefined });
  const resolving = current.isPending || (currentId !== undefined && status.isPending);
  // Kept once chosen, so reopening the shown term does not move the page to another one.
  const [opened, setOpened] = useState<{ year: number; term: number }>();
  const currentYear = current.data?.academic_year_id;
  if (yearParam === null && !opened && !resolving && currentId !== undefined && typeof currentYear === "number") {
    const latest = status.data?.latest_finalized;
    setOpened(latest ? { year: latest.academic_year_id, term: latest.academic_term_id } : { year: currentYear, term: currentId });
  }
  const yearId = yearParam === null ? opened?.year : yearParam !== "all" ? Number(yearParam) : undefined;
  const termId = yearParam === null ? opened?.term : params.get("term") ? Number(params.get("term")) : undefined;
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
  const years = useQuery({ queryKey: ["catalog", "academic-years", "course-scores"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "course-scores", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const periods = usePeriods(years.data);
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "course-scores"], queryFn: () => conductCatalogOptions("student-classes") });
  const query = new URLSearchParams({ page: String(page), page_size: "20", search, class_code: classCode });
  if (yearId !== undefined) query.set("academic_year_id", String(yearId));
  if (termId !== undefined) query.set("academic_term_id", String(termId));
  const results = useQuery({
    queryKey: ["course-scores", "term-results", query.toString()],
    queryFn: () => listTermResults(query),
    enabled: yearParam !== null || (!resolving && (opened !== undefined || !current.data)),
  });
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Điểm học phần</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <div className="catalog-toolbar">
              {canImport && <Button type="primary" onClick={() => setImportOpen(true)}>Nhập dữ liệu</Button>}
            </div>
            <FilterBar hint={<InfoHint text={["Số liệu do trường cung cấp, hệ thống không tính lại.", "Trung bình học kỳ tính cả môn rớt, vắng thi và không có điểm.", "Trung bình tích lũy chỉ lấy lần học tốt nhất của môn đã đạt.", "Xếp loại dựa vào trung bình tích lũy.", "Dấu “—” nghĩa là chưa có dữ liệu, không phải 0."]} />} onClear={(search !== "" || classCode !== "") && (() => update({ search: undefined, class: undefined }))} total={results.data?.pagination.total_count}>
              <DebouncedInput className="catalog-filter catalog-filter-wide" aria-label="Tìm sinh viên" prefix={<SearchOutlined aria-hidden="true" />} placeholder="MSSV, họ tên" allowClear value={search} onValueChange={(next) => update({ search: next })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
                options={periods.years(yearId).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => b.label.localeCompare(a.label))}
                onChange={(value) => update({ year: value ?? "all", term: periods.firstTerm(value)?.id })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Tất cả" allowClear disabled={yearId === undefined} loading={yearId !== undefined && terms.isPending} value={termId}
                options={periods.terms(terms.data, yearId, termId).map((item) => ({ value: item.id, label: item.code }))}
                onChange={(value) => update({ term: value })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending} value={classCode || undefined}
                options={(classes.data ?? []).map((item) => ({ value: item.code, label: item.code }))}
                onChange={(value) => update({ class: value })} />
            </FilterBar>
            {termId !== undefined && <TermScoreFinalization termId={termId} />}
            {(years.isError || classes.isError || terms.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ hoặc lớp." />}
            {results.isError && <Alert type="error" showIcon title={results.error.message} action={<Button onClick={() => void results.refetch()}>Thử lại</Button>} />}
            <div className="catalog-table-scroll">
              <Table<TermResult>
                rowKey={(row) => `${row.student_id}-${row.academic_term_id}`}
                loading={results.isFetching && !results.data}
                dataSource={results.data?.items ?? []}
                scroll={{ x: 900 }}
                locale={{ emptyText: "Chưa có điểm phù hợp." }}
                onRow={(row) => ({ onClick: () => void navigate(scoreDetailPath(row), { state: { from: location.search } }), style: { cursor: "pointer" } })}
                columns={[
                  { title: "MSSV", key: "student", render: (_, row) => <Link to={scoreDetailPath(row)} state={{ from: location.search }} onClick={(event) => event.stopPropagation()}>{row.student_id}</Link> },
                  { ...nowrapColumn, title: "Họ tên hiện tại", dataIndex: "name" },
                  { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
                  { ...centerColumn, title: "Kỳ", key: "term", render: (_, row) => `${row.year_study} / ${row.term_code}` },
                  { ...wideNumberColumn, title: "TB học kỳ (4)", dataIndex: "term_gpa_4", render: gpa },
                  { ...wideNumberColumn, title: "TB học kỳ (10)", dataIndex: "term_gpa_10", render: gpa },
                  { ...wideNumberColumn, title: "TC đạt trong kỳ", dataIndex: "term_passed_credits", render: amount },
                  { ...wideNumberColumn, title: "TB tích lũy (4)", dataIndex: "cumulative_gpa_4", render: gpa },
                  { ...wideNumberColumn, title: "TB tích lũy (10)", dataIndex: "cumulative_gpa_10", render: gpa },
                  { ...wideNumberColumn, title: "TC tích lũy đạt", dataIndex: "cumulative_passed_credits", render: amount },
                  { ...centerColumn, title: "Xếp loại", dataIndex: "classification", render: (value: string) => value || "—" },
                ]}
                pagination={{ current: page, pageSize: 20, total: results.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (value) => update({ page: value }, false) }}
              />
            </div>
          </Space>
        </Card>
      </Space>
      {importOpen && <CourseScoreImport onClose={() => setImportOpen(false)} />}
    </div>
  );
}
