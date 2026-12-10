import { useState } from "react";
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Select,
  Table,
  Typography,
} from "antd";
import type { Detail, getTargets } from "./api";
import { centerColumn } from "../../shared/ui/columns";

export const mappingTypeLabels: Record<string, string> = {
  SAME: "Cùng học phần",
  EQUIVALENT: "Tương đương",
  SUBSTITUTION: "Thay thế",
  ADDITION: "Bổ sung",
};
export const mappingStatusColors: Record<string, string> = {
  CONFIRMED_EQUIVALENT: "green",
  POSSIBLE_MATCH: "gold",
  REJECTED: "error",
};
export const mappingStatusLabels: Record<string, string> = {
  CONFIRMED_EQUIVALENT: "Đã duyệt",
  POSSIBLE_MATCH: "Đề xuất",
  REJECTED: "Từ chối",
};

type Targets = Awaited<ReturnType<typeof getTargets>>;
// A trailing D marks the deployed variant of a course; both codes identify the same course.
export const courseBaseCode = (code: string) => code.replace(/(?<=\d)D$/, "");
export function quickCandidates(detail: Detail, targets: Targets) {
  return detail.document.items.flatMap((item) => {
    const mapping = detail.mappings.find((m) => m.item_index === item.position);
    if (
      !item.course_code.trim() ||
      item.row_type === "GROUP_PLACEHOLDER" ||
      mapping?.status === "CONFIRMED_EQUIVALENT" ||
      mapping?.status === "REJECTED"
    )
      return [];
    const matches = targets.filter(
      (target) =>
        courseBaseCode(target.course_code) === courseBaseCode(item.course_code),
    );
    return matches.length === 1 ? [{ item, target: matches[0] }] : [];
  });
}

export default function QuickMapping({
  detail,
  targets,
  loading,
  error,
  onConfirm,
}: {
  detail: Detail;
  targets: Targets;
  loading: boolean;
  error?: string;
  onConfirm: (body: Record<string, unknown>) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<React.Key[]>([]);
  const [form] = Form.useForm();
  const candidates = quickCandidates(detail, targets);
  return (
    <>
      <Button
        disabled={!candidates.length}
        onClick={() => {
          form.resetFields();
          setSelected(candidates.map((row) => row.item.position));
          setOpen(true);
        }}
      >
        Duyệt nhanh trùng mã ({candidates.length})
      </Button>
      <Modal
        title="Duyệt nhanh học phần trùng mã"
        width={960}
        open={open}
        onCancel={() => setOpen(false)}
        confirmLoading={loading}
        okText={`Duyệt ${selected.length} học phần`}
        okButtonProps={{ disabled: !selected.length }}
        onOk={() => {
          void form
            .validateFields()
            .then(async (values) => {
              await onConfirm({
                action: "mapping_quick",
                item_indexes: selected,
                ...values,
              });
              setOpen(false);
            })
            .catch(() => {});
        }}
      >
        <Typography.Paragraph>
          Các dòng dưới đây khớp duy nhất theo mã trong khung liên kết (mã chỉ
          khác hậu tố D được xem là cùng học phần). Kiểm tra tên và tín chỉ,
          chọn học phần và loại duyệt trước khi xác nhận; căn cứ không bắt buộc.
        </Typography.Paragraph>
        <Table
          size="small"
          rowKey={(row) => row.item.position}
          dataSource={candidates}
          rowSelection={{ selectedRowKeys: selected, onChange: setSelected }}
          scroll={{ x: 650 }}
          pagination={{ pageSize: 10 }}
          columns={[
            { title: "Mã học phần", render: (_, row) => row.item.course_code },
            { ...centerColumn, title: "Mã khung", render: (_, row) => row.target.course_code },
            {
              title: "Học phần áp dụng",
              render: (_, row) =>
                `${row.item.course_name} — ${row.item.credits} TC`,
            },
            {
              title: "Học phần khung",
              render: (_, row) =>
                `${row.target.course_name} — ${row.target.credits} TC`,
            },
            {
              ...centerColumn, title: "Đối chiếu",
              render: (_, row) =>
                row.item.course_name !== row.target.course_name ||
                row.item.credits !== Number(row.target.credits) ? (
                  <Typography.Text type="warning">
                    Khác tên hoặc tín chỉ
                  </Typography.Text>
                ) : (
                  "Trùng tên và tín chỉ"
                ),
            },
          ]}
        />
        <Typography.Paragraph type="secondary">
          Cùng học phần: cùng định danh. Tương đương: học phần khác đáp ứng yêu
          cầu khung. Thay thế: được phép thay học phần theo quyết định.
        </Typography.Paragraph>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ mapping_type: "SAME" }}
        >
          <Form.Item
            name="mapping_type"
            label="Loại duyệt"
            rules={[{ required: true }]}
          >
            <Select
              options={Object.entries(mappingTypeLabels)
                // Quick approval matches a framework course; an addition has none.
                .filter(([value]) => value !== "ADDITION")
                .map(([value, label]) => ({ value, label }))}
            />
          </Form.Item>
          <Form.Item name="evidence" label="Căn cứ duyệt">
            <Input.TextArea placeholder="Văn bản hoặc căn cứ xác nhận cho các học phần đã chọn (không bắt buộc)" />
          </Form.Item>
        </Form>
        {error && <Alert type="error" title={error} />}
      </Modal>
    </>
  );
}
