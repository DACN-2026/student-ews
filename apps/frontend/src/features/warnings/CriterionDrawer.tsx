import { useState } from "react";
import { Alert, Button, Drawer, Input, InputNumber, Select, Space, Switch, Typography } from "antd";
import type { CriteriaSet, CriteriaSetInput, CriterionType } from "./api";
import { useWarningKind } from "./kind";
import InfoHint from "../../shared/ui/InfoHint";

export type Row = { criterion_type: string; name: string; description: string; params: Record<string, unknown>; is_enabled: boolean };

const list = (value: unknown) => Array.isArray(value) ? value.join(", ") : "";
// Unparsable entries become null so the server reports the field instead of silently dropping it.
const numbers = (text: string) => text.split(",").map((item) => item.trim()).filter(Boolean).map((item) => {
  const value = Number(item.replace(",", "."));
  return Number.isFinite(value) ? value : null;
});

// The one criterion a new set does not use: only Quyết định 99 counts consecutive weak terms.
const offInNewSets = "CONSECUTIVE_WEAK_CONDUCT";

// Every criterion type is listed; types missing from the set start disabled with their defaults.
export function initialRows(types: CriterionType[], set?: CriteriaSet): Row[] {
  const existing = (type: CriterionType) => set?.criteria.find((item) => item.criterion_type === type.criterion_type);
  const order = (type: CriterionType) => existing(type)?.sort_order ?? 100;
  return [...types].sort((a, b) => order(a) - order(b)).map((type) => ({
    criterion_type: type.criterion_type, name: type.name, description: type.description,
    params: existing(type)?.params ?? type.default_params,
    is_enabled: existing(type)?.is_enabled ?? (!set && type.criterion_type !== offInNewSets),
  }));
}

export const criteriaInput = (rows: Row[]): CriteriaSetInput["criteria"] =>
  rows.map((row) => ({ criterion_type: row.criterion_type, params: row.params, is_enabled: row.is_enabled }));

// LevelScale lists the range of each level of a criterion, from Theo dõi to Vi phạm.
export function LevelScale({ row }: { row: Pick<Row, "criterion_type" | "params"> }) {
  const { criterionRule, levelRanges, levels } = useWarningKind();
  const ranges = levelRanges(row);
  return (
    <ul className="warning-level-legend criteria-level-scale">
      {ranges.map((range, i) => range && <li key={i}><span className={`warning-level-chip warning-level-${i + 1}`}>{levels[i + 1].label}</span>{range}</li>)}
      <li><span className="warning-level-chip warning-level-4">{levels[4].label}</span>{criterionRule(row)}</li>
    </ul>
  );
}

function ParamsEditor({ row, onChange }: { row: Row; onChange: (params: Record<string, unknown>) => void }) {
  const p = row.params;
  const num = (key: string, label: string, props: { min?: number; max?: number; step?: number; scale?: number } = {}) => {
    const scale = props.scale ?? 1;
    return (
      <Space size={4}>
        <Typography.Text type="secondary">{label}</Typography.Text>
        <InputNumber aria-label={label} size="small" min={props.min} max={props.max} step={props.step} value={typeof p[key] === "number" ? Math.round((p[key] as number) * scale * 100) / 100 : null}
          onChange={(value) => onChange({ ...p, [key]: value === null ? null : value / scale })} />
      </Space>
    );
  };
  const min = num("min", "Ngưỡng yếu, kém dưới", { min: 1, max: 100 });
  const round = (
    <Space size={4}>
      <Typography.Text type="secondary">Làm tròn đến số nguyên</Typography.Text>
      <Switch aria-label="Làm tròn đến số nguyên" size="small" checked={p.round === true} onChange={(value) => onChange({ ...p, round: value })} />
    </Space>
  );
  switch (row.criterion_type) {
    case "TERM_CONDUCT_SCORE":
    case "CONSECUTIVE_WEAK_CONDUCT":
      return min;
    case "YEAR_CONDUCT_SCORE":
      return <Space size="middle" wrap>{min}{round}</Space>;
    case "CUMULATIVE_CONDUCT_SCORE":
      return (
        <Space size="middle" wrap>
          {min}{round}
          <Space size={4}>
            <Typography.Text type="secondary">Tính toàn khóa theo</Typography.Text>
            <Select aria-label="Tính toàn khóa theo" size="small" className="min-w-52" value={p.average_of as string}
              options={[{ value: "TERMS", label: "Trung bình các học kỳ" }, { value: "YEARS", label: "Trung bình các năm học" }]}
              onChange={(value) => onChange({ ...p, average_of: value })} />
          </Space>
        </Space>
      );
    case "TERM_FAILED_CREDIT_RATIO":
      return num("max_ratio", "Tỷ lệ tối đa (%)", { min: 1, max: 100, scale: 100 });
    case "OUTSTANDING_FAILED_CREDITS":
      return num("max_credits", "TC tối đa", { min: 0 });
    case "TERM_GPA":
      return <Space wrap>{num("first_term_min", "Học kỳ đầu dưới", { min: 0, max: 4, step: 0.1 })}{num("min", "Các kỳ sau dưới", { min: 0, max: 4, step: 0.1 })}</Space>;
    case "NO_REGISTRATION":
      return (
        <Space size={4}>
          <Typography.Text type="secondary">Không xét học kỳ</Typography.Text>
          <Select aria-label="Không xét học kỳ" size="small" mode="tags" className="min-w-40" value={Array.isArray(p.skip_term_codes) ? p.skip_term_codes as string[] : []}
            options={["HK01", "HK02", "HK03"].map((value) => ({ value }))} onChange={(value) => onChange({ ...p, skip_term_codes: value })} />
        </Space>
      );
    case "CUMULATIVE_GPA_BY_YEAR":
      return (
        <Space orientation="vertical" size={4}>
          <Space size={4}><Typography.Text type="secondary">Mốc TC tích lũy</Typography.Text><InfoHint text="Nhập các số cách nhau bởi dấu phẩy; số ngưỡng nhiều hơn số mốc một." />
            <Input aria-label="Mốc TC tích lũy" size="small" defaultValue={list(p.credit_milestones)} onChange={(event) => onChange({ ...p, credit_milestones: numbers(event.target.value) })} /></Space>
          <Space size={4}><Typography.Text type="secondary">Ngưỡng TB theo năm</Typography.Text>
            <Input aria-label="Ngưỡng TB theo năm" size="small" defaultValue={list(p.min_by_year)} onChange={(event) => onChange({ ...p, min_by_year: numbers(event.target.value) })} /></Space>
        </Space>
      );
  }
  return null;
}

const isGpa = (type: string) => type === "TERM_GPA" || type === "CUMULATIVE_GPA_BY_YEAR";
const isConductScore = (type: string) => type === "TERM_CONDUCT_SCORE" || type === "YEAR_CONDUCT_SCORE" || type === "CUMULATIVE_CONDUCT_SCORE";

// What the three numbers of levels 1–3 mean, for the criteria that have them.
function levelsHint(type: string) {
  if (isGpa(type)) return "Biên cộng thêm vào ngưỡng quy chế; TB dưới ngưỡng + biên thì vào mức đó.";
  if (isConductScore(type)) return "Điểm dưới ngưỡng + biên thì vào mức đó.";
  if (type === "TERM_FAILED_CREDIT_RATIO") return "Tỷ lệ (%) vượt mốc thì vào mức đó.";
  if (type === "OUTSTANDING_FAILED_CREDITS") return "Số TC vượt mốc thì vào mức đó.";
}

// LevelsEditor edits the three cuts (or margins above a score threshold) of levels 1–3; level 4 is the rule.
function LevelsEditor({ row, onChange }: { row: Row; onChange: (params: Record<string, unknown>) => void }) {
  const { levels } = useWarningKind();
  const gpa = isGpa(row.criterion_type);
  if (row.criterion_type === "NO_REGISTRATION") {
    return <Typography.Text type="secondary">Chỉ có mức {levels[0].label} hoặc {levels[4].label}.</Typography.Text>;
  }
  if (row.criterion_type === "CONSECUTIVE_WEAK_CONDUCT") {
    return <Typography.Text type="secondary">1 học kỳ: {levels[3].label}; từ 2 học kỳ: {levels[4].label}.</Typography.Text>;
  }
  const key = gpa || isConductScore(row.criterion_type) ? "level_margins" : "level_cuts";
  const scale = row.criterion_type === "TERM_FAILED_CREDIT_RATIO" ? 100 : 1;
  const values: (number | null)[] = Array.isArray(row.params[key]) ? row.params[key] as (number | null)[] : [null, null, null];
  return (
    <Space size="middle" wrap>
      {[0, 1, 2].map((i) => (
        <Space key={i} size={4}>
          <span className={`warning-level-chip warning-level-${i + 1}`}>{levels[i + 1].label}</span>
          <InputNumber aria-label={`${row.name} mức ${i + 1}`} size="small" className="w-20" min={0} step={gpa ? 0.1 : 1}
            value={typeof values[i] === "number" ? Math.round((values[i] as number) * scale * 100) / 100 : null}
            onChange={(value) => onChange({ ...row.params, [key]: [0, 1, 2].map((j) => j === i ? (value === null ? null : value / scale) : values[j] ?? null) })} />
        </Space>
      ))}
    </Space>
  );
}

type Props = { row: Row; onClose: () => void; onSave: (params: Record<string, unknown>) => Promise<unknown> };

// CriterionDrawer edits the regulation threshold and level cuts of one criterion of a set.
export default function CriterionDrawer({ row, onClose, onSave }: Props) {
  const [params, setParams] = useState(row.params);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const draft = { ...row, params };
  const { levels } = useWarningKind();
  const hint = levelsHint(row.criterion_type);
  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      await onSave(params);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được tiêu chí.");
      setBusy(false);
    }
  }
  return (
    <Drawer open size="large" title={row.name} maskClosable={!busy} closable={!busy} onClose={() => !busy && onClose()}
      footer={<Space><Button onClick={onClose} disabled={busy}>Hủy</Button><Button type="primary" loading={busy} onClick={() => void save()}>Lưu tiêu chí</Button></Space>}>
      <Space orientation="vertical" size="large" className="w-full">
        <Typography.Text type="secondary">{row.description}</Typography.Text>
        <section>
          <Typography.Title level={5}>Ngưỡng quy chế (mức {levels[4].label})</Typography.Title>
          <ParamsEditor row={draft} onChange={setParams} />
        </section>
        <section>
          <Typography.Title level={5}>Mốc các mức {levels[1].label} / {levels[2].label} / {levels[3].label}
            {hint && <> <InfoHint text={hint} /></>}
          </Typography.Title>
          <LevelsEditor row={draft} onChange={setParams} />
        </section>
        <section>
          <Typography.Title level={5}>Xem trước</Typography.Title>
          <LevelScale row={draft} />
        </section>
        {error && <Alert type="error" showIcon title={error} />}
      </Space>
    </Drawer>
  );
}
