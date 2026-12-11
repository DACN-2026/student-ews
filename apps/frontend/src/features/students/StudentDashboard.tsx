import type { ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Progress, Select, Space, Statistic, Table, Tag, Tooltip, Typography } from "antd";
import { Link, useLocation } from "react-router";
import { conductCatalogOptions } from "../conduct/api";
import { reasonColor } from "../dashboard/ClassDashboard";
import TrendChart, { termLabel } from "../dashboard/TrendChart";
import { CreditProgress, curriculumStatus, statusLabel } from "../progress/CurriculumProgressPage";
import { amount, gpa } from "../scores/api";
import { studentDashboard, type StudentDashboard as Dashboard } from "./api";
import { atRiskLevel, debtStatuses, studentWarningHistory } from "../warnings/api";
import LevelTag from "../warnings/LevelTag";
import ScoresPendingAlert from "../scores/ScoresPendingAlert";
import { centerColumn, numberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

type Term = Dashboard["terms"][number];

// Tab of the profile that holds the evidence of each reason (SPEC 21 §4.2); WARNING has none.
const reasonTab: Record<string, string> = {
  OFFICIAL_WARNING: "quyet-dinh", NOT_REGISTERED: "dang-ky", MISSING_MANDATORY: "dang-ky", SHORT_GROUP: "dang-ky",
  OUTSTANDING_DEBT: "dang-ky", UNFINISHED: "dang-ky", WEAK_ACADEMIC: "diem", WEAK_CONDUCT: "ren-luyen",
};
const conductRanks: Record<string, string> = { EXCELLENT: "Xuất sắc", GOOD: "Tốt", FAIR: "Khá", AVERAGE: "Trung bình", WEAK: "Yếu", POOR: "Kém" };
const reviewLabels: Record<string, string> = { PENDING: "chờ xem xét", CONFIRMED: "đã xác nhận", DISMISSED: "đã bỏ qua" };
const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

export function Tile({ title, value, caption }: { title: string; value: ReactNode; caption?: ReactNode }) {
  return <div className="framework-summary-card">
    <Statistic title={title} valueRender={() => value} />
    {caption && <span className="framework-summary-caption">{caption}</span>}
  </div>;
}

// Overview tab of the 360 profile: the whole course first, independent of the term (figures, series
// per term, debts and recent activity), then the details of the selected term with the reasons for
// attention shared with the advisor dashboard (SPEC 21 §4).
export default function StudentDashboard({ studentId, termId, onTermChange, tabPath }: {
  studentId: string;
  termId?: number;
  onTermChange: (id: number) => void;
  tabPath: (tab: string) => string;
}) {
  // Tab links keep where the profile was opened from, for the way back.
  const { state } = useLocation();
  // The whole-course part stays on screen while another term loads.
  const dashboard = useQuery({ queryKey: ["student-dashboard", studentId, termId], queryFn: () => studentDashboard(studentId, termId), placeholderData: keepPreviousData });
  const warnings = useQuery({ queryKey: ["academic-warnings", "student-history", studentId], queryFn: () => studentWarningHistory(studentId) });
  const years = useQuery({ queryKey: ["catalog", "academic-years", "course-registrations"], queryFn: () => conductCatalogOptions("academic-years") });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "curriculum-progress"], queryFn: () => conductCatalogOptions("academic-terms") });
  const yearCodes = new Map((years.data ?? []).map((year) => [year.id, year.code]));
  const termOptions = (terms.data ?? []).map((term) => ({ value: term.id, label: `${yearCodes.get(term.academic_year_id ?? 0) ?? ""} / ${term.code}` })).sort((a, b) => b.label.localeCompare(a.label));

  // The term choice stays available when the default (current) term is missing or fails.
  const termSelect = <Select className="catalog-filter" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Chọn" showSearch optionFilterProp="label" loading={terms.isPending}
    value={dashboard.data?.academic_term_id ?? termId} options={termOptions} onChange={onTermChange} />;
  if (dashboard.isPending) return <Typography.Text>Đang tổng hợp hồ sơ…</Typography.Text>;
  if (dashboard.isError) return <Space orientation="vertical" size="middle" className="w-full">
    <div className="catalog-toolbar"><span />{termSelect}</div>
    <Alert type="error" showIcon title={dashboard.error.message} action={<Button onClick={() => void dashboard.refetch()}>Thử lại</Button>} />
  </Space>;
  const data = dashboard.data;
  const current = data.terms.find((term) => term.academic_term_id === data.academic_term_id);
  const curriculum = data.curriculum;
  const debtCredits = data.not_passed.reduce((sum, course) => sum + course.credits, 0);
  const retaking = data.not_passed.filter((course) => course.retaking).length;
  // Where each failed course stands in the latest debt check, so the profile owes what the warning says.
  const checked = [...(warnings.data?.terms ?? [])].reverse().find((term) => term.evidence.some((e) => e.courses?.length));
  const debtCheck = checked?.evidence.find((e) => e.courses?.length);
  const debts = new Map((debtCheck?.courses ?? []).map((course) => [course.course_code, course]));
  const checkedTo = debtCheck?.copied_from ? `${debtCheck.copied_from.year_code}/${debtCheck.copied_from.term_code}` : `${checked?.year_study}/${checked?.term_code}`;
  // A course failed within the checked terms yet not listed never counts as debt (defence, physical education, …).
  const debtStatus = (course: Dashboard["not_passed"][number]) => debts.get(course.course_code)?.status
    ?? (debtCheck && course.attempts.every((a) => `${a.year_study}/${a.term_code}` <= checkedTo) ? "NOT_COUNTED" : undefined);
  const owed = debtCheck?.value != null && debtCheck.value !== debtCredits ? debtCheck.value : undefined;
  const rootBlocks = (curriculum?.blocks ?? []).filter((block) => !block.parent && block.required_credits);
  // Cumulative figures of the whole course come from the latest finalized term with a source result, never an open one.
  const latest = [...data.terms].reverse().find((term) => term.scores_finalized && term.cumulative_gpa_4 != null);
  const studied = data.terms.filter((term) => term.registered_credits != null);
  const mainTerms = studied.filter((term) => term.term_code !== "HK03").length;
  const registered = studied.reduce((sum, term) => sum + term.registered_credits!, 0);
  const assessed = (warnings.data?.terms ?? []).filter((term) => term.term_code !== "HK03" && term.scores_finalized && typeof term.level === "number");
  const atRisk = assessed.filter((term) => term.level! >= atRiskLevel).length;
  const warningLevel = data.attention?.warning_level;

  return <Space orientation="vertical" size="large" className="w-full">
    <section aria-labelledby="student-overview-course" className="w-full">
      <Space orientation="vertical" size="middle" className="w-full">
        <Typography.Title level={5} id="student-overview-course" style={{ margin: 0 }}>Toàn khoá</Typography.Title>
        <div className="framework-summary dashboard-tiles">
          <Tile title="TB tích lũy (hệ 4)" value={latest ? gpa(latest.cumulative_gpa_4) : "—"}
            caption={latest ? `Kỳ ${termLabel(latest)} · Xếp loại: ${latest.classification || "—"}` : "Chưa có kỳ đã chốt điểm"} />
          <Tile title="TC đạt tích lũy" value={latest ? amount(latest.cumulative_passed_credits) : "—"} caption={latest ? `Kỳ ${termLabel(latest)}` : "Chưa có kỳ đã chốt điểm"} />
          <Tile title="Số học kỳ đã học" value={mainTerms} caption={`Kỳ chính có đăng ký${studied.length > mainTerms ? `, thêm ${studied.length - mainTerms} kỳ hè` : ""}`} />
          <Tile title="TC đã đăng ký" value={registered} caption="Cộng các kỳ, gồm kỳ hè và kỳ đang học" />
          <Tile title="Học phần chưa đạt" value={data.not_passed.length}
            caption={data.not_passed.length ? `${debtCredits} TC chưa đạt${owed !== undefined ? `, còn nợ ${owed} TC` : ""}${retaking ? `, ${retaking} đang học lại` : ""}` : "Không có học phần nợ"} />
          <Tile title="Học phần học nhiều lần" value={data.repeated_courses} caption="Học lại hoặc học cải thiện" />
          <Tile title="Kỳ cảnh báo từ Nguy cơ" value={warnings.isSuccess ? atRisk : "—"}
            caption={warnings.isError ? "Không tải được kết quả cảnh báo" : warnings.isPending ? "Đang tải…" : `Trên ${assessed.length} kỳ chính đã chốt được đánh giá`} />
          <Tile title="Quyết định cảnh báo học vụ" value={data.decisions.academic_warnings} caption={`Trong ${data.decisions.total} quyết định`} />
        </div>

        <div className="report-grid">
          <Card className="catalog-card" size="small" title="Điểm trung bình hệ 4 theo kỳ">
            <TrendChart<Term> title="Điểm trung bình hệ 4 theo kỳ" kind="line" domain={[0, 4]} points={data.terms} onSelect={(term) => onTermChange(term.academic_term_id)}
              series={[{ key: "term", label: "TB học kỳ", value: (term) => term.term_gpa_4 }, { key: "cumulative", label: "TB tích lũy", value: (term) => term.cumulative_gpa_4 }]} />
          </Card>
          <Card className="catalog-card" size="small" title="Tín chỉ theo kỳ">
            <TrendChart<Term> title="Tín chỉ theo kỳ" kind="bar" points={data.terms} onSelect={(term) => onTermChange(term.academic_term_id)}
              series={[{ key: "registered", label: "TC đăng ký", value: (term) => term.registered_credits }, { key: "passed", label: "TC đạt trong kỳ", value: (term) => term.term_passed_credits }]} />
          </Card>
          <Card className="catalog-card" size="small" title="Điểm rèn luyện theo kỳ">
            <TrendChart<Term> title="Điểm rèn luyện theo kỳ" kind="bar" points={data.terms} onSelect={(term) => onTermChange(term.academic_term_id)}
              series={[{ key: "conduct", label: "Điểm rèn luyện", value: (term) => term.conduct_score }]} />
          </Card>
          <Card className="catalog-card" size="small" title="Mức cảnh báo qua các kỳ" extra={<Link state={state} to={tabPath("canh-bao")}>Xem chi tiết</Link>}>
            {warnings.isError
              ? <Typography.Text type="danger">Không tải được kết quả cảnh báo: {warnings.error.message}</Typography.Text>
              : warnings.data?.terms.some((term) => term.term_code !== "HK03")
                ? <ul className="student-warning-strip" aria-label="Mức cảnh báo theo học kỳ">
                  {warnings.data.terms.filter((term) => term.term_code !== "HK03").map((term) => <li key={term.id}>
                    <Typography.Text type="secondary">{termLabel(term)}</Typography.Text>
                    <LevelTag level={term.level} empty="—" />
                    {!term.scores_finalized && <Typography.Text type="secondary">(đầu kỳ)</Typography.Text>}
                  </li>)}
                </ul>
                : <Typography.Text type="secondary">{warnings.isPending ? "Đang tải…" : "Chưa có kết quả đánh giá cảnh báo."}</Typography.Text>}
          </Card>
        </div>

        <Card className="catalog-card" size="small" title="Số liệu theo học kỳ">
          <div className="catalog-table-scroll"><Table<Term> size="small" rowKey="academic_term_id" dataSource={data.terms} pagination={false} scroll={{ x: 760 }}
            locale={{ emptyText: "Chưa có dữ liệu theo học kỳ." }} columns={[
              { ...centerColumn, title: "Học kỳ", key: "term", render: (_, term) => <Button type="link" size="small" style={{ padding: 0 }} onClick={() => onTermChange(term.academic_term_id)}>{termLabel(term)}</Button> },
              { ...numberColumn, title: "TB HK", key: "gpa", render: (_, term) => gpa(term.term_gpa_4) },
              { ...numberColumn, title: "TB tích lũy", key: "cumulative", render: (_, term) => gpa(term.cumulative_gpa_4) },
              { ...centerColumn, title: "Xếp loại", key: "classification", render: (_, term) => term.classification || "—" },
              { ...numberColumn, title: "TC đăng ký", key: "registered", render: (_, term) => amount(term.registered_credits) },
              { ...numberColumn, title: "TC đạt", key: "passed", render: (_, term) => amount(term.term_passed_credits) },
              { ...numberColumn, title: "HP chưa đạt", key: "not_passed", render: (_, term) => amount(term.not_passed) },
              { ...numberColumn, title: "Điểm RL", key: "conduct", render: (_, term) => amount(term.conduct_score) },
            ]} /></div>
        </Card>

        <div className="report-grid">
          <Card className="catalog-card" size="small" title={`Học phần chưa đạt (${data.not_passed.length})`} extra={<Link state={state} to={tabPath("dang-ky")}>Đăng ký học phần</Link>}>
            <div className="catalog-table-scroll"><Table size="small" rowKey="course_code" dataSource={data.not_passed} pagination={false} scroll={{ x: 480 }}
              locale={{ emptyText: "Không có học phần chưa đạt." }} columns={[
                { title: "Mã", dataIndex: "course_code" },
                { title: "Học phần", dataIndex: "course_name" },
                { ...numberColumn, title: "TC", dataIndex: "credits" },
                { ...numberColumn, title: "Số lần học", key: "attempts", render: (_, course) => course.attempts.length },
                { ...centerColumn, title: "Đang học lại", key: "retaking", render: (_, course) => course.retaking ? "Có" : "Không" },
                ...(debts.size ? [{ ...centerColumn, title: "Tình trạng", key: "debt", render: (_: unknown, course: Dashboard["not_passed"][number]) => {
                  const status = debtStatus(course);
                  if (status === "NOT_COUNTED") return <Tag>Không tính nợ</Tag>;
                  if (!status) return "—";
                  const note = debts.get(course.course_code)?.note;
                  const tag = <Tag color={debtStatuses[status]?.color} tabIndex={note ? 0 : undefined}>{debtStatuses[status]?.label ?? status}</Tag>;
                  return note ? <Tooltip trigger={["hover", "focus"]} title={note}>{tag}</Tooltip> : tag;
                } }] : []),
              ]} /></div>
          </Card>
          <Card className="catalog-card" size="small" title="Hoạt động gần đây">
            <Space orientation="vertical" size="middle" className="w-full">
              <div>
                <Typography.Title level={5} style={{ margin: 0 }}>Quyết định ({data.decisions.total})</Typography.Title>
                {data.decisions.recent.length === 0
                  ? <Typography.Text type="secondary">Chưa có quyết định.</Typography.Text>
                  : <ul className="student-recent-list">{data.decisions.recent.map((decision) => <li key={decision.id}>
                    {decision.sign_date.slice(0, 10).split("-").reverse().join("/")} · {decision.decision_number} · {decision.source_data.DecisionName || "—"}
                    {decision.is_academic_warning && <Tag color="red" style={{ marginLeft: 8 }}>Cảnh báo học vụ</Tag>}
                  </li>)}</ul>}
                {data.decisions.total > 0 && <Link state={state} to={tabPath("quyet-dinh")}>Xem tất cả quyết định</Link>}
              </div>
              <div>
                <Typography.Title level={5} style={{ margin: 0 }}>Ghi chú nội bộ ({data.notes.total})</Typography.Title>
                {data.notes.latest
                  ? <>
                    <Typography.Paragraph style={{ whiteSpace: "pre-wrap", margin: "4px 0" }} ellipsis={{ rows: 3, expandable: true, symbol: "Xem thêm" }}>{data.notes.latest.content}</Typography.Paragraph>
                    <Typography.Text type="secondary">Lưu lúc {dateTime(data.notes.latest.created_at)} bởi {data.notes.latest.created_by_name}</Typography.Text>
                  </>
                  : <Typography.Text type="secondary">Chưa có ghi chú.</Typography.Text>}
                <div><Link state={state} to={tabPath("ghi-chu")}>{data.notes.latest ? "Xem tất cả ghi chú" : "Thêm ghi chú"}</Link></div>
              </div>
              <Typography.Text>Miễn giảm học phí: {data.tuition_exemptions.total} bản ghi · <Link state={state} to={tabPath("mien-giam")}>Xem</Link></Typography.Text>
            </Space>
          </Card>
        </div>
      </Space>
    </section>

    <section aria-labelledby="student-overview-term" className="w-full">
      <Space orientation="vertical" size="middle" className="w-full">
        <div className="catalog-toolbar">
          <Typography.Title level={5} id="student-overview-term" style={{ margin: 0 }}>Chi tiết học kỳ {data.year_study} / {data.term_code} <InfoHint text="Điểm, tín chỉ và xếp loại (theo TB tích lũy) lấy từ dữ liệu của trường, hệ thống không tính lại; TB và TC tích lũy toàn khoá lấy ở kỳ đã chốt điểm gần nhất có kết quả. Xếp loại rèn luyện theo ngưỡng quy chế. Lý do cần quan tâm trùng với trang Tổng quan của giáo viên chủ nhiệm trong cùng kỳ. Mốc ghi chú là thời điểm lưu, không phải lần liên lạc gần nhất. Bấm một kỳ trên biểu đồ hoặc bảng để xem chi tiết kỳ đó." /></Typography.Title>
          {termSelect}
        </div>

        {!data.scores_finalized && <ScoresPendingAlert term={`${data.term_code} ${data.year_study}`} latest={data.latest_finalized_term} onOpen={(latest) => onTermChange(latest.academic_term_id)} />}

        <div className="framework-summary dashboard-tiles dashboard-tiles-3">
          <Tile title="TB học kỳ (hệ 4)" value={current?.term_gpa_4 != null ? gpa(current.term_gpa_4) : "—"}
            caption={current?.cumulative_gpa_4 != null ? `TB tích lũy ${gpa(current.cumulative_gpa_4)} · Xếp loại: ${current.classification || "—"}` : data.scores_finalized ? "Chưa có kết quả kỳ này" : "Kỳ chưa chốt điểm"} />
          <Tile title="TC tính vào khung / tốt nghiệp" value={curriculum ? <CreditProgress counted={curriculum.counted_credits} graduation={curriculum.graduation_credits} /> : "—"}
            caption={curriculum ? `TC đạt (tích lũy) ${curriculum.passed_credits}, đang học ${curriculum.in_progress_credits}` : data.curriculum_note || "Chưa đối chiếu được CTĐT"} />
          <Tile title="Hoàn thành khung CTĐT" value={curriculum ? <Tag color={curriculumStatus[curriculum.status]?.color}>{statusLabel(curriculum)}</Tag> : "—"}
            caption={curriculum ? `Phần chung ${curriculum.common_counted_credits}/${curriculum.common_required_credits} TC · ${curriculum.scope === "COMMON" ? "chưa chọn chuyên ngành" : `chuyên ngành ${curriculum.track_counted_credits}/${curriculum.track_required_credits} TC`} · kiểm tra ${curriculum.term_code} ${curriculum.year_study}` : undefined} />
          <Tile title="TC đăng ký trong kỳ" value={amount(current?.registered_credits ?? null)}
            caption={current?.registered_credits == null ? "Không có đăng ký kỳ này" : current.not_passed != null ? `${current.not_passed} học phần chưa đạt trong kỳ` : "Kỳ chưa chốt điểm"} />
          <Tile title="Điểm rèn luyện" value={current?.conduct_score ?? "—"}
            caption={current?.conduct_score != null ? `Xếp loại: ${conductRanks[current.conduct_rank] ?? "—"}` : "Chưa có điểm kỳ này"} />
          <Tile title="Mức cảnh báo của kỳ" value={typeof warningLevel === "number" ? <LevelTag level={warningLevel} /> : "—"}
            caption={typeof warningLevel === "number" ? warningLevel >= atRiskLevel && reviewLabels[data.attention!.warning_review_status] ? `Từ mức Nguy cơ, ${reviewLabels[data.attention!.warning_review_status]}` : undefined : "Kỳ này chưa được xếp mức cảnh báo"} />
        </div>

        <div className="report-grid">
          <Card className="catalog-card" size="small" title={`Cần quan tâm trong kỳ (${data.attention?.reasons.length ?? 0})`}>
            {!data.attention
              ? <Alert type="info" showIcon title={`Không đánh giá lý do cần quan tâm: ${data.attention_note}`} />
              : data.attention.reasons.length === 0
                ? <Typography.Text>Không có lý do cần quan tâm trong kỳ theo dữ liệu hiện có.</Typography.Text>
                : <ul className="student-attention-list">
                  {data.attention.reasons.map((reason) => <li key={reason.key}>
                    <Tag color={reasonColor[reason.key]}>{reason.label}</Tag>
                    {reason.detail && <Typography.Text>{reason.detail}</Typography.Text>}
                    {reasonTab[reason.key] && <Link state={state} to={tabPath(reasonTab[reason.key])}>Xem chi tiết</Link>}
                  </li>)}
                </ul>}
          </Card>
          <Card className="catalog-card" size="small" title="Tiến độ theo khối kiến thức">
            {rootBlocks.length === 0
              ? <div className="dashboard-empty">{curriculum ? "Chưa có khối kiến thức để đối chiếu" : data.curriculum_note || "Chưa đối chiếu được CTĐT"}</div>
              : <ul className="student-block-progress" aria-label="Tiến độ theo khối kiến thức">
                {rootBlocks.map((block) => <li key={block.code}>
                  <div className="dashboard-readiness-label"><span>{block.name || block.code}</span><span>{block.counted_credits} / {block.required_credits} TC</span></div>
                  <Progress percent={Math.min(100, Math.round((block.counted_credits / block.required_credits!) * 100))} size="small" showInfo={false} aria-hidden="true" />
                </li>)}
              </ul>}
          </Card>
        </div>
      </Space>
    </section>

  </Space>;
}
