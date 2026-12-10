import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Select, Space, Statistic, Switch, Table, Tag, Typography } from "antd";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useCan } from "../auth/session";
import { studentProfilePath } from "../students/studentNavigation";
import AuditHistoryModal from "../../shared/ui/AuditHistoryModal";
import { courseRegistrationHistory, registrationComparison, studentRegistrationTerms, type ComparedRegistration, type NotPassedCourse } from "./api";
import { centerColumn, numberColumn } from "../../shared/ui/columns";
import DetailNav, { useBack } from "../../shared/ui/DetailNav";

const planStatus: Record<string, { label: string; color?: string }> = {
  IN_PLAN: { label: "Trong kế hoạch", color: "green" },
  OUT_OF_PLAN: { label: "Ngoài kế hoạch", color: "orange" },
  ACTIVITY: { label: "Hoạt động SHCD" },
};
const groupStatus: Record<string, { label: string; color?: string }> = {
  MET: { label: "Đủ TC đăng ký", color: "green" },
  SHORT: { label: "Chưa đủ trong kỳ", color: "orange" },
  UNKNOWN: { label: "Chưa xác định" },
};
const unavailable: Record<string, string> = {
  NO_PROGRAM: "CTĐT của sinh viên chưa khớp CTĐT áp dụng đã công bố nên chưa đối chiếu được.",
  NO_PLAN: "Học kỳ này không có kế hoạch đã công bố nên không đối chiếu với kế hoạch. Lượt học lại vẫn được nhận biết từ các kỳ trước.",
};
export const resultStatus: Record<string, { label: string; color?: string }> = {
  PASSED: { label: "Đạt", color: "green" },
  FAILED: { label: "Rớt", color: "red" },
  ABSENT: { label: "Vắng thi", color: "red" },
  NO_RESULT: { label: "Không có kết quả", color: "orange" },
  PENDING: { label: "Chưa có điểm", color: "blue" },
  UNRECORDED: { label: "Cần nhập lại" },
};
const attemptKind: Record<string, string> = { RETAKE: "Học lại", IMPROVEMENT: "Học cải thiện" };
const planRule: Record<string, { label: string; color?: string }> = {
  MANDATORY: { label: "Bắt buộc", color: "red" },
  GROUP_CHOICE: { label: "Tự chọn" },
};

function NotPassedCourses({ courses }: { courses: NotPassedCourse[] }) {
  return <>
    <Typography.Title level={5} style={{ margin: 0 }}>Học phần chưa đạt ({courses.length})</Typography.Title>
    <div className="catalog-table-scroll"><Table
      size="small"
      rowKey="course_code"
      dataSource={courses}
      pagination={false}
      scroll={{ x: 600 }}
      columns={[
        { title: "Mã", dataIndex: "course_code" },
        { title: "Học phần", dataIndex: "course_name" },
        { ...numberColumn, title: "TC", dataIndex: "credits" },
        { ...centerColumn, title: "Theo kế hoạch", dataIndex: "plan_rule", render: (value: string) => planRule[value] ? <Tag color={planRule[value].color}>{planRule[value].label}</Tag> : "Chưa xác định" },
        { title: "Các lượt", key: "attempts", render: (_, course) => course.attempts.map((attempt) => `${attempt.year_study}/${attempt.term_code}: ${resultStatus[attempt.result_status]?.label ?? attempt.result_status}`).join(" → ") },
        { ...centerColumn, title: "Tình trạng", dataIndex: "retaking", render: (value: boolean) => value ? <Tag color="blue">Đang học lại</Tag> : <Tag>Chưa đạt</Tag> },
      ]}
    /></div>
    <Typography.Text type="secondary">Tự chọn chưa đạt chưa hẳn là còn nợ, vì có thể đủ tín chỉ nhóm bằng môn khác.</Typography.Text>
  </>;
}

function TermPanel({ studentId, termId }: { studentId: string; termId: number }) {
  const [civic, setCivic] = useState(false);
  const [historySelection, setHistorySelection] = useState<ComparedRegistration | null>(null);
  const canReadLog = useCan("accounts.manage");
  const comparison = useQuery({
    queryKey: ["course-registrations", "comparison", studentId, termId],
    queryFn: () => registrationComparison(studentId, termId),
  });
  const data = comparison.data;
  if (comparison.isPending) return <Typography.Text>Đang tải học kỳ…</Typography.Text>;
  if (comparison.isError) return <Alert type="error" showIcon title={comparison.error.message} action={<Button onClick={() => void comparison.refetch()}>Thử lại</Button>} />;
  if (!data) return null;
  const compared = data.status === "OK";
  const civicCount = data.items.filter((row) => row.is_civic_activity).length;
  const metrics: [string, number | string][] = [
    ["TC đăng ký tích lũy", data.credits.accumulating],
    ["TC đăng ký không tích lũy", data.credits.non_accumulating],
    ["Môn bắt buộc chưa đăng ký", compared ? data.missing_mandatory.length : "—"],
    ["Môn ngoài kế hoạch", compared ? data.items.filter((row) => row.plan_status === "OUT_OF_PLAN").length : "—"],
  ];
  return <Space orientation="vertical" size="middle" className="w-full">
    <Typography.Text>{data.term ? `${data.term.year_study} / ${data.term.term_code}` : ""} · Kế hoạch: {data.plan_code || "Chưa xác định"}</Typography.Text>
    <div className="framework-summary">
      {metrics.map(([title, value]) => <div className="framework-summary-card" key={title}><Statistic title={title} value={value} /></div>)}
    </div>
    {unavailable[data.status] && <Alert type="info" showIcon title={unavailable[data.status]} />}
    {data.missing_mandatory.length > 0 && <Alert type="warning" showIcon title="Môn bắt buộc chưa đăng ký trong kỳ" description={<ul>{data.missing_mandatory.map((course) => <li key={course.course_code}>
      {course.course_code} — {course.course_name} ({course.credits} TC){course.registered_in.length > 0 && ` · Đã đăng ký ở ${course.registered_in.join(", ")}`}
    </li>)}</ul>} />}
    {compared && data.groups.length > 0 && <>
      <Typography.Title level={5}>Nhóm tự chọn</Typography.Title>
      <div className="catalog-table-scroll"><Table
        size="small"
        rowKey="code"
        dataSource={data.groups}
        pagination={false}
        scroll={{ x: true }}
        columns={[
          { title: "Nhóm", key: "group", render: (_, group) => group.name || group.code },
          { ...numberColumn, title: "TC tối thiểu", dataIndex: "minimum_credits", render: (value: number | null) => value ?? "Chưa xác định" },
          { ...numberColumn, title: "TC đã đăng ký", dataIndex: "registered_credits" },
          { ...centerColumn, title: "Trạng thái", dataIndex: "status", render: (value: string) => <Tag color={groupStatus[value]?.color}>{groupStatus[value]?.label ?? value}</Tag> },
        ]}
      /></div>
      {data.groups.some((group) => group.status === "SHORT") && <Typography.Text type="secondary">“Chưa đủ trong kỳ” chỉ xét riêng kỳ này; sinh viên có thể đã học bù ở kỳ khác.</Typography.Text>}
    </>}
    <div className="catalog-toolbar">
      <Typography.Title level={5} style={{ margin: 0 }}>Học phần đã đăng ký</Typography.Title>
      {civicCount > 0 && <Space>
        <Switch aria-label="Hiện sinh hoạt công dân" size="small" checked={civic} onChange={setCivic} />
        <Typography.Text>Hiện SHCD ({civicCount})</Typography.Text>
      </Space>}
    </div>
    <div className="catalog-table-scroll"><Table
      size="small"
      rowKey="id"
      dataSource={data.items.filter((row) => civic || !row.is_civic_activity)}
      pagination={false}
      scroll={{ x: 600 }}
      locale={{ emptyText: "Kỳ này chỉ có hoạt động SHCD." }}
      columns={[
        { title: "Mã", dataIndex: "course_code" },
        { title: "Học phần", key: "course", render: (_, row) => <>{row.course_name}<br /><Typography.Text type="secondary">Nhóm {row.schedule_study_unit_id}</Typography.Text></> },
        { ...numberColumn, title: "TC", key: "credits", render: (_, row) => row.credits_differ ? <Typography.Text type="warning">{row.credits} (kế hoạch {row.plan_credits})</Typography.Text> : row.credits },
        { ...centerColumn, title: "Tích lũy", key: "accumulating", render: (_, row) => row.is_non_accumulating ? "Không" : "Có" },
        { ...centerColumn, title: "Kết quả", key: "result", render: (_, row) => row.is_civic_activity ? "Không áp dụng" : <>
          <Tag color={resultStatus[row.result_status]?.color}>{resultStatus[row.result_status]?.label ?? row.result_status}</Tag>
          {row.attempt_total > 1 && <><br /><Typography.Text type="secondary">Lượt {row.attempt}/{row.attempt_total}</Typography.Text></>}
        </> },
        { ...centerColumn, title: "Đối chiếu", key: "plan", render: (_, row) => row.plan_status === "REPEAT"
          ? <Tag color="blue">{attemptKind[row.attempt_kind]}</Tag>
          : planStatus[row.plan_status] ? <Tag color={planStatus[row.plan_status].color}>{planStatus[row.plan_status].label}</Tag> : "Chưa xác định" },
        ...(canReadLog ? [{ ...centerColumn, title: "Thao tác", key: "actions", render: (_: unknown, row: ComparedRegistration) => <Button size="small" onClick={() => setHistorySelection(row)}>Lịch sử</Button> }] : []),
      ]}
    /></div>
    <Typography.Text type="secondary">Kết quả chỉ để tra cứu trong kỳ đang xem, không phải đánh giá tiến độ hay điều kiện tốt nghiệp. Danh sách lấy từ bảng điểm nên có thể không gồm môn đã hủy đăng ký.</Typography.Text>
    {historySelection && <AuditHistoryModal key={historySelection.id} queryKey={["course-registrations", "history", historySelection.id]} load={(page) => courseRegistrationHistory(historySelection.id, page)} title={`${studentId} · ${historySelection.course_code}`} onClose={() => setHistorySelection(null)} />}
  </Space>;
}

export default function CourseRegistrationDetailPage() {
  const { studentId = "", termId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "";
  const back = useBack({ to: `/dang-ky-hoc-phan${from}`, label: "Danh sách đăng ký" });
  const student = useQuery({
    queryKey: ["course-registrations", "terms", studentId],
    queryFn: () => studentRegistrationTerms(studentId),
  });
  const terms = student.data?.terms ?? [];
  const selected = termId ? Number(termId) : terms[0]?.academic_term_id;
  const termPath = (id: number) => `/dang-ky-hoc-phan/${encodeURIComponent(studentId)}/${id}`;
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Đăng ký học phần của sinh viên {studentId}</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <DetailNav back={back} profile={studentProfilePath(studentId, "dang-ky")} />
            {student.isPending && <Typography.Text>Đang tải sinh viên…</Typography.Text>}
            {student.isError && <Alert type="error" showIcon title={student.error.message} action={<Button onClick={() => void student.refetch()}>Thử lại</Button>} />}
            {student.data && <>
              <Typography.Title level={4} style={{ margin: 0 }}>{student.data.student_id} · {student.data.name || "Chưa có họ tên"}</Typography.Title>
              <Typography.Text type="secondary">Lớp hiện tại: {student.data.class_code || "—"} · CTĐT trong hồ sơ: {student.data.program_code || "—"}</Typography.Text>
              {student.data.unrecorded_results > 0 && <Alert type="warning" showIcon title={`${student.data.unrecorded_results} dòng được nhập trước khi hệ thống lưu kết quả. Hãy nhập lại file của sinh viên này để xem kết quả và học phần chưa đạt.`} />}
              {student.data.not_passed.length > 0 && <NotPassedCourses courses={student.data.not_passed} />}
              {terms.length === 0
                ? <Alert type="info" showIcon title="Sinh viên chưa có dữ liệu đăng ký. Điều này không có nghĩa là sinh viên chưa đăng ký học phần." />
                : <div className="registration-detail">
                    <nav className="registration-terms" aria-label="Các học kỳ đã đăng ký">
                      {terms.map((term) => <Link
                        key={term.academic_term_id}
                        className={`registration-term${term.academic_term_id === selected ? " registration-term-active" : ""}`}
                        aria-current={term.academic_term_id === selected ? "page" : undefined}
                        to={termPath(term.academic_term_id)}
                        state={location.state}
                        replace
                      >
                        <span>{term.year_study} / {term.term_code}</span>
                        <span className="registration-term-meta">
                          {term.accumulating_credits + term.non_accumulating_credits} TC
                          {term.comparison.review_count > 0 && <Tag color="orange">{term.comparison.review_count} mục cần xem</Tag>}
                        </span>
                      </Link>)}
                    </nav>
                    <Select
                      className="registration-term-select"
                      aria-label="Chọn học kỳ"
                      value={selected}
                      options={terms.map((term) => ({ value: term.academic_term_id, label: `${term.year_study} / ${term.term_code}` }))}
                      onChange={(value) => void navigate(termPath(value), { replace: true, state: location.state })}
                    />
                    <div className="registration-term-panel">
                      {selected !== undefined && <TermPanel key={selected} studentId={studentId} termId={selected} />}
                    </div>
                  </div>}
            </>}
          </Space>
        </Card>
      </Space>
    </div>
  );
}
