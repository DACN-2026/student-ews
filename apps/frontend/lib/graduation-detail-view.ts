/** What the short graduation detail of one student shows, picked from the forecast and the saved rule results. */
import type { AdditionalRequirement, Course } from "@/components/graduation/ForecastDetail";

const COURSE_STATES: Record<string, string> = { failed: "Chưa đạt", no_score: "Đang học hoặc chờ điểm" };

/** The compulsory courses not passed yet, by the semester the programme plans them in; unknown ones last. */
export function missingCourseRows(courses: Course[]) {
  return courses.map(course => ({
    courseCode: course.courseCode,
    courseName: course.courseName,
    credits: course.credits,
    semesterNo: course.schedule?.semesterNo ?? course.semesterNo ?? null,
    state: COURSE_STATES[course.state] ?? "Chưa học",
  })).sort((left, right) => (left.semesterNo || 99) - (right.semesterNo || 99) || left.courseName.localeCompare(right.courseName, "vi"));
}

const OPEN_STATES: Record<string, string> = { FAIL: "Chưa đạt", PENDING: "Đang chờ", NOT_AVAILABLE: "Chưa thể đánh giá" };
// The programme rule only repeats the course and elective lists; the training score is not used.
const REPEATED_RULES = new Set(["PROGRAM_COMPLETION", "WHOLE_COURSE_TRAINING", "WHOLE_COURSE_TRAINING_CONFIG"]);

export function openConditions(requirements: AdditionalRequirement[]) {
  return requirements.filter(rule => OPEN_STATES[rule.result] && !REPEATED_RULES.has(rule.ruleCode))
    .map(rule => ({ ruleCode: rule.ruleCode, name: rule.ruleName, state: OPEN_STATES[rule.result], reason: rule.reason ?? null }));
}

export function creditsText(completed: number | null | undefined, required: number | null | undefined): string {
  if (completed == null) return "Chưa xác định";
  return required == null ? `${completed} TC` : `${completed} / ${required} TC`;
}

type ElectiveCredits = { remainingCredits: number | null; pendingCredits?: number | null };

function shortfallText(missing: number, waiting: number): string {
  if (!waiting) return `thiếu ${missing} tín chỉ`;
  const awaited = `đang chờ kết quả ${waiting} tín chỉ`;
  return missing ? `thiếu ${missing} tín chỉ, ${awaited}` : awaited;
}

/**
 * The elective credits not earned yet, telling those still missing from those only waiting for a result.
 * A result awaited in a finished group counts for nothing, so a group's own shortfall sets the floor.
 */
export function electiveShortfall<Group extends ElectiveCredits>(electives: ElectiveCredits, groups: Group[]) {
  const open = groups.filter(group => (group.remainingCredits ?? 0) > 0).map(group => {
    const waiting = Math.min(group.pendingCredits ?? 0, group.remainingCredits!);
    return { group, waiting, missing: group.remainingCredits! - waiting };
  });
  const inGroups = { missing: open.reduce((sum, item) => sum + item.missing, 0), waiting: open.reduce((sum, item) => sum + item.waiting, 0) };
  const total = electives.remainingCredits || inGroups.missing + inGroups.waiting;
  const missing = electives.remainingCredits
    ? Math.min(total, Math.max(total - (electives.pendingCredits ?? 0), inGroups.missing)) : inGroups.missing;
  const waiting = total - missing;
  const heading = !total ? (electives.remainingCredits == null ? "Chưa xác định được số tín chỉ tự chọn còn thiếu" : null)
    : !waiting ? `Còn thiếu ${missing} tín chỉ tự chọn`
    : !missing ? `Đang chờ kết quả ${waiting} tín chỉ tự chọn`
    : `Còn thiếu ${missing} tín chỉ tự chọn · đang chờ kết quả ${waiting} tín chỉ`;
  return { heading, groups: open.map(item => ({ group: item.group, text: shortfallText(item.missing, item.waiting) })) };
}

type ElectiveGroup = { status: string; requiredCredits: number | null; remainingCredits: number | null; pendingCredits?: number | null };

/** The one line on an elective group's card: credits only awaiting a result are not called missing. */
export function electiveGroupStatus(group: ElectiveGroup): { label: string; tone: "pass" | "missing" | "waiting" | "unknown" } {
  if (group.requiredCredits == null || group.remainingCredits == null) return { label: "Chưa xác định", tone: "unknown" };
  if (group.status === "PASS") return { label: "Đủ tín chỉ", tone: "pass" };
  const waiting = Math.min(group.pendingCredits ?? 0, group.remainingCredits);
  const missing = group.remainingCredits - waiting;
  const text = shortfallText(missing, waiting);
  return { label: text[0].toLocaleUpperCase("vi") + text.slice(1), tone: missing ? "missing" : "waiting" };
}

// Tên khối trong CTĐT K44, cùng nguồn với backend/lib/k44-elective-blocks.ts.
const K44_ELECTIVE_GROUP_NAMES: Record<string, string> = {
  A6: "Toán học, Tin học, Khoa học tự nhiên",
  A7: "Khoa học xã hội và Nhân văn",
  B2: "Kiến thức chuyên ngành",
  B3: "Kiến thức bổ trợ",
};

export function electiveGroupName(group: { code: string; groupCode?: string },
  replacementGroups: Array<{ block: string; blockName: string }> | undefined, programCode: string | null | undefined,
  groups: Array<{ code: string; groupCode?: string }> = []): string {
  const blockOf = (item: { code: string; groupCode?: string }) => (item.groupCode || item.code).replace(/:\d+$/, "");
  const blockCode = blockOf(group);
  const name = replacementGroups?.find(item => item.block === blockCode)?.blockName
    || (/^CQ2[2-5]CT(?:-(?:PM|MMT|KHDL))?$/i.test(programCode || "") ? K44_ELECTIVE_GROUP_NAMES[blockCode] : undefined)
    || `Nhóm tự chọn ${blockCode}`;
  // One block can hold several groups, which are only told apart by what each asks for.
  const minimum = (group.groupCode || group.code).match(/:(\d+)$/)?.[1];
  return minimum && groups.filter(item => blockOf(item) === blockCode).length > 1 ? `${name} · nhóm tối thiểu ${minimum} TC` : name;
}
