import { useRef, useState } from "react";
import { UploadOutlined } from "@ant-design/icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Modal, Space, Typography } from "antd";
import { importActivities, type ActivityImportResult, type ActivityLists } from "./api";
import { mergePages } from "./mergePages";

const lists = [
  { key: "activities", label: "Hoạt động" },
  { key: "participations", label: "Tham gia" },
  { key: "evidence", label: "Minh chứng" },
] as const;
type ListKey = keyof ActivityLists;
type Chosen = { names: string; rows?: unknown[]; error?: string };

function FilePicker({ label, chosen, disabled, onFiles }: { label: string; chosen?: Chosen; disabled: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <Space orientation="vertical" size="small" className="w-full">
    <Button icon={<UploadOutlined aria-hidden="true" />} disabled={disabled} onClick={() => {
      if (input.current) {
        input.current.value = "";
        input.current.click();
      }
    }}>{`Chọn tệp ${label}`}</Button>
    <Typography.Text type={chosen ? undefined : "secondary"} style={{ wordBreak: "break-all" }}>{chosen?.names || "Chưa chọn tệp"}</Typography.Text>
    <input ref={input} hidden multiple type="file" accept=".json,application/json" aria-label={`Tệp ${label}`} disabled={disabled}
      onChange={(event) => onFiles(Array.from(event.target.files ?? []))} />
    {chosen?.error && <Alert showIcon type="error" title={chosen.error} />}
  </Space>;
}

export default function ActivityImport({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const versions = useRef<Partial<Record<ListKey, number>>>({});
  const [chosen, setChosen] = useState<Partial<Record<ListKey, Chosen>>>({});
  const [result, setResult] = useState<ActivityImportResult | null>(null);
  const importing = useMutation({
    mutationFn: (confirm: boolean) => importActivities(
      { activities: chosen.activities!.rows!, participations: chosen.participations!.rows!, evidence: chosen.evidence!.rows! }, confirm,
    ),
    onSuccess: async (value) => {
      setResult(value);
      if (!value.confirmed) return;
      await Promise.all(["academic-warnings", "activities", "student-activities"].map((key) => client.invalidateQueries({ queryKey: [key] })));
    },
  });
  const busy = importing.isPending;
  const ready = lists.every((list) => chosen[list.key]?.rows);
  // A new file makes the preview and the rows of the old one stale.
  const choose = async (key: ListKey, files: File[]) => {
    const version = (versions.current[key] ?? 0) + 1;
    versions.current[key] = version;
    const names = files.map((file) => file.name).join(", ");
    const put = (value?: Chosen) => {
      if (versions.current[key] === version) setChosen((current) => ({ ...current, [key]: value }));
    };
    setResult(null);
    importing.reset();
    put(files.length ? { names } : undefined);
    if (!files.length) return;
    if (files.reduce((size, file) => size + file.size, 0) > 10 * 1024 * 1024) {
      put({ names, error: "Tệp tối đa 10 MiB." });
      return;
    }
    try {
      put({ names, rows: mergePages(await Promise.all(files.map((file) => file.text()))) });
    } catch (error) {
      put({ names, error: (error as Error).message });
    }
  };
  return <Modal
    open
    width={640}
    styles={{ body: { maxHeight: "70vh", overflowY: "auto" } }}
    title="Nhập dữ liệu — Hoạt động"
    onCancel={() => { if (!busy) onClose(); }}
    onOk={() => importing.mutate(true)}
    okText="Xác nhận nhập"
    cancelText="Hủy"
    okButtonProps={{ disabled: busy || !ready || !result || !!result.errors.length || result.confirmed }}
    cancelButtonProps={{ disabled: busy }}
    confirmLoading={busy && importing.variables === true}
    closable={!busy}
    mask={{ closable: !busy }}
  >
    <Space orientation="vertical" className="w-full" size="middle">
      <Typography.Paragraph>Chọn đủ ba tệp .json. Danh sách chia nhiều trang thì chọn tất cả các trang cùng lúc. Dữ liệu hoạt động đang lưu của các học kỳ trong tệp sẽ được thay mới.</Typography.Paragraph>
      {lists.map((list) => <FilePicker key={list.key} label={list.label} chosen={chosen[list.key]} disabled={busy} onFiles={(files) => void choose(list.key, files)} />)}
      {importing.isError && <Alert showIcon type="error" title={importing.error.message} />}
      {result && <>
        {result.errors.length > 0
          ? <Alert showIcon type="error" title={`${result.errors.length} lỗi. Dữ liệu đang lưu được giữ nguyên; hãy sửa tệp rồi xem trước lại.`} description={<ul>
            {result.errors.slice(0, 20).map((issue) => <li key={`${issue.row}-${issue.message}`}>{issue.message} (dòng {issue.row})</li>)}
            {result.errors.length > 20 && <li>… và {result.errors.length - 20} lỗi khác</li>}
          </ul>} />
          : <>
            <Typography.Text>{`${result.activities} hoạt động, ${result.participations} lượt tham gia, ${result.evidence} minh chứng.`}</Typography.Text>
            {result.replaced > 0 && !result.confirmed && <Typography.Text type="secondary">{`Thay ${result.replaced} lượt tham gia đang lưu của các học kỳ trong tệp.`}</Typography.Text>}
          </>}
        {result.confirmed && <Alert showIcon type="success" title="Đã nhập dữ liệu hoạt động." />}
      </>}
      <div>
        <Button loading={busy && importing.variables === false} disabled={busy || !ready} onClick={() => { setResult(null); importing.mutate(false); }}>Xem trước</Button>
      </div>
    </Space>
  </Modal>;
}
