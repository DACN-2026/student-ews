import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Select, Space, Statistic, Table, Tag, Tooltip, Typography } from "antd";
import { Link, useLocation } from "react-router";
import { conductCatalogOptions } from "../conduct/api";
import TrendChart, { termLabel } from "../dashboard/TrendChart";
import { amount, gpa } from "../scores/api";
import { studentDashboard, type StudentDashboard as Dashboard } from "./api";
import { atRiskLevel, debtStatuses, studentWarningHistory } from "../warnings/api";
import LevelTag from "../warnings/LevelTag";
import { centerColumn, numberColumn } from "../../shared/ui/columns";

type Term = Dashboard["terms"][number];

const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

export function Tile({ title, value, caption }: { title: string; value: ReactNode; caption?: ReactNode }) {
  return <div className="framework-summary-card">
    <Statistic title={title} valueRender={() => value} />
    {caption && <span className="framework-summary-caption">{caption}</span>}
  </div>;
}

// Overview tab of the 360 profile: the whole course, independent of the term (figures, series per
// term, debts and recent activity). The term choice only appears when there is no current term.
export default function StudentDashboard({ studentId, termId, onTermChange, tabPath }: {
  studentId: string;
  termId?: number;
  onTermChange: (id: number) => void;
  tabPath: (tab: string) => string;
}) {
  // Tab links keep where the profile was opened from, for the way back.
  const { state } = useLocation();
  const dashboard = useQuery({ queryKey: ["student-dashboard", studentId, termId], queryFn: () => studentDashboard(studentId, termId) });
  const warnings = useQuery({ queryKey: ["academic-warnings", "student-history", studentId], queryFn: () => studentWarningHistory(studentId) });
  const years = useQuery({ queryKey: ["catalog", "academic-years", "course-registrations"], queryFn: () => conductCatalogOptions("academic-years"), enabled: dashboard.isError });
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "curriculum-progress"], queryFn: () => conductCatalogOptions("academic-terms"), enabled: dashboard.isError });
  const yearCodes = new Map((years.data ?? []).map((year) => [year.id, year.code]));
  const termOptions = (terms.data ?? []).map((term) => ({ value: term.id, label: `${yearCodes.get(term.academic_year_id ?? 0) ?? ""} / ${term.code}` })).sort((a, b) => b.label.localeCompare(a.label));

  // The term choice is offered when the default (current) term is missing or fails.
  const termSelect = <Select className="catalog-filter" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Chọn" showSearch optionFilterProp="label" loading={terms.isPending}
    value={termId} options={termOptions} onChange={onTermChange} />;
  if (dashboard.isPending) return <Typography.Text>Đang tổng hợp hồ sơ…</Typography.Text>;
  if (dashboard.isError) return <Space orientation="vertical" size="middle" className="w-full">
    <div className="catalog-toolbar"><span />{termSelect}</div>
    <Alert type="error" showIcon title={dashboard.error.message} action={<Button onClick={() => void dashboard.refetch()}>Thử lại</Button>} />
  </Space>;
  const data = dashboard.data;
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
  // Cumulative figures of the whole course come from the latest finalized term with a source result, never an open one.
  const latest = [...data.terms].reverse().find((term) => term.scores_finalized && term.cumulative_gpa_4 != null);
  const studied = data.terms.filter((term) => term.registered_credits != null);
  const mainTerms = studied.filter((term) => term.term_code !== "HK03").length;
  const registered = studied.reduce((sum, term) => sum + term.registered_credits!, 0);
  const assessed = (warnings.data?.terms ?? []).filter((term) => term.term_code !== "HK03" && term.scores_finalized && typeof term.level === "number");
  const atRisk = assessed.filter((term) => term.level! >= atRiskLevel).length;
  // The charts compare the main terms; the summer term stays in the table below.
  const charted = data.terms.filter((term) => term.term_code !== "HK03");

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
            <TrendChart<Term> title="Điểm trung bình hệ 4 theo kỳ" kind="line" domain={[0, 4]} points={charted}
              series={[{ key: "term", label: "TB học kỳ", value: (term) => term.term_gpa_4 }, { key: "cumulative", label: "TB tích lũy", value: (term) => term.cumulative_gpa_4 }]} />
          </Card>
          <Card className="catalog-card" size="small" title="Tín chỉ theo kỳ">
            <TrendChart<Term> title="Tín chỉ theo kỳ" kind="bar" points={charted}
              series={[{ key: "registered", label: "TC đăng ký", value: (term) => term.registered_credits }, { key: "passed", label: "TC đạt trong kỳ", value: (term) => term.term_passed_credits }]} />
          </Card>
          <Card className="catalog-card" size="small" title="Điểm rèn luyện theo kỳ">
            <TrendChart<Term> title="Điểm rèn luyện theo kỳ" kind="bar" points={charted}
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
              { ...centerColumn, title: "Học kỳ", key: "term", render: (_, term) => termLabel(term) },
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

  </Space>;
}
