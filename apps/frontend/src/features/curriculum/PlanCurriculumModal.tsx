import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Typography,
} from "antd";
import type { CatalogRecord } from "../../shared/api/client";
import {
  previewImport,
  type Document,
  type ImportRequest,
  type Issue,
  type Version,
} from "./api";
import { errorMessage, IssueTable } from "./CurriculumTables";
import { planTrackLabels } from "./frameworkNavigation";
import DocumentEditor from "./CurriculumEditor";

export default function PlanCurriculumModal({
  initialDocument,
  initialVersion,
  target,
  versions,
  catalogs,
  catalogError,
  onCancel,
  onSave,
}: {
  initialDocument?: Document;
  initialVersion?: Version;
  target?: Version;
  versions: Version[];
  catalogs?: {
    majors: CatalogRecord[];
    cohorts: CatalogRecord[];
    specializations: CatalogRecord[];
    terms: CatalogRecord[];
    years: CatalogRecord[];
  };
  catalogError?: unknown;
  onCancel: () => void;
  onSave: (body: ImportRequest) => Promise<unknown>;
}) {
  const [document, setDocument] = useState(initialDocument);
  const [track, setTrack] = useState(initialDocument?.plan_track ?? "COMMON");
  const [baseID, setBaseID] = useState(initialVersion?.base_id ?? undefined);
  const [termID, setTermID] = useState(
    initialVersion?.academic_term_id ?? undefined,
  );
  const [semester, setSemester] = useState(initialDocument?.semester ?? 1);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const base = versions.find((v) => v.id === baseID);
  const framework = versions.find((v) => v.id === base?.framework_id);
  const catalogName = (
    records: CatalogRecord[] | undefined,
    id: number | null | undefined,
  ) => String(records?.find((r) => r.id === id)?.name ?? "Chưa xác định");
  async function save() {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    if (!document || !base || !termID) return;
    setBusy(true);
    setError(undefined);
    try {
      const body: ImportRequest = {
        kind: "PLAN",
        track,
        base_id: base.id,
        academic_term_id: termID,
        source: {
          ...document,
          plan_track: track,
          semester,
          items: document.items.map((item) => ({ ...item, semester })),
          code: values.code,
          name: values.name,
        },
        target_id: target?.id,
        expected_revision: target?.revision ?? 0,
        idempotency_key: crypto.randomUUID(),
      };
      const result = await previewImport(body);
      setIssues(result.issues);
      if (result.can_commit)
        await onSave({ ...body, preview_token: result.preview_token });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      width={1180}
      title={target ? "Chỉnh sửa kế hoạch học kỳ" : "Thêm kế hoạch học kỳ"}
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
            disabled={!document || !base || !termID || !!catalogError}
            onClick={() => void save()}
          >
            Lưu bản nháp
          </Button>
        </Space>
      }
    >
      <Space orientation="vertical" size="middle" className="w-full">
        <Typography.Paragraph type="secondary">
          Mỗi kế hoạch thuộc một học kỳ của một CTĐT áp dụng. Kỳ chung gắn với
          CTĐT cơ sở; xem cả khóa tại tab Toàn khóa.
        </Typography.Paragraph>
        <Form
          form={form}
          layout="vertical"
          disabled={busy}
          initialValues={{
            code: initialDocument?.code,
            name: initialDocument?.name,
          }}
        >
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={14}>
              <Card size="small" title="Thông tin kế hoạch">
                <Row gutter={16}>
                  <Col xs={24} sm={8}>
                    <Form.Item label="Phần kế hoạch" required>
                      <Select
                        aria-label="Phần kế hoạch"
                        value={track}
                        disabled={busy || !!target}
                        options={Object.entries(planTrackLabels).map(
                          ([value, label]) => ({ value, label }),
                        )}
                        onChange={(value) => {
                          setTrack(value);
                          setBaseID(undefined);
                          setIssues([]);
                          setError(undefined);
                        }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={16}>
                    <Form.Item label="CTĐT áp dụng đã công bố" required>
                      <Select
                        aria-label="CTĐT áp dụng đã công bố"
                        value={baseID}
                        showSearch
                        optionFilterProp="label"
                        options={versions
                          .filter(
                            (v) =>
                              v.kind === "APPLIED" &&
                              v.status === "PUBLISHED" &&
                              (track === "COMMON"
                                ? !v.specialization_id
                                : !!v.specialization_id),
                          )
                          .map((v) => ({
                            value: v.id,
                            label: `${v.name} — v${v.version}`,
                          }))}
                        onChange={(value) => {
                          setBaseID(value);
                          setIssues([]);
                          setError(undefined);
                        }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item label="Kỳ thứ" required>
                      <InputNumber
                        aria-label="Kỳ thứ"
                        min={1}
                        max={document?.semester_count ?? 20}
                        value={semester}
                        disabled={busy || !!initialVersion}
                        onChange={(value) => setSemester(value ?? 1)}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={16}>
                    <Form.Item label="Học kỳ thực tế" required>
                      <Select
                        aria-label="Học kỳ thực tế"
                        value={termID}
                        showSearch
                        optionFilterProp="label"
                        disabled={busy || !!initialVersion}
                        options={(catalogs?.terms ?? []).map((term) => ({
                          value: term.id,
                          label: `${String(term.code)} ${String(
                            catalogs?.years.find(
                              (year) => year.id === term.academic_year_id,
                            )?.code ?? "",
                          )}`,
                        }))}
                        onChange={setTermID}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item
                      name="code"
                      label="Mã kế hoạch"
                      rules={[{ required: true, whitespace: true }]}
                    >
                      <Input disabled={busy || !!target} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={16}>
                    <Form.Item
                      name="name"
                      label="Tên kế hoạch"
                      rules={[{ required: true, whitespace: true }]}
                    >
                      <Input />
                    </Form.Item>
                  </Col>
                </Row>
              </Card>
            </Col>
            <Col xs={24} lg={10}>
              <Card size="small" title="Phạm vi theo CTĐT áp dụng">
                <Descriptions
                  size="small"
                  column={1}
                  items={[
                    {
                      key: "major",
                      label: "Ngành",
                      children: catalogName(catalogs?.majors, base?.major_id),
                    },
                    {
                      key: "cohort",
                      label: "Khóa",
                      children: catalogName(catalogs?.cohorts, base?.cohort_id),
                    },
                    {
                      key: "specialization",
                      label: "Chuyên ngành",
                      children: base?.specialization_id
                        ? catalogName(
                            catalogs?.specializations,
                            base.specialization_id,
                          )
                        : track === "COMMON"
                          ? "Phần chung"
                          : "Chưa gắn danh mục chuyên ngành",
                    },
                    {
                      key: "framework",
                      label: "Khung",
                      children: framework
                        ? `${framework.name} — v${framework.version}`
                        : "Chưa chọn CTĐT",
                    },
                    {
                      key: "credits",
                      label: "TC tốt nghiệp theo khung",
                      children:
                        framework?.document.graduation_credits ??
                        "Chưa xác định",
                    },
                  ]}
                />
              </Card>
            </Col>
          </Row>
        </Form>
        <Card
          size="small"
          title="Học phần và nhóm tự chọn"
          extra={document ? `${document.items.length} dòng` : undefined}
        >
          <Space orientation="vertical" size="middle" className="w-full">
            {document && (
              <DocumentEditor
                hideMetadata
                value={document}
                disabled={busy}
                onChange={(value) => {
                  setDocument(value);
                  setIssues([]);
                  setError(undefined);
                }}
              />
            )}
          </Space>
        </Card>
        {(error || !!catalogError) && (
          <Alert
            type="error"
            showIcon
            title={error ?? errorMessage(catalogError)}
          />
        )}
        {issues.length > 0 && <IssueTable issues={issues} />}
      </Space>
    </Modal>
  );
}
