import { useRef, useState } from "react";
import { UploadOutlined } from "@ant-design/icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Modal, Space, Typography } from "antd";
import { importTuitionExemptions, type TuitionExemptionImportResult } from "./api";

export default function TuitionExemptionImport({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const generation = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [contents, setContents] = useState("");
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<TuitionExemptionImportResult | null>(null);
  const importing = useMutation({
    mutationFn: (confirm: boolean) => importTuitionExemptions(contents, confirm, confirm ? result?.preview_token : ""),
    onSuccess: async (value) => {
      setResult(value);
      if (value.confirmed) await client.invalidateQueries({ queryKey: ["tuition-exemptions"] });
    },
  });
  const busy = reading || importing.isPending;
  return <Modal
    open
    title="Nhập dữ liệu — Miễn giảm học phí"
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
      <Typography.Paragraph>Chọn file miễn giảm học phí (.json). Hồ sơ sinh viên phải có trước; các bản ghi vắng trong file vẫn được giữ.</Typography.Paragraph>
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
      <input ref={fileInputRef} hidden aria-label="File JSON miễn giảm học phí" type="file" accept=".json,application/json" disabled={importing.isPending} onChange={async (event) => {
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
        {result.confirmed && <Alert showIcon type="success" title="Đã nhập miễn giảm học phí thành công." />}
      </>}
      <div>
        <Button loading={importing.isPending && importing.variables === false} disabled={busy || !contents} onClick={() => { setResult(null); importing.mutate(false); }}>Xem trước</Button>
      </div>
    </Space>
  </Modal>;
}
