import { SearchOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
} from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import { useUrlFilters } from "../../shared/ui/useUrlFilters";
import { DebouncedInput } from "../../shared/ui/DebouncedInput";
import CourseImport from "./CourseImport";
import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";
import { useCan } from "../auth/session";
import { centerColumn, numberColumn } from "../../shared/ui/columns";
import { foldText } from "../../shared/text";
const courseSchema = z.object({
  id: z.number(),
  canonical_code: z.string(),
  canonical_name: z.string(),
  revision: z.number(),
  credits: z.number().nullable(),
});
type Course = z.infer<typeof courseSchema>;
const itemSchema = z.object({
  id: z.number(),
  course_code: z.string(),
  course_name: z.string(),
  credits: z.number(),
  curriculum_code: z.string(),
  semester: z.number().nullable(),
  version_revision: z.number(),
  status: z.string(),
  course_id: z.number().nullable(),
  canonical_code: z.string().nullable(),
});
type CourseItem = z.infer<typeof itemSchema>;
export default function CoursesPage() {
  const canWrite = useCan("curriculum.write");
  const client = useQueryClient();
  const [read, update] = useUrlFilters();
  const search = read("search");
  const tab = read("tab") || "canonical";
  const [importOpen, setImportOpen] = useState(false);
  const [editor, setEditor] = useState<Course | "new">();
  const [item, setCourseItem] = useState<CourseItem>();
  const [form] = Form.useForm();
  const courses = useQuery({
    queryKey: ["curriculum", "courses"],
    queryFn: () =>
      fetchJSON("/api/v1/curriculum/courses", z.array(courseSchema)),
  });
  const items = useQuery({
    queryKey: ["curriculum", "items"],
    queryFn: () =>
      fetchJSON("/api/v1/curriculum/course-items", z.array(itemSchema)),
  });
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      fetchJSON(
        "/api/v1/curriculum/courses",
        z.object({ id: z.number() }).passthrough(),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      ),
    onSuccess: async () => {
      setEditor(undefined);
      setCourseItem(undefined);
      await client.invalidateQueries({ queryKey: ["curriculum"] });
    },
  });
  const matches = (text: string) =>
    foldText(text).includes(foldText(search));
  const courseRows = courses.data?.filter((r) => matches(r.canonical_code + " " + r.canonical_name));
  const itemRows = items.data?.filter((r) => matches(r.course_code + " " + r.course_name));
  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">Học phần</h1>
      <Space
        orientation="vertical"
        size="large"
        className="catalog-page-content"
      >
        <Card className="catalog-card">
          <Space orientation="vertical" size="middle" className="w-full">
            <div className="catalog-toolbar">
              {canWrite && (
                <Button type="primary" onClick={() => setImportOpen(true)}>
                  Nhập học phần chuẩn
                </Button>
              )}
              {canWrite && (
                <Button
                  onClick={() => {
                    setEditor("new");
                    form.resetFields();
                  }}
                >
                  Thêm học phần chuẩn
                </Button>
              )}
            </div>
            <FilterBar onClear={search !== "" && (() => update({ search: undefined }))} total={(tab === "canonical" ? courseRows : itemRows)?.length}>
              <DebouncedInput
                allowClear
                className="catalog-filter catalog-filter-wide"
                aria-label="Tìm học phần"
                prefix={<SearchOutlined aria-hidden="true" />}
                placeholder="Tìm mã / tên"
                value={search}
                onValueChange={(value) => update({ search: value })}
              />
            </FilterBar>
            {(courses.error || items.error) && (
              <Alert
                type="error"
                title={(courses.error ?? items.error)?.message}
              />
            )}
            <div className="catalog-table-scroll">
              <Tabs
                activeKey={tab}
                onChange={(key) => update({ search, tab: key === "canonical" ? undefined : key })}
                items={[
                  {
                    key: "canonical",
                    label: "Danh mục chuẩn",
                    children: (
                      <Table
                        scroll={{ x: true }}
                        rowKey="id"
                        loading={courses.isLoading}
                        dataSource={courseRows}
                        columns={[
                          { title: "Mã", dataIndex: "canonical_code" },
                          { title: "Tên", dataIndex: "canonical_name" },
                          {
                            ...numberColumn, title: "Tín chỉ",
                            dataIndex: "credits",
                            render: (value: number | null) => value ?? "—",
                          },
                          {
                            ...centerColumn, title: "",
                            hidden: !canWrite,
                            render: (_, r) => (
                              <Button
                                onClick={() => {
                                  setEditor(r);
                                  form.resetFields();
                                  form.setFieldsValue(r);
                                }}
                              >
                                Sửa
                              </Button>
                            ),
                          },
                        ]}
                      />
                    ),
                  },
                  {
                    key: "items",
                    label: "Học phần chương trình",
                    children: (
                      <Table
                        scroll={{ x: true }}
                        rowKey="id"
                        loading={items.isLoading}
                        dataSource={itemRows}
                        columns={[
                          { title: "Mã học phần", dataIndex: "course_code" },
                          { title: "Tên học phần", dataIndex: "course_name" },
                          { ...numberColumn, title: "Tín chỉ", dataIndex: "credits" },
                          {
                            title: "Chương trình",
                            dataIndex: "curriculum_code",
                          },
                          { ...numberColumn, title: "Kỳ", dataIndex: "semester" },
                          { title: "Mã chuẩn", dataIndex: "canonical_code" },
                          {
                            ...centerColumn, title: "",
                            hidden: !canWrite,
                            render: (_, r) => (
                              <Button
                                disabled={r.status !== "DRAFT"}
                                onClick={() => {
                                  setCourseItem(r);
                                  form.resetFields();
                                  form.setFieldValue("course_id", r.course_id);
                                }}
                              >
                                Liên kết
                              </Button>
                            ),
                          },
                        ]}
                      />
                    ),
                  },
                ]}
              />
            </div>
          </Space>
        </Card>
      </Space>
      <Modal
        open={editor !== undefined || item !== undefined}
        title={item ? "Liên kết học phần chương trình" : "Học phần chuẩn"}
        confirmLoading={save.isPending}
        onCancel={() => {
          if (!save.isPending) {
            setEditor(undefined);
            setCourseItem(undefined);
          }
        }}
        onOk={() =>
          form.validateFields().then((values) =>
            save.mutate({
              ...values,
              id: editor && editor !== "new" ? editor.id : 0,
              expected_revision: item
                ? item.version_revision
                : editor && editor !== "new"
                  ? editor.revision
                  : 0,
              item_id: item?.id ?? 0,
            }),
          )
        }
      >
        <Form form={form} layout="vertical">
          {item ? (
            <Form.Item
              name="course_id"
              label="Học phần chuẩn"
              rules={[{ required: true }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                options={courses.data?.map((r) => ({
                  value: r.id,
                  label: `${r.canonical_code} — ${r.canonical_name}`,
                }))}
              />
            </Form.Item>
          ) : (
            <>
              <Form.Item
                name="canonical_code"
                label="Mã chuẩn"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name="canonical_name"
                label="Tên chuẩn"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input />
              </Form.Item>
            </>
          )}
          {!item && (
            <Form.Item
              name="credits"
              label="Tín chỉ"
              rules={[{ required: true, message: "Nhập tổng tín chỉ." }]}
            >
              <InputNumber min={0} step={0.5} className="w-full" />
            </Form.Item>
          )}
        </Form>
        {save.error && <Alert type="error" title={save.error.message} />}
      </Modal>
      {importOpen && <CourseImport onClose={() => setImportOpen(false)} />}
    </div>
  );
}
