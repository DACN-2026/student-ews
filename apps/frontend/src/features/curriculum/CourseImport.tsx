import { useRef, useState } from "react";
import { UploadOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Modal,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";
import { allVersions } from "./api";
import { centerColumn, numberColumn } from "../../shared/ui/columns";

const course = z.object({
  canonical_code: z.string(),
  canonical_name: z.string(),
  credits: z.number().nullable(),
});
const resultSchema = z.object({
  total: z.number(),
  unique: z.number(),
  create: z.number(),
  update: z.number(),
  unchanged: z.number(),
  skipped: z.number(),
  link_count: z.number(),
  notice: z.string().optional(),
  errors: z.array(
    z.object({ row: z.number(), code: z.string(), message: z.string() }),
  ),
  changes: z.array(
    course.extend({ action: z.string(), before: course.optional() }),
  ),
  preview_token: z.string(),
  confirmed: z.boolean(),
});
type Result = z.infer<typeof resultSchema>;
export default function CourseImport({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const [mode, setMode] = useState("framework");
  const [frameworkId, setFrameworkId] = useState<number>();
  const [source, setSource] = useState<unknown>();
  const [filename, setFilename] = useState("");
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<Result>();
  const versions = useQuery({
    queryKey: ["curriculum", "versions"],
    queryFn: allVersions,
  });
  const importer = useMutation({
    mutationFn: (confirm: boolean) =>
      fetchJSON(
        `/api/v1/curriculum/courses/imports/${confirm ? "confirm" : "preview"}`,
        resultSchema,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            framework_version_id:
              mode === "framework" ? frameworkId : undefined,
            source: mode === "file" ? source : undefined,
            preview_token: confirm ? result?.preview_token : undefined,
          }),
        },
      ),
    onError: () => setResult(undefined),
    onSuccess: async (value) => {
      setResult(value);
      if (value.confirmed)
        await client.invalidateQueries({ queryKey: ["curriculum"] });
    },
  });
  const busy = reading || importer.isPending;
  function reset() {
    generation.current++;
    setResult(undefined);
    setFileError("");
    importer.reset();
  }
  return (
    <Modal
      open
      title="Nhập học phần chuẩn"
      width={1000}
      styles={{
        body: { maxHeight: "calc(100dvh - 240px)", overflowY: "auto" },
      }}
      onCancel={() => {
        if (!busy) onClose();
      }}
      closable={!busy}
      mask={{ closable: !busy }}
      okText="Xác nhận nhập"
      cancelText={result?.confirmed ? "Đóng" : "Hủy"}
      onOk={() => importer.mutate(true)}
      confirmLoading={importer.isPending && importer.variables === true}
      cancelButtonProps={{ disabled: busy }}
      okButtonProps={{
        disabled:
          busy ||
          !result ||
          result.errors.length > 0 ||
          result.confirmed ||
          !result.preview_token,
      }}
    >
      <Space orientation="vertical" size="middle" className="w-full">
        <Typography.Paragraph>
          Học phần trong khung là học phần chuẩn. Các dòng cùng mã, tên và tổng
          tín chỉ được gộp thành một học phần; cấu phần LT/TH và yêu cầu theo
          chuyên ngành vẫn nằm trong khung.
        </Typography.Paragraph>
        <Radio.Group
          value={mode}
          disabled={busy}
          onChange={(e) => {
            setMode(e.target.value);
            reset();
            setReading(false);
          }}
          options={[
            { value: "framework", label: "Từ khung đã có" },
            { value: "file", label: "Từ tệp JSON" },
          ]}
        />
        {mode === "framework" ? (
          <Select
            aria-label="Khung nhập học phần chuẩn"
            placeholder="Chọn khung và phiên bản"
            className="w-full"
            loading={versions.isPending}
            disabled={busy}
            value={frameworkId}
            onChange={(id) => {
              setFrameworkId(id);
              reset();
            }}
            options={(versions.data ?? [])
              .filter((v) => v.kind === "FRAMEWORK")
              .map((v) => ({
                value: v.id,
                label: `${v.code} — ${v.name} · phiên bản ${v.version}`,
              }))}
          />
        ) : (
          <>
            <Space wrap>
              <Button
                icon={<UploadOutlined />}
                disabled={busy}
                onClick={() => {
                  if (input.current) {
                    input.current.value = "";
                    input.current.click();
                  }
                }}
              >
                {filename ? "Đổi tệp JSON" : "Chọn tệp JSON"}
              </Button>
              <Typography.Text type={filename ? undefined : "secondary"}>
                {filename || "Chưa chọn tệp"}
              </Typography.Text>
              <a href="/catalog-templates/standard-courses.json" download>
                Tải mẫu JSON
              </a>
            </Space>
            <Typography.Text type="secondary">
              Nhận danh sách mã/tên/tín chỉ hoặc tệp khung curriculum.v1 · tối
              đa 10 MiB.
            </Typography.Text>
            <input
              ref={input}
              hidden
              aria-label="Tệp học phần chuẩn"
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={async (e) => {
                reset();
                const current = generation.current;
                setSource(undefined);
                setFilename("");
                setReading(false);
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 10 * 1024 * 1024) {
                  setFileError("Tệp tối đa 10 MiB.");
                  return;
                }
                setReading(true);
                try {
                  const value = JSON.parse(await file.text());
                  if (current === generation.current) {
                    setSource(value);
                    setFilename(file.name);
                  }
                } catch {
                  if (current === generation.current)
                    setFileError("Không đọc được tệp JSON hợp lệ.");
                } finally {
                  if (current === generation.current) setReading(false);
                }
              }}
            />
          </>
        )}
        {versions.error && mode === "framework" && (
          <Alert type="error" showIcon title={versions.error.message} />
        )}
        {fileError && <Alert type="error" showIcon title={fileError} />}
        {importer.error && (
          <Alert type="error" showIcon title={importer.error.message} />
        )}
        <div>
          <Button
            loading={importer.isPending && importer.variables === false}
            disabled={busy || (mode === "framework" ? !frameworkId : !source)}
            onClick={() => {
              setResult(undefined);
              importer.mutate(false);
            }}
          >
            Xem trước
          </Button>
        </div>
        {result && (
          <>
            <Typography.Text>
              {result.total} dòng · {result.unique} học phần · Thêm{" "}
              {result.create} · Cập nhật {result.update} · Không đổi{" "}
              {result.unchanged}
            </Typography.Text>
            {result.link_count > 0 && (
              <Typography.Text type="secondary">
                {result.link_count} dòng học phần của khung nháp{" "}
                {result.confirmed ? "đã" : "sẽ"} liên kết với danh mục chuẩn.
              </Typography.Text>
            )}
            {result.notice && (
              <Alert type="info" showIcon title={result.notice} />
            )}
            {result.skipped > 0 && (
              <Alert
                type="info"
                showIcon
                title={`Bỏ qua ${result.skipped} dòng đại diện nhóm lựa chọn; đây không phải mã học phần chuẩn.`}
              />
            )}
            {result.errors.map((e, n) => (
              <Alert
                key={n}
                type="error"
                showIcon
                title={`Dòng ${e.row} · ${e.code}: ${e.message}`}
              />
            ))}
            {!result.confirmed && result.update > 0 && (
              <Alert
                type="warning"
                showIcon
                title="Các mã đã có sẽ cập nhật tên/tín chỉ theo bảng dưới khi xác nhận. Nội dung các phiên bản chương trình đã lưu giữ nguyên."
              />
            )}
            {result.confirmed && (
              <Alert
                type="success"
                showIcon
                title="Đã nhập danh mục học phần chuẩn."
              />
            )}
            <div className="catalog-table-scroll">
              <Table
                rowKey="canonical_code"
                dataSource={result.changes}
                scroll={{ x: 800 }}
                pagination={{ pageSize: 10, showSizeChanger: false }}
                columns={[
                  { title: "Mã", dataIndex: "canonical_code" },
                  { title: "Tên học phần", dataIndex: "canonical_name" },
                  { ...numberColumn, title: "Tín chỉ", dataIndex: "credits" },
                  {
                    ...centerColumn, title: "Thao tác",
                    dataIndex: "action",
                    render: (value: string) => (
                      <Tag
                        color={
                          value === "CREATE"
                            ? "green"
                            : value === "UPDATE"
                              ? "orange"
                              : undefined
                        }
                      >
                        {
                          {
                            CREATE: "Thêm mới",
                            UPDATE: "Cập nhật",
                            UNCHANGED: "Không đổi",
                          }[value]
                        }
                      </Tag>
                    ),
                  },
                  {
                    title: "Giá trị hiện tại",
                    render: (_, row) =>
                      row.action === "UPDATE" && row.before
                        ? `${row.before.canonical_name} · ${row.before.credits ?? "Chưa có"} TC`
                        : "—",
                  },
                ]}
              />
            </div>
          </>
        )}
      </Space>
    </Modal>
  );
}
