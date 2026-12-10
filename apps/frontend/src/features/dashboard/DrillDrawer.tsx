import { useState, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
import { Alert, Button, Drawer, Segmented, Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Link, useLocation, useNavigate } from "react-router";
import { cohortComparisonStudents, type CohortSemesterStudent } from "../progress/api";
import { gpaBands, bucketOf } from "./DashboardBlocks";
import { CreditProgress, progressDetailPath } from "../progress/CurriculumProgressPage";
import { registrationProgress, type StudentRegistrationProgress } from "../registrations/api";
import { curriculumStatisticsStudents, statisticsStudents, type CurriculumStatisticsStudent, type StatisticsBucket, type StatisticsReport, type StatisticsStudent } from "../reports/api";
import ExportButton from "../reports/ExportButton";
import { gpa } from "../scores/api";
import { studentProfilePath } from "../students/studentNavigation";
import { criterionNames, levels as warningLevels } from "../warnings/api";
import LevelTag from "../warnings/LevelTag";
import { centerColumn, nowrapColumn, numberColumn } from "../../shared/ui/columns";
import { levelLabels } from "./WarningLevelChart";

// Every number of a dashboard opens the students behind it beside the dashboard, with how it adds up,
// so it can be checked and closed without leaving the page.

export type DrillTerm = { year: number; id: number; name: string };
export type DrillPart = { metric: string; label: string };
export type RegistrationReason = "missing_mandatory" | "short_groups" | "outstanding_debts" | "out_of_plan";
// [students the number is a share of, what they are]
export type DrillTotal = [number, string];

export type Drill =
  | { kind: "students"; term: DrillTerm; title: string; parts: DrillPart[]; total?: DrillTotal; page?: { label: string; path: string } }
  | { kind: "average"; term: DrillTerm; field: "gpa" | "conduct" }
  | { kind: "framework"; term: DrillTerm; title: string; parts: DrillPart[]; cohort?: number; scope?: string; total?: DrillTotal; note?: string }
  | { kind: "registration"; term: DrillTerm; title: string; statuses?: string[]; reason?: RegistrationReason; total: DrillTotal }
  | { kind: "cohort"; semester: number; cohort: string };

// The class and program filters of the dashboard, which every list repeats.
export type DrillScope = { classId?: number; classCode?: string; program?: string };

// The open list lives in the history entry: coming back from a student's page reopens it, and a
// filter change (a new entry without it) closes it. The entry also keeps where the number was
// clicked, so closing the list returns there even after that visit.
export function useDrill() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as { drill?: Drill; at?: number } | null;
  const setDrill = (next?: Drill) => {
    const main = document.querySelector("main.admin-main");
    if (!next && main && state?.at !== undefined) main.scrollTop = state.at;
    void navigate(location.pathname + location.search, { replace: true, state: next ? { drill: next, at: main?.scrollTop } : null });
  };
  return [state?.drill, setDrill] as const;
}

export const drillTerm = (point: { academic_year_id: number; academic_term_id: number; term_code: string; year_study: string }): DrillTerm =>
  ({ year: point.academic_year_id, id: point.academic_term_id, name: `${point.term_code} ${point.year_study}` });

export const listDrill = (term: DrillTerm, bucket: StatisticsBucket, title = bucket.label, total?: DrillTotal): Drill =>
  ({ kind: "students", term, title, parts: [{ metric: bucket.metric, label: bucket.label }], total });

// A GPA band is a share of the students who have that GPA.
export function bandDrill(term: DrillTerm, results: StatisticsReport, bucket: StatisticsBucket): Drill {
  const cumulative = bucket.metric.startsWith("cumulative_gpa:");
  const name = cumulative ? "GPA tích lũy" : "GPA học kỳ";
  const bands = cumulative ? results.academic.cumulative_gpa_bands : results.academic.term_gpa_bands;
  const note = gpaBands[bucket.key]?.note;
  return listDrill(term, bucket, `${bucket.label} · ${name}${note ? ` ${note}` : ""}`,
    note ? [bands.filter((item) => gpaBands[item.key]).reduce((sum, item) => sum + item.students, 0), `có ${name}`] : undefined);
}

export const warningDrill = (term: DrillTerm, bucket: StatisticsBucket, evaluated: number): Drill =>
  listDrill(term, bucket, bucket.metric.startsWith("warning:") ? `Mức ${bucket.label}` : bucket.label, [evaluated, "được đánh giá"]);

// One level of one term of the warning trend.
export function levelDrill(point: { academic_year_id: number; academic_term_id: number; term_code: string; year_study: string; warning_levels: number[] }, level: number): Drill {
  const label = levelLabels[level]!;
  return { kind: "students", term: drillTerm(point), title: `Mức ${label}`, parts: [{ metric: `warning:${level}`, label }],
    total: [point.warning_levels.reduce((sum, n) => sum + n, 0), "được đánh giá"] };
}

// The warned students tile: levels Vi phạm and Nguy cơ together.
export const warnedDrill = (term: DrillTerm, levels: StatisticsBucket[], path: string): Drill => ({
  kind: "students", term, title: "SV cảnh báo từ mức Nguy cơ", total: [evaluatedCount(levels), "được đánh giá"], page: { label: "Mở trang Cảnh báo học tập", path },
  parts: [{ metric: "warning:4", label: "Vi phạm" }, { metric: "warning:3", label: "Nguy cơ" }],
});
export const evaluatedCount = (levels: StatisticsBucket[]) => [0, 1, 2, 3, 4].reduce((sum, level) => sum + (bucketOf(levels, String(level))?.students ?? 0), 0);

const termQuery = (term: DrillTerm, scope: DrillScope) => {
  const query = new URLSearchParams({ academic_term_id: String(term.id) });
  if (scope.classId !== undefined) query.set("student_class_id", String(scope.classId));
  if (scope.program) query.set("program_code", scope.program);
  return query;
};
const withEntries = (base: URLSearchParams, extra: Record<string, string | number>) => {
  const query = new URLSearchParams(base);
  for (const [key, value] of Object.entries(extra)) query.set(key, String(value));
  return query;
};
const reportPath = (term: DrillTerm, scope: DrillScope, extra: Record<string, string | number> = {}) => {
  const query = new URLSearchParams({ year: String(term.year), term: String(term.id) });
  if (scope.program) query.set("program", scope.program);
  if (scope.classId !== undefined) query.set("class", String(scope.classId));
  return "/bao-cao?" + withEntries(query, extra);
};
const share = (count: number, [total, noun]: DrillTotal) =>
  `${count} / ${total} SV ${noun}${total > 0 ? ` = ${(Math.round((count / total) * 1000) / 10).toLocaleString("vi-VN")}%` : ""}`;
const average = (values: number[]) => values.length ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 100) / 100 : null;

// One query per part; the lists appear together, so the total shown always matches the rows.
function useParts<T extends { student_id: string }>(parts: DrillPart[], key: string[], load: (metric: string) => Promise<{ items: T[] }>) {
  const queries = useQueries({ queries: parts.map((part) => ({ queryKey: [...key, part.metric], queryFn: () => load(part.metric) })) });
  const ready = queries.every((query) => query.isSuccess);
  return {
    ready,
    error: queries.find((query) => query.isError)?.error,
    retry: () => queries.forEach((query) => { if (query.isError) void query.refetch(); }),
    rows: ready ? queries.flatMap((query, i) => query.data!.items.map((item) => ({ ...item, part: parts[i]!.label }))) : [],
  };
}

type Loaded = { ready: boolean; error?: Error | null; retry: () => void };

function List<T extends { student_id: string }>({ state, rows, columns }: { state: Loaded; rows: T[]; columns: ColumnsType<T> }) {
  if (state.error) return <Alert type="error" showIcon title={state.error.message} action={<Button onClick={state.retry}>Thử lại</Button>} />;
  return <div className="catalog-table-scroll">
    <Table<T> size="small" rowKey="student_id" loading={!state.ready} dataSource={rows} columns={columns} scroll={{ x: 760 }}
      pagination={rows.length > 100 ? { pageSize: 100, showSizeChanger: false } : false} locale={{ emptyText: state.ready ? "Không có sinh viên." : " " }} />
  </div>;
}

function Shell({ subtitle, summary, extra, children }: { subtitle: string; summary?: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return <Space orientation="vertical" size="middle" className="w-full">
    <Typography.Text type="secondary">{subtitle}</Typography.Text>
    {summary && <div role="status">{summary}</div>}
    {extra && <Space wrap>{extra}</Space>}
    {children}
  </Space>;
}

const identity = <T extends { student_id: string; name: string; class_code: string }>(path: (id: string) => string): ColumnsType<T> => [
  { title: "MSSV", key: "student", render: (_, row) => <Link to={path(row.student_id)}>{row.student_id}</Link> },
  { ...nowrapColumn, title: "Họ tên", dataIndex: "name" },
  { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
];
const sortBy = <T,>(value: (row: T) => number | null) => (a: T, b: T) => (value(a) ?? -1) - (value(b) ?? -1);

type Student = StatisticsStudent & { part: string };

const termGpa: ColumnsType<Student>[number] = { ...numberColumn, title: "GPA học kỳ", key: "term_gpa", sorter: sortBy((row: Student) => row.term_gpa_4), render: (_, row) => gpa(row.term_gpa_4) };
const cumulativeGpa: ColumnsType<Student>[number] = { ...numberColumn, title: "GPA tích lũy", key: "cumulative_gpa", sorter: sortBy((row: Student) => row.cumulative_gpa_4), render: (_, row) => gpa(row.cumulative_gpa_4) };
const conductScore: ColumnsType<Student>[number] = { ...numberColumn, title: "Điểm RL", key: "conduct", sorter: sortBy((row: Student) => row.conduct_score), render: (_, row) => row.conduct_score ?? "—" };
const reasonChip = (type: string, level: string) =>
  <span key={type} className={`warning-level-chip warning-level-${level}`}>{criterionNames[type] ?? type}: {warningLevels[Number(level)]?.label ?? level}</span>;
// Only the criteria that put the student at their level.
const reasons: ColumnsType<Student>[number] = {
  title: "Lý do", key: "reasons", render: (_, row) => {
    const raised = row.warning_criteria.map((item) => item.split(":")).filter(([, level]) => Number(level) === row.warning_level);
    return raised.length === 0 ? "—" : <Space wrap size={4}>{raised.map(([type, level]) => reasonChip(type!, level!))}</Space>;
  },
};

const warningColumn: ColumnsType<Student>[number] = { ...centerColumn, title: "Mức cảnh báo", key: "level", render: (_, row) => <LevelTag level={row.warning_level} empty="—" /> };
const statusColumn: ColumnsType<Student>[number] = { ...centerColumn, title: "Trạng thái", key: "status", render: (_, row) => row.status || "—" };

// Only the columns that say why a student is on the list: what the title already says, and what is
// the same on every row, stays out. The warning lists are the exception: a list of one level shows that
// level, and a list of a criterion shows the criterion as the reason.
function proofColumns(parts: DrillPart[], rows: Student[]): ColumnsType<Student> {
  const [kind, value, level] = parts[0]!.metric.split(":");
  if (kind === "enrollment") return value === "active" ? [] : [statusColumn];
  if (kind === "conduct") return [conductScore];
  if (kind === "term_gpa") return [termGpa];
  if (kind === "warning_criterion") {
    const proof = value === "TERM_GPA" ? [termGpa] : value === "CUMULATIVE_GPA_BY_YEAR" ? [cumulativeGpa] : [];
    // An early screening has no GPA of its own to show.
    const shown = rows.some((row) => (value === "TERM_GPA" ? row.term_gpa_4 : row.cumulative_gpa_4) !== null) ? proof : [];
    // The criterion and level the list was opened by; the student's overall level may be higher.
    const reason: ColumnsType<Student>[number] = { title: "Lý do", key: "reasons", render: () => reasonChip(value!, level!) };
    return [reason, ...shown];
  }
  if (kind === "warning") return parts.length > 1 ? [warningColumn, reasons] : [warningColumn];
  return [cumulativeGpa];
}

function PartFilter({ parts, rows, value, onChange }: { parts: DrillPart[]; rows: { part: string }[]; value: string; onChange: (value: string) => void }) {
  if (parts.length < 2) return null;
  return <Segmented aria-label="Nhóm trong danh sách" value={value} onChange={(next) => onChange(next as string)}
    options={[{ value: "", label: `Tất cả (${rows.length})` }, ...parts.map((part) => ({ value: part.label, label: `${part.label} (${rows.filter((row) => row.part === part.label).length})` }))]} />;
}

function Students({ drill, scope, subtitle }: { drill: Extract<Drill, { kind: "students" }>; scope: DrillScope; subtitle: string }) {
  const [part, setPart] = useState("");
  const base = termQuery(drill.term, scope);
  const list = useParts<StatisticsStudent>(drill.parts, ["reports", "statistics", "students", base.toString()],
    (metric) => statisticsStudents(withEntries(base, { metric })));
  const rows = list.rows.filter((row) => part === "" || row.part === part);
  const only = drill.parts.length === 1 ? drill.parts[0] : drill.parts.find((item) => item.label === part);
  return <Shell subtitle={subtitle}
    summary={list.ready && <Typography.Text strong>{drill.total ? share(list.rows.length, drill.total) : `${list.rows.length} SV`}</Typography.Text>}
    extra={<>
      <PartFilter parts={drill.parts} rows={list.rows} value={part} onChange={setPart} />
      {only && rows.length > 0 && <ExportButton path="/reports/statistics/students/export" params={withEntries(base, { metric: only.metric })} label="Xuất danh sách" />}
      {drill.page ? <Link to={drill.page.path}>{drill.page.label}</Link> : only && <Link to={reportPath(drill.term, scope, { metric: only.metric })}>Mở trong Báo cáo</Link>}
    </>}>
    <List<Student> state={list} rows={rows} columns={[...identity<Student>((id) => studentProfilePath(id, "tong-quan", drill.term.id)), ...proofColumns(drill.parts, rows)]} />
  </Shell>;
}

function Average({ drill, scope, subtitle }: { drill: Extract<Drill, { kind: "average" }>; scope: DrillScope; subtitle: string }) {
  const base = termQuery(drill.term, scope);
  const list = useParts<StatisticsStudent>([{ metric: "enrollment:active", label: "" }], ["reports", "statistics", "students", base.toString()],
    (metric) => statisticsStudents(withEntries(base, { metric })));
  const fields = drill.field === "gpa"
    ? [{ name: "GPA học kỳ", value: (row: Student) => row.term_gpa_4 }, { name: "GPA tích lũy", value: (row: Student) => row.cumulative_gpa_4 }]
    : [{ name: "Điểm rèn luyện", value: (row: Student) => row.conduct_score }];
  const rows = list.rows.filter((row) => fields.some((field) => field.value(row) !== null))
    .sort((a, b) => (fields[0]!.value(b) ?? -1) - (fields[0]!.value(a) ?? -1));
  const without = list.rows.length - rows.length;
  return <Shell subtitle={subtitle}
    summary={list.ready && <>
      {fields.map((field) => {
        const values = rows.map(field.value).filter((value): value is number => value !== null);
        return <div key={field.name}><Typography.Text strong>{values.length ? `${field.name} trung bình ${average(values)}, tính trên ${values.length} SV có số liệu` : `${field.name}: chưa có số liệu`}</Typography.Text></div>;
      })}
      {without > 0 && <Typography.Text type="secondary">{without} SV hiện còn học chưa có số liệu, không được tính và không liệt kê.</Typography.Text>}
    </>}
    extra={<Link to={reportPath(drill.term, scope)}>Mở trong Báo cáo</Link>}>
    <List<Student> state={list} rows={rows} columns={[...identity<Student>((id) => studentProfilePath(id, "tong-quan", drill.term.id)), ...(drill.field === "gpa" ? [termGpa, cumulativeGpa] : [conductScore])]} />
  </Shell>;
}

type Checked = CurriculumStatisticsStudent & { part: string };

function Framework({ drill, scope, subtitle }: { drill: Extract<Drill, { kind: "framework" }>; scope: DrillScope; subtitle: string }) {
  const [part, setPart] = useState("");
  const base = termQuery(drill.term, scope);
  const filter: Record<string, string | number> = {};
  if (drill.cohort !== undefined) filter.cohort_id = drill.cohort;
  if (drill.scope) filter.scope = drill.scope;
  const query = withEntries(base, filter);
  const list = useParts<CurriculumStatisticsStudent>(drill.parts, ["reports", "curriculum", "students", query.toString()],
    (metric) => curriculumStatisticsStudents(withEntries(query, { metric })));
  const rows = list.rows.filter((row) => part === "" || row.part === part);
  const only = drill.parts.length === 1 ? drill.parts[0] : drill.parts.find((item) => item.label === part);
  const link: Record<string, string | number> = { tab: "framework" };
  if (only) link.metric = only.metric;
  if (drill.cohort !== undefined) link.cohort = drill.cohort;
  if (drill.scope) link.scope = drill.scope;
  const [kind] = drill.parts[0]!.metric.split(":");
  const credits: ColumnsType<Checked>[number] = { ...centerColumn, title: "TC tính vào khung", key: "credits", sorter: sortBy((row: Checked) => row.counted_credits), render: (_, row) => <CreditProgress counted={row.counted_credits} graduation={row.graduation_credits} /> };
  const detail: ColumnsType<Checked>[number] = { title: kind === "block" ? "TC của khối" : "Đã học ở kỳ", key: "detail", render: (_, row) => row.detail || "—" };
  const group: ColumnsType<Checked>[number] = { ...centerColumn, title: "Nhóm", key: "part", render: (_, row) => <Tag color={row.part === drill.parts[0]!.label ? "gold" : "green"}>{row.part}</Tag> };
  return <Shell subtitle={subtitle}
    summary={<>
      {drill.note && <div><Typography.Text strong>{drill.note}</Typography.Text></div>}
      {!drill.note && list.ready && <Typography.Text strong>{drill.total ? share(list.rows.length, drill.total) : `${list.rows.length} SV`}</Typography.Text>}
    </>}
    extra={<>
      <PartFilter parts={drill.parts} rows={list.rows} value={part} onChange={setPart} />
      {only && rows.length > 0 && <ExportButton path="/reports/curriculum/students/export" params={withEntries(query, { metric: only.metric })} label="Xuất danh sách" />}
      <Link to={reportPath(drill.term, scope, link)}>Mở trong Báo cáo</Link>
    </>}>
    <List<Checked> state={list} rows={rows} columns={[
      ...identity<Checked>((id) => progressDetailPath(id, drill.term.id)),
      ...(new Set(rows.map((row) => row.part)).size > 1 ? [group] : []),
      kind === "credits" ? credits : detail,
    ]} />
  </Shell>;
}

const registeredStatuses = ["NEEDS_ATTENTION", "ON_TRACK", "UNDETERMINED"];
const names = (courses: { course_code: string; course_name: string }[]) => courses.map((course) => `${course.course_code} ${course.course_name}`).join(", ");
const shortGroups = (row: StudentRegistrationProgress) => row.short_groups.map((group) => `${group.name || group.code} (${group.registered_credits}/${group.minimum_credits} TC)`).join(", ");
// One course a line, against the right edge.
const courseList = (title: string, courses: (row: StudentRegistrationProgress) => { course_code: string; course_name: string }[]): ColumnsType<StudentRegistrationProgress>[number] =>
  ({ title, key: "reason", align: "right", render: (_, row) => courses(row).map((course, i) => <div key={i}>{course.course_code} {course.course_name}</div>) });
const reasonColumns: Record<RegistrationReason, ColumnsType<StudentRegistrationProgress>[number]> = {
  missing_mandatory: courseList("Học phần chưa đăng ký", (row) => row.missing_mandatory),
  short_groups: { title: "Nhóm tự chọn còn thiếu", key: "reason", render: (_, row) => shortGroups(row) },
  outstanding_debts: courseList("Học phần nợ chưa đăng ký lại", (row) => row.outstanding_debts),
  out_of_plan: courseList("Học phần ngoài kế hoạch", (row) => row.out_of_plan_courses),
};
const registrationColumns: ColumnsType<StudentRegistrationProgress> = [
  { ...numberColumn, title: "TC đăng ký", key: "credits", sorter: sortBy((row: StudentRegistrationProgress) => row.credits), render: (_, row) => row.credits },
  { ...numberColumn, title: "TC kế hoạch", key: "plan", render: (_, row) => row.plan_credits ?? "—" },
];
function shortfalls(row: StudentRegistrationProgress) {
  return [
    row.missing_mandatory.length > 0 && `Thiếu bắt buộc: ${names(row.missing_mandatory)}`,
    row.short_groups.length > 0 && `Thiếu TC tự chọn: ${shortGroups(row)}`,
    row.outstanding_debts.length > 0 && `Nợ chưa đăng ký lại: ${names(row.outstanding_debts)}`,
    row.out_of_plan > 0 && `${row.out_of_plan} học phần ngoài kế hoạch`,
  ].filter((line): line is string => Boolean(line));
}

const shortfallColumn: ColumnsType<StudentRegistrationProgress>[number] = { title: "Chi tiết", key: "detail", render: (_, row) => {
  const lines = shortfalls(row);
  return lines.length === 0 ? "—" : lines.map((line) => <div key={line}>{line}</div>);
} };
// Not having registered at all needs no column to explain it.
function statusColumns(statuses: string[]): ColumnsType<StudentRegistrationProgress> {
  if (statuses.every((status) => status === "NOT_REGISTERED")) return [];
  return statuses.includes("NEEDS_ATTENTION") ? [...registrationColumns, shortfallColumn] : registrationColumns;
}

function Registration({ drill, scope, subtitle }: { drill: Extract<Drill, { kind: "registration" }>; scope: DrillScope; subtitle: string }) {
  const query = new URLSearchParams({ academic_term_id: String(drill.term.id) });
  if (scope.classId !== undefined) query.set("student_class_id", String(scope.classId));
  const members = termQuery(drill.term, scope);
  members.set("metric", "enrollment:active");
  // The check has no program filter, so the program's students are read from the statistics.
  const queries = useQueries({ queries: [
    { queryKey: ["course-registrations", "progress", query.toString()], queryFn: () => registrationProgress(query) },
    { queryKey: ["reports", "statistics", "students", members.toString()], queryFn: () => statisticsStudents(members), enabled: Boolean(scope.program) },
  ] });
  const [check, program] = queries;
  const ready = check.isSuccess && (!scope.program || program.isSuccess);
  const inProgram = scope.program ? new Set(program.data?.items.map((item) => item.student_id)) : null;
  const rows = ready ? check.data.items.filter((row) => row.active && (!inProgram || inProgram.has(row.student_id))
    && (drill.reason
      ? registeredStatuses.includes(row.status) && (drill.reason === "out_of_plan" ? row.out_of_plan > 0 : row[drill.reason].length > 0)
      : drill.statuses!.includes(row.status))) : [];
  const state = { ready, error: check.error ?? program.error, retry: () => queries.forEach((item) => { if (item.isError) void item.refetch(); }) };
  const page = new URLSearchParams({ year: String(drill.term.year), term: String(drill.term.id) });
  if (scope.classId !== undefined) page.set("class", String(scope.classId));
  if (drill.statuses?.length === 1) page.set("status", drill.statuses[0]!);
  return <Shell subtitle={subtitle}
    summary={ready && <Typography.Text strong>{share(rows.length, drill.total)}</Typography.Text>}
    extra={<Link to={"/tien-do-dang-ky?" + page}>Mở trang Tiến độ đăng ký</Link>}>
    <List<StudentRegistrationProgress> state={state} rows={rows} columns={[
      ...identity<StudentRegistrationProgress>((id) => studentProfilePath(id, "tong-quan", drill.term.id)),
      ...(drill.reason ? [reasonColumns[drill.reason]] : statusColumns(drill.statuses!)),
    ]} />
  </Shell>;
}

function Cohort({ drill }: { drill: Extract<Drill, { kind: "cohort" }> }) {
  const list = useParts<CohortSemesterStudent>([{ metric: drill.cohort, label: "" }], ["curriculum-progress", "cohort-comparison", "students", String(drill.semester)],
    (cohort) => cohortComparisonStudents(drill.semester, cohort));
  const mean = (values: number[]) => values.length ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10 : 0;
  const counted = mean(list.rows.map((row) => row.counted_credits));
  const common = mean(list.rows.map((row) => row.common_required_credits > 0 ? (row.common_counted_credits / row.common_required_credits) * 100 : 0));
  return <Shell subtitle="Mỗi SV đọc ở học kỳ sớm nhất đạt kỳ thứ này; không theo bộ lọc học kỳ và lớp."
    summary={list.ready && <Typography.Text strong>TC tính vào khung trung bình {counted} · phần chung {common}% · {list.rows.length} SV</Typography.Text>}
    extra={<Link to="/doi-chieu-tien-do?view=so-sanh">Mở trang So sánh khóa</Link>}>
    <List<CohortSemesterStudent> state={list} rows={list.rows} columns={[
      ...identity<CohortSemesterStudent>((id) => progressDetailPath(id)),
      { ...centerColumn, title: "Đọc ở kỳ", key: "term", render: (_, row) => `${row.term_code} ${row.year_study}` },
      { ...centerColumn, title: "TC tính vào khung", key: "credits", sorter: sortBy((row: CohortSemesterStudent) => row.counted_credits), render: (_, row) => <CreditProgress counted={row.counted_credits} graduation={row.graduation_credits} /> },
      { ...numberColumn, title: "TC phần chung", key: "common", render: (_, row) => `${row.common_counted_credits} / ${row.common_required_credits}` },
    ]} />
  </Shell>;
}

function heading(drill: Drill) {
  if (drill.kind === "average") return drill.field === "gpa" ? "Cách tính GPA trung bình (hệ 4)" : "Cách tính điểm rèn luyện trung bình";
  if (drill.kind === "cohort") return `Khóa ${drill.cohort || "chưa rõ"} tại kỳ thứ ${drill.semester}`;
  return drill.title;
}

export default function DrillDrawer({ drill, scope, onClose }: { drill?: Drill; scope: DrillScope; onClose: () => void }) {
  const subtitle = drill && drill.kind !== "cohort"
    ? `${drill.term.name} · ${[scope.program && `CTĐT ${scope.program}`, scope.classCode && `Lớp ${scope.classCode}`].filter(Boolean).join(" · ") || "Toàn Khoa"}`
    : "";
  // A new list starts with its own filter and page.
  const key = JSON.stringify(drill);
  return <Drawer open={drill !== undefined} size={960} onClose={onClose} title={drill && heading(drill)} destroyOnHidden>
    {drill?.kind === "students" && <Students key={key} drill={drill} scope={scope} subtitle={subtitle} />}
    {drill?.kind === "average" && <Average key={key} drill={drill} scope={scope} subtitle={subtitle} />}
    {drill?.kind === "framework" && <Framework key={key} drill={drill} scope={scope} subtitle={subtitle} />}
    {drill?.kind === "registration" && <Registration key={key} drill={drill} scope={scope} subtitle={subtitle} />}
    {drill?.kind === "cohort" && <Cohort key={key} drill={drill} />}
  </Drawer>;
}
