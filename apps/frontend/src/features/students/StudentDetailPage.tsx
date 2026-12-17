import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Form, Input, Modal, Segmented, Space, Table, Tabs, Tag, Typography } from "antd";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import StudentConductScores from "../conduct/StudentConductScores";
import DecisionsPage from "../decisions/DecisionsPage";
import { StudentCurriculumProgressView } from "../progress/CurriculumProgressDetailPage";
import StudentRegistrationTerms from "../registrations/StudentRegistrationTerms";
import ExportButton from "../reports/ExportButton";
import { StudentCourseScoreTerms } from "../scores/CourseScoreDetailPage";
import TuitionExemptionsPage from "../tuition/TuitionExemptionsPage";
import StudentWarningHistory from "../warnings/StudentWarningHistory";
import { academicKind, conductKind, WarningKindContext } from "../warnings/kind";
import { useCan } from "../auth/session";
import { listAccounts } from "../access/api";
import { actionLabels, label } from "../access/auditLabels";
import { getStudent, saveContacts, studentHistory, type Contacts, studentDashboard } from "./api";
import StudentDashboard from "./StudentDashboard";
import LevelTag from "../warnings/LevelTag";
import StudentNotes from "./StudentNotes";
import { StudentProfileInfo, contactFields } from "./StudentProfileInfo";
import { defaultStudentTab, studentProfilePath, studentTabs, studentsPath } from "./studentNavigation";
import { centerColumn } from "../../shared/ui/columns";
import DetailNav, { useBack } from "../../shared/ui/DetailNav";
import InfoHint from "../../shared/ui/InfoHint";
import LoadError from "../../shared/ui/LoadError";

const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Không thực hiện được thao tác.";

function StudentHistory({ studentId }: { studentId: string }) {
  const history = useQuery({
    queryKey: ["student-history", studentId],
    queryFn: () => studentHistory(studentId),
  });
  // The history is for the administrator only, who may read the accounts.
  const accounts = useQuery({ queryKey: ["access", "accounts", {}], queryFn: () => listAccounts() });
  const actor = (id: number) => {
    const account = accounts.data?.find((item) => item.id === id);
    return account ? account.full_name || account.username : "—";
  };
  return (
    <>
      {history.isError && <Alert type="error" title={errorText(history.error)} />}
      <Table
        rowKey="id"
        loading={history.isPending}
        dataSource={history.data?.items ?? []}
        columns={[
          { ...centerColumn, title: <>Thời điểm <InfoHint text="Hiện tối đa 100 thay đổi gần nhất." /></>, dataIndex: "occurred_at", render: (v: string) => new Date(v).toLocaleString("vi-VN") },
          { ...centerColumn, title: "Thao tác", dataIndex: "action", render: (value: string) => <Tag>{label(actionLabels, value)}</Tag> },
          { title: "Người thực hiện", dataIndex: "admin_id", render: actor },
        ]}
        expandable={{
          expandedRowRender: (row) => (
            <>
              <Typography.Paragraph>Trước</Typography.Paragraph>
              <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(row.before_data, null, 2)}</pre>
              <Typography.Paragraph>Sau</Typography.Paragraph>
              <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(row.after_data, null, 2)}</pre>
            </>
          ),
        }}
      />
    </>
  );
}

// The 360 profile of one student: header with the updated contacts, then one tab per module
// (SPEC 21 §3). The tab is the last path segment and the term of term-based tabs is ?term=.
export default function StudentDetailPage() {
  const { studentId = "", tab } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "";
  const back = useBack({ to: `${studentsPath}${from}`, label: "Danh sách sinh viên" });
  const canEditContacts = useCan("students.contacts.write");
  // The change history is part of the system log, which only the administrator reads.
  const canReadLog = useCan("accounts.manage");
  const tabs = Object.entries(studentTabs).filter(([key]) => canReadLog || key !== "lich-su");
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [form] = Form.useForm<Contacts>();
  const termId = params.get("term") ? Number(params.get("term")) : undefined;
  const detail = useQuery({ queryKey: ["student", studentId], queryFn: () => getStudent(studentId) });
  // The warning level of the current term, whatever term a tab is showing.
  const overview = useQuery({ queryKey: ["student-dashboard", studentId, undefined], queryFn: () => studentDashboard(studentId) });
  const warningLevel = overview.data?.attention?.warning_level;
  const save = useMutation({
    mutationFn: (values: Contacts) => saveContacts(studentId, values),
    onSuccess: async () => {
      setEditing(false);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["students"] }),
        client.invalidateQueries({ queryKey: ["student"] }),
        client.invalidateQueries({ queryKey: ["student-history"] }),
      ]);
    },
  });
  if (tab !== undefined && (tab === defaultStudentTab || !tabs.some(([key]) => key === tab))) {
    return <Navigate replace to={studentProfilePath(studentId)} state={location.state} />;
  }
  const activeTab = tab ?? defaultStudentTab;
  // Term-based tabs keep the term in the URL; other links carry the list filters back. Only a link that
  // is about that term takes it along: the tab bar opens every tab at its own latest term.
  const tabPath = (key: string, term = termId) => studentProfilePath(studentId, key, term);
  const goTerm = (key: string) => (id: number) => void navigate(tabPath(key, id), { replace: true, state: location.state });
  const student = detail.data;
  // The warning tab holds both kinds of results; ?loai= says which.
  const warningKind = params.get("loai") === "ren-luyen" ? conductKind : academicKind;
  const showWarnings = (kind: string) => {
    const next = new URLSearchParams(params);
    if (kind === "conduct") next.set("loai", "ren-luyen");
    else next.delete("loai");
    setParams(next, { replace: true, state: location.state });
  };

  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Hồ sơ sinh viên {studentId}</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <DetailNav back={back} />
            {detail.isPending && <Typography.Text>Đang tải hồ sơ…</Typography.Text>}
            {detail.isError && <LoadError error={detail.error} onRetry={() => void detail.refetch()} />}
            {student && <div className="student-profile-header">
              <Space orientation="vertical" size={4}>
                <Space wrap>
                  <Typography.Title level={4} style={{ margin: 0 }}>{student.student_id} · {student.name || "Chưa có họ tên"}</Typography.Title>
                  <Tag color={student.status_code === "not_in_class" ? "orange" : undefined}>{student.status}</Tag>
                  {typeof warningLevel === "number" && <LevelTag level={warningLevel} />}
                  <ExportButton path={`/students/${encodeURIComponent(student.student_id)}/report`} params={new URLSearchParams(termId ? { academic_term_id: String(termId) } : {})}
                    label="Xuất báo cáo (Word)" fallbackName="bao-cao-sinh-vien.docx" />
                </Space>
                <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }} items={[
                  { key: "class", label: "Lớp", children: student.class_code || "—" },
                  { key: "course", label: "Khóa", children: student.course_code || "—" },
                  { key: "program", label: "Mã CTĐT", children: student.program_code || "—" },
                  { key: "birthday", label: "Ngày sinh", children: student.birthday || "—" },
                  { key: "gender", label: "Giới tính", children: student.gender || "—" },
                  { key: "import", label: "Lần nhập thay đổi gần nhất", children: new Date(student.imported_at).toLocaleString("vi-VN") },
                ]} />
              </Space>
              <Card size="small" title="Liên hệ cập nhật riêng" extra={canEditContacts &&
                <Button size="small" onClick={() => { form.setFieldsValue(student); save.reset(); setEditing(true); }}>Cập nhật liên hệ</Button>}>
                <Descriptions column={1} size="small" items={contactFields.map((field) => ({
                  key: field.name, label: field.label, children: student[field.name] || "Chưa cập nhật",
                }))} />
              </Card>
            </div>}
          </Space>
        </Card>

        {student && <Card className="catalog-card">
          <Tabs
            className="student-tabs"
            activeKey={activeTab}
            onChange={(key) => void navigate(studentProfilePath(studentId, key), { state: location.state })}
            items={tabs.map(([key, label]) => ({ key, label }))}
          />
          {activeTab === "tong-quan" && <StudentDashboard studentId={studentId} termId={termId} onTermChange={goTerm("tong-quan")} tabPath={(key) => tabPath(key)} />}
          {activeTab === "ho-so" && <StudentProfileInfo student={student} />}
          {activeTab === "diem" && <StudentCourseScoreTerms
            studentId={studentId}
            termId={termId}
            termLink={(id) => ({ to: tabPath("diem", id), state: location.state })}
            onTermSelect={goTerm("diem")}
          />}
          {activeTab === "tien-do" && <StudentCurriculumProgressView studentId={studentId} termId={termId} onTermChange={goTerm("tien-do")} heading={false} />}
          {activeTab === "canh-bao" && <Space orientation="vertical" size="large" className="w-full">
            <Segmented value={warningKind.id} onChange={showWarnings} options={[{ value: "academic", label: "Học tập" }, { value: "conduct", label: "Rèn luyện" }]} />
            <WarningKindContext.Provider value={warningKind}>
              <StudentWarningHistory key={warningKind.id} studentId={studentId} studentName={student.name} />
            </WarningKindContext.Provider>
          </Space>}
          {activeTab === "dang-ky" && <StudentRegistrationTerms studentId={studentId} />}
          {activeTab === "ren-luyen" && <StudentConductScores studentId={studentId} />}
          {activeTab === "quyet-dinh" && <DecisionsPage studentId={studentId} />}
          {activeTab === "mien-giam" && <TuitionExemptionsPage studentId={studentId} />}
          {activeTab === "ghi-chu" && <StudentNotes key={studentId} studentId={studentId} />}
          {activeTab === "lich-su" && <StudentHistory studentId={studentId} />}
        </Card>}
      </Space>

      <Modal
        title={<>Cập nhật liên hệ sinh viên <InfoHint text="Thông tin liên hệ được giữ nguyên khi nhập lại danh sách sinh viên. Để trống nếu chưa có; không tự lấy số điện thoại trong dữ liệu của trường làm số phụ huynh." /></>}
        open={editing}
        onCancel={() => setEditing(false)}
        onOk={() => form.submit()}
        okText="Lưu"
        cancelText="Hủy"
        confirmLoading={save.isPending}
      >
        {save.isError && <Alert type="error" title={errorText(save.error)} />}
        <Form form={form} layout="vertical" onFinish={(values) => save.mutate(values)}>
          {contactFields.map((field) => (
            <Form.Item key={field.name} name={field.name} label={field.label}>
              <Input maxLength={field.name === "custom_temporary_address" ? 1000 : 32} allowClear />
            </Form.Item>
          ))}
        </Form>
      </Modal>
    </div>
  );
}
