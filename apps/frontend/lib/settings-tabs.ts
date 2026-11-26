type Can = (permission: string) => boolean;

/** The Settings tabs and the rights that open each one. */
const TABS = [
  { id: "data", label: "Dữ liệu từ nguồn", permissions: ["data.sync"] },
  { id: "warning", label: "Cấu hình cảnh báo", permissions: ["academic_warning.policy.manage"] },
];

export const SETTINGS_PERMISSIONS = TABS.flatMap((tab) => tab.permissions);
export const DATA_TAB_HREF = "/settings?tab=data";
export const WARNING_TAB_HREF = "/settings?tab=warning";

export const settingsTabs = (can: Can) =>
  TABS.filter((tab) => tab.permissions.some(can)).map(({ id, label }) => ({ id, label }));

export const activeSettingsTab = (tabs: Array<{ id: string }>, requested: string) =>
  (tabs.find((tab) => tab.id === requested) ?? tabs[0])?.id ?? "";
