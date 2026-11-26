/** Only the warning flag is known here, so any other decision gets a neutral label. */
export const decisionKindLabel = (isAcademicWarning?: boolean) => isAcademicWarning ? "⚠️ Cảnh báo học vụ" : "Quyết định khác";
