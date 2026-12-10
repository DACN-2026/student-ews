import { useRef, useState } from "react";
import {
  Alert,
  Button,
  Form,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type { CatalogRecord } from "../../shared/api/client";
import {
  commitPlanImport,
  previewPlanImport,
  type PlanImportResult,
  type Version,
} from "./api";
import { errorMessage } from "./CurriculumTables";
import { planTrackLabels } from "./frameworkNavigation";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";

export const actionLabels: Record<string, string> = {
  CREATE: "Tạo mới",
  UPDATE: "Cập nhật bản nháp",
  NEW_VERSION: "Tạo phiên bản mới",
  UNCHANGED: "Không đổi",
  BLOCKED: "Không nhập được",
};
const specializationCodes: Record<string, string> = {
  SOFTWARE: "PM",
  NETWORK: "MMT",
};

type BatchPlan = PlanImportResult["plans"][number];

/** The previewed plans of a batch; with a selection, the user picks the plans to save. */
export function PlanBatchTable({
  plans,
  selected,
  onSelect,
}: {
  plans: BatchPlan[];
  selected?: string[];
  onSelect?: (codes: string[]) => void;
}) {
  return (
    <div className="catalog-table-scroll">
      <Table
        size="small"
        rowKey="code"
        pagination={false}
        scroll={{ x: 900 }}
        dataSource={plans}
        rowSelection={
          selected && onSelect
            ? {
                selectedRowKeys: selected,
                onChange: (keys) => onSelect(keys.map(String)),
                // Nothing to save for an unchanged plan; a blocked one stays selectable so saving explains why.
                getCheckboxProps: (plan) => ({
                  disabled: plan.action === "UNCHANGED",
                  name: plan.code,
                }),
              }
            : undefined
        }
        columns={[
          { ...numberColumn, title: "Kỳ", dataIndex: "semester", width: 60 },
          {
            title: "Học kỳ thực tế",
            render: (_, plan) => `${plan.term_code} ${plan.academic_year}`,
          },
          { title: "Mã kế hoạch", dataIndex: "code" },
          {
            ...centerColumn, title: "Phần",
            render: (_, plan) => planTrackLabels[plan.plan_track],
          },
          { ...numberColumn, title: "Dòng", dataIndex: "rows", width: 70 },
          {
            ...wideNumberColumn, title: "Phải đăng ký",
            render: (_, plan) => `${plan.totals.to_register} TC`,
          },
          {
            ...centerColumn, title: "Thao tác",
            render: (_, plan) => (
              <Tag color={plan.action === "BLOCKED" ? "error" : "default"}>
                {actionLabels[plan.action] ?? plan.action}
              </Tag>
            ),
          },
          {
            title: "Cần xem",
            render: (_, plan) => (
              <Space orientation="vertical" size={2}>
                {plan.issues.map((issue) => (
                  <Typography.Text
                    key={issue.key}
                    type={issue.severity === "BLOCKER" ? "danger" : "warning"}
                  >
                    {issue.message}
                  </Typography.Text>
                ))}
              </Space>
            ),
          },
        ]}
      />
    </div>
  );
}

/** Imports a teaching-plan file: every selected table becomes one draft plan of its term and curriculum. */
export default function PlanImportModal({
  versions,
  specializations,
  onCancel,
  onDone,
}: {
  versions: Version[];
  specializations?: CatalogRecord[];
  onCancel: () => void;
  onDone: () => Promise<unknown> | void;
}) {
  const curricula = (track: string) =>
    versions.filter((v) => {
      if (v.kind !== "APPLIED" || v.status !== "PUBLISHED") return false;
      if (track === "COMMON") return !v.specialization_id;
      if (!v.specialization_id) return false;
      const code = specializations?.find(
        (s) => s.id === v.specialization_id,
      )?.code;
      return !code || code === specializationCodes[track];
    });
  const initial = (track: string) => {
    const options = curricula(track);
    return options.length === 1 ? options[0].id : undefined;
  };
  const [bases, setBases] = useState<Record<string, number | undefined>>({
    COMMON: initial("COMMON"),
    SOFTWARE: initial("SOFTWARE"),
    NETWORK: initial("NETWORK"),
  });
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<PlanImportResult>();
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const key = useRef(crypto.randomUUID());
  const request = (text = source, selected = bases) => ({
    source_text: text,
    common_base_id: selected.COMMON ?? 0,
    software_base_id: selected.SOFTWARE ?? 0,
    network_base_id: selected.NETWORK ?? 0,
  });
  async function refresh(text: string, selected = bases) {
    if (!text) return;
    setBusy(true);
    setError(undefined);
    setPreview(undefined);
    try {
      const result = await previewPlanImport(request(text, selected));
      setPreview(result);
      setSelectedCodes(
        result.plans
          .filter((plan) => !["UNCHANGED", "BLOCKED"].includes(plan.action))
          .map((plan) => plan.code),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function readFile(file?: File) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Tệp vượt 10 MiB.");
      return;
    }
    const text = await file.text();
    setSource(text);
    await refresh(text);
  }
  async function confirm() {
    if (!preview) return;
    setBusy(true);
    setError(undefined);
    try {
      await commitPlanImport({
        ...request(),
        selected_codes: selectedCodes,
        preview_token: preview.preview_token,
        idempotency_key: key.current,
      });
      await onDone();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      width={1100}
      title="Nhập kế hoạch học kỳ từ tệp"
      closable={!busy}
      onCancel={() => {
        if (!busy) onCancel();
      }}
      footer={
        <Space>
          <Button disabled={busy} onClick={onCancel}>
            Hủy
          </Button>
          <Button
            type="primary"
            loading={busy}
            disabled={!preview || !selectedCodes.length}
            onClick={() => void confirm()}
          >
            {`Lưu ${selectedCodes.length} kế hoạch nháp`}
          </Button>
        </Space>
      }
    >
      <Space orientation="vertical" size="middle" className="w-full">
        <Typography.Paragraph type="secondary">
          Mỗi bảng trong tệp tạo một kế hoạch của một học kỳ và một CTĐT áp
          dụng. Học kỳ thực tế lấy từ năm học và mã học kỳ trong tệp. Chọn các
          kế hoạch cần lưu; nếu một kế hoạch đã chọn không lưu được, cả đợt báo
          lỗi và không ghi gì.
        </Typography.Paragraph>
        <Form layout="vertical" disabled={busy}>
          <Space wrap align="start">
            {Object.entries(planTrackLabels).map(([track, label]) => (
              <Form.Item key={track} label={`CTĐT áp dụng — ${label}`} required>
                <Select
                  aria-label={`CTĐT áp dụng — ${label}`}
                  style={{ width: 300 }}
                  value={bases[track]}
                  options={curricula(track).map((v) => ({
                    value: v.id,
                    label: `${v.code} — v${v.version}`,
                  }))}
                  onChange={(value) => {
                    const selected = { ...bases, [track]: value };
                    setBases(selected);
                    void refresh(source, selected);
                  }}
                />
              </Form.Item>
            ))}
          </Space>
        </Form>
        <Space wrap>
          <Button disabled={busy} onClick={() => fileInput.current?.click()}>
            Chọn tệp kế hoạch JSON
          </Button>
          {preview && preview.skipped_rows > 0 && (
            <Typography.Text type="secondary">
              Đã bỏ qua {preview.skipped_rows} dòng ngoài phạm vi quản lý.
            </Typography.Text>
          )}
        </Space>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Tệp kế hoạch học kỳ"
          style={{ display: "none" }}
          onChange={(e) => {
            void readFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {error && <Alert type="error" showIcon title={error} />}
        {preview && (
          <PlanBatchTable
            plans={preview.plans}
            selected={selectedCodes}
            onSelect={setSelectedCodes}
          />
        )}
      </Space>
    </Modal>
  );
}
