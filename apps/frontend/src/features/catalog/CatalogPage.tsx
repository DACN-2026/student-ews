import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useOutletContext } from "react-router";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import type { ColumnsType } from "antd/es/table";
import {
  createCatalogRecord,
  getCatalogHistory,
  getCatalogRecords,
  importCatalog,
  setCurrentAcademicTerm,
  updateCatalogRecord,
  type CatalogRecord,
  type CatalogResource,
  type CatalogImportResult,
} from "../../shared/api/client";
import { catalogNavigation } from "./catalogConfig";
import type { AdminLayoutOutletContext } from "../../app/AdminLayout";
import { useCan } from "../auth/session";
import { centerColumn, numberColumn } from "../../shared/ui/columns";

type EditorMode = "create" | "edit" | "current" | null;
type HistorySelection = { resource: CatalogResource; record: CatalogRecord } | null;

function recordLabel(record: CatalogRecord): string {
  const code = typeof record.code === "string" ? record.code : "";
  const name = typeof record.name === "string" && record.name ? record.name : "";
  if (name && code && name !== code) return code + " — " + name;
  return name || code || "Chưa có tên";
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

export default function CatalogPage({ activeResource }: { activeResource: CatalogResource }) {
  const canWrite = useCan("catalog.write");
  const canReadLog = useCan("accounts.manage");
  const navigate = useNavigate();
  const group = catalogNavigation.find((item) => item.tabs.some((tab) => tab.resource === activeResource))!;
  const { currentTermError } = useOutletContext<AdminLayoutOutletContext>();
  const [form] = Form.useForm<Record<string, unknown>>();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<EditorMode>(null);
  const [selected, setSelected] = useState<CatalogRecord | null>(null);
  const [historySelection, setHistorySelection] = useState<HistorySelection>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [codeFilter, setCodeFilter] = useState("");
  const [nameFilter, setNameFilter] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importContents, setImportContents] = useState("");
  const [importPreview, setImportPreview] = useState<{ resource: CatalogResource; contents: string; result: CatalogImportResult } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const resource = group.tabs.find((item) => item.resource === activeResource)!;
  const validPreview = importPreview?.resource === activeResource && importPreview.contents === importContents ? importPreview.result : null;
  const parentField = resource.fields.find((field) => field.kind === "parent");
  const listQuery = useQuery({
    queryKey: ["catalog", activeResource, codeFilter, nameFilter],
    queryFn: () => getCatalogRecords(activeResource, { code: codeFilter, name: nameFilter }),
  });
  const parentQuery = useQuery({
    queryKey: ["catalog", parentField?.parentResource],
    queryFn: () => getCatalogRecords(parentField!.parentResource!),
    enabled: Boolean(parentField),
  });
  const historyQuery = useQuery({
    queryKey: ["catalog", historySelection?.resource, historySelection?.record.id, "history"],
    queryFn: () => getCatalogHistory(historySelection!.resource, historySelection!.record.id),
    enabled: Boolean(historySelection),
  });
  const saveMutation = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      if (mode === "current") {
        return setCurrentAcademicTerm(selected!.id);
      }
      return mode === "edit"
        ? updateCatalogRecord(activeResource, selected!.id, values)
        : createCatalogRecord(activeResource, values);
    },
    onSuccess: async () => {
      setMode(null);
      setSelected(null);
      form.resetFields();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["catalog"] }),
        queryClient.invalidateQueries({ queryKey: ["catalog", activeResource] }),
      ]);
    },
    onError: (error) => setSaveError(error instanceof Error ? error.message : "Không lưu được danh mục."),
  });
  const previewMutation = useMutation({
    mutationFn: ({ resource, contents }: { resource: CatalogResource; contents: string }) => importCatalog(resource, contents, false),
    onSuccess: (result, variables) => { setImportPreview({ ...variables, result }); setImportError(null); },
    onError: (error) => setImportError(error instanceof Error ? error.message : "Không xem trước được file."),
  });
  const confirmMutation = useMutation({
    mutationFn: ({ resource, contents }: { resource: CatalogResource; contents: string }) => importCatalog(resource, contents, true),
    onSuccess: async (result, variables) => {
      setImportPreview({ ...variables, result });
      if (result.errors.length > 0) return;
      setImportError(null);
      setImportOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
    },
    onError: (error) => setImportError(error instanceof Error ? error.message : "Không nhập được file."),
  });

  useEffect(() => {
    if (!mode) return;
    setSaveError(null);
    if (mode === "edit" && selected) {
      const values: Record<string, unknown> = {};
      for (const field of resource.fields) values[field.name] = selected[field.name] ?? null;
      form.setFieldsValue(values);
    } else {
      form.resetFields();
    }
  }, [form, mode, resource.fields, selected]);

  const parentRecords = parentQuery.data?.items ?? [];
  // A name that only repeats the code on every row adds a column and a filter that say nothing new.
  const hasName = resource.fields.some((field) => field.name === "name");
  const rows = listQuery.data?.items ?? [];
  const showName = hasName && (nameFilter !== "" || rows.length === 0 || rows.some((row) => row.name !== row.code));
  const codeLabel = hasName ? "Mã" : resource.fields.find((field) => field.name === "code")!.label.replace(/ \(.*\)$/, "");

  const columns = useMemo<ColumnsType<CatalogRecord>>(() => {
    const displayedFields = resource.fields.filter((field) => field.name !== "course_time" && (field.name !== "name" || showName));
    const configured: ColumnsType<CatalogRecord> = displayedFields.map((field) => ({
      title: field.label,
      dataIndex: field.name,
      key: field.name,
      ...(field.kind === "number" ? numberColumn : {}),
      render: (value: unknown) => {
        if (field.kind === "parent") {
          const parent = parentRecords.find((item) => item.id === Number(value));
          return parent ? recordLabel(parent) : "—";
        }
        if (field.name === "name" && (value === null || value === "")) return "Chưa có tên";
        return displayValue(value);
      },
    }));
    if (activeResource === "academic-terms") {
      configured.push({
        ...centerColumn, title: "Trạng thái",
        key: "is_current",
        render: (_, record) => record.is_current ? <Tag color="green">Hiện tại</Tag> : "—",
      });
    }
    configured.push({
      ...centerColumn, title: "Thao tác",
      key: "actions",
      render: (_, record) => (
        <Space wrap>
          {canWrite && activeResource === "academic-terms" && !record.is_current && (
            <Button size="small" onClick={() => openCurrent(record)}>Đặt hiện tại</Button>
          )}
          {canWrite && <Button size="small" onClick={() => openEdit(record)}>Sửa</Button>}
          {canReadLog && <Button size="small" onClick={() => setHistorySelection({ resource: activeResource, record })}>Lịch sử</Button>}
        </Space>
      ),
    });
    return configured;
  }, [activeResource, canWrite, canReadLog, parentRecords, resource.fields, showName]);

  function openCreate() {
    setSelected(null);
    setSaveError(null);
    setMode("create");
  }

  function openEdit(record: CatalogRecord) {
    setSelected(record);
    setSaveError(null);
    setMode("edit");
  }

  function openCurrent(record: CatalogRecord) {
    setSelected(record);
    setSaveError(null);
    setMode("current");
  }

  const editorFields = mode === "current"
    ? []
    : resource.fields;
  const selectedHistory = historySelection?.record;

  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">{resource.label}</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        {currentTermError && <Alert type="error" showIcon title="Không tải được kỳ hiện tại." />}
        <Card className="catalog-card">
          <Tabs
            activeKey={activeResource}
            onChange={(key) => {
              const tab = group.tabs.find((item) => item.resource === key)!;
              void navigate(tab.path);
            }}
            items={group.tabs.map((item) => ({ key: item.resource, label: item.label }))}
          />
          <Space orientation="vertical" size="middle" className="w-full">
            <div className="catalog-toolbar">
              {canWrite && <Button type="primary" onClick={openCreate}>Thêm {resource.label.toLocaleLowerCase("vi-VN")}</Button>}
              {canWrite && <Button onClick={() => { setImportContents(""); setImportPreview(null); setImportError(null); setImportOpen(true); }}>Nhập JSON</Button>}
            </div>
            <FilterBar onClear={Boolean(codeFilter || nameFilter) && (() => { setCodeFilter(""); setNameFilter(""); })}>
              <Input
                className="catalog-filter"
                allowClear
                aria-label="Lọc theo mã"
                prefix={codeLabel}
                placeholder="Tất cả"
                value={codeFilter}
                onChange={(event) => setCodeFilter(event.target.value)}
              />
              {showName && <Input
                className="catalog-filter"
                allowClear
                aria-label="Lọc theo tên"
                prefix="Tên"
                placeholder="Tất cả"
                value={nameFilter}
                onChange={(event) => setNameFilter(event.target.value)}
              />}
            </FilterBar>
            {listQuery.isError && <Alert type="error" showIcon title="Không tải được danh mục." />}
            <div className="catalog-table-scroll">
              <Table<CatalogRecord>
                rowKey="id"
                loading={listQuery.isPending}
                dataSource={listQuery.data?.items ?? []}
                columns={columns}
                pagination={false}
                scroll={{ x: true }}
                locale={{ emptyText: "Chưa có dữ liệu danh mục." }}
              />
            </div>
            {listQuery.data && (
              <Typography.Text type="secondary">
                {listQuery.data.pagination.total_count} mục
              </Typography.Text>
            )}
          </Space>
        </Card>
      </Space>

      <Modal
        title={mode === "create" ? "Thêm " + resource.label.toLocaleLowerCase("vi-VN") : mode === "edit" ? "Sửa " + resource.label.toLocaleLowerCase("vi-VN") : "Đặt kỳ hiện tại"}
        open={mode !== null}
        onCancel={() => setMode(null)}
        onOk={() => form.submit()}
        confirmLoading={saveMutation.isPending}
        destroyOnHidden
        okText="Lưu"
        cancelText="Hủy"
      >
        {saveError && <Alert className="mb-4" type="error" showIcon title={saveError} />}
        <Form form={form} layout="vertical" onFinish={(values) => saveMutation.mutate(values)}>
          {mode === "current" ? (
            <Typography.Paragraph>
              Đặt {selected ? recordLabel(selected) : "học kỳ"} làm kỳ hiện tại của toàn hệ thống.
            </Typography.Paragraph>
          ) : editorFields.map((field) => (
            <Form.Item
              key={field.name}
              name={field.name}
              label={field.label}
              rules={field.required ? [{ required: true, message: "Trường này bắt buộc." }] : undefined}
            >
              {field.kind === "parent" ? (
                <Select
                  showSearch
                  optionFilterProp="label"
                  loading={parentQuery.isPending}
                  options={parentRecords.map((item) => ({ value: item.id, label: recordLabel(item) }))}
                  placeholder="Chọn mục"
                />
              ) : field.kind === "number" ? (
                <InputNumber className="w-full" min={1900} max={9999} precision={0} />
              ) : (
                <Input allowClear={field.nullable} />
              )}
            </Form.Item>
          ))}
        </Form>
      </Modal>

      <Modal
        title={"Nhập JSON — " + resource.label}
        open={importOpen}
        onCancel={() => setImportOpen(false)}
        onOk={() => confirmMutation.mutate({ resource: activeResource, contents: importContents })}
        okText="Xác nhận nhập"
        okButtonProps={{ disabled: !validPreview || validPreview.errors.length > 0 || previewMutation.isPending }}
        confirmLoading={confirmMutation.isPending}
      >
        <Space orientation="vertical" className="w-full">
          <a href={"/catalog-templates/" + activeResource + ".json"} download>Tải template {resource.label.toLocaleLowerCase("vi-VN")}</a>
          <input type="file" accept=".json,application/json" aria-label="Chọn file JSON" onChange={async (event) => {
            const file = event.target.files?.[0];
            setImportPreview(null);
            setImportError(null);
            if (!file) { setImportContents(""); return; }
            if (file.size > 1024 * 1024) { setImportContents(""); setImportError("File vượt quá 1 MiB."); return; }
            setImportContents(await file.text());
          }} />
          <Button disabled={!importContents} loading={previewMutation.isPending} onClick={() => previewMutation.mutate({ resource: activeResource, contents: importContents })}>Xem trước</Button>
          {importError && <Alert type="error" showIcon title={importError} />}
          {validPreview && <>
            <Typography.Text>{validPreview.total} mục: {validPreview.create} sẽ tạo, {validPreview.unchanged} đã có.</Typography.Text>
            {validPreview.errors.map((issue, index) => <Alert key={index} type="error" showIcon title={"Mục " + issue.row + " · " + issue.field + ": " + issue.message} />)}
          </>}
        </Space>
      </Modal>

      <Modal
        title={"Lịch sử — " + (selectedHistory ? recordLabel(selectedHistory) : "")}
        className="catalog-history-modal"
        open={Boolean(historySelection)}
        onCancel={() => setHistorySelection(null)}
        footer={<Button onClick={() => setHistorySelection(null)}>Đóng</Button>}
        width={900}
      >
        {historyQuery.isError ? (
          <Alert type="error" showIcon title="Không tải được lịch sử." />
        ) : (
          <div className="catalog-table-scroll">
            <Table
              rowKey="id"
              loading={historyQuery.isPending}
              dataSource={historyQuery.data?.items ?? []}
              pagination={false}
              scroll={{ x: true }}
              columns={[
              { ...centerColumn, title: "Thời điểm", dataIndex: "occurred_at", key: "occurred_at", render: (value: string) => new Date(value).toLocaleString("vi-VN") },
              { ...centerColumn, title: "Thao tác", dataIndex: "action", key: "action" },
              { title: "Admin", dataIndex: "admin_id", key: "admin_id" },
              { title: "Request", dataIndex: "request_id", key: "request_id", render: displayValue },
              {
                title: "Trước / sau",
                key: "before_after",
                render: (_, record) => (
                  <Space orientation="vertical" size={4}>
                    <Typography.Text code>{JSON.stringify(record.before_data) ?? "—"}</Typography.Text>
                    <Typography.Text code>{JSON.stringify(record.after_data)}</Typography.Text>
                  </Space>
                ),
              },
              ]}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
