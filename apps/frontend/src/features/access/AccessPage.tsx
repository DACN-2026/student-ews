import { SearchOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert, Button, Card, Checkbox, Form, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tabs, Tag, Typography,
} from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { getCurrentAcademicTerm, roleCodes, roleLabels, type RoleCode } from "../../shared/api/client";
import AuditHistoryModal from "../../shared/ui/AuditHistoryModal";
import { useSession } from "../auth/session";
import { conductCatalogOptions } from "../conduct/api";
import {
  accountHistory, copyAssignments, createAccount, createAssignments, deleteAssignment, listAccounts, listAssignments, listRoles,
  permissionLabels, resetPassword, updateAccount, type Account,
} from "./api";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import { centerColumn, nowrapColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const formatTime = (value: string | null) => value ? new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "—";
const roleOptions = roleCodes.map((code) => ({ value: code, label: roleLabels[code] }));
const passwordRule = { required: true, min: 12, message: "Mật khẩu cần ít nhất 12 ký tự." };

type AccountForm = { username: string; full_name: string; email: string; roles: RoleCode[]; password: string; is_active: boolean };

function AccountModal({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const [form] = Form.useForm<AccountForm>();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (values: AccountForm) => account
      ? updateAccount(account.id, { full_name: values.full_name, email: values.email ?? "", roles: values.roles, is_active: values.is_active })
      : createAccount({ username: values.username, full_name: values.full_name, email: values.email ?? "", roles: values.roles, password: values.password }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["access"] });
      onClose();
    },
  });
  return (
    <Modal open title={account ? `Sửa tài khoản ${account.username}` : "Tạo tài khoản"} okText="Lưu" cancelText="Hủy"
      confirmLoading={save.isPending} onOk={() => form.submit()} onCancel={onClose} destroyOnHidden>
      {save.isError && <Alert className="mb-4" type="error" showIcon title={save.error.message} />}
      <Form form={form} layout="vertical" requiredMark={false} onFinish={(values) => save.mutate(values)}
        initialValues={account ? { ...account } : { roles: [], is_active: true }}>
        <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, message: "Nhập tên đăng nhập." }]}>
          <Input disabled={account !== null} autoComplete="off" />
        </Form.Item>
        <Form.Item name="full_name" label="Họ tên" rules={[{ required: true, message: "Nhập họ tên." }]}>
          <Input />
        </Form.Item>
        <Form.Item name="email" label="Email">
          <Input type="email" />
        </Form.Item>
        <Form.Item name="roles" label="Vai trò" rules={[{ required: true, message: "Chọn ít nhất một vai trò." }]}>
          <Checkbox.Group options={roleOptions} />
        </Form.Item>
        {account === null ? (
          <Form.Item name="password" label="Mật khẩu tạm" extra="Người dùng phải đổi mật khẩu ở lần đăng nhập đầu." rules={[passwordRule]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        ) : (
          <Form.Item name="is_active" label="Đang hoạt động" valuePropName="checked" extra="Khóa tài khoản sẽ đăng xuất mọi phiên của tài khoản.">
            <Switch />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}

function ResetPasswordModal({ account, onClose, onDone }: { account: Account; onClose: () => void; onDone: (notice: string) => void }) {
  const [form] = Form.useForm<{ password: string }>();
  const reset = useMutation({
    mutationFn: (values: { password: string }) => resetPassword(account.id, values.password),
    onSuccess: () => onDone(`Đã đặt mật khẩu tạm cho ${account.username}.`),
  });
  return (
    <Modal open title={`Đặt lại mật khẩu — ${account.username}`} okText="Đặt lại" cancelText="Hủy"
      confirmLoading={reset.isPending} onOk={() => form.submit()} onCancel={onClose} destroyOnHidden>
      <Typography.Paragraph type="secondary">Mọi phiên của tài khoản bị đăng xuất; người dùng phải đổi mật khẩu khi đăng nhập lại.</Typography.Paragraph>
      {reset.isError && <Alert className="mb-4" type="error" showIcon title={reset.error.message} />}
      <Form form={form} layout="vertical" requiredMark={false} onFinish={(values) => reset.mutate(values)}>
        <Form.Item name="password" label="Mật khẩu tạm" rules={[passwordRule]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function AccountsTab() {
  const [params, setParams] = useSearchParams();
  const filters = { q: params.get("q") ?? "", role: params.get("role") ?? "", active: params.get("active") ?? "" };
  const update = (key: string, value?: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const accounts = useQuery({ queryKey: ["access", "accounts", filters], queryFn: () => listAccounts(filters) });
  const clearFilters = () => {
    const next = new URLSearchParams(params);
    for (const key of Object.keys(filters)) next.delete(key);
    setParams(next, { replace: true });
  };
  const [editing, setEditing] = useState<Account | null | undefined>(undefined);
  const [resetting, setResetting] = useState<Account | null>(null);
  const [history, setHistory] = useState<Account | null>(null);
  const [notice, setNotice] = useState("");
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      {notice && <Alert type="success" showIcon closable title={notice} onClose={() => setNotice("")} />}
      <div className="catalog-toolbar">
        <Button type="primary" onClick={() => setEditing(null)}>Tạo tài khoản</Button>
      </div>
      <FilterBar onClear={Object.values(filters).some(Boolean) && clearFilters} total={accounts.data?.length}>
        <DebouncedInput className="catalog-filter catalog-filter-wide" aria-label="Tìm tài khoản" prefix={<SearchOutlined aria-hidden="true" />} placeholder="Tên đăng nhập, họ tên, email" allowClear
          value={filters.q} onValueChange={(q) => update("q", q)} />
        <Select className="catalog-filter" aria-label="Vai trò" prefix="Vai trò" placeholder="Tất cả" allowClear value={filters.role || undefined}
          options={roleOptions} onChange={(value) => update("role", value)} />
        <Select className="catalog-filter" aria-label="Trạng thái" prefix="Trạng thái" placeholder="Tất cả" allowClear value={filters.active || undefined}
          options={[{ value: "true", label: "Đang hoạt động" }, { value: "false", label: "Đã khóa" }]} onChange={(value) => update("active", value)} />
      </FilterBar>
      {accounts.isError && <Alert type="error" showIcon title={accounts.error.message} action={<Button onClick={() => void accounts.refetch()}>Thử lại</Button>} />}
      <div className="catalog-table-scroll">
        <Table<Account>
          rowKey="id"
          loading={accounts.isPending}
          dataSource={accounts.data ?? []}
          scroll={{ x: 900 }}
          pagination={false}
          columns={[
            { title: "Tên đăng nhập", dataIndex: "username" },
            { ...nowrapColumn, title: "Họ tên", dataIndex: "full_name" },
            { title: "Email", dataIndex: "email" },
            { ...centerColumn, title: "Vai trò", key: "roles", render: (_, row) => <Space size={4} wrap>{row.roles.map((role) => <Tag key={role}>{roleLabels[role]}</Tag>)}</Space> },
            {
              ...centerColumn, title: "Trạng thái", key: "status", render: (_, row) => <Space size={4} wrap>
                {row.is_active ? <Tag color="green">Hoạt động</Tag> : <Tag>Đã khóa</Tag>}
                {row.must_change_password && <Tag color="orange">Mật khẩu tạm</Tag>}
              </Space>,
            },
            { ...centerColumn, title: "Đăng nhập gần nhất", key: "last_login_at", render: (_, row) => formatTime(row.last_login_at) },
            {
              ...centerColumn, title: "Thao tác", key: "actions", render: (_, row) => <Space size={4} wrap>
                <Button size="small" onClick={() => setEditing(row)}>Sửa</Button>
                <Button size="small" onClick={() => setResetting(row)}>Đặt lại mật khẩu</Button>
                <Button size="small" onClick={() => setHistory(row)}>Lịch sử</Button>
              </Space>,
            },
          ]}
        />
      </div>
      {editing !== undefined && <AccountModal account={editing} onClose={() => setEditing(undefined)} />}
      {resetting && <ResetPasswordModal account={resetting} onClose={() => setResetting(null)} onDone={(text) => { setNotice(text); setResetting(null); }} />}
      {history && <AuditHistoryModal queryKey={["access", "history", history.id]} load={() => accountHistory(history.id)} title={history.username} onClose={() => setHistory(null)} />}
    </Space>
  );
}

function AssignmentsTab() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState("");
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["access", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const currentYear = current.data?.academic_year_id;
  const yearId = yearParam ? Number(yearParam) : typeof currentYear === "number" ? currentYear : undefined;
  const classId = params.get("class") ? Number(params.get("class")) : undefined;
  const accountId = params.get("account") ? Number(params.get("account")) : undefined;
  const update = (changes: Record<string, number | undefined>) => {
    const next = new URLSearchParams(params);
    if (yearId !== undefined) next.set("year", String(yearId));
    for (const [key, value] of Object.entries(changes)) if (value === undefined) next.delete(key); else next.set(key, String(value));
    setParams(next, { replace: true });
  };
  const years = useQuery({ queryKey: ["catalog", "academic-years", "access"], queryFn: () => conductCatalogOptions("academic-years") });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "access"], queryFn: () => conductCatalogOptions("student-classes") });
  const advisors = useQuery({ queryKey: ["access", "accounts", { role: "ADVISOR" }], queryFn: () => listAccounts({ role: "ADVISOR" }) });
  const filters = { academic_year_id: yearId, student_class_id: classId, account_id: accountId };
  const assignments = useQuery({ queryKey: ["access", "assignments", filters], queryFn: () => listAssignments(filters), enabled: yearId !== undefined || yearParam !== null });
  const remove = useMutation({
    mutationFn: deleteAssignment,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["access"] }),
  });
  const [adding, setAdding] = useState(false);
  const [copying, setCopying] = useState(false);
  const [form] = Form.useForm<{ student_class_id: number; account_ids: number[] }>();
  const [copyForm] = Form.useForm<{ from_academic_year_id: number }>();
  const add = useMutation({
    mutationFn: (values: { student_class_id: number; account_ids: number[] }) => createAssignments({ ...values, academic_year_id: yearId! }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["access"] });
      form.resetFields();
      setAdding(false);
    },
  });
  const copy = useMutation({
    mutationFn: (values: { from_academic_year_id: number }) => copyAssignments({ ...values, to_academic_year_id: yearId! }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["access"] });
      setNotice(`Đã sao chép ${result.copied} phân công.`);
      setCopying(false);
    },
  });
  const yearOptions = (years.data ?? []).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => b.label.localeCompare(a.label));
  const classOptions = (classes.data ?? []).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => a.label.localeCompare(b.label));
  const advisorOptions = (advisors.data ?? []).map((item) => ({ value: item.id, label: `${item.full_name || item.username} (${item.username})`, disabled: !item.is_active }));
  const yearLabel = yearOptions.find((item) => item.value === yearId)?.label ?? "";
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <div className="catalog-toolbar">
        <Button type="primary" disabled={yearId === undefined} onClick={() => setAdding(true)}>Thêm phân công</Button>
        <Button disabled={yearId === undefined} onClick={() => setCopying(true)}>Sao chép từ năm học khác</Button>
      </div>
      <FilterBar hint={<InfoHint text={["Giáo viên chủ nhiệm được phân công lớp nào thì xem được sinh viên của lớp đó, ở mọi năm học.", "Muốn thu hồi quyền, hãy xóa phân công lớp đó ở tất cả các năm học."]} />} onClear={(classId !== undefined || accountId !== undefined) && (() => update({ class: undefined, account: undefined }))} total={assignments.data?.length}>
        <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Chọn" showSearch optionFilterProp="label" loading={years.isPending}
          value={yearId} options={yearOptions} onChange={(value) => update({ year: value })} />
        <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending}
          value={classId} options={classOptions} onChange={(value) => update({ class: value })} />
        <Select className="catalog-filter catalog-filter-wide" aria-label="GVCN" prefix="GVCN" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={advisors.isPending}
          value={accountId} options={advisorOptions} onChange={(value) => update({ account: value })} />
      </FilterBar>
      {notice && <Alert type="success" showIcon closable title={notice} onClose={() => setNotice("")} />}
      {(years.isError || classes.isError || advisors.isError) && <Alert type="error" showIcon title="Không tải được năm học, lớp hoặc danh sách GVCN." />}
      {assignments.isError && <Alert type="error" showIcon title={assignments.error.message} />}
      {remove.isError && <Alert type="error" showIcon title={remove.error.message} />}
      <div className="catalog-table-scroll">
        <Table
          rowKey="id"
          loading={assignments.isFetching}
          dataSource={assignments.data ?? []}
          scroll={{ x: 800 }}
          pagination={false}
          locale={{ emptyText: "Chưa có phân công." }}
          columns={[
            { ...centerColumn, title: "Năm học", dataIndex: "academic_year_code" },
            { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
            { title: "GVCN", key: "advisor", render: (_, row) => `${row.full_name || row.username} (${row.username})` },
            {
              title: "Ghi chú", key: "note", render: (_, row) => <Space size={4} wrap>
                {!row.is_active && <Tag>Tài khoản đã khóa</Tag>}
                {!row.has_advisor_role && <Tag color="orange">Không còn vai trò GVCN</Tag>}
              </Space>,
            },
            {
              ...centerColumn, title: "Thao tác", key: "actions", render: (_, row) =>
                <Popconfirm title="Xóa phân công này?" okText="Xóa" cancelText="Hủy" onConfirm={() => remove.mutate(row.id)}>
                  <Button size="small" danger>Xóa</Button>
                </Popconfirm>,
            },
          ]}
        />
      </div>
      <Modal open={adding} title={`Thêm phân công — năm học ${yearLabel}`} okText="Lưu" cancelText="Hủy" confirmLoading={add.isPending}
        onOk={() => form.submit()} onCancel={() => setAdding(false)} destroyOnHidden>
        {add.isError && <Alert className="mb-4" type="error" showIcon title={add.error.message} />}
        <Form form={form} layout="vertical" requiredMark={false} onFinish={(values) => add.mutate(values)} initialValues={{ student_class_id: classId }}>
          <Form.Item name="student_class_id" label="Lớp" rules={[{ required: true, message: "Chọn lớp." }]}>
            <Select showSearch optionFilterProp="label" options={classOptions} />
          </Form.Item>
          <Form.Item name="account_ids" label="GVCN" rules={[{ required: true, message: "Chọn ít nhất một GVCN." }]}
            extra={advisorOptions.length === 0 ? "Chưa có tài khoản vai trò GVCN; tạo ở tab Tài khoản." : undefined}>
            <Select mode="multiple" showSearch optionFilterProp="label" options={advisorOptions} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal open={copying} title={`Sao chép phân công sang năm học ${yearLabel}`} okText="Sao chép" cancelText="Hủy" confirmLoading={copy.isPending}
        onOk={() => copyForm.submit()} onCancel={() => setCopying(false)} destroyOnHidden>
        <Typography.Paragraph type="secondary">Bỏ qua phân công đã có và tài khoản không còn vai trò GVCN.</Typography.Paragraph>
        {copy.isError && <Alert className="mb-4" type="error" showIcon title={copy.error.message} />}
        <Form form={copyForm} layout="vertical" requiredMark={false} onFinish={(values) => copy.mutate(values)}>
          <Form.Item name="from_academic_year_id" label="Chép từ năm học" rules={[{ required: true, message: "Chọn năm học để chép." }]}>
            <Select options={yearOptions.filter((item) => item.value !== yearId)} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}

function RolesTab() {
  const roles = useQuery({ queryKey: ["access", "roles"], queryFn: listRoles });
  const permissions = Object.keys(permissionLabels);
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      {roles.isError && <Alert type="error" showIcon title={roles.error.message} />}
      <div className="catalog-table-scroll">
        <Table
          rowKey="permission"
          loading={roles.isPending}
          pagination={false}
          scroll={{ x: 800 }}
          dataSource={[{ permission: "scope" }, ...permissions.map((permission) => ({ permission }))]}
          columns={[
            { title: <>Quyền <InfoHint text={["Vai trò nào cũng xem được danh mục, chương trình đào tạo, bộ tiêu chí và báo cáo.", "Tài khoản có nhiều vai trò thì được cộng quyền của tất cả."]} /></>, dataIndex: "permission", render: (value: string) => value === "scope" ? <strong>Phạm vi xem dữ liệu sinh viên</strong> : permissionLabels[value] },
            ...(roles.data ?? []).map((role) => ({
              title: role.name,
              key: role.code,
              align: "center" as const,
              render: (_: unknown, row: { permission: string }) => row.permission === "scope"
                ? (role.full_scope ? "Toàn Khoa" : "Lớp được phân công")
                : role.permissions.includes(row.permission) ? <Tag color="green">Có</Tag> : "—",
            })),
          ]}
        />
      </div>
    </Space>
  );
}

const userTabs = { accounts: "Tài khoản", assignments: "Phân công GVCN" } as const;

// SPEC 13 §7.1; both pages are only reachable with accounts.manage.
export function AdminOnly({ title, children }: { title: string; children: ReactNode }) {
  const session = useSession();
  if (session && !session.permissions.includes("accounts.manage")) {
    return <Alert type="warning" showIcon title="Bạn không có quyền truy cập chức năng này." />;
  }
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">{title}</h1>
      <Card className="catalog-card">{children}</Card>
    </div>
  );
}

export function UsersPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "assignments" ? "assignments" : "accounts";
  return (
    <AdminOnly title="Quản lý người dùng">
      <Tabs
        activeKey={tab}
        onChange={(key) => setParams(key === "accounts" ? {} : { tab: key }, { replace: true })}
        items={[
          { key: "accounts", label: userTabs.accounts, children: <AccountsTab /> },
          { key: "assignments", label: userTabs.assignments, children: <AssignmentsTab /> },
        ]}
      />
    </AdminOnly>
  );
}

export function PermissionsPage() {
  return <AdminOnly title="Phân quyền"><RolesTab /></AdminOnly>;
}
