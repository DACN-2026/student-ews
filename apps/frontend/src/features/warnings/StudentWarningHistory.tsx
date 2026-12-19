import { useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Collapse, Space, Switch, Table, Tag, Typography } from "antd";
import { Tile } from "../students/StudentDashboard";
import { termLabel } from "../dashboard/TrendChart";
import { atRiskLevel, criterionNames, levels, scoreHelp, scorePercent, studentWarningHistory, termName, type HistoryTerm, type WarningResult } from "./api";
import LevelTag, { ActionTag, CriterionTags } from "./LevelTag";
import ReviewTag from "./ReviewTag";
import ReviewModal from "./ReviewModal";
import ConductScore from "./ConductScore";
import ActivityCount from "./ActivityCount";
import ScoreTrend, { ScoreLegend } from "./ScoreTrend";
import ThresholdTrend from "./ThresholdTrend";
import { centerColumn, wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const summer = "HK03";
const tones: Record<string, { label: string; color: string }> = {
  WORSE: { label: "Xấu đi", color: "red" }, WATCH: { label: "Cần theo dõi", color: "orange" }, BETTER: { label: "Tốt lên", color: "green" },
};
const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const evidenceOf = (term: HistoryTerm, type: string) => term.evidence.find((e) => e.criterion_type === type);

// The change of score between the last two scored terms in percentage points, with their levels.
function scoreChange(terms: HistoryTerm[]) {
  const scored = terms.filter((term) => term.score !== null && term.level !== null);
  if (scored.length < 2) return { value: "—", caption: "Cần ít nhất 2 kỳ có mức rủi ro" };
  const [before, last] = scored.slice(-2);
  const delta = Math.round(((last.score as number) - (before.score as number)) * 100);
  const path = `${scorePercent(before.score)} (${levels[before.level as number].label}) → ${scorePercent(last.score)} (${levels[last.level as number].label})`;
  if (delta === 0) return { value: "Không đổi", caption: path };
  return { value: <span className={delta > 0 ? "dashboard-delta-worse" : "dashboard-delta-better"}>{delta > 0 ? `Tăng ${delta} điểm %` : `Giảm ${-delta} điểm %`}</span>, caption: path };
}

// Tab "Cảnh báo học tập" of the 360 profile: the stored warning results of every evaluated term,
// so the advisor sees how the student moves between levels and why (SPEC 21 §8).
export default function StudentWarningHistory({ studentId, studentName }: { studentId: string; studentName: string }) {
  const [showSummer, setShowSummer] = useState(false);
  const [picked, setReviewing] = useState<HistoryTerm>();
  // A note links here with ?review=<term>. Its own name: ?term= is the profile's chosen term and must not open anything.
  const [params, setParams] = useSearchParams();
  const history = useQuery({ queryKey: ["academic-warnings", "student-history", studentId], queryFn: () => studentWarningHistory(studentId) });
  if (history.isPending) return <Typography.Text>Đang tải kết quả cảnh báo…</Typography.Text>;
  if (history.isError) return <Alert type="error" showIcon title={history.error.message} action={<Button onClick={() => void history.refetch()}>Thử lại</Button>} />;
  const all = history.data.terms;
  if (all.length === 0) return <Alert type="info" showIcon title="Sinh viên chưa có kết quả đánh giá cảnh báo." description="Kết quả có sau khi cán bộ chạy đánh giá cho học kỳ ở trang Cảnh báo học tập." />;
  const hasSummer = all.some((term) => term.term_code === summer);
  const terms = showSummer ? all : all.filter((term) => term.term_code !== summer);
  // Early runs on terms not finalized miss the score criteria: listed, but left out of charts and summary.
  const charted = terms.filter((term) => term.scores_finalized);
  const early = all.filter((term) => !term.scores_finalized);
  const main = all.filter((term) => term.term_code !== summer && term.scores_finalized);
  const last = main.at(-1) ?? all.at(-1)!;
  const atRisk = main.filter((term) => (term.level ?? 0) >= atRiskLevel);
  const violated = main.filter((term) => term.level === 4).length;
  const official = main.filter((term) => term.has_official_warning);
  const change = scoreChange(main);
  const unscored = charted.some((term) => term.level !== null && term.score === null);
  const linked = all.find((term) => term.academic_term_id === Number(params.get("review")));
  const reviewing = picked ?? linked;
  const closeReview = () => {
    setReviewing(undefined);
    if (params.has("review")) setParams((next) => { next.delete("review"); return next; }, { replace: true });
  };
  const asResult = (term: HistoryTerm): WarningResult => ({ ...term, student_id: studentId, student_name: studentName });

  return <Space orientation="vertical" size="large" className="w-full">
    <div className="framework-summary dashboard-tiles">
      <Tile title="Mức rủi ro kỳ gần nhất" value={<Space size={8}>{scorePercent(last.score)}<LevelTag level={last.level} /></Space>} caption={termLabel(last)} />
      <Tile title="So với kỳ trước" value={change.value} caption={change.caption} />
      <Tile title="Số kỳ từ mức Nguy cơ" value={`${atRisk.length}/${main.length}`} caption={`${violated} kỳ mức Vi phạm`} />
      <Tile title="QĐ cảnh báo của Trường" value={official.length} caption={official.length ? `Gần nhất: ${termLabel(official.at(-1)!)}` : "Chưa có quyết định"} />
    </div>

    {early.length > 0 && <div><InfoHint text="Kỳ chưa chốt điểm khi chạy: không đăng ký học phần được đánh giá trên kỳ đó; TC nợ đọng đánh giá trên kỳ đó hoặc chép từ kỳ đã chốt; các tiêu chí theo điểm chưa đánh giá hoặc được chép từ kỳ đã chốt trước đó (xem cột Lấy từ trong căn cứ). Kỳ này có trong bảng chi tiết nhưng không vào biểu đồ và ô tóm tắt. Chạy lại đánh giá sau khi chốt điểm kỳ.">
      Đầu kỳ: {early.map(termLabel).join(", ")}
    </InfoHint></div>}

    <Card className="catalog-card" size="small" title="Nhận xét">
      {history.data.observations.length === 0
        ? <Typography.Text type="secondary">Không có nhận xét nào theo các quy tắc hiện có.</Typography.Text>
        : <ul className="warning-observations">
          {history.data.observations.map((o) => <li key={o.kind}>
            <Tag color={tones[o.tone]?.color}>{tones[o.tone]?.label ?? o.tone}</Tag>
            <Typography.Text>{o.text}</Typography.Text>
          </li>)}
        </ul>}
    </Card>

    <Card className="catalog-card" size="small" title={<Space size={4}>Mức rủi ro theo học kỳ<InfoHint label="Mức rủi ro là gì" text={scoreHelp} /></Space>}
      extra={hasSummer && <Space size={6}><Switch size="small" checked={showSummer} onChange={setShowSummer} aria-label="Hiện kỳ hè" /><Typography.Text>Hiện kỳ hè</Typography.Text></Space>}>
      <ScoreLegend official />
      {unscored && <Alert className="mb-2" type="info" showIcon title="Một số học kỳ được đánh giá trước khi có mức rủi ro; chạy lại đánh giá các kỳ đó để có chỉ số." />}
      <ScoreTrend title="Mức rủi ro theo học kỳ" markOfficial onSelect={setReviewing}
        points={charted.map((term) => ({ term, score: term.score, level: term.level, detail: term.at_risk_count ? `${term.at_risk_count} tiêu chí từ mức Nguy cơ` : undefined }))} />
    </Card>

    <Card className="catalog-card" size="small" title="Mức rủi ro theo tiêu chí">
      <div className="warning-score-grid">
        {Object.entries(criterionNames).map(([type, name]) => <figure key={type} className="warning-score-small">
          <figcaption>{name}</figcaption>
          <ScoreTrend title={`Mức rủi ro ${name} theo học kỳ`} compact onSelect={setReviewing}
            points={charted.map((term) => {
              const e = evidenceOf(term, type);
              return { term, score: e?.score ?? null, level: e?.level ?? null, detail: e?.detail };
            })} />
        </figure>)}
      </div>
    </Card>

    <Collapse ghost className="dashboard-table-toggle" items={[{ key: "values", label: "Giá trị thực tế so với ngưỡng quy chế", children:
      <div className="report-grid">
        <Card className="catalog-card" size="small" title="TB học kỳ so với ngưỡng">
          <ThresholdTrend title="TB học kỳ so với ngưỡng" label="TB học kỳ" kind="line" domain={[0, 4]} onSelect={setReviewing}
            points={charted.map((term) => ({ term, value: evidenceOf(term, "TERM_GPA")?.value ?? term.term_gpa_4, threshold: evidenceOf(term, "TERM_GPA")?.threshold ?? null }))} />
        </Card>
        <Card className="catalog-card" size="small" title="TB tích lũy so với ngưỡng trình độ năm">
          <ThresholdTrend title="TB tích lũy so với ngưỡng trình độ năm" label="TB tích lũy" kind="line" domain={[0, 4]} onSelect={setReviewing}
            points={charted.map((term) => ({ term, value: evidenceOf(term, "CUMULATIVE_GPA_BY_YEAR")?.value ?? term.cumulative_gpa_4, threshold: evidenceOf(term, "CUMULATIVE_GPA_BY_YEAR")?.threshold ?? null,
              note: term.year_level ? `Trình độ năm thứ ${term.year_level}, ${term.cumulative_passed_credits ?? "?"} TC tích lũy` : undefined }))} />
        </Card>
        <Card className="catalog-card" size="small" title="TC nợ đọng so với ngưỡng">
          <ThresholdTrend title="TC nợ đọng so với ngưỡng" label="TC nợ đọng" kind="bar" unit=" TC" onSelect={setReviewing}
            points={charted.map((term) => ({ term, value: evidenceOf(term, "OUTSTANDING_FAILED_CREDITS")?.value ?? null, threshold: evidenceOf(term, "OUTSTANDING_FAILED_CREDITS")?.threshold ?? null }))} />
        </Card>
        <Card className="catalog-card" size="small" title="Tỷ lệ TC không đạt trong kỳ">
          <ThresholdTrend title="Tỷ lệ TC không đạt trong kỳ" label="TC không đạt / TC đăng ký" kind="bar" unit="%" domain={[0, 100]} onSelect={setReviewing}
            points={charted.map((term) => {
              const e = evidenceOf(term, "TERM_FAILED_CREDIT_RATIO");
              return { term, value: e?.value == null ? null : Math.round(e.value * 1000) / 10, threshold: e?.threshold == null ? null : e.threshold * 100 };
            })} />
        </Card>
      </div> }]} />

    <Card className="catalog-card" size="small" title={<Space size={4}>Chi tiết theo học kỳ<InfoHint label="Cách đọc bảng" text="Mỗi học kỳ là kết quả của lần chạy đánh giá gần nhất, theo ngưỡng của bộ tiêu chí lúc chạy; chạy lại một kỳ sẽ thay kết quả kỳ đó. Kỳ chưa được đánh giá không hiển thị. Nhận xét và các ô tóm tắt chỉ xét học kỳ chính. Bấm một học kỳ trên biểu đồ hoặc bảng để xem căn cứ và cập nhật xem xét." /></Space>}>
      <div className="catalog-table-scroll">
        <Table<HistoryTerm> size="small" rowKey="id" pagination={false} scroll={{ x: 1362 }} dataSource={[...terms].reverse()}
          onRow={(term) => ({ onClick: () => setReviewing(term), style: { cursor: "pointer" } })}
          columns={[
            { ...centerColumn, width: 120, title: "Học kỳ", key: "term", render: (_, term) => term.scores_finalized ? termLabel(term) : <Space size={4}>{termLabel(term)}<Tag color="gold">Đầu kỳ</Tag></Space> },
            { ...centerColumn, width: 70, title: "Lớp", dataIndex: "class_code", render: (value: string) => value || "—" },
            { ...wideNumberColumn, width: 92, title: "Mức cảnh báo", dataIndex: "level", render: (value: number | null) => <LevelTag level={value} /> },
            { ...wideNumberColumn, title: <>Mức rủi ro <InfoHint label="Mức rủi ro là gì" text={scoreHelp} /></>, dataIndex: "score", render: (value: number | null) => scorePercent(value) },
            { ...wideNumberColumn, width: 116, title: "Rèn luyện", key: "conduct", render: (_, term) => <Space orientation="vertical" size={0}>
              <ConductScore row={term} />
              {term.conduct_score !== null && term.conduct_term && (term.conduct_term.term_code !== term.term_code || term.conduct_term.year_code !== term.year_study) &&
                <Typography.Text type="secondary">Điểm {termName(term.conduct_term)}</Typography.Text>}
            </Space> },
            { ...wideNumberColumn, width: 100, title: "Hoạt động", key: "activity", render: (_, term) => <ActivityCount row={term} /> },
            { ...centerColumn, width: 126, title: "Việc cần làm", key: "action", render: (_, term) => <ActionTag row={term} /> },
            { title: "Tiêu chí theo mức", width: 248, key: "criteria", render: (_, term) => <CriterionTags evidence={term.evidence} /> },
            { ...wideNumberColumn, width: 90, title: "QĐ của Trường", dataIndex: "has_official_warning", render: (value: boolean) => value ? <Tag color="orange">Đã có QĐ</Tag> : "—" },
            { ...wideNumberColumn, width: 150, title: "Đánh giá lúc", key: "run", render: (_, term) => <Typography.Text type="secondary">{dateTime(term.run_created_at)} · {term.criteria_set_code}</Typography.Text> },
            { ...centerColumn, width: 150, title: "Xem xét", key: "review", fixed: "right", render: (_, term) => <Space orientation="vertical" size={0}>
              <ReviewTag row={term} />
              {term.review_note && <Typography.Text type="secondary" ellipsis={{ tooltip: term.review_note }} style={{ maxWidth: 130 }}>{term.review_note}</Typography.Text>}
            </Space> },
          ]} />
      </div>
    </Card>

    {reviewing && <ReviewModal row={asResult(reviewing)} termId={reviewing.academic_term_id} title={`${studentId} · ${studentName} · ${termLabel(reviewing)}`} onClose={closeReview} focusNote={reviewing === linked} />}
  </Space>;
}
