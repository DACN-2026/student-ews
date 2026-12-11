import {
  CheckCircleFilled,
  ExclamationCircleFilled,
} from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { Detail, Item, Version } from "./api";
import { planObligations } from "./PlanRegistration";
import { centerColumn, wideNumberColumn } from "../../shared/ui/columns";

// Categorical slots 1–3 of the dataviz reference palette (validated all-pairs on the light surface);
// every segment is also named by its label and the legend, so identity is never color alone.
export const obligationSeries = [
  { key: "mandatory", label: "Bắt buộc", color: "#2a78d6" },
  { key: "designated", label: "Tự chọn bắt buộc đăng ký", color: "#eb6834" },
  { key: "groups", label: "Tối thiểu nhóm tự chọn", color: "#1baf7a" },
] as const;

const sum = (items: Item[]) =>
  items.reduce((total, item) => total + item.credits, 0);
const near = (a: number, b: number) => Math.abs(a - b) < 0.001;

/** One stacked bar of the credits a student must register, split by obligation. */
function ObligationBar({
  values,
}: {
  values: Record<(typeof obligationSeries)[number]["key"], number>;
}) {
  const total = obligationSeries.reduce((t, s) => t + values[s.key], 0);
  if (total <= 0)
    return (
      <Typography.Text type="secondary">
        Không có tín chỉ tích lũy phải đăng ký.
      </Typography.Text>
    );
  return (
    <figure className="plan-obligation" aria-label="Cơ cấu tín chỉ phải đăng ký">
      <div className="plan-obligation-bar">
        {obligationSeries
          .filter((s) => values[s.key] > 0)
          .map((s) => (
            <Tooltip key={s.key} title={`${s.label}: ${values[s.key]} TC`}>
              <div
                className="plan-obligation-segment"
                style={{
                  flexGrow: values[s.key],
                  background: s.color,
                }}
              />
            </Tooltip>
          ))}
      </div>
      <figcaption className="plan-obligation-legend">
        {obligationSeries.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} />
            {s.label}: <strong>{values[s.key]} TC</strong>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <div>
      {ok ? (
        <Tag color="success" icon={<CheckCircleFilled />}>
          Đạt
        </Tag>
      ) : (
        <Tag color="warning" icon={<ExclamationCircleFilled />}>
          Cần xử lý
        </Tag>
      )}{" "}
      {children}
    </div>
  );
}

/** The default tab of a term plan (SPEC 20): its credit load, source check and readiness. */
export default function PlanTermOverview({
  detail,
  versions,
  onOpenTab,
}: {
  detail: Detail;
  versions: Version[];
  onOpenTab?: (key: string) => void;
}) {
  const d = detail.document;
  const totals = detail.totals;
  const matches = detail.plan_matches ?? [];
  const { mandatory, designated, groups, credits } = planObligations(d, totals);
  const confirmed = matches.filter((m) => m.status === "CONFIRMED").length;
  const unreconciled = matches.length - confirmed;
  const dataBlockers = detail.issues.filter(
    (i) => i.severity === "BLOCKER" && !i.key.startsWith("plan-match:"),
  );
  const openWarnings = detail.issues.filter(
    (i) => i.severity === "WARNING" && i.status === "OPEN",
  );
  const base = versions.find((v) => v.id === detail.version.base_id);
  const awaitingSubmission = detail.version.status === "DRAFT" || detail.version.status === "IN_REVIEW";

  // The source table of the term against what its rows add up to (SPEC 06 plan rules).
  const source = d.semester_summaries[0] as
    | Record<string, number | string | undefined>
    | undefined;
  const electiveGroups = d.selection_groups.filter((group) =>
    d.items.some(
      (item) =>
        item.selection_group === group.code && item.requirement === "ELECTIVE",
    ),
  );
  const computed = [
    { key: "offered", label: "Tổng TC cung cấp", source: source?.offered_credits_total, value: sum(d.items) },
    { key: "required", label: "Bắt buộc", source: source?.required_credits_total, value: sum(d.items.filter((i) => i.requirement === "REQUIRED")) },
    { key: "elective", label: "Tự chọn cung cấp", source: source?.elective_credits_offered_total, value: sum(d.items.filter((i) => i.requirement === "ELECTIVE")) },
    { key: "select", label: "Tự chọn phải chọn", source: source?.elective_credits_to_register, value: electiveGroups.reduce((t, g) => t + (g.minimum_credits ?? 0), 0) },
  ];
  const note = source?.selection_note;
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} xl={6}>
          <Card size="small">
            <Statistic
              title="TC phải đăng ký (tích lũy)"
              value={totals.to_register}
            />
            <Typography.Text type="secondary">
              Bắt buộc {credits.mandatory} · Tự chọn bắt buộc{" "}
              {credits.designated} · Tối thiểu nhóm {credits.groups}
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card size="small">
            <Statistic
              title="TC không tích lũy phải đăng ký"
              value={totals.to_register_non_accumulating}
            />
            <Typography.Text type="secondary">
              GDTC, GDQP-AN; không tính vào TC tích lũy
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card size="small">
            <Statistic title="Học phần trong kế hoạch" value={d.items.length} />
            <Typography.Text type="secondary">
              {mandatory.length} bắt buộc · {designated.length} tự chọn bắt
              buộc · {groups.length} nhóm tự chọn
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card size="small">
            <Statistic
              title="Đã đối chiếu với CTĐT"
              value={confirmed}
              suffix={`/ ${matches.length}`}
            />
            {unreconciled > 0 ? (
              <Button
                type="link"
                size="small"
                style={{ padding: 0 }}
                onClick={() => onOpenTab?.("reconcile")}
              >
                {unreconciled} dòng cần đối chiếu
              </Button>
            ) : (
              <Typography.Text type="secondary">
                Mọi dòng đã đối chiếu
              </Typography.Text>
            )}
          </Card>
        </Col>
      </Row>
      <Card size="small" title="Cơ cấu tín chỉ phải đăng ký">
        <ObligationBar values={credits} />
      </Card>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={awaitingSubmission ? 14 : 24}>
          <Card size="small" title="So với bảng tổng hợp trong văn bản" className="h-full">
            {source ? (
              <Space orientation="vertical" className="w-full">
                <Table
                  size="small"
                  rowKey="key"
                  pagination={false}
                  dataSource={computed}
                  columns={[
                    { title: "Chỉ tiêu", dataIndex: "label" },
                    {
                      ...wideNumberColumn, title: "Văn bản",
                      render: (_, row) => row.source ?? "—",
                    },
                    { ...wideNumberColumn, title: "Tính từ các dòng", dataIndex: "value" },
                    {
                      ...centerColumn, title: "",
                      width: 110,
                      render: (_, row) =>
                        row.source === undefined ? null : near(
                            Number(row.source),
                            row.value,
                          ) ? (
                          <Tag color="success" icon={<CheckCircleFilled />}>
                            Khớp
                          </Tag>
                        ) : (
                          <Tag
                            color="warning"
                            icon={<ExclamationCircleFilled />}
                          >
                            Lệch
                          </Tag>
                        ),
                    },
                  ]}
                />
                {note && (
                  <Typography.Text type="secondary">
                    Ghi chú văn bản: {String(note)}
                  </Typography.Text>
                )}
              </Space>
            ) : (
              <Typography.Text type="secondary">
                Văn bản kế hoạch không có bảng tổng hợp.
              </Typography.Text>
            )}
          </Card>
        </Col>
        {awaitingSubmission && (
          <Col xs={24} lg={10}>
            <Card size="small" title="Sẵn sàng trình duyệt" className="h-full">
              <Space orientation="vertical">
                <Check ok={unreconciled === 0}>
                  {unreconciled === 0
                    ? "Mọi dòng đã đối chiếu với CTĐT"
                    : `${unreconciled} dòng chưa đối chiếu với CTĐT`}
                </Check>
                <Check ok={dataBlockers.length === 0}>
                  {dataBlockers.length === 0
                    ? "Không có lỗi dữ liệu"
                    : `${dataBlockers.length} lỗi dữ liệu`}
                </Check>
                <Check ok={openWarnings.length === 0}>
                  {openWarnings.length === 0
                    ? "Cảnh báo đã được xác nhận"
                    : `${openWarnings.length} cảnh báo chưa xác nhận`}
                </Check>
                <Check ok={base?.status === "PUBLISHED"}>
                  CTĐT liên kết{" "}
                  {base ? `${base.code} v${base.version}` : "chưa chọn"}
                  {base && base.status !== "PUBLISHED" && " không còn hiệu lực"}
                </Check>
                {(dataBlockers.length > 0 || openWarnings.length > 0) && (
                  <Button
                    size="small"
                    onClick={() => onOpenTab?.("issues")}
                  >
                    Xem lỗi và cảnh báo
                  </Button>
                )}
              </Space>
            </Card>
          </Col>
        )}
      </Row>
    </Space>
  );
}
