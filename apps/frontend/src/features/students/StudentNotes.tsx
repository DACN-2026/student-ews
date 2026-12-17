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
} from "./notesApi";
import { useCan, useSession } from "../auth/session";
import { Link } from "react-router";
import { studentWarningHistory } from "../warnings/api";
import ReviewTag from "../warnings/ReviewTag";
import { studentProfilePath } from "./studentNavigation";

const formatTime = (value: string) =>
  new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Không xử lý được ghi chú.";
const noteLength = (value: string) => [...value.trim()].length;
const savable = (value: string) => noteLength(value) > 0 && noteLength(value) <= 5000;

// The box for a new note and the one for a note being edited: same size, count and limit.
function NoteInput({ label, value, onChange, disabled, autoFocus, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; disabled: boolean; autoFocus?: boolean; placeholder?: string;
}) {
  return (
    <>
      <Input.TextArea
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoSize={{ minRows: 3, maxRows: 8 }}
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        status={noteLength(value) > 5000 ? "error" : undefined}
        showCount={{ formatter: ({ value: text }) => `${noteLength(text)} / 5000` }}
      />
      {noteLength(value) > 5000 && (
        <Typography.Text type="danger">Nội dung tối đa 5.000 ký tự.</Typography.Text>
      )}
    </>
  );
}

export default function StudentNotes({ studentId }: { studentId: string }) {
  const canWrite = useCan("students.notes.write");
  const isAdmin = useCan("accounts.manage");
  const accountId = useSession()?.id;
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState("");
  // Its own text, so editing an older note leaves the new one being typed alone.
  const [editing, setEditing] = useState<{ id: number; content: string } | null>(null);
  const notes = useQuery({
    queryKey: ["student-notes", studentId, page],
    queryFn: () => listStudentNotes(studentId, page),
  });
  // What was written while reviewing a term's warning. The key is the warning tab's, so saving a review there refreshes it.
  const history = useQuery({
    queryKey: ["academic-warnings", "student-history", studentId],
    queryFn: () => studentWarningHistory(studentId),
  });
  const save = useMutation({
    mutationFn: ({ id, content }: { id: number | null; content: string }) =>
      saveStudentNote(studentId, id, content),
    onSuccess: async (_, input) => {
      if (input.id === null) {
        setDraft("");
        setPage(1);
      } else setEditing(null);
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
  // At most one review note a term, so they all sit on the first page with the newest notes.
  const reviews = page === 1 ? (history.data?.terms ?? []).filter((term) => term.review_note !== "") : [];
  return (
    <Space orientation="vertical" size="large" className="w-full">
      {canWrite && <Card size="small" title="Thêm ghi chú">
        <Space orientation="vertical" size="middle" className="w-full">
          <NoteInput
            label="Nội dung ghi chú"
            placeholder="Nhập nội dung cần lưu ý về sinh viên…"
            value={draft}
            onChange={setDraft}
            disabled={busy}
          />
          <Button
            type="primary"
            disabled={busy || !savable(draft)}
            loading={save.isPending && save.variables.id === null}
            onClick={() => save.mutate({ id: null, content: draft })}
          >
            Thêm ghi chú
          </Button>
          {save.isError && save.variables.id === null && (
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
      {history.isError && (
        <Alert
          type="error"
          showIcon
          title="Không tải được ghi chú khi xem xét cảnh báo."
          action={
            <Button size="small" onClick={() => void history.refetch()}>
              Thử lại
            </Button>
          }
        />
      )}
      {!notes.isPending && !notes.isError && history.isSuccess && notes.data?.items.length === 0 && reviews.length === 0 && (
        <Empty
          description="Chưa có ghi chú nội bộ."
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      )}
      <Timeline
        items={[
          ...(notes.data?.items ?? []).map((note) => ({
          key: `note-${note.id}`,
          time: note.created_at,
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
                {editing?.id === note.id ? <>
                  <NoteInput
                    label="Sửa nội dung ghi chú"
                    value={editing.content}
                    onChange={(content) => setEditing({ id: note.id, content })}
                    disabled={busy}
                    autoFocus
                  />
                  <Space>
                    <Button
                      size="small"
                      type="primary"
                      disabled={busy || !savable(editing.content)}
                      loading={save.isPending && save.variables.id === note.id}
                      onClick={() => save.mutate(editing)}
                    >
                      Lưu thay đổi
                    </Button>
                    <Button
                      size="small"
                      disabled={busy}
                      onClick={() => {
                        setEditing(null);
                        save.reset();
                      }}
                    >
                      Hủy sửa
                    </Button>
                  </Space>
                  {save.isError && save.variables.id === note.id && (
                    <Alert type="error" showIcon title={errorText(save.error)} />
                  )}
                </> : <>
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
                        setEditing({ id: note.id, content: note.content });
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
                </>}
              </Space>
            </Card>
          ),
          })),
          ...reviews.map((term) => {
            const time = term.reviewed_at ?? term.updated_at;
            return {
              key: `review-${term.id}`,
              time,
              children: (
                <Card size="small">
                  <Space orientation="vertical" className="w-full">
                    <Space wrap>
                      <Typography.Text strong>Khi xem xét cảnh báo</Typography.Text>
                      <Typography.Text>{`${term.term_code} ${term.year_study}`}</Typography.Text>
                      <ReviewTag row={term} />
                      <Typography.Text type="secondary">{formatTime(time)}</Typography.Text>
                    </Space>
                    <Typography.Paragraph style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginBottom: 0 }}>
                      {term.review_note}
                    </Typography.Paragraph>
                    <Link to={`${studentProfilePath(studentId, "canh-bao")}?review=${term.academic_term_id}`}>Mở ở Cảnh báo học tập</Link>
                  </Space>
                </Card>
              ),
            };
          }),
        ]
          .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
          .map(({ key, children }) => ({ key, children }))}
      />
      {notes.data && notes.data.pagination.total_count > 20 && (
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
