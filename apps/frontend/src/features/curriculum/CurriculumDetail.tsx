import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import PlanCourses from "./PlanCourses";
import PlanRegistration from "./PlanRegistration";
import PlanTermOverview from "./PlanTermOverview";
import PlanOverview from "./PlanOverview";
import AppliedTermPlans from "./AppliedTermPlans";
import AppliedDashboard from "./AppliedDashboard";
import QuickMapping, {
  mappingTypeLabels,
  mappingStatusColors,
  mappingStatusLabels,
} from "./QuickMapping";
import {
  appliedTabs,
  frameworkTabs,
  planTabs,
  planTrackLabels,
} from "./frameworkNavigation";
import type { ColumnsType } from "antd/es/table";
import {
  act,
  getTargets,
  getSuggestions,
  getHistory,
  getDiff,
  type Detail,
  type Version,
  type Item,
  type Issue,
} from "./api";
import {
  StatusTag,
  errorMessage,
  itemColumns,
  CurriculumSummary,
  IssueTable,
} from "./CurriculumTables";
import { useCan } from "../auth/session";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import { trackLabel } from "../progress/CurriculumProgressPage";
export default function VersionDetail({
  detail,
  versions,
  onEdit,
  onRevision,
  activeTab,
  onTabChange,
}: {
  detail: Detail;
  versions: Version[];
  onEdit: () => void;
  onRevision: () => void;
  activeTab?: string;
  onTabChange?: (key: string) => void;
}) {
  const canWrite = useCan("curriculum.write");
  const canReadLog = useCan("accounts.manage");
  const client = useQueryClient();
  const v = detail.version;
  const d = detail.document;
  const framework = versions.find((version) => version.id === v.framework_id);
  const appliedVersion = versions.find((version) => version.id === v.base_id);
  // A specialized applied curriculum records the common part it was cloned from (SPEC 18).
  const commonBase = d.kind === "APPLIED" ? appliedVersion : undefined;
  const currentCommon = versions.find(
    (other) =>
      d.kind === "APPLIED" &&
      v.specialization_id != null &&
      other.kind === "APPLIED" &&
      other.status === "PUBLISHED" &&
      other.specialization_id == null &&
      other.major_id === v.major_id &&
      other.cohort_id === v.cohort_id,
  );
  const compareWith = (id: number) => {
    setOther(id);
    onTabChange?.("diff");
  };
  const rulesDocument = d.kind === "APPLIED" ? framework?.document : d;
  const [issue, setIssue] = useState<Issue>();
  const [mapIndex, setMapIndex] = useState<number>();
  const [other, setOther] = useState<number>();
  const [resolutionForm] = Form.useForm();
  const [mappingForm] = Form.useForm();
  const mappingType = Form.useWatch("mapping_type", mappingForm);
  const selectionLabel = (code: string) => {
    const group = framework?.document.selection_groups.find(
      (g) => g.code === code,
    );
    const name =
      group?.name ??
      framework?.document.blocks.find((b) => b.code === group?.block_code)
        ?.name;
    return name ? `${code} — ${name}` : code;
  };
  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      act(v.id, { ...body, expected_revision: v.revision }),
    onSuccess: async () => {
      setIssue(undefined);
      setMapIndex(undefined);
      await client.invalidateQueries({ queryKey: ["curriculum"] });
    },
  });
  const targets = useQuery({
    queryKey: ["curriculum", "targets", v.framework_id],
    queryFn: () => getTargets(v.framework_id!),
    enabled: !!v.framework_id,
  });
  const suggestions = useQuery({
    queryKey: ["curriculum", "suggestions", v.id, v.revision],
    queryFn: () => getSuggestions(v.id),
    enabled: d.kind === "APPLIED",
  });
  const history = useQuery({
    queryKey: ["curriculum", "history", v.id, v.revision],
    queryFn: () => getHistory(v.id),
    enabled: canReadLog,
  });
  const diff = useQuery({
    queryKey: ["curriculum", "diff", v.id, other],
    queryFn: () => getDiff(v.id, other!),
    enabled: !!other,
  });
  const superseded = versions.filter(
    (other) =>
      d.kind !== "FRAMEWORK" &&
      other.kind === d.kind &&
      other.status === "PUBLISHED" &&
      other.id !== v.id &&
      other.major_id === v.major_id &&
      other.cohort_id === v.cohort_id &&
      (other.specialization_id ?? null) === (v.specialization_id ?? null) &&
      (other.academic_term_id ?? null) === (v.academic_term_id ?? null),
  );
  const workflows: Record<string, { action: string; label: string }[]> = {
    DRAFT: [{ action: "submit", label: "Trình duyệt" }],
    IN_REVIEW: [
      { action: "approve", label: "Phê duyệt" },
      { action: "return", label: "Trả về nháp" },
    ],
    APPROVED: [
      { action: "publish", label: "Công bố" },
      { action: "return", label: "Trả về nháp" },
    ],
    PUBLISHED: [{ action: "archive", label: "Lưu trữ" }],
  };
  const columns: ColumnsType<Item> = [
    ...itemColumns,
    ...(d.kind === "PLAN"
      ? [
          "theory_credits",
          "practice_credits",
          "exercise_credits",
          "major_assignment_credits",
          "continuous_assessment_percent",
          "final_exam_percent",
          "exam_format",
        ].map((field, n) => ({
          title: [
            "TC LT",
            "TC TH",
            "TC BT",
            "TC BTL",
            "% Quá trình",
            "% Thi",
            "Hình thức thi",
          ][n],
          ...(field === "exam_format" ? {} : numberColumn),
          render: (_: unknown, row: Item) =>
            row[field as keyof Item] == null
              ? "—"
              : String(row[field as keyof Item]),
        }))
      : d.kind === "APPLIED"
        ? ["LT", "TH"].map((field) => ({
            ...wideNumberColumn, title: `Số tiết ${field}`,
            render: (_: unknown, row: Item) =>
              row[field as keyof Item] == null
                ? "—"
                : String(row[field as keyof Item]),
          }))
        : []),
    ...(d.kind === "APPLIED"
      ? [
          {
            title: "Trạng thái duyệt",
            filters: Object.entries(mappingStatusLabels)
              .map(([value, text]) => ({ value, text }))
              .concat([{ value: "UNREVIEWED", text: "Chưa duyệt" }]),
            onFilter: (value: React.Key | boolean, item: Item) =>
              (detail.mappings.find((m) => m.item_index === item.position)
                ?.status ?? "UNREVIEWED") === value,
            render: (_: unknown, item: Item) => {
              const mapping = detail.mappings.find(
                (m) => m.item_index === item.position,
              );
              return (
                <Space>
                  <Tag color={mappingStatusColors[mapping?.status ?? ""]}>
                    {mappingStatusLabels[mapping?.status ?? ""] ?? "Chưa duyệt"}
                  </Tag>
                  {canWrite && v.status === "DRAFT" && (
                    <Button
                      onClick={() => {
                        setMapIndex(item.position);
                        mappingForm.resetFields();
                        mappingForm.setFieldsValue({
                          framework_item_id: mapping?.framework_item_id,
                          framework_selection_code:
                            mapping?.framework_selection_code,
                          mapping_type: mapping?.mapping_type ?? "SAME",
                          mapping_status:
                            mapping?.status ?? "CONFIRMED_EQUIVALENT",
                          evidence: mapping?.evidence,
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
            title: "Loại duyệt",
            filters: Object.entries(mappingTypeLabels).map(([value, text]) => ({
              value,
              text,
            })),
            onFilter: (value: React.Key | boolean, item: Item) =>
              detail.mappings.some(
                (m) =>
                  m.item_index === item.position && m.mapping_type === value,
              ),
            render: (_: unknown, item: Item) => {
              const mapping = detail.mappings.find(
                (m) => m.item_index === item.position,
              );
              return mapping
                ? (mappingTypeLabels[mapping.mapping_type] ?? "—")
                : "—";
            },
          },
          {
            title: "Học phần khung",
            render: (_: unknown, item: Item) => {
              const mapping = detail.mappings.find(
                (m) => m.item_index === item.position,
              );
              if (mapping?.framework_selection_code)
                return `Nhóm tự chọn ${selectionLabel(
                  mapping.framework_selection_code,
                )}`;
              const target = targets.data?.find(
                (t) => t.id === mapping?.framework_item_id,
              );
              return target
                ? `${target.course_code} — ${target.course_name}`
                : "—";
            },
          },
        ]
      : []),
  ];
  return (
    <Card
      className="catalog-card"
      // "HK1" in a plan's name is the semester number of the programme, not the school term HK01.
      title={`${d.kind === "PLAN" ? v.name.replace(/\bHK([1-9])\b/, "kỳ $1") : v.name} — phiên bản ${v.version}`}
      extra={<StatusTag status={v.status} />}
    >
      <Space direction="vertical" style={{ width: "100%" }}>
        <Descriptions
          size="small"
          items={[
            { key: "revision", label: "Lần cập nhật", children: v.revision },
            {
              key: "duration",
              label: "Thời lượng",
              children: `${d.duration_years} năm / ${d.semester_count} kỳ`,
            },
            {
              key: "framework",
              label:
                d.kind === "FRAMEWORK"
                  ? "Văn bản phê duyệt khung"
                  : "Khung tham chiếu",
              children:
                d.kind !== "FRAMEWORK"
                  ? framework
                    ? `${framework.name} — v${framework.version}`
                    : "Chưa chọn khung"
                  : d.framework_evidence || "Chưa có",
            },
            ...(d.kind === "APPLIED" && v.specialization_id != null
              ? [
                  {
                    key: "common-base",
                    label: "Phần chung dùng lại",
                    children: commonBase ? (
                      <Space size={4} wrap>
                        <span>
                          {commonBase.code} v{commonBase.version} — chép ở lần
                          cập nhật {d.base_revision ?? "?"}
                        </span>
                        <StatusTag status={commonBase.status} />
                        <Button size="small" onClick={() => compareWith(commonBase.id)}>
                          So sánh
                        </Button>
                        {currentCommon && currentCommon.id !== commonBase.id && (
                          <Button
                            size="small"
                            onClick={() => compareWith(currentCommon.id)}
                          >
                            So sánh với {currentCommon.code} v{currentCommon.version}
                          </Button>
                        )}
                      </Space>
                    ) : (
                      "Không dùng phần chung — chỉ gồm học phần đã nhập"
                    ),
                  },
                ]
              : []),
            ...(d.kind === "PLAN"
              ? [
                  {
                    key: "plan-term",
                    label: "Học kỳ",
                    children: d.semester
                      ? `Kỳ ${d.semester} — ${d.term_code} ${d.academic_year}`
                      : "Mô hình cũ, cần nhập lại",
                  },
                  {
                    key: "plan-part",
                    label: "Phần kế hoạch",
                    children:
                      planTrackLabels[d.plan_track ?? ""] ?? "Chưa xác định",
                  },
                  {
                    key: "applied",
                    label: "CTĐT áp dụng",
                    children: appliedVersion
                      ? `${appliedVersion.name} — v${appliedVersion.version}`
                      : "Chưa chọn",
                  },
                  ...(d.cloned_from
                    ? [
                        {
                          key: "cloned-from",
                          label: "Chép từ",
                          children: `${d.cloned_from.code} v${d.cloned_from.version} — lần cập nhật ${d.cloned_from.revision}`,
                        },
                      ]
                    : []),
                ]
              : []),
          ]}
        />
        <Space wrap>
          {canWrite && v.status === "DRAFT" && (
            <Button onClick={onEdit}>Chỉnh sửa nháp</Button>
          )}
          {canWrite && <Button onClick={onRevision}>Tạo phiên bản mới</Button>}
          {canWrite && (workflows[v.status] ?? []).map((w) => (
            <Button
              key={w.action}
              loading={mutation.isPending}
              onClick={() => {
                if (w.action === "publish" && superseded.length) {
                  Modal.confirm({
                    title:
                      d.kind === "PLAN"
                        ? "Thay thế kế hoạch đang hiệu lực?"
                        : "Thay thế CTĐT đang hiệu lực?",
                    content: `${d.kind === "PLAN" ? "Mỗi học kỳ của một CTĐT chỉ có một kế hoạch hiệu lực." : "Mỗi phạm vi chỉ có một CTĐT hiệu lực."} Công bố bản này sẽ lưu trữ: ${superseded.map((other) => `${other.code} v${other.version}`).join(", ")}.`,
                    okText: "Công bố và lưu trữ bản cũ",
                    onOk: () => mutation.mutateAsync({ action: w.action }),
                  });
                } else mutation.mutate({ action: w.action });
              }}
            >
              {w.label}
            </Button>
          ))}
          <a href={`/api/v1/curriculum/versions/${v.id}/export`}>Xuất JSON</a>
          <a href={`/api/v1/curriculum/versions/${v.id}/export?format=csv`}>
            Xuất CSV
          </a>
        </Space>
        {mutation.error && (
          <Alert type="error" title={errorMessage(mutation.error)} />
        )}
        {/* A term plan shows its figures in its own Tổng quan tab (SPEC 20). */}
        {(d.kind === "FRAMEWORK" || d.kind === "APPLIED") && (
          <CurriculumSummary
            document={d}
            approvedCount={
              d.items.filter(
                (item) =>
                  detail.mappings.some(
                    (m) =>
                      m.item_index === item.position &&
                      m.status === "CONFIRMED_EQUIVALENT",
                  ) &&
                  !detail.issues.some(
                    (issue) => issue.key === `mapping:${item.position}`,
                  ),
              ).length
            }
          />
        )}
        <Tabs
          activeKey={activeTab}
          onChange={onTabChange}
          items={[
            {
              key: "dashboard",
              label: appliedTabs.dashboard,
              children: (
                <AppliedDashboard
                  versionId={v.id}
                  revision={v.revision}
                  onOpenItems={onTabChange && (() => onTabChange("items"))}
                />
              ),
            },
            {
              key: "summary",
              label: planTabs.summary,
              children: (
                <PlanTermOverview
                  detail={detail}
                  versions={versions}
                  onOpenTab={onTabChange}
                />
              ),
            },
            {
              key: "items",
              label:
                d.kind === "PLAN"
                  ? `${planTabs.items} (${d.items.length})`
                  : `Học phần (${d.items.length})`,
              children:
                d.kind === "PLAN" ? (
                  <PlanRegistration document={d} totals={detail.totals} />
                ) : (
                  <>
                    {d.kind === "APPLIED" && v.status === "DRAFT" && (
                      <Space direction="vertical" style={{ marginBottom: 16 }}>
                        <QuickMapping
                          detail={detail}
                          targets={targets.data ?? []}
                          loading={mutation.isPending}
                          error={
                            mutation.error
                              ? errorMessage(mutation.error)
                              : undefined
                          }
                          onConfirm={(body) => mutation.mutateAsync(body)}
                        />
                        {targets.error && (
                          <Alert
                            type="error"
                            title={errorMessage(targets.error)}
                          />
                        )}
                      </Space>
                    )}
                    <Table
                      rowKey="position"
                      dataSource={d.items}
                      columns={columns}
                      scroll={{ x: 900 }}
                      pagination={{ pageSize: 15 }}
                    />
                  </>
                ),
            },
            {
              key: "blocks",
              label:
                d.kind === "APPLIED"
                  ? appliedTabs.blocks
                  : frameworkTabs.blocks,
              children: (
                <>
                  {rulesDocument && (
                    <Table
                      rowKey="code"
                      dataSource={rulesDocument?.blocks ?? []}
                      columns={[
                        { ...centerColumn, title: "Khối", dataIndex: "code" },
                        { ...centerColumn, title: "Khối cha", dataIndex: "parent" },
                        { title: "Tên", dataIndex: "name" },
                        { ...numberColumn, title: "TC yêu cầu", dataIndex: "required_credits" },
                      ]}
                    />
                  )}
                  <Table
                    rowKey="code"
                    dataSource={rulesDocument?.selection_groups ?? []}
                    columns={[
                      { ...centerColumn, title: "Nhóm", dataIndex: "code" },
                      { ...centerColumn, title: "Chuyên ngành", dataIndex: "track", render: (value: string | null) => value ? trackLabel[value] ?? value : "" },
                      {
                        ...numberColumn, title: "TC tối thiểu",
                        dataIndex: "minimum_credits",
                        render: (n: number | null) => n ?? "Chưa xác minh",
                      },
                      {
                        title: "Học phần được chọn",
                        dataIndex: "eligible_course_codes",
                        render: (codes: string[] | null, group) => (
                          <Space orientation="vertical" size={4}>
                            {(codes ?? []).map((code, index) => {
                              const names = [
                                ...new Set(
                                  (rulesDocument?.items ?? [])
                                    .filter(
                                      (item) =>
                                        item.course_code === code &&
                                        (!group.track ||
                                          !item.track ||
                                          item.track === group.track),
                                    )
                                    .map((item) => item.course_name),
                                ),
                              ];
                              return (
                                <span key={`${code}-${index}`}>
                                  <Typography.Text code>{code}</Typography.Text>{" "}
                                  —{" "}
                                  {names.length
                                    ? names.join(" / ")
                                    : "Chưa có tên học phần"}
                                </span>
                              );
                            })}
                          </Space>
                        ),
                      },
                    ]}
                  />
                </>
              ),
            },
            {
              key: "reconcile",
              label: `${planTabs.reconcile} (${(detail.plan_matches ?? []).filter((m) => m.status !== "CONFIRMED").length})`,
              children: (
                <PlanCourses
                  document={d}
                  matches={detail.plan_matches ?? []}
                  detail={detail}
                />
              ),
            },
            {
              key: "issues",
              label: `${d.kind === "PLAN" ? planTabs.issues : "Đối chiếu"} (${detail.issues.filter((i) => i.status === "OPEN").length})`,
              children: (
                <>
                  <IssueTable
                    issues={detail.issues}
                    resolve={
                      v.status === "DRAFT"
                        ? (i) => {
                            resolutionForm.resetFields();
                            setIssue(i);
                          }
                        : undefined
                    }
                  />
                </>
              ),
            },
            {
              key: "term-plans",
              label: appliedTabs["term-plans"],
              children: (
                <AppliedTermPlans
                  curriculum={v}
                  versions={versions}
                  canWrite={canWrite}
                />
              ),
            },
            {
              key: "plans",
              label:
                d.kind === "PLAN"
                  ? "Tổng hợp tín chỉ"
                  : d.kind === "APPLIED"
                    ? appliedTabs.plans
                    : frameworkTabs.plans,
              children: (
                <Table
                  rowKey={(r) => `${r.semester}-${r.specialization}`}
                  dataSource={d.semester_summaries ?? []}
                  columns={[
                    { ...numberColumn, title: "Kỳ", dataIndex: "semester" },
                    { ...centerColumn, title: "Năm học", dataIndex: "academic_year" },
                    { ...centerColumn, title: "Nhánh", dataIndex: "specialization" },
                    {
                      ...wideNumberColumn, title: "TC cung cấp (theo văn bản)",
                      dataIndex: "offered_credits_total",
                    },
                    ...(d.kind === "PLAN"
                      ? [
                          {
                            ...wideNumberColumn, title: "TC bắt buộc (theo văn bản)",
                            dataIndex: "required_credits_total",
                          },
                          {
                            ...wideNumberColumn, title: "TC tự chọn cung cấp (theo văn bản)",
                            dataIndex: "elective_credits_offered_total",
                          },
                        ]
                      : []),
                    {
                      ...wideNumberColumn, title: "TC phải chọn",
                      dataIndex: "elective_credits_to_register",
                    },
                    ...(d.kind === "PLAN"
                      ? []
                      : [
                          {
                            ...wideNumberColumn, title: "TC đăng ký (theo văn bản)",
                            dataIndex:
                              "total_credits_to_register_excluding_non_accumulating",
                          },
                        ]),
                  ]}
                />
              ),
            },
            {
              key: "overview",
              label: "Toàn khóa",
              children: <PlanOverview versions={versions} current={v} />,
            },
            {
              key: "diff",
              label: "So sánh phiên bản",
              children: (
                <>
                  <Select
                    placeholder="Chọn phiên bản đối chiếu"
                    style={{ width: 350, maxWidth: "100%" }}
                    value={other}
                    onChange={setOther}
                    options={versions
                      .filter(
                        (r) =>
                          (r.kind === v.kind ||
                            (v.kind === "PLAN" && r.kind === "APPLIED")) &&
                          r.id !== v.id,
                      )
                      .map((r) => ({
                        value: r.id,
                        label: `${r.code} — v${r.version}`,
                      }))}
                  />
                  {diff.error && (
                    <Alert type="error" title={errorMessage(diff.error)} />
                  )}
                  <Table
                    rowKey={(_, n) => String(n)}
                    dataSource={diff.data}
                    columns={[
                      { title: "Thay đổi", dataIndex: "change" },
                      {
                        title: "Trước",
                        dataIndex: "before",
                        render: (item: Item | undefined) =>
                          item &&
                          `${item.course_code} — ${item.course_name}, kỳ ${item.semester}, ${item.credits} TC`,
                      },
                      {
                        title: "Sau",
                        dataIndex: "after",
                        render: (item: Item | undefined) =>
                          item &&
                          `${item.course_code} — ${item.course_name}, kỳ ${item.semester}, ${item.credits} TC`,
                      },
                    ]}
                  />
                </>
              ),
            },
            {
              key: "history",
              label: "Lịch sử",
              children: (
                <Table
                  rowKey="id"
                  dataSource={history.data}
                  columns={[
                    { ...centerColumn, title: "Thao tác", dataIndex: "action" },
                    { title: "Người thực hiện", dataIndex: "admin_id" },
                    { ...centerColumn, title: "Thời điểm", dataIndex: "occurred_at" },
                  ]}
                />
              ),
            },
          ].filter(
            (tab) =>
              (canReadLog || tab.key !== "history") &&
              (d.kind === "APPLIED" ||
                (tab.key !== "dashboard" && tab.key !== "term-plans")) &&
              // Term plans: their own overview replaces the source summary tab (SPEC 20).
              (d.kind === "PLAN"
                ? tab.key !== "plans"
                : tab.key !== "summary" && tab.key !== "reconcile") &&
              (d.kind === "PLAN" ? tab.key !== "blocks" : tab.key !== "overview"),
          )}
        />
      </Space>
      <Modal
        open={!!issue}
        title="Xác nhận cảnh báo"
        confirmLoading={mutation.isPending}
        onCancel={() => setIssue(undefined)}
        onOk={() =>
          resolutionForm.validateFields().then((values) =>
            mutation.mutate({
              ...values,
              action: "resolve",
              issue_key: issue!.key,
            }),
          )
        }
      >
        <Typography.Paragraph>{issue?.message}</Typography.Paragraph>
        <Form form={resolutionForm} layout="vertical">
          <Form.Item
            name="reason"
            label="Lý do"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea />
          </Form.Item>
          <Form.Item name="evidence" label="Văn bản / căn cứ xác nhận">
            <Input />
          </Form.Item>
        </Form>
        {mutation.error && (
          <Alert type="error" title={errorMessage(mutation.error)} />
        )}
      </Modal>
      <Modal
        open={mapIndex !== undefined}
        title="Ánh xạ học phần với khung"
        confirmLoading={mutation.isPending}
        onCancel={() => setMapIndex(undefined)}
        onOk={() =>
          mappingForm.validateFields().then((values) =>
            mutation.mutate({
              ...values,
              action: "mapping",
              item_index: mapIndex,
            }),
          )
        }
      >
        <Typography.Paragraph>
          {mapIndex !== undefined &&
            d.items.find((item) => item.position === mapIndex)?.course_name}
        </Typography.Paragraph>
        <Form form={mappingForm} layout="vertical">
          <Form.Item name="mapping_type" label="Loại">
            <Select
              options={Object.entries(mappingTypeLabels).map(
                ([value, label]) => ({ value, label }),
              )}
            />
          </Form.Item>
          {mappingType === "ADDITION" ? (
            <Form.Item
              name="framework_selection_code"
              label="Nhóm tự chọn của khung"
              extra="Chỉ dùng cho học phần tự chọn mới, không có trong khung."
              rules={[{ required: true }]}
            >
              <Select
                options={(framework?.document.selection_groups ?? []).map(
                  (g) => ({ value: g.code, label: selectionLabel(g.code) }),
                )}
              />
            </Form.Item>
          ) : (
            <Form.Item
              name="framework_item_id"
              label="Học phần khung"
              rules={[{ required: true }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                options={(targets.data ?? []).map((t) => ({
                  value: t.id,
                  label: `${t.course_code} — ${t.course_name} ${t.track ? trackLabel[t.track] ?? t.track : ""}`,
                }))}
              />
            </Form.Item>
          )}
          <Form.Item name="mapping_status" label="Trạng thái">
            <Select
              options={[
                { value: "POSSIBLE_MATCH", label: "Đề xuất" },
                { value: "CONFIRMED_EQUIVALENT", label: "Duyệt" },
                { value: "REJECTED", label: "Từ chối" },
              ]}
            />
          </Form.Item>
          <Form.Item name="evidence" label="Căn cứ quyết định">
            <Input.TextArea />
          </Form.Item>
        </Form>
        <Typography.Text>Gợi ý chỉ để đối chiếu:</Typography.Text>
        {(suggestions.data ?? [])
          .filter((s) => s.item_index === mapIndex)
          .map((s) => (
            <Button
              key={s.framework_item_id}
              onClick={() =>
                mappingForm.setFieldValue(
                  "framework_item_id",
                  s.framework_item_id,
                )
              }
            >
              {s.framework_course_code} — {s.framework_course_name}
            </Button>
          ))}
        {(targets.error || mutation.error) && (
          <Alert
            type="error"
            title={errorMessage(targets.error ?? mutation.error)}
          />
        )}
      </Modal>
    </Card>
  );
}
