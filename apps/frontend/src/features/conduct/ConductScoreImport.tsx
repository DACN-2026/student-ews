import { useRef, useState } from "react";
import { UploadOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Col, Form, Modal, Row, Select, Space, Typography } from "antd";
import { conductCatalogOptions, importConductScores, type ConductScoreImportResult } from "./api";

export default function ConductScoreImport({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const generation = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [yearId, setYearId] = useState<number>();
  const [termId, setTermId] = useState<number>();
  const [classId, setClassId] = useState<number>();
  const [contents, setContents] = useState("");
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<ConductScoreImportResult | null>(null);
  const years = useQuery({queryKey:["catalog","academic-years","conduct-import"],queryFn:()=>conductCatalogOptions("academic-years")});
  const terms = useQuery({queryKey:["catalog","academic-terms","conduct-import",yearId],queryFn:()=>conductCatalogOptions("academic-terms",yearId),enabled:yearId!==undefined});
  const classes = useQuery({queryKey:["catalog","student-classes","conduct-import"],queryFn:()=>conductCatalogOptions("student-classes")});
  const year = years.data?.find((item)=>item.id===yearId)?.code ?? "";
  const term = terms.data?.find((item)=>item.id===termId && item.academic_year_id===yearId)?.code ?? "";
  const classCode = classes.data?.find((item)=>item.id===classId)?.code ?? "";
  const catalogError = years.isError || terms.isError || classes.isError;
  const selectionValid = !!year && !!term && !!classCode && !catalogError;
  const importing = useMutation({
    mutationFn: (confirm: boolean) => importConductScores(`{"metadata":${JSON.stringify({YearStudy:year,TermId:term,Id:classCode})},"rows":${contents}}`, confirm, confirm ? result?.preview_token : ""),
    onSuccess: async (value) => {
      setResult(value);
      if (value.confirmed) await client.invalidateQueries({ queryKey: ["conduct-scores"] });
    },
  });
  const busy = reading || importing.isPending;
  const resetPreview = () => {setResult(null);importing.reset();};
  return <Modal
    open
    width={760}
    styles={{body:{maxHeight:"70vh",overflowY:"auto"}}}
    title="Nhập dữ liệu — Điểm rèn luyện"
    onCancel={() => { if (!busy) onClose(); }}
    onOk={() => importing.mutate(true)}
    okText="Xác nhận nhập"
    cancelText="Hủy"
    okButtonProps={{ disabled: busy || !selectionValid || !result || !!result.errors.length || !result.preview_token || result.needs_confirmation || result.confirmed }}
    cancelButtonProps={{ disabled: busy }}
    confirmLoading={importing.isPending && importing.variables === true}
    closable={!busy}
    mask={{ closable: !busy }}
  >
    <Space orientation="vertical" className="w-full" size="middle">
      <Typography.Paragraph>Chọn file điểm rèn luyện (.json). Hồ sơ sinh viên phải có trước; các bản ghi vắng trong file vẫn được giữ.</Typography.Paragraph>
      <Row gutter={12}>
        <Col xs={24} sm={8}><Form.Item label="Năm học" htmlFor="conduct-import-year">
          <Select id="conduct-import-year" aria-label="Năm học nhập" className="w-full" placeholder="Chọn năm học" showSearch optionFilterProp="label" allowClear
            disabled={busy || years.isError} loading={years.isPending} value={yearId}
            options={(years.data??[]).map((item)=>({value:item.id,label:item.code})).sort((a,b)=>b.label.localeCompare(a.label))}
            notFoundContent="Chưa có năm học trong danh mục"
            onChange={(value)=>{setYearId(value);setTermId(undefined);resetPreview();}} />
        </Form.Item></Col>
        <Col xs={24} sm={8}><Form.Item label="Học kỳ" htmlFor="conduct-import-term">
          <Select id="conduct-import-term" aria-label="Học kỳ nhập" className="w-full" placeholder="Chọn học kỳ" showSearch optionFilterProp="label" allowClear
            disabled={busy || !year || terms.isError} loading={yearId!==undefined && terms.isPending} value={termId}
            options={(terms.data??[]).filter((item)=>item.academic_year_id===yearId).map((item)=>({value:item.id,label:item.code}))}
            notFoundContent="Chưa có học kỳ thuộc năm học này"
            onChange={(value)=>{setTermId(value);resetPreview();}} />
        </Form.Item></Col>
        <Col xs={24} sm={8}><Form.Item label="Lớp" htmlFor="conduct-import-class">
          <Select id="conduct-import-class" aria-label="Lớp nhập" className="w-full" placeholder="Chọn lớp" showSearch optionFilterProp="label" allowClear
            disabled={busy || classes.isError} loading={classes.isPending} value={classId}
            options={(classes.data??[]).map((item)=>({value:item.id,label:item.name && item.name!==item.code?`${item.code} · ${item.name}`:item.code}))}
            notFoundContent="Chưa có lớp trong danh mục"
            onChange={(value)=>{setClassId(value);resetPreview();}} />
        </Form.Item></Col>
      </Row>
      {catalogError && <Alert type="error" showIcon title="Không tải được danh mục năm học, học kỳ hoặc lớp." action={<Button onClick={()=>{void years.refetch();void classes.refetch();if(yearId!==undefined)void terms.refetch();}}>Thử tải lại</Button>} />}
      <Typography.Text type="secondary">Nếu thiếu lựa chọn, hãy bổ sung tại trang Danh mục trước khi nhập.</Typography.Text>
      <Typography.Text>Phạm vi nhập: {year || "—"} / {term || "—"} · Lớp {classCode || "—"}</Typography.Text>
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
      <input ref={fileInputRef} hidden aria-label="File JSON điểm rèn luyện" type="file" accept=".json,application/json" disabled={importing.isPending} onChange={async (event) => {
        const version = ++generation.current;
        const file = event.target.files?.[0];
        setContents(""); setFileName(null); setResult(null); setFileError(""); importing.reset(); setReading(false);
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) { setFileError("File tối đa 10 MiB."); return; }
        setReading(true);
        try {
          const text = await file.text();
          if (!Array.isArray(JSON.parse(text))) throw new Error("Cần mảng JSON S9.");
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
          {result.total} hồ sơ: {result.create} mới, {result.update} cập nhật, {result.unchanged} không đổi.
        </Typography.Text>
        {result.errors.length > 0 && <Alert showIcon type="error" title={`${new Set(result.errors.map((issue)=>issue.row)).size} dòng lỗi. Chưa hoàn tất đối chiếu; hãy kiểm tra file và xem trước lại.`} description={<ul>
          {result.errors.slice(0, 20).map((issue) => <li key={`${issue.row}-${issue.message}`}>Dòng {issue.row}: {issue.message}</li>)}
          {result.errors.length > 20 && <li>… và {result.errors.length - 20} lỗi khác</li>}
        </ul>} />}
        {result.changes.some((change)=>change.warnings.length>0) && <Alert showIcon type="warning" title={`${result.changes.filter((change)=>change.warnings.length>0).length} hồ sơ có cảnh báo khác biệt thông tin nhân thân. Hãy kiểm tra lại file trước khi xác nhận.`} />}
        {result.needs_confirmation && <Alert showIcon type="warning" title="Dữ liệu đã thay đổi. Hãy xem trước lại trước khi xác nhận." />}
        {result.confirmed && <Alert showIcon type="success" title="Đã nhập điểm rèn luyện thành công." />}
      </>}
      <div>
        <Button loading={importing.isPending && importing.variables === false} disabled={busy || !contents || !selectionValid} onClick={() => { setResult(null); importing.mutate(false); }}>Xem trước</Button>
      </div>
    </Space>
  </Modal>;
}
