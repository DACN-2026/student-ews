"use client";

import { useState } from "react";
import DataSyncPanel from "@/components/settings/DataSyncPanel";
import EarlyWarningSettingsPage from "@/components/settings/EarlyWarningSettingsPage";
import Tabs from "@/components/ui/Tabs";
import { useAuthStore } from "@/stores/authStore";

export default function SettingsPage() {
  const { can } = useAuthStore();
  const [tab, setTab] = useState("data");
  if (!can("data.sync")) return <EarlyWarningSettingsPage />;
  if (!can("academic_warning.policy.manage")) return <DataSyncPanel />;
  return <>
    <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
      <Tabs tabs={[{ id: "data", label: "Dữ liệu từ nguồn" }, { id: "warning", label: "Cấu hình cảnh báo" }]} activeTab={tab} onChange={setTab} />
    </div>
    {/* Both stay mounted so unsaved thresholds survive a look at the other tab. */}
    <div hidden={tab !== "data"}><DataSyncPanel /></div>
    <div hidden={tab !== "warning"}><EarlyWarningSettingsPage /></div>
  </>;
}
