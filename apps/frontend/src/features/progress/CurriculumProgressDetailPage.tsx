import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Select, Space, Statistic, Switch, Table, Tag, Typography } from "antd";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { resultStatus } from "../registrations/CourseRegistrationDetailPage";
import { attemptTerm } from "../scores/api";
import { studentCurriculumProgress, type CurriculumOutsideCourse, type CurriculumProgressTerm, type CurriculumRequirement } from "./api";
import { CreditProgress, PartCredits, curriculumStatus, progressDetailPath, programStatus, scopeLabel, statusLabel, trackLabel } from "./CurriculumProgressPage";
import { studentProfilePath } from "../students/studentNavigation";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";

const requirementStatus: Record<string, { label: string; color?: string }> = {
  COMPLETED: { label: "Đạt", color: "green" },
  IN_PROGRESS: { label: "Đang học", color: "blue" },
  NOT_PASSED: { label: "Chưa đạt", color: "orange" },
  NOT_TAKEN: { label: "Chưa học" },
  UNRECORDED: { label: "Cần nhập lại" },
};
const groupStatus: Record<string, { label: string; color?: string }> = {
  MET: { label: "Đủ tối thiểu", color: "green" },
  SHORT: { label: "Chưa đủ", color: "orange" },
  UNKNOWN: { label: "Chưa xác định" },
};

const attempts = (row: { attempts: CurriculumRequirement["attempts"] }) => row.attempts.length === 0 ? "—" : row.attempts.map((attempt) =>
  `${attempt.course_code} ${attemptTerm(attempt)}: ${resultStatus[attempt.result_status]?.label ?? attempt.result_status}`).join(" → ");

function StatusTag({ row }: { row: CurriculumRequirement }) {
  return <Tag color={requirementStatus[row.status]?.color}>{requirementStatus[row.status]?.label ?? row.status}</Tag>;
}

function RequirementTable({ rows, blocks }: { rows: CurriculumRequirement[]; blocks?: Record<string, string> }) {
  return <div className="catalog-table-scroll"><Table<CurriculumRequirement>
    size="small"
    rowKey="course_code"
    dataSource={rows}
    pagination={false}
    scroll={{ x: 900 }}
    locale={{ emptyText: "Không có học phần phù hợp." }}
    columns={[
      ...(blocks ? [{ title: "Khối", key: "block", render: (_: unknown, row: CurriculumRequirement) => blocks[row.block_code] ? `${row.block_code} — ${blocks[row.block_code]}` : row.block_code }] : []),
      { ...centerColumn, title: "Mã khung", dataIndex: "course_code" },
      { title: "Học phần", dataIndex: "course_name" },
      { ...numberColumn, title: "TC", dataIndex: "credits" },
      { ...wideNumberColumn, title: "Kỳ trong CTĐT", key: "semester", render: (_, row) => row.semester > 0 ? `HK${row.semester}` : "—" },
      { ...centerColumn, title: "Trạng thái", key: "status", render: (_, row) => <StatusTag row={row} /> },
      { title: "Lượt học", key: "attempts", render: (_, row) => attempts(row) },
    ]}
  /></div>;
}

function OutsideTable({ title, rows, note }: { title: string; rows: CurriculumOutsideCourse[]; note: string }) {
  if (rows.length === 0) return null;
  return <>
    <Typography.Title level={5} style={{ margin: 0 }}>{title} ({rows.length})</Typography.Title>
    <div className="catalog-table-scroll"><Table<CurriculumOutsideCourse>
      size="small"
      rowKey={(row) => `${row.course_code}-${row.year_study}-${row.term_code}`}
      dataSource={rows}
      pagination={false}
      scroll={{ x: 700 }}
      columns={[
        { title: "Mã", dataIndex: "course_code" },
        { title: "Học phần", dataIndex: "course_name" },
        { ...numberColumn, title: "TC", dataIndex: "credits" },
        { ...centerColumn, title: "Kỳ", key: "term", render: (_, row) => attemptTerm(row) },
        { ...centerColumn, title: "Kết quả", key: "result", render: (_, row) => <Tag color={resultStatus[row.result_status]?.color}>{resultStatus[row.result_status]?.label ?? row.result_status}</Tag> },
        ...(rows.some((row) => row.framework_code) ? [{ title: "Học phần khung", dataIndex: "framework_code" }] : []),
      ]}
    /></div>
    <Typography.Text type="secondary">{note}</Typography.Text>
  </>;
}

const termName = (term: Pick<CurriculumProgressTerm, "year_study" | "term_code">) => `${term.year_study} / ${term.term_code}`;

function TermHistory({ terms, selected, onSelect }: { terms: CurriculumProgressTerm[]; selected?: number; onSelect: (id: number) => void }) {
  return <div className="catalog-table-scroll"><Table<CurriculumProgressTerm>
    size="small"
    rowKey="academic_term_id"
    dataSource={[...terms].reverse()}
    pagination={false}
    scroll={{ x: 760 }}
    rowClassName={(term) => term.academic_term_id === selected ? "ant-table-row-selected" : ""}
    onRow={(term) => ({ onClick: () => onSelect(term.academic_term_id), style: { cursor: "pointer" } })}
    columns={[
      { ...centerColumn, title: "Học kỳ", key: "term", render: (_, term) => termName(term) },
      { ...numberColumn, title: "Kỳ thứ", key: "semester", render: (_, term) => term.evaluation_semester ?? "—" },
      { ...centerColumn, title: "CTĐT", key: "program", render: (_, term) => <>{term.study_program_code || "—"}{term.scope && <><br /><Typography.Text type="secondary">{scopeLabel[term.scope]}</Typography.Text></>}</> },
      { ...centerColumn, title: "TC tính vào khung", key: "credits", render: (_, term) => <CreditProgress counted={term.counted_credits} graduation={term.graduation_credits} /> },
      { ...centerColumn, title: "Phần chung", key: "common", render: (_, term) => <PartCredits counted={term.common_counted_credits} required={term.common_required_credits} /> },
      { ...centerColumn, title: "Phần chuyên ngành", key: "track", render: (_, term) => <PartCredits counted={term.track_counted_credits} required={term.track_required_credits} empty={term.scope === "COMMON" ? "Chưa chọn chuyên ngành" : "—"} /> },
      { ...centerColumn, title: "Trạng thái", key: "status", render: (_, term) => <Tag color={curriculumStatus[term.status]?.color}>{statusLabel(term)}</Tag> },
    ]}
  /></div>;
}

// StudentCurriculumProgressView shows one student's stored framework result at a term; it serves both
// the detail page and the 360 profile tab (SPEC 21 §3.2).
export function StudentCurriculumProgressView({ studentId, termId, onTermChange, heading = true }: {
  studentId: string;
  termId?: number;
  onTermChange: (id: number) => void;
  heading?: boolean;
}) {
  const [openOnly, setOpenOnly] = useState(false);
  const progress = useQuery({ queryKey: ["curriculum-progress", "student", studentId, termId], queryFn: () => studentCurriculumProgress(studentId, termId) });
  const result = progress.data;
  const data = result?.progress ?? undefined;
  const termOptions = [...(result?.terms ?? [])].reverse().map((term) => ({ value: term.academic_term_id, label: termName(term) }));
  const blockNames = Object.fromEntries((data?.blocks ?? []).map((block) => [block.code, block.name]));
  const required = (data?.requirements ?? []).filter((row) => !row.non_accumulating && (!openOnly || row.status !== "COMPLETED"));
  const nonAccumulating = (data?.requirements ?? []).filter((row) => row.non_accumulating);
  const evaluated = data && data.program_status === "OK" && data.status !== "NO_DATA";
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      {progress.isPending && <Typography.Text>Đang tải…</Typography.Text>}
      {progress.isError && <Alert type="error" showIcon title={progress.error.message} action={<Button onClick={() => void progress.refetch()}>Thử lại</Button>} />}
      {result && <div className="catalog-toolbar">
        {heading && data ? <Typography.Title level={4} style={{ margin: 0 }}>{data.student_id} · {data.name || "Chưa có họ tên"}</Typography.Title> : <span />}
        {termOptions.length > 0 && <Select className="catalog-filter" aria-label="Học kỳ kiểm tra" prefix="Học kỳ" value={data?.academic_term_id ?? termId} options={termOptions} onChange={onTermChange} />}
      </div>}
      {result && result.terms.length === 0 && <Alert type="info" showIcon title="Sinh viên chưa có kết quả kiểm tra hoàn thành khung." description="Kết quả có sau khi chạy kiểm tra trên một học kỳ đã chốt điểm (trang Kiểm tra hoàn thành khung CTĐT)." />}
      {result && result.terms.length > 0 && !result.assessed && <Alert type="info" showIcon title="Học kỳ này chưa có kết quả kiểm tra của sinh viên. Chọn một học kỳ đã kiểm tra." />}
      {data && <>
        <Typography.Text type="secondary">
          Lớp {data.class_code || "—"} · CTĐT {data.study_program_code || "—"}
          {data.framework_name && ` · Khung: ${data.framework_name}`}{data.scope && ` · Đối chiếu: ${scopeLabel[data.scope]}`}{data.track && ` (${trackLabel[data.track] ?? data.track})`}
          {` · Học kỳ ${data.year_study} / ${data.term_code}`}{data.evaluation_semester !== null && ` (kỳ thứ ${data.evaluation_semester} của CTĐT)`}
          {result?.updated_at && ` · Kiểm tra lúc ${new Date(result.updated_at).toLocaleString("vi-VN")}`}
        </Typography.Text>
        <div className="framework-summary">
          <div className="framework-summary-card"><Statistic title="Trạng thái" valueRender={() => <Tag color={curriculumStatus[data.status]?.color}>{statusLabel(data)}</Tag>} /></div>
          <div className="framework-summary-card"><Statistic title="TC tính vào khung / tốt nghiệp" valueRender={() => <CreditProgress counted={data.counted_credits} graduation={data.graduation_credits} />} /></div>
          <div className="framework-summary-card"><Statistic title="Phần chung" valueRender={() => <PartCredits counted={data.common_counted_credits} required={data.common_required_credits} />} /></div>
          <div className="framework-summary-card"><Statistic title="Phần chuyên ngành" valueRender={() => <PartCredits counted={data.track_counted_credits} required={data.track_required_credits} empty={data.scope === "COMMON" ? "Chưa chọn chuyên ngành" : "—"} />} /></div>
          <div className="framework-summary-card"><Statistic title="TC đạt (tích lũy)" value={data.passed_credits} /></div>
          <div className="framework-summary-card"><Statistic title="TC đang học" value={data.in_progress_credits} /></div>
        </div>
        {programStatus[data.program_status] && <Alert type="info" showIcon title={`${programStatus[data.program_status]} (${data.study_program_code || "không có mã CTĐT"}); chưa đối chiếu được với khung.`} />}
        {data.status === "NO_DATA" && <Alert type="info" showIcon title="Sinh viên chưa có dữ liệu đăng ký đến học kỳ này. Điều này không có nghĩa là sinh viên chưa học." />}
        {data.issues.length > 0 && <Alert type="warning" showIcon title="Vấn đề dữ liệu (không phải lỗi của sinh viên)" description={<ul>{data.issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>} />}
        {data.scope === "COMMON" && <Alert type="info" showIcon title="Sinh viên học CTĐT chung nên chỉ đối chiếu phần chung của khung. Khi sinh viên có CTĐT chuyên ngành, chạy lại kiểm tra để đối chiếu thêm phần chuyên ngành." />}
        {evaluated && <>
          <Typography.Title level={5} style={{ margin: 0 }}>Khối kiến thức</Typography.Title>
          <div className="catalog-table-scroll"><Table
            size="small"
            rowKey="code"
            dataSource={data.blocks}
            pagination={false}
            scroll={{ x: 600 }}
            columns={[
              { title: "Khối", key: "block", render: (_, block) => <span style={{ paddingLeft: block.parent ? 24 : 0, fontWeight: block.parent ? undefined : 600 }}>{block.code} — {block.name}</span> },
              { ...wideNumberColumn, title: "TC tính vào / yêu cầu", key: "credits", render: (_, block) => `${block.counted_credits} / ${block.required_credits ?? "—"}${block.non_accumulating ? " (không tích lũy)" : ""}` },
              { ...centerColumn, title: "Tình trạng", key: "completed", render: (_, block) => block.completed ? <Tag color="green">Hoàn thành</Tag> : <Tag>Chưa hoàn thành</Tag> },
            ]}
          /></div>
          <div className="catalog-toolbar">
            <Typography.Title level={5} style={{ margin: 0 }}>Học phần bắt buộc ({data.requirements.filter((row) => !row.non_accumulating).length})</Typography.Title>
            <Space>
              <Switch aria-label="Chỉ hiện chưa hoàn thành" size="small" checked={openOnly} onChange={setOpenOnly} />
              <Typography.Text>Chỉ hiện chưa hoàn thành</Typography.Text>
            </Space>
          </div>
          <RequirementTable rows={required} blocks={blockNames} />
          <Typography.Title level={5} style={{ margin: 0 }}>Nhóm tự chọn</Typography.Title>
          <div className="catalog-table-scroll"><Table
            size="small"
            rowKey="code"
            dataSource={data.groups}
            pagination={false}
            scroll={{ x: 680 }}
            expandable={{ expandedRowRender: (group) => <RequirementTable rows={group.courses} /> }}
            columns={[
              { title: "Nhóm", key: "group", render: (_, group) => <>{group.name || group.code}<br /><Typography.Text type="secondary">{group.code}{group.track && ` · ${trackLabel[group.track] ?? group.track}`}</Typography.Text></> },
              { ...wideNumberColumn, title: "TC đạt / tối thiểu", key: "credits", render: (_, group) => `${group.earned_credits}${group.in_progress_credits > 0 ? ` (+${group.in_progress_credits} đang học)` : ""} / ${group.minimum_credits ?? "Chưa xác định"}` },
              { ...wideNumberColumn, title: "TC trong CTĐT", dataIndex: "offered_credits" },
              { ...centerColumn, title: "Trạng thái", key: "status", render: (_, group) => <Tag color={groupStatus[group.status]?.color}>{groupStatus[group.status]?.label ?? group.status}</Tag> },
            ]}
          /></div>
          {nonAccumulating.length > 0 && <>
            <Typography.Title level={5} style={{ margin: 0 }}>Điều kiện không tích lũy (GDTC, GDQP–AN)</Typography.Title>
            <RequirementTable rows={nonAccumulating} blocks={blockNames} />
          </>}
          <OutsideTable title="Học phần ngoài CTĐT áp dụng" rows={data.outside_program} note="Không khớp học phần nào của CTĐT áp dụng nên không cộng tín chỉ vào khung. Nếu được công nhận, cần bổ sung vào CTĐT hoặc ánh xạ." />
          <OutsideTable title="Học phần chuyên ngành chưa tính vào khung" rows={data.outside_track} note={data.scope === "COMMON"
            ? "Học phần thuộc phần chuyên ngành của khung, sinh viên đã học trước khi chọn chuyên ngành. Không phải lỗi ánh xạ: học phần sẽ được tính khi sinh viên có CTĐT chuyên ngành và chạy lại kiểm tra."
            : "Học phần thuộc nhánh khác với nhánh của sinh viên nên không cộng vào khung của sinh viên. Không phải lỗi ánh xạ."} />
        </>}
      </>}
      {result && result.terms.length > 0 && <>
        <Typography.Title level={5} style={{ margin: 0 }}>Lịch sử theo học kỳ</Typography.Title>
        <TermHistory terms={result.terms} selected={data?.academic_term_id} onSelect={onTermChange} />
      </>}
      {data && <Typography.Text type="secondary">
        Học phần thực tế được quy về khung qua ánh xạ CTĐT áp dụng → khung đã duyệt; kỳ trong CTĐT lấy từ CTĐT áp dụng.
        Dữ liệu lấy từ bảng điểm nên có thể không gồm môn đã hủy. Kết quả chỉ để tư vấn, không phải xét tốt nghiệp.
      </Typography.Text>}
    </Space>
  );
}

export default function CurriculumProgressDetailPage() {
  const { studentId = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "";
  const termId = params.get("term") ? Number(params.get("term")) : undefined;
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Kiểm tra hoàn thành khung CTĐT của sinh viên {studentId}</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <Space wrap>
              <Link to={`/doi-chieu-tien-do${from}`}>← Danh sách kiểm tra</Link>
              <Link to={studentProfilePath(studentId, "tien-do", termId)}>Hồ sơ 360</Link>
            </Space>
            <StudentCurriculumProgressView
              studentId={studentId}
              termId={termId}
              onTermChange={(value) => void navigate(progressDetailPath(studentId, value), { replace: true, state: { from } })}
            />
          </Space>
        </Card>
      </Space>
    </div>
  );
}
