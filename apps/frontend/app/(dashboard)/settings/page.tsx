"use client";

import { useEffect, useState } from "react";
import DataSyncPanel from "@/components/settings/DataSyncPanel";
import EarlyWarningSettingsPage from "@/components/settings/EarlyWarningSettingsPage";
import EvaluationPanel from "@/components/settings/EvaluationPanel";
import ForbiddenState from "@/components/ui/ForbiddenState";
import LoadingState from "@/components/ui/LoadingState";
import Tabs from "@/components/ui/Tabs";
import { activeSettingsTab, settingsTabs, SETTINGS_PERMISSIONS } from "@/lib/settings-tabs";
import { useAuthStore } from "@/stores/authStore";

const PANELS: Record<string, () => React.ReactNode> = {
  data: () => <DataSyncPanel />,
  warning: () => <EarlyWarningSettingsPage />,
  evaluation: () => <EvaluationPanel />,
};

export default function SettingsPage() {
  const { can, status } = useAuthStore();
  const [chosen, setChosen] = useState("");
  // Other pages link straight to a tab with ?tab=.
  useEffect(() => {
    queueMicrotask(() => setChosen(new URLSearchParams(window.location.search).get("tab") || ""));
  }, []);

  if (status === "loading" || status === "idle") return <div className="mx-auto max-w-6xl p-4 sm:p-6"><LoadingState variant="page" label="Đang tải cấu hình…" /></div>;
  const tabs = settingsTabs(can);
  if (!tabs.length) return <ForbiddenState requiredPermission={SETTINGS_PERMISSIONS} />;
  const active = activeSettingsTab(tabs, chosen);

  return <>
    {tabs.length > 1 && <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
      <Tabs tabs={tabs} activeTab={active} onChange={setChosen} />
    </div>}
    {/* All stay mounted so unsaved thresholds survive a look at another tab. */}
    {tabs.map((tab) => <div key={tab.id} hidden={tab.id !== active}>{PANELS[tab.id]()}</div>)}
  </>;
}
