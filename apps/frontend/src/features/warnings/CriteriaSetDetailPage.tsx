import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, InputNumber, Popconfirm, Space, Switch, Tag, Typography } from "antd";
import { useNavigate, useParams } from "react-router";
import { deleteCriteriaSet, levels, listCriteriaSets, listCriterionTypes, makeDefaultCriteriaSet, saveCriteriaSet, type CriteriaSet } from "./api";
import CriteriaSetModal from "./CriteriaSetModal";
import CriterionDrawer, { criteriaInput, initialRows, LevelScale, type Row } from "./CriterionDrawer";
import { criteriaSetPath } from "./CriteriaSetsPage";
import { useCan } from "../auth/session";
import DetailNav from "../../shared/ui/DetailNav";
import InfoHint from "../../shared/ui/InfoHint";

const formatTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

// CriteriaSetDetailPage shows one criteria set with each criterion's threshold and levels (SPEC 09 §7.2).
// Every change saves the whole set and applies from the next run.
export default function CriteriaSetDetailPage() {
  const id = Number(useParams().setId);
  const canWrite = useCan("warnings.criteria.write");
  const client = useQueryClient();
  const navigate = useNavigate();
  const [info, setInfo] = useState<"edit" | "clone">();
  const [editing, setEditing] = useState<string>();
  const [thresholdDraft, setThresholdDraft] = useState<{ setId: number; value: number }>();
  const types = useQuery({ queryKey: ["academic-warnings", "criteria-types"], queryFn: listCriterionTypes });
  const sets = useQuery({ queryKey: ["academic-warnings", "criteria-sets"], queryFn: listCriteriaSets });
  const set = sets.data?.find((item) => item.id === id);
  const rows = types.data && set ? initialRows(types.data, set) : [];
  const conductThreshold = set ? thresholdDraft?.setId === set.id ? thresholdDraft.value : set.conduct_score_threshold ?? 65 : 65;
  const refresh = () => client.invalidateQueries({ queryKey: ["academic-warnings", "criteria-sets"] });
  const saveRows = (current: CriteriaSet, next: Row[]) =>
    saveCriteriaSet(current.id, { code: current.code, name: current.name, description: current.description, conduct_score_threshold: current.conduct_score_threshold ?? 65, criteria: criteriaInput(next) }).then(refresh);
  const saveThreshold = useMutation({
    mutationFn: (threshold: number) => saveCriteriaSet(set!.id, { code: set!.code, name: set!.name, description: set!.description, conduct_score_threshold: threshold, criteria: criteriaInput(rows) }),
    onSuccess: async () => { setThresholdDraft(undefined); await refresh(); },
  });
  const toggle = useMutation({
    mutationFn: ({ type, enabled }: { type: string; enabled: boolean }) =>
      saveRows(set!, rows.map((row) => row.criterion_type === type ? { ...row, is_enabled: enabled } : row)),
  });
  const makeDefault = useMutation({ mutationFn: makeDefaultCriteriaSet, onSuccess: refresh });
  const remove = useMutation({ mutationFn: deleteCriteriaSet, onSuccess: async () => { await refresh(); void navigate("/bo-tieu-chi-canh-bao"); } });
  const actionError = toggle.error ?? saveThreshold.error ?? makeDefault.error ?? remove.error;
  const editingRow = rows.find((row) => row.criterion_type === editing);

  return (
    <div className="admin-page catalog-page">
      <h1 className="admin-visually-hidden">{set ? `Bộ tiêu chí ${set.code}` : "Bộ tiêu chí cảnh báo"}</h1>
      <Space orientation="vertical" size="large" className="catalog-page-content">
        <DetailNav back={{ to: "/bo-tieu-chi-canh-bao", label: "Danh sách bộ tiêu chí" }} />
        {(types.isError || sets.isError) && <Alert type="error" showIcon title="Không tải được bộ tiêu chí." action={<Button onClick={() => void sets.refetch()}>Thử lại</Button>} />}
        {sets.isSuccess && !set && <Alert type="warning" showIcon title="Không tìm thấy bộ tiêu chí." />}
        {(sets.isPending || types.isPending) && <Card loading />}
        {set && types.data && <>
          <Card className="catalog-card"
            title={<Space wrap><span>{set.code}</span>{set.is_default && <Tag color="green">Mặc định</Tag>}</Space>}
            extra={canWrite && (
              <Space wrap>
                <Button size="small" onClick={() => setInfo("edit")}>Sửa thông tin</Button>
                <Button size="small" onClick={() => setInfo("clone")}>Nhân bản</Button>
                {!set.is_default && <Button size="small" loading={makeDefault.isPending} onClick={() => makeDefault.mutate(set.id)}>Đặt mặc định</Button>}
                {!set.is_default && (
                  <Popconfirm title="Xóa bộ tiêu chí này?" description="Không xóa được bộ đã dùng cho đợt đánh giá." okText="Xóa" cancelText="Hủy" onConfirm={() => remove.mutate(set.id)}>
                    <Button size="small" danger loading={remove.isPending}>Xóa</Button>
                  </Popconfirm>
                )}
              </Space>
            )}>
            <Space orientation="vertical" size={4}>
              <Typography.Text strong>{set.name}</Typography.Text>
              {set.description && <Typography.Text type="secondary">{set.description}</Typography.Text>}
              <Typography.Text type="secondary">Cập nhật {formatTime(set.updated_at)}</Typography.Text>
            </Space>
          </Card>
          {canWrite && <Alert type="info" showIcon title="Sau khi lưu, thay đổi áp dụng từ lần chạy đánh giá sau; kết quả đã lưu của các học kỳ giữ nguyên cho tới khi chạy lại." />}
          {actionError && <Alert type="error" showIcon closable title={actionError.message} />}
          <Card className="catalog-card" title="Điểm rèn luyện">
            <Space wrap>
              <Typography.Text>Ưu tiên rà soát khi điểm dưới</Typography.Text>
              <InputNumber aria-label="Ngưỡng điểm rèn luyện" min={0} max={100} precision={0} value={conductThreshold}
                disabled={!canWrite || saveThreshold.isPending}
                onChange={(value) => value !== null && setThresholdDraft({ setId: set.id, value })} />
              <Typography.Text>điểm</Typography.Text>
              {canWrite && <Button type="primary" loading={saveThreshold.isPending}
                disabled={conductThreshold === (set.conduct_score_threshold ?? 65)}
                onClick={() => saveThreshold.mutate(conductThreshold)}>Lưu ngưỡng</Button>}
            </Space>
            <Typography.Paragraph type="secondary" style={{ margin: "12px 0 0" }}>
              Chỉ áp dụng cho sinh viên mức Theo dõi hoặc Chú ý. Điểm rèn luyện không làm đổi mức cảnh báo.
            </Typography.Paragraph>
          </Card>
          <Card className="catalog-card" title={<>{`Tiêu chí (${rows.filter((row) => row.is_enabled).length}/${rows.length} đang bật)`} <InfoHint text={`Mỗi tiêu chí xếp sinh viên vào 5 mức; mức ${levels[4].label} là đúng điều kiện cảnh báo của quy chế. Mức của sinh viên là mức cao nhất trong các tiêu chí đang bật.`} /></>}>
            <Space orientation="vertical" size="middle" className="w-full">
              {rows.map((row) => (
                <Card key={row.criterion_type} size="small" className={row.is_enabled ? undefined : "criteria-card-disabled"}
                  title={<Space wrap>
                    <Switch aria-label={"Bật " + row.name} size="small" checked={row.is_enabled} disabled={!canWrite}
                      loading={toggle.isPending && toggle.variables?.type === row.criterion_type}
                      onChange={(enabled) => toggle.mutate({ type: row.criterion_type, enabled })} />
                    <span>{row.name}</span>
                    {!row.is_enabled && <Tag>Đang tắt</Tag>}
                  </Space>}
                  extra={canWrite && <Button size="small" aria-label={"Cấu hình " + row.name} onClick={() => setEditing(row.criterion_type)}>Cấu hình</Button>}>
                  <Space orientation="vertical" size={4} className="w-full">
                    <Typography.Text type="secondary">{row.description}</Typography.Text>
                    <LevelScale row={row} />
                  </Space>
                </Card>
              ))}
            </Space>
          </Card>
        </>}
      </Space>
      {set && info && (
        <CriteriaSetModal mode={info} initial={set} onCancel={() => setInfo(undefined)}
          onSave={async (fields) => {
            const saved = await saveCriteriaSet(info === "edit" ? set.id : undefined, { ...fields, conduct_score_threshold: set.conduct_score_threshold ?? 65, criteria: criteriaInput(rows) });
            await refresh();
            setInfo(undefined);
            if (info === "clone") void navigate(criteriaSetPath(saved.id));
          }} />
      )}
      {set && editingRow && (
        <CriterionDrawer key={editingRow.criterion_type} row={editingRow} onClose={() => setEditing(undefined)}
          onSave={async (params) => {
            await saveRows(set, rows.map((row) => row.criterion_type === editingRow.criterion_type ? { ...row, params } : row));
            setEditing(undefined);
          }} />
      )}
    </div>
  );
}
