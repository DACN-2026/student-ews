import { useState } from "react";
import { Alert, Card, Segmented, Space, Tooltip, Typography } from "antd";
import { Link } from "react-router";
import { useCan } from "../auth/session";
import { CohortComparisonChart, cohortMetrics } from "../progress/CohortComparison";
import BarList from "./BarList";
import type { Drill, DrillTerm } from "./DrillDrawer";
import type { DashboardFramework } from "./api";

// Credit bands of 30 (0–<30 … ≥ 120 of 150), one distinct hue per band (pink → yellow → aqua → blue →
// green) so the faculty board tells bands apart by hue, not by shade; no orange/red, which the dashboard
// keeps for warnings. Validated with the dataviz palette script (light surface, all pairs pass).
const bandColors = ["#e87ba4", "#eda100", "#1baf7a", "#2a78d6", "#008300"];
// Share of students who completed a block: sequential steps of the same blue, white text on the two
// darkest steps.
const heatSteps = ["#cde2fb", "#9ec5f4", "#6da7ec", "#256abf", "#184f95"];
const heatStep = (ratio: number) => Math.min(heatSteps.length - 1, Math.floor(ratio * heatSteps.length));
const number = (value: number, digits = 1) => (Math.round(value * 10 ** digits) / 10 ** digits).toLocaleString("vi-VN");
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
// Mean over the students of the rows that have the figure.
function mean<T extends { students: number }>(rows: T[], value: (row: T) => number | null) {
  const known = rows.filter((row) => value(row) !== null);
  return known.length ? sum(known.map((row) => value(row)! * row.students)) / sum(known.map((row) => row.students)) : null;
}

type Term = { academic_year_id: number; academic_term_id: number };
type Props = {
  data: DashboardFramework;
  programCode?: string;
  open: (term: Term, extra: Record<string, string | number>) => void;
  // The students behind a number, listed beside the dashboard.
  drill: (next: Drill) => void;
};

// FrameworkProgress is the framework completion block of the faculty dashboard (SPEC 14 §10): the
// stored SPEC 11 results of the framework term, one bar and one row a cohort, never judged against a
// plan. A cohort whose students are partly compared with the common part only is still one group.
export default function FrameworkProgress({ data, programCode, open, drill }: Props) {
  const canRun = useCan("curriculum_progress.run");
  const [metric, setMetric] = useState("counted");
  const [blockMetric, setBlockMetric] = useState("progress");
  const term = data.framework_term;
  if (!term) {
    return <Alert type="info" showIcon title="Chưa có học kỳ nào đã chạy kiểm tra hoàn thành khung CTĐT."
      description={canRun ? <Link to="/doi-chieu-tien-do">Chạy kiểm tra trên một học kỳ đã chốt điểm</Link> : undefined} />;
  }
  const c = data.coverage;
  const at: DrillTerm = { year: term.academic_year_id, id: term.academic_term_id, name: `${term.term_code} ${term.year_study}` };
  // Distinct common-part requirements of the compared cohorts, usually a single value.
  const commonCredits = [...new Set(data.comparison.rows.map((row) => row.common_required_credits).filter((value) => value > 0))]
    .sort((a, b) => a - b).map((value) => number(value)).join(" hoặc ");
  const cohorts = [...new Set(data.cohorts.map((row) => row.cohort_code))].map((code) => {
    const parts = data.cohorts.filter((row) => row.cohort_code === code);
    return {
      code, id: parts[0]!.cohort_id, students: sum(parts.map((row) => row.students)), ratio: mean(parts, (row) => row.average_ratio),
      // Worth naming only where the rest of the cohort has a specialization.
      unspecialized: parts.length > 1 ? parts.find((row) => row.scope === "COMMON")?.students ?? 0 : 0,
      bands: Object.fromEntries(data.bands.map((band) => [band.key, sum(parts.map((row) => row.bands[band.key] ?? 0))])),
    };
  });
  const highlight = programCode ? cohorts.map((row) => row.code) : [];
  // A block of the specializations counts only the students it is part of the comparison for.
  const cell = (cohort: string, block: string) => {
    const parts = data.heatmap.filter((item) => item.cohort_code === cohort && item.block_code === block);
    return parts.length === 0 ? undefined : {
      students: sum(parts.map((item) => item.students)), completed: sum(parts.map((item) => item.completed)),
      average_counted_credits: mean(parts, (item) => item.average_counted_credits)!, average_progress: mean(parts, (item) => item.average_progress),
    };
  };
  return <Space orientation="vertical" size="middle" className="w-full">
    <Typography.Text>
      Kết quả kiểm tra {term.term_code} {term.year_study} · {c.evaluated}/{c.active} SV hiện còn học đã đối chiếu được
      {data.framework_code && ` · khung ${data.framework_code}${data.graduation_credits ? ` (${data.graduation_credits} TC)` : ""}`}
      {c.not_run > 0 && <> · <Typography.Text type="warning">{c.not_run} SV chưa kiểm tra</Typography.Text>{canRun && <> (<Link to="/doi-chieu-tien-do">chạy kiểm tra</Link>)</>}</>}
      {c.no_data + c.undetermined > 0 && ` · ${c.no_data} chưa có dữ liệu, ${c.undetermined} chưa xác định CTĐT`}
      {c.data_issue_students > 0 && ` · ${c.data_issue_students} SV có vấn đề dữ liệu`}
      {" · "}<Typography.Link aria-label="Xem chi tiết báo cáo theo khung CTĐT" onClick={() => open(term, { tab: "framework" })}>Xem chi tiết</Typography.Link>
    </Typography.Text>
    {data.academic_term_id !== term.academic_term_id && <Typography.Text type="secondary">Theo kết quả kiểm tra {term.term_code} {term.year_study} — kỳ gần nhất đã chốt điểm và đã chạy kiểm tra.</Typography.Text>}
    <div className="report-grid">
      <Card size="small" title="Mức hoàn thành khung theo khóa">
        {cohorts.length === 0 ? <div className="dashboard-empty dashboard-empty-short">Chưa có dữ liệu</div> : <>
          <ul className="framework-stacks" aria-label="Sinh viên theo TC tính vào khung, mỗi khóa một thanh">
            {cohorts.map((row) => <li key={row.code}>
              <div className="framework-stack-head">
                <span>{row.code}</span>
                <span className="framework-stack-value">{row.ratio !== null ? `${number(row.ratio * 100)}% khung` : "—"} · {row.students} SV
                  {row.unspecialized > 0 && <> · <Typography.Link aria-label={`${row.code}: ${row.unspecialized} SV chưa có chuyên ngành, mở danh sách`}
                    onClick={() => drill({ kind: "framework", term: at, title: `${row.code} · chưa có chuyên ngành`, parts: [{ metric: "scope:COMMON", label: "Chưa có chuyên ngành" }], cohort: row.id, total: [row.students, "của nhóm"] })}>{row.unspecialized} chưa có chuyên ngành</Typography.Link></>}
                </span>
              </div>
              <div className="framework-stack">
                {data.bands.map((band, i) => {
                  const count = row.bands[band.key] ?? 0;
                  return count > 0 && <Tooltip key={band.key} title={`${band.label}: ${count} SV (${number((count / row.students) * 100)}%)`}>
                    <button type="button" className="framework-stack-part" style={{ flexGrow: count, background: bandColors[i] }}
                      aria-label={`${row.code}, ${band.label}: ${count} SV, mở danh sách`}
                      onClick={() => drill({ kind: "framework", term: at, title: `${row.code} · ${band.label}`, parts: [{ metric: band.metric, label: band.label }], total: [row.students, "của nhóm"], cohort: row.id })} />
                  </Tooltip>;
                })}
              </div>
            </li>)}
          </ul>
          <ul className="framework-legend">
            {data.bands.map((band, i) => <li key={band.key}><span className="framework-swatch" style={{ background: bandColors[i] }} />{band.label}</li>)}
          </ul>
          <Typography.Text type="secondary" className="block">TC tính vào khung trên {data.graduation_credits ?? 150} TC tốt nghiệp.</Typography.Text>
        </>}
      </Card>
      <Card size="small" title="So sánh khóa tại cùng kỳ thứ N" extra={<Link to="/doi-chieu-tien-do?view=so-sanh">Xem chi tiết</Link>}>
        {data.comparison.rows.length === 0 ? <div className="dashboard-empty dashboard-empty-short">Chưa có kết quả xác định được kỳ thứ N</div> : <Space orientation="vertical" size="small" className="w-full">
          <Segmented size="small" className="framework-segmented" aria-label="Chỉ số so sánh khóa" value={metric} onChange={(value) => setMetric(value as string)}
            options={["counted", "common"].map((value) => ({ value, label: cohortMetrics[value].label }))} />
          <CohortComparisonChart rows={data.comparison.rows} metric={metric} highlight={highlight} onSelect={(cohort, semester) => drill({ kind: "cohort", cohort, semester })} />
          <Typography.Text type="secondary">{metric === "common" && commonCredits && `Phần chung của khung gồm ${commonCredits} TC; % là TC phần chung đã tích lũy trung bình trên ${commonCredits} TC. `}Mỗi SV còn học đọc ở học kỳ sớm nhất đạt kỳ thứ N; không theo bộ lọc học kỳ và lớp.{highlight.length > 0 && " Khóa của CTĐT đã chọn được tô màu."}</Typography.Text>
        </Space>}
      </Card>
    </div>
    <Card size="small" title="Mức hoàn thành từng khối kiến thức">
      {cohorts.length === 0 ? <div className="dashboard-empty dashboard-empty-short">Chưa có dữ liệu</div> : <Space orientation="vertical" size="small" className="w-full">
        <Segmented size="small" className="framework-segmented" aria-label="Chỉ số khối kiến thức" value={blockMetric} onChange={(value) => setBlockMetric(value as string)}
          options={[{ value: "progress", label: "Tiến độ TB" }, { value: "completed", label: "% SV hoàn thành" }]} />
        <div className="catalog-table-scroll">
          <table className="framework-heatmap">
            <thead><tr><th scope="col">Khóa</th>{data.blocks.map((block) => <th key={block.code} scope="col" title={block.name}>{block.code}</th>)}</tr></thead>
            <tbody>{cohorts.map((row) => <tr key={row.code}>
              <th scope="row">{row.code}</th>
              {data.blocks.map((block) => {
                const item = cell(row.code, block.code);
                if (!item) return <td key={block.code} className="framework-heat-none" title={`${block.code} không thuộc phần đối chiếu`}>—</td>;
                const completedRatio = item.students ? item.completed / item.students : 0;
                const ratio = blockMetric === "progress" ? item.average_progress : completedRatio;
                const step = ratio === null ? null : heatStep(ratio);
                const progress = item.average_progress !== null ? ` · tiến độ TB ${number(item.average_progress * 100, 0)}%` : "";
                const label = `Khối ${block.code} — ${block.name} · ${row.code} · ${item.completed}/${item.students} SV hoàn thành${progress} · TC TB ${number(item.average_counted_credits)}/${block.required_credits ?? "—"}`;
                return <td key={block.code} className={step === null ? "framework-heat-none" : undefined} style={step === null ? undefined : { background: heatSteps[step], color: step >= 3 ? "#fff" : "#172033" }}>
                  <button type="button" className="framework-heat-button" title={label} aria-label={`${label}; mở danh sách`}
                    onClick={() => drill({ kind: "framework", term: at, title: `Khối ${block.code} — ${block.name} · ${row.code}`,
                      parts: [{ metric: `block:${block.code}:INCOMPLETE`, label: "Chưa hoàn thành" }, { metric: `block:${block.code}:COMPLETED`, label: "Hoàn thành" }],
                      note: `${item.completed}/${item.students} SV hoàn thành${progress} · TC trung bình ${number(item.average_counted_credits)}/${block.required_credits ?? "—"}`,
                      cohort: row.id })}>
                    {ratio === null ? "—" : `${Math.round(ratio * 100)}%`}
                  </button>
                </td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>
        <ul className="framework-legend">
          {heatSteps.map((color, i) => <li key={color}><span className="framework-swatch" style={{ background: color }} />{i * 20}–{i === heatSteps.length - 1 ? 100 : (i + 1) * 20}%</li>)}
          <li><span className="framework-swatch framework-heat-none" />— không thuộc phần đối chiếu</li>
        </ul>
        <Typography.Text type="secondary" className="block">{blockMetric === "progress"
          ? "Tiến độ TB: TC tính vào khối trên TC yêu cầu, mỗi SV tối đa 100%, lấy trung bình; chưa xét học phần bắt buộc nên khối có thể gần 100% mà SV chưa hoàn thành. "
          : "% SV hoàn thành: SV đủ TC của khối và không còn học phần bắt buộc, nhóm tự chọn nào chưa đạt. "}
          Khối chưa tới kỳ học của khóa có giá trị thấp là bình thường; so sánh theo cột giữa các khóa đã học qua khối. Bấm ô để xem SV đã và chưa hoàn thành khối.</Typography.Text>
      </Space>}
    </Card>
    <Card size="small" title="Học phần bắt buộc nhiều sinh viên chưa đạt">
      <BarList title="Học phần bắt buộc nhiều sinh viên chưa đạt" total={data.top_not_passed.length ? c.evaluated : 0} empty="Không có học phần bắt buộc nào có SV chưa đạt" rows={data.top_not_passed.map((course) => ({
        key: course.course_code,
        label: `${course.course_code} — ${course.course_name}${course.semester ? ` · kỳ ${course.semester}` : ""}${course.not_taken ? ` · ${course.not_taken} chưa học` : ""}`,
        value: course.not_passed,
        onClick: () => drill({ kind: "framework", term: at, title: `Chưa đạt ${course.course_code} — ${course.course_name}`, parts: [{ metric: `requirement:${course.course_code}:NOT_PASSED`, label: "Chưa đạt" }], total: [c.evaluated, "đối chiếu được"] }),
      }))} />
      <Typography.Text type="secondary" className="report-card-footer block">Số SV đã học nhưng chưa đạt (chưa đạt lại), tỷ lệ trên {c.evaluated} SV đối chiếu được. "Chưa học" chỉ để biết, có thể do chưa tới kỳ.</Typography.Text>
    </Card>
  </Space>;
}
