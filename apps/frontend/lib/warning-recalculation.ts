/** What saving the thresholds did to the warnings of the latest finalized term; null when there is none. */
export type WarningRecalculation = {
  termId: string | null; termLabel: string | null;
  scopeCount: number; completed: number; skipped: number; failed: number; error: string | null;
} | null;

export function savedNotice(version: number, result: WarningRecalculation) {
  const saved = `Đã lưu phiên bản ${version}`;
  const fine = (message: string) => ({ message, problem: false, retryTermId: null });
  if (!result) return fine(`${saved}. Chưa có học kỳ chính nào đã chốt điểm để tính lại cảnh báo.`);
  if (result.error) {
    const what = result.termLabel ? `Cảnh báo ${result.termLabel} chưa tính lại xong` : "Chưa tính lại được cảnh báo";
    const groups = result.failed ? ` (${result.failed}/${result.scopeCount} nhóm lỗi)` : "";
    return { message: `${saved}. ${what}${groups}: ${result.error}`, problem: true, retryTermId: result.termId };
  }
  if (!result.scopeCount) return fine(`${saved}. ${result.termLabel} không có nhóm nào để tính cảnh báo.`);
  return fine(`${saved} và tính lại cảnh báo ${result.termLabel} cho ${result.completed + result.skipped} nhóm. Các học kỳ trước giữ kết quả đã lưu.`);
}

type RetryBody = {
  evaluation?: RetryBody; error?: { message?: string };
  scopeCount?: number; completed?: number; skipped?: number; failed?: number;
  results?: Array<{ status: string; errorMessage?: string }>;
};

/** The outcome after "Thử lại", from the term retry response. */
export function recalculationAfterRetry(previous: NonNullable<WarningRecalculation>, response: { ok: boolean; body: RetryBody }) {
  if (!response.ok) return { ...previous, error: response.body.error?.message || "Không tính lại được cảnh báo." };
  const { scopeCount = 0, completed = 0, skipped = 0, failed = 0, results = [] } = response.body.evaluation || response.body;
  const error = failed ? results.find((item) => item.status === "failed")?.errorMessage || "Không đánh giá được một phạm vi." : null;
  return { termId: previous.termId, termLabel: previous.termLabel, scopeCount, completed, skipped, failed, error };
}
