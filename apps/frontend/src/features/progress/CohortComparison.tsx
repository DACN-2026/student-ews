import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Segmented, Space, Table, Typography } from "antd";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cohortComparison, type CohortSemesterRow } from "./api";
import { wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

// Categorical slots 1–5 of the dataviz reference palette, validated as adjacent pairs on the light
// surface; contrast is below 3:1 for slots 3–5, so the legend and the table carry the values.
const cohortColors = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4"];
const inkSecondary = "#475569";
const mutedColor = "#c9cdd3";

const percent = (value: number) => Math.round(value * 1000) / 10;

export const cohortMetrics: Record<string, { label: string; unit: string; value: (row: CohortSemesterRow) => number; domain?: [number, number] }> = {
  counted: { label: "TC tính vào khung TB", unit: "TC", value: (row) => Math.round(row.average_counted_credits * 10) / 10 },
  framework: { label: "% hoàn thành khung TB", unit: "%", value: (row) => percent(row.average_framework_ratio), domain: [0, 100] },
  common: { label: "% hoàn thành phần chung TB", unit: "%", value: (row) => percent(row.average_common_ratio), domain: [0, 100] },
  commonDone: { label: "% SV hoàn thành phần chung", unit: "%", value: (row) => percent(row.common_completed / row.students), domain: [0, 100] },
};

// CohortComparisonChart draws one metric of the cohorts by semester N, with the table of its values.
// Highlighted cohorts keep their color and the others turn gray, so one cohort reads against the rest.
export function CohortComparisonChart({ rows, metric, highlight = [], onSelect }: {
  rows: CohortSemesterRow[]; metric: string; highlight?: string[]; onSelect?: (cohort: string, semester: number) => void;
}) {
  const cohorts = [...new Set(rows.map((row) => row.cohort_code))].sort();
  const semesters = [...new Set(rows.map((row) => row.semester))].sort((a, b) => a - b);
  const m = cohortMetrics[metric];
  const at = (cohort: string, semester: number) => rows.find((row) => row.cohort_code === cohort && row.semester === semester);
  const data = semesters.map((semester) => ({ semester, ...Object.fromEntries(cohorts.map((cohort) => {
    const row = at(cohort, semester);
    return [cohort, row ? m.value(row) : null];
  })) }));
  const muted = (cohort: string) => highlight.length > 0 && !highlight.includes(cohort);
  return <>
    {cohorts.length > cohortColors.length && <Alert type="info" showIcon title={`Biểu đồ hiện ${cohortColors.length} khóa đầu; bảng dưới có đủ ${cohorts.length} khóa.`} />}
    <figure className="dashboard-trend" aria-label={`${m.label} theo kỳ thứ N của CTĐT`}>
      <div className="dashboard-trend-plot cohort-comparison-plot" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#eef0f3" />
            <XAxis dataKey="semester" tickFormatter={(value: number) => `Kỳ ${value}`} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} padding={{ left: 12, right: 12 }} />
            <YAxis domain={m.domain} width={40} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} content={({ active, label }) => {
              if (!active || typeof label !== "number") return null;
              return <div className="dashboard-tooltip">
                <strong>Kỳ thứ {label}</strong>
                {cohorts.map((cohort) => {
                  const row = at(cohort, label);
                  return row && <div key={cohort}>{cohort}: {m.value(row)} {m.unit} · {row.students} SV</div>;
                })}
              </div>;
            }} />
            <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span style={{ color: inkSecondary }}>{value}</span>} />
            {cohorts.slice(0, cohortColors.length).map((cohort, i) => {
              const color = muted(cohort) ? mutedColor : cohortColors[i];
              return <Line key={cohort} type="linear" dataKey={cohort} name={cohort} stroke={color} strokeWidth={muted(cohort) ? 1.5 : 2}
                dot={{ r: 4, fill: color, stroke: "#fff", strokeWidth: 2 }} activeDot={{ r: 6 }} connectNulls={false} isAnimationActive={false} />;
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
    <div className="catalog-table-scroll">
      <Table<string>
        size="small"
        rowKey={(cohort) => cohort}
        dataSource={cohorts}
        pagination={false}
        scroll={{ x: 160 + semesters.length * 110 }}
        columns={[
          { title: "Khóa", key: "cohort", fixed: "left", render: (_, cohort) => cohort },
          ...semesters.map((semester) => ({
            ...wideNumberColumn, title: `Kỳ ${semester}`, key: String(semester), render: (_: unknown, cohort: string) => {
              const row = at(cohort, semester);
              if (!row) return "—";
              const content = <>{m.value(row)} {m.unit}<br /><Typography.Text type="secondary">{row.students} SV</Typography.Text></>;
              return onSelect ? <button type="button" className="report-metric-button dashboard-cell-button" onClick={() => onSelect(cohort, semester)}
                aria-label={`${cohort}, kỳ ${semester}: ${m.value(row)} ${m.unit}, ${row.students} SV, mở danh sách`}>{content}</button> : content;
            },
          })),
        ]}
      />
    </div>
  </>;
}

// CohortComparison puts the cohorts side by side at the same semester N of their program, each
// student read at the earliest term reaching N (SPEC 11 §6).
export default function CohortComparison() {
  const [metric, setMetric] = useState("counted");
  const comparison = useQuery({ queryKey: ["curriculum-progress", "cohort-comparison"], queryFn: cohortComparison });
  const rows = comparison.data?.rows ?? [];
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <Space wrap>
        <Segmented aria-label="Chỉ số so sánh" value={metric} onChange={(value) => setMetric(value as string)}
          options={Object.entries(cohortMetrics).map(([value, item]) => ({ value, label: item.label }))} />
        <InfoHint text="Mỗi sinh viên còn học được đọc ở học kỳ sớm nhất đạt kỳ thứ N của CTĐT (kỳ hè không thay kỳ chính), theo kết quả kiểm tra đã lưu. Sinh viên chưa chọn chuyên ngành chỉ được đối chiếu phần chung nên % hoàn thành khung của khóa đó thấp hơn khi phần chuyên ngành bắt đầu." />
      </Space>
      {comparison.isError && <Alert type="error" showIcon title={comparison.error.message} action={<Button onClick={() => void comparison.refetch()}>Thử lại</Button>} />}
      {comparison.isPending && <Typography.Text>Đang tải…</Typography.Text>}
      {comparison.data && rows.length === 0 && <Alert type="info" showIcon title="Chưa có kết quả kiểm tra nào xác định được kỳ thứ N. Chạy kiểm tra trên các học kỳ đã chốt điểm để so sánh các khóa." />}
      {rows.length > 0 && <CohortComparisonChart rows={rows} metric={metric} />}
    </Space>
  );
}
