import { useRef, useState } from "react";
import { UploadOutlined } from "@ant-design/icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Modal, Space, Typography } from "antd";
import { importDecisions, type DecisionImportResult } from "./api";

export default function DecisionImport({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const generation = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [contents, setContents] = useState("");
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<DecisionImportResult | null>(null);
  const importing = useMutation({
    mutationFn: (confirm: boolean) => importDecisions(contents, confirm, confirm ? result?.preview_token : ""),
    onSuccess: async (value) => {
      setResult(value);
      if (value.confirmed) await client.invalidateQueries({ queryKey: ["student-decisions"] });
    },
  });
  const busy = reading || importing.isPending;
  return <Modal
    open
    title="Nhập dữ liệu — Quyết định sinh viên"
    onCancel={() => { if (!busy) onClose(); }}
    onOk={() => importing.mutate(true)}
    okText="Xác nhận nhập"
    cancelText="Hủy"
    okButtonProps={{ disabled: busy || !result || !!result.errors.length || !result.preview_token || result.needs_confirmation || result.confirmed }}
    cancelButtonProps={{ disabled: busy }}
    confirmLoading={importing.isPending && importing.variables === true}
    closable={!busy}
    mask={{ closable: !busy }}
  >
    <Space orientation="vertical" className="w-full" size="middle">
      <Typography.Paragraph>Chọn file quyết định (.json). Hồ sơ sinh viên và danh mục năm học/học kỳ phải có trước. Năm/kỳ được lấy từ từng dòng trong file; các quyết định vắng trong file vẫn được giữ.</Typography.Paragraph>
      <Space orientation="vertical" size="small" className="w-full">
        <Button
          icon={<UploadOutlined aria-hidden="true" />}
          disabled={importing.isPending}
          onClick={() => {
            if (fileInputRef.current) {
              fileInputRef.current.value = "";
              fileInputRef.current.click();
            }
          }}
        >
          {fileName ? "Đổi file JSON" : "Chọn file JSON"}
        </Button>
        <Typography.Text
          type={fileName ? undefined : "secondary"}
          style={{ wordBreak: "break-all" }}
        >
          {fileName ?? "Chưa chọn file"}
        </Typography.Text>
        <Typography.Text type="secondary">
          Định dạng .json · Tối đa 10 MiB
        </Typography.Text>
      </Space>
      <input ref={fileInputRef} hidden aria-label="File JSON quyết định" type="file" accept=".json,application/json" disabled={importing.isPending} onChange={async (event) => {
        const version = ++generation.current;
        const file = event.target.files?.[0];
        setContents(""); setFileName(null); setResult(null); setFileError(""); importing.reset(); setReading(false);
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) { setFileError("File tối đa 10 MiB."); return; }
        setReading(true);
        try {
          const text = await file.text();
          if (version === generation.current) {
            setContents(text);
            setFileName(file.name);
          }
        }
        catch { if (version === generation.current) setFileError("Không đọc được file JSON."); }
        finally { if (version === generation.current) setReading(false); }
      }} />
      {fileError && <Alert showIcon type="error" title={fileError} />}
      {importing.isError && <Alert showIcon type="error" title={importing.error.message} />}
      {result && <>
        <Typography.Text>Tổng {result.total} · Thêm {result.create} · Cập nhật {result.update} · Không đổi {result.unchanged}</Typography.Text>
        {result.errors.map((issue, index) => <Alert key={index} showIcon type="error" title={`Dòng ${issue.row}: ${issue.message}`} />)}
        {result.needs_confirmation && <Alert showIcon type="warning" title="Dữ liệu đã thay đổi. Hãy xem trước lại trước khi xác nhận." />}
        {result.confirmed && <Alert showIcon type="success" title="Đã nhập quyết định thành công." />}
      </>}
      <div>
        <Button loading={importing.isPending && importing.variables === false} disabled={busy || !contents} onClick={() => { setResult(null); importing.mutate(false); }}>Xem trước</Button>
      </div>
    </Space>
  </Modal>;
}
