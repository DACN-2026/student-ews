import { Card, Space, Statistic, Typography } from "antd";
import type { ReactNode } from "react";
import type { StatisticsBucket, StatisticsReport } from "../reports/api";
import BarList from "./BarList";
import DonutChart from "./DonutChart";
import { levelColors } from "./WarningLevelChart";
import InfoHint from "../../shared/ui/InfoHint";

// Blocks shared by the faculty (SPEC 14) and advisor (SPEC 15) dashboards.

// Six bands from Xuất sắc to Kém: a blue arm for the good bands and a red arm for the weak ones,
// each an ordinal ramp validated with the dataviz palette script (--ordinal, light surface); the
// crossover pair passes the adjacent CVD and normal-vision checks.
export const gpaBands: Record<string, { color: string; note: string }> = {
  EXCELLENT: { color: "#104281", note: "3,6 – 4,0" }, GOOD: { color: "#2a78d6", note: "3,2 – 3,59" }, FAIR: { color: "#86b6ef", note: "2,5 – 3,19" },
  AVERAGE: { color: "#ec9a99", note: "2,0 – 2,49" }, WEAK: { color: "#d94b4a", note: "1,0 – 1,99" }, POOR: { color: "#8c2121", note: "dưới 1,0" },
};
// Year levels by accumulated credits, light to dark on the reference blue ramp (validated --ordinal).
export const creditColors: Record<string, string> = { Y1: "#86b6ef", Y2: "#5598e7", Y3: "#256abf", Y4: "#104281" };
// Level 0 (An toàn) is green, before the levels 1–4 of levelColors.
const safeColor = "#4ADE80";

const planStatuses = [
  { key: "ON_TRACK", label: "Đúng kế hoạch", color: "#2a78d6" }, { key: "NEEDS_ATTENTION", label: "Cần xem (thiếu so với kế hoạch)", color: "#e2733f" },
  { key: "NOT_REGISTERED", label: "Chưa đăng ký", color: "#963712" }, { key: "UNDETERMINED", label: "Chưa xác định kế hoạch", color: "#94a3b8" },
  { key: "NO_DATA", label: "Chưa có dữ liệu đăng ký", color: "#cbd5e1" },
];

export function Tile({ title, value, caption, primary, onClick }: { title: string; value: number | string; caption: ReactNode; primary?: boolean; onClick?: () => void }) {
  const card = <div className={`framework-summary-card${primary ? " framework-summary-primary" : ""}`}>
    <Statistic title={title} value={value} />
    <span className="framework-summary-caption">{caption}</span>
  </div>;
  return onClick ? <button type="button" className="report-metric-button" onClick={onClick} aria-label={`${title}: mở danh sách`}>{card}</button> : card;
}

export const bucketOf = (buckets: StatisticsBucket[], key: string) => buckets.find((bucket) => bucket.key === key);

// Five warning levels of a report, An toàn neutral; no-data buckets are named under the ring.
export function WarningDonut({ levels, onSelect }: { levels: StatisticsBucket[]; onSelect: (bucket: StatisticsBucket) => void }) {
  return <DonutChart title="Phân bố mức cảnh báo của kỳ" onSelect={onSelect}
    slices={[4, 3, 2, 1, 0].flatMap((l) => { const bucket = bucketOf(levels, String(l)); return bucket ? [{ bucket, color: l === 0 ? safeColor : levelColors[l - 1] }] : []; })}
    rest={levels.filter((bucket) => bucket.key === "NONE" || bucket.key === "NOT_EVALUATED")} />;
}

export function GpaDonut({ title, buckets, onSelect }: { title: string; buckets: StatisticsBucket[]; onSelect: (bucket: StatisticsBucket) => void }) {
  return <Card size="small" title={title}>
    <DonutChart title={`Phân bố học lực ${title.toLowerCase()}`} onSelect={onSelect}
      slices={buckets.filter((bucket) => gpaBands[bucket.key]).map((bucket) => ({ bucket, ...gpaBands[bucket.key] }))}
      rest={buckets.filter((bucket) => !gpaBands[bucket.key])} />
  </Card>;
}

export function CreditBands({ report, onSelect }: { report: StatisticsReport; onSelect: (bucket: StatisticsBucket) => void }) {
  const bands = report.academic.credit_bands.filter((bucket) => creditColors[bucket.key]);
  const none = bucketOf(report.academic.credit_bands, "NONE")?.students ?? 0;
  const total = bands.reduce((sum, bucket) => sum + bucket.students, 0);
  return <>
    <BarList title="Sinh viên theo số TC tích lũy" total={total} rows={bands.map((bucket) => ({ key: bucket.key, label: bucket.label, value: bucket.students, color: creditColors[bucket.key], onClick: () => onSelect(bucket) }))} />
    <Space size={4} className="report-card-footer">
      {none > 0 && <Typography.Text type="secondary">{none} SV chưa có TC tích lũy</Typography.Text>}
      <InfoHint text={["Trình độ năm của sinh viên tính theo tín chỉ tích lũy, với các mốc 35, 70 và 105 tín chỉ như tiêu chí cảnh báo.", "Sinh viên chưa có số tín chỉ tích lũy không được tính vào tỷ lệ."]} />
    </Space>
  </>;
}

// Registration statuses as a donut beside the reasons of the students who registered but miss part of
// the term plan (SPEC 14 §4.7). Students who did not register have no reason on record.
export function RegistrationProgress({ plan, reasons, onSelect, onReason }: {
  plan: { term_has_data: boolean; counts: Record<string, number> }; reasons: { missing_mandatory: number; short_groups: number; outstanding_debts: number; out_of_plan: number };
  onSelect?: (status: string, label: string) => void;
  onReason?: (reason: keyof typeof reasons, label: string) => void;
}) {
  if (!plan.term_has_data) return <Typography.Text type="secondary">Kỳ này chưa có dữ liệu đăng ký học phần.</Typography.Text>;
  const count = (key: string) => plan.counts[key] ?? 0;
  const registered = count("ON_TRACK") + count("NEEDS_ATTENTION") + count("UNDETERMINED");
  return <div className="report-grid">
    <Card size="small" title="Trạng thái đăng ký so với kế hoạch">
      <DonutChart title="Phân bố trạng thái đăng ký học phần" onSelect={onSelect && ((bucket) => onSelect(bucket.key, bucket.label))}
        slices={planStatuses.map((status) => ({ bucket: { key: status.key, label: status.label, metric: status.key, students: count(status.key) }, color: status.color }))} />
    </Card>
    <Card size="small" title={<>{`Lý do cần xem · trên ${registered} SV đã đăng ký`} <InfoHint text={["Một sinh viên có thể có nhiều lý do nên được đếm nhiều lần.", "Sinh viên chưa đăng ký học phần nào thì dữ liệu không ghi lý do."]} /></>}>
      <BarList title="Lý do thiếu so với kế hoạch" total={registered} rows={([
        ["missing_mandatory", "Thiếu học phần bắt buộc", "#e2733f"],
        ["short_groups", "Thiếu TC nhóm tự chọn", "#e2733f"],
        ["outstanding_debts", "Nợ bắt buộc chưa đăng ký lại", "#e2733f"],
        ["out_of_plan", "Có học phần ngoài kế hoạch kỳ", "#94a3b8"],
      ] as const).map(([key, label, color]) => ({ key, label, value: reasons[key], color, onClick: onReason && (() => onReason(key, label)) }))} />
    </Card>
  </div>;
}
