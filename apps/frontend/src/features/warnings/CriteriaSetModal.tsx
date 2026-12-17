import { useState } from "react";
import { Alert, Button, Form, Input, Modal, Space, Typography } from "antd";
import type { CriteriaSet, CriteriaSetInput } from "./api";
import { useWarningKind } from "./kind";

type Fields = Pick<CriteriaSetInput, "code" | "name" | "description">;
type Props = {
  initial?: CriteriaSet;
  mode: "create" | "edit" | "clone";
  onCancel: () => void;
  onSave: (fields: Fields) => Promise<unknown>;
};

const titles = { create: "Thêm bộ tiêu chí", edit: "Sửa thông tin bộ tiêu chí", clone: "Nhân bản bộ tiêu chí" };

// CriteriaSetModal edits the code, name and description of a set; its criteria are edited on the set's page.
export default function CriteriaSetModal({ initial, mode, onCancel, onSave }: Props) {
  const { id } = useWarningKind();
  const [code, setCode] = useState(mode === "clone" && initial ? initial.code + "-COPY" : initial?.code ?? "");
  const [name, setName] = useState(mode === "clone" && initial ? initial.name + " (bản sao)" : initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      await onSave({ code, name, description });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được bộ tiêu chí.");
      setBusy(false);
    }
  }
  return (
    <Modal open title={titles[mode]} maskClosable={false} closable={!busy} onCancel={() => !busy && onCancel()}
      footer={<Space><Button onClick={onCancel} disabled={busy}>Hủy</Button><Button type="primary" loading={busy} onClick={() => void save()}>{mode === "edit" ? "Lưu" : "Tạo bộ tiêu chí"}</Button></Space>}>
      <Form layout="vertical" component="div">
        <Form.Item label="Mã bộ" required><Input aria-label="Mã bộ" value={code} onChange={(event) => setCode(event.target.value)} /></Form.Item>
        <Form.Item label="Tên bộ" required><Input aria-label="Tên bộ" value={name} onChange={(event) => setName(event.target.value)} /></Form.Item>
        <Form.Item label="Mô tả, căn cứ văn bản">
          <Input.TextArea aria-label="Mô tả" autoSize={{ minRows: 2, maxRows: 5 }} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Form.Item>
      </Form>
      {mode === "create" && <Typography.Text type="secondary">{id === "conduct" ? "Bộ mới dùng mốc của Thông tư 40; tiêu chí liên tiếp (Quyết định 99) bật riêng nếu cần." : "Bộ mới bật đủ các tiêu chí với tham số mặc định của quy chế; chỉnh từng tiêu chí sau khi tạo."}</Typography.Text>}
      {mode === "clone" && initial && <Typography.Text type="secondary">Sao chép toàn bộ tiêu chí của bộ {initial.code}.</Typography.Text>}
      {error && <Alert className="mt-3" type="error" showIcon title={error} />}
    </Modal>
  );
}
