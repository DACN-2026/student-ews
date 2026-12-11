import { useRef, useState } from "react";
import { UploadOutlined } from "@ant-design/icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Modal, Space, Table, Typography } from "antd";
import { gpa, importCourseScores, type CourseScoreImportResult } from "./api";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";

export default function CourseScoreImport({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const generation = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [contents, setContents] = useState("");
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<CourseScoreImportResult | null>(null);
  const importing = useMutation({
    mutationFn: (confirm: boolean) => importCourseScores(contents, confirm, confirm ? result?.preview_token : ""),
    onSuccess: async (value) => {
      setResult(value);
      if (value.confirmed) await client.invalidateQueries({ queryKey: ["course-scores"] });
    },
  });
  const busy = reading || importing.isPending;
  return <Modal
    open
    width={760}
    styles={{ body: { maxHeight: "70vh", overflowY: "auto" } }}
    title="Nhập dữ liệu — Điểm học phần"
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
      <Typography.Paragraph>Chọn file bảng điểm chi tiết của một sinh viên. File phải được nhập ở trang Đăng ký học phần trước: điểm chỉ gắn vào các lượt học đã có và cùng kết quả. Hệ thống lưu điểm từng học phần và số liệu tổng hợp học kỳ đúng như trong file.</Typography.Paragraph>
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
        <Typography.Text type={fileName ? undefined : "secondary"} style={{ wordBreak: "break-all" }}>{fileName ?? "Chưa chọn file"}</Typography.Text>
        <Typography.Text type="secondary">Định dạng .json · Một sinh viên mỗi file · Tối đa 10 MiB</Typography.Text>
      </Space>
      <input ref={fileInputRef} hidden aria-label="File JSON điểm học phần" type="file" accept=".json,application/json" disabled={importing.isPending} onChange={async (event) => {
        const version = ++generation.current;
        const file = event.target.files?.[0];
        setContents(""); setFileName(null); setResult(null); setFileError(""); importing.reset(); setReading(false);
        if (!file) return;
        if (file.size === 0) { setFileError("File rỗng, không có dữ liệu điểm."); return; }
        if (file.size > 10 * 1024 * 1024) { setFileError("File tối đa 10 MiB."); return; }
        setReading(true);
        try {
          const text = await file.text();
          if (!Array.isArray(JSON.parse(text))) throw new Error("Cần mảng JSON.");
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
        <Typography.Text>
          Sinh viên {result.student_id || "—"}: {result.total} dòng điểm, {result.create} mới, {result.update} cập nhật, {result.unchanged} không đổi · Tổng hợp học kỳ: {result.terms_create} mới, {result.terms_update} cập nhật, {result.terms_unchanged} không đổi.
        </Typography.Text>
        {result.missing_from_file > 0 && <Alert showIcon type="info" title={`${result.missing_from_file} điểm đã lưu không có trong file; các điểm này được giữ nguyên.`} />}
        {result.errors.length > 0 && <Alert showIcon type="error" title={`${result.errors.length} lỗi. Chưa thể nhập file này.`} description={<ul>{result.errors.slice(0, 20).map((issue) => <li key={`${issue.row}-${issue.message}`}>Dòng {issue.row}: {issue.message}</li>)}</ul>} />}
        {result.terms.length > 0 && <div className="catalog-table-scroll"><Table
          size="small"
          rowKey={(term) => `${term.year_study}/${term.term_code}`}
          dataSource={result.terms}
          pagination={false}
          scroll={{ x: true }}
          columns={[
            { ...centerColumn, title: "Năm học", dataIndex: "year_study" },
            { ...centerColumn, title: "Học kỳ", dataIndex: "term_code" },
            { ...numberColumn, title: "Số dòng", dataIndex: "rows" },
            { ...numberColumn, title: "Có điểm", dataIndex: "scored" },
            { ...numberColumn, title: "Vắng thi", dataIndex: "absent" },
            { ...wideNumberColumn, title: "TB học kỳ (4)", dataIndex: "term_gpa_4", render: gpa },
            { ...wideNumberColumn, title: "TB tích lũy (4)", dataIndex: "cumulative_gpa_4", render: gpa },
            { ...centerColumn, title: "Xếp loại", dataIndex: "classification", render: (value: string) => value || "—" },
          ]}
        /></div>}
        {result.needs_confirmation && <Alert showIcon type="warning" title="Dữ liệu đã thay đổi. Hãy xem trước lại trước khi xác nhận." />}
        {result.confirmed && <Alert showIcon type="success" title="Đã nhập điểm học phần thành công." />}
      </>}
      <div>
        <Button loading={importing.isPending && importing.variables === false} disabled={busy || !contents} onClick={() => { setResult(null); importing.mutate(false); }}>Xem trước</Button>
      </div>
    </Space>
  </Modal>;
}
