import { HistoryOutlined } from "@ant-design/icons";
import { Space, Tag, Tooltip, Typography } from "antd";
import { atRiskLevel, criterionNames, levels, termName, type Evidence } from "./api";

// LevelTag shows a warning level 0–4 (SPEC 09 §3) in the colour of the level map; a student
// without a level has no data.
export default function LevelTag({ level, empty = "Chưa đủ dữ liệu" }: { level: number | null | undefined; empty?: string }) {
  if (level === null || level === undefined) return <Typography.Text type="secondary">{empty}</Typography.Text>;
  return <span className={`warning-level-chip warning-level-${level}`}>{levels[level]?.label ?? level}</span>;
}

type ActionRow = { level: number | null; review_priority: boolean; conduct_priority: boolean; conduct_score: number | null; conduct_score_threshold?: number; activity_priority: boolean; activity_held: number };

// What the advisor has to do: handle at once from Nguy cơ upwards, review first when the conduct
// score or the activities label a Theo dõi or Chú ý student. The two never apply to the same row.
export function ActionTag({ row }: { row: ActionRow }) {
  if (row.level !== null && row.level >= atRiskLevel) return <Tag color="red">Cần xử lý ngay</Tag>;
  if (!row.review_priority) return "—";
  const reasons = [
    ...row.conduct_priority ? [`Điểm rèn luyện ${row.conduct_score}, dưới ${row.conduct_score_threshold ?? 65}`] : [],
    ...row.activity_priority ? [`Không tham gia hoạt động nào trong ${row.activity_held} hoạt động đã diễn ra`] : [],
  ];
  return (
    <Tooltip title={reasons.map((reason) => <div key={reason}>{reason}</div>)} trigger={["hover", "focus"]}>
      <Tag color="orange" tabIndex={0}>Ưu tiên rà soát</Tag>
    </Tooltip>
  );
}

// CriterionTags shows each criterion above the safe level with its level; hover for value and threshold.
export function CriterionTags({ evidence }: { evidence: Evidence[] }) {
  const raised = evidence.filter((e) => (e.level ?? 0) > 0).sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
  if (raised.length === 0) return <Typography.Text type="secondary">—</Typography.Text>;
  return (
    <Space wrap size={4}>
      {raised.map((e) => (
        <Tooltip key={e.criterion_type} title={e.copied_from ? `Lấy từ kỳ ${termName(e.copied_from)}. ${e.detail}` : e.detail}>
          <span className={`warning-level-chip warning-level-${e.level}`} tabIndex={0}>{criterionNames[e.criterion_type] ?? e.criterion_type}: {levels[e.level as number]?.label}{e.copied_from && <> <HistoryOutlined aria-label={`Lấy từ kỳ ${termName(e.copied_from)}`} /></>}</span>
        </Tooltip>
      ))}
    </Space>
  );
}
