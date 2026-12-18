import { Tag, Tooltip } from "antd";
import type { CourseRegistrationTermSummary } from "./api";

type Summary = CourseRegistrationTermSummary["comparison"];

const reviewDetails = (summary: Summary) => [
  summary.missing_mandatory > 0 && `${summary.missing_mandatory} môn bắt buộc chưa đăng ký`,
  summary.out_of_plan > 0 && `${summary.out_of_plan} môn ngoài kế hoạch`,
  summary.short_groups > 0 && `${summary.short_groups} nhóm tự chọn chưa đủ trong kỳ`,
  summary.credits_differ > 0 && `${summary.credits_differ} môn khác tín chỉ`,
].filter(Boolean).join(" · ");

export default function ComparisonBadge({ summary }: { summary: Summary }) {
  if (summary.status === "NO_PLAN") return <Tag>Không có kế hoạch</Tag>;
  if (summary.status !== "OK") return <Tag>Chưa xác định</Tag>;
  if (summary.review_count === 0) return <Tag color="green">Khớp kế hoạch</Tag>;
  return <Tooltip title={reviewDetails(summary)}><Tag color="orange">{summary.review_count} mục cần xem</Tag></Tooltip>;
}
