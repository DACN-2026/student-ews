import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Card, Select, Space, Statistic, Switch, Table, Tag, Typography } from "antd";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { resultStatus } from "../registrations/CourseRegistrationDetailPage";
import { amount, attemptTerm, gpa, studentCourseScores, type CourseRecognition, type CourseScore, type StudentScoreTerm } from "./api";
import { studentProfilePath } from "../students/studentNavigation";
import { centerColumn, numberColumn } from "../../shared/ui/columns";
import DetailNav from "../../shared/ui/DetailNav";
import InfoHint from "../../shared/ui/InfoHint";
import LoadError from "../../shared/ui/LoadError";

const score = (value: number | null) => value === null ? "—" : value.toFixed(1);

function TermPanel({ term }: { term: StudentScoreTerm }) {
  const [civic, setCivic] = useState(false);
  const summary = term.result;
  const civicCount = term.courses.filter((row) => row.is_civic_activity).length;
  const metrics: [string, string][] = summary ? [
    ["TB học kỳ (4 / 10)", `${gpa(summary.term_gpa_4)} / ${gpa(summary.term_gpa_10)}`],
    ["TC đạt trong kỳ", amount(summary.term_passed_credits)],
    ["TB tích lũy (4 / 10)", `${gpa(summary.cumulative_gpa_4)} / ${gpa(summary.cumulative_gpa_10)}`],
    ["TC tích lũy đạt / đã học", `${amount(summary.cumulative_passed_credits)} / ${amount(summary.cumulative_studied_credits)}`],
    ["Xếp loại", summary.classification || "—"],
  ] : [];
  return <Space orientation="vertical" size="middle" className="w-full">
    <Typography.Text>{term.year_study} / {term.term_code}</Typography.Text>
    {!term.scores_finalized && <Alert type="warning" showIcon title="Kỳ chưa chốt điểm: số liệu dưới đây là số trường đang có, có thể là số tạm (ví dụ TB 0) và chưa được dùng cho thống kê hay cảnh báo." />}
    {summary
      ? <div className="framework-summary">
          {metrics.map(([title, value]) => <div className="framework-summary-card" key={title}><Statistic title={title} value={value} /></div>)}
        </div>
      : <Alert type="info" showIcon title="Chưa nhập điểm của kỳ này. Nhập file bảng điểm của sinh viên tại trang Điểm học phần." />}
    <div className="catalog-toolbar">
      <Typography.Title level={5} style={{ margin: 0 }}>Điểm học phần <InfoHint text={["Điểm do trường cung cấp, hệ thống không tính lại.", "Trung bình học kỳ tính cả môn rớt, vắng thi và không có điểm.", "Trung bình tích lũy chỉ lấy lần học tốt nhất của môn đã đạt.", "Xếp loại dựa vào trung bình tích lũy.", "Vắng thi (VT) không phải là 0 điểm."]} /></Typography.Title>
      {civicCount > 0 && <Space>
        <Switch aria-label="Hiện sinh hoạt công dân" size="small" checked={civic} onChange={setCivic} />
        <Typography.Text>Hiện SHCD ({civicCount})</Typography.Text>
      </Space>}
    </div>
    <div className="catalog-table-scroll"><Table<CourseScore>
      size="small"
      rowKey="id"
      dataSource={term.courses.filter((row) => civic || !row.is_civic_activity)}
      pagination={false}
      scroll={{ x: 600 }}
      columns={[
        { title: "Mã", dataIndex: "course_code" },
        { title: "Học phần", dataIndex: "course_name" },
        { ...numberColumn, title: "TC", dataIndex: "credits" },
        { ...centerColumn, title: "Tích lũy", key: "accumulating", render: (_, row) => row.is_non_accumulating ? "Không" : "Có" },
        { ...numberColumn, title: "Hệ 10", dataIndex: "score_10", render: score },
        { ...numberColumn, title: "Hệ 4", dataIndex: "score_4", render: score },
        { ...centerColumn, title: "Chữ", dataIndex: "letter_grade", render: (value: string) => value || "—" },
        { ...centerColumn, title: "Kết quả", key: "result", render: (_, row) => row.is_civic_activity ? "Không áp dụng" : !row.score_imported ? <Tag>Chưa nhập điểm</Tag> : <>
          <Tag color={resultStatus[row.result_status]?.color}>{resultStatus[row.result_status]?.label ?? row.result_status}</Tag>
          {row.attempt_total > 1 && <><br /><Typography.Text type="secondary">Lượt {row.attempt}/{row.attempt_total}</Typography.Text></>}
        </> },
      ]}
    /></div>
  </Space>;
}

// Recognitions are passed outside any study unit; transfers and exemptions have no term (SPEC 08 §3.4).
function Recognitions({ rows }: { rows: CourseRecognition[] }) {
  return <Space orientation="vertical" size="small" className="w-full">
    <Typography.Title level={5} style={{ margin: 0 }}>Miễn / chuyển điểm <InfoHint text={["Đây là học phần trường công nhận đạt mà không cần học lớp; môn được miễn (M) không có điểm.", "Nếu học kỳ sau sinh viên vẫn học môn đó, lần học ấy vẫn được giữ và hiển thị là lượt tiếp theo."]} /></Typography.Title>
    <div className="catalog-table-scroll"><Table<CourseRecognition>
      size="small"
      rowKey="id"
      dataSource={rows}
      pagination={false}
      scroll={{ x: 600 }}
      columns={[
        { title: "Loại", key: "kind", render: (_, row) => <Tag>{attemptTerm({ ...row, recognition_kind: row.kind })}</Tag> },
        { title: "Mã", dataIndex: "course_code" },
        { title: "Học phần", dataIndex: "course_name" },
        { ...numberColumn, title: "TC", dataIndex: "credits" },
        { ...centerColumn, title: "Tích lũy", key: "accumulating", render: (_, row) => row.is_non_accumulating ? "Không" : "Có" },
        { ...numberColumn, title: "Hệ 10", dataIndex: "score_10", render: score },
        { ...numberColumn, title: "Hệ 4", dataIndex: "score_4", render: score },
        { ...centerColumn, title: "Chữ", dataIndex: "letter_grade" },
      ]}
    /></div>
  </Space>;
}

// StudentCourseScoreTerms lists the terms of one student with the selected term's scores; it serves
// both the score detail page and the 360 profile tab (SPEC 21 §3.2).
export function StudentCourseScoreTerms({ studentId, termId, termLink, onTermSelect }: {
  studentId: string;
  termId?: number;
  termLink: (id: number) => { to: string; state?: unknown };
  onTermSelect: (id: number) => void;
}) {
  const student = useQuery({
    queryKey: ["course-scores", "student", studentId],
    queryFn: () => studentCourseScores(studentId),
  });
  // A term is listed when the student took a course in it: civic activities alone carry no score.
  const terms = (student.data?.terms ?? []).filter((term) => term.courses.some((course) => !course.is_civic_activity));
  const selected = terms.find((term) => term.academic_term_id === termId) ?? terms[0];
  if (student.isPending) return <Typography.Text>Đang tải điểm…</Typography.Text>;
  if (student.isError) return <LoadError error={student.error} onRetry={() => void student.refetch()} />;
  const recognitions = student.data?.recognitions ?? [];
  if (terms.length === 0) return <Space orientation="vertical" size="middle" className="w-full">
    <Alert type="info" showIcon title={student.data.terms.length === 0
      ? "Sinh viên chưa có dữ liệu đăng ký học phần. Nhập file bảng điểm ở trang Đăng ký học phần trước, rồi nhập điểm."
      : "Sinh viên chưa có học kỳ nào có học phần, ngoài sinh hoạt công dân."} />
    {recognitions.length > 0 && <Recognitions rows={recognitions} />}
  </Space>;
  return <Space orientation="vertical" size="large" className="w-full">
    {recognitions.length > 0 && <Recognitions rows={recognitions} />}
    <div className="registration-detail">
      <nav className="registration-terms" aria-label="Các học kỳ">
        {terms.map((term) => <Link
          key={term.academic_term_id}
          className={`registration-term${term === selected ? " registration-term-active" : ""}`}
          aria-current={term === selected ? "page" : undefined}
          to={termLink(term.academic_term_id).to}
          state={termLink(term.academic_term_id).state}
          replace
        >
          <span>{term.year_study} / {term.term_code}</span>
          <span className="registration-term-meta">{!term.scores_finalized ? <Tag color="orange">Chưa chốt điểm</Tag> : term.result ? `TB ${gpa(term.result.term_gpa_4)}` : <Tag>Chưa nhập điểm</Tag>}</span>
        </Link>)}
      </nav>
      <Select
        className="registration-term-select"
        aria-label="Chọn học kỳ"
        value={selected?.academic_term_id}
        options={terms.map((term) => ({ value: term.academic_term_id, label: `${term.year_study} / ${term.term_code}` }))}
        onChange={onTermSelect}
      />
      <div className="registration-term-panel">
        {selected && <TermPanel key={selected.academic_term_id} term={selected} />}
      </div>
    </div>
  </Space>;
}

export default function CourseScoreDetailPage() {
  const { studentId = "", termId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "";
  const student = useQuery({
    queryKey: ["course-scores", "student", studentId],
    queryFn: () => studentCourseScores(studentId),
  });
  const termPath = (id: number) => `/diem-so/${encodeURIComponent(studentId)}/${id}`;
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Điểm học phần của sinh viên {studentId}</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <DetailNav back={{ to: `/diem-so${from}`, label: "Danh sách điểm" }} profile={studentProfilePath(studentId, "diem")} />
            {student.data && <>
              <Typography.Title level={4} style={{ margin: 0 }}>{student.data.student_id} · {student.data.name || "Chưa có họ tên"}</Typography.Title>
              <Typography.Text type="secondary">Lớp hiện tại: {student.data.class_code || "—"} · CTĐT trong hồ sơ: {student.data.program_code || "—"}</Typography.Text>
            </>}
            <StudentCourseScoreTerms
              studentId={studentId}
              termId={Number(termId)}
              termLink={(id) => ({ to: termPath(id), state: { from } })}
              onTermSelect={(id) => void navigate(termPath(id), { replace: true, state: { from } })}
            />
          </Space>
        </Card>
      </Space>
    </div>
  );
}
