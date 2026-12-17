import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Form, Modal, Select, Space, Spin, Table, Typography } from "antd";
import { conductCatalogOptions } from "../conduct/api";
import { createConductRun, previewConductRun, type Run, type RunScope } from "./api";
import { conductKind, isConductTerm } from "./kind";
import InfoHint from "../../shared/ui/InfoHint";

const { api, criterionNames, criterionRule, levelRanges, levels, queryKey } = conductKind;
// Conduct was judged under Quyết định 99 up to this year and under Thông tư 40 after it.
const lastYearOfOldRule = "2025-2026";
const oldRule = "QD-99-2016";
const newRule = "TT-40-2026";

export type RunTarget = { yearId?: number; termId?: number };

// The academic run dialog for conduct scores, without the copying of criteria from another term: it
// picks the term and the cohorts or classes, shows the criteria that will apply and how many of the
// students have a score, so the run waits until the scores are in.
export default function ConductRunModal({ initial, onClose, onCreated }: { initial: RunTarget; onClose: () => void; onCreated: (run: Run) => void }) {
  const [target, setTarget] = useState(initial);
  const [scope, setScope] = useState<RunScope>({ cohort_ids: [], student_class_ids: [] });
  const [setId, setSetId] = useState<number>();
  const years = useQuery({ queryKey: ["catalog", "academic-years", "academic-warnings"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "academic-warnings", target.yearId], queryFn: () => conductCatalogOptions("academic-terms", target.yearId), enabled: target.yearId !== undefined });
  const cohorts = useQuery({ queryKey: ["catalog", "cohorts", "academic-warnings"], queryFn: () => conductCatalogOptions("cohorts") });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "academic-warnings"], queryFn: () => conductCatalogOptions("student-classes") });
  const sets = useQuery({ queryKey: [queryKey, "criteria-sets"], queryFn: api.listCriteriaSets });
  const preview = useQuery({
    queryKey: [queryKey, "run-preview", target.termId, scope],
    queryFn: () => previewConductRun(target.termId as number, scope),
    enabled: target.termId !== undefined,
  });
  const year = years.data?.find((item) => item.id === target.yearId);
  const term = terms.data?.find((item) => item.id === target.termId);
  // Until a set is chosen, the one of the rule in force in the term.
  const oldTerm = year === undefined ? undefined : String(year.code) <= lastYearOfOldRule;
  const preset = (oldTerm ? sets.data?.find((set) => set.code === oldRule) : undefined) ?? sets.data?.find((set) => set.is_default);
  const selected = sets.data?.find((set) => set.id === setId) ?? preset;
  const otherRule = oldTerm !== undefined && selected?.code === (oldTerm ? newRule : oldRule);
  const run = useMutation({
    mutationFn: () => createConductRun(target.termId as number, selected?.id ?? 0, scope),
    onSuccess: onCreated,
  });
  const classOptions = (classes.data ?? [])
    .filter((item) => scope.cohort_ids.length === 0 || scope.cohort_ids.includes(item.cohort_id ?? -1))
    .map((item) => ({ value: item.id, label: item.code })).sort((a, b) => a.label.localeCompare(b.label));
  const p = preview.data;
  const readiness = () => {
    if (!p) return null;
    if (p.scored_students === 0) return <Alert type="warning" showIcon title="Kỳ chưa có điểm rèn luyện. Nhập điểm ở trang Điểm rèn luyện rồi chạy lại." />;
    if (p.scored_students < p.student_count) return <Alert type="info" showIcon title={`${p.student_count - p.scored_students} sinh viên chưa có điểm kỳ này, sẽ ghi “Chưa đủ dữ liệu”.`} />;
    return <Alert type="success" showIcon title="Học kỳ đã có điểm rèn luyện cho mọi sinh viên được đánh giá." />;
  };
  return (
    <Modal open width={820} title="Chạy đánh giá cảnh báo rèn luyện" onCancel={() => !run.isPending && onClose()}
      footer={<Space><Button onClick={onClose} disabled={run.isPending}>Hủy</Button>
        <Button type="primary" loading={run.isPending} disabled={selected === undefined || !p || p.scored_students === 0} onClick={() => run.mutate()}>Chạy đánh giá</Button></Space>}>
      <Space orientation="vertical" size="middle" className="w-full">
        <Form layout="vertical" component="div" className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <Form.Item label="Năm học" required>
            <Select aria-label="Năm học đánh giá" className="w-full" placeholder="Chọn năm học" showSearch optionFilterProp="label" loading={years.isPending} value={target.yearId}
              options={(years.data ?? []).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => b.label.localeCompare(a.label))}
              onChange={(value: number) => setTarget({ yearId: value, termId: undefined })} />
          </Form.Item>
          <Form.Item label="Học kỳ" required>
            <Select aria-label="Học kỳ đánh giá" className="w-full" placeholder="Chọn học kỳ" disabled={target.yearId === undefined} loading={target.yearId !== undefined && terms.isPending} value={target.termId}
              options={(terms.data ?? []).filter((item) => item.academic_year_id === target.yearId && isConductTerm(item)).map((item) => ({ value: item.id, label: String(item.code) }))}
              onChange={(value: number) => setTarget({ ...target, termId: value })} />
          </Form.Item>
          <Form.Item label="Bộ tiêu chí" required className="sm:col-span-2">
            <Select aria-label="Bộ tiêu chí" className="w-full" loading={sets.isPending} value={selected?.id} onChange={setSetId}
              options={(sets.data ?? []).map((set) => ({ value: set.id, label: `${set.code} — ${set.name}${set.is_default ? " (mặc định)" : ""}` }))} />
          </Form.Item>
          <Form.Item label="Khóa">
            <Select aria-label="Khóa đánh giá" className="w-full" mode="multiple" allowClear placeholder="Tất cả khóa" optionFilterProp="label" loading={cohorts.isPending} value={scope.cohort_ids}
              options={(cohorts.data ?? []).map((item) => ({ value: item.id, label: item.name ? `${item.code} — ${item.name}` : item.code })).sort((a, b) => b.label.localeCompare(a.label))}
              onChange={(value: number[]) => {
                const inCohorts = (id: number) => value.length === 0 || value.includes(classes.data?.find((item) => item.id === id)?.cohort_id ?? -1);
                setScope({ cohort_ids: value, student_class_ids: scope.student_class_ids.filter(inCohorts) });
              }} />
          </Form.Item>
          <Form.Item label="Lớp">
            <Select aria-label="Lớp đánh giá" className="w-full" mode="multiple" allowClear placeholder={scope.cohort_ids.length ? "Tất cả lớp của khóa đã chọn" : "Tất cả lớp"} optionFilterProp="label" loading={classes.isPending} value={scope.student_class_ids}
              options={classOptions} onChange={(value: number[]) => setScope({ ...scope, student_class_ids: value })} />
          </Form.Item>
        </Form>
        {otherRule && <Alert type="warning" showIcon title="Bộ tiêu chí này không phải quy định áp dụng cho học kỳ đã chọn." />}
        {selected && (
          <Card size="small" title={<>{`Tiêu chí của bộ ${selected.code}`} <InfoHint text={`Mức của sinh viên là mức cao nhất trong các tiêu chí đang dùng; mức ${levels[4]!.label} là đúng xếp loại yếu của quy chế.`} /></>}>
            <Table
              rowKey="criterion_type" size="small" pagination={false}
              dataSource={[...selected.criteria].sort((a, b) => a.sort_order - b.sort_order)}
              rowClassName={(c) => c.is_enabled ? "" : "opacity-50"}
              columns={[
                { title: "Tiêu chí", dataIndex: "criterion_type", render: (value: string) => criterionNames[value] ?? value },
                { title: `${levels[4]!.label} khi`, key: "rule", render: (_, c) => c.is_enabled ? criterionRule(c) : "Không dùng trong bộ này" },
                { title: `${levels[1]!.label} / ${levels[2]!.label} / ${levels[3]!.label}`, key: "levels", render: (_, c) => c.is_enabled ? levelRanges(c).map((range) => range || "—").join(" · ") || "—" : "—" },
              ]}
            />
          </Card>
        )}
        <Card size="small" title={year && term ? `Dữ liệu đến hết học kỳ ${year.code}/${term.code}` : "Dữ liệu học kỳ"}>
          {target.termId === undefined ? <Typography.Text type="secondary">Chọn năm học và học kỳ để xem dữ liệu sẽ được đánh giá.</Typography.Text> : (
            <Spin spinning={preview.isFetching}>
              <Space orientation="vertical" size="small" className="w-full">
                {p && <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={[
                  { key: "students", label: "Sinh viên sẽ được đánh giá", children: p.student_count },
                  { key: "scored", label: "Đã có điểm rèn luyện", children: p.scored_students },
                  { key: "excluded", label: "Không xét (nghỉ, thôi học)", children: p.excluded_students },
                ]} />}
                {readiness()}
                {preview.isError && <Alert type="error" showIcon title={preview.error.message} />}
              </Space>
            </Spin>
          )}
        </Card>
        <Typography.Text type="secondary">Chạy lại sẽ cập nhật kết quả cũ và giữ trạng thái xem xét. <InfoHint text="Hệ thống chỉ dùng dữ liệu đến hết học kỳ đã chọn. Kết quả lưu theo từng sinh viên của học kỳ: chạy lại sẽ cập nhật kết quả của sinh viên trong phạm vi và giữ trạng thái xem xét. Mỗi lần chạy được ghi lại cùng cấu hình bộ tiêu chí lúc chạy." /></Typography.Text>
        {(sets.isError || years.isError || cohorts.isError || classes.isError) && <Alert type="error" showIcon title="Không tải được bộ tiêu chí hoặc danh mục năm học, khóa, lớp." />}
        {run.isError && <Alert type="error" showIcon title={run.error.message} />}
      </Space>
    </Modal>
  );
}
