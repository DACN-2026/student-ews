import { useState } from "react";
import {
  Space,
  Input,
  InputNumber,
  Button,
  Select,
  Table,
  Form,
  Modal,
  Checkbox,
} from "antd";
import type { Document, Block, Item, Selection } from "./api";
import { itemColumns } from "./CurriculumTables";
import {
  groupOffered,
  groupTypeLabels,
  RegistrationTag,
  registrationRuleLabels,
} from "./PlanRegistration";
import { centerColumn, numberColumn } from "../../shared/ui/columns";
import { trackLabel } from "../progress/CurriculumProgressPage";
export default function DocumentEditor({
  value,
  onChange,
  disabled,
  hideMetadata = false,
}: {
  value: Document;
  onChange: (v: Document) => void;
  disabled: boolean;
  hideMetadata?: boolean;
}) {
  const [editing, setEditing] = useState<number>();
  const [form] = Form.useForm();
  const editingGroup = Form.useWatch("selection_group", form);
  const group = value.selection_groups?.find((g) => g.code === editingGroup);
  // A group whose minimum equals its offer leaves no choice; the server keeps these rows mandatory.
  const fullGroup =
    !!group &&
    !!group.minimum_credits &&
    group.minimum_credits === groupOffered(value, group.code);
  return (
    <Space direction="vertical" style={{ width: "100%" }}>
      {!hideMetadata && (
        <Space wrap>
          <Input
            aria-label="Mã chương trình"
            placeholder="Mã chương trình"
            value={value.code}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, code: e.target.value })}
          />
          <Input
            aria-label="Tên chương trình"
            placeholder="Tên chương trình"
            value={value.name}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
          {!hideMetadata && value.kind !== "APPLIED" && (
            <>
              <InputNumber
                aria-label="Số học kỳ"
                min={1}
                max={20}
                value={value.semester_count}
                disabled={disabled}
                onChange={(n) => onChange({ ...value, semester_count: n ?? 9 })}
              />
              <Input
                aria-label={
                  value.kind === "FRAMEWORK"
                    ? "Văn bản phê duyệt khung"
                    : "Căn cứ áp dụng khung"
                }
                placeholder={
                  value.kind === "FRAMEWORK"
                    ? "Văn bản phê duyệt khung (không bắt buộc)"
                    : "Căn cứ áp dụng khung (không bắt buộc)"
                }
                value={value.framework_evidence}
                disabled={disabled}
                onChange={(e) =>
                  onChange({ ...value, framework_evidence: e.target.value })
                }
              />
            </>
          )}
        </Space>
      )}
      {value.kind !== "APPLIED" && (
        <>
          <Space wrap hidden={value.kind === "PLAN"}>
            <InputNumber
              aria-label="Thời lượng năm"
              min={0.5}
              step={0.5}
              value={value.duration_years}
              disabled={disabled}
              onChange={(n) => onChange({ ...value, duration_years: n ?? 4 })}
            />
            <InputNumber
              aria-label="Tín chỉ tốt nghiệp"
              placeholder="TC tốt nghiệp"
              min={0}
              value={value.graduation_credits}
              disabled={disabled}
              onChange={(n) => onChange({ ...value, graduation_credits: n })}
            />
            <Select
              aria-label="Nhánh khung CDIO"
              allowClear
              placeholder="Nhánh khung CDIO"
              value={value.framework_track || undefined}
              disabled={disabled}
              style={{ width: 220 }}
              onChange={(track) =>
                onChange({ ...value, framework_track: track ?? "" })
              }
              options={[
                { value: "SOFTWARE_ENGINEERING", label: "Kỹ thuật phần mềm" },
                { value: "NETWORK", label: "Mạng máy tính" },
              ]}
            />
          </Space>
          <RuleEditor value={value} onChange={onChange} disabled={disabled} />
        </>
      )}
      <Button
        disabled={disabled}
        onClick={() => {
          setEditing(-1);
          form.resetFields();
          form.setFieldsValue({
            semester: value.semester ?? 1,
            track: value.plan_track,
            requirement: "REQUIRED",
            credits: 3,
            is_non_accumulating: false,
          });
        }}
      >
        Thêm học phần
      </Button>
      <Table
        rowKey="position"
        dataSource={value.items}
        pagination={{ pageSize: 5 }}
        columns={[
          ...(value.kind === "APPLIED"
            ? itemColumns.filter(
                (column) =>
                  !("dataIndex" in column) ||
                  // A clone of the common part shows where each row comes from (SPEC 18).
                  !["block_code", "track"]
                    .concat(value.strategy === "CLONE_REPLACE" ? [] : ["origin"])
                    .includes(String(column.dataIndex)),
              )
            : value.kind === "PLAN"
              ? [
                  ...itemColumns.filter(
                    (column) =>
                      !("dataIndex" in column) ||
                      !["block_code", "track", "origin", "semester"].includes(
                        String(column.dataIndex),
                      ),
                  ),
                  {
                    title: "Đăng ký",
                    render: (_: unknown, item: Item) => (
                      <RegistrationTag item={item} />
                    ),
                  },
                  { ...centerColumn, title: "Nhóm", dataIndex: "selection_group" },
                ]
              : itemColumns),
          {
            ...centerColumn, title: "",
            render: (_, item) => (
              <Space>
                <Button
                  disabled={disabled}
                  onClick={() => {
                    const index = value.items.indexOf(item);
                    setEditing(index);
                    form.resetFields();
                    form.setFieldsValue(value.items[index]);
                  }}
                >
                  Sửa
                </Button>
                <Button
                  danger
                  disabled={disabled}
                  onClick={() =>
                    onChange({
                      ...value,
                      items: value.items
                        .filter((r) => r !== item)
                        .map((r, i) => ({ ...r, position: i })),
                    })
                  }
                >
                  Xóa
                </Button>
              </Space>
            ),
          },
        ]}
        scroll={{ x: 1000 }}
      />
      <Modal
        open={editing !== undefined}
        title="Học phần trong chương trình"
        onCancel={() => setEditing(undefined)}
        onOk={() =>
          form.validateFields().then((fields) => {
            const items = [...value.items];
            const item = {
              ...(editing === -1 ? { origin: "DIRECT" } : items[editing!]),
              ...fields,
            };
            // An edited copy of a common row belongs to this curriculum from now on.
            const prior = editing === -1 ? undefined : items[editing!];
            if (
              prior?.origin === "INHERITED" &&
              Object.keys(fields).some(
                (key) =>
                  fields[key] !== prior[key as keyof typeof prior],
              )
            )
              item.origin = "ADJUSTED";
            if (editing === -1) items.push(item);
            else items[editing!] = item;
            onChange({
              ...value,
              items: items.map((r, i) => ({ ...r, position: i })),
            });
            setEditing(undefined);
          })
        }
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="course_code"
            label="Mã"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="course_name"
            label="Tên"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="semester" label="Kỳ" hidden={value.kind === "PLAN"}>
            <InputNumber
              min={1}
              max={value.kind === "APPLIED" ? 20 : value.semester_count}
            />
          </Form.Item>
          <Form.Item
            name="credits"
            label="Tín chỉ"
            rules={[{ required: true }]}
          >
            <InputNumber min={0} step={0.5} />
          </Form.Item>
          <Form.Item name="requirement" label="Yêu cầu">
            <Select
              options={[
                { value: "REQUIRED", label: "Bắt buộc" },
                { value: "ELECTIVE", label: "Tự chọn" },
              ]}
            />
          </Form.Item>
          {value.kind === "PLAN" && (
            <>
              <Form.Item name="selection_group" label="Nhóm tự chọn">
                <Select
                  allowClear
                  options={(value.selection_groups ?? []).map((g) => ({
                    value: g.code,
                    label: g.name || g.code,
                  }))}
                />
              </Form.Item>
              <Form.Item
                name="registration_rule"
                label="Nghĩa vụ đăng ký"
                extra={
                  fullGroup
                    ? "Nhóm yêu cầu toàn bộ tín chỉ cung cấp nên mọi môn đều bắt buộc đăng ký."
                    : undefined
                }
              >
                <Select
                  allowClear
                  disabled={fullGroup}
                  placeholder="Theo phân loại và nhóm"
                  options={Object.entries(registrationRuleLabels).map(
                    ([ruleValue, label]) => ({ value: ruleValue, label }),
                  )}
                />
              </Form.Item>
              <Form.Item name="registration_note" label="Ghi chú đăng ký">
                <Input />
              </Form.Item>
              {[
                ["theory_credits", "TC lý thuyết"],
                ["practice_credits", "TC thực hành"],
                ["exercise_credits", "TC bài tập"],
                ["major_assignment_credits", "TC bài tập lớn"],
                ["continuous_assessment_percent", "% kiểm tra"],
                ["final_exam_percent", "% thi cuối kỳ"],
                ["credits_counted_toward_graduation", "TC tính tốt nghiệp"],
              ].map(([field, label]) => (
                <Form.Item key={field} name={field} label={label}>
                  <InputNumber min={0} />
                </Form.Item>
              ))}
              <Form.Item name="exam_format" label="Hình thức thi">
                <Input />
              </Form.Item>
            </>
          )}
          {value.kind === "APPLIED" && (
            <>
              <Form.Item name="theory_periods" label="Số tiết lý thuyết">
                <InputNumber min={0} />
              </Form.Item>
              <Form.Item name="practice_periods" label="Số tiết thực hành">
                <InputNumber min={0} />
              </Form.Item>
            </>
          )}
          {value.kind === "FRAMEWORK" && (
            <>
              <Form.Item name="block_code" label="Khối">
                <Input />
              </Form.Item>
              <Form.Item name="track" label="Chuyên ngành">
                <Input />
              </Form.Item>
            </>
          )}
          <Form.Item name="is_non_accumulating" valuePropName="checked">
            <Checkbox>Không tính vào tín chỉ tốt nghiệp</Checkbox>
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}

function RuleEditor({
  value,
  onChange,
  disabled,
}: {
  value: Document;
  onChange: (d: Document) => void;
  disabled: boolean;
}) {
  const [mode, setMode] = useState<"block" | "selection">();
  const [index, setIndex] = useState(-1);
  const [form] = Form.useForm();
  function edit(kind: "block" | "selection", rowIndex: number) {
    form.resetFields();
    setMode(kind);
    setIndex(rowIndex);
    const row =
      kind === "block"
        ? value.blocks?.[rowIndex]
        : value.selection_groups?.[rowIndex];
    form.setFieldsValue(row ?? {});
    if (kind === "selection" && row && "eligible_course_codes" in row)
      form.setFieldValue("eligible", row.eligible_course_codes?.join(", "));
  }
  return (
    <Space direction="vertical" style={{ width: "100%" }}>
      <Space>
        {value.kind !== "PLAN" && (
          <Button disabled={disabled} onClick={() => edit("block", -1)}>
            Thêm khối kiến thức
          </Button>
        )}
        <Button disabled={disabled} onClick={() => edit("selection", -1)}>
          Thêm nhóm tự chọn
        </Button>
      </Space>
      <Table<Block>
        size="small"
        rowKey="code"
        style={value.kind === "PLAN" ? { display: "none" } : undefined}
        dataSource={value.blocks ?? []}
        pagination={{ pageSize: 5 }}
        columns={[
          { ...centerColumn, title: "Khối", dataIndex: "code" },
          { ...centerColumn, title: "Cha", dataIndex: "parent" },
          { title: "Tên", dataIndex: "name" },
          { ...numberColumn, title: "TC yêu cầu", dataIndex: "required_credits" },
          {
            ...centerColumn, title: "",
            render: (_, r) => (
              <Space>
                <Button
                  disabled={disabled}
                  onClick={() => edit("block", value.blocks.indexOf(r))}
                >
                  Sửa
                </Button>
                <Button
                  disabled={disabled}
                  danger
                  onClick={() =>
                    onChange({
                      ...value,
                      blocks: value.blocks.filter((b) => b !== r),
                    })
                  }
                >
                  Xóa
                </Button>
              </Space>
            ),
          },
        ]}
      />
      <Table<Selection>
        size="small"
        rowKey="code"
        dataSource={value.selection_groups ?? []}
        pagination={{ pageSize: 5 }}
        columns={[
          { ...centerColumn, title: "Nhóm", dataIndex: "code" },
          ...(value.kind === "PLAN"
            ? [
                { title: "Tên", dataIndex: "name" },
                {
                  title: "Loại",
                  dataIndex: "group_type",
                  render: (type: string) => groupTypeLabels[type] ?? type,
                },
                {
                  ...numberColumn, title: "TC cung cấp",
                  render: (_: unknown, r: Selection) =>
                    groupOffered(value, r.code),
                },
              ]
            : [{ ...centerColumn, title: "Nhánh", dataIndex: "track", render: (value: string | null) => value ? trackLabel[value] ?? value : "" }]),
          {
            ...numberColumn, title: "TC tối thiểu",
            dataIndex: "minimum_credits",
            render: (n: number | null) => n ?? "Chưa xác minh",
          },
          {
            ...centerColumn, title: "",
            render: (_, r) => (
              <Space>
                <Button
                  disabled={disabled}
                  onClick={() =>
                    edit("selection", value.selection_groups.indexOf(r))
                  }
                >
                  Sửa
                </Button>
                <Button
                  disabled={disabled}
                  danger
                  onClick={() =>
                    onChange({
                      ...value,
                      selection_groups: value.selection_groups.filter(
                        (g) => g !== r,
                      ),
                    })
                  }
                >
                  Xóa
                </Button>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        open={!!mode}
        title={mode === "block" ? "Khối kiến thức" : "Nhóm tự chọn"}
        onCancel={() => setMode(undefined)}
        onOk={() =>
          form.validateFields().then((fields) => {
            if (mode === "block") {
              const rows = [...(value.blocks ?? [])];
              const row = {
                ...fields,
                required_credits: fields.required_credits ?? null,
              };
              if (index < 0) rows.push(row);
              else rows[index] = row;
              onChange({ ...value, blocks: rows });
            } else {
              const { eligible, ...rest } = fields;
              const rows = [...(value.selection_groups ?? [])];
              const row = {
                ...rest,
                minimum_credits: fields.minimum_credits ?? null,
                eligible_course_codes: String(eligible ?? "")
                  .split(",")
                  .map((v) => v.trim())
                  .filter(Boolean),
              };
              if (index < 0) rows.push(row);
              else rows[index] = row;
              onChange({ ...value, selection_groups: rows });
            }
            setMode(undefined);
          })
        }
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="code"
            label="Mã"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input />
          </Form.Item>
          {mode === "block" ? (
            <>
              <Form.Item name="parent" label="Khối cha">
                <Input />
              </Form.Item>
              <Form.Item
                name="name"
                label="Tên"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input />
              </Form.Item>
              <Form.Item name="required_credits" label="TC yêu cầu">
                <InputNumber min={0} />
              </Form.Item>
              <Form.Item name="is_non_accumulating" valuePropName="checked">
                <Checkbox>Điều kiện hoàn thành, không cộng tốt nghiệp</Checkbox>
              </Form.Item>
            </>
          ) : value.kind === "PLAN" ? (
            <>
              <Form.Item
                name="name"
                label="Tên nhóm"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name="group_type"
                label="Loại nhóm"
                rules={[{ required: true }]}
              >
                <Select
                  options={Object.entries(groupTypeLabels).map(
                    ([type, label]) => ({ value: type, label }),
                  )}
                />
              </Form.Item>
              <Form.Item
                name="minimum_credits"
                label="TC tối thiểu sinh viên phải đăng ký"
                rules={[{ required: true }]}
              >
                <InputNumber min={0} step={0.5} />
              </Form.Item>
            </>
          ) : (
            <>
              {value.kind === "APPLIED" && (
                <>
                  <Form.Item name="theory_periods" label="Số tiết lý thuyết">
                    <InputNumber min={0} />
                  </Form.Item>
                  <Form.Item name="practice_periods" label="Số tiết thực hành">
                    <InputNumber min={0} />
                  </Form.Item>
                </>
              )}
              <Form.Item name="block_code" label="Khối">
                <Input />
              </Form.Item>
              <Form.Item name="track" label="Nhánh chuyên ngành">
                <Input />
              </Form.Item>
              <Form.Item name="semester" label="Học kỳ (nhóm theo kỳ)">
                <InputNumber min={1} max={value.semester_count} />
              </Form.Item>
              <Form.Item
                name="minimum_credits"
                label="TC tối thiểu (để trống nếu chưa xác minh)"
              >
                <InputNumber min={0} />
              </Form.Item>
              <Form.Item
                name="eligible"
                label="Mã học phần được chọn, cách nhau bởi dấu phẩy"
              >
                <Input.TextArea />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>
    </Space>
  );
}
