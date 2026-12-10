import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Select, Space, Statistic, Tag, Typography } from "antd";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useCan } from "../auth/session";
import { studentProfilePath } from "../students/studentNavigation";
import AuditHistoryModal from "../../shared/ui/AuditHistoryModal";
import { conductScoreHistory, studentConductScores, type ConductScore } from "./api";
import { conductValue, labels, scoreKeys } from "./ConductScoresPage";

const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const termLabel = (score: ConductScore) => `${score.year_study} / ${score.term_id}`;

function TermPanel({ score }: { score: ConductScore }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const canReadLog = useCan("accounts.manage");
  const source = score.source_data;
  return <Space orientation="vertical" size="middle" className="w-full">
    <Typography.Text>{termLabel(score)} · Lớp nguồn {score.class_code}</Typography.Text>
    <div className="framework-summary">
      {scoreKeys.map((key) => <div className="framework-summary-card" key={key}><Statistic title={labels[key]} value={conductValue(source[key])} /></div>)}
    </div>
    <div className="catalog-toolbar">
      <Typography.Title level={5} style={{ margin: 0 }}>Dữ liệu nguồn</Typography.Title>
      {canReadLog && <Button size="small" onClick={() => setHistoryOpen(true)}>Lịch sử</Button>}
    </div>
    <Descriptions column={1} size="small" bordered items={[
      { key: "source-name", label: "Họ tên nguồn", children: [source.LastName, source.FirstName].join(" ").trim().replace(/\s+/g, " ") },
      ...Object.entries(source).map(([key, value]) => ({ key, label: labels[key] ?? key, children: <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{value === null ? "null" : value === "" ? "(rỗng)" : String(value)}</span> })),
      { key: "created", label: "Nhập lần đầu", children: formatTime(score.created_at) },
      { key: "updated", label: "Lần nhập thay đổi gần nhất", children: formatTime(score.updated_at) },
      ...(canReadLog ? [{ key: "admin", label: "Admin nhập gần nhất", children: score.imported_by }] : []),
    ]} />
    <Typography.Text type="secondary">Điểm theo nguồn S9, hệ thống không tính lại. Điểm thiếu khác 0; mã trạng thái nguồn chưa được diễn giải.</Typography.Text>
    {historyOpen && <AuditHistoryModal queryKey={["conduct-scores", "history", score.id]} load={(page) => conductScoreHistory(score.id, page)} title={`${termLabel(score)} · ${score.student_id}`} onClose={() => setHistoryOpen(false)} />}
  </Space>;
}

export default function ConductScoreDetailPage() {
  const { studentId = "", termId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "";
  const scores = useQuery({
    queryKey: ["conduct-scores", "student", studentId],
    queryFn: () => studentConductScores(studentId),
  });
  const terms = [...scores.data?.items ?? []].sort((a, b) => termLabel(a).localeCompare(termLabel(b)));
  const selected = terms.find((term) => term.academic_term_id === Number(termId)) ?? terms[0];
  const termPath = (id: number) => `/ren-luyen/${encodeURIComponent(studentId)}/${id}`;
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Điểm rèn luyện của sinh viên {studentId}</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <Space wrap>
              <Link to={`/ren-luyen${from}`}>← Danh sách điểm rèn luyện</Link>
              <Link to={studentProfilePath(studentId, "ren-luyen")}>Hồ sơ 360</Link>
            </Space>
            {scores.isPending && <Typography.Text>Đang tải điểm rèn luyện…</Typography.Text>}
            {scores.isError && <Alert type="error" showIcon title={scores.error.message} action={<Button onClick={() => void scores.refetch()}>Thử lại</Button>} />}
            {scores.data && <>
              <Typography.Title level={4} style={{ margin: 0 }}>{studentId}{terms[0] ? ` · ${terms[0].name || "Chưa có họ tên"}` : ""}</Typography.Title>
              {terms.length === 0
                ? <Alert type="info" showIcon title="Sinh viên chưa có điểm rèn luyện. Nhập file S9 của lớp tại trang Điểm rèn luyện." />
                : <div className="registration-detail">
                    <nav className="registration-terms" aria-label="Các học kỳ">
                      {terms.map((term) => <Link
                        key={term.academic_term_id}
                        className={`registration-term${term === selected ? " registration-term-active" : ""}`}
                        aria-current={term === selected ? "page" : undefined}
                        to={termPath(term.academic_term_id)}
                        state={{ from }}
                        replace
                      >
                        <span>{termLabel(term)}</span>
                        <span className="registration-term-meta">{term.source_data.LastScore === null ? <Tag>Chưa có điểm chính thức</Tag> : `Chính thức ${term.source_data.LastScore}`}</span>
                      </Link>)}
                    </nav>
                    <Select
                      className="registration-term-select"
                      aria-label="Chọn học kỳ"
                      value={selected?.academic_term_id}
                      options={terms.map((term) => ({ value: term.academic_term_id, label: termLabel(term) }))}
                      onChange={(value) => void navigate(termPath(value), { replace: true, state: { from } })}
                    />
                    <div className="registration-term-panel">
                      {selected && <TermPanel key={selected.academic_term_id} score={selected} />}
                    </div>
                  </div>}
            </>}
          </Space>
        </Card>
      </Space>
    </div>
  );
}
