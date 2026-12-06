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
  return fine(`${saved} và tính lại cảnh báo ${result.termLabel} cho ${result.completed + result.skipped} nhóm. Kết quả các học kỳ trước không đổi.`);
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

/** The latest term still shows results of rules that have since changed; `attempt` is what "Tính lại" did. */
export function outdatedNotice(termLabel: string, attempt: WarningRecalculation) {
  if (!attempt) return { message: `Kết quả cảnh báo ${termLabel} đang tính theo quy tắc cũ.`, problem: true, canRetry: true };
  if (attempt.error) return { message: `Chưa tính lại xong cảnh báo ${termLabel}: ${attempt.error}`, problem: true, canRetry: true };
  return { message: `Đã tính lại cảnh báo ${termLabel} theo quy tắc mới cho ${attempt.completed + attempt.skipped} nhóm.`, problem: false, canRetry: false };
}
