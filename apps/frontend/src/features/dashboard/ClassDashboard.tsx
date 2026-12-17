import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Select, Space, Tag, Tooltip, Typography } from "antd";
import { useNavigate, useSearchParams } from "react-router";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { myAssignments } from "../access/api";
import { conductCatalogOptions } from "../conduct/api";
import type { StatisticsBucket } from "../reports/api";
import ExportButton from "../reports/ExportButton";
import { classDashboard, rate } from "./api";
import CriteriaLevelChart from "./CriteriaLevelChart";
import { GpaDonut, RegistrationProgress, Tile, WarningDonut, bucketOf } from "./DashboardBlocks";
import DrillDrawer, { bandDrill, drillTerm, evaluatedCount, levelDrill, useDrill, warnedDrill, warningDrill, type Drill } from "./DrillDrawer";
import TrendChart from "./TrendChart";
import WarningLevelChart from "./WarningLevelChart";
import InfoHint from "../../shared/ui/InfoHint";
import { usePeriods } from "../catalog/usePeriods";

const percent = (part: number, whole: number) => { const value = rate(part, whole); return value === null ? "—" : `${value.toLocaleString("vi-VN")}%`; };
const termName = (term: { term_code: string; year_study: string }) => `${term.term_code} ${term.year_study}`;
const coverage = (count: number, total: number, what: string) => total > 0 ? `${count}/${total} SV ${what}` : `0 SV ${what}`;

// The advisor's home page: one assigned class at a term, its figures by priority group, overview and
// trends (SPEC 15 v2.0). Results come from the result term and warnings from the warning term, as on
// the faculty dashboard; year, term and class live in the URL.
export default function ClassDashboard() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [drill, setDrill] = useDrill();
  const yearParam = params.get("year");
  const current = useQuery({ queryKey: ["course-registrations", "current-term"], queryFn: getCurrentAcademicTerm, enabled: yearParam === null });
  const usesCurrent = yearParam === null && typeof current.data?.academic_year_id === "number";
  const yearId = usesCurrent ? current.data?.academic_year_id as number : yearParam ? Number(yearParam) : undefined;
  const termId = usesCurrent ? current.data?.id : params.get("term") ? Number(params.get("term")) : undefined;
  const assignments = useQuery({ queryKey: ["auth", "me", "assignments"], queryFn: myAssignments });
  // An assignment covers the class in every year; the classes assigned in the viewed year come first.
  const classes = [...(assignments.data ?? [])]
    .sort((a, b) => Number(b.academic_year_id === yearId) - Number(a.academic_year_id === yearId) || a.class_code.localeCompare(b.class_code))
    .filter((item, index, all) => all.findIndex((other) => other.student_class_id === item.student_class_id) === index);
  const classParam = params.get("class") ? Number(params.get("class")) : undefined;
  const classId = classes.some((item) => item.student_class_id === classParam) ? classParam : classes[0]?.student_class_id;
  const years = useQuery({ queryKey: ["catalog", "academic-years", "course-registrations"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "course-registrations", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const periods = usePeriods(years.data);
  const query = new URLSearchParams({ student_class_id: String(classId), academic_term_id: String(termId) });
  const dashboard = useQuery({ queryKey: ["dashboard", "class", query.toString()], queryFn: () => classDashboard(query), enabled: classId !== undefined && termId !== undefined });
  const update = (changes: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params);
    if (yearId !== undefined) next.set("year", String(yearId));
    if (termId !== undefined) next.set("term", String(termId));
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key); else next.set(key, String(value));
    }
    setParams(next, { replace: true });
  };
  const data = dashboard.data;
  const snap = data?.snapshot;
  const classCode = classes.find((item) => item.student_class_id === classId)?.class_code ?? "";
  // A list at the term a count was taken in: the snapshot, result or warning term.
  const go = (path: string, term: { academic_year_id: number; academic_term_id: number }, extra: Record<string, string | number> = {}) => {
    const next = new URLSearchParams({ year: String(term.academic_year_id), term: String(term.academic_term_id), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) });
    void navigate(path + "?" + next);
  };
  const resultTerm = data?.result_term ?? null;
  const results = data?.results ?? null;
  const warningTerm = data?.warning_term ?? null;
  const warnings = data?.warnings ?? null;
  const viewed = snap && yearId !== undefined ? { academic_year_id: yearId, academic_term_id: snap.academic_term_id } : undefined;
  // Numbers open the students behind them beside the page.
  const openResult = (bucket: StatisticsBucket) => resultTerm && results && setDrill(bandDrill(drillTerm(resultTerm), results, bucket));
  const openWarning = (bucket: StatisticsBucket) => warningTerm && setDrill(warningDrill(drillTerm(warningTerm), bucket, evaluatedCount(warnings?.warning.levels ?? [])));
  const registrationDrill = (title: string, filter: Pick<Extract<Drill, { kind: "registration" }>, "statuses" | "reason">, total: [number, string]) =>
    snap && viewed && setDrill({ kind: "registration", term: drillTerm({ ...viewed, term_code: snap.term_code, year_study: snap.year_study }), title, total, ...filter });
  const planned = (...statuses: string[]) => statuses.reduce((sum, key) => sum + (data?.plan.counts[key] ?? 0), 0);
  const students = data?.students ?? [];
  const count = (tier: string) => students.filter((st) => st.tier === tier).length;
  const attention = students.filter((st) => st.tier !== "");
  const levels = warnings?.warning.levels ?? [];
  const levelCount = (key: string) => bucketOf(levels, key)?.students ?? 0;
  const flagged = levelCount("3") + levelCount("4");
  const pending = bucketOf(warnings?.warning.reviews ?? [], "PENDING")?.students ?? 0;
  const early = warnings?.warning.run?.scores_finalized === false;
  const borrowed = snap && resultTerm && resultTerm.academic_term_id !== snap.academic_term_id;
  // Active students who enrolled after the result term have no result there.
  const newcomers = snap && results ? snap.enrollment.active.students - results.enrollment.active.students : 0;

  return <Space orientation="vertical" size="large" className="catalog-page-content">
    <Card className="catalog-card" title="Lớp phụ trách">
      <Space orientation="vertical" size="middle" className="w-full">
        <div className="catalog-filters">
          <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Chọn" showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
            options={periods.years(yearId).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => b.label.localeCompare(a.label))}
            onChange={(value) => update({ year: value, term: periods.firstTerm(value)?.id, class: undefined })} />
          <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Chọn" disabled={yearId === undefined} loading={yearId !== undefined && terms.isPending} value={termId}
            options={periods.terms(terms.data, yearId, termId).map((item) => ({ value: item.id, label: String(item.code) }))}
            onChange={(value) => update({ term: value })} />
          <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Chọn" value={classId} disabled={classes.length === 0}
            options={classes.map((item) => ({ value: item.student_class_id, label: item.class_code }))} onChange={(value) => update({ class: value })} />
        </div>
        {assignments.isError && <Alert type="error" showIcon title={assignments.error.message} />}
        {assignments.isSuccess && classes.length === 0 && <Alert type="info" showIcon title="Chưa được phân công lớp. Liên hệ Quản trị hệ thống để được phân công." />}
        {current.isSuccess && termId === undefined && <Alert type="info" showIcon title="Chọn năm học và học kỳ." />}
        {dashboard.isError && <Alert type="error" showIcon title={dashboard.error.message} action={<Button onClick={() => void dashboard.refetch()}>Thử lại</Button>} />}
        {dashboard.isFetching && !data && <Typography.Text>Đang tổng hợp số liệu của lớp…</Typography.Text>}
        {snap && <Descriptions size="small" column={{ xs: 1, md: 4 }} items={[
          { key: "term", label: "Học kỳ", children: <span className="whitespace-nowrap">{snap.term_code} · {snap.year_study}</span> },
          { key: "class", label: "Lớp", children: classCode },
          { key: "results", label: "Kết quả học tập theo", children: !resultTerm ? "Chưa có kỳ chốt điểm" : !borrowed ? termName(resultTerm) : <Space size={4} wrap>
            {termName(resultTerm)}
            <Tooltip title={`Học kỳ ${termName(snap)} chưa chốt điểm nên học lực và rèn luyện lấy theo học kỳ chính đã chốt gần nhất. Đăng ký và tiến độ vẫn tính theo học kỳ đang xem.`}><Tag color="blue">Kỳ chốt gần nhất</Tag></Tooltip>
            {newcomers > 0 && <Typography.Text type="secondary">{newcomers} SV mới nhập học chưa có kết quả</Typography.Text>}
          </Space> },
          { key: "warnings", label: "Cảnh báo theo", children: !warningTerm ? "Kỳ này chưa được đánh giá" : <Space size={4} wrap>
            {`Đợt đánh giá ${termName(warningTerm)}`}
            {early && <Tooltip title="Đánh giá chạy khi học kỳ chưa chốt điểm: tiêu chí về điểm được chép từ kỳ đã chốt, hoặc chưa được đánh giá."><Tag color="gold">Đầu kỳ</Tag></Tooltip>}
          </Space> },
        ]} />}
        {data && <ExportButton path="/reports/statistics/export" params={new URLSearchParams({ academic_term_id: String(termId), student_class_id: String(classId) })} label="Xuất báo cáo lớp" />}
      </Space>
    </Card>

    {data && snap && viewed && <>
      <div className="framework-summary dashboard-tiles dashboard-tiles-3">
        <Tile title="Sinh viên hiện còn học" value={snap.enrollment.active.students} primary caption={`Sĩ số ${snap.enrollment.total.students}`} onClick={() => setDrill({ kind: "students", term: drillTerm({ ...viewed, term_code: snap.term_code, year_study: snap.year_study }),
            title: "Sinh viên hiện còn học", parts: [{ metric: snap.enrollment.active.metric, label: snap.enrollment.active.label }], total: [snap.enrollment.total.students, "của lớp"] })} />
        <Tile title="Cần quan tâm" value={attention.length}
          caption={`${percent(attention.length, students.length)} SV hiện còn học · ${count("URGENT")} cần xử lý ngay · ${count("REMIND")} cần nhắc nhở · ${count("WATCH")} theo dõi`} />
        <Tile title="Đăng ký thiếu theo kế hoạch" value={data.plan.short} caption={data.plan.checked > 0 ? `Trên ${data.plan.checked} SV đã có dữ liệu đăng ký · ${termName(snap)}` : "Chưa có dữ liệu đăng ký của kỳ"}
          onClick={() => registrationDrill("Đăng ký thiếu theo kế hoạch", { statuses: ["NOT_REGISTERED", "NEEDS_ATTENTION"] }, [data.plan.checked, "đã có dữ liệu đăng ký"])} />
        <Tile title="SV cảnh báo (từ mức Nguy cơ)" value={warningTerm ? flagged : "Chưa có dữ liệu"}
          caption={warningTerm ? `${pending} chờ xem xét · ${levelCount("4")} mức Vi phạm · đợt ${termName(warningTerm)}${early ? " (đầu kỳ)" : ""}` : "Kỳ này chưa được đánh giá cảnh báo"}
          onClick={warningTerm ? () => setDrill(warnedDrill(drillTerm(warningTerm), levels, `/canh-bao-hoc-tap?${new URLSearchParams({ year: String(warningTerm.academic_year_id), term: String(warningTerm.academic_term_id), class: classCode, review: "PENDING" })}`)) : undefined} />
        <Tile title="GPA trung bình (hệ 4)" value={results?.academic.average_term_gpa_4 ?? "Chưa có dữ liệu"} onClick={results && resultTerm ? () => setDrill({ kind: "average", term: drillTerm(resultTerm), field: "gpa" }) : undefined}
          caption={results && resultTerm ? `GPA học kỳ ${termName(resultTerm)} · TB tích lũy ${results.academic.average_cumulative_gpa_4 ?? "—"} · ${coverage(results.academic.with_result, results.enrollment.active.students, "có kết quả")}` : "Chưa có kỳ chốt điểm"} />
        <Tile title="Điểm rèn luyện trung bình" value={results?.conduct.average_score ?? "Chưa có dữ liệu"} onClick={results && resultTerm ? () => setDrill({ kind: "average", term: drillTerm(resultTerm), field: "conduct" }) : undefined}
          caption={results && resultTerm ? `${termName(resultTerm)} · ${coverage(results.conduct.with_score, results.enrollment.active.students, "có điểm")}` : "Chưa có kỳ chốt điểm"} />
      </div>

      <Card className="catalog-card" title={<>{`Phân bố học lực${resultTerm ? ` · ${termName(resultTerm)}` : ""}`} <InfoHint text={["Chỉ tính sinh viên còn đang học và đã có điểm trung bình (GPA).", "Học lực xếp theo GPA thang 4, nên có thể khác xếp loại của trường trong kết quả học kỳ."]} /></>}>
        {!results ? <Typography.Text type="secondary">Chưa có học kỳ nào chốt điểm.</Typography.Text> : <div className="report-grid">
          <GpaDonut title="Theo GPA học kỳ" buckets={results.academic.term_gpa_bands} onSelect={openResult} />
          <GpaDonut title="Theo GPA tích lũy" buckets={results.academic.cumulative_gpa_bands} onSelect={openResult} />
        </div>}
      </Card>

      <Card className="catalog-card" title={`Tiến độ đăng ký học phần · ${termName(snap)}`}
        extra={<Button size="small" type="link" onClick={() => go("/tien-do-dang-ky", viewed, { class: classId! })}>Mở danh sách</Button>}>
        <RegistrationProgress plan={data.plan} reasons={data.reasons}
          onSelect={(status, label) => registrationDrill(`${label} · đăng ký học phần`, { statuses: [status] }, [Object.values(data.plan.counts).reduce((sum, n) => sum + n, 0) - planned("INACTIVE"), "hiện còn học"])}
          onReason={(reason, label) => registrationDrill(label, { reason }, [planned("ON_TRACK", "NEEDS_ATTENTION", "UNDETERMINED"), "đã đăng ký"])} />
      </Card>

      <Card className="catalog-card" title={<>{`Xu hướng của lớp · ${data.trends.length} học kỳ`} <InfoHint text={["Chỉ tính sinh viên của lớp còn đang học.", "Chọn một học kỳ để xem số trung bình được tính từ những sinh viên nào."]} /></>}>
        <div className="report-grid">
          <Card size="small" title="GPA trung bình (hệ 4)">
            <TrendChart title="Xu hướng GPA trung bình của lớp" kind="line" domain={[0, 4]} points={data.trends} onSelect={(p) => setDrill({ kind: "average", term: drillTerm(p), field: "gpa" })}
              coverage={(p) => p.scores_finalized ? coverage(p.with_term_result, p.students, "có kết quả học kỳ") : "Kỳ chưa chốt điểm"}
              series={[{ key: "term", label: "GPA học kỳ", value: (p) => p.average_term_gpa_4 }, { key: "cumulative", label: "GPA tích lũy", value: (p) => p.average_cumulative_gpa_4 }]} />
          </Card>
          <Card size="small" title="Điểm rèn luyện trung bình">
            <TrendChart title="Xu hướng điểm rèn luyện của lớp" kind="line" domain={[0, 100]} points={data.trends} onSelect={(p) => setDrill({ kind: "average", term: drillTerm(p), field: "conduct" })}
              coverage={(p) => coverage(p.with_conduct_score, p.students, "có điểm rèn luyện")}
              series={[{ key: "conduct", label: "Điểm RL TB", value: (p) => p.average_conduct_score }]} />
          </Card>
        </div>
      </Card>

      <Card className="catalog-card" title={`Cảnh báo học tập${warningTerm ? ` · ${termName(warningTerm)}` : ""}`}
        extra={warningTerm && <Button size="small" type="link" onClick={() => go("/canh-bao-hoc-tap", warningTerm, { class: classCode })}>Mở kết quả đánh giá</Button>}>
        {!warnings || !warningTerm ? <Typography.Paragraph type="secondary">Kỳ {termName(snap)} chưa được đánh giá cảnh báo.</Typography.Paragraph> : <>
          {early && <div><InfoHint text={[`Khi chạy đánh giá, học kỳ ${termName(snap)} chưa chốt điểm.`, `Các tiêu chí về điểm được chép từ học kỳ đã chốt, hoặc chưa được đánh giá.`]}>Đánh giá đầu kỳ</InfoHint></div>}
          <div className="report-grid">
            <Card size="small" title="Phân bố 5 mức">
              <WarningDonut levels={levels} onSelect={openWarning} />
            </Card>
            <Card size="small" title={<>Tiêu chí đưa sinh viên lên từng mức <InfoHint text={["Đếm theo mức của từng tiêu chí, không phải mức chung của sinh viên.", "Một sinh viên có thể được đếm ở nhiều tiêu chí."]} /></>}>
              <CriteriaLevelChart criteria={warnings.warning.criteria} onSelect={openWarning} />
            </Card>
          </div>
        </>}
        <Card size="small" title="Tỷ lệ các mức cảnh báo theo học kỳ" className="report-card-footer">
          <WarningLevelChart points={data.trends} onSelect={(p, level) => setDrill(levelDrill(p, level))} />
        </Card>
      </Card>
    </>}
    <DrillDrawer drill={drill} onClose={() => setDrill()} scope={{ classId, classCode }} />
  </Space>;
}
