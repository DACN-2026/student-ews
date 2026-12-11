import { Tag } from "antd";
import { needsReview, reviewStatuses } from "./api";

// A recorded review always shows; "waiting" only where a review is expected.
export default function ReviewTag({ status, level }: { status: string; level: number | null }) {
  if (status === "PENDING" && !needsReview(level)) return "—";
  return <Tag color={reviewStatuses[status]?.color}>{reviewStatuses[status]?.label ?? status}</Tag>;
}
