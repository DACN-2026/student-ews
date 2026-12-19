import { useQuery } from "@tanstack/react-query";
import LoadError from "../../shared/ui/LoadError";
import ActivityTable from "./ActivityTable";
import { studentActivities } from "./api";

// The activities behind a student's figure, read without leaving the page.
export default function ActivityBrief({ studentId, termId }: { studentId: string; termId?: number }) {
  const activities = useQuery({ queryKey: ["student-activities", studentId, termId], queryFn: () => studentActivities(studentId, termId) });
  if (activities.isError) return <LoadError error={activities.error} onRetry={() => void activities.refetch()} />;
  return <ActivityTable items={activities.data?.items ?? []} loading={activities.isPending} scroll={{ y: 300 }} />;
}
