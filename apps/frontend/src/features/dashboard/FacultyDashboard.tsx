import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Collapse, Descriptions, Select, Space, Table, Tag, Tooltip, Typography } from "antd";
import { FilterBar } from "../../shared/ui/FilterBar";
import { useNavigate, useSearchParams } from "react-router";
import { conductCatalogOptions } from "../conduct/api";
import { statisticsPrograms, type StatisticsBucket } from "../reports/api";
import { facultyDashboard, facultyDashboardFramework, facultyDashboardProgress, rate, type DashboardTrendPoint } from "./api";
import CriteriaLevelChart from "./CriteriaLevelChart";
import { bucketOf, GpaDonut, RegistrationProgress, Tile, WarningDonut } from "./DashboardBlocks";
import DrillDrawer, { bandDrill, drillTerm, evaluatedCount, levelDrill, listDrill, useDrill, warnedDrill, warningDrill, type Drill, type DrillTerm, type DrillTotal } from "./DrillDrawer";
import WarningLevelChart, { levelLabels } from "./WarningLevelChart";
import FrameworkProgress from "./FrameworkProgress";
import TrendChart, { termLabel } from "./TrendChart";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import { gpa } from "../scores/api";

const dateTime = (value: string | null) => value ? new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa có dữ liệu";
const windowOptions = [4, 6, 8, 12].map((value) => ({ value, label: `${value} học kỳ gần nhất` }));
const number = (value: number) => value.toLocaleString("vi-VN");
const percent = (value: number | null) => value === null ? "—" : `${number(value)}%`;
const termName = (term: { term_code: string; year_study: string }) => `${term.term_code} ${term.year_study}`;
const coverage = (count: number, total: number, what: string) => total > 0 ? `${count}/${total} SV ${what}` : `0 SV ${what}`;

// Faculty overview of a term on the class and program filters (SPEC 14 v2.0). Results, GPA bands,
// credits and conduct come from the result term; every number opens the students behind it beside
// the dashboard, read from the term it was counted in.
export default function FacultyDashboard() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [drill, setDrill] = useDrill();
  const termParam = params.get("term") ? Number(params.get("term")) : undefined;
  const programParam = params.get("program") ?? undefined;
  const classParam = params.get("class") ? Number(params.get("class")) : undefined;
  const span = Number(params.get("terms")) || 6;
  const filters = new URLSearchParams();
  if (termParam !== undefined) filters.set("academic_term_id", String(termParam));
  if (programParam) filters.set("program_code", programParam);
  if (classParam !== undefined) filters.set("student_class_id", String(classParam));
  const query = new URLSearchParams({ terms: String(span) });
  filters.forEach((value, key) => query.set(key, value));
  const dashboard = useQuery({ queryKey: ["dashboard", query.toString()], queryFn: () => facultyDashboard(query) });
  const data = dashboard.data;
  const snap = data?.snapshot;
  const yearId = data?.academic_year_id;
  // The registration check takes about a second at full data; it loads after the snapshot.
  const progressQuery = new URLSearchParams(filters);
  if (snap) progressQuery.set("academic_term_id", String(snap.academic_term_id));
  const progress = useQuery({ queryKey: ["dashboard", "progress", progressQuery.toString()], queryFn: () => facultyDashboardProgress(progressQuery), enabled: snap !== undefined });
  const prog = progress.data;
  // Stored framework completion results (SPEC 14 §10), loaded beside the registration check.
  const framework = useQuery({ queryKey: ["dashboard", "curriculum", progressQuery.toString()], queryFn: () => facultyDashboardFramework(progressQuery), enabled: snap !== undefined });
  const years = useQuery({ queryKey: ["catalog", "academic-years", "course-registrations"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "course-registrations", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const programs = useQuery({ queryKey: ["reports", "programs"], queryFn: statisticsPrograms });
  const classes = useQuery({ queryKey: ["catalog", "student-classes", "dashboard"], queryFn: () => conductCatalogOptions("student-classes") });
  const update = (changes: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key); else next.set(key, String(value));
    }
    setParams(next, { replace: true });
  };
  // A page of the term a count was taken in, on the same filters.
  const report = (point: { academic_year_id: number; academic_term_id: number }, extra: Record<string, string | number> = {}, path = "/bao-cao") => {
    const next = new URLSearchParams({ year: String(point.academic_year_id), term: String(point.academic_term_id) });
    if (programParam) next.set("program", programParam);
    if (classParam !== undefined) next.set("class", String(classParam));
    for (const [key, value] of Object.entries(extra)) next.set(key, String(value));
    void navigate(path + "?" + next);
  };
  const current = snap && yearId !== undefined ? { academic_year_id: yearId, academic_term_id: snap.academic_term_id } : undefined;
  const currentTerm = snap && current ? drillTerm({ ...current, term_code: snap.term_code, year_study: snap.year_study }) : undefined;
  const listBucket = (term: DrillTerm | undefined, bucket: StatisticsBucket, title: string, total?: DrillTotal) => term && setDrill(listDrill(term, bucket, title, total));
  const resultTerm = data?.result_term ?? null;
  const results = data?.results ?? null;
  const openResult = (bucket: StatisticsBucket) => resultTerm && results && setDrill(bandDrill(drillTerm(resultTerm), results, bucket));
  const openAverage = (term: DrillTerm, field: "gpa" | "conduct") => setDrill({ kind: "average", term, field });
  const borrowed = snap && resultTerm && resultTerm.academic_term_id !== snap.academic_term_id;
  // Active students who enrolled after the result term have no result there.
  const newcomers = snap && results ? snap.enrollment.active.students - results.enrollment.active.students : 0;
  const trends = data?.trends ?? [];

  const classCount = snap?.by_class.filter((row) => row.student_class_id !== 0 && row.active > 0).length ?? 0;
  const withoutClass = snap?.by_class.find((row) => row.student_class_id === 0)?.active ?? 0;
  // Warnings of the term being viewed, an early screening included (SPEC 14 §4.8).
  const warningTerm = data?.warning_term ?? null;
  const warnings = data?.warnings ?? null;
  const early = warnings?.warning.run?.scores_finalized === false;
  const levels = warnings?.warning.levels ?? [];
  const levelCount = (key: string) => bucketOf(levels, key)?.students ?? 0;
  const evaluated = evaluatedCount(levels);
  const flagged = levelCount("3") + levelCount("4");
  const openWarning = (bucket: StatisticsBucket) => warningTerm && setDrill(warningDrill(drillTerm(warningTerm), bucket, evaluated));
  const openLevel = (point: DashboardTrendPoint, level: number) => setDrill(levelDrill(point, level));
  const classCode = classParam === undefined ? undefined : String((classes.data ?? []).find((item) => item.id === classParam)?.code ?? "");
  // The warnings page filters by class code.
  const warningsPage = (term: { academic_year_id: number; academic_term_id: number }) =>
    `/canh-bao-hoc-tap?year=${term.academic_year_id}&term=${term.academic_term_id}${classCode ? `&class=${encodeURIComponent(classCode)}` : ""}`;
  const cellButton = (label: string, text: string | number, onClick: () => void) =>
    <Button type="link" size="small" aria-label={`${label}: ${text}, mở danh sách`} onClick={onClick}>{text}</Button>;
  const levelsCell = (p: DashboardTrendPoint) => p.warning_run ? <span className="whitespace-nowrap">
    {[4, 3, 2, 1].map((level, i) => <span key={level}>{i > 0 && " · "}{p.warning_levels[level]
      ? cellButton(`${levelLabels[level]} ${termLabel(p)}`, p.warning_levels[level]!, () => openLevel(p, level)) : 0}</span>)}
    {p.warning_scores_finalized ? "" : " (đầu kỳ)"}
  </span> : "—";
  const averageCell = (p: DashboardTrendPoint, name: string, value: number | null, field: "gpa" | "conduct") =>
    value === null ? gpa(value) : cellButton(`${name} ${termLabel(p)}`, gpa(value), () => openAverage(drillTerm(p), field));

  return <Space orientation="vertical" size="large" className="catalog-page-content">
    <Card className="catalog-card" title="Dashboard điều hành Khoa">
      <Space orientation="vertical" size="middle" className="w-full">
        <FilterBar onClear={Boolean(programParam || classParam || span !== 6) && (() => update({ program: undefined, class: undefined, terms: undefined }))}>
          <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Chọn" showSearch optionFilterProp="label" loading={years.isPending} value={yearId}
            options={(years.data ?? []).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => b.label.localeCompare(a.label))}
            onChange={(value) => void conductCatalogOptions("academic-terms", value).then((items) => {
              const first = items.filter((item) => item.academic_year_id === value).map((item) => ({ id: item.id, code: String(item.code) })).sort((a, b) => a.code.localeCompare(b.code))[0];
              if (first) update({ term: first.id });
            })} />
          <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Chọn" loading={yearId !== undefined && terms.isPending} value={snap?.academic_term_id}
            options={(terms.data ?? []).filter((item) => item.academic_year_id === yearId && item.code !== "HK03").map((item) => ({ value: item.id, label: String(item.code) }))}
            onChange={(value) => update({ term: value })} />
          <Select className="catalog-filter" aria-label="Chương trình đào tạo" prefix="CTĐT" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={programs.isPending} value={programParam}
            options={(programs.data?.items ?? []).map((item) => ({ value: item.code, label: `${item.code} (${item.students} SV)` }))}
            onChange={(value?: string) => update({ program: value })} />
          <Select className="catalog-filter catalog-filter-narrow" aria-label="Lớp" prefix="Lớp" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={classes.isPending} value={classParam}
            options={(classes.data ?? []).map((item) => ({ value: item.id, label: String(item.code) })).sort((a, b) => a.label.localeCompare(b.label))}
            onChange={(value?: number) => update({ class: value })} />
          <Select className="catalog-filter catalog-filter-narrow" aria-label="Khoảng xu hướng" prefix="Xu hướng" value={span} options={windowOptions} onChange={(value) => update({ terms: value === 6 ? undefined : value })} />
        </FilterBar>
        {(programs.isError || classes.isError) && <Alert type="error" showIcon title="Không tải được danh sách CTĐT hoặc lớp." />}
        {dashboard.isError && <Alert type="error" showIcon title={dashboard.error.message} action={<Button onClick={() => void dashboard.refetch()}>Thử lại</Button>} />}
        {dashboard.isPending && <Typography.Text>Đang tổng hợp số liệu…</Typography.Text>}
        {snap && <Descriptions size="small" column={{ xs: 1, md: 4 }} items={[
          { key: "term", label: "Học kỳ", children: <span className="whitespace-nowrap">{snap.term_code} · {snap.year_study}</span> },
          { key: "scope", label: "Phạm vi", children: <span className="whitespace-nowrap">{[snap.program_code && `CTĐT ${snap.program_code}`, snap.class_code && `Lớp ${snap.class_code}`].filter(Boolean).join(" · ") || "Toàn Khoa"}</span> },
          { key: "results", label: "Kết quả học tập theo", children: !resultTerm ? "Chưa có kỳ chốt điểm" : !borrowed ? `${resultTerm.term_code} · ${resultTerm.year_study}` : <Space size={4} wrap>
            {`${resultTerm.term_code} · ${resultTerm.year_study}`}
            <Tooltip title={`Kỳ ${termName(snap)} chưa chốt điểm: học lực và rèn luyện lấy theo kỳ chính gần nhất đã chốt điểm.`}><Tag color="blue">Kỳ chốt gần nhất</Tag></Tooltip>
            {newcomers > 0 && <Typography.Text type="secondary">{newcomers} SV mới nhập học chưa có kết quả</Typography.Text>}
          </Space> },
          { key: "generated", label: "Lập lúc", children: dateTime(snap.generated_at) },
        ]} />}
        {snap && !resultTerm && <Alert type="warning" showIcon title="Chưa có học kỳ nào chốt điểm: học lực, TC tích lũy và rèn luyện chưa có dữ liệu." />}
      </Space>
    </Card>

    {snap && current && <>
      <div className="framework-summary dashboard-tiles dashboard-tiles-3">
        <Tile title="Tổng số lớp" value={classCount} caption={withoutClass > 0 ? `${withoutClass} SV hiện còn học chưa có lớp` : "Lớp có sinh viên hiện còn học"} />
        <Tile title="Tổng số sinh viên" value={snap.enrollment.total.students} caption={`${snap.enrollment.inactive.students} SV không còn học`} onClick={() => listBucket(currentTerm, snap.enrollment.total, "Tổng số sinh viên")} />
        <Tile title="Sinh viên hiện còn học" value={snap.enrollment.active.students} primary caption={`${percent(rate(snap.enrollment.active.students, snap.enrollment.total.students))} tổng sinh viên`}
          onClick={() => listBucket(currentTerm, snap.enrollment.active, "Sinh viên hiện còn học", [snap.enrollment.total.students, "trong phạm vi"])} />
        <Tile title="GPA trung bình (hệ 4)" value={results?.academic.average_term_gpa_4 ?? "Chưa có dữ liệu"} onClick={results && resultTerm ? () => openAverage(drillTerm(resultTerm), "gpa") : undefined}
          caption={results && resultTerm ? <>GPA học kỳ {termName(resultTerm)} · TB tích lũy {results.academic.average_cumulative_gpa_4 ?? "—"}<br />{coverage(results.academic.with_result, results.enrollment.active.students, "có kết quả")}</> : "Chưa có kỳ chốt điểm"} />
        <Tile title="Điểm rèn luyện trung bình" value={results?.conduct.average_score ?? "Chưa có dữ liệu"} onClick={results && resultTerm ? () => openAverage(drillTerm(resultTerm), "conduct") : undefined}
          caption={results && resultTerm ? `${termName(resultTerm)} · ${coverage(results.conduct.with_score, results.enrollment.active.students, "có điểm")}` : "Chưa có kỳ chốt điểm"} />
        <Tile title="SV cảnh báo (từ mức Nguy cơ)" value={warningTerm ? flagged : "Chưa có dữ liệu"}
          caption={!warningTerm ? `Kỳ ${termName(snap)} chưa được đánh giá cảnh báo` : <>{percent(rate(flagged, evaluated))} SV được đánh giá · {levelCount("4")} SV mức Vi phạm<br />Đợt đánh giá {termName(warningTerm)}{early ? " (đầu kỳ)" : ""}</>}
          onClick={warningTerm ? () => setDrill(warnedDrill(drillTerm(warningTerm), levels, warningsPage(warningTerm))) : undefined} />
      </div>

      <Card className="catalog-card" title={`Phân bố học lực${resultTerm ? ` · ${termName(resultTerm)}` : ""}`}>
        {!results ? <Typography.Text type="secondary">Chưa có học kỳ nào chốt điểm.</Typography.Text> : <div className="report-grid">
          <GpaDonut title="Theo GPA học kỳ" buckets={results.academic.term_gpa_bands} onSelect={openResult} />
          <GpaDonut title="Theo GPA tích lũy" buckets={results.academic.cumulative_gpa_bands} onSelect={openResult} />
        </div>}
        <Typography.Text type="secondary" className="report-card-footer block">Xếp theo ngưỡng GPA hệ 4 trên SV hiện còn học có GPA; khác xếp loại ghi trong kết quả học kỳ của trường.</Typography.Text>
      </Card>

      <Card className="catalog-card" title={`Tiến độ đăng ký học phần · ${termName(snap)}`}
        extra={classParam !== undefined && <Button size="small" type="link" onClick={() => report(current, {}, "/tien-do-dang-ky")}>Mở danh sách của lớp</Button>}>
        {progress.isError ? <Alert type="error" showIcon title={`Không tính được tiến độ đăng ký: ${progress.error.message}`} action={<Button onClick={() => void progress.refetch()}>Thử lại</Button>} />
          : !prog ? <Typography.Text type="secondary">Đang đối chiếu với kế hoạch học kỳ…</Typography.Text>
            : <RegistrationProgress plan={prog.plan} reasons={prog.reasons}
              onSelect={(status, label) => setDrill({ kind: "registration", term: currentTerm!, title: `${label} · đăng ký học phần`, statuses: [status], total: [Object.values(prog.plan.counts).reduce((sum, n) => sum + n, 0) - (prog.plan.counts.INACTIVE ?? 0), "hiện còn học"] })}
              onReason={(reason, label) => setDrill({ kind: "registration", term: currentTerm!, title: label, reason,
                total: [["ON_TRACK", "NEEDS_ATTENTION", "UNDETERMINED"].reduce((sum, key) => sum + (prog.plan.counts[key] ?? 0), 0), "đã đăng ký"] })} />}
      </Card>

      <Card className="catalog-card" title={`Hoàn thành khung CTĐT CDIO${framework.data?.framework_term ? ` · ${termName(framework.data.framework_term)}` : ""}`}>
        {framework.isError ? <Alert type="error" showIcon title={`Không tải được kết quả kiểm tra hoàn thành khung: ${framework.error.message}`} action={<Button onClick={() => void framework.refetch()}>Thử lại</Button>} />
          : !framework.data ? <Typography.Text type="secondary">Đang tải kết quả kiểm tra hoàn thành khung…</Typography.Text>
            : <FrameworkProgress data={framework.data} programCode={programParam} open={(term, extra) => report(term, extra)} drill={(next: Drill) => setDrill(next)} />}
      </Card>

      <Card className="catalog-card" title={`Xu hướng ${trends.length} học kỳ`}>
        <div className="report-grid">
          <Card size="small" title="GPA trung bình (hệ 4)">
            <TrendChart title="Xu hướng GPA trung bình" kind="line" domain={[0, 4]} points={trends} onSelect={(p) => openAverage(drillTerm(p), "gpa")}
              coverage={(p) => p.scores_finalized ? coverage(p.with_term_result, p.students, "có kết quả học kỳ") : "Kỳ chưa chốt điểm"}
              series={[{ key: "term", label: "GPA học kỳ", value: (p) => p.average_term_gpa_4 }, { key: "cumulative", label: "GPA tích lũy", value: (p) => p.average_cumulative_gpa_4 }]} />
          </Card>
          <Card size="small" title="Điểm rèn luyện trung bình">
            <TrendChart title="Xu hướng điểm rèn luyện trung bình" kind="line" domain={[0, 100]} points={trends} onSelect={(p) => openAverage(drillTerm(p), "conduct")}
              coverage={(p) => coverage(p.with_conduct_score, p.students, "có điểm rèn luyện")}
              series={[{ key: "conduct", label: "Điểm RL TB", value: (p) => p.average_conduct_score }]} />
          </Card>
        </div>
        <Typography.Text type="secondary" className="report-card-footer block">Chọn một học kỳ để xem số trung bình được tính trên những ai. Tính trên SV hiện còn học; SV đã thôi học không được tính vào các kỳ trước.</Typography.Text>
        <Collapse ghost className="dashboard-table-toggle" items={[{ key: "table", label: "Bảng số liệu theo học kỳ", children:
          <Table size="small" rowKey="academic_term_id" pagination={false} scroll={{ x: true }} dataSource={trends} columns={[
            { ...centerColumn, title: "Học kỳ", key: "term", render: (_, p) => <Button type="link" size="small" onClick={() => report(p)}>{termLabel(p)}</Button> },
            { ...wideNumberColumn, title: "SV hiện còn học", key: "students", render: (_, p) => cellButton(`SV hiện còn học ${termLabel(p)}`, p.students,
              () => setDrill({ kind: "students", term: drillTerm(p), title: "Sinh viên hiện còn học", parts: [{ metric: "enrollment:active", label: "Đang học" }] })) },
            { ...wideNumberColumn, title: "Có KQ học kỳ", dataIndex: "with_term_result" },
            { ...numberColumn, title: "GPA HK TB", key: "term_gpa", render: (_, p) => averageCell(p, "GPA học kỳ", p.average_term_gpa_4, "gpa") },
            { ...numberColumn, title: "GPA TL TB", key: "cumulative_gpa", render: (_, p) => averageCell(p, "GPA tích lũy", p.average_cumulative_gpa_4, "gpa") },
            { ...numberColumn, title: "Điểm RL TB", key: "conduct", render: (_, p) => averageCell(p, "Điểm rèn luyện", p.average_conduct_score, "conduct") },
            { ...wideNumberColumn, title: "Vi phạm · Nguy cơ · Chú ý · Theo dõi", key: "levels", render: (_, p) => levelsCell(p) },
          ]} /> }]} />
      </Card>

      <Card className="catalog-card" title={`Cảnh báo học tập${warningTerm ? ` · ${termName(warningTerm)}` : ""}`}
        extra={warningTerm && <Button size="small" type="link" onClick={() => void navigate(warningsPage(warningTerm))}>Mở kết quả đánh giá</Button>}>
        {!warnings || !warningTerm ? <Typography.Paragraph type="secondary">Kỳ {termName(snap)} chưa được đánh giá cảnh báo. Chạy đánh giá ở trang Cảnh báo học tập.</Typography.Paragraph> : <>
          {early && <Typography.Paragraph type="secondary">
            Đợt đánh giá đầu kỳ: kỳ {termName(snap)} chưa chốt điểm khi chạy; các tiêu chí theo điểm được chép từ kỳ đã chốt hoặc chưa đánh giá (xem trang Cảnh báo học tập).
          </Typography.Paragraph>}
          <div className="report-grid">
            <Card size="small" title="Phân bố 5 mức">
              <WarningDonut levels={levels} onSelect={openWarning} />
            </Card>
            <Card size="small" title="Tiêu chí đưa sinh viên lên từng mức">
              <CriteriaLevelChart criteria={warnings.warning.criteria} onSelect={openWarning} />
              <Typography.Text type="secondary" className="report-card-footer block">Đếm theo mức của từng tiêu chí, không theo mức chung của SV; một SV có thể được đếm ở nhiều tiêu chí.</Typography.Text>
            </Card>
          </div>
        </>}
        <Card size="small" title="Tỷ lệ các mức cảnh báo theo học kỳ" className="report-card-footer">
          <WarningLevelChart points={trends} onSelect={openLevel} />
        </Card>
      </Card>
    </>}
    <DrillDrawer drill={drill} onClose={() => setDrill()} scope={{ classId: classParam, program: programParam, classCode }} />
  </Space>;
}
