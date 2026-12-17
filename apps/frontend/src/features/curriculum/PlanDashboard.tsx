import { useState } from "react";
import { Link } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  Col,
  Row,
  Segmented,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import type { CatalogRecord } from "../../shared/api/client";
import type { PlanStatus, PlanSummaryReport } from "./api";
import { StatusTag, statusLabels } from "./CurriculumTables";
import { planDetailPath, planCodeLabel } from "./frameworkNavigation";
import { cohortName, planGrid, type PlanGridRow } from "./PlanMatrix";
import { centerColumn, wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const inkSecondary = "#475569";
const grid = "#eef0f3";
// Workflow states are ordered, so they take one sequential hue (dark = further along), as the
// cohort distribution chart does; a semester without a plan is the neutral gray.
const progressSeries = [
  { key: "PUBLISHED", label: statusLabels.PUBLISHED, color: "#104281" },
  { key: "APPROVED", label: statusLabels.APPROVED, color: "#256abf" },
  { key: "IN_REVIEW", label: statusLabels.IN_REVIEW, color: "#5598e7" },
  { key: "DRAFT", label: statusLabels.DRAFT, color: "#86b6ef" },
  { key: "MISSING", label: "Kỳ trống", color: "#c3c2b7" },
] as const;
// Categorical slots of the dataviz reference palette in fixed order; a cohort has at most three
// curricula today (common, PM, MMT), which validate all-pairs.
const curriculumColors = [
  "#2a78d6",
  "#eb6834",
  "#1baf7a",
  "#eda100",
  "#e87ba4",
  "#008300",
  "#6250d6",
  "#e34948",
];

type View = "chart" | "table";
const ViewToggle = ({
  value,
  onChange,
}: {
  value: View;
  onChange: (view: View) => void;
}) => (
  <Segmented
    size="small"
    value={value}
    onChange={(v) => onChange(v as View)}
    options={[
      { value: "chart", label: "Biểu đồ" },
      { value: "table", label: "Bảng" },
    ]}
  />
);

/** What still blocks a plan from being published, worst first. */
export function planTodo(plan: PlanStatus) {
  const todo: { label: string; tab: string }[] = [];
  if (plan.unreconciled > 0)
    todo.push({ label: `${plan.unreconciled} dòng cần đối chiếu`, tab: "reconcile" });
  const dataBlockers = plan.blockers - plan.unreconciled;
  if (dataBlockers > 0)
    todo.push({ label: `${dataBlockers} lỗi dữ liệu`, tab: "issues" });
  if (plan.open_warnings > 0)
    todo.push({ label: `${plan.open_warnings} cảnh báo chưa xác nhận`, tab: "issues" });
  if (plan.source_mismatch) todo.push({ label: "Lệch với văn bản kế hoạch", tab: "summary" });
  if (!plan.base_current) todo.push({ label: "Liên kết CTĐT không còn hiệu lực", tab: "summary" });
  return todo;
}

function ProgressChart({ rows }: { rows: PlanGridRow[] }) {
  const [view, setView] = useState<View>("chart");
  const data = rows.map((row) => {
    const counts: Record<string, number> = { MISSING: row.missing.length };
    for (const plan of row.cells.values())
      counts[plan.status] = (counts[plan.status] ?? 0) + 1;
    return {
      label: row.label,
      ...Object.fromEntries(progressSeries.map((s) => [s.key, counts[s.key] ?? 0])),
    } as Record<string, number | string> & { label: string };
  });
  return (
    <Card
      size="small"
      title={<>Tiến độ hoàn thiện kế hoạch theo CTĐT <InfoHint text={["Đếm số học kỳ theo từng trạng thái, tính đến học kỳ cuối cùng đã lập kế hoạch.", "Kỳ trống là học kỳ nằm giữa mà chưa có kế hoạch."]} /></>}
      extra={<ViewToggle value={view} onChange={setView} />}
    >
      {view === "chart" ? (
        <figure
          className="dashboard-trend"
          aria-label="Số học kỳ theo trạng thái kế hoạch của từng CTĐT"
        >
          <div
            className="dashboard-trend-plot"
            style={{ height: Math.max(160, 40 * data.length + 60) }}
            aria-hidden="true"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
              >
                <CartesianGrid horizontal={false} stroke={grid} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: inkSecondary, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={130}
                  tick={{ fill: inkSecondary, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(42, 120, 214, 0.08)" }}
                  content={({ active, payload }) => {
                    const row = payload?.[0]?.payload as
                      | (typeof data)[number]
                      | undefined;
                    if (!active || !row) return null;
                    return (
                      <div className="dashboard-tooltip">
                        <strong>{row.label}</strong>
                        {progressSeries.map((s) => (
                          <div key={s.key}>
                            {s.label}: {row[s.key]} học kỳ
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                <Legend
                  iconType="square"
                  wrapperStyle={{ fontSize: 12 }}
                  formatter={(value) => (
                    <span style={{ color: inkSecondary }}>{value}</span>
                  )}
                />
                {progressSeries.map((s, i) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    name={s.label}
                    stackId="status"
                    fill={s.color}
                    stroke="#fff"
                    strokeWidth={2}
                    maxBarSize={24}
                    radius={i === progressSeries.length - 1 ? [0, 4, 4, 0] : undefined}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </figure>
      ) : (
        <Table
          size="small"
          rowKey="label"
          pagination={false}
          dataSource={data}
          columns={[
            { title: "CTĐT áp dụng", dataIndex: "label" },
            ...progressSeries.map((s) => ({ ...wideNumberColumn, title: s.label, dataIndex: s.key })),
          ]}
        />
      )}
    </Card>
  );
}

function LoadChart({
  summary,
  cohorts,
  cohortID,
}: {
  summary: PlanSummaryReport;
  cohorts?: CatalogRecord[];
  cohortID?: number;
}) {
  const [view, setView] = useState<View>("chart");
  // Without a cohort filter the chart opens on the cohort with the most curricula, newest first.
  const all = planGrid(summary);
  const counts = new Map<number, number>();
  for (const row of all)
    if (row.cohortID != null)
      counts.set(row.cohortID, (counts.get(row.cohortID) ?? 0) + 1);
  const busiest = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || b[0] - a[0],
  )[0]?.[0];
  const [chosen, setChosen] = useState<number>();
  const cohort = cohortID ?? chosen ?? busiest;
  const rows = cohort ? planGrid(summary, cohort) : [];
  const semesters = Math.max(
    0,
    ...rows.map((row) => row.semesterCount),
    ...rows.flatMap((row) => [...row.cells.keys()]),
  );
  const data = Array.from({ length: semesters }, (_, i) => ({
    label: `Kỳ ${i + 1}`,
    ...Object.fromEntries(
      rows.map((row) => [row.key, row.cells.get(i + 1)?.totals.to_register ?? null]),
    ),
  })) as (Record<string, number | null | string> & { label: string })[];
  return (
    <Card
      size="small"
      title="TC phải đăng ký theo học kỳ"
      extra={
        <Space wrap>
          {!cohortID && (
            <Select
              size="small"
              aria-label="Khóa của biểu đồ tín chỉ"
              style={{ width: 140 }}
              value={cohort}
              onChange={setChosen}
              options={[...counts.keys()]
                .sort((a, b) => b - a)
                .map((value) => ({ value, label: cohortName(cohorts, value) }))}
            />
          )}
          <ViewToggle value={view} onChange={setView} />
        </Space>
      }
    >
      {!rows.length ? (
        <div className="dashboard-empty">Chưa có kế hoạch của khóa này</div>
      ) : view === "chart" ? (
        <figure
          className="dashboard-trend"
          aria-label="TC tích lũy phải đăng ký mỗi học kỳ theo CTĐT"
        >
          <div className="dashboard-trend-plot" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={grid} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: inkSecondary, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  padding={{ left: 12, right: 12 }}
                />
                <YAxis
                  width={36}
                  allowDecimals={false}
                  tick={{ fill: inkSecondary, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as
                      | (typeof data)[number]
                      | undefined;
                    if (!active || !point) return null;
                    return (
                      <div className="dashboard-tooltip">
                        <strong>{point.label}</strong>
                        {rows.map((row) => (
                          <div key={row.key}>
                            {row.label}:{" "}
                            {point[row.key] == null
                              ? "Chưa có kế hoạch"
                              : `${point[row.key]} TC`}
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                {rows.length > 1 && (
                  <Legend
                    iconType="square"
                    wrapperStyle={{ fontSize: 12 }}
                    formatter={(value) => (
                      <span style={{ color: inkSecondary }}>{value}</span>
                    )}
                  />
                )}
                {rows.map((row, i) => (
                  <Line
                    key={row.key}
                    type="linear"
                    dataKey={row.key}
                    name={row.label}
                    stroke={curriculumColors[i % curriculumColors.length]}
                    strokeWidth={2}
                    dot={{
                      r: 4,
                      fill: curriculumColors[i % curriculumColors.length],
                      stroke: "#fff",
                      strokeWidth: 2,
                    }}
                    activeDot={{ r: 6 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </figure>
      ) : (
        <Table
          size="small"
          rowKey="label"
          pagination={false}
          scroll={{ x: true }}
          dataSource={data}
          columns={[
            { ...centerColumn, title: "Học kỳ", dataIndex: "label" },
            ...rows.map((row) => ({
              ...wideNumberColumn, title: row.label,
              dataIndex: row.key,
              render: (value: number | null) => value ?? "—",
            })),
          ]}
        />
      )}
    </Card>
  );
}

/** The plan management overview (SPEC 20): how far the plans are and what is left to do. */
export default function PlanDashboard({
  summary,
  cohorts,
}: {
  summary: PlanSummaryReport;
  cohorts?: CatalogRecord[];
}) {
  const [cohortID, setCohortID] = useState<number>();
  const plans = summary.plans.filter(
    (plan) => !cohortID || plan.cohort_id === cohortID,
  );
  const rows = planGrid(summary, cohortID);
  const byStatus = (status: string) =>
    plans.filter((plan) => plan.status === status).length;
  const unreconciled = plans.reduce((total, plan) => total + plan.unreconciled, 0);
  const missing = rows.reduce((total, row) => total + row.missing.length, 0);
  const stale = plans.filter((plan) => !plan.base_current).length;
  const mismatch = plans.filter((plan) => plan.source_mismatch).length;
  const warnings = plans.filter((plan) => plan.open_warnings > 0).length;
  const todo = plans
    .map((plan) => ({ plan, todo: planTodo(plan) }))
    .filter((entry) => entry.todo.length > 0)
    .sort(
      (a, b) =>
        (b.plan.cohort_id ?? 0) - (a.plan.cohort_id ?? 0) ||
        a.plan.code.localeCompare(b.plan.code),
    );
  const curriculumLabel = (plan: PlanStatus) =>
    summary.curricula.find((c) => c.id === plan.base_id)?.code ?? "—";
  const cohortIDs = [
    ...new Set(
      summary.plans.map((p) => p.cohort_id).filter((id): id is number => id != null),
    ),
  ].sort((a, b) => b - a);
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <div className="catalog-toolbar">
        <Select
          allowClear
          prefix="Khóa"
          placeholder="Tất cả"
          aria-label="Khóa của tổng quan"
          className="catalog-filter"
          value={cohortID}
          onChange={setCohortID}
          options={cohortIDs.map((value) => ({
            value,
            label: cohortName(cohorts, value),
          }))}
        />
      </div>
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} xl={6}>
          <Card size="small">
            <Statistic title="Kế hoạch học kỳ" value={plans.length} />
            <Typography.Text type="secondary">
              Nháp {byStatus("DRAFT")} · Chờ duyệt {byStatus("IN_REVIEW")} · Đã
              duyệt {byStatus("APPROVED")} · Công bố {byStatus("PUBLISHED")}
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card size="small">
            <Statistic title="Dòng cần đối chiếu CTĐT" value={unreconciled} />
            <Typography.Text type="secondary">
              Trong {plans.filter((plan) => plan.unreconciled > 0).length} kế
              hoạch
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card size="small">
            <Statistic title="Học kỳ trống" value={missing} />
            <Typography.Text type="secondary">
              Trên {rows.filter((row) => row.missing.length > 0).length}/
              {rows.length} CTĐT · đã lập đủ toàn khóa{" "}
              {rows.filter((row) => row.lastPlanned >= row.semesterCount && !row.missing.length).length}
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card size="small">
            <Statistic
              title="Kế hoạch cần chú ý"
              value={plans.filter((p) => !p.base_current || p.source_mismatch || p.open_warnings > 0).length}
            />
            <Typography.Text type="secondary">
              CTĐT cũ {stale} · Lệch văn bản {mismatch} · Cảnh báo mở{" "}
              {warnings}
            </Typography.Text>
          </Card>
        </Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <ProgressChart rows={rows} />
        </Col>
        <Col xs={24} xl={12}>
          <LoadChart summary={summary} cohorts={cohorts} cohortID={cohortID} />
        </Col>
      </Row>
      <Card size="small" title={`Việc cần làm (${todo.length} kế hoạch)`}>
        <div className="catalog-table-scroll">
          <Table
            size="small"
            rowKey={(entry) => entry.plan.version_id}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            scroll={{ x: 800 }}
            locale={{ emptyText: "Không còn việc cần làm." }}
            dataSource={todo}
            columns={[
              {
                title: "Khóa",
                render: (_, { plan }) =>
                  plan.cohort_id ? cohortName(cohorts, plan.cohort_id) : "—",
              },
              { ...centerColumn, title: "CTĐT", render: (_, { plan }) => curriculumLabel(plan) },
              { ...centerColumn, title: "Kỳ", width: 60, render: (_, { plan }) => `Kỳ ${plan.semester}` },
              {
                title: "Kế hoạch",
                render: (_, { plan, todo }) => (
                  <Link to={planDetailPath(plan.version_id, todo[0].tab)}>
                    {planCodeLabel(plan.code)} v{plan.version}
                  </Link>
                ),
              },
              {
                ...centerColumn, title: "Trạng thái",
                render: (_, { plan }) => <StatusTag status={plan.status} />,
              },
              {
                title: "Việc cần làm",
                render: (_, { plan, todo }) => (
                  <Space size={4} wrap>
                    {todo.map((item) => (
                      <Link key={item.label} to={planDetailPath(plan.version_id, item.tab)}>
                        <Tag color="warning">{item.label}</Tag>
                      </Link>
                    ))}
                  </Space>
                ),
              },
            ]}
          />
        </div>
      </Card>
    </Space>
  );
}
