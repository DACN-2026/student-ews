import {
  CheckCircleFilled,
  ExclamationCircleFilled,
} from "@ant-design/icons";
import { Button, Card, Space, Table, Tag, Typography } from "antd";
import type { Detail, Item, Version } from "./api";
import PlanRegistration from "./PlanRegistration";
import { wideNumberColumn } from "../../shared/ui/columns";

const sum = (items: Item[]) =>
  items.reduce((total, item) => total + item.credits, 0);
const near = (a: number, b: number) => Math.abs(a - b) < 0.001;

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

/** The default tab of a term plan (SPEC 20): readiness, source check and the courses to register. */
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
  const unreconciled = (detail.plan_matches ?? []).filter((m) => m.status !== "CONFIRMED").length;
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
  const compared = [
    { key: "offered", label: "Tổng TC cung cấp", source: source?.offered_credits_total, value: sum(d.items) },
    { key: "required", label: "Bắt buộc", source: source?.required_credits_total, value: sum(d.items.filter((i) => i.requirement === "REQUIRED")) },
    { key: "elective", label: "Tự chọn cung cấp", source: source?.elective_credits_offered_total, value: sum(d.items.filter((i) => i.requirement === "ELECTIVE")) },
    { key: "select", label: "Tự chọn phải chọn", source: source?.elective_credits_to_register, value: electiveGroups.reduce((t, g) => t + (g.minimum_credits ?? 0), 0) },
  ].filter((row) => row.source !== undefined);
  const differences = compared.filter((row) => !near(Number(row.source), row.value));
  const note = source?.selection_note ? `Ghi chú văn bản: ${String(source.selection_note)}` : "";
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      {awaitingSubmission && (
        <Card size="small" title="Sẵn sàng trình duyệt">
          <Space orientation="vertical">
            <Check ok={unreconciled === 0}>
              {unreconciled === 0 ? (
                "Mọi dòng đã đối chiếu với CTĐT"
              ) : (
                <Button type="link" style={{ padding: 0 }} onClick={() => onOpenTab?.("reconcile")}>
                  {unreconciled} dòng chưa đối chiếu với CTĐT
                </Button>
              )}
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
              <Button size="small" onClick={() => onOpenTab?.("issues")}>
                Xem lỗi và cảnh báo
              </Button>
            )}
          </Space>
        </Card>
      )}
      {differences.length > 0 && (
        <Card size="small" title="Lệch so với bảng tổng hợp trong văn bản">
          <Table
            size="small"
            rowKey="key"
            pagination={false}
            dataSource={differences}
            columns={[
              { title: "Chỉ tiêu", dataIndex: "label" },
              { ...wideNumberColumn, title: "Văn bản", dataIndex: "source" },
              { ...wideNumberColumn, title: "Tính từ các dòng", dataIndex: "value" },
            ]}
          />
          {note && <Typography.Text type="secondary">{note}</Typography.Text>}
        </Card>
      )}
      <PlanRegistration document={d} totals={detail.totals} />
      {compared.length > 0 && differences.length === 0 && (
        <Space size={4} wrap>
          <Typography.Text type="secondary">Khớp với bảng tổng hợp trong văn bản.</Typography.Text>
          {note && <Typography.Text type="secondary">{note}</Typography.Text>}
        </Space>
      )}
    </Space>
  );
}
