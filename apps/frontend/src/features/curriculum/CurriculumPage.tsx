import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { Link, Navigate, useNavigate, useParams, useLocation } from "react-router";
import {
  frameworkPath,
  frameworkTabs,
  frameworkDetailPath,
  appliedPath,
  appliedTabs,
  appliedDetailPath,
  planPath,
  planTabs,
  planDetailPath,
  planTrackLabels, planCodeLabel } from "./frameworkNavigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Form,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import {
  getCatalogRecords,
  type CatalogResource,
  type CatalogRecord,
} from "../../shared/api/client";
import {
  allVersions,
  getPlanSummary,
  getVersion,
  previewImport,
  commitImport,
  type ImportRequest,
  type Preview,
  type Version,
  type Detail,
  type Document,
} from "./api";
import {
  labels,
  StatusTag,
  statusLabels,
  errorMessage,
  itemColumns,
  CreditSummary,
  IssueTable,
} from "./CurriculumTables";
import VersionDetail from "./CurriculumDetail";
import DocumentEditor from "./CurriculumEditor";
import AppliedCurriculumModal from "./AppliedCurriculumModal";
import PlanCurriculumModal from "./PlanCurriculumModal";
import PlanImportModal from "./PlanImportModal";
import { useCan } from "../auth/session";
import { centerColumn, wideNumberColumn } from "../../shared/ui/columns";
import { foldText } from "../../shared/text";
import { useUrlFilters } from "../../shared/ui/useUrlFilters";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
async function catalogs(resource: CatalogResource): Promise<CatalogRecord[]> {
  const items: CatalogRecord[] = [];
  let page = 1;
  for (;;) {
    const batch = await getCatalogRecords(resource, { page, page_size: 100 });
    items.push(...batch.items);
    if (items.length >= batch.pagination.total_count) return items;
    page++;
  }
}
export default function CurriculumPage({ kind }: { kind: string }) {
  const canWrite = useCan("curriculum.write");
  const canReadLog = useCan("accounts.manage");
  const client = useQueryClient();
  const navigate = useNavigate();
  const { versionId, tab } = useParams();
  const hasDetailRoute = ["FRAMEWORK", "APPLIED", "PLAN"].includes(kind);
  const pagePath =
    kind === "PLAN"
      ? planPath
      : kind === "APPLIED"
        ? appliedPath
        : frameworkPath;
  const pageTabs =
    kind === "PLAN"
      ? planTabs
      : kind === "APPLIED"
        ? appliedTabs
        : frameworkTabs;
  const detailPath =
    kind === "PLAN"
      ? planDetailPath
      : kind === "APPLIED"
        ? appliedDetailPath
        : frameworkDetailPath;
  const detailPage = hasDetailRoute && versionId !== undefined;
  const routeID =
    versionId &&
    /^[1-9][0-9]*$/.test(versionId) &&
    Number.isSafeInteger(Number(versionId))
      ? Number(versionId)
      : undefined;
  const defaultTab =
    kind === "APPLIED" ? "dashboard" : kind === "PLAN" ? "summary" : "items";
  const activeTab = tab && Object.hasOwn(pageTabs, tab) && (canReadLog || tab !== "history") ? tab : defaultTab;
  const [selected, setSelected] = useState<number>();
  // The detail page remembers how the list was filtered, to return to it.
  const location = useLocation();
  const listPath = `${pagePath}${(location.state as { from?: string } | null)?.from ?? ""}`;
  const [read, update] = useUrlFilters();
  const search = read("search");
  // Applied curricula open on the effective (published) ones; archived versions are a filter away.
  const defaultStatus = kind === "APPLIED" ? "PUBLISHED" : undefined;
  // "all" says the default status was cleared on purpose.
  const status = read("status") === "all" ? undefined : read("status") || defaultStatus;
  const cohortFilter = Number(read("cohort")) || undefined;
  const semesterFilter = Number(read("semester")) || undefined;
  const trackFilter = read("track") || undefined;
  const clearFilters = () => update({ search: undefined, status: undefined, cohort: undefined, semester: undefined, track: undefined });
  const [open, setOpen] = useState(false);
  const [planImportOpen, setPlanImportOpen] = useState(false);
  const [source, setSource] = useState<unknown>();
  const [sourceText, setSourceText] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [request, setRequest] = useState<ImportRequest>();
  const [importError, setImportError] = useState<string>();
  const [editTarget, setEditTarget] = useState<Version>();
  const [appliedInitial, setAppliedInitial] = useState<Detail>();
  const [form] = Form.useForm();
  const versions = useQuery({
    queryKey: ["curriculum", "versions"],
    queryFn: allVersions,
  });
  const planSummary = useQuery({
    queryKey: ["curriculum", "plan-summary"],
    queryFn: getPlanSummary,
    enabled: kind === "PLAN" && !detailPage,
  });
  const planStatus = new Map(
    (planSummary.data?.plans ?? []).map((plan) => [plan.version_id, plan]),
  );
  const detail = useQuery({
    queryKey: ["curriculum", detailPage ? routeID : selected],
    queryFn: () => getVersion((detailPage ? routeID : selected)!),
    enabled: detailPage ? routeID !== undefined : selected !== undefined,
  });
  const metadata = useQuery({
    queryKey: ["curriculum", "catalogs"],
    queryFn: async () => {
      const [majors, cohorts, specializations, terms, years] =
        await Promise.all([
          catalogs("majors"),
          catalogs("cohorts"),
          catalogs("specializations"),
          catalogs("academic-terms"),
          catalogs("academic-years"),
        ]);
      return { majors, cohorts, specializations, terms, years };
    },
  });
  const save = useMutation({
    mutationFn: commitImport,
    onSuccess: async (result) => {
      setOpen(false);
      if (hasDetailRoute) {
        void navigate(
          detailPath(
            result.version.id,
            routeID === result.version.id ? activeTab : defaultTab,
          ),
        );
      } else {
        setSelected(result.version.id);
      }
      await client.invalidateQueries({ queryKey: ["curriculum"] });
    },
    onError: (e) => setImportError(errorMessage(e)),
  });
  const previewMutation = useMutation({
    mutationFn: previewImport,
    onSuccess: (result) => {
      setPreview(result);
      setImportError(undefined);
    },
    onError: (e) => setImportError(errorMessage(e)),
  });
  const currentKind = kind === "COURSES" ? "FRAMEWORK" : kind;
  const cohortOf = (v: Version) =>
    metadata.data?.cohorts.find((c) => c.id === v.cohort_id);
  const cohortLabel = (v: Version) => {
    const cohort = cohortOf(v);
    // Most cohorts are named by their code; it is not written twice.
    return cohort ? [...new Set([String(cohort.name ?? ""), String(cohort.code ?? "")])].filter(Boolean).join(" · ") : "Chưa gán khóa";
  };
  // Cohorts in code order (DHCQ2022 = K46 first); a version without a cohort goes last.
  const cohortKey = (v: Version) =>
    v.cohort_id == null ? "\uffff" : String(cohortOf(v)?.code ?? v.cohort_id);
  const byCohort = (a: Version, b: Version) =>
    cohortKey(a).localeCompare(cohortKey(b), "vi", { numeric: true });
  const list = (versions.data ?? [])
    .filter(
      (v) =>
        v.kind === currentKind &&
        (!status || v.status === status) &&
        (!cohortFilter || v.cohort_id === cohortFilter) &&
        (!semesterFilter || v.document.semester === semesterFilter) &&
        (!trackFilter || v.document.plan_track === trackFilter) &&
        foldText(`${v.code} ${v.name}`).includes(foldText(search)),
    )
    .sort((a, b) =>
      kind === "PLAN"
        ? byCohort(a, b) ||
          (a.document.semester ?? 0) - (b.document.semester ?? 0) ||
          (a.specialization_id ?? 0) - (b.specialization_id ?? 0) ||
          b.version - a.version
        : kind !== "APPLIED"
        ? 0
        : byCohort(a, b) ||
          // The common part (no specialization) precedes the specialized parts, newest version first.
          (a.specialization_id ?? 0) - (b.specialization_id ?? 0) ||
          a.code.localeCompare(b.code) ||
          b.version - a.version,
    );
  function begin(edit?: Detail, revision = false) {
    setAppliedInitial(edit);
    form.resetFields();
    setSourceText("");
    setSource(edit?.document);
    setEditTarget(edit && !revision ? edit.version : undefined);
    setPreview(undefined);
    setRequest(undefined);
    setImportError(undefined);
    form.setFieldsValue(
      edit ? { ...edit.version, track: "SOFTWARE" } : { track: "SOFTWARE" },
    );
    setOpen(true);
  }
  async function prepare() {
    try {
      const values = await form.validateFields();
      if (!source) {
        setImportError("Chọn tệp dữ liệu để nhập.");
        return;
      }
      const body: ImportRequest = {
        kind: currentKind,
        source: sourceText ? undefined : source,
        source_text: sourceText || undefined,
        ...values,
        target_id: editTarget?.id,
        expected_revision: editTarget?.revision ?? 0,
        idempotency_key: crypto.randomUUID(),
      };
      setRequest(body);
      previewMutation.mutate(body);
    } catch {
      /* Form shows missing fields. */
    }
  }
  const options = (items: CatalogRecord[] | undefined) =>
    (items ?? []).map((r) => ({
      value: r.id,
      label: `${r.code ?? ""} — ${r.name ?? ""}`,
    }));
  const listView = (
    <Space orientation="vertical" size="middle" className="w-full">
      <div className="catalog-toolbar">
        {canWrite && <Button
          type="primary"
          onClick={() =>
            kind === "PLAN" ? setPlanImportOpen(true) : begin()
          }
        >
          Nhập dữ liệu
        </Button>}
        {canWrite && <Button
          onClick={() => {
            const initial: Document = {
              schema_version: "curriculum.v1",
              kind: currentKind,
              ...(currentKind === "PLAN"
                ? { plan_track: "COMMON" }
                : {}),
              code: "",
              name: "",
              ...(currentKind === "PLAN" ? { semester: 1 } : {}),
              semester_count: currentKind === "FRAMEWORK" ? 8 : 9,
              duration_years: currentKind === "FRAMEWORK" ? 4 : 4.5,
              graduation_credits: null,
              strategy: "SINGLE_SOURCE",
              replacement_semesters: [],
              framework_evidence: "",
              items: [],
              blocks: [],
              selection_groups: [],
              semester_summaries: [],
            };
            begin();
            setSource(initial);
          }}
        >
          Tạo mới
        </Button>}
      </div>
      <FilterBar onClear={Boolean(search || cohortFilter || trackFilter || semesterFilter || status !== defaultStatus) && clearFilters} total={versions.data ? list.length : undefined}>
        <DebouncedInput
          allowClear
          prefix={<SearchOutlined aria-hidden="true" />}
          className="catalog-filter catalog-filter-wide"
          placeholder="Tìm mã hoặc tên chương trình"
          value={search}
          onValueChange={(value) => update({ search: value })}
        />
        {(kind === "APPLIED" || kind === "PLAN") && (
          <Select
            allowClear
            prefix="Khóa"
            placeholder="Tất cả"
            aria-label="Khóa"
            value={cohortFilter}
            onChange={(value?: number) => update({ cohort: value })}
            className="catalog-filter"
            options={(metadata.data?.cohorts ?? []).map((c) => ({
              value: c.id,
              label: `${String(c.name ?? "")} · ${String(c.code ?? "")}`,
            }))}
          />
        )}
        {kind === "PLAN" && (
          <>
            <Select
              allowClear
              prefix="Phần"
              placeholder="Tất cả"
              aria-label="Phần kế hoạch"
              value={trackFilter}
              onChange={(value?: string) => update({ track: value })}
              className="catalog-filter catalog-filter-narrow"
              options={Object.entries(planTrackLabels).map(([value, label]) => ({
                value,
                label,
              }))}
            />
            <Select
              allowClear
              prefix="Học kỳ"
              placeholder="Tất cả"
              aria-label="Học kỳ"
              value={semesterFilter}
              onChange={(value?: number) => update({ semester: value })}
              className="catalog-filter catalog-filter-narrow"
              options={Array.from({ length: 9 }, (_, i) => ({
                value: i + 1,
                label: `Kỳ ${i + 1}`,
              }))}
            />
          </>
        )}
        <Select
          allowClear
          prefix="Trạng thái"
          placeholder="Tất cả"
          aria-label="Trạng thái"
          value={status}
          onChange={(value?: string) => update({ status: value ?? (defaultStatus ? "all" : undefined) })}
          className="catalog-filter catalog-filter-narrow"
          options={Object.entries(statusLabels).map(
            ([value, label]) => ({
              value,
              label,
            }),
          )}
        />
      </FilterBar>
      <div className="catalog-table-scroll">
        <Table<Version>
          scroll={{ x: true }}
          rowKey="id"
          loading={versions.isLoading}
          dataSource={list}
          pagination={{ pageSize: 10 }}
          columns={[
            // A term plan's code and name repeat its cohort, term and part, so only the cohort is shown.
            ...(kind === "APPLIED" || kind === "PLAN"
              ? [
                  {
                    title: "Khóa",
                    key: "cohort",
                    render: (_: unknown, v: Version) => cohortLabel(v),
                    sorter: byCohort,
                    sortDirections: ["ascend" as const, "descend" as const],
                  },
                ]
              : []),
            ...(kind === "PLAN" ? [] : [{ title: "Mã", dataIndex: "code" }]),
            ...(kind === "PLAN" || list.every((v) => v.name === v.code) ? [] : [{ title: "Tên", dataIndex: "name" }]),
            ...(kind === "APPLIED"
              ? [
                  {
                    ...centerColumn, title: "Phần",
                    render: (_: unknown, v: Version) =>
                      v.specialization_id == null ? (
                        <Tag>Chung</Tag>
                      ) : (
                        <Tag color="blue">
                          {String(
                            metadata.data?.specializations.find(
                              (s) => s.id === v.specialization_id,
                            )?.name ?? "Chuyên ngành",
                          )}
                        </Tag>
                      ),
                  },
                ]
              : []),
            ...(kind === "PLAN"
              ? [
                  {
                    ...centerColumn, title: "Học kỳ",
                    render: (_: unknown, v: Version) =>
                      v.document.semester ? (
                        <Space orientation="vertical" size={0}>
                          <span>Kỳ {v.document.semester}</span>
                          <Typography.Text type="secondary">
                            {v.document.term_code} {v.document.academic_year}
                          </Typography.Text>
                        </Space>
                      ) : (
                        "Mô hình cũ, cần nhập lại"
                      ),
                  },
                  {
                    ...centerColumn, title: "Phần kế hoạch",
                    render: (_: unknown, v: Version) =>
                      ({
                        COMMON: "Chung",
                        SOFTWARE: "Phần mềm",
                        NETWORK: "Mạng máy tính",
                      })[v.document.plan_track ?? ""] ??
                      "Chưa xác định",
                  },
                  {
                    ...wideNumberColumn, title: "TC phải đăng ký",
                    render: (_: unknown, v: Version) =>
                      planStatus.get(v.id)?.totals.to_register ?? "—",
                  },
                  {
                    ...centerColumn, title: "Đối chiếu CTĐT",
                    render: (_: unknown, v: Version) => {
                      const plan = planStatus.get(v.id);
                      if (!plan) return "—";
                      return plan.unreconciled > 0 ? (
                        <Link to={planDetailPath(v.id, "reconcile")} state={{ from: location.search }}>
                          <Tag color="warning">{plan.unreconciled} dòng chờ</Tag>
                        </Link>
                      ) : (
                        <Tag color="success">Đã xong</Tag>
                      );
                    },
                  },
                  {
                    ...centerColumn, title: "Cách tạo",
                    render: (_: unknown, v: Version) =>
                      v.document.cloned_from ? (
                        <Tooltip
                          title={`Chép từ ${planCodeLabel(v.document.cloned_from.code)} v${v.document.cloned_from.version}`}
                        >
                          <Tag>Bản chép</Tag>
                        </Tooltip>
                      ) : (
                        "Trực tiếp"
                      ),
                  },
                ]
              : []),
            { ...centerColumn, title: "Phiên bản", dataIndex: "version" },
            {
              ...centerColumn, title: "Trạng thái",
              dataIndex: "status",
              render: (v: string) => <StatusTag status={v} />,
            },
            {
              ...centerColumn, title: "",
              render: (_, v) =>
                hasDetailRoute ? (
                  <Link to={detailPath(v.id)} state={{ from: location.search }}>Chi tiết</Link>
                ) : (
                  <Button onClick={() => setSelected(v.id)}>
                    Chi tiết
                  </Button>
                ),
            },
          ]}
        />
      </div>
    </Space>
  );
  if (detailPage && routeID === undefined)
    return <Navigate to={pagePath} replace />;
  if (detailPage && tab !== activeTab)
    return <Navigate to={detailPath(routeID!, activeTab)} replace state={location.state} />;
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">
        {detailPage
          ? (detail.data?.version.name ?? `Chi tiết ${labels[kind]}`)
          : labels[kind]}
      </h1>
      <Space
        orientation="vertical"
        size="large"
        className="catalog-page-content"
      >
        {/* A loaded version carries its own back button in its heading. */}
        {detailPage && detail.data?.version.kind !== currentKind && (
          <div>
            <Button onClick={() => void navigate(listPath)}>
              Quay lại danh sách
            </Button>
          </div>
        )}
        {detailPage && detail.isPending && (
          <Card className="catalog-card" loading />
        )}
        {!detailPage && (
          <Card className="catalog-card">
            <Space orientation="vertical" size="middle" className="w-full">
              {(versions.error || detail.error) && (
                <Alert
                  type="error"
                  showIcon
                  title={errorMessage(versions.error ?? detail.error)}
                />
              )}
              {listView}
            </Space>
          </Card>
        )}
        {detailPage && detail.error && (
          <Alert
            type="error"
            showIcon
            title={errorMessage(detail.error)}
            action={
              <Button onClick={() => void detail.refetch()}>Thử lại</Button>
            }
          />
        )}
        {detailPage &&
          detail.data &&
          detail.data.version.kind !== currentKind && (
            <Alert
              type="error"
              showIcon
              title={`Phiên bản này không thuộc ${labels[kind]}.`}
            />
          )}
        {detail.data &&
          (!detailPage || detail.data.version.kind === currentKind) && (
            <VersionDetail
              key={detail.data.version.id}
              detail={detail.data}
              versions={versions.data ?? []}
              onEdit={() => begin(detail.data)}
              onBack={detailPage ? () => void navigate(listPath) : undefined}
              onRevision={() => begin(detail.data, true)}
              activeTab={detailPage ? activeTab : undefined}
              onTabChange={
                detailPage
                  ? (key) => void navigate(detailPath(routeID!, key), { state: location.state })
                  : undefined
              }
            />
          )}
      </Space>
      {planImportOpen && (
        <PlanImportModal
          versions={versions.data ?? []}
          specializations={metadata.data?.specializations}
          onCancel={() => setPlanImportOpen(false)}
          onDone={async () => {
            setPlanImportOpen(false);
            await client.invalidateQueries({ queryKey: ["curriculum"] });
          }}
        />
      )}
      {kind === "APPLIED" ? (
        open && (
          <AppliedCurriculumModal
            initialDocument={isDocument(source) ? source : undefined}
            initialVersion={appliedInitial?.version}
            target={editTarget}
            versions={versions.data ?? []}
            catalogs={metadata.data}
            catalogError={metadata.error}
            onCancel={() => setOpen(false)}
            onSave={(body) => save.mutateAsync(body)}
          />
        )
      ) : kind === "PLAN" ? (
        open && (
          <PlanCurriculumModal
            initialDocument={isDocument(source) ? source : undefined}
            initialVersion={appliedInitial?.version}
            target={editTarget}
            versions={versions.data ?? []}
            catalogs={metadata.data}
            catalogError={metadata.error}
            onCancel={() => setOpen(false)}
            onSave={(body) => save.mutateAsync(body)}
          />
        )
      ) : (
        <Modal
          open={open}
          title={
            editTarget ? "Chỉnh sửa bản nháp" : "Nhập / tạo phiên bản nháp"
          }
          width={1100}
          onCancel={() => {
            if (!save.isPending && !previewMutation.isPending) setOpen(false);
          }}
          footer={
            <Space>
              <Button
                disabled={save.isPending || previewMutation.isPending}
                onClick={prepare}
              >
                Xem trước
              </Button>
              <Button
                type="primary"
                loading={save.isPending}
                disabled={
                  !preview?.can_commit || !request || previewMutation.isPending
                }
                onClick={() =>
                  save.mutate({
                    ...request!,
                    preview_token: preview!.preview_token,
                    idempotency_key: request!.idempotency_key,
                  })
                }
              >
                Lưu bản nháp
              </Button>
            </Space>
          }
        >
          <Space direction="vertical" style={{ width: "100%" }}>
            <Alert
              type="info"
              title="Nhập CTĐT JSON gốc, kế hoạch K46 hoặc khung đã chuyển đổi. Chọn phạm vi từ danh mục; dữ liệu chưa tự công bố."
            />
            <input
              aria-label="Tệp dữ liệu chương trình"
              type="file"
              accept=".json,application/json"
              disabled={save.isPending || previewMutation.isPending}
              onChange={async (e) => {
                setPreview(undefined);
                setRequest(undefined);
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 10 * 1024 * 1024) {
                  setImportError("Tệp vượt 10 MiB.");
                  return;
                }
                try {
                  const text = await file.text();
                  setSource(JSON.parse(text));
                  setSourceText(text);
                  setImportError(undefined);
                } catch {
                  setSource(undefined);
                  setImportError("Tệp JSON không hợp lệ.");
                }
              }}
            />
            <Form
              form={form}
              layout="inline"
              disabled={save.isPending || previewMutation.isPending}
              onValuesChange={() => {
                setPreview(undefined);
                setRequest(undefined);
              }}
            >
              <Form.Item
                name="major_id"
                label="Ngành"
                rules={[{ required: true }]}
              >
                <Select
                  style={{ width: 200 }}
                  options={options(metadata.data?.majors)}
                />
              </Form.Item>
              {currentKind !== "FRAMEWORK" && (
                <>
                  <Form.Item
                    name="cohort_id"
                    label="Khóa"
                    rules={[{ required: true }]}
                  >
                    <Select
                      style={{ width: 130 }}
                      options={options(metadata.data?.cohorts)}
                    />
                  </Form.Item>
                  <Form.Item name="specialization_id" label="Chuyên ngành">
                    <Select
                      allowClear
                      style={{ width: 220 }}
                      options={options(metadata.data?.specializations)}
                    />
                  </Form.Item>
                </>
              )}
              {currentKind === "PLAN" && (
                <Form.Item name="track" label="Nhánh">
                  <Select
                    style={{ width: 160 }}
                    options={[
                      { value: "SOFTWARE", label: "Phần mềm" },
                      { value: "NETWORK", label: "Mạng máy tính" },
                    ]}
                  />
                </Form.Item>
              )}
              {currentKind !== "FRAMEWORK" && (
                <>
                  <Form.Item name="framework_id" label="Khung">
                    <Select
                      allowClear
                      style={{ width: 230 }}
                      options={(versions.data ?? [])
                        .filter((v) => v.kind === "FRAMEWORK")
                        .map((v) => ({
                          value: v.id,
                          label: `${v.name} — v${v.version}`,
                        }))}
                    />
                  </Form.Item>
                  <Form.Item
                    name="base_id"
                    label={
                      currentKind === "PLAN" ? "CTĐT áp dụng" : "CTĐT cơ sở"
                    }
                  >
                    <Select
                      allowClear
                      style={{ width: 230 }}
                      options={(versions.data ?? [])
                        .filter(
                          (v) =>
                            v.kind === "APPLIED" &&
                            (currentKind === "PLAN" ||
                              v.document.strategy === "SINGLE_SOURCE"),
                        )
                        .map((v) => ({
                          value: v.id,
                          label: `${v.code} — v${v.version}`,
                        }))}
                    />
                  </Form.Item>
                </>
              )}
            </Form>
            {metadata.error && (
              <Alert type="error" title={errorMessage(metadata.error)} />
            )}
            {importError && <Alert type="error" title={importError} />}
            {isDocument(source) && (
              <DocumentEditor
                value={source}
                onChange={(value) => {
                  setSource(value);
                  setSourceText("");
                  setPreview(undefined);
                  setRequest(undefined);
                }}
                disabled={save.isPending || previewMutation.isPending}
              />
            )}
            {preview && (
              <>
                <CreditSummary detail={preview} />
                <Typography.Text>
                  {preview.document.items.length} dòng sau hợp thành
                </Typography.Text>
                <IssueTable issues={preview.issues} />
                <Table
                  rowKey="position"
                  dataSource={preview.document.items}
                  columns={itemColumns}
                  pagination={{ pageSize: 10 }}
                  scroll={{ x: 1000 }}
                />
              </>
            )}
          </Space>
        </Modal>
      )}
    </div>
  );
}
function isDocument(v: unknown): v is Document {
  return (
    !!v &&
    typeof v === "object" &&
    "schema_version" in v &&
    v.schema_version === "curriculum.v1" &&
    "items" in v &&
    Array.isArray(v.items)
  );
}
