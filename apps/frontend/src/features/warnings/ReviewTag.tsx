import { Tag } from "antd";
import { needsReview, reviewStatuses } from "./api";

// A recorded review always shows; "waiting" only where a review is expected.
export default function ReviewTag({ row }: { row: { review_status: string; level: number | null; review_priority: boolean } }) {
  const status = row.review_status;
  if (status === "PENDING" && !needsReview(row)) return "—";
  return <Tag color={reviewStatuses[status]?.color}>{reviewStatuses[status]?.label ?? status}</Tag>;
}
