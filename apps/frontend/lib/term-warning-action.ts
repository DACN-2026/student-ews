/** The one action of a main term: finalizing its grades, or working its warnings out again. */
export function termWarningAction(label: string, finalized: boolean) {
  const button = finalized ? "Tính lại cảnh báo" : "Chốt điểm";
  return {
    button,
    confirm: finalized
      ? `Tính lại cảnh báo ${label} từ dữ liệu hiện có? Việc này có thể mất vài phút.`
      : `Xác nhận đã chốt điểm ${label}? Hệ thống sẽ tự động chạy cảnh báo học tập cho toàn bộ phạm vi áp dụng.`,
    done({ scopeCount = 0, failed = 0 }: { scopeCount?: number; failed?: number }) {
      if (failed) return `${finalized ? "Còn" : "Đã chốt điểm. Còn"} ${failed}/${scopeCount} nhóm chưa tính được cảnh báo ${label}; bấm “Tính lại cảnh báo” ở học kỳ này.`;
      return finalized ? `Đã tính lại cảnh báo ${label} cho ${scopeCount} nhóm.` : `Đã chốt điểm ${label} và đánh giá cảnh báo cho ${scopeCount} nhóm.`;
    },
  };
}
