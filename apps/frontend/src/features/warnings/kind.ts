import { createContext, useContext } from "react";
import { criterionNames, criterionRule, levelRanges, levels, scoreHelp, warningApi, type Criterion } from "./api";

type Rule = Pick<Criterion, "criterion_type" | "params">;

// What differs between the academic and the conduct warnings. The components they share read it
// from the context, so both look and behave the same.
export type WarningKind = {
  id: "academic" | "conduct";
  queryKey: "academic-warnings" | "conduct-warnings";
  api: ReturnType<typeof warningApi>;
  levels: { label: string }[];
  criterionNames: Record<string, string>;
  criterionRule: (criterion: Rule) => string;
  // The ranges of levels 1–3; an empty one is a level the criterion never gives.
  levelRanges: (criterion: Rule) => string[];
  listPath: string;
  setsPath: (id?: number) => string;
  hasOfficialWarning: boolean;
  scoreHelp: string;
  // What level 4 means, said on a criteria set's page.
  levelHelp: string;
};

export const academicKind: WarningKind = {
  id: "academic",
  queryKey: "academic-warnings",
  api: warningApi("academic-warnings"),
  levels,
  criterionNames,
  criterionRule,
  levelRanges,
  listPath: "/canh-bao-hoc-tap",
  setsPath: (id) => "/bo-tieu-chi-canh-bao" + (id ? `/${id}` : ""),
  hasOfficialWarning: true,
  scoreHelp,
  levelHelp: "Mỗi tiêu chí xếp sinh viên vào 5 mức; mức Vi phạm là đúng điều kiện cảnh báo của quy chế. Mức của sinh viên là mức cao nhất trong các tiêu chí đang bật.",
};

const consecutive = "CONSECUTIVE_WEAK_CONDUCT";

// Every conduct criterion calls a score below "min" weak (Quyết định 99, Thông tư 40).
function conductRule({ criterion_type, params }: Rule) {
  const min = typeof params.min === "number" ? String(params.min) : "?";
  switch (criterion_type) {
    case "TERM_CONDUCT_SCORE": return `Điểm học kỳ dưới ${min}`;
    case "YEAR_CONDUCT_SCORE": return `Điểm năm học dưới ${min}`;
    case "CUMULATIVE_CONDUCT_SCORE": return `Điểm toàn khóa dưới ${min}`;
    case consecutive: return `Từ 2 học kỳ chính liên tiếp dưới ${min}`;
  }
  return "";
}

function conductRanges({ criterion_type, params }: Rule) {
  // Consecutive weak terms have one level below Loại yếu: Nguy cơ, after a single weak term.
  if (criterion_type === consecutive) return ["", "", `1 học kỳ dưới ${typeof params.min === "number" ? params.min : "?"}`];
  if (!Array.isArray(params.level_margins)) return [];
  return params.level_margins.map((margin) => `dưới ngưỡng + ${String(margin)}`);
}

// The levels a list can be filtered to for one conduct criterion, highest first.
export const conductCriterionLevels = (type: string) => type === consecutive ? [4, 3] : [4, 3, 2, 1];
// Summer terms are never judged (Quyết định 99, Điều 11.1).
export const isConductTerm = (term: Record<string, unknown>) => term.code !== "HK03";

export const conductKind: WarningKind = {
  id: "conduct",
  queryKey: "conduct-warnings",
  api: warningApi("conduct-warnings"),
  levels: [...levels.slice(0, 4), { label: "Loại yếu" }],
  criterionNames: {
    TERM_CONDUCT_SCORE: "Điểm học kỳ",
    YEAR_CONDUCT_SCORE: "Điểm năm học",
    CUMULATIVE_CONDUCT_SCORE: "Điểm toàn khóa",
    [consecutive]: "Yếu, kém liên tiếp",
  },
  criterionRule: conductRule,
  levelRanges: conductRanges,
  listPath: "/canh-bao-ren-luyen",
  setsPath: (id) => (id ? `/bo-tieu-chi-canh-bao/ren-luyen/${id}` : "/bo-tieu-chi-canh-bao?tab=ren-luyen"),
  hasOfficialWarning: false,
  scoreHelp: "Vị trí của sinh viên giữa các mốc mức, không phải xác suất xếp loại yếu: 80% là ngưỡng quy chế, mỗi mức rộng 20 điểm. Chỉ số chung là chỉ số cao nhất trong các tiêu chí.",
  levelHelp: "Mỗi tiêu chí xếp sinh viên vào 5 mức; mức Loại yếu là đúng điều kiện xếp loại yếu, kém của quy chế. Mức của sinh viên là mức cao nhất trong các tiêu chí đang bật.",
};

export const WarningKindContext = createContext<WarningKind>(academicKind);
export const useWarningKind = () => useContext(WarningKindContext);
