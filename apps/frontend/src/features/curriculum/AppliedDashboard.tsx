import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Progress,
  Row,
  Segmented,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import { CheckCircleFilled, ExclamationCircleFilled } from "@ant-design/icons";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  getCoverage,
  type BlockCourse,
  type BlockProgress,
  type Coverage,
  type SelectionProgress,
} from "./api";
import { errorMessage, originLabels } from "./CurriculumTables";
import { mappingTypeLabels } from "./QuickMapping";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const trackLabels: Record<string, string> = {
  SOFTWARE_ENGINEERING: "Phần mềm",
  NETWORK: "Mạng máy tính",
  DATA_SCIENCE: "Khoa học dữ liệu",
};
// Mapping states use the dataviz status palette; the legend, tooltip and table always name them.
const reconciliationSeries = [
  { key: "approved", label: "Đã duyệt", color: "#0ca30c" },
  { key: "proposed", label: "Đề xuất", color: "#fab219" },
  { key: "stale", label: "Cần đối chiếu lại", color: "#ec835a" },
  { key: "rejected", label: "Từ chối", color: "#d03b3b" },
  { key: "unreviewed", label: "Chưa đối chiếu", color: "#c3c2b7" },
] as const;
const inkSecondary = "#475569";

const credits = (n: number) => n.toLocaleString("vi-VN");
const percent = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Math.round((part / whole) * 1000) / 10) : 0;

function MetTag({ met, unknown }: { met: boolean; unknown?: boolean }) {
  if (unknown) return <Tag>Chưa xác định</Tag>;
  return met ? (
    <Tag color="success" icon={<CheckCircleFilled />}>
      Đủ
    </Tag>
  ) : (
    <Tag color="warning" icon={<ExclamationCircleFilled />}>
      Còn thiếu
    </Tag>
  );
}

// Covered credits are the solid part; credits still waiting on proposed mappings extend it.
function CreditProgress({
  covered,
  potential,
  target,
}: {
  covered: number;
  potential: number;
  target: number;
}) {
  return (
    <Progress
      percent={percent(potential, target)}
      success={{ percent: percent(covered, target) }}
      format={() => `${credits(percent(covered, target))}%`}
      size="small"
    />
  );
}

// A row of the coverage table: a block with its sub-blocks and courses, or one of those courses.
type BlockNode = BlockProgress & { key: string; children?: BlockRow[] };
type CourseRow = BlockCourse & { key: string; children?: undefined };
type BlockRow = BlockNode | CourseRow;
const isCourse = (row: BlockRow): row is CourseRow => "course_code" in row;
function blockTree(blocks: BlockProgress[]): BlockRow[] {
  const rows = new Map<string, BlockNode>(
    blocks.map((b) => [b.code, { ...b, key: b.code }]),
  );
  const roots: BlockRow[] = [];
  for (const row of rows.values()) {
    const parent = row.parent ? rows.get(row.parent) : undefined;
    if (parent) (parent.children ??= []).push(row);
    else roots.push(row);
  }
  // Courses follow the sub-blocks.
  for (const row of rows.values())
    for (const course of row.courses ?? [])
      (row.children ??= []).push({ ...course, key: `${row.code}-${course.course_code}` });
  return roots;
}

function Scope({ data }: { data: Coverage }) {
  const base = data.base;
  const origins = Object.entries(data.origins)
    .filter(([origin]) => origin !== "DIRECT")
    .map(([origin, n]) => `${originLabels[origin] ?? origin} ${n}`);
  return (
    <Space orientation="vertical" className="w-full">
      <Typography.Text>
        Phạm vi{" "}
        <strong>
          {data.track
            ? `chung + nhánh ${trackLabels[data.track] ?? data.track}`
            : "phần chung (không gồm học phần của nhánh chuyên ngành)"}
        </strong>
        {base && origins.length > 0 && <> · {origins.join(" · ")} dòng</>}{" "}
        <InfoHint text={["Đây là kết quả so với khung chương trình tham chiếu.", "Số liệu tính trên học phần của chính chương trình này.", "Chỉ tính những dòng đối chiếu đã được duyệt."]} />
      </Typography.Text>
      {base &&
        (base.revision !== base.cloned_revision ||
          base.status === "ARCHIVED") && (
          <Alert
            type="info"
            showIcon
            title={`Phần chung ${base.code} v${base.version} đã thay đổi sau khi chép. CTĐT này không tự cập nhật; so sánh và tạo phiên bản mới nếu cần.`}
          />
        )}
    </Space>
  );
}

function ReconciliationCard({
  data,
  onOpenItems,
}: {
  data: Coverage;
  onOpenItems?: () => void;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const r = data.reconciliation;
  const rows = r.by_semester.map((s) => ({ ...s, label: `Kỳ ${s.semester}` }));
  // With nothing left to approve, the state tags and the per-semester chart would all say the same.
  const done = r.total > 0 && r.approved === r.total;
  return (
    <Card
      size="small"
      title="Đối chiếu học phần của phần đang xem"
      extra={
        !done && onOpenItems && (
          <Button onClick={onOpenItems}>Mở danh sách để đối chiếu</Button>
        )
      }
    >
      <Space orientation="vertical" className="w-full">
        {done ? (
          <Typography.Text>{`Đã duyệt đủ ${r.approved}/${r.total} học phần.`}</Typography.Text>
        ) : (
          <Space wrap>
            {reconciliationSeries.map((s) => (
              <Tag key={s.key}>
                <span
                  aria-hidden
                  style={{
                    display: "inline-block",
                    width: 8,
                    height: 8,
                    marginRight: 6,
                    borderRadius: 2,
                    background: s.color,
                  }}
                />
                {s.label}: {r[s.key]}
              </Tag>
            ))}
          </Space>
        )}
        <Typography.Text type="secondary">
          Loại đã duyệt:{" "}
          {Object.entries(r.by_type)
            .map(([type, n]) => `${mappingTypeLabels[type] ?? type} ${n}`)
            .join(" · ") || "chưa có"}
          {r.quick_candidates > 0 &&
            ` · ${r.quick_candidates} dòng trùng mã có thể duyệt nhanh`}
        </Typography.Text>
        {!done && (
          <>
            <Segmented
              value={view}
              onChange={(v) => setView(v as "chart" | "table")}
              options={[
                { value: "chart", label: "Biểu đồ" },
                { value: "table", label: "Bảng" },
              ]}
            />
            {view === "chart" ? (
              <figure
                className="dashboard-trend"
                aria-label="Trạng thái đối chiếu theo học kỳ"
              >
                <div className="dashboard-trend-plot" aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={rows}
                      margin={{ top: 16, right: 16, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid vertical={false} stroke="#eef0f3" />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: inkSecondary, fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        width={32}
                        tick={{ fill: inkSecondary, fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: "rgba(42, 120, 214, 0.08)" }}
                        content={({ active, payload }) => {
                          const row = payload?.[0]?.payload as
                            | (typeof rows)[number]
                            | undefined;
                          if (!active || !row) return null;
                          return (
                            <div className="dashboard-tooltip">
                              <strong>{row.label}</strong>
                              {reconciliationSeries.map((s) => (
                                <div key={s.key}>
                                  {s.label}: {row[s.key]}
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
                      {reconciliationSeries.map((s, i) => (
                        <Bar
                          key={s.key}
                          dataKey={s.key}
                          name={s.label}
                          stackId="status"
                          fill={s.color}
                          stroke="#fff"
                          strokeWidth={2}
                          maxBarSize={32}
                          radius={
                            i === reconciliationSeries.length - 1
                              ? [4, 4, 0, 0]
                              : undefined
                          }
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
                rowKey="semester"
                pagination={false}
                dataSource={rows}
                columns={[
                  { ...centerColumn, title: "Kỳ", dataIndex: "label" },
                  ...reconciliationSeries.map((s) => ({
                    ...wideNumberColumn, title: s.label,
                    dataIndex: s.key,
                  })),
                ]}
              />
            )}
          </>
        )}
        {r.differences.length > 0 && (
          <>
            <Typography.Title level={5}>
              Khác biệt với học phần khung đã duyệt ({r.differences.length})
            </Typography.Title>
            <Table
              size="small"
              rowKey="position"
              pagination={{ pageSize: 5, hideOnSinglePage: true }}
              dataSource={r.differences}
              scroll={{ x: 800 }}
              columns={[
                {
                  title: "Học phần CTĐT",
                  render: (_, d) => `${d.course_code} — ${d.course_name}`,
                },
                {
                  title: "Học phần khung",
                  render: (_, d) =>
                    `${d.framework_course_code} — ${d.framework_course_name}`,
                },
                {
                  ...numberColumn, title: "TC",
                  render: (_, d) =>
                    d.credits_differ
                      ? `${credits(d.credits)} / khung ${credits(d.framework_credits)}`
                      : credits(d.credits),
                },
                {
                  ...centerColumn, title: "Khác biệt",
                  filters: [
                    { value: "code", text: "Khác mã" },
                    { value: "credits", text: "Khác tín chỉ" },
                    { value: "name", text: "Khác tên" },
                  ],
                  onFilter: (value, d) =>
                    value === "code"
                      ? d.code_differs
                      : value === "credits"
                        ? d.credits_differ
                        : d.name_differs,
                  render: (_, d) => (
                    <Space size={4} wrap>
                      {d.code_differs && <Tag color="error">Khác mã</Tag>}
                      {d.credits_differ && (
                        <Tag color="warning">Khác tín chỉ</Tag>
                      )}
                      {d.name_differs && <Tag>Khác tên</Tag>}
                    </Space>
                  ),
                },
              ]}
            />
          </>
        )}
      </Space>
    </Card>
  );
}

export default function AppliedDashboard({
  versionId,
  revision,
  onOpenItems,
}: {
  versionId: number;
  revision: number;
  onOpenItems?: () => void;
}) {
  const [requirement, setRequirement] = useState<string>("ALL");
  const coverage = useQuery({
    queryKey: ["curriculum", "coverage", versionId, revision],
    queryFn: () => getCoverage(versionId),
  });
  if (coverage.isPending) return <Spin />;
  if (coverage.error)
    return <Alert type="error" title={errorMessage(coverage.error)} />;
  const data = coverage.data;
  if (data.status === "NO_FRAMEWORK")
    return (
      <Space orientation="vertical" className="w-full">
        <Alert
          type="warning"
          showIcon
          title="Chưa chọn khung tham chiếu nên chưa tính được tỷ lệ đáp ứng; chỉ có thống kê đối chiếu."
        />
        <ReconciliationCard data={data} onOpenItems={onOpenItems} />
      </Space>
    );
  const s = data.summary;
  const missing = data.missing.filter(
    (m) => requirement === "ALL" || m.requirement === requirement,
  );
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <Scope data={data} />
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={8}>
          <Card size="small">
            <Statistic
              title="Tỷ lệ tín chỉ đã có"
              value={credits(percent(s.covered_credits, s.target_credits))}
              suffix="%"
            />
            <Typography.Text type="secondary">
              {credits(s.covered_credits)} / {credits(s.target_credits)} TC
              tích lũy
              {s.potential_credits > s.covered_credits &&
                ` · ${credits(percent(s.potential_credits, s.target_credits))}% nếu duyệt đề xuất`}
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card size="small">
            <Statistic
              title="Học phần bắt buộc đã có"
              value={s.required_covered}
              suffix={`/ ${s.required_courses}`}
            />
            <Typography.Text type="secondary">
              {credits(s.required_covered_credits)} /{" "}
              {credits(s.required_credits)} TC · không tích lũy{" "}
              {s.non_accumulating_covered}/{s.non_accumulating_courses} học phần
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card size="small">
            <Statistic
              title="Nhóm tự chọn đạt tối thiểu"
              value={s.selections_met}
              suffix={`/ ${s.selections}`}
            />
            <Typography.Text type="secondary">
              Theo TC tối thiểu của khung
            </Typography.Text>
          </Card>
        </Col>
      </Row>

      <Card size="small" title="Mức đáp ứng khung chương trình">
        <Space orientation="vertical" className="w-full">
          <CreditProgress
            covered={s.covered_credits}
            potential={s.potential_credits}
            target={s.target_credits}
          />
          <Space size={4} wrap>
            <Tag color="green">Đã duyệt</Tag>
            <Tag color="blue">Thêm nếu duyệt đề xuất</Tag>
            <InfoHint text="Giáo dục thể chất và giáo dục quốc phòng là điều kiện riêng, không cộng vào tổng." />
          </Space>
          <Table<BlockRow>
            size="small"
            rowKey="key"
            pagination={false}
            dataSource={blockTree(data.blocks)}
            // The blocks that only hold other blocks start open; a block's courses open on demand.
            expandable={{
              defaultExpandedRowKeys: data.blocks.map((b) => b.parent).filter((code): code is string => Boolean(code)),
              expandRowByClick: true,
            }}
            scroll={{ x: 760 }}
            columns={[
              {
                title: "Khối kiến thức",
                // Plain inline text, so a long name wraps beside the expand button instead of dropping under it.
                render: (_, b) =>
                  isCourse(b) ? (
                    <>
                      {b.course_code} — {b.course_name} {b.is_elective && <Tag>Tự chọn</Tag>}
                      {b.is_addition && <Tag>Bổ sung</Tag>}
                    </>
                  ) : (
                    <>
                      <span>
                        <Typography.Text strong>{b.code}</Typography.Text> —{" "}
                        {b.name}
                      </span>{" "}
                      {b.is_non_accumulating && <Tag>Không tích lũy</Tag>}
                      {!!b.courses?.length && (
                        <Typography.Text type="secondary">· {b.courses.length} học phần</Typography.Text>
                      )}
                    </>
                  ),
              },
              {
                title: "Đáp ứng",
                width: 220,
                render: (_, b) =>
                  isCourse(b) ? null : b.is_out_of_scope ? (
                    <Typography.Text type="secondary">
                      Thuộc phần chuyên ngành
                    </Typography.Text>
                  ) : (
                    <CreditProgress
                      covered={b.covered_credits}
                      potential={b.potential_credits}
                      target={b.target_credits}
                    />
                  ),
              },
              {
                ...wideNumberColumn, title: "TC trong CTĐT / yêu cầu",
                render: (_, b) =>
                  isCourse(b)
                    ? credits(b.credits)
                    : b.is_out_of_scope
                      ? "—"
                      : `${credits(b.covered_credits)} / ${credits(b.target_credits)}`,
              },
              {
                ...wideNumberColumn, title: "HP bắt buộc",
                render: (_, b) =>
                  isCourse(b)
                    ? null
                    : b.is_out_of_scope || !b.required_courses
                      ? "—"
                      : `${b.required_covered} / ${b.required_courses}`,
              },
              {
                ...centerColumn, title: "Trạng thái",
                render: (_, b) =>
                  isCourse(b) ? (
                    b.is_covered ? (
                      <Tag color="success">Đã có</Tag>
                    ) : b.is_proposed ? (
                      <Tag color="gold">Có đề xuất chờ duyệt</Tag>
                    ) : (
                      <Tag color="warning">Còn thiếu</Tag>
                    )
                  ) : b.is_out_of_scope ? null : (
                    <MetTag
                      met={b.covered_credits >= b.target_credits}
                      unknown={b.target_credits === 0}
                    />
                  ),
              },
            ]}
          />
        </Space>
      </Card>

      <Card size="small" title="Mức đáp ứng nhóm tự chọn">
        <Table<SelectionProgress>
          size="small"
          rowKey="code"
          pagination={false}
          dataSource={data.selections}
          scroll={{ x: 760 }}
          locale={{ emptyText: <Empty description="Khung không có nhóm tự chọn cho phạm vi này" /> }}
          expandable={{
            rowExpandable: (g) => g.courses.length > 0,
            expandedRowRender: (g) => (
              <Space orientation="vertical" size={2}>
                {g.courses.map((c) => (
                  <span key={c.course_code}>
                    <Typography.Text code>{c.course_code}</Typography.Text>{" "}
                    {c.course_name} — {credits(c.credits)} TC
                    {c.is_addition && <Tag style={{ marginLeft: 8 }}>Bổ sung</Tag>}
                  </span>
                ))}
              </Space>
            ),
          }}
          columns={[
            {
              title: "Nhóm",
              render: (_, g) => (
                <span>
                  <Typography.Text strong>{g.code}</Typography.Text>
                  {g.name ? ` — ${g.name}` : ""}
                  {g.block_code &&
                    ` (khối ${data.blocks.find((b) => b.code === g.block_code)?.name ?? g.block_code})`}
                </span>
              ),
            },
            {
              title: "Đáp ứng",
              width: 220,
              render: (_, g) =>
                g.minimum_credits == null ? (
                  "—"
                ) : (
                  <CreditProgress
                    covered={g.covered_credits}
                    potential={g.potential_credits}
                    target={g.minimum_credits}
                  />
                ),
            },
            {
              ...wideNumberColumn, title: "TC trong CTĐT / tối thiểu",
              render: (_, g) =>
                `${credits(g.covered_credits)} / ${g.minimum_credits == null ? "chưa xác định" : credits(g.minimum_credits)}`,
            },
            {
              title: "Học phần đã có",
              render: (_, g) => {
                const additions = g.courses.filter((c) => c.is_addition).length;
                return `${g.courses.length - additions} / ${g.eligible_courses} trong khung${additions ? ` + ${additions} bổ sung` : ""}`;
              },
            },
            {
              ...centerColumn, title: "Trạng thái",
              render: (_, g) => (
                <MetTag
                  met={
                    g.minimum_credits != null &&
                    g.covered_credits >= g.minimum_credits
                  }
                  unknown={g.minimum_credits == null}
                />
              ),
            },
          ]}
        />
      </Card>

      {data.missing.length > 0 && (
        <Card
          size="small"
          title={`Học phần khung còn thiếu (${data.missing.length})`}
          extra={
            <Segmented
              value={requirement}
              onChange={(v) => setRequirement(String(v))}
              options={[
                { value: "ALL", label: "Tất cả" },
                { value: "REQUIRED", label: "Bắt buộc" },
                { value: "ELECTIVE", label: "Tự chọn" },
              ]}
            />
          }
        >
          <Table
            size="small"
            rowKey={(m) => `${m.selection_code ?? ""}-${m.course_code}`}
            dataSource={missing}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            scroll={{ x: 760 }}
            locale={{ emptyText: <Empty description="Đã đủ học phần khung" /> }}
            columns={[
              { title: "Mã", dataIndex: "course_code" },
              { title: "Tên học phần", dataIndex: "course_name" },
              { ...numberColumn, title: "TC", dataIndex: "credits", render: credits },
              { ...centerColumn, title: "Khối", dataIndex: "block_code" },
              {
                title: "Loại",
                render: (_, m) =>
                  m.requirement === "REQUIRED"
                    ? "Bắt buộc"
                    : `Tự chọn nhóm ${m.selection_code}`,
              },
              {
                title: "Đề xuất",
                render: (_, m) =>
                  m.is_proposed ? <Tag color="gold">Có đề xuất chờ duyệt</Tag> : "—",
              },
            ]}
          />
        </Card>
      )}

      {data.outside.length > 0 && (
        <Card
          size="small"
          title={`Học phần CTĐT ngoài khung hoặc chưa ánh xạ (${data.outside.length})`}
        >
          <Table
            size="small"
            rowKey="position"
            dataSource={data.outside}
            pagination={{ pageSize: 8, hideOnSinglePage: true }}
            scroll={{ x: 600 }}
            columns={[
              { ...centerColumn, title: "Kỳ", dataIndex: "semester" },
              {
                title: "Học phần",
                render: (_, o) => `${o.course_code} — ${o.course_name}`,
              },
              { ...numberColumn, title: "TC", dataIndex: "credits", render: credits },
              {
                ...centerColumn, title: "Tình trạng",
                render: (_, o) =>
                  o.selection_code ? (
                    <Tag color="blue">Bổ sung vào {o.selection_code}</Tag>
                  ) : (
                    <Tag>Chưa có đối chiếu được duyệt</Tag>
                  ),
              },
            ]}
          />
        </Card>
      )}

      <ReconciliationCard data={data} onOpenItems={onOpenItems} />
    </Space>
  );
}
