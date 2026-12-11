import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Checkbox, Descriptions, Modal, Popconfirm, Space, Typography } from "antd";
import { setTermScoresFinalized, termScoreStatus } from "./api";
import { useCan } from "../auth/session";

const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

// TermScoreFinalization shows whether a term's scores are finalized and lets score importers finalize
// or reopen them (SPEC 08 §6). Finalizing asks for a confirmation that lists what is still missing.
export default function TermScoreFinalization({ termId }: { termId: number }) {
  const canFinalize = useCan("scores.import");
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const status = useQuery({ queryKey: ["course-scores", "finalization", termId], queryFn: () => termScoreStatus(termId) });
  const change = useMutation({
    mutationFn: (finalize: boolean) => setTermScoresFinalized(termId, finalize),
    // Statistics, dashboards, profiles and warnings all read the finalization.
    onSuccess: async () => { setConfirming(false); await client.invalidateQueries(); },
  });
  if (status.isError) return <Alert type="error" showIcon title={`Không tải được trạng thái chốt điểm: ${status.error.message}`} />;
  const s = status.data;
  if (!s) return null;
  const term = `${s.year_study}/${s.term_code}`;
  const c = s.check;
  // The checks and what to do about them are for whoever can finalize; others only learn what counts.
  const checks = canFinalize && c && <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={[
    { key: "registered", label: "SV có đăng ký", children: c.registered_students },
    { key: "pending", label: "SV còn học phần chờ điểm", children: c.pending_students },
    { key: "results", label: "SV có tổng hợp học kỳ", children: c.term_results },
    { key: "zero", label: "SV có TB học kỳ = 0", children: c.zero_gpa_students },
    { key: "missing", label: "SV có đăng ký, chưa có tổng hợp", children: c.without_term_result },
  ]} />;
  const incomplete = c !== null && (c.pending_students > 0 || c.without_term_result > 0);
  if (s.finalized) {
    return <Alert type="success" showIcon title={`Kỳ ${term} đã chốt điểm${s.finalized_at ? ` lúc ${dateTime(s.finalized_at)}` : ""}${s.finalized_by ? ` bởi ${s.finalized_by}` : " (chốt khi nâng cấp hệ thống)"}.`}
      description={`Điểm và tổng hợp học kỳ của kỳ này được dùng cho thống kê, trang Tổng quan và cảnh báo học tập.${canFinalize ? " Muốn nhập điểm thay đổi kỳ này, cần mở lại kỳ trước." : ""}`}
      action={canFinalize && <Popconfirm title={`Mở lại điểm kỳ ${term}?`} description="Cho tới khi chốt lại, điểm của kỳ không được dùng cho thống kê, trang Tổng quan và kết quả kiểm tra CTĐT của kỳ được ẩn. Kết quả cảnh báo học tập đã chạy vẫn được giữ và hiển thị." okText="Mở lại" cancelText="Hủy" onConfirm={() => change.mutate(false)}>
        <Button size="small" loading={change.isPending}>Mở lại kỳ</Button>
      </Popconfirm>} />;
  }
  return <>
    <Alert type="warning" showIcon title={`Kỳ ${term} chưa chốt điểm.`}
      description={<Space orientation="vertical" size={4}>
        <Typography.Text>Đăng ký học phần của kỳ vẫn được dùng; điểm, TB và xếp loại của kỳ chưa được dùng cho thống kê, trang Tổng quan và cảnh báo học tập.{canFinalize && " Chốt điểm sau khi đã nhập đủ điểm của kỳ."}</Typography.Text>
        {checks}
      </Space>}
      action={canFinalize && <Button size="small" type="primary" onClick={() => { setAcknowledged(false); setConfirming(true); }}>Chốt điểm kỳ</Button>} />
    {change.isError && <Alert type="error" showIcon title={change.error.message} />}
    {confirming && <Modal open title={`Chốt điểm kỳ ${term}`} okText="Chốt điểm" cancelText="Hủy" confirmLoading={change.isPending}
      okButtonProps={{ danger: incomplete, disabled: incomplete && !acknowledged }} onOk={() => change.mutate(true)} onCancel={() => setConfirming(false)}>
      <Space orientation="vertical" size="middle" className="w-full">
        {checks}
        {c && incomplete
          ? <Alert type="warning" showIcon title="Kỳ chưa đủ điểm." description={`${c.pending_students} SV còn học phần chờ điểm, ${c.without_term_result} SV chưa có tổng hợp học kỳ. Sau khi chốt, số liệu hiện có được dùng như kết quả chính thức.`} />
          : <Typography.Text>Mọi sinh viên có đăng ký đã có điểm và tổng hợp học kỳ.</Typography.Text>}
        {incomplete && <Checkbox checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)}>Vẫn chốt khi chưa đủ điểm</Checkbox>}
        <Typography.Text type="secondary">Sau khi chốt, nhập điểm hoặc đăng ký làm thay đổi kỳ này sẽ bị từ chối cho tới khi mở lại kỳ. Nên chạy lại đánh giá cảnh báo học tập cho kỳ sau khi chốt.</Typography.Text>
      </Space>
    </Modal>}
  </>;
}
