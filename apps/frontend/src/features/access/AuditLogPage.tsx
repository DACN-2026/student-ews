import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Input, Select, Space, Switch, Table, Tabs, Tag, Typography } from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { catalogs } from "../catalog/catalogConfig";
import { AdminOnly } from "./AccessPage";
import { auditEventKinds, getAuditEvent, listAccounts, listAuditEvents, listAuthEvents, type AuditEvent, type AuthEvent, type LogFilters } from "./api";
import { centerColumn } from "../../shared/ui/columns";

const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
// Date inputs are faculty-local days; the API takes an inclusive start and an exclusive end.
const dayStart = (date: string) => new Date(`${date}T00:00:00+07:00`).toISOString();
const dayEnd = (date: string) => new Date(new Date(`${date}T00:00:00+07:00`).getTime() + 86_400_000).toISOString();

const eventLabels: Record<string, string> = {
  login_success: "Đăng nhập",
  login_failure: "Đăng nhập thất bại",
  logout: "Đăng xuất",
  credentials_changed: "Đổi thông tin đăng nhập khởi tạo",
  password_changed: "Đổi mật khẩu",
  password_reset: "Được đặt lại mật khẩu",
  google_login_success: "Đăng nhập Google",
  google_login_failure: "Đăng nhập Google thất bại",
};
const entityLabels: Record<string, string> = {
  account: "Tài khoản",
  advisor_assignment: "Phân công GVCN",
  student: "Hồ sơ sinh viên",
  student_note: "Ghi chú sinh viên",
  student_decision: "Quyết định sinh viên",
  student_tuition_exemption: "Miễn giảm học phí",
  student_conduct_score: "Điểm rèn luyện",
  student_course_registration: "Đăng ký học phần",
  student_course_score: "Điểm học phần",
  student_term_result: "Kết quả học kỳ",
  course: "Học phần",
  curriculum: "CTĐT",
  academic_warning_criteria_set: "Bộ tiêu chí cảnh báo",
  academic_warning_run: "Đợt đánh giá cảnh báo",
  academic_warning_result: "Kết quả cảnh báo",
  academic_warning_assessment: "Kết quả cảnh báo theo học kỳ",
  report_export: "Xuất báo cáo (học kỳ)",
  ...Object.fromEntries(catalogs.map((item) => ["catalog." + item.resource, "Danh mục " + item.label.toLowerCase()])),
};
const actionLabels: Record<string, string> = {
  create: "Tạo", update: "Sửa", delete: "Xóa", copy: "Sao chép", reset_password: "Đặt lại mật khẩu", set_current: "Đặt kỳ hiện tại",
  import: "Nhập", import_create: "Nhập mới", import_update: "Nhập cập nhật", import_overview: "Nhập hồ sơ",
  submit: "Gửi duyệt", approve: "Duyệt", return: "Trả lại", publish: "Ban hành", archive_superseded: "Lưu trữ bản cũ", resolve: "Xử lý vấn đề",
  mapping: "Ánh xạ", mapping_quick: "Ánh xạ nhanh", plan_mapping: "Ánh xạ kế hoạch", standard_course_link: "Liên kết học phần chuẩn",
  study_plan_backfill: "Bổ sung kế hoạch học kỳ", review: "Xem xét",
  statistics: "Báo cáo thống kê", statistics_students: "Danh sách SV theo chỉ số", curriculum: "Thống kê theo khung CTĐT", curriculum_students: "Danh sách SV theo khung CTĐT", student_report: "Báo cáo sinh viên",
};
const label = (labels: Record<string, string>, code: string) => labels[code] ?? code;
const actor = (fullName: string, username: string) => fullName ? `${fullName} (${username})` : username;

type Row = { field: string; before: unknown; after: unknown; changed: boolean };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const show = (value: unknown) => value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value, null, 2);

function ChangeDetail({ id }: { id: number }) {
  const detail = useQuery({ queryKey: ["access", "audit-event", id], queryFn: () => getAuditEvent(id) });
  const [all, setAll] = useState(false);
  if (detail.isPending) return <Typography.Text type="secondary">Đang tải…</Typography.Text>;
  if (detail.isError) return <Alert type="error" showIcon title={detail.error.message} />;
  const { before_data: before, after_data: after } = detail.data;
  if (!isRecord(after) || (before !== null && !isRecord(before))) {
    return <pre className="audit-log-value">{show({ trước: before, sau: after })}</pre>;
  }
  const rows: Row[] = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after)])].map((field) => ({
    field, before: before?.[field], after: after[field], changed: JSON.stringify(before?.[field]) !== JSON.stringify(after[field]),
  }));
  const created = before === null;
  const shown = created || all ? rows : rows.filter((row) => row.changed);
  return (
    <Space orientation="vertical" size="small" className="w-full">
      {!created && (
        <Space size="small">
          <Switch size="small" checked={all} onChange={setAll} aria-label="Hiện mọi trường" />
          <Typography.Text>Hiện mọi trường ({rows.length}); mặc định chỉ hiện {rows.filter((row) => row.changed).length} trường thay đổi</Typography.Text>
        </Space>
      )}
      <Table<Row>
        rowKey="field" size="small" pagination={false} dataSource={shown} scroll={{ x: 700 }}
        locale={{ emptyText: "Không có trường nào thay đổi." }}
        columns={[
          { title: "Trường", dataIndex: "field", width: 200, render: (value: string, row) => row.changed && !created ? <strong>{value}</strong> : value },
          ...(created ? [] : [{ title: "Trước", key: "before", render: (_: unknown, row: Row) => <pre className="audit-log-value">{show(row.before)}</pre> }]),
          { title: created ? "Giá trị" : "Sau", key: "after", render: (_, row) => <pre className="audit-log-value">{show(row.after)}</pre> },
        ]}
      />
    </Space>
  );
}

function useLogParams() {
  const [params, setParams] = useSearchParams();
  const number = (key: string) => params.get(key) ? Number(params.get(key)) : undefined;
  const text = (key: string) => params.get(key) ?? "";
  const from = text("from"), to = text("to");
  const filters: LogFilters = {
    page: number("page") ?? 1, account_id: number("account"), event_type: text("event"), entity_type: text("entity"), action: text("action"),
    request_id: text("request"), from: from && dayStart(from), to: to && dayEnd(to),
  };
  const update = (changes: Record<string, string | number | undefined>, resetPage = true) => {
    const next = new URLSearchParams(params);
    if (resetPage) next.delete("page");
    for (const [key, value] of Object.entries(changes)) if (value === undefined || value === "") next.delete(key); else next.set(key, String(value));
    setParams(next, { replace: true });
  };
  return { params, filters, update, from, to };
}

function CommonFilters() {
  const { params, update, from, to } = useLogParams();
  const accounts = useQuery({ queryKey: ["access", "accounts", {}], queryFn: () => listAccounts() });
  const accountOptions = (accounts.data ?? []).map((item) => ({ value: item.id, label: actor(item.full_name, item.username) }));
  return <>
    <Select className="catalog-filter catalog-filter-wide" aria-label="Tài khoản" prefix="Tài khoản" placeholder="Tất cả" allowClear showSearch optionFilterProp="label"
      loading={accounts.isPending} value={params.get("account") ? Number(params.get("account")) : undefined} options={accountOptions}
      onChange={(value) => update({ account: value })} />
    <Input className="catalog-filter catalog-filter-narrow" type="date" aria-label="Từ ngày" prefix="Từ" value={from} max={to || undefined} onChange={(event) => update({ from: event.target.value })} />
    <Input className="catalog-filter catalog-filter-narrow" type="date" aria-label="Đến ngày" prefix="Đến" value={to} min={from || undefined} onChange={(event) => update({ to: event.target.value })} />
  </>;
}

function AccessTab() {
  const { params, filters, update } = useLogParams();
  const query = { page: filters.page, account_id: filters.account_id, event_type: filters.event_type, from: filters.from, to: filters.to };
  const events = useQuery({ queryKey: ["access", "auth-events", query], queryFn: () => listAuthEvents(query) });
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <FilterBar onClear={["account", "from", "to", "event"].some((key) => params.get(key)) && (() => update({ account: undefined, from: undefined, to: undefined, event: undefined }))} total={events.data?.pagination.total_count}>
        <CommonFilters />
        <Select className="catalog-filter" aria-label="Sự kiện" prefix="Sự kiện" placeholder="Tất cả" allowClear value={filters.event_type || undefined}
          options={Object.entries(eventLabels).map(([value, text]) => ({ value, label: text }))} onChange={(value) => update({ event: value })} />
      </FilterBar>
      {events.isError && <Alert type="error" showIcon title={events.error.message} action={<Button onClick={() => void events.refetch()}>Thử lại</Button>} />}
      <div className="catalog-table-scroll">
        <Table<AuthEvent>
          rowKey="id" loading={events.isFetching} dataSource={events.data?.items ?? []} scroll={{ x: 700 }}
          locale={{ emptyText: "Không có sự kiện." }}
          pagination={{ current: filters.page, pageSize: 20, total: events.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (page) => update({ page }, false) }}
          columns={[
            { ...centerColumn, title: "Thời điểm", dataIndex: "occurred_at", render: formatTime },
            { title: "Sự kiện", dataIndex: "event_type", render: (value: string) => <Tag color={value === "login_failure" || value === "google_login_failure" ? "red" : undefined}>{label(eventLabels, value)}</Tag> },
            { title: "Tài khoản", key: "account", render: (_, row) => row.admin_id === null ? <Typography.Text type="secondary">Tên đăng nhập không tồn tại</Typography.Text> : actor(row.full_name, row.username) },
            { title: "Mã yêu cầu", dataIndex: "request_id", render: (value: string | null) => <Typography.Text type="secondary" className="audit-log-request">{value ?? "—"}</Typography.Text> },
          ]}
        />
      </div>
      <Typography.Text type="secondary">Hệ thống chưa lưu địa chỉ IP và tên đăng nhập đã nhập khi đăng nhập thất bại với tài khoản không tồn tại.</Typography.Text>
    </Space>
  );
}

function ChangesTab() {
  const { params, filters, update } = useLogParams();
  const query = { ...filters, event_type: undefined };
  const events = useQuery({ queryKey: ["access", "audit-events", query], queryFn: () => listAuditEvents(query) });
  const kinds = useQuery({ queryKey: ["access", "audit-event-kinds"], queryFn: auditEventKinds });
  const entityOptions = [...new Set((kinds.data ?? []).map((item) => item.entity_type))]
    .map((value) => ({ value, label: label(entityLabels, value) })).sort((a, b) => a.label.localeCompare(b.label, "vi"));
  const actionOptions = [...new Set((kinds.data ?? []).filter((item) => !filters.entity_type || item.entity_type === filters.entity_type).map((item) => item.action))]
    .map((value) => ({ value, label: label(actionLabels, value) })).sort((a, b) => a.label.localeCompare(b.label, "vi"));
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <FilterBar onClear={["account", "from", "to", "entity", "action"].some((key) => params.get(key)) && (() => update({ account: undefined, from: undefined, to: undefined, entity: undefined, action: undefined }))} total={events.data?.pagination.total_count}>
        <CommonFilters />
        <Select className="catalog-filter" aria-label="Đối tượng" prefix="Đối tượng" placeholder="Tất cả" allowClear showSearch optionFilterProp="label"
          loading={kinds.isPending} value={filters.entity_type || undefined} options={entityOptions} onChange={(value) => update({ entity: value, action: undefined })} />
        <Select className="catalog-filter" aria-label="Thao tác" prefix="Thao tác" placeholder="Tất cả" allowClear showSearch optionFilterProp="label"
          loading={kinds.isPending} value={filters.action || undefined} options={actionOptions} onChange={(value) => update({ action: value })} />
      </FilterBar>
      {filters.request_id && (
        <Alert type="info" showIcon title={`Đang xem các thay đổi của yêu cầu ${filters.request_id}`}
          action={<Button size="small" onClick={() => update({ request: undefined })}>Bỏ lọc</Button>} />
      )}
      {(events.isError || kinds.isError) && <Alert type="error" showIcon title={events.error?.message ?? kinds.error?.message} action={<Button onClick={() => void events.refetch()}>Thử lại</Button>} />}
      <div className="catalog-table-scroll">
        <Table<AuditEvent>
          rowKey="id" loading={events.isFetching} dataSource={events.data?.items ?? []} scroll={{ x: 800 }}
          locale={{ emptyText: "Không có thay đổi." }}
          pagination={{ current: filters.page, pageSize: 20, total: events.data?.pagination.total_count ?? 0, showSizeChanger: false, onChange: (page) => update({ page }, false) }}
          expandable={{ expandedRowRender: (row) => <ChangeDetail id={row.id} /> }}
          columns={[
            { ...centerColumn, title: "Thời điểm", dataIndex: "occurred_at", render: formatTime },
            { title: "Người thực hiện", key: "actor", render: (_, row) => actor(row.actor_full_name, row.actor_username) },
            { title: "Đối tượng", key: "entity", render: (_, row) => `${label(entityLabels, row.entity_type)} #${row.entity_id}` },
            { ...centerColumn, title: "Thao tác", dataIndex: "action", render: (value: string) => <Tag>{label(actionLabels, value)}</Tag> },
            {
              title: "Mã yêu cầu", dataIndex: "request_id", render: (value: string | null) => value
                ? <Button type="link" size="small" className="audit-log-request" aria-label={`Xem các thay đổi cùng yêu cầu ${value}`} onClick={() => update({ request: value })}>{value}</Button>
                : "—",
            },
          ]}
        />
      </div>
      <Typography.Text type="secondary">Mở một dòng để xem dữ liệu trước và sau thay đổi. Một lần nhập dữ liệu ghi nhiều thay đổi cùng mã yêu cầu.</Typography.Text>
    </Space>
  );
}

// SPEC 13 §7.1: sign-in events and changes across the system, Admin only.
export default function AuditLogPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "changes" ? "changes" : "access";
  return (
    <AdminOnly title="Nhật ký hệ thống">
      <Tabs
        activeKey={tab}
        onChange={(key) => setParams(key === "access" ? {} : { tab: key }, { replace: true })}
        destroyOnHidden
        items={[
          { key: "access", label: "Truy cập", children: <AccessTab /> },
          { key: "changes", label: "Thay đổi dữ liệu", children: <ChangesTab /> },
        ]}
      />
    </AdminOnly>
  );
}
