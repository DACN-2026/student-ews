export type ProfileTab = "overview" | "conduct" | "grades" | "decisions" | "fee_policies" | "warnings";

export const PROFILE_TAB_PERMISSION: Record<ProfileTab, string> = {
  overview: "student.read", conduct: "student.read", grades: "grade.read", decisions: "decision.read",
  fee_policies: "fee_policy.read", warnings: "academic_warning.read",
};
const PROFILE_TAB_NAMES: Array<[ProfileTab, string]> = [
  ["overview", "Tổng quan"], ["conduct", "Rèn luyện"], ["grades", "Bảng điểm"], ["decisions", "Quyết định"],
  ["fee_policies", "Chính sách học phí"], ["warnings", "Cảnh báo học vụ"],
];

/** The fee tab is listed only when there is a policy to read, the list failed to load, or it is open. */
export function profileTabs({ can, feeCount, feeFailed, activeTab, warningFlag }: {
  can: (permission: string) => boolean; feeCount: number; feeFailed: boolean; activeTab: ProfileTab; warningFlag: boolean;
}) {
  return PROFILE_TAB_NAMES
    .filter(([id]) => can(PROFILE_TAB_PERMISSION[id]))
    .filter(([id]) => id !== "fee_policies" || feeCount > 0 || feeFailed || activeTab === "fee_policies")
    .map(([id, label]) => ({ id, label, badge: id === "warnings" && warningFlag ? "!" : undefined }));
}

type ConductScores = { self?: number | null; class?: number | null; department?: number | null; recognized?: number | null; sourceTemporary?: number | null };

/** A term the School sent without any score has nothing to show. */
export function hasConductScore({ scores }: { scores: ConductScores }) {
  return [scores.self, scores.class, scores.department, scores.recognized, scores.sourceTemporary].some(score => score != null);
}
