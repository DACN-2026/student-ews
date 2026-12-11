import { useState } from "react";
import { Link } from "react-router";
import { Select, Space, Table, Tag, Typography } from "antd";
import type { CatalogRecord } from "../../shared/api/client";
import type { PlanCurriculum, PlanStatus, PlanSummaryReport } from "./api";
import { StatusTag, statusLabels } from "./CurriculumTables";
import { planDetailPath, planTrackLabels, planCodeLabel } from "./frameworkNavigation";

const preferred = (current: PlanStatus | undefined, next: PlanStatus) => {
  if (!current) return next;
  if (next.status === "PUBLISHED" && current.status !== "PUBLISHED")
    return next;
  if (current.status === "PUBLISHED" && next.status !== "PUBLISHED")
    return current;
  return next.version > current.version ? next : current;
};

const scopeKey = (v: {
  major_id: number | null;
  cohort_id: number | null;
  specialization_id: number | null;
}) => `${v.major_id ?? 0}-${v.cohort_id ?? 0}-${v.specialization_id ?? 0}`;

/** One applied curriculum scope and its effective plan per semester. */
export type PlanGridRow = {
  key: string;
  label: string;
  cohortID: number | null;
  specialized: boolean;
  curriculum?: PlanCurriculum;
  semesterCount: number;
  cells: Map<number, PlanStatus>;
  // Semesters without a plan between planned ones; those after the last planned one are upcoming.
  missing: number[];
  lastPlanned: number;
  toRegister: number;
};

/**
 * Rows are the published applied curricula (SPEC 19: each has its own plans); a scope with plans but
 * no published curriculum still gets a row. Cells prefer the published plan, then the newest version.
 */
export function planGrid(summary: PlanSummaryReport, cohortID?: number) {
  const rows = new Map<string, PlanGridRow>();
  for (const curriculum of summary.curricula) {
    if (cohortID && curriculum.cohort_id !== cohortID) continue;
    rows.set(scopeKey(curriculum), {
      key: scopeKey(curriculum),
      label: `${curriculum.code} v${curriculum.version}`,
      cohortID: curriculum.cohort_id,
      specialized: curriculum.specialization_id != null,
      curriculum,
      semesterCount: curriculum.semester_count,
      cells: new Map(),
      missing: [],
      lastPlanned: 0,
      toRegister: 0,
    });
  }
  for (const plan of summary.plans) {
    if (cohortID && plan.cohort_id !== cohortID) continue;
    const key = scopeKey(plan);
    const row = rows.get(key) ?? {
      key,
      label: planTrackLabels[plan.plan_track] ?? plan.plan_track,
      cohortID: plan.cohort_id,
      specialized: plan.specialization_id != null,
      semesterCount: 0,
      cells: new Map<number, PlanStatus>(),
      missing: [],
      lastPlanned: 0,
      toRegister: 0,
    };
    row.cells.set(plan.semester, preferred(row.cells.get(plan.semester), plan));
    rows.set(key, row);
  }
  for (const row of rows.values()) {
    row.lastPlanned = Math.max(0, ...row.cells.keys());
    for (let semester = 1; semester < row.lastPlanned; semester++)
      if (!row.cells.has(semester)) row.missing.push(semester);
    row.toRegister = [...row.cells.values()].reduce(
      (total, plan) => total + plan.totals.to_register,
      0,
    );
  }
  return [...rows.values()].sort(
    (a, b) =>
      (b.cohortID ?? 0) - (a.cohortID ?? 0) ||
      Number(a.specialized) - Number(b.specialized) ||
      a.label.localeCompare(b.label),
  );
}

export const cohortName = (cohorts: CatalogRecord[] | undefined, id: number) =>
  String(cohorts?.find((c) => c.id === id)?.code ?? `Khóa #${id}`);

function Cell({ plan }: { plan: PlanStatus }) {
  return (
    <div className="plan-matrix-cell">
      <Link
        to={planDetailPath(plan.version_id)}
        aria-label={`${planCodeLabel(plan.code)}: ${statusLabels[plan.status]}`}
      >
        <StatusTag status={plan.status} />
      </Link>
      <span>{plan.totals.to_register} TC</span>
      {plan.unreconciled > 0 && (
        <Link to={planDetailPath(plan.version_id, "reconcile")}>
          <Typography.Text type="warning">
            {plan.unreconciled} cần đối chiếu
          </Typography.Text>
        </Link>
      )}
      {!plan.base_current && <Tag color="warning">CTĐT cũ</Tag>}
    </div>
  );
}

/** One row per applied curriculum, one column per semester; each cell is that term's effective plan. */
export default function PlanMatrix({
  summary,
  cohorts,
}: {
  summary: PlanSummaryReport;
  cohorts?: CatalogRecord[];
}) {
  const cohortIDs = [
    ...new Set(
      [...summary.plans, ...summary.curricula]
        .map((v) => v.cohort_id)
        .filter((id): id is number => id != null),
    ),
  ].sort((a, b) => b - a);
  const [selected, setSelected] = useState<number>();
  const cohortID = selected ?? cohortIDs[0];
  if (!summary.plans.length)
    return (
      <Typography.Text type="secondary">
        Chưa có kế hoạch học kỳ. Chọn Nhập dữ liệu ở tab Danh sách để tạo từ
        tệp kế hoạch.
      </Typography.Text>
    );
  const rows = planGrid(summary, cohortID);
  const semesterCount = Math.max(
    0,
    ...rows.map((row) => row.semesterCount),
    ...rows.flatMap((row) => [...row.cells.keys()]),
  );
  const semesters = Array.from({ length: semesterCount }, (_, i) => i + 1);
  return (
    <Space orientation="vertical" size="small" className="w-full">
      <Space wrap>
        <Typography.Text strong>Kế hoạch theo học kỳ</Typography.Text>
        <Select
          aria-label="Khóa của kế hoạch"
          value={cohortID}
          style={{ width: 160 }}
          onChange={setSelected}
          options={cohortIDs.map((value) => ({
            value,
            label: cohortName(cohorts, value),
          }))}
        />
      </Space>
      <div className="catalog-table-scroll">
        <Table<PlanGridRow>
          size="small"
          rowKey="key"
          pagination={false}
          scroll={{ x: true }}
          dataSource={rows}
          columns={[
            { title: "CTĐT áp dụng", dataIndex: "label", fixed: "left" },
            ...semesters.map((semester) => ({
              title: `Kỳ ${semester}`,
              key: semester,
              render: (_: unknown, row: PlanGridRow) => {
                const plan = row.cells.get(semester);
                if (plan) return <Cell plan={plan} />;
                if (semester < row.lastPlanned)
                  return <Typography.Text type="warning">Chưa có</Typography.Text>;
                return semester <= row.semesterCount ? (
                  <Typography.Text type="secondary">Chưa lập</Typography.Text>
                ) : (
                  <Typography.Text type="secondary">—</Typography.Text>
                );
              },
            })),
            {
              title: "Toàn khóa",
              key: "total",
              render: (_: unknown, row: PlanGridRow) => {
                const target = row.curriculum?.graduation_credits;
                return (
                  <div className="plan-matrix-cell">
                    <span>
                      {row.toRegister}
                      {target != null && ` / ${target}`} TC
                    </span>
                    {row.missing.length > 0 ? (
                      <Typography.Text type="warning">
                        Thiếu kỳ {row.missing.join(", ")}
                      </Typography.Text>
                    ) : row.lastPlanned < row.semesterCount ? (
                      <Typography.Text type="secondary">
                        Đã lập đến kỳ {row.lastPlanned}/{row.semesterCount}
                      </Typography.Text>
                    ) : (
                      target != null &&
                      Math.abs(row.toRegister - target) > 0.001 && (
                        <Tag color="warning">Khác TC tốt nghiệp</Tag>
                      )
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      </div>
    </Space>
  );
}
