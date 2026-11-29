"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { downloadFile } from "@/lib/download-file";

/** Downloads through the API client, so an expired session renews itself and a refusal shows its reason. */
export default function DownloadButton({ path, fileName, className = "", children }: { path: string; fileName: string; className?: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await downloadFile(path, fileName);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Không tải được tệp.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" disabled={busy} onClick={() => void download()} className={`cursor-pointer disabled:cursor-wait disabled:opacity-60 ${className}`}>
      <Download size={13} />{busy ? "Đang tạo..." : children}
    </button>
  );
}
