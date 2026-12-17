import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Card, Select, Space, Statistic, Switch, Table, Tag, Typography } from "antd";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { resultStatus } from "../registrations/CourseRegistrationDetailPage";
import { attemptTerm } from "../scores/api";
import { studentCurriculumProgress, type CurriculumOutsideCourse, type CurriculumProgressDetail, type CurriculumProgressTerm, type CurriculumRequirement } from "./api";
import { CreditProgress, PartCredits, curriculumStatus, progressDetailPath, programStatus, scopeLabel, statusLabel, trackLabel } from "./CurriculumProgressPage";
import { studentProfilePath } from "../students/studentNavigation";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import DetailNav from "../../shared/ui/DetailNav";
import InfoHint from "../../shared/ui/InfoHint";
import LoadError from "../../shared/ui/LoadError";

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
  `${attemptTerm(attempt)}: ${resultStatus[attempt.result_status]?.label ?? attempt.result_status}`).join(" → ");

function StatusTag({ row }: { row: CurriculumRequirement }) {
  return <Tag color={requirementStatus[row.status]?.color}>{requirementStatus[row.status]?.label ?? row.status}</Tag>;
}

function RequirementTable({ rows }: { rows: CurriculumRequirement[] }) {
  return <div className="catalog-table-scroll"><Table<CurriculumRequirement>
    size="small"
    rowKey="course_code"
    dataSource={rows}
    pagination={false}
    // Several of these tables stack inside the knowledge blocks: fixed widths keep their columns in line.
    tableLayout="fixed"
    scroll={{ x: 1100 }}
    locale={{ emptyText: "Không có học phần phù hợp." }}
    columns={[
      { ...centerColumn, width: 130, title: "Mã khung", dataIndex: "course_code" },
      { width: 340, title: "Học phần", dataIndex: "course_name" },
      { ...numberColumn, width: 64, title: "TC", dataIndex: "credits" },
      { ...wideNumberColumn, title: "Kỳ trong CTĐT", key: "semester", render: (_, row) => row.semester > 0 ? `Kỳ ${row.semester}` : "—" },
      { ...centerColumn, width: 120, title: "Trạng thái", key: "status", render: (_, row) => <StatusTag row={row} /> },
      { title: "Lượt học", key: "attempts", render: (_, row) => attempts(row) },
    ]}
  /></div>;
}

// One table for the knowledge blocks: a block opens to its required courses and its elective choices,
// so what is missing is read where the shortfall is.
function KnowledgeBlocks({ data }: { data: CurriculumProgressDetail }) {
  const [openOnly, setOpenOnly] = useState(false);
  // Blocks opened or closed by hand; the others follow the switch.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const shown = (row: CurriculumRequirement) => !openOnly || row.status !== "COMPLETED";
  const groupsOf = (code: string) => data.groups.filter((group) => group.block_code === code);
  const content = (code: string) => ({
    courses: data.requirements.filter((row) => row.block_code === code && shown(row)),
    groups: groupsOf(code).filter((group) => !openOnly || group.status !== "MET"),
  });
  const hasCourses = (code: string) => data.requirements.some((row) => row.block_code === code) || groupsOf(code).length > 0;
  const isOpen = (code: string) => {
    const { courses, groups } = content(code);
    return toggled[code] ?? (openOnly && courses.length + groups.length > 0);
  };
  return <>
    <div className="catalog-toolbar">
      <Typography.Title level={5} style={{ margin: 0 }}>Khối kiến thức</Typography.Title>
      <Space>
        <Switch aria-label="Chỉ hiện chưa hoàn thành" size="small" checked={openOnly} onChange={(value) => { setOpenOnly(value); setToggled({}); }} />
        <Typography.Text>Chỉ hiện chưa hoàn thành</Typography.Text>
      </Space>
    </div>
    <div className="catalog-table-scroll"><Table<CurriculumProgressDetail["blocks"][number]>
      size="small"
      rowKey="code"
      dataSource={data.blocks}
      pagination={false}
      scroll={{ x: 600 }}
      expandable={{
        rowExpandable: (block) => hasCourses(block.code),
        expandedRowKeys: data.blocks.filter((block) => isOpen(block.code)).map((block) => block.code),
        onExpand: (open, block) => setToggled({ ...toggled, [block.code]: open }),
        expandedRowRender: (block) => {
          const { courses, groups } = content(block.code);
          return <Space orientation="vertical" size="small" className="w-full">
            {courses.length > 0 && <><Typography.Text strong>Học phần bắt buộc</Typography.Text><RequirementTable rows={courses} /></>}
            {groups.map((group) => <Fragment key={group.code}>
              <Space wrap>
                <Typography.Text strong>{group.name && group.name !== block.name ? group.name : "Tự chọn"}{group.track && ` · ${trackLabel[group.track] ?? group.track}`}</Typography.Text>
                <Typography.Text type="secondary">{group.earned_credits}{group.in_progress_credits > 0 ? ` (+${group.in_progress_credits} đang học)` : ""} / {group.minimum_credits ?? "Chưa xác định"} TC tối thiểu · {group.offered_credits} TC trong CTĐT</Typography.Text>
                <Tag color={groupStatus[group.status]?.color}>{groupStatus[group.status]?.label ?? group.status}</Tag>
              </Space>
              <RequirementTable rows={group.courses.filter(shown)} />
            </Fragment>)}
            {courses.length + groups.length === 0 && <Typography.Text type="secondary">Không còn học phần chưa hoàn thành.</Typography.Text>}
          </Space>;
        },
      }}
      columns={[
        { title: "Khối", key: "block", render: (_, block) => <span style={{ paddingLeft: block.parent ? 24 : 0, fontWeight: block.parent ? undefined : 600 }}>{block.code} — {block.name}</span> },
        { ...wideNumberColumn, title: "TC tính vào / yêu cầu", key: "credits", render: (_, block) => `${block.counted_credits} / ${block.required_credits ?? "—"}${block.non_accumulating ? " (không tích lũy)" : ""}` },
        { ...centerColumn, title: "Tình trạng", key: "completed", render: (_, block) => <>
          {block.completed ? <Tag color="green">Hoàn thành</Tag> : <Tag>Chưa hoàn thành</Tag>}
          {groupsOf(block.code).map((group) => <div key={group.code}><Typography.Text type="secondary">Tự chọn: {group.earned_credits} / {group.minimum_credits ?? "—"} TC</Typography.Text></div>)}
        </> },
      ]}
    /></div>
  </>;
}

function OutsideTable({ title, rows, note }: { title: string; rows: CurriculumOutsideCourse[]; note: string[] }) {
  if (rows.length === 0) return null;
  return <>
    <Typography.Title level={5} style={{ margin: 0 }}>{title} ({rows.length}) <InfoHint text={note} /></Typography.Title>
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
  // The term in the URL may come from another tab (a summer term, say) and have no stored result; the
  // latest checked one is shown then, and said so.
  const progress = useQuery({ queryKey: ["curriculum-progress", "student", studentId, termId], queryFn: async () => {
    const asked = await studentCurriculumProgress(studentId, termId);
    if (termId === undefined || asked.assessed || asked.terms.length === 0) return { ...asked, fallback: false };
    return { ...await studentCurriculumProgress(studentId), fallback: true };
  } });
  const result = progress.data;
  const data = result?.progress ?? undefined;
  const termOptions = [...(result?.terms ?? [])].reverse().map((term) => ({ value: term.academic_term_id, label: termName(term) }));
  const evaluated = data && data.program_status === "OK" && data.status !== "NO_DATA";
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      {progress.isPending && <Typography.Text>Đang tải…</Typography.Text>}
      {progress.isError && <LoadError error={progress.error} onRetry={() => void progress.refetch()} />}
      {result && <div className="catalog-toolbar">
        {heading && data ? <Typography.Title level={4} style={{ margin: 0 }}>{data.student_id} · {data.name || "Chưa có họ tên"}</Typography.Title> : <span />}
        {termOptions.length > 0 && <Select className="catalog-filter" aria-label="Học kỳ kiểm tra" prefix="Học kỳ" value={data?.academic_term_id} options={termOptions} onChange={onTermChange} />}
      </div>}
      {result && result.terms.length === 0 && <Alert type="info" showIcon title="Sinh viên chưa có kết quả kiểm tra hoàn thành khung." description="Kết quả có sau khi chạy kiểm tra trên một học kỳ đã chốt điểm (trang Kiểm tra hoàn thành khung CTĐT)." />}
      {result?.fallback && data && <Alert type="info" showIcon title={`Học kỳ đang chọn chưa có kết quả kiểm tra, nên đang hiện kết quả gần nhất: ${data.term_code} ${data.year_study}.`} />}
      {data && <>
        <Typography.Text type="secondary">
          Lớp {data.class_code || "—"} · CTĐT {data.study_program_code || "—"}
          {data.framework_name && ` · Khung: ${data.framework_name}`}{data.scope && ` · Đối chiếu: ${scopeLabel[data.scope]}`}{data.track && ` (${trackLabel[data.track] ?? data.track})`}
          {` · Học kỳ ${data.year_study} / ${data.term_code}`}{data.evaluation_semester !== null && ` (kỳ thứ ${data.evaluation_semester} của CTĐT)`}
          {result?.updated_at && ` · Kiểm tra lúc ${new Date(result.updated_at).toLocaleString("vi-VN")}`}
          {" "}<InfoHint text={["Học phần sinh viên đã học được ghép với học phần trong khung, theo bảng ghép đã duyệt.", "Cột “Kỳ trong CTĐT” lấy theo chương trình đào tạo áp dụng.", "Dữ liệu lấy từ bảng điểm nên có thể thiếu môn đã hủy.", "Kết quả chỉ để tư vấn, không phải xét tốt nghiệp."]} />
        </Typography.Text>
        <div className="framework-summary">
          <div className="framework-summary-card"><Statistic title="Trạng thái" valueRender={() => <Tag color={curriculumStatus[data.status]?.color}>{statusLabel(data)}</Tag>} /></div>
          <div className="framework-summary-card"><Statistic title="TC tính vào khung / tốt nghiệp" valueRender={() => <CreditProgress counted={data.counted_credits} graduation={data.graduation_credits} />} /></div>
          {data.in_progress_credits > 0 && <div className="framework-summary-card"><Statistic title="TC đang học" value={data.in_progress_credits} /></div>}
        </div>
        {programStatus[data.program_status] && <Alert type="info" showIcon title={`${programStatus[data.program_status]} (${data.study_program_code || "không có mã CTĐT"}); chưa đối chiếu được với khung.`} />}
        {data.status === "NO_DATA" && <Alert type="info" showIcon title="Sinh viên chưa có dữ liệu đăng ký đến học kỳ này. Điều này không có nghĩa là sinh viên chưa học." />}
        {data.issues.length > 0 && <Alert type="warning" showIcon title="Vấn đề dữ liệu (không phải lỗi của sinh viên)" description={<ul>{data.issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>} />}
        {data.scope === "COMMON" && <div><InfoHint text={["Sinh viên đang học chương trình chung nên mới đối chiếu được phần chung của khung.", "Khi sinh viên đã có chuyên ngành, hãy chạy lại kiểm tra để đối chiếu thêm phần chuyên ngành."]}>Chỉ đối chiếu phần chung</InfoHint></div>}
        {evaluated && <>
          <KnowledgeBlocks data={data} />
          <OutsideTable title="Học phần ngoài CTĐT áp dụng" rows={data.outside_program} note={["Các môn này không có trong chương trình đào tạo của sinh viên nên không được cộng tín chỉ vào khung.", "Nếu được công nhận, cần bổ sung vào chương trình hoặc ghép (ánh xạ) với khung."]} />
          <OutsideTable title="Học phần chuyên ngành chưa tính vào khung" rows={data.outside_track} note={data.scope === "COMMON"
            ? ["Đây là môn chuyên ngành sinh viên đã học trước khi chọn chuyên ngành.", "Không phải lỗi: môn sẽ được tính khi sinh viên có chuyên ngành và chạy lại kiểm tra."]
            : ["Môn này thuộc chuyên ngành khác nên không cộng vào khung của sinh viên.", "Đây không phải lỗi."]} />
        </>}
      </>}
      {result && result.terms.length > 0 && <>
        <Typography.Title level={5} style={{ margin: 0 }}>Lịch sử theo học kỳ</Typography.Title>
        <TermHistory terms={result.terms} selected={data?.academic_term_id} onSelect={onTermChange} />
      </>}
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
            <DetailNav back={{ to: `/doi-chieu-tien-do${from}`, label: "Danh sách kiểm tra" }} profile={studentProfilePath(studentId, "tien-do", termId)} />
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
