import { Button, Collapse, Table } from "antd";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { StatisticsBucket, StatisticsReport } from "../reports/api";
import { levelColors, levelLabels } from "./WarningLevelChart";
import { numberColumn } from "../../shared/ui/columns";

type Criterion = StatisticsReport["warning"]["criteria"][number];
type Row = { criterion: Criterion; label: string; total: number } & Record<string, unknown>;

const inkSecondary = "#475569";

// Students each criterion puts at levels 1–4, stacked per criterion, so the criteria that push
// many students up stand out (SPEC 14 §4.8). A student counts under every criterion it reaches.
export default function CriteriaLevelChart({ criteria, onSelect }: { criteria: Criterion[]; onSelect: (bucket: StatisticsBucket) => void }) {
  const level = (c: Criterion, l: number) => c.levels.find((b) => b.key.endsWith(`:${l}`));
  const rows: Row[] = criteria.map((criterion) => {
    const row: Row = { criterion, label: criterion.label, total: 0 };
    for (let l = 1; l <= 4; l++) {
      const n = level(criterion, l)?.students ?? 0;
      row[`l${l}`] = n;
      row.total += n;
    }
    return row;
  });
  const cell = (c: Criterion, l: number) => {
    const bucket = level(c, l);
    return bucket && bucket.students > 0 ? <Button type="link" size="small" onClick={() => onSelect(bucket)}>{bucket.students}</Button> : 0;
  };
  return <figure className="dashboard-trend" aria-label="Số sinh viên theo tiêu chí và mức cảnh báo">
    {rows.every((row) => row.total === 0) ? <div className="dashboard-empty">Chưa có tiêu chí nào xếp sinh viên từ mức Theo dõi</div> :
      <div className="report-chart-plot" style={{ height: rows.length * 40 + 64 }} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={8}>
            <CartesianGrid horizontal={false} stroke="#eef0f3" />
            <XAxis type="number" allowDecimals={false} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="label" width={150} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: "rgba(42, 120, 214, 0.08)" }} content={({ active, payload }) => {
              const row = payload?.[0]?.payload as Row | undefined;
              if (!active || !row) return null;
              return <div className="dashboard-tooltip">
                <strong>{row.criterion.label}</strong>
                {[4, 3, 2, 1].map((l) => <div key={l}>{levelLabels[l]}: {String(row[`l${l}`])} SV</div>)}
              </div>;
            }} />
            <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span style={{ color: inkSecondary }}>{value}</span>} />
            {[4, 3, 2, 1].map((l) => <Bar key={l} dataKey={`l${l}`} name={levelLabels[l]} stackId="levels" fill={levelColors[l - 1]} stroke="#fff" strokeWidth={2}
              cursor="pointer" isAnimationActive={false} onClick={(entry) => {
                const bucket = level((entry.payload as Row).criterion, l);
                if (bucket && bucket.students > 0) onSelect(bucket);
              }} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>}
    <Collapse ghost className="dashboard-table-toggle" items={[{ key: "table", label: "Bảng số liệu theo tiêu chí", children:
      <Table size="small" rowKey="criterion_type" pagination={false} scroll={{ x: true }} dataSource={criteria} columns={[
        { title: "Tiêu chí", dataIndex: "label" },
        ...[4, 3, 2, 1].map((l) => ({ ...numberColumn, title: levelLabels[l], key: `l${l}`, render: (_: unknown, c: Criterion) => cell(c, l) })),
      ]} /> }]} />
  </figure>;
}
