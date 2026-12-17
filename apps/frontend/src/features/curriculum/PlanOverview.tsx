import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Alert, Select, Space, Table, Typography } from "antd";
import { getPlanOverview, type Version } from "./api";
import { errorMessage, IssueTable, StatusTag } from "./CurriculumTables";
import { planDetailPath, planTrackLabels, planCodeLabel } from "./frameworkNavigation";
import PlanCourses, { PlanSummary } from "./PlanCourses";
import { centerColumn, numberColumn, wideNumberColumn } from "../../shared/ui/columns";
import InfoHint from "../../shared/ui/InfoHint";

export default function PlanOverview({
  versions,
  current,
}: {
  versions: Version[];
  current: Version;
}) {
  // One option per scope of the cohort; 0 is the scope without a specialization (SPEC 19).
  const cohortPlans = versions.filter(
    (v) =>
      v.kind === "PLAN" &&
      v.major_id === current.major_id &&
      v.cohort_id === current.cohort_id,
  );
  const options = [
    ...new Map(
      cohortPlans.map((v) => [
        v.specialization_id ?? 0,
        {
          value: v.specialization_id ?? 0,
          label:
            planTrackLabels[v.document.plan_track ?? ""] ??
            `Chuyên ngành #${v.specialization_id}`,
        },
      ]),
    ).values(),
  ];
  const [specializationID, setSpecializationID] = useState<number>(
    current.specialization_id ?? 0,
  );
  const result = useQuery({
    queryKey: [
      "curriculum",
      "plan-overview",
      current.major_id,
      current.cohort_id,
      specializationID,
    ],
    queryFn: () =>
      getPlanOverview(
        current.major_id!,
        current.cohort_id!,
        specializationID,
      ),
    enabled: !!current.major_id && !!current.cohort_id,
  });
  return (
    <Space orientation="vertical" size="middle" className="w-full">
      <div className="catalog-toolbar">
        <Select
          aria-label="Phạm vi kế hoạch"
          prefix="Phạm vi"
          placeholder="Chọn"
          className="catalog-filter"
          value={specializationID}
          onChange={setSpecializationID}
          options={options}
        />
        <InfoHint text={["Kế hoạch toàn khóa gộp các kế hoạch học kỳ của đúng một chương trình đào tạo (chương trình chung hoặc một chuyên ngành).", "Không lấy kế hoạch của chương trình khác.", "Bảng được tổng hợp mỗi lần xem, không lưu thành kế hoạch mới."]} />
      </div>
      {result.isFetching && (
        <Typography.Text>Đang tổng hợp kế hoạch…</Typography.Text>
      )}
      {result.error && (
        <Alert type="error" title={errorMessage(result.error)} />
      )}
      {result.data && (
        <>
          <PlanSummary
            document={result.data.document}
            matches={result.data.matches}
            totals={result.data.totals}
          />
          <Table
            rowKey="version_id"
            size="small"
            pagination={false}
            scroll={{ x: 600 }}
            dataSource={result.data.terms}
            columns={[
              { ...numberColumn, title: "Kỳ", dataIndex: "semester", width: 60 },
              {
                title: "Học kỳ thực tế",
                render: (_, term) => `${term.term_code} ${term.academic_year}`,
              },
              {
                title: "Kế hoạch",
                render: (_, term) => (
                  <Link to={planDetailPath(term.version_id)}>{planCodeLabel(term.code)}</Link>
                ),
              },
              {
                ...centerColumn, title: "Trạng thái",
                render: (_, term) => <StatusTag status={term.status} />,
              },
              {
                ...wideNumberColumn, title: "TC phải đăng ký",
                render: (_, term) => term.totals.to_register,
              },
              {
                ...wideNumberColumn, title: "TC không tích lũy",
                render: (_, term) => term.totals.to_register_non_accumulating,
              },
            ]}
          />
          {result.data.issues.length > 0 && (
            <IssueTable issues={result.data.issues} />
          )}
          <PlanCourses
            document={result.data.document}
            matches={result.data.matches}
          />
        </>
      )}
    </Space>
  );
}
