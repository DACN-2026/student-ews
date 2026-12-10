import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Pagination,
  Popconfirm,
  Space,
  Tag,
  Timeline,
  Typography,
} from "antd";
import {
  deleteStudentNote,
  listStudentNotes,
  saveStudentNote,
  type StudentNote,
} from "./notesApi";
import { useCan, useSession } from "../auth/session";

const formatTime = (value: string) =>
  new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Không xử lý được ghi chú.";

export default function StudentNotes({ studentId }: { studentId: string }) {
  const canWrite = useCan("students.notes.write");
  const isAdmin = useCan("accounts.manage");
  const accountId = useSession()?.id;
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<StudentNote | null>(null);
  const notes = useQuery({
    queryKey: ["student-notes", studentId, page],
    queryFn: () => listStudentNotes(studentId, page),
  });
  const save = useMutation({
    mutationFn: ({ id, content }: { id: number | null; content: string }) =>
      saveStudentNote(studentId, id, content),
    onSuccess: async (_, input) => {
      setDraft("");
      setEditing(null);
      if (input.id === null) setPage(1);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["student-notes", studentId] }),
        ...(input.id === null
          ? [client.invalidateQueries({ queryKey: ["students"] })]
          : []),
      ]);
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteStudentNote(studentId, id),
    onSuccess: async (_, id) => {
      if (editing?.id === id) {
        setEditing(null);
        setDraft("");
        save.reset();
      }
      if (page > 1 && notes.data?.items.length === 1) setPage(page - 1);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["student-notes", studentId] }),
        client.invalidateQueries({ queryKey: ["students"] }),
      ]);
    },
  });
  const busy = save.isPending || remove.isPending;
  const length = [...draft.trim()].length;
  return (
    <Space orientation="vertical" size="large" className="w-full">
      {canWrite && <Card size="small" title={editing ? "Sửa ghi chú" : "Thêm ghi chú"}>
        <Space orientation="vertical" size="middle" className="w-full">
          <Input.TextArea
            aria-label="Nội dung ghi chú"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            autoSize={{ minRows: 3, maxRows: 8 }}
            disabled={busy}
            placeholder="Nhập nội dung cần lưu ý về sinh viên…"
            status={length > 5000 ? "error" : undefined}
            showCount={{
              formatter: ({ value }) => `${[...value.trim()].length} / 5000`,
            }}
          />
          {length > 5000 && (
            <Typography.Text type="danger">
              Nội dung tối đa 5.000 ký tự.
            </Typography.Text>
          )}
          <Space>
            <Button
              type="primary"
              disabled={busy || length === 0 || length > 5000}
              loading={save.isPending}
              onClick={() =>
                save.mutate({ id: editing?.id ?? null, content: draft })
              }
            >
              {editing ? "Lưu thay đổi" : "Thêm ghi chú"}
            </Button>
            {editing && (
              <Button
                disabled={busy}
                onClick={() => {
                  setEditing(null);
                  setDraft("");
                  save.reset();
                }}
              >
                Hủy sửa
              </Button>
            )}
          </Space>
          {save.isError && (
            <Alert type="error" showIcon title={errorText(save.error)} />
          )}
        </Space>
      </Card>}
      {remove.isError && (
        <Alert type="error" showIcon title={errorText(remove.error)} />
      )}
      {notes.isError && (
        <Alert
          type="error"
          showIcon
          title={errorText(notes.error)}
          action={
            <Button size="small" onClick={() => void notes.refetch()}>
              Thử lại
            </Button>
          }
        />
      )}
      {notes.isPending && <Typography.Text>Đang tải ghi chú…</Typography.Text>}
      {!notes.isPending && !notes.isError && notes.data?.items.length === 0 && (
        <Empty
          description="Chưa có ghi chú nội bộ."
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      )}
      <Timeline
        items={(notes.data?.items ?? []).map((note) => ({
          key: note.id,
          children: (
            <Card size="small">
              <Space orientation="vertical" className="w-full">
                <Space wrap>
                  <Typography.Text strong>
                    {note.created_by_name}
                  </Typography.Text>
                  <Typography.Text type="secondary">
                    {formatTime(note.created_at)}
                  </Typography.Text>
                </Space>
                {note.updated_at && (
                  <Tag>Đã chỉnh sửa · {formatTime(note.updated_at)}</Tag>
                )}
                <Typography.Paragraph
                  style={{
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    marginBottom: 0,
                  }}
                >
                  {note.content}
                </Typography.Paragraph>
                {canWrite && (isAdmin || note.created_by === accountId) && <Space>
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() => {
                      setEditing(note);
                      setDraft(note.content);
                      save.reset();
                      remove.reset();
                    }}
                  >
                    Sửa
                  </Button>
                  <Popconfirm
                    title="Xóa ghi chú này?"
                    description="Ghi chú sẽ được ẩn khỏi danh sách."
                    okText="Xóa ghi chú"
                    cancelText="Hủy"
                    onConfirm={() => remove.mutate(note.id)}
                    disabled={busy}
                  >
                    <Button size="small" danger disabled={busy}>
                      Xóa
                    </Button>
                  </Popconfirm>
                </Space>}
              </Space>
            </Card>
          ),
        }))}
      />
      {notes.data && notes.data.pagination.total_count > 0 && (
        <Pagination
          current={page}
          pageSize={20}
          total={notes.data.pagination.total_count}
          showSizeChanger={false}
          onChange={setPage}
        />
      )}
    </Space>
  );
}
