import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Select, Space, Statistic, Tag, Typography } from "antd";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useCan } from "../auth/session";
import { studentProfilePath } from "../students/studentNavigation";
import AuditHistoryModal from "../../shared/ui/AuditHistoryModal";
import { conductScoreHistory, studentConductScores, type ConductScore } from "./api";
import { DetailList } from "../../shared/ui/DetailList";
import { conductValue, labels, scoreKeys } from "./ConductScoresPage";
import DetailNav from "../../shared/ui/DetailNav";
import InfoHint from "../../shared/ui/InfoHint";
import LoadError from "../../shared/ui/LoadError";

const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const termLabel = (score: ConductScore) => `${score.year_study} / ${score.term_id}`;

function TermPanel({ score }: { score: ConductScore }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const canReadLog = useCan("accounts.manage");
  return <Space orientation="vertical" size="middle" className="w-full">
    <Space size={4}><Typography.Text>{termLabel(score)} · Lớp {score.class_code}</Typography.Text><InfoHint text={["Điểm do trường cung cấp, hệ thống không tính lại.", "Chưa có điểm không có nghĩa là được 0 điểm."]} /></Space>
    <div className="framework-summary">
      {scoreKeys.map((key) => <div className="framework-summary-card" key={key}><Statistic title={labels[key]} value={conductValue(score.source_data[key])} /></div>)}
    </div>
    {canReadLog && <>
      <div className="catalog-toolbar"><Button size="small" onClick={() => setHistoryOpen(true)}>Lịch sử</Button></div>
      <DetailList rows={[
        ["Nhập lần đầu", formatTime(score.created_at)],
        ["Lần nhập thay đổi gần nhất", formatTime(score.updated_at)],
        ["Admin nhập gần nhất", score.imported_by],
      ]} />
    </>}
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
            <DetailNav back={{ to: `/ren-luyen${from}`, label: "Danh sách điểm rèn luyện" }} profile={studentProfilePath(studentId, "ren-luyen")} />
            {scores.isPending && <Typography.Text>Đang tải điểm rèn luyện…</Typography.Text>}
            {scores.isError && <LoadError error={scores.error} onRetry={() => void scores.refetch()} />}
            {scores.data && <>
              <Typography.Title level={4} style={{ margin: 0 }}>{studentId}{terms[0] ? ` · ${terms[0].name || "Chưa có họ tên"}` : ""}</Typography.Title>
              {terms.length === 0
                ? <Alert type="info" showIcon title="Sinh viên chưa có điểm rèn luyện. Nhập file điểm rèn luyện của lớp tại trang Điểm rèn luyện." />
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
