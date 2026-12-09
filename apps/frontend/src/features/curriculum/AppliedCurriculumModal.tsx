import { useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Tag,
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
import { errorMessage, IssueTable, statusLabels } from "./CurriculumTables";
import DocumentEditor from "./CurriculumEditor";

type Props = {
  initialDocument?: Document;
  initialVersion?: Version;
  target?: Version;
  versions: Version[];
  catalogs?: {
    majors: CatalogRecord[];
    cohorts: CatalogRecord[];
    specializations: CatalogRecord[];
  };
  catalogError?: unknown;
  onCancel: () => void;
  onSave: (body: ImportRequest) => Promise<unknown>;
};

export default function AppliedCurriculumModal({
  initialDocument,
  initialVersion,
  target,
  versions,
  catalogs,
  catalogError,
  onCancel,
  onSave,
}: Props) {
  const [document, setDocument] = useState(initialDocument);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const fileInput = useRef<HTMLInputElement>(null);
  const frameworkID = Form.useWatch("framework_id", form);
  const majorID = Form.useWatch("major_id", form);
  const cohortID = Form.useWatch("cohort_id", form);
  const specializationID = Form.useWatch("specialization_id", form);
  const baseID = Form.useWatch("base_id", form);
  const [cloneNote, setCloneNote] = useState<string>();
  // Common parts a specialized curriculum can be cloned from: same major and cohort, published first.
  const commonParts = (major?: number, cohort?: number) =>
    versions
      .filter(
        (v) =>
          v.kind === "APPLIED" &&
          v.specialization_id == null &&
          v.major_id === major &&
          v.cohort_id === cohort &&
          v.id !== target?.id &&
          (v.status !== "ARCHIVED" || v.id === initialVersion?.base_id),
      )
      .sort(
        (a, b) =>
          Number(b.status === "PUBLISHED") - Number(a.status === "PUBLISHED") ||
          b.version - a.version,
      );
  const commons = commonParts(majorID, cohortID);
  const framework = versions.find(
    (v) => v.id === frameworkID && v.kind === "FRAMEWORK",
  );
  const options = (records: CatalogRecord[] = []) =>
    records.map((r) => ({
      value: r.id,
      label: [r.code, r.name].filter(Boolean).join(" — "),
    }));
  // Copies the common part's rows outside the specialization's semesters; own and adjusted rows stay.
  async function cloneCommon(commonID: number, source = document) {
    if (!source) return;
    setBusy(true);
    setError(undefined);
    try {
      const values = form.getFieldsValue();
      const result = await previewImport({
        kind: "APPLIED",
        part_only: true,
        clone: true,
        track: "",
        base_id: commonID,
        major_id: values.major_id,
        cohort_id: values.cohort_id,
        specialization_id: values.specialization_id,
        framework_id: values.framework_id,
        // The rows keep their origin, so copied rows are told apart from the specialization's own.
        source: {
          ...source,
          strategy: "CLONE_REPLACE",
          code: values.code ?? source.code,
          name: values.name ?? source.name,
        },
        target_id: target?.id,
        expected_revision: target?.revision ?? 0,
      });
      setDocument(result.document);
      setIssues(result.issues);
      const base = versions.find((v) => v.id === commonID);
      const copied = result.document.items.filter((i) => i.origin === "INHERITED").length;
      const semesters = result.document.replacement_semesters ?? [];
      setCloneNote(
        `Đã chép ${copied} học phần từ ${base?.code ?? "phần chung"} v${base?.version ?? ""}` +
          (semesters.length ? `, trừ các kỳ chuyên ngành HK${semesters.join(", HK")}.` : "."),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  // Without a common part the curriculum keeps only its own rows.
  function dropCommon() {
    setCloneNote(undefined);
    if (!document) return;
    setDocument({
      ...document,
      strategy: "SINGLE_SOURCE",
      items: document.items
        .filter((i) => i.origin !== "INHERITED")
        .map((i, position) => ({ ...i, position })),
    });
  }
  async function readFile(file?: File) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Tệp vượt 10 MiB.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const result = await previewImport({
        kind: "APPLIED",
        part_only: true,
        source_text: await file.text(),
        track: "",
      });
      setDocument(result.document);
      setIssues(result.issues);
      if (!form.getFieldValue("code"))
        form.setFieldValue("code", result.document.code);
      if (!form.getFieldValue("name"))
        form.setFieldValue("name", result.document.name);
      const selectedBase = form.getFieldValue("base_id");
      if (selectedBase) {
        setBusy(false);
        await cloneCommon(selectedBase, result.document);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    if (!document) return;
    setBusy(true);
    setError(undefined);
    try {
      const body: ImportRequest = {
        kind: "APPLIED",
        part_only: true,
        track: "",
        major_id: values.major_id,
        cohort_id: values.cohort_id,
        specialization_id: values.specialization_id,
        framework_id: values.framework_id,
        ...(values.specialization_id && values.base_id
          ? { base_id: values.base_id }
          : {}),
        source: { ...document, code: values.code, name: values.name },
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
      title={
        target
          ? "Chỉnh sửa bản nháp CTĐT áp dụng"
          : "Thêm chương trình đào tạo áp dụng"
      }
      width={1180}
      onCancel={() => {
        if (!busy) onCancel();
      }}
      closable={!busy}
      footer={
        <Space>
          <Button disabled={busy} onClick={onCancel}>
            Hủy
          </Button>
          <Button
            type="primary"
            loading={busy}
            disabled={!document || !!catalogError}
            onClick={() => void save()}
          >
            Lưu bản nháp
          </Button>
        </Space>
      }
    >
      <Space orientation="vertical" size="middle" className="w-full">
        <Typography.Paragraph type="secondary">
          Mỗi CTĐT được quản lý độc lập và đối soát với khung. CTĐT chuyên ngành
          chép học phần của phần chung khi tạo; sau đó không tự thay đổi theo
          phần chung.
        </Typography.Paragraph>
        <Form
          form={form}
          layout="vertical"
          disabled={busy}
          initialValues={{
            ...initialVersion,
            code: initialDocument?.code,
            name: initialDocument?.name,
          }}
          onValuesChange={(changed, all) => {
            setIssues([]);
            setError(undefined);
            if ("major_id" in changed)
              form.setFieldValue("specialization_id", undefined);
            if (
              !("major_id" in changed) &&
              !("cohort_id" in changed) &&
              !("specialization_id" in changed) &&
              !("base_id" in changed)
            )
              return;
            const specialized =
              !("major_id" in changed) && all.specialization_id != null;
            // A specialized curriculum defaults to the published common part of its cohort.
            const nextBase =
              "base_id" in changed
                ? changed.base_id
                : specialized
                  ? commonParts(all.major_id, all.cohort_id)[0]?.id
                  : undefined;
            if (!("base_id" in changed)) {
              if (nextBase === form.getFieldValue("base_id")) return;
              form.setFieldValue("base_id", nextBase);
            }
            if (nextBase) void cloneCommon(nextBase);
            else dropCommon();
          }}
        >
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={14}>
              <Card size="small" title="Thông tin chương trình">
                <Row gutter={16}>
                  <Col xs={24} sm={8}>
                    <Form.Item
                      name="code"
                      label="Mã chương trình"
                      rules={[{ required: true, whitespace: true }]}
                    >
                      <Input
                        disabled={busy || !!target}
                        placeholder="CQ22CT, CQ22CT-PM…"
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={16}>
                    <Form.Item
                      name="name"
                      label="Tên chương trình"
                      rules={[{ required: true, whitespace: true }]}
                    >
                      <Input placeholder="Phần chung / Phần mềm / Mạng máy tính" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item
                      name="major_id"
                      label="Ngành"
                      rules={[{ required: true }]}
                    >
                      <Select
                        showSearch
                        optionFilterProp="label"
                        options={options(catalogs?.majors)}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item
                      name="cohort_id"
                      label="Khóa"
                      rules={[{ required: true }]}
                    >
                      <Select options={options(catalogs?.cohorts)} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={specializationID ? 12 : 24}>
                    <Form.Item
                      name="specialization_id"
                      label="Chuyên ngành (nếu có)"
                    >
                      <Select
                        allowClear
                        placeholder="Phần chung — không phân chuyên ngành"
                        options={options(
                          catalogs?.specializations.filter(
                            (s) => s.major_id === majorID,
                          ),
                        )}
                      />
                    </Form.Item>
                  </Col>
                  {specializationID && (
                    <Col xs={24} sm={12}>
                      <Form.Item
                        name="base_id"
                        label="Phần chung kế thừa"
                        extra={
                          commons.length
                            ? "Chép học phần ngoài các kỳ chuyên ngành; bỏ trống nếu không kế thừa."
                            : "Khóa này chưa có phần chung."
                        }
                      >
                        <Select
                          allowClear
                          placeholder="Không kế thừa phần chung"
                          options={commons.map((v) => ({
                            value: v.id,
                            label: `${v.code} v${v.version} — ${statusLabels[v.status] ?? v.status}`,
                          }))}
                        />
                      </Form.Item>
                    </Col>
                  )}
                </Row>
              </Card>
            </Col>
            <Col xs={24} lg={10}>
              <Card size="small" title="Khung tham chiếu">
                <Form.Item
                  name="framework_id"
                  label="Phiên bản khung"
                  rules={[{ required: true }]}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    options={versions
                      .filter((v) => v.kind === "FRAMEWORK")
                      .map((v) => ({
                        value: v.id,
                        label: `${v.name} — v${v.version}`,
                      }))}
                  />
                </Form.Item>
                <Descriptions
                  column={1}
                  size="small"
                  items={[
                    {
                      key: "credits",
                      label: "Tín chỉ tốt nghiệp",
                      children:
                        framework?.document.graduation_credits == null
                          ? "Chưa xác định"
                          : `${framework.document.graduation_credits} TC`,
                    },
                    {
                      key: "status",
                      label: "Trạng thái khung",
                      children: framework
                        ? framework.status === "PUBLISHED"
                          ? "Đã công bố"
                          : "Chưa công bố"
                        : "Chưa chọn",
                    },
                  ]}
                />
                <Typography.Paragraph
                  type="secondary"
                  style={{ marginTop: 12 }}
                >
                  Chỉ tiêu tốt nghiệp và các yêu cầu khối, nhóm tự chọn tuân
                  theo khung. Phần chương trình này chỉ cần đối soát đầy đủ các
                  học phần đã nhập.
                </Typography.Paragraph>
              </Card>
            </Col>
          </Row>
        </Form>
        <Card
          size="small"
          title="Danh sách học phần"
          extra={document && <Tag>{document.items.length} học phần</Tag>}
        >
          <Space orientation="vertical" size="middle" className="w-full">
            {cloneNote && <Alert type="info" showIcon title={cloneNote} />}
            <Space wrap>
              <Button
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                Chọn tệp JSON
              </Button>
              {specializationID && baseID && (
                <Button
                  disabled={busy || !document}
                  onClick={() => void cloneCommon(baseID)}
                >
                  Chép lại từ phần chung
                </Button>
              )}
              <Typography.Text type="secondary">
                {document?.items.length
                  ? "Nhập tệp thay danh sách học phần"
                  : "Nhập học phần từ tệp JSON"}
              </Typography.Text>
              <input
                ref={fileInput}
                aria-label="Tệp dữ liệu chương trình"
                type="file"
                accept=".json,application/json"
                disabled={busy}
                style={{ display: "none" }}
                onChange={(event) => {
                  void readFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </Space>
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
