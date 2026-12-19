import { useRef, useState, type ComponentRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Descriptions, Input, Modal, Radio, Space, Table, Tag, Typography } from "antd";
import { Link } from "react-router";
import { studentProfilePath } from "../students/studentNavigation";
import { criterionNames, debtStatuses, evidenceStatuses, levels, needsReview, reviewResult, reviewStatuses, termName, type DebtCourse, type Evidence, type WarningResult } from "./api";
import ConductScore from "./ConductScore";
import ActivityCount from "./ActivityCount";
import ActivityBrief from "../activities/ActivityBrief";
import LevelTag, { ActionTag } from "./LevelTag";
import { useCan } from "../auth/session";
import { centerColumn, numberColumn } from "../../shared/ui/columns";

const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN");

function DebtCourses({ courses }: { courses: DebtCourse[] }) {
  return (
    <Table<DebtCourse>
      rowKey="course_code" size="small" pagination={false} dataSource={courses}
      columns={[
        { title: "Học phần", key: "course", render: (_, c) => `${c.course_code} — ${c.course_name}` },
        { ...numberColumn, title: "TC", dataIndex: "credits" },
        { ...centerColumn, title: "Tình trạng", dataIndex: "status", render: (value: string) => <Tag color={debtStatuses[value]?.color}>{debtStatuses[value]?.label ?? value}</Tag> },
        { title: "Ghi chú", dataIndex: "note", render: (value?: string) => value || "—" },
      ]}
    />
  );
}

// ReviewModal shows the evidence of one student's term and records the review (SPEC 09 §5).
export default function ReviewModal({ row, termId, title, onClose, focusNote }: { row: WarningResult; termId?: number; title?: string; onClose: () => void; focusNote?: boolean }) {
  const canReview = useCan("warnings.review");
  const client = useQueryClient();
  const [status, setStatus] = useState(row.review_status);
  const [note, setNote] = useState(row.review_note);
  const [showActivities, setShowActivities] = useState(false);
  const noteBox = useRef<ComponentRef<typeof Input.TextArea>>(null);
  // A review recorded earlier stays readable even when the level no longer asks for one.
  const reviewable = needsReview(row) || row.review_status !== "PENDING" || row.review_note !== "";
  const save = useMutation({
    mutationFn: () => reviewResult(row.id, { review_status: status, review_note: note }),
    // Both the term list and the student's history show the review.
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["academic-warnings"] }); onClose(); },
  });
  // A click beside the window closes it only while nothing would be lost.
  const changed = status !== row.review_status || note !== row.review_note;
  return (
    <Modal open width={showActivities ? 1040 : 860} title={title ?? `${row.student_id} · ${row.student_name}`} onCancel={() => !save.isPending && onClose()} mask={{ closable: !changed }}
      afterOpenChange={(opened) => opened && focusNote && noteBox.current?.focus({ cursor: "end" })}
      footer={<Space><Button onClick={onClose} disabled={save.isPending}>Đóng</Button>{canReview && reviewable && <Button type="primary" loading={save.isPending} onClick={() => save.mutate()}>Lưu xem xét</Button>}</Space>}>
      <Space orientation="vertical" size="middle" className="w-full">
        <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={[
          { key: "profile", label: "Hồ sơ", children: <Link to={studentProfilePath(row.student_id)} target="_blank">Mở hồ sơ 360</Link> },
          { key: "class", label: "Lớp", children: row.class_code || "—" },
          { key: "level", label: "Mức cảnh báo", children: <LevelTag level={row.level} /> },
          { key: "action", label: "Việc cần làm", children: <ActionTag row={row} /> },
          { key: "at-risk", label: "Tiêu chí từ mức Nguy cơ", children: row.at_risk_count },
          { key: "conduct", label: "Điểm rèn luyện", children: <Space size={6} wrap><ConductScore row={row} />
            {row.conduct_score !== null && row.conduct_term && <Typography.Text type="secondary">{termName(row.conduct_term)}</Typography.Text>}</Space> },
          { key: "activity", label: "Hoạt động", children: <Space size={6} wrap><ActivityCount row={row} />
            <Button type="link" size="small" style={{ padding: 0, height: "auto" }} aria-expanded={showActivities} onClick={() => setShowActivities(!showActivities)}>
              {showActivities ? "Ẩn các hoạt động" : "Xem các hoạt động"}</Button></Space> },
          { key: "official", label: "QĐ cảnh báo học vụ cho kỳ này", children: row.has_official_warning ? "Đã có" : "Chưa có" },
          { key: "updated", label: "Đánh giá lúc", children: dateTime(row.updated_at) },
        ]} />
        {showActivities && <ActivityBrief studentId={row.student_id} termId={termId} />}
        <Table<Evidence>
          rowKey="criterion_type" size="small" pagination={false} dataSource={row.evidence}
          expandable={{
            rowExpandable: (e) => (e.courses?.length ?? 0) > 0,
            expandedRowRender: (e) => <DebtCourses courses={e.courses ?? []} />,
          }}
          columns={[
            { title: "Tiêu chí", dataIndex: "criterion_type", render: (value: string) => criterionNames[value] ?? value },
            { ...centerColumn, title: "Mức", dataIndex: "level", render: (value: number | null, e) => value === null ? <Tag color={evidenceStatuses[e.status]?.color}>{evidenceStatuses[e.status]?.label ?? e.status}</Tag> : <LevelTag level={value} /> },
            { title: "Căn cứ", dataIndex: "detail" },
            { title: "Lấy từ", key: "source", render: (_, e) => e.copied_from
              ? `Chép từ kỳ ${termName(e.copied_from)}`
              : "Kỳ hiện tại" },
          ]}
        />
        {reviewable ? <>
          <Radio.Group disabled={!canReview} value={status} onChange={(event) => setStatus(event.target.value as string)}
            options={Object.entries(reviewStatuses).map(([value, item]) => ({ value, label: item.label }))} />
          <Input.TextArea disabled={!canReview} aria-label="Ghi chú xem xét" ref={noteBox} placeholder="Ghi chú: lý do bỏ qua, đã liên hệ, …" maxLength={2000} autoSize={{ minRows: 2, maxRows: 6 }} value={note} onChange={(event) => setNote(event.target.value)} />
        </> : <Typography.Text type="secondary">Mức {levels[row.level!].label} không cần xem xét.</Typography.Text>}
        {save.isError && <Alert type="error" showIcon title={save.error.message} />}
      </Space>
    </Modal>
  );
}
