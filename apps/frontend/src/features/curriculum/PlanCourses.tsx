import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  act,
  getTargets,
  getVersion,
  type Detail,
  type Document,
  type Item,
  type PlanMatch,
  type Totals,
} from "./api";
import { errorMessage } from "./CurriculumTables";
import { courseBaseCode, mappingTypeLabels } from "./QuickMapping";
import { centerColumn, numberColumn } from "../../shared/ui/columns";

const planMatchColors: Record<string, string> = {
  CONFIRMED: "green",
  CHANGED: "orange",
  NOT_FOUND: "error",
  AMBIGUOUS: "gold",
  UNAPPROVED: "default",
};
export const planMatchLabels: Record<string, string> = {
  CONFIRMED: "Đã đối chiếu",
  CHANGED: "Khác tên / tín chỉ",
  NOT_FOUND: "Chưa tìm thấy",
  AMBIGUOUS: "Nhiều dòng phù hợp",
  UNAPPROVED: "CTĐT chưa đối soát",
};
export function PlanSummary({
  document,
  matches,
  totals,
}: {
  document: Document;
  matches: PlanMatch[];
  totals?: Totals;
}) {
  const approved = matches.filter((m) => m.status === "CONFIRMED").length;
  return (
    <section
      className="framework-summary"
      aria-label="Thống kê kế hoạch học kỳ"
    >
      {[
        [
          "Học phần kế hoạch",
          document.items.length,
          "Số dòng của phần kế hoạch",
        ],
        ["Đã đối chiếu", approved, "Kế thừa hoặc xác nhận với CTĐT áp dụng"],
        [
          "Cần xử lý",
          document.items.length - approved,
          "Học phần còn khác biệt",
        ],
        [
          "TC phải đăng ký",
          totals?.to_register ?? "—",
          "Bắt buộc và tối thiểu các nhóm, chỉ tính TC tích lũy",
        ],
        [
          "TC tốt nghiệp",
          document.graduation_credits ?? "Chưa xác định",
          "Theo khung chương trình",
        ],
      ].map(([title, value, caption]) => (
        <div className="framework-summary-card" key={title}>
          <Typography.Text type="secondary">{title}</Typography.Text>
          <div style={{ fontSize: 28, fontWeight: 600 }}>{value}</div>
          <span className="framework-summary-caption">{caption}</span>
        </div>
      ))}
    </section>
  );
}

/**
 * Reconciliation of plan rows with the applied curriculum (SPEC 20): rows that still need a decision
 * come first, each with the curriculum course of the same code and what differs from it.
 */
export default function PlanCourses({
  document,
  matches,
  detail,
}: {
  document: Document;
  matches: PlanMatch[];
  detail?: Detail;
}) {
  const [semester, setSemester] = useState<number>();
  const pending = document.items.filter(
    (item) =>
      matches.find((m) => m.item_index === item.position)?.status !==
      "CONFIRMED",
  );
  const [scope, setScope] = useState<"pending" | "all">(
    pending.length && matches.length ? "pending" : "all",
  );
  const [selected, setSelected] = useState<number>();
  const [form] = Form.useForm();
  const client = useQueryClient();
  const baseID = detail?.version.base_id;
  const targets = useQuery({
    queryKey: ["curriculum", "targets", baseID],
    queryFn: () => getTargets(baseID!),
    enabled: !!baseID,
  });
  const base = useQuery({
    queryKey: ["curriculum", baseID],
    queryFn: () => getVersion(baseID!),
    enabled: !!baseID,
  });
  const mutation = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      act(detail!.version.id, {
        ...values,
        action: "plan_mapping",
        item_index: selected,
        expected_revision: detail!.version.revision,
      }),
    onSuccess: async () => {
      setSelected(undefined);
      await client.invalidateQueries({ queryKey: ["curriculum"] });
    },
  });
  const selectedRow = document.items.find((item) => item.position === selected);
  const requiredCount =
    selectedRow?.row_type === "GROUP_PLACEHOLDER"
      ? (selectedRow.member_codes?.length ?? 0)
      : 1;
  // Curriculum courses with the same code (a trailing D marks the same course) for a row.
  const candidates = (item: Item) => {
    const codes =
      item.row_type === "GROUP_PLACEHOLDER"
        ? (item.member_codes ?? [])
        : [item.course_code];
    return (targets.data ?? []).filter((t) =>
      codes.some(
        (code) => courseBaseCode(code) === courseBaseCode(t.course_code),
      ),
    );
  };
  const semesters = [...new Set(document.items.map((i) => i.semester))].sort(
    (a, b) => a - b,
  );
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <Space wrap>
        {matches.length > 0 && (
          <Segmented
            value={scope}
            onChange={(value) => setScope(value as "pending" | "all")}
            options={[
              { value: "pending", label: `Cần xử lý (${pending.length})` },
              { value: "all", label: `Tất cả (${document.items.length})` },
            ]}
          />
        )}
        {semesters.length > 1 && (
          <Select
            aria-label="Lọc học kỳ"
            allowClear
            placeholder="Tất cả học kỳ"
            value={semester}
            style={{ width: 200 }}
            onChange={setSemester}
            options={semesters.map((value) => ({
              value,
              label: `Học kỳ ${value}`,
            }))}
          />
        )}
      </Space>
      {scope === "pending" && !pending.length && (
        <Typography.Text type="secondary">
          Mọi dòng đã đối chiếu với CTĐT áp dụng.
        </Typography.Text>
      )}
      <Table<Item>
        rowKey="position"
        dataSource={(scope === "pending" ? pending : document.items)
          .filter((item) => !semester || item.semester === semester)
          .sort((a, b) => a.semester - b.semester || a.position - b.position)}
        pagination={false}
        scroll={{ x: 1000 }}
        columns={[
          ...(semesters.length > 1
            ? [{ ...numberColumn, title: "Kỳ", dataIndex: "semester", width: 60 }]
            : []),
          {
            title: "Học phần kế hoạch",
            render: (_, item) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text code>{item.course_code}</Typography.Text>
                <span>{item.course_name}</span>
              </Space>
            ),
          },
          { ...numberColumn, title: "TC", dataIndex: "credits", width: 60 },
          {
            ...centerColumn, title: "Đối chiếu",
            filters: Object.entries(planMatchLabels).map(([value, text]) => ({
              value,
              text,
            })),
            onFilter: (value, item) =>
              matches.find((m) => m.item_index === item.position)?.status ===
              value,
            render: (_, item) => {
              const match = matches.find((m) => m.item_index === item.position);
              return (
                <Space orientation="vertical" size={4}>
                  <Tag color={planMatchColors[match?.status ?? "NOT_FOUND"]}>
                    {planMatchLabels[match?.status ?? "NOT_FOUND"] ??
                      "Cần đối chiếu"}
                  </Tag>
                  {match?.status === "CONFIRMED" && (
                    <Typography.Text type="secondary">
                      {match.method === "MANUAL"
                        ? "Xác nhận thủ công"
                        : "Kế thừa CTĐT"}
                    </Typography.Text>
                  )}
                  {detail?.version.status === "DRAFT" && (
                    <Button
                      onClick={() => {
                        const found = candidates(item);
                        setSelected(item.position);
                        form.resetFields();
                        form.setFieldsValue({
                          applied_item_ids: match?.applied_item_ids.length
                            ? match.applied_item_ids
                            : found.length ===
                                (item.row_type === "GROUP_PLACEHOLDER"
                                  ? (item.member_codes?.length ?? 0)
                                  : 1)
                              ? found.map((t) => t.id)
                              : undefined,
                          evidence: match?.evidence,
                        });
                      }}
                    >
                      Đối chiếu
                    </Button>
                  )}
                </Space>
              );
            },
          },
          {
            title: "Học phần CTĐT áp dụng",
            render: (_, item) => {
              const match = matches.find((m) => m.item_index === item.position);
              if (match?.applied_courses.length)
                return (
                  <Space orientation="vertical" size={2}>
                    {match.applied_courses.map((course, index) => (
                      <span key={index}>
                        {course}{" "}
                        <Tag>
                          {mappingTypeLabels[match.mapping_types[index]] ??
                            "Đã duyệt"}
                        </Tag>
                      </span>
                    ))}
                  </Space>
                );
              const found = candidates(item);
              if (!found.length)
                return (
                  <Typography.Text type="secondary">
                    {detail ? "Không có học phần cùng mã trong CTĐT" : "—"}
                  </Typography.Text>
                );
              return (
                <Space orientation="vertical" size={2}>
                  {found.map((t) => (
                    <span key={t.id}>
                      <Typography.Text type="secondary">Cùng mã: </Typography.Text>
                      {t.course_code} — {t.course_name} ({Number(t.credits)} TC){" "}
                      {item.row_type !== "GROUP_PLACEHOLDER" &&
                        t.course_name !== item.course_name && (
                          <Tag color="orange">Khác tên</Tag>
                        )}
                      {Number(t.credits) !== item.credits && (
                        <Tag color="orange">
                          Khác TC: {item.credits} → {Number(t.credits)}
                        </Tag>
                      )}
                    </span>
                  ))}
                </Space>
              );
            },
          },
        ]}
      />
      <Modal
        open={selected !== undefined}
        title="Xác nhận đối chiếu học phần kế hoạch"
        okText="Xác nhận đối chiếu"
        onCancel={() => setSelected(undefined)}
        confirmLoading={mutation.isPending}
        onOk={() => {
          void form
            .validateFields()
            .then((values) => mutation.mutate(values))
            .catch(() => {});
        }}
      >
        <Typography.Paragraph>
          {selectedRow?.course_code} — {selectedRow?.course_name},{" "}
          {selectedRow?.credits} TC
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary">
          {selectedRow?.row_type === "GROUP_PLACEHOLDER"
            ? `Chọn đủ ${requiredCount} học phần tương ứng với các lựa chọn; tín chỉ của dòng nhóm chỉ tính một lần.`
            : "Xác nhận học phần CTĐT tương ứng cho khác biệt; căn cứ không bắt buộc. Học phần CTĐT phải đã được đối soát với khung."}
        </Typography.Paragraph>
        <Form form={form} layout="vertical">
          <Form.Item
            name="applied_item_ids"
            label="Học phần CTĐT áp dụng"
            rules={[
              { required: true },
              {
                validator: (_, values) =>
                  values?.length === requiredCount
                    ? Promise.resolve()
                    : Promise.reject(
                        new Error(`Chọn đúng ${requiredCount} học phần.`),
                      ),
              },
            ]}
          >
            <Select
              mode="multiple"
              style={{ minHeight: 32 }}
              showSearch
              optionFilterProp="label"
              loading={targets.isPending || base.isPending}
              options={(targets.data ?? []).map((t) => ({
                value: t.id,
                label: `${t.course_code} — ${t.course_name} (${t.credits} TC)`,
                disabled: !base.data?.mappings.some(
                  (m) =>
                    m.item_index === t.position &&
                    m.status === "CONFIRMED_EQUIVALENT",
                ),
              }))}
            />
          </Form.Item>
          <Form.Item name="evidence" label="Căn cứ xác nhận">
            <Input.TextArea />
          </Form.Item>
        </Form>
        {(mutation.error || targets.error || base.error) && (
          <Alert
            type="error"
            title={errorMessage(mutation.error ?? targets.error ?? base.error)}
          />
        )}
      </Modal>
    </Space>
  );
}
