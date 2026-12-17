import { SearchOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Select, Space, Table, Tag, Tooltip, Typography } from "antd";
import { Link, useLocation, useSearchParams } from "react-router";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { conductCatalogOptions } from "../conduct/api";
import { registrationProgress, type StudentRegistrationProgress } from "./api";
import { registrationDetailPath } from "./CourseRegistrationsPage";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import { FilterBar } from "../../shared/ui/FilterBar";
import { centerColumn, nowrapColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";
import { foldText } from "../../shared/text";
import { usePeriods } from "../catalog/usePeriods";

export const progressStatus: Record<string, { label: string; color?: string }> = {
  NOT_REGISTERED: { label: "Chưa đăng ký", color: "red" },
  NEEDS_ATTENTION: { label: "Cần xem", color: "orange" },
  UNDETERMINED: { label: "Chưa xác định" },
  ON_TRACK: { label: "Đúng tiến độ", color: "green" },
  NOT_REQUIRED: { label: "Không bắt buộc (kỳ hè)" },
  NO_DATA: { label: "Chưa có dữ liệu" },
  INACTIVE: { label: "Không còn học" },
};
// Outside the summer only a first semester is not required: the school registers it.
const statusLabel = (status: string, term: string) => status === "NOT_REQUIRED" && term !== "HK03" ? "Trường đăng ký" : progressStatus[status]?.label ?? status;
// Past the last semester of the program there is no plan to be on track with.
const COVERED = "Không nợ môn";
const pastProgramHint = "Sinh viên đã qua học kỳ cuối của chương trình nhưng vẫn được đăng ký. Chỉ xét môn còn nợ và tín chỉ tự chọn còn thiếu.";

const planStatus: Record<string, string> = { NO_PROGRAM: "Chương trình của sinh viên chưa khớp chương trình đào tạo nào đã công bố", NO_PLAN: "Học kỳ này chưa có kế hoạch được công bố" };

const courseList = (courses: { course_code: string; course_name: string; credits: number }[], note?: (index: number) => string) =>
  <ul>{courses.map((course, index) => <li key={course.course_code}>{course.course_code} — {course.course_name} ({course.credits} TC){note?.(index)}</li>)}</ul>;

function ProgressDetails({ row }: { row: StudentRegistrationProgress }) {
  return <Space orientation="vertical" size="small" className="w-full">
    {!row.program_ended && planStatus[row.plan_status] && <Typography.Text type="secondary">{planStatus[row.plan_status]}{row.study_program_code && ` (${row.study_program_code})`}.</Typography.Text>}
    {row.curriculum_short_groups.length > 0 && <div><Typography.Text strong>Nhóm tự chọn còn thiếu tín chỉ</Typography.Text>
      <ul>{row.curriculum_short_groups.map((group) => <li key={group.code}>{group.name || group.code}: {group.credits}/{group.minimum_credits} TC</li>)}</ul></div>}
    {row.missing_mandatory.length > 0 && <div><Typography.Text strong>Học phần bắt buộc chưa đăng ký</Typography.Text>
      {courseList(row.missing_mandatory, (n) => row.missing_mandatory[n]!.registered_in.length > 0 ? ` · Đã đăng ký ở ${row.missing_mandatory[n]!.registered_in.join(", ")}` : "")}</div>}
    {row.short_groups.length > 0 && <div><Typography.Text strong>Nhóm tự chọn chưa đủ tín chỉ</Typography.Text>
      <ul>{row.short_groups.map((group) => <li key={group.code}>{group.name || group.code}: đã đăng ký {group.registered_credits}/{group.minimum_credits} TC tối thiểu
        {group.passed_earlier.length > 0 && ` · Đã đạt trước (không tính): ${group.passed_earlier.map((course) => `${course.course_code} (${course.registered_in.join(", ")})`).join(", ")}`}</li>)}</ul></div>}
    {row.outstanding_debts.length > 0 && <div><Typography.Text strong>Nợ học phần bắt buộc chưa đăng ký lại</Typography.Text>
      {courseList(row.outstanding_debts, (n) => " · " + row.outstanding_debts[n]!.attempts.map((attempt) => `${attempt.year_study}/${attempt.term_code}`).join(", "))}</div>}
    {row.completed_earlier.length > 0 && <div><Typography.Text strong type="secondary">Bắt buộc của kỳ, đã đạt ở kỳ trước</Typography.Text>{courseList(row.completed_earlier)}</div>}
  </Space>;
}

const hasDetails = (row: StudentRegistrationProgress) =>
  Boolean(!row.program_ended && planStatus[row.plan_status]) || row.missing_mandatory.length + row.short_groups.length + row.outstanding_debts.length + row.completed_earlier.length + row.curriculum_short_groups.length > 0;

// One term for one class or, with none picked, every class the account may see. Filters live in the URL like the registrations list.
export default function RegistrationProgressPage() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["course-registrations", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentYear = current.data?.academic_year_id;
  const usesCurrent = yearParam === null && typeof currentYear === "number";
  const yearId = usesCurrent ? currentYear as number : yearParam ? Number(yearParam) : undefined;
  const termId = usesCurrent ? current.data?.id : params.get("term") ? Number(params.get("term")) : undefined;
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
  const years = useQuery({ queryKey: ["catalog", "academic-years", "course-registrations"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "course-registrations", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const periods = usePeriods(years.data);
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "course-registrations"], queryFn: () => conductCatalogOptions("student-classes") });
  const query = new URLSearchParams({ academic_term_id: String(termId) });
  if (classId !== undefined) query.set("student_class_id", String(classId));
  const report = useQuery({
    queryKey: ["course-registrations", "progress", query.toString()],
    queryFn: () => registrationProgress(query),
    enabled: termId !== undefined,
  });
  const data = report.data;
  const rows = (data?.items ?? []).filter((row) =>
    (status === "" || row.status === status) && (search === "" || foldText(row.student_id).includes(search) || foldText(row.name).includes(search)));
  const detailPath = (row: StudentRegistrationProgress) => row.registered
    ? registrationDetailPath({ student_id: row.student_id, academic_term_id: data!.academic_term_id })
    : `/dang-ky-hoc-phan/${encodeURIComponent(row.student_id)}`;
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Tiến độ đăng ký học phần</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <FilterBar hint={<InfoHint text={["Danh sách gồm sinh viên hiện thuộc lớp.", "Đăng ký đủ là đủ các môn bắt buộc trong kế hoạch học kỳ và đủ tín chỉ tối thiểu của từng nhóm tự chọn.", "Môn bắt buộc đã đạt từ trước không bị tính là thiếu.", "Môn ngoài kế hoạch và tín chỉ đăng ký dư chỉ để tham khảo.", "Không tính tín chỉ của môn không tích lũy và sinh hoạt công dân.", "Sinh viên đã qua học kỳ cuối của chương trình thì xét môn bắt buộc và tín chỉ tự chọn còn thiếu; môn đang học được coi như sẽ đạt.", "Dữ liệu lấy từ bảng điểm nên có thể thiếu môn đã hủy."]} />} onClear={(classId !== undefined || status !== "" || search !== "") && (() => update({ class: undefined, status: undefined, search: undefined }))} total={data ? rows.length : undefined}>
              <DebouncedInput className="catalog-filter catalog-filter-wide" aria-label="Tìm sinh viên" prefix={<SearchOutlined aria-hidden="true" />} placeholder="MSSV, họ tên" allowClear value={params.get("search") ?? ""} onValueChange={(search) => update({ search })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Chọn" showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
                options={periods.years(yearId).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => b.label.localeCompare(a.label))}
                onChange={(value) => update({ year: value, term: periods.firstTerm(value)?.id })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Chọn" disabled={yearId === undefined} loading={yearId !== undefined && terms.isPending} value={termId}
                options={periods.terms(terms.data, yearId, termId).map((item) => ({ value: item.id, label: item.code }))}
                onChange={(value) => update({ term: value })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending} value={classId}
                options={(classes.data ?? []).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => a.label.localeCompare(b.label))}
                onChange={(value) => update({ class: value })} />
            </FilterBar>
            {(years.isError || classes.isError || terms.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ hoặc lớp." />}
            {termId === undefined && <Alert type="info" showIcon title="Chọn năm học và học kỳ để kiểm tra tiến độ đăng ký." />}
            {report.isError && <Alert type="error" showIcon title={report.error.message} action={<Button onClick={() => void report.refetch()}>Thử lại</Button>} />}
            {data && !data.term_has_data && <Alert type="warning" showIcon title={`Học kỳ ${data.year_study} / ${data.term_code} chưa có dữ liệu đăng ký nào được nhập; chưa thể kết luận sinh viên chưa đăng ký.`} />}
            {data && data.completed > 0 && <Typography.Text type="secondary">{data.completed} sinh viên đã đủ môn và tín chỉ (tính cả môn đang học), không đăng ký kỳ này nên không liệt kê.</Typography.Text>}
            {data && <Space wrap size={[4, 8]} aria-label="Lọc theo trạng thái">
              <Tag.CheckableTag checked={status === ""} onChange={() => update({ status: undefined })}>Tất cả ({data.items.length})</Tag.CheckableTag>
              {Object.entries(progressStatus).filter(([key]) => data.counts[key]).map(([key]) => {
                const label = key === "ON_TRACK" && data.items.every((item) => item.status !== key || item.program_ended) ? COVERED : statusLabel(key, data.term_code);
                return <Tag.CheckableTag key={key} checked={status === key} onChange={(checked) => update({ status: checked ? key : undefined })}>{label} ({data.counts[key]})</Tag.CheckableTag>;
              })}
            </Space>}
            {data && <div className="catalog-table-scroll">
              <Table<StudentRegistrationProgress>
                rowKey="student_id"
                dataSource={rows}
                scroll={{ x: 900 }}
                pagination={rows.length > 100 ? { pageSize: 100, showSizeChanger: false } : false}
                locale={{ emptyText: "Không có sinh viên phù hợp." }}
                expandable={{ expandedRowRender: (row) => <ProgressDetails row={row} />, rowExpandable: hasDetails }}
                columns={[
                  { title: "MSSV", key: "student", render: (_, row) => <Link to={detailPath(row)} state={{ back: { to: `/tien-do-dang-ky${location.search}`, label: "Tiến độ đăng ký" } }}>{row.student_id}</Link> },
                  { ...nowrapColumn, title: "Họ tên", dataIndex: "name" },
                  ...(classId === undefined ? [{ ...centerColumn, title: "Lớp", dataIndex: "class_code" }] : []),
                  { ...centerColumn, title: "CTĐT", dataIndex: "study_program_code" },
                  { ...numberColumn, title: "Số môn", key: "courses", render: (_, row) => <Space size={4}>{row.course_count}{row.out_of_plan > 0 && <Tag>{row.out_of_plan} ngoài kế hoạch</Tag>}</Space> },
                  { ...wideNumberColumn, title: "TC đăng ký / kế hoạch", key: "credits", render: (_, row) => row.plan_credits == null
                    ? <Space size={4}>{row.credits}<Tooltip title={row.program_ended ? pastProgramHint : planStatus[row.plan_status]}><Tag>Chưa có kế hoạch</Tag></Tooltip></Space>
                    : `${row.credits} / ${row.plan_credits}` },
                  {
                    ...wideNumberColumn, title: "Còn thiếu", key: "missing", render: (_, row) => <Space size={4} wrap>
                      {row.missing_mandatory.length > 0 && <Tag color="orange">{row.missing_mandatory.length} môn bắt buộc</Tag>}
                      {row.short_groups.length + row.curriculum_short_groups.length > 0 && <Tag color="orange">{row.short_groups.length || row.curriculum_short_groups.length} nhóm tự chọn</Tag>}
                    </Space>,
                  },
                  { ...wideNumberColumn, title: "Nợ chưa đăng ký lại", key: "debts", render: (_, row) => row.outstanding_debts.length > 0 && <Tag color="orange">{row.outstanding_debts.length} môn</Tag> },
                  { ...centerColumn, title: "Trạng thái", key: "status", render: (_, row) => row.program_ended && row.status === "ON_TRACK"
                    ? <Tooltip title="Nếu đạt hết các môn đang học thì không còn môn nợ hay tín chỉ tự chọn nào phải đăng ký thêm."><Tag color="green">{COVERED}</Tag></Tooltip>
                    : <Tag color={progressStatus[row.status]?.color}>{statusLabel(row.status, data.term_code)}</Tag> },
                ]}
              />
            </div>}
            {report.isFetching && !data && <Typography.Text>Đang kiểm tra…</Typography.Text>}
          </Space>
        </Card>
      </Space>
    </div>
  );
}
