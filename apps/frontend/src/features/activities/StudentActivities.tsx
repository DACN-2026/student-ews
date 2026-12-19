import { useQuery } from "@tanstack/react-query";
import { Select, Space } from "antd";
import { studentActivities } from "./api";
import { termName } from "../warnings/api";
import LoadError from "../../shared/ui/LoadError";
import ActivityTable from "./ActivityTable";

// Tab "Hoạt động" of the 360 profile: every activity of a term and what the student did in it.
export default function StudentActivities({ studentId, termId, onTermChange }: { studentId: string; termId?: number; onTermChange: (id: number) => void }) {
  const activities = useQuery({ queryKey: ["student-activities", studentId, termId], queryFn: () => studentActivities(studentId, termId) });
  if (activities.isError) return <LoadError error={activities.error} onRetry={() => void activities.refetch()} />;
  return <Space orientation="vertical" size="middle" className="w-full">
    <div className="catalog-toolbar">
      <Select className="catalog-filter" aria-label="Học kỳ hoạt động" prefix="Học kỳ" placeholder="Chọn" loading={activities.isPending}
        value={activities.data?.term?.academic_term_id} onChange={onTermChange}
        options={(activities.data?.terms ?? []).map((term) => ({ value: term.academic_term_id, label: termName(term) }))} />
    </div>
    <div className="catalog-table-scroll"><ActivityTable items={activities.data?.items ?? []} loading={activities.isPending} scroll={{ x: 800 }} /></div>
  </Space>;
}
