import { useState } from "react";
import { SearchOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Select, Space, Table, Typography } from "antd";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { conductCatalogOptions } from "../conduct/api";
import { listCourseRegistrationTerms, type CourseRegistrationTermSummary } from "./api";
import ComparisonBadge from "./ComparisonBadge";
import CourseRegistrationImport from "./CourseRegistrationImport";
import { useCan } from "../auth/session";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import { FilterBar } from "../../shared/ui/FilterBar";
import { centerColumn, nowrapColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import { usePeriods } from "../catalog/usePeriods";

export const registrationDetailPath = (row: Pick<CourseRegistrationTermSummary, "student_id" | "academic_term_id">) =>
  `/dang-ky-hoc-phan/${encodeURIComponent(row.student_id)}/${row.academic_term_id}`;

// Filters live in the URL so returning from a student keeps them. Without a year the page
// opens on the current term; year=all is the explicit choice of every term.
export default function CourseRegistrationsPage() {
  const canImport = useCan("registrations.import");
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [importOpen, setImportOpen] = useState(false);
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["course-registrations", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentYear = current.data?.academic_year_id;
  const usesCurrent = yearParam === null && typeof currentYear === "number";
  const yearId = usesCurrent ? currentYear as number : yearParam && yearParam !== "all" ? Number(yearParam) : undefined;
  const termId = usesCurrent ? current.data?.id : params.get("term") ? Number(params.get("term")) : undefined;
  const page = Number(params.get("page")) || 1;
  const search = params.get("search") ?? "";
  const course = params.get("course") ?? "";
  const classCode = params.get("class") ?? "";
  const program = params.get("program") ?? "";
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
  const years = useQuery({ queryKey: ["catalog", "academic-years", "course-registrations"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "course-registrations", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const periods = usePeriods(years.data);
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "course-registrations"], queryFn: () => conductCatalogOptions("student-classes") });
  const query = new URLSearchParams({ page: String(page), page_size: "20", search, course, class_code: classCode, study_program_code: program });
  if (yearId !== undefined) query.set("academic_year_id", String(yearId));
  if (termId !== undefined) query.set("academic_term_id", String(termId));
  const summaries = useQuery({
    queryKey: ["course-registrations", "term-summaries", query.toString()],
    queryFn: () => listCourseRegistrationTerms(query),
    enabled: yearParam !== null || !current.isPending,
  });
  const narrowed = [search, classCode, program, course].some(Boolean);
  const clearFilters = () => update({ search: undefined, class: undefined, program: undefined, course: undefined });
  const openStudent = (row: CourseRegistrationTermSummary) => void navigate(registrationDetailPath(row), { state: { from: location.search } });
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Đăng ký học phần</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <div className="catalog-toolbar">
              {canImport && <Button type="primary" onClick={() => setImportOpen(true)}>Nhập dữ liệu</Button>}
            </div>
            <FilterBar onClear={narrowed && clearFilters} total={summaries.data?.pagination.total_count}>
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
              <Select className="catalog-filter" aria-label="CTĐT" prefix="CTĐT" placeholder="Tất cả" allowClear showSearch value={program || undefined}
                options={(summaries.data?.study_programs ?? []).map((code) => ({ value: code, label: code }))}
                onChange={(value) => update({ program: value })} />
              <DebouncedInput className="catalog-filter catalog-filter-wide" aria-label="Có học phần" prefix="Học phần" placeholder="Mã hoặc tên" allowClear value={course} onValueChange={(next) => update({ course: next })} />
            </FilterBar>
            {(years.isError || classes.isError || terms.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ hoặc lớp." />}
            {summaries.isError && <Alert type="error" showIcon title={summaries.error.message} action={<Button onClick={() => void summaries.refetch()}>Thử lại</Button>} />}
            <div className="catalog-table-scroll">
              <Table<CourseRegistrationTermSummary>
                size="small"
                rowKey={(row) => `${row.student_id}-${row.academic_term_id}`}
                loading={summaries.isFetching && !summaries.data}
                dataSource={summaries.data?.items ?? []}
                scroll={{ x: 900 }}
                locale={{ emptyText: "Chưa có đăng ký học phần phù hợp." }}
                onRow={(row) => ({ onClick: () => openStudent(row), style: { cursor: "pointer" } })}
                columns={[
                  { title: "MSSV", key: "student", render: (_, row) => <Link to={registrationDetailPath(row)} state={{ from: location.search }} onClick={(event) => event.stopPropagation()}>{row.student_id}</Link> },
                  { ...nowrapColumn, title: "Họ tên hiện tại", dataIndex: "name" },
                  { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
                  { ...centerColumn, title: "CTĐT", dataIndex: "study_program_code" },
                  { ...centerColumn, title: "Kỳ", key: "term", render: (_, row) => `${row.year_study} / ${row.term_code}` },
                  { ...numberColumn, title: "Số môn", dataIndex: "course_count" },
                  { ...wideNumberColumn, title: "TC\u00a0đăng\u00a0ký tích\u00a0lũy", dataIndex: "accumulating_credits" },
                  { ...wideNumberColumn, title: "TC\u00a0đăng\u00a0ký không\u00a0tích\u00a0lũy", dataIndex: "non_accumulating_credits" },
                  { ...wideNumberColumn, title: "Chưa\u00a0có điểm", dataIndex: "without_score" },
                  { ...numberColumn, title: "Không đạt", dataIndex: "not_passed" },
                  { ...centerColumn, title: "Đối chiếu", key: "comparison", render: (_, row) => <ComparisonBadge summary={row.comparison} /> },
                ]}
                pagination={{ current: page, pageSize: 20, total: summaries.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (value) => update({ page: value }, false) }}
              />
            </div>
            <Typography.Text type="secondary">Mỗi dòng là một sinh viên trong một học kỳ; số môn không tính SHCD. Danh sách chỉ gồm sinh viên đã nhập dữ liệu: chưa có dữ liệu không có nghĩa là chưa đăng ký. Dữ liệu lấy từ bảng điểm nên có thể không gồm môn đã hủy.</Typography.Text>
          </Space>
        </Card>
      </Space>
      {importOpen && <CourseRegistrationImport onClose={() => setImportOpen(false)} />}
    </div>
  );
}
