import { useEffect, useRef, useState } from "react";
import { MessageOutlined, UploadOutlined, SearchOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Typography,
} from "antd";
import { Link, useLocation, useSearchParams } from "react-router";
import StudentNotes from "./StudentNotes";
import { getCatalogRecords } from "../../shared/api/client";
import { conductCatalogOptions } from "../conduct/api";
import {
  importStudents,
  listStudentStatuses,
  listStudents,
  type ImportResult,
  type Student,
} from "./api";
import { studentProfilePath } from "./studentNavigation";
import { useCan } from "../auth/session";
import { centerColumn, nowrapColumn } from "../../shared/ui/columns";
import { FilterBar } from "../../shared/ui/FilterBar";
import InfoHint from "../../shared/ui/InfoHint";

const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Không thực hiện được thao tác.";

export default function StudentsPage() {
  const canImport = useCan("students.import");
  const client = useQueryClient();
  const location = useLocation();
  // Filters and page live in the URL so the list comes back as it was from a profile (SPEC 21 §2).
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = {
    search: searchParams.get("search") ?? "",
    course_code: searchParams.get("course_code") ?? "",
    class_code: searchParams.get("class_code") ?? "",
    status_code: searchParams.get("status_code") ?? "",
  };
  const page = Number(searchParams.get("page")) || 1;
  const updateFilters = (changes: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) next.delete(key);
      else next.set(key, String(value));
    }
    if (!("page" in changes)) next.delete("page");
    setSearchParams(next, { replace: true });
  };
  const [searchText, setSearchText] = useState(filters.search);
  const clearFilters = () => {
    // The box holds its own text, which would otherwise be written back to the URL.
    setSearchText("");
    updateFilters({ search: undefined, course_code: undefined, class_code: undefined, status_code: undefined });
  };
  useEffect(() => {
    if (searchText === filters.search) return;
    const timer = setTimeout(() => updateFilters({ search: searchText }), 300);
    return () => clearTimeout(timer);
  });
  const cohorts = useQuery({ queryKey: ["catalog", "cohorts", "students"], queryFn: () => conductCatalogOptions("cohorts") });
  const cohortId = cohorts.data?.find((item) => item.code === filters.course_code)?.id;
  const filterClasses = useQuery({
    queryKey: ["catalog", "student-classes", "students", cohortId],
    queryFn: () => conductCatalogOptions("student-classes", cohortId),
    enabled: !filters.course_code || cohortId !== undefined,
  });
  const statuses = useQuery({ queryKey: ["students", "statuses"], queryFn: listStudentStatuses });
  const [notesSelection, setNotesSelection] = useState<Pick<
    Student,
    "student_id" | "name"
  > | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [kind, setKind] = useState("overview");
  const [contents, setContents] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [classCodes, setClassCodes] = useState<string[]>([]);
  const [classSearch, setClassSearch] = useState("");
  const [confirmMissing, setConfirmMissing] = useState(false);
  const classes = useQuery({
    queryKey: ["catalog", "student-classes", "student-import", classSearch],
    queryFn: () => getCatalogRecords("student-classes", { code: classSearch }),
    enabled: importOpen,
  });
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    kind: string;
    contents: string;
    classCodes: string[];
    result: ImportResult;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const params = new URLSearchParams({
    ...filters,
    page: String(page),
    page_size: "20",
  });
  const list = useQuery({
    queryKey: ["students", params.toString()],
    queryFn: () => listStudents(params),
  });
  const importing = useMutation({
    mutationFn: ({
      kind,
      contents,
      confirm,
      classCodes,
      confirmMissing = false,
      missingToken = "",
    }: {
      kind: string;
      contents: string;
      confirm: boolean;
      classCodes: string[];
      confirmMissing?: boolean;
      missingToken?: string;
    }) =>
      importStudents(
        kind,
        contents,
        confirm,
        classCodes,
        confirmMissing,
        missingToken,
      ),
    onSuccess: async (result, input) => {
      setPreview({ ...input, result });
      setConfirmMissing(false);
      if (result.confirmed) {
        setImportOpen(false);
        setNotice(
          `Đã nhập: ${result.create} hồ sơ mới, ${result.update} cập nhật, ${result.unchanged} không đổi, ${result.marked_absent} không còn trong lớp.`,
        );
        await Promise.all([
          client.invalidateQueries({ queryKey: ["students"] }),
          client.invalidateQueries({ queryKey: ["student"] }),
          client.invalidateQueries({ queryKey: ["student-history"] }),
        ]);
      }
    },
  });
  const validPreview =
    preview?.kind === kind &&
    preview.contents === contents &&
    JSON.stringify(preview.classCodes) === JSON.stringify(classCodes)
      ? preview.result
      : null;
  const profileLink = (studentId: string) => ({ to: studentProfilePath(studentId), state: { from: location.search } });
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Quản lý thông tin sinh viên</h1>
      <Card title="Quản lý thông tin sinh viên">
        <Space orientation="vertical" size="middle" className="w-full">
          {notice && (
            <Alert
              type="success"
              title={notice}
              closable
              onClose={() => setNotice(null)}
            />
          )}
          {canImport && <Button
            type="primary"
            onClick={() => {
              setImportOpen(true);
              setClassCodes([]);
              setClassSearch("");
              setConfirmMissing(false);
              setPreview(null);
              setContents("");
              setFileName(null);
              setFileError(null);
              importing.reset();
            }}
          >
            Nhập dữ liệu
          </Button>}
          <FilterBar onClear={Object.values(filters).some(Boolean) && clearFilters} total={list.data?.pagination.total_count}>
            <Input
              className="catalog-filter catalog-filter-wide"
              aria-label="Tìm mã sinh viên hoặc họ tên"
              prefix={<SearchOutlined aria-hidden="true" />}
              placeholder="MSSV, họ tên"
              allowClear
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <Select
              className="catalog-filter"
              aria-label="Khóa"
              prefix="Khóa"
              placeholder="Tất cả"
              allowClear
              showSearch
              optionFilterProp="label"
              loading={cohorts.isPending}
              value={filters.course_code || undefined}
              options={(cohorts.data ?? [])
                .map((item) => ({ value: item.code, label: item.name ? `${item.code} — ${item.name}` : item.code }))
                .sort((a, b) => b.label.localeCompare(a.label))}
              onChange={(value?: string) => updateFilters({ course_code: value, class_code: undefined })}
            />
            <Select
              className="catalog-filter catalog-filter-narrow"
              aria-label="Lớp"
              prefix="Lớp"
              placeholder="Tất cả"
              allowClear
              showSearch
              optionFilterProp="label"
              loading={filterClasses.isFetching}
              value={filters.class_code || undefined}
              options={(filterClasses.data ?? [])
                .map((item) => ({ value: item.code, label: item.code }))
                .sort((a, b) => a.label.localeCompare(b.label))}
              onChange={(value?: string) => updateFilters({ class_code: value })}
            />
            <Select
              className="catalog-filter"
              aria-label="Tình trạng"
              prefix="Tình trạng"
              placeholder="Tất cả"
              allowClear
              loading={statuses.isPending}
              value={filters.status_code || undefined}
              options={(statuses.data?.items ?? []).map((item) => ({ value: item.code, label: `${item.name} (${item.count})` }))}
              onChange={(value?: string) => updateFilters({ status_code: value })}
            />
          </FilterBar>
          {(cohorts.isError || filterClasses.isError || statuses.isError) && <Alert type="error" title="Không tải được danh mục khóa, lớp hoặc tình trạng." />}
          {list.isError && <Alert type="error" title={errorText(list.error)} />}
          <Table<Student>
            rowKey="student_id"
            loading={list.isPending}
            dataSource={list.data?.items ?? []}
            scroll={{ x: 900 }}
            locale={{ emptyText: Object.values(filters).some(Boolean) ? "Không có sinh viên phù hợp. Thử từ khóa khác hoặc xóa lọc." : "Chưa có hồ sơ sinh viên." }}
            pagination={{
              current: page,
              pageSize: 20,
              total: list.data?.pagination.total_count ?? 0,
              showSizeChanger: false,
              onChange: (value) => updateFilters({ page: value }),
            }}
            columns={[
              {
                title: "Mã sinh viên",
                dataIndex: "student_id",
                render: (id: string) => <Link {...profileLink(id)}>{id}</Link>,
              },
              {
                ...nowrapColumn,
                title: "Họ tên",
                dataIndex: "name",
                render: (name: string, row) => (
                  <Space size={4}>
                    <Link {...profileLink(row.student_id)}>{name}</Link>
                    <Button
                      type="text"
                      size="small"
                      aria-label={`Mở ghi chú của ${row.name} (${row.student_id})`}
                      onClick={() =>
                        setNotesSelection({
                          student_id: row.student_id,
                          name: row.name,
                        })
                      }
                    >
                      <Badge
                        count={row.note_count ?? 0}
                        color="blue"
                        size="small"
                        title={`${row.note_count ?? 0} ghi chú nội bộ`}
                        aria-label={`${row.note_count ?? 0} ghi chú nội bộ`}
                      >
                        <MessageOutlined aria-hidden="true" className={row.note_count ? "student-note-icon" : "student-note-icon is-empty"} />
                      </Badge>
                    </Button>
                  </Space>
                ),
              },
              { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
              { ...centerColumn, title: "Mã khóa", dataIndex: "course_code" },
              { ...centerColumn, title: "Mã CTĐT", dataIndex: "program_code" },
              { ...centerColumn, title: "Tình trạng", dataIndex: "status" },
              {
                ...centerColumn, title: "Điện thoại cập nhật",
                dataIndex: "custom_student_phone",
              },
              {
                ...centerColumn, title: "Thao tác",
                render: (_, row) => (
                  <Link {...profileLink(row.student_id)}>Xem hồ sơ</Link>
                ),
              },
            ]}
          />
        </Space>
      </Card>
      <Modal
        title={
          notesSelection
            ? `Ghi chú nội bộ · ${notesSelection.student_id} · ${notesSelection.name}`
            : "Ghi chú nội bộ"
        }
        open={notesSelection !== null}
        onCancel={() => setNotesSelection(null)}
        mask={{ closable: false }}
        footer={null}
        width={760}
        destroyOnHidden
      >
        {notesSelection && (
          <StudentNotes
            key={notesSelection.student_id}
            studentId={notesSelection.student_id}
          />
        )}
      </Modal>
      <Modal
        title="Nhập hồ sơ sinh viên từ file"
        open={importOpen}
        onCancel={() => {
          if (!importing.isPending) setImportOpen(false);
        }}
        onOk={() =>
          importing.mutate({
            kind,
            contents,
            classCodes,
            confirm: true,
            confirmMissing,
            missingToken: validPreview?.missing_token,
          })
        }
        okText="Xác nhận nhập"
        cancelText="Đóng"
        confirmLoading={importing.isPending}
        okButtonProps={{
          disabled:
            !validPreview ||
            validPreview.errors.length > 0 ||
            (validPreview.missing_students.length > 0 && !confirmMissing) ||
            importing.isPending,
        }}
      >
        <Space orientation="vertical" className="w-full">
          <Typography.Text>
            Chọn các lớp và file danh sách đầy đủ của các lớp đó. <InfoHint text={["File .json, tối đa 10 MiB và 5.000 hồ sơ.", "Sinh viên không có trong file được liệt kê để bạn xác nhận chuyển sang “Không còn trong lớp”.", "Thông tin liên hệ đã cập nhật riêng được giữ nguyên."]} />
          </Typography.Text>
          <Select
            aria-label="Loại file sinh viên"
            className="w-full"
            value={kind}
            disabled={importing.isPending}
            onChange={(value) => {
              setKind(value);
              setPreview(null);
              importing.reset();
            }}
            options={[
              { value: "overview", label: "Thông tin tổng quan" },
              { value: "detail", label: "Thông tin chi tiết" },
            ]}
          />
          <Typography.Text strong>Lớp đối chiếu khi nhập</Typography.Text>
          <Input
            aria-label="Tìm lớp đối chiếu"
            placeholder="Tìm theo mã lớp"
            allowClear
            value={classSearch}
            disabled={importing.isPending}
            onChange={(event) => setClassSearch(event.target.value)}
          />
          <div
            role="group"
            aria-label="Lớp đối chiếu khi nhập"
            style={{ maxHeight: 240, overflowY: "auto" }}
          >
            {classes.isFetching && (
              <Typography.Text type="secondary">Đang tải lớp…</Typography.Text>
            )}
            {(classes.data?.items ?? [])
              .filter((row) => typeof row.code === "string")
              .map((row) => {
                const code = String(row.code);
                return (
                  <div key={row.id}>
                    <Checkbox
                      checked={classCodes.includes(code)}
                      disabled={importing.isPending}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setClassCodes((current) =>
                          checked
                            ? [...current, code]
                            : current.filter(
                                (selectedCode) => selectedCode !== code,
                              ),
                        );
                        setPreview(null);
                        setConfirmMissing(false);
                        importing.reset();
                      }}
                    >
                      {code}
                    </Checkbox>
                  </div>
                );
              })}
            {!classes.isFetching &&
              !classes.isError &&
              classes.data?.items.length === 0 && (
                <Typography.Text type="secondary">
                  Không tìm thấy lớp.
                </Typography.Text>
              )}
          </div>
          {classCodes.length > 0 && (
            <Typography.Text type="secondary">
              Đã chọn: {classCodes.join(", ")}
            </Typography.Text>
          )}
          {classes.isError && (
            <Alert
              type="error"
              title="Không tải được danh mục lớp. Vui lòng thử lại."
            />
          )}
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
          <input
            ref={fileInputRef}
            hidden
            type="file"
            accept=".json,application/json"
            aria-label="Chọn file hồ sơ sinh viên"
            disabled={importing.isPending}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              setPreview(null);
              setContents("");
              setFileName(null);
              setFileError(null);
              importing.reset();
              if (!file) return;
              if (file.size > 10 * 1024 * 1024) {
                setFileError("File vượt quá 10 MiB.");
                return;
              }
              try {
                setContents(await file.text());
                setFileName(file.name);
              } catch {
                setFileError("Không đọc được file.");
              }
            }}
          />
          <Button
            disabled={
              !contents || classCodes.length === 0 || importing.isPending
            }
            onClick={() =>
              importing.mutate({ kind, contents, classCodes, confirm: false })
            }
          >
            Xem trước
          </Button>
          {(fileError || importing.isError) && (
            <Alert
              type="error"
              title={fileError ?? errorText(importing.error)}
            />
          )}
          {validPreview && (
            <>
              <Typography.Text>
                {validPreview.total} hồ sơ: {validPreview.create} mới,{" "}
                {validPreview.update} cập nhật, {validPreview.unchanged} không
                đổi.
              </Typography.Text>
              {validPreview.missing_students.length > 0 && (
                <>
                  <Alert
                    type="warning"
                    showIcon
                    title={`${validPreview.missing_students.length} sinh viên đang trong các lớp đã chọn nhưng vắng trong file.`}
                    description="Kiểm tra đây là danh sách đầy đủ. Chỉ sau khi xác nhận, các sinh viên dưới đây mới chuyển sang Không còn trong lớp; dữ liệu hồ sơ và liên hệ vẫn được giữ."
                  />
                  <Table
                    rowKey="student_id"
                    size="small"
                    dataSource={validPreview.missing_students}
                    pagination={{ pageSize: 10, showSizeChanger: false }}
                    columns={[
                      { title: "MSSV", dataIndex: "student_id" },
                      { ...nowrapColumn, title: "Họ tên", dataIndex: "name" },
                      { ...centerColumn, title: "Lớp", dataIndex: "class_code" },
                    ]}
                  />
                  <Checkbox
                    checked={confirmMissing}
                    onChange={(event) =>
                      setConfirmMissing(event.target.checked)
                    }
                  >
                    Tôi xác nhận chuyển {validPreview.missing_students.length}{" "}
                    sinh viên vắng mặt sang Không còn trong lớp.
                  </Checkbox>
                </>
              )}
              {validPreview.errors.map((issue, i) => (
                <Alert
                  key={i}
                  type="error"
                  title={`Mục ${issue.row}: ${issue.message}`}
                />
              ))}
            </>
          )}
        </Space>
      </Modal>
    </div>
  );
}
