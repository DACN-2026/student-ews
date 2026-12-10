import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Drawer, Progress, Select, Space, Statistic, Table, Tag, Typography } from "antd";
import { Link } from "react-router";
import { useSession } from "../auth/session";
import { CreditProgress, curriculumStatus, progressDetailPath, statusLabel } from "../progress/CurriculumProgressPage";
import {
  curriculumStatistics, curriculumStatisticsStudents,
  type CurriculumStatisticsReport, type CurriculumStatisticsStudent, type FrameworkGroup, type FrameworkRequirement, type MappingCourse,
} from "./api";
import DistributionChart from "./DistributionChart";
import ExportButton from "./ExportButton";
import { centerColumn, nowrapColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";

const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const requirementColumns = [
  { status: "COMPLETED", title: "Đạt" },
  { status: "IN_PROGRESS", title: "Đang học" },
  { status: "NOT_PASSED", title: "Chưa đạt" },
  { status: "NOT_TAKEN", title: "Chưa học" },
  { status: "UNRECORDED", title: "Cần nhập lại" },
] as const;
const requirementLabel: Record<string, string> = { COMPLETED: "đạt", IN_PROGRESS: "đang học", NOT_PASSED: "chưa đạt", NOT_TAKEN: "chưa học", UNRECORDED: "cần nhập lại" };
const blockLabel: Record<string, string> = { COMPLETED: "hoàn thành", INCOMPLETE: "chưa hoàn thành" };
const groupLabel: Record<string, string> = { MET: "đủ tối thiểu", SHORT: "chưa đủ tối thiểu" };

// Names a metric of the framework statistics, so a metric in the URL reads again after reload.
function metricLabel(data: CurriculumStatisticsReport, metric: string) {
  const bucket = [...data.statuses, ...data.tracks, ...data.credit_bands, ...data.scopes, ...data.issues].find((item) => item.metric === metric);
  if (bucket) return bucket.label;
  const [kind, code, suffix] = metric.split(":");
  const mapping = (items: MappingCourse[]) => items.find((item) => item.course_code === code);
  switch (kind) {
    case "block": { const block = data.blocks.find((item) => item.code === code); return `Khối ${code}${block ? ` — ${block.name}` : ""}: ${blockLabel[suffix] ?? suffix}`; }
    case "requirement": { const row = data.requirements.find((item) => item.course_code === code); return `${code}${row ? ` — ${row.course_name}` : ""}: ${requirementLabel[suffix] ?? suffix}`; }
    case "group": { const group = data.groups.find((item) => item.code === code); return `Nhóm ${group?.name || code}: ${groupLabel[suffix] ?? suffix}`; }
    case "choice": { const choice = data.groups.find((item) => item.code === code)?.choices.find((item) => item.course_code === suffix); return `Nhóm ${code} — chọn ${suffix}${choice ? ` ${choice.course_name}` : ""}`; }
    case "outside_program": return `${code} ${mapping(data.outside_program)?.course_name ?? ""}: ngoài CTĐT áp dụng`;
    case "outside_track": return `${code} ${mapping(data.outside_track)?.course_name ?? ""}: học phần chuyên ngành chưa tính`;
    default: return metric;
  }
}

function Count({ value, metric, open, danger }: { value: number; metric: string; open: (metric: string) => void; danger?: boolean }) {
  if (value === 0) return <Typography.Text type="secondary">0</Typography.Text>;
  return <Button size="small" type="link" danger={danger} onClick={() => open(metric)}>{value}</Button>;
}

function MappingTable({ title, items, prefix, open, framework }: { title: string; items: MappingCourse[]; prefix: string; open: (metric: string) => void; framework?: boolean }) {
  return <Table size="small" rowKey="course_code" dataSource={items} pagination={false} title={() => title} locale={{ emptyText: "Không có." }} columns={[
    { title: framework ? "Mã khung" : "Mã", dataIndex: "course_code" },
    { title: "Học phần", dataIndex: "course_name" },
    { ...numberColumn, title: "Số SV", key: "students", render: (_, row) => <Count value={row.students} metric={`${prefix}:${row.course_code}`} open={open} /> },
  ]} />;
}

type Props = {
  query: URLSearchParams;
  termId: number;
  framework: string;
  metric: string;
  update: (changes: Record<string, string | number | undefined | null>) => void;
};

// Framework view of the report: the SPEC 11 progress of every active student, aggregated by framework component.
export default function FrameworkStatistics({ query, termId, framework, metric, update }: Props) {
  const reportQuery = new URLSearchParams(query);
  if (framework) reportQuery.set("framework_code", framework);
  const assignedOnly = useSession()?.full_scope === false;
  const report = useQuery({ queryKey: ["reports", "curriculum", reportQuery.toString()], queryFn: () => curriculumStatistics(reportQuery) });
  const listQuery = new URLSearchParams(reportQuery);
  listQuery.set("metric", metric);
  const students = useQuery({ queryKey: ["reports", "curriculum", "students", listQuery.toString()], queryFn: () => curriculumStatisticsStudents(listQuery), enabled: metric !== "" });
  const open = (value: string) => update({ metric: value });
  const data = report.data;
  if (report.isError) return <Alert type="error" showIcon title={report.error.message} action={<Button onClick={() => void report.refetch()}>Thử lại</Button>} />;
  if (!data) return <Typography.Text>Đang tải kết quả kiểm tra…</Typography.Text>;
  const partLabel = { COMMON: "Đối chiếu phần chung", TRACK: "Đối chiếu chung + chuyên ngành" }[query.get("scope") ?? ""];
  const scope = [data.cohort_code && `Khóa ${data.cohort_code}`, data.class_code && `Lớp ${data.class_code}`, data.specialization_code && `Chuyên ngành ${data.specialization_code}`, partLabel, assignedOnly && !data.class_code && "Lớp được phân công"].filter(Boolean).join(" · ") || "Toàn Khoa";
  const notRun = data.statuses.find((item) => item.key === "NOT_RUN");
  const blockDepth = (code: string) => data.blocks.find((item) => item.code === code)?.parent ? 1 : 0;
  // Exports name the framework shown, so the file matches the screen even when it was the default.
  const exportQuery = new URLSearchParams(reportQuery);
  if (data.framework_code) exportQuery.set("framework_code", data.framework_code);
  const exportListQuery = new URLSearchParams(exportQuery);
  exportListQuery.set("metric", metric);
  return <>
    <Card className="catalog-card">
      <Descriptions size="small" column={{ xs: 1, md: 3 }} items={[
        { key: "term", label: "Học kỳ kiểm tra", children: `${data.term_code} · ${data.year_study}` },
        { key: "scope", label: "Phạm vi", children: scope },
        { key: "generated", label: "Lập lúc", children: dateTime(data.generated_at) },
        {
          key: "framework", label: "Khung chương trình", span: 2, children: data.frameworks.length > 1
            ? <Select size="small" aria-label="Khung chương trình" value={data.framework_code} style={{ minWidth: 320 }} onChange={(value) => update({ framework: value, metric: undefined })}
              options={data.frameworks.map((item) => ({ value: item.code, label: `${item.code} — ${item.name} (${item.students} SV)` }))} />
            : data.framework_code ? `${data.framework_code} — ${data.framework_name}` : "—",
        },
        { key: "graduation", label: "TC tốt nghiệp", children: data.graduation_credits ?? "—" },
      ]} />
      {notRun !== undefined && notRun.students > 0 && <Alert type="info" showIcon title={`${notRun.students} sinh viên hiện còn học chưa có kết quả kiểm tra hoàn thành khung ở học kỳ này.`} description={<>Chạy kiểm tra trên học kỳ đã chốt điểm ở trang <Link to="/doi-chieu-tien-do">Kiểm tra hoàn thành khung CTĐT</Link>.</>} />}
      {data.evaluated === 0 && <Alert type="info" showIcon title="Chưa có sinh viên nào trong phạm vi đối chiếu được với khung: cần kết quả kiểm tra của học kỳ, lượt đăng ký đến học kỳ và CTĐT áp dụng đã công bố có liên kết khung." />}
      {data.evaluated > 0 && <div className="report-card-footer"><ExportButton path="/reports/curriculum/export" params={exportQuery} /></div>}
    </Card>
    <div className="framework-summary">
      <div className="framework-summary-card"><Statistic title="Sinh viên hiện còn học" value={data.active} /></div>
      <div className="framework-summary-card framework-summary-primary"><Statistic title="Đối chiếu được với khung" value={data.evaluated} /></div>
      <div className="framework-summary-card"><Statistic title="TC tính vào khung trung bình" value={data.average_counted_credits ?? "—"} suffix={data.graduation_credits ? `/ ${data.graduation_credits}` : undefined} /></div>
      <div className="framework-summary-card"><Statistic title="% hoàn thành khung trung bình" value={data.average_counted_credits !== null && data.graduation_credits ? Math.round((data.average_counted_credits / data.graduation_credits) * 1000) / 10 : "—"} suffix={data.graduation_credits ? "%" : undefined} /></div>
    </div>
    <div className="report-grid">
      <Card className="catalog-card" title="Hoàn thành so với khung">
        <DistributionChart title="Sinh viên theo trạng thái" buckets={data.statuses} onSelect={(bucket) => open(bucket.metric)} plotMissing={false} />
        <Typography.Text type="secondary">Trên mọi sinh viên hiện còn học của phạm vi. “Chưa có dữ liệu”: chưa có lượt đăng ký đến học kỳ; “Chưa xác định”: chưa quy được về khung qua CTĐT áp dụng; “Chưa kiểm tra”: học kỳ chưa chạy kiểm tra cho sinh viên.</Typography.Text>
      </Card>
      <Card className="catalog-card" title="Theo phạm vi đối chiếu">
        <DistributionChart title="Sinh viên theo phạm vi đối chiếu" buckets={data.scopes} onSelect={(bucket) => open(bucket.metric)} />
        <Typography.Text type="secondary">CTĐT chuyên ngành đối chiếu phần chung và chuyên ngành; CTĐT chung chỉ đối chiếu phần chung.</Typography.Text>
      </Card>
      <Card className="catalog-card" title="Theo nhánh khung">
        <DistributionChart title="Sinh viên theo nhánh" buckets={data.tracks} onSelect={(bucket) => open(bucket.metric)} />
      </Card>
      <Card className="catalog-card" title="Tín chỉ tính vào khung">
        <DistributionChart title="Sinh viên theo TC tính vào khung" buckets={data.credit_bands} onSelect={(bucket) => open(bucket.metric)} />
        <Typography.Text type="secondary">Học phần bắt buộc đã đạt và TC tự chọn trong giới hạn tối thiểu của nhóm; không gồm GDTC, GDQP–AN.</Typography.Text>
      </Card>
    </div>
    <Card className="catalog-card" title="Khối kiến thức">
      <div className="catalog-table-scroll">
        <Table size="small" rowKey="code" dataSource={data.blocks} pagination={false} scroll={{ x: 900 }} locale={{ emptyText: "Không có dữ liệu." }} columns={[
          { title: "Khối", key: "code", render: (_, row) => <span style={{ paddingLeft: blockDepth(row.code) * 16, fontWeight: row.parent ? 400 : 600 }}>{row.code} — {row.name}{row.non_accumulating && <Tag style={{ marginLeft: 8 }}>Không tích lũy</Tag>}</span> },
          { ...centerColumn, title: "TC trung bình / yêu cầu", key: "credits", render: (_, row) => <CreditProgress counted={row.average_counted_credits ?? 0} graduation={row.required_credits} /> },
          { ...numberColumn, title: "Hoàn thành", key: "completed", render: (_, row) => <Count value={row.completed} metric={`block:${row.code}:COMPLETED`} open={open} /> },
          { ...wideNumberColumn, title: "Chưa hoàn thành", key: "incomplete", render: (_, row) => <Count value={row.students - row.completed} metric={`block:${row.code}:INCOMPLETE`} open={open} /> },
        ]} />
      </div>
    </Card>
    <Card className="catalog-card" title="Học phần bắt buộc và điều kiện không tích lũy">
      <div className="catalog-table-scroll">
        <Table<FrameworkRequirement> size="small" rowKey="course_code" dataSource={data.requirements} scroll={{ x: 1100 }}
          pagination={data.requirements.length > 100 ? { pageSize: 100, showSizeChanger: false } : false} locale={{ emptyText: "Không có dữ liệu." }} columns={[
            { ...centerColumn, title: "Khối", dataIndex: "block_code" },
            { title: "Học phần", key: "course", render: (_, row) => <>{row.course_code} — {row.course_name}{row.non_accumulating && <Tag style={{ marginLeft: 8 }}>Không tích lũy</Tag>}</> },
            { ...numberColumn, title: "TC", dataIndex: "credits" },
            { ...wideNumberColumn, title: "Kỳ trong CTĐT", key: "semester", render: (_, row) => row.semester || "—" },
            ...requirementColumns.map(({ status, title }) => ({
              ...wideNumberColumn, title, key: status, render: (_: unknown, row: FrameworkRequirement) => <Count value={row.statuses[status] ?? 0} metric={`requirement:${row.course_code}:${status}`} open={open} />,
            })),
            { ...centerColumn, title: "Đạt", key: "rate", render: (_, row) => <Progress percent={row.students ? Math.round(((row.statuses.COMPLETED ?? 0) / row.students) * 100) : 0} size="small" style={{ minWidth: 90 }} /> },
          ]} />
      </div>
    </Card>
    <Card className="catalog-card" title="Nhóm tự chọn">
      <div className="catalog-table-scroll">
        <Table<FrameworkGroup> size="small" rowKey="code" dataSource={data.groups} pagination={false} scroll={{ x: 900 }} locale={{ emptyText: "Không có dữ liệu." }}
          expandable={{ rowExpandable: (row) => row.choices.length > 0, expandedRowRender: (row) => <Table size="small" rowKey="course_code" dataSource={row.choices} pagination={false} columns={[
            { title: "Học phần được chọn", key: "course", render: (_, choice) => `${choice.course_code} — ${choice.course_name}` },
            { ...numberColumn, title: "TC", dataIndex: "credits" },
            { ...numberColumn, title: "Đạt", dataIndex: "passed" },
            { ...numberColumn, title: "Đang học", dataIndex: "in_progress" },
            { ...numberColumn, title: "Số SV", key: "students", render: (_, choice) => <Count value={choice.passed + choice.in_progress} metric={`choice:${row.code}:${choice.course_code}`} open={open} /> },
          ]} /> }}
          columns={[
            { title: "Nhóm", key: "name", render: (_, row) => `${row.code}${row.name && row.name !== row.code ? ` — ${row.name}` : ""}` },
            { ...centerColumn, title: "Khối", dataIndex: "block_code" },
            { ...centerColumn, title: "TC đạt trung bình / tối thiểu", key: "credits", render: (_, row) => <CreditProgress counted={row.average_earned_credits ?? 0} graduation={row.minimum_credits} /> },
            { ...wideNumberColumn, title: "Đủ tối thiểu", key: "met", render: (_, row) => <Count value={row.met} metric={`group:${row.code}:MET`} open={open} /> },
            { ...numberColumn, title: "Chưa đủ", key: "short", render: (_, row) => <Count value={row.short} metric={`group:${row.code}:SHORT`} open={open} /> },
          ]} />
      </div>
    </Card>
    <Card className="catalog-card" title="Ánh xạ CTĐT và dữ liệu">
      <Space orientation="vertical" size="middle" className="w-full">
        <Space orientation="vertical" size={4} className="w-full">
          {data.issues.map((bucket) => <div key={bucket.metric} className="report-issue">
            <span>{bucket.label}</span>
            {bucket.students > 0 ? <Button size="small" onClick={() => open(bucket.metric)}><Tag color="gold">{bucket.students} SV</Tag></Button> : <Tag>0</Tag>}
          </div>)}
        </Space>
        <div className="report-grid">
          <MappingTable title="Học phần ngoài CTĐT áp dụng" items={data.outside_program} prefix="outside_program" open={open} />
          <MappingTable title="Học phần chuyên ngành chưa tính vào khung" items={data.outside_track} prefix="outside_track" open={open} framework />
        </div>
        <Typography.Text type="secondary">
          Đối chiếu một chiều từ CTĐT áp dụng về khung: CTĐT được bổ sung theo từng học kỳ nên học phần khung chưa có trong CTĐT không phải vấn đề dữ liệu ("—" ở cột Kỳ trong CTĐT).
          Học phần ngoài CTĐT áp dụng chưa có dòng hoặc ánh xạ trong CTĐT nên chưa được cộng vào khung.
          "Học phần chuyên ngành chưa tính" không phải lỗi ánh xạ: đó là học phần thuộc nhánh khác với nhánh của SV, hoặc học phần chuyên ngành SV học CTĐT chung đã học trước (ví dụ 20CT3204 Tham quan thực tế dạy ở kỳ 3). Học phần được tính khi SV có CTĐT chuyên ngành tương ứng và chạy lại kiểm tra.
        </Typography.Text>
      </Space>
    </Card>
    <Typography.Text type="secondary">
      Mỗi chỉ số đếm sinh viên phân biệt theo kết quả đã lưu của trang Kiểm tra hoàn thành khung CTĐT ở học kỳ này.
      Các thống kê theo thành phần khung tính trên sinh viên đối chiếu được với khung đã chọn. “Hoàn thành khung” không phải kết luận đủ điều kiện tốt nghiệp.
    </Typography.Text>
    <Drawer open={metric !== ""} width={960} onClose={() => update({ metric: undefined })}
      extra={(students.data?.items.length ?? 0) > 0 && <ExportButton path="/reports/curriculum/students/export" params={exportListQuery} label="Xuất danh sách" />}
      title={`${metricLabel(data, metric)}${students.data ? ` (${students.data.items.length})` : ""}`}>
      {students.isError && <Alert type="error" showIcon title={students.error.message} />}
      <div className="catalog-table-scroll">
        <Table<CurriculumStatisticsStudent> size="small" rowKey="student_id" loading={students.isFetching} dataSource={students.data?.items ?? []} scroll={{ x: 900 }}
          pagination={(students.data?.items.length ?? 0) > 100 ? { pageSize: 100, showSizeChanger: false } : false}
          locale={{ emptyText: "Không có sinh viên." }} columns={[
            { title: "MSSV", key: "student", render: (_, row) => <Link to={progressDetailPath(row.student_id, termId)}>{row.student_id}</Link> },
            { ...nowrapColumn, title: "Họ tên", dataIndex: "name" },
            { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
            { ...centerColumn, title: "CTĐT", dataIndex: "study_program_code" },
            { title: "Chi tiết", key: "detail", render: (_, row) => row.detail },
            { ...numberColumn, title: "Kỳ thứ", key: "semester", render: (_, row) => row.evaluation_semester ?? "—" },
            { ...centerColumn, title: "TC tính vào khung", key: "credits", render: (_, row) => <CreditProgress counted={row.counted_credits} graduation={row.graduation_credits} /> },
            { ...centerColumn, title: "Trạng thái", key: "status", render: (_, row) => <Tag color={curriculumStatus[row.status]?.color}>{statusLabel(row)}</Tag> },
          ]} />
      </div>
    </Drawer>
  </>;
}
