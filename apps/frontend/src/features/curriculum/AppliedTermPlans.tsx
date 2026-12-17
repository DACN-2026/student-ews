import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import {
  Alert,
  Button,
  Form,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  commitPlanClone,
  previewPlanClone,
  type PlanImportResult,
  type Version,
} from "./api";
import { errorMessage, StatusTag } from "./CurriculumTables";
import { planDetailPath, planCodeLabel } from "./frameworkNavigation";
import { PlanBatchTable } from "./PlanImportModal";
import { centerColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

const sameScope = (a: Version, b: Version) =>
  a.major_id === b.major_id &&
  a.cohort_id === b.cohort_id &&
  (a.specialization_id ?? null) === (b.specialization_id ?? null);

/** Plans that are not archived in the scope of an applied curriculum, newest version first. */
function scopePlans(versions: Version[], curriculum: Version) {
  return versions
    .filter(
      (v) =>
        v.kind === "PLAN" && v.status !== "ARCHIVED" && sameScope(v, curriculum),
    )
    .sort((a, b) => b.version - a.version || b.id - a.id);
}

/** One plan per actual term: the published one, otherwise the newest. */
function termPlans(plans: Version[]) {
  const byTerm = new Map<number, Version>();
  for (const plan of plans) {
    const term = plan.academic_term_id;
    if (term == null) continue;
    const current = byTerm.get(term);
    if (!current || (plan.status === "PUBLISHED" && current.status !== "PUBLISHED"))
      byTerm.set(term, plan);
  }
  return [...byTerm.values()].sort(
    (a, b) => (a.document.semester ?? 0) - (b.document.semester ?? 0),
  );
}

type Row = { key: string; semester: number; plan?: Version };

/** The term plans of one applied curriculum (SPEC 19): each curriculum has its own plans. */
export default function AppliedTermPlans({
  curriculum,
  versions,
  canWrite,
}: {
  curriculum: Version;
  versions: Version[];
  canWrite: boolean;
}) {
  const [cloning, setCloning] = useState(false);
  const plans = scopePlans(versions, curriculum);
  const rows: Row[] = [];
  for (let semester = 1; semester <= curriculum.document.semester_count; semester++) {
    const own = plans.filter((plan) => plan.document.semester === semester);
    if (!own.length) rows.push({ key: `missing-${semester}`, semester });
    for (const plan of own)
      rows.push({ key: String(plan.id), semester, plan });
  }
  const byID = new Map(versions.map((v) => [v.id, v]));
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <div><InfoHint text={["Đây là kế hoạch học kỳ của riêng chương trình đào tạo này.", "Đăng ký học phần, tiến độ và thống kê của sinh viên học chương trình này đều dựa vào đây."]} /></div>
      {canWrite &&
        (curriculum.status === "PUBLISHED" ? (
          <Space>
            <Button onClick={() => setCloning(true)}>
              Chép kế hoạch từ CTĐT khác
            </Button>
          </Space>
        ) : (
          <Typography.Text type="secondary">
            Chỉ chép kế hoạch vào CTĐT đã công bố.
          </Typography.Text>
        ))}
      <div className="catalog-table-scroll">
        <Table<Row>
          size="small"
          rowKey="key"
          pagination={false}
          scroll={{ x: 900 }}
          dataSource={rows}
          columns={[
            { ...centerColumn, title: "Kỳ", render: (_, row) => `Kỳ ${row.semester}`, width: 60 },
            {
              title: "Học kỳ thực tế",
              render: (_, row) =>
                row.plan
                  ? `${row.plan.document.term_code} ${row.plan.document.academic_year}`
                  : "",
            },
            {
              title: "Kế hoạch",
              render: (_, row) =>
                row.plan ? (
                  <Link to={planDetailPath(row.plan.id)}>
                    {planCodeLabel(row.plan.code)} v{row.plan.version}
                  </Link>
                ) : (
                  <Typography.Text type="warning">
                    Chưa có kế hoạch
                  </Typography.Text>
                ),
            },
            {
              ...centerColumn, title: "Trạng thái",
              render: (_, row) =>
                row.plan && <StatusTag status={row.plan.status} />,
            },
            {
              title: "CTĐT liên kết",
              render: (_, row) => {
                if (!row.plan) return null;
                const base = byID.get(row.plan.base_id ?? 0);
                return (
                  <Space size={4} wrap>
                    <span>
                      {base ? `${base.code} v${base.version}` : "Chưa chọn"}
                    </span>
                    {row.plan.base_id !== curriculum.id && (
                      <Tag color="warning">Khác phiên bản đang xem</Tag>
                    )}
                  </Space>
                );
              },
            },
            {
              ...centerColumn, title: "Cách tạo",
              render: (_, row) => {
                const source = row.plan?.document.cloned_from;
                if (!row.plan) return null;
                return source
                  ? `Chép từ ${planCodeLabel(source.code)} v${source.version}`
                  : "Nhập/tạo trực tiếp";
              },
            },
          ]}
        />
      </div>
      {cloning && (
        <PlanCloneModal
          target={curriculum}
          versions={versions}
          onClose={() => setCloning(false)}
        />
      )}
    </Space>
  );
}

/** Copies plans of another curriculum of the same major and cohort as independent drafts. */
export function PlanCloneModal({
  target,
  versions,
  onClose,
}: {
  target: Version;
  versions: Version[];
  onClose: () => void;
}) {
  const client = useQueryClient();
  const sources = versions.filter(
    (v) =>
      v.kind === "APPLIED" &&
      v.status === "PUBLISHED" &&
      v.major_id === target.major_id &&
      v.cohort_id === target.cohort_id &&
      !sameScope(v, target),
  );
  const common = sources.find((v) => v.specialization_id == null);
  const inherited = sources.find((v) => v.id === target.base_id);
  const [sourceID, setSourceID] = useState(
    (inherited ?? common ?? sources[0])?.id,
  );
  const source = sources.find((v) => v.id === sourceID);
  const candidates = source ? termPlans(scopePlans(versions, source)) : [];
  const taken = new Set(
    scopePlans(versions, target).map((plan) => plan.academic_term_id),
  );
  const [picked, setPicked] = useState<number[]>(() =>
    candidates
      .filter((plan) => !taken.has(plan.academic_term_id))
      .map((plan) => plan.id),
  );
  const [preview, setPreview] = useState<PlanImportResult>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());
  const request = () => ({ target_id: target.id, source_ids: picked });
  async function run(save: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      if (!save) {
        setPreview(await previewPlanClone(request()));
        setBusy(false);
        return;
      }
      await commitPlanClone({
        ...request(),
        preview_token: preview?.preview_token,
        idempotency_key: key.current,
      });
      await client.invalidateQueries({ queryKey: ["curriculum"] });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      width={1100}
      title={`Chép kế hoạch học kỳ vào ${target.code} v${target.version}`}
      closable={!busy}
      onCancel={() => {
        if (!busy) onClose();
      }}
      footer={
        <Space>
          <Button disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          {preview ? (
            <Button
              key="save"
              type="primary"
              loading={busy}
              onClick={() => void run(true)}
            >
              {`Lưu ${preview.plans.length} kế hoạch nháp`}
            </Button>
          ) : (
            <Button
              key="preview"
              type="primary"
              loading={busy}
              disabled={!picked.length}
              onClick={() => void run(false)}
            >
              Xem trước
            </Button>
          )}
        </Space>
      }
    >
      <Space orientation="vertical" size="middle" className="w-full">
        <Typography.Paragraph type="secondary">
          Bản chép là kế hoạch nháp độc lập của CTĐT này: giữ học kỳ thực tế,
          học phần và nghĩa vụ đăng ký; không chép xác nhận đối chiếu. Sau khi
          lưu, đối chiếu từng kế hoạch với CTĐT này rồi trình duyệt.
        </Typography.Paragraph>
        <Form layout="vertical" disabled={busy}>
          <Form.Item label="Chép từ CTĐT">
            <Select
              aria-label="Chép từ CTĐT"
              style={{ width: 360 }}
              value={sourceID}
              options={sources.map((v) => ({
                value: v.id,
                label: `${v.code} — v${v.version}`,
              }))}
              onChange={(value: number) => {
                const next = sources.find((v) => v.id === value);
                setSourceID(value);
                setPreview(undefined);
                setPicked(
                  next
                    ? termPlans(scopePlans(versions, next))
                        .filter((plan) => !taken.has(plan.academic_term_id))
                        .map((plan) => plan.id)
                    : [],
                );
              }}
            />
          </Form.Item>
        </Form>
        {error && <Alert type="error" showIcon title={error} />}
        {preview ? (
          <PlanBatchTable plans={preview.plans} />
        ) : (
          <div className="catalog-table-scroll">
            <Table<Version>
              size="small"
              rowKey="id"
              pagination={false}
              scroll={{ x: 700 }}
              dataSource={candidates}
              locale={{ emptyText: "CTĐT đã chọn chưa có kế hoạch học kỳ." }}
              rowSelection={{
                selectedRowKeys: picked,
                onChange: (keys) => setPicked(keys.map(Number)),
                getCheckboxProps: (plan) => ({
                  disabled: taken.has(plan.academic_term_id),
                  name: plan.code,
                }),
              }}
              columns={[
                {
                  ...centerColumn, title: "Kỳ",
                  render: (_, plan) => `Kỳ ${plan.document.semester}`,
                  width: 60,
                },
                {
                  title: "Học kỳ thực tế",
                  render: (_, plan) =>
                    `${plan.document.term_code} ${plan.document.academic_year}`,
                },
                {
                  title: "Kế hoạch được chép",
                  render: (_, plan) => `${planCodeLabel(plan.code)} v${plan.version}`,
                },
                {
                  ...centerColumn, title: "Trạng thái",
                  render: (_, plan) => <StatusTag status={plan.status} />,
                },
                {
                  title: "CTĐT này",
                  render: (_, plan) =>
                    taken.has(plan.academic_term_id) ? "Đã có kế hoạch" : "",
                },
              ]}
            />
          </div>
        )}
      </Space>
    </Modal>
  );
}
