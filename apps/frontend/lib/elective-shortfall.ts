type ElectiveBlock = {
  code: string;
  requiredCredits: number | null;
  passedCredits?: number;
  extraCredits: number;
  dueShortfallCredits?: number;
  dueSemesterNo?: number | null;
};

/** Block names as the K44 curriculum table gives them. */
const BLOCK_NAMES: Record<string, string> = {
  A6: "Toán học, Tin học, KH Tự nhiên",
  A7: "Khoa học xã hội và Nhân văn",
  B2: "Kiến thức chuyên ngành",
  B3: "Kiến thức bổ trợ",
};

export function electiveBlockLabel(code: string): string {
  const key = code.split(":")[0];
  return BLOCK_NAMES[key] ? `${key} · ${BLOCK_NAMES[key]}` : code;
}

/** Blocks whose minimum has fallen due and is not met: these make up the "thiếu TC tự chọn" figure. */
export function dueElectiveShortfalls(groups?: ElectiveBlock[]) {
  return (groups ?? [])
    .filter((group) => (group.dueShortfallCredits ?? 0) > 0 && group.requiredCredits !== null)
    .map((group) => ({
      label: electiveBlockLabel(group.code),
      requiredCredits: group.requiredCredits as number,
      passedCredits: group.passedCredits ?? 0,
      shortCredits: group.dueShortfallCredits as number,
      dueSemesterNo: group.dueSemesterNo ?? null,
    }));
}

/** Credits passed beyond a block's minimum. They count toward the plan total but never make up for another block. */
export function surplusInOtherBlocks(groups?: ElectiveBlock[]): number {
  return (groups ?? []).reduce((sum, group) => sum + (group.extraCredits ?? 0), 0);
}
