import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Button, Card, Descriptions, Drawer, Select, Space, Statistic, Table, Tabs, Tag, Typography } from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import { Link, useSearchParams } from "react-router";
import { useSession } from "../auth/session";
import { getCatalogRecords, getCurrentAcademicTerm } from "../../shared/api/client";
import { conductCatalogOptions } from "../conduct/api";
import { progressDetailPath } from "../progress/CurriculumProgressPage";
import { statisticsPrograms, statisticsReport, statisticsStudents, type StatisticsReport, type StatisticsStudent } from "./api";
import DistributionChart from "./DistributionChart";
import ExportButton from "./ExportButton";
import FrameworkStatistics from "./FrameworkStatistics";
import ScoresPendingAlert from "../scores/ScoresPendingAlert";
import { centerColumn, nowrapColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import FallbackTermTag from "../../shared/ui/FallbackTermTag";
import LevelTag from "../warnings/LevelTag";
import { gpa } from "../scores/api";
import InfoHint from "../../shared/ui/InfoHint";
import { usePeriods } from "../catalog/usePeriods";

const dateTime = (value: string | null) => value ? new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa có dữ liệu";

// Every metric of the report, so a metric in the URL can be named again after reload.
function metricLabel(report: StatisticsReport, metric: string) {
  const buckets = [
    report.enrollment.total, report.enrollment.active, report.enrollment.inactive, ...report.enrollment.statuses, ...report.enrollment.specializations,
    ...report.academic.classifications, ...report.academic.term_gpa_bands, ...report.academic.cumulative_gpa_bands, ...report.academic.credit_bands,
    ...report.conduct.ranks, ...report.registration.statuses,
    ...report.warning.levels, ...report.warning.reviews, report.warning.official_warnings, ...report.data_issues,
    ...report.warning.criteria.flatMap((criterion) => criterion.levels), ...report.warning.decisions,
  ];
  const course = report.registration.top_unfinished.find((item) => item.metric === metric);
  if (course) return `Chưa đạt ${course.course_code} — ${course.course_name}`;
  const bucket = buckets.find((item) => item.metric === metric);
  const group = metric.startsWith("conduct:") ? "Rèn luyện: " : metric.startsWith("classification:") ? "Xếp loại: " : metric.startsWith("term_gpa:") ? "GPA học kỳ: " :
    metric.startsWith("cumulative_gpa:") ? "GPA tích lũy: " : metric.startsWith("credits:") ? "TC tích lũy: " : metric.startsWith("registration:") ? "Đăng ký: " : metric.startsWith("warning") || metric.startsWith("review:") ? "Cảnh báo: " : "";
  return bucket ? group + bucket.label : metric;
}

const classMetrics: Record<string, { metric: string; title: string }> = {
  total: { metric: "enrollment:all", title: "Sĩ số" },
  active: { metric: "enrollment:active", title: "Hiện còn học" },
  not_registered: { metric: "registration:NOT_REGISTERED", title: "Chưa có đăng ký" },
  unfinished: { metric: "registration:UNFINISHED", title: "Có học phần chưa đạt" },
};

function MetricCard({ title, value, suffix, onClick, primary }: { title: string; value: number | string; suffix?: string; onClick?: () => void; primary?: boolean }) {
  const card = <div className={`framework-summary-card${primary ? " framework-summary-primary" : ""}`}><Statistic title={title} value={value} suffix={suffix} /></div>;
  return onClick ? <button type="button" className="report-metric-button" onClick={onClick} aria-label={`${title}: mở danh sách`}>{card}</button> : card;
}

// Faculty-wide or scoped statistics of one term; every count is a set of distinct students that opens its list.
export default function StatisticsReportPage() {
  const [params, setParams] = useSearchParams();
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["course-registrations", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentYear = current.data?.academic_year_id;
  // Set when the current term has no scores yet; only a page opened without a term reads it.
  const [latestFinalized, setLatestFinalized] = useState<{ academic_year_id: number; academic_term_id: number } | null>(null);
  const fallback = yearParam === null ? latestFinalized : null;
  const usesCurrent = yearParam === null && typeof currentYear === "number";
  const yearId = fallback ? fallback.academic_year_id : usesCurrent ? currentYear as number : yearParam ? Number(yearParam) : undefined;
  const termId = fallback ? fallback.academic_term_id : usesCurrent ? current.data?.id : params.get("term") ? Number(params.get("term")) : undefined;
  const cohortId = params.get("cohort") ? Number(params.get("cohort")) : undefined;
  const classId = params.get("class") ? Number(params.get("class")) : undefined;
  const specializationId = params.get("specialization") ? Number(params.get("specialization")) : undefined;
  const programCode = params.get("program") ?? undefined;
  // Part of the framework compared with (SPEC 11 §3.2), set by the dashboard on a cohort split by it.
  const progressScope = params.get("scope") ?? undefined;
  const tab = params.get("tab") === "framework" ? "framework" : "overview";
  const metric = params.get("metric") ?? "";
  const metricClass = params.get("metric_class") ? Number(params.get("metric_class")) : undefined;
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
  const cohorts = useQuery({ queryKey: ["catalog", "cohorts", "curriculum-progress"], queryFn: () => conductCatalogOptions("cohorts") });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "curriculum-progress", cohortId], queryFn: () => conductCatalogOptions("student-classes", cohortId) });
  const specializations = useQuery({ queryKey: ["catalog", "specializations", "reports"], queryFn: () => getCatalogRecords("specializations") });
  const programs = useQuery({ queryKey: ["reports", "programs"], queryFn: statisticsPrograms });
  const query = new URLSearchParams({ academic_term_id: String(termId) });
  if (cohortId !== undefined) query.set("cohort_id", String(cohortId));
  if (classId !== undefined) query.set("student_class_id", String(classId));
  if (specializationId !== undefined) query.set("specialization_id", String(specializationId));
  if (programCode) query.set("program_code", programCode);
  const frameworkQuery = new URLSearchParams(query);
  if (progressScope) frameworkQuery.set("scope", progressScope);
  const report = useQuery({ queryKey: ["reports", "statistics", query.toString()], queryFn: () => statisticsReport(query), enabled: termId !== undefined && tab === "overview" });
  const listQuery = new URLSearchParams(query);
  if (metricClass !== undefined) listQuery.set("student_class_id", String(metricClass));
  listQuery.set("metric", metric);
  const students = useQuery({ queryKey: ["reports", "statistics", "students", listQuery.toString()], queryFn: () => statisticsStudents(listQuery), enabled: termId !== undefined && metric !== "" && tab === "overview" });
  const open = (bucket: { metric: string }, scopeClass?: number) => update({ metric: bucket.metric, metric_class: scopeClass });
  const data = report.data;
  if (yearParam === null && !fallback && data && !data.scores_finalized && data.latest_finalized_term) setLatestFinalized(data.latest_finalized_term);
  const drawerClass = data?.by_class.find((row) => row.student_class_id === metricClass)?.class_code;
  const assignedOnly = useSession()?.full_scope === false;
  const scope = data ? [data.cohort_code && `Khóa ${data.cohort_code}`, data.class_code && `Lớp ${data.class_code}`, data.specialization_code && `Chuyên ngành ${data.specialization_code}`, data.program_code && `CTĐT ${data.program_code}`, assignedOnly && !data.class_code && "Lớp được phân công"].filter(Boolean).join(" · ") || "Toàn Khoa" : "";
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Báo cáo thống kê</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <Tabs activeKey={tab} onChange={(key) => update({ tab: key === "framework" ? key : undefined, metric: undefined, metric_class: undefined, framework: undefined })} items={[
              { key: "overview", label: "Tổng quan học kỳ" },
              { key: "framework", label: "Theo khung CTĐT" },
            ]} />
            <FilterBar hint={tab === "overview" && <InfoHint text={["Mỗi sinh viên chỉ đếm một lần trong mỗi chỉ số.", "Lớp và khóa lấy theo hồ sơ hiện tại; khóa nhập học sau năm học của kỳ báo cáo không được tính.", "Các phân bố chỉ tính sinh viên còn đang học, mỗi người thuộc đúng một nhóm.", "Chuyên ngành được suy ra từ mã chương trình đào tạo của sinh viên."]} />} onClear={[cohortId, classId, specializationId, programCode].some(Boolean) && (() => update({ cohort: undefined, class: undefined, specialization: undefined, program: undefined, scope: undefined, metric: undefined, metric_class: undefined, framework: undefined }))}>
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Chọn" showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
                options={periods.years(yearId).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => b.label.localeCompare(a.label))}
                onChange={(value) => update({ year: value, term: periods.firstTerm(value)?.id, metric: undefined, metric_class: undefined, framework: undefined })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ báo cáo" prefix="Học kỳ" placeholder="Chọn" disabled={yearId === undefined} loading={yearId !== undefined && terms.isPending} value={termId}
                options={periods.terms(terms.data, yearId, termId).map((item) => ({ value: item.id, label: item.code }))}
                onChange={(value) => update({ term: value, metric: undefined, metric_class: undefined, framework: undefined })} />
              <Select className="catalog-filter" aria-label="Khóa" prefix="Khóa" placeholder={assignedOnly ? "Tất cả" : "Toàn Khoa"} allowClear showSearch optionFilterProp="label" loading={cohorts.isPending} value={cohortId}
                options={(cohorts.data ?? []).map((item) => ({ value: item.id, label: item.name ? `${item.code} — ${item.name}` : item.code })).sort((a, b) => b.label.localeCompare(a.label))}
                onChange={(value) => update({ cohort: value, class: undefined, scope: undefined, metric: undefined, metric_class: undefined, framework: undefined })} />
              <Select className="catalog-filter catalog-filter-wide" aria-label="Chuyên ngành" prefix="Chuyên ngành" placeholder="Tất cả" allowClear loading={specializations.isPending} value={specializationId}
                options={(specializations.data?.items ?? []).filter((item) => item.code).map((item) => ({ value: item.id, label: item.name ? `${item.code} — ${item.name}` : item.code }))}
                onChange={(value) => update({ specialization: value, metric: undefined, metric_class: undefined, framework: undefined })} />
              <Select className="catalog-filter" aria-label="Chương trình đào tạo" prefix="CTĐT" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={programs.isPending} value={programCode}
                options={(programs.data?.items ?? []).map((item) => ({ value: item.code, label: `${item.code} (${item.students} SV)` }))}
                onChange={(value?: string) => update({ program: value, metric: undefined, metric_class: undefined, framework: undefined })} />
              <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending} value={classId}
                options={(classes.data ?? []).map((item) => ({ value: item.id, label: item.code })).sort((a, b) => a.label.localeCompare(b.label))}
                onChange={(value) => update({ class: value, metric: undefined, metric_class: undefined, framework: undefined })} />
              {fallback && <FallbackTermTag onCurrent={() => update({ year: currentYear as number, term: current.data?.id, metric: undefined, metric_class: undefined, framework: undefined })} />}
            </FilterBar>
            {(years.isError || terms.isError || cohorts.isError || classes.isError || specializations.isError || programs.isError) && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ, khóa, lớp, chuyên ngành hoặc CTĐT." />}
            {current.isSuccess && termId === undefined && <Alert type="info" showIcon title="Chọn năm học và học kỳ báo cáo." />}
            {tab === "overview" && report.isError && <Alert type="error" showIcon title={report.error.message} action={<Button onClick={() => void report.refetch()}>Thử lại</Button>} />}
            {tab === "overview" && report.isFetching && !data && <Typography.Text>Đang lập báo cáo…</Typography.Text>}
            {tab === "overview" && data && !data.scores_finalized && <ScoresPendingAlert term={`${data.term_code} ${data.year_study}`} latest={data.latest_finalized_term}
              onOpen={(latest) => update({ year: latest.academic_year_id, term: latest.academic_term_id })} />}
            {tab === "overview" && data && <Descriptions size="small" column={{ xs: 1, md: 3 }} items={[
              { key: "term", label: "Kỳ báo cáo", children: `${data.term_code} · ${data.year_study}` },
              { key: "scope", label: "Phạm vi", children: scope },
              { key: "generated", label: "Lập lúc", children: dateTime(data.generated_at) },
              { key: "registrations", label: "Đăng ký cập nhật", children: dateTime(data.sources.course_registrations) },
              { key: "results", label: "Kết quả học kỳ cập nhật", children: dateTime(data.sources.term_results) },
              { key: "conduct", label: "Điểm rèn luyện cập nhật", children: dateTime(data.sources.conduct_scores) },
            ]} />}
            {tab === "overview" && data && <ExportButton path="/reports/statistics/export" params={query} />}
          </Space>
        </Card>
        {tab === "framework" && termId !== undefined && <FrameworkStatistics query={frameworkQuery} termId={termId} framework={params.get("framework") ?? ""} metric={metric} update={update} />}
        {tab === "overview" && data && <>
          <div className="framework-summary">
            <MetricCard title="Tổng sinh viên" value={data.enrollment.total.students} onClick={() => open(data.enrollment.total)} />
            <MetricCard title="Hiện còn học" value={data.enrollment.active.students} primary onClick={() => open(data.enrollment.active)} />
            <MetricCard title="GPA học kỳ trung bình (hệ 4)" value={data.academic.average_term_gpa_4 ?? "—"} suffix={`${data.academic.with_result} SV có kết quả`} />
            <MetricCard title="Điểm rèn luyện trung bình" value={data.conduct.average_score ?? "—"} suffix={`${data.conduct.with_score} SV có điểm`} />
          </div>
          <div className="report-grid">
            <Card className="catalog-card" title={<>Kết quả học kỳ <InfoHint text={["Xếp loại do trường tính theo điểm trung bình tích lũy, không phải học lực riêng của học kỳ này.", "Hệ thống không tự tính lại."]} /></>} extra={data.academic.average_cumulative_gpa_4 !== null && <Typography.Text type="secondary">GPA tích lũy TB {data.academic.average_cumulative_gpa_4}</Typography.Text>}>
              <DistributionChart title="Phân bố xếp loại (theo TB tích lũy)" buckets={data.academic.classifications} onSelect={open} plotMissing={false} />
            </Card>
            <Card className="catalog-card" title={<>Rèn luyện <InfoHint text={["Chia theo ngưỡng của quy chế trên điểm rèn luyện chính thức: Xuất sắc từ 90, Tốt từ 80, Khá từ 65, Trung bình từ 50, Yếu từ 35.", "Đây không phải xếp loại trường đã ghi."]} /></>}>
              <DistributionChart title="Phân bố xếp loại rèn luyện" buckets={data.conduct.ranks} onSelect={open} plotMissing={false} />
            </Card>
            <Card className="catalog-card" title={<>Đăng ký học phần <InfoHint text={["Số tín chỉ không gồm giáo dục thể chất, giáo dục quốc phòng – an ninh và sinh hoạt công dân.", "“Chưa có đăng ký” gồm cả sinh viên chưa được nhập file đăng ký."]} /></>}>
              <DistributionChart title="Kết quả đăng ký trong kỳ" buckets={data.registration.statuses} onSelect={open} />
              <Typography.Text type="secondary">TC đăng ký {data.registration.registered_credits} · đạt {data.registration.passed_credits} · chưa đạt {data.registration.unfinished_credits}</Typography.Text>
            </Card>
            <Card className="catalog-card" title={<>Cảnh báo học tập <InfoHint text="Số sinh viên cần xem xét được tính từ mức Nguy cơ trở lên." /></>} extra={data.warning.run && <Link to="/canh-bao-hoc-tap">Kết quả đánh giá</Link>}>
              {data.warning.run ? <>
                <Typography.Paragraph type="secondary">Lần đánh giá gần nhất lúc {dateTime(data.warning.run.created_at)} theo bộ {data.warning.run.criteria_set_name}.</Typography.Paragraph>
                <DistributionChart title="Mức cảnh báo học tập" buckets={data.warning.levels} onSelect={open} />
                <Space wrap size={[4, 4]}>{data.warning.reviews.map((bucket) =>
                  <Button key={bucket.metric} size="small" disabled={bucket.students === 0} onClick={() => open(bucket)}>{bucket.label}: {bucket.students}</Button>)}</Space>
              </> : <Alert type="info" showIcon title="Học kỳ này chưa được đánh giá cảnh báo." />}
              <div className="report-card-footer">
                <Button size="small" disabled={data.warning.official_warnings.students === 0} onClick={() => open(data.warning.official_warnings)}>
                  {data.warning.official_warnings.label}: {data.warning.official_warnings.students}
                </Button>
              </div>
            </Card>
            <Card className="catalog-card" title="Sinh viên hiện còn học theo chuyên ngành">
              <DistributionChart title="Sinh viên theo chuyên ngành" buckets={data.enrollment.specializations} onSelect={open} />
              <Space wrap size={[4, 4]}>{[data.enrollment.inactive, ...data.enrollment.statuses].map((bucket) =>
                <Button key={bucket.metric} size="small" type="text" disabled={bucket.students === 0} onClick={() => open(bucket)}>{bucket.label}: {bucket.students}</Button>)}</Space>
            </Card>
            <Card className="catalog-card" title="Dữ liệu thiếu / mâu thuẫn">
              <Space orientation="vertical" size={4} className="w-full">
                {data.data_issues.map((bucket) => <div key={bucket.metric} className="report-issue">
                  <span>{bucket.label}</span>
                  {bucket.students > 0 ? <Button size="small" onClick={() => open(bucket)}><Tag color="gold">{bucket.students} SV</Tag></Button> : <Tag>0</Tag>}
                </div>)}
              </Space>
            </Card>
          </div>
          <Card className="catalog-card" title={`Học phần nhiều sinh viên chưa đạt (${data.registration.top_unfinished.length})`}>
            <Table size="small" rowKey="course_code" dataSource={data.registration.top_unfinished} pagination={false}
              locale={{ emptyText: "Không có học phần chưa đạt trong kỳ." }} columns={[
                { title: "Mã", dataIndex: "course_code" },
                { title: "Học phần", dataIndex: "course_name" },
                { ...numberColumn, title: "Không đạt", dataIndex: "failed" },
                { ...numberColumn, title: "Vắng thi", dataIndex: "absent" },
                { ...wideNumberColumn, title: "Không có kết quả", dataIndex: "no_result" },
                { ...numberColumn, title: "Số sinh viên", key: "students", render: (_, row) => <Button size="small" type="link" onClick={() => open(row)}>{row.students}</Button> },
              ]} />
          </Card>
          <Card className="catalog-card" title="Theo lớp">
            <div className="catalog-table-scroll">
              <Table size="small" rowKey="class_code" dataSource={data.by_class} scroll={{ x: 900 }} pagination={data.by_class.length > 100 ? { pageSize: 100, showSizeChanger: false } : false}
                locale={{ emptyText: "Không có sinh viên trong phạm vi." }} columns={[
                  { ...centerColumn, title: "Lớp", dataIndex: "class_code", render: (value: string) => value || "Chưa có lớp" },
                  ...(["total", "active"] as const).map((key) => ({ ...wideNumberColumn, title: classMetrics[key].title, key, render: (_: unknown, row: StatisticsReport["by_class"][number]) =>
                    <Button size="small" type="link" disabled={row[key] === 0 || row.student_class_id === 0} onClick={() => open(classMetrics[key], row.student_class_id)}>{row[key]}</Button> })),
                  { ...wideNumberColumn, title: "Có kết quả HK", dataIndex: "with_result" },
                  { ...numberColumn, title: "GPA HK TB", key: "gpa", render: (_, row) => gpa(row.average_term_gpa_4) },
                  { ...numberColumn, title: "Điểm RL TB", key: "conduct", render: (_, row) => gpa(row.average_conduct_score) },
                  ...(["not_registered", "unfinished"] as const).map((key) => ({ ...wideNumberColumn, title: classMetrics[key].title, key, render: (_: unknown, row: StatisticsReport["by_class"][number]) =>
                    <Button size="small" type="link" disabled={row[key] === 0 || row.student_class_id === 0} onClick={() => open(classMetrics[key], row.student_class_id)}>{row[key]}</Button> })),
                  { title: "Cảnh báo học tập", children: [{ ...numberColumn, title: "Vi phạm", dataIndex: "violation" }, { ...numberColumn, title: "Nguy cơ", dataIndex: "at_risk" }] },
                ]} />
            </div>
          </Card>
        </>}
      </Space>
      <Drawer open={tab === "overview" && metric !== "" && data !== undefined} width={960} onClose={() => update({ metric: undefined, metric_class: undefined })}
        extra={(students.data?.items.length ?? 0) > 0 && <ExportButton path="/reports/statistics/students/export" params={listQuery} label="Xuất danh sách" />}
        title={data ? `${metricLabel(data, metric)}${drawerClass ? ` · Lớp ${drawerClass}` : ""}${students.data ? ` (${students.data.items.length})` : ""}` : ""}>
        {students.isError && <Alert type="error" showIcon title={students.error.message} />}
        <div className="catalog-table-scroll">
          <Table<StatisticsStudent> size="small" rowKey="student_id" loading={students.isFetching} dataSource={students.data?.items ?? []} scroll={{ x: 900 }}
            pagination={(students.data?.items.length ?? 0) > 100 ? { pageSize: 100, showSizeChanger: false } : false}
            locale={{ emptyText: "Không có sinh viên." }} columns={[
              { title: "MSSV", key: "student", render: (_, row) => <Link to={progressDetailPath(row.student_id, termId)}>{row.student_id}</Link> },
              { ...nowrapColumn, title: "Họ tên", dataIndex: "name" },
              { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
              { ...centerColumn, title: "Chuyên ngành", key: "specialization", render: (_, row) => row.specialization_code || "—" },
              { title: "Chi tiết", key: "detail", render: (_, row) => row.detail || (row.active ? "" : row.status) },
              { ...centerColumn, title: "Xếp loại (TB TL)", key: "classification", render: (_, row) => row.classification || "—" },
              { ...numberColumn, title: "GPA HK / TL", key: "gpa", render: (_, row) => `${gpa(row.term_gpa_4)} / ${gpa(row.cumulative_gpa_4)}` },
              { ...numberColumn, title: "Điểm RL", key: "conduct", render: (_, row) => row.conduct_score ?? "—" },
              { ...numberColumn, title: "TC đăng ký", dataIndex: "registered_credits" },
              { ...centerColumn, title: "Mức cảnh báo", key: "warning", render: (_, row) => <LevelTag level={row.warning_level} empty="—" /> },
            ]} />
        </div>
      </Drawer>
    </div>
  );
}
