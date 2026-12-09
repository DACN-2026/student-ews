import { DownloadOutlined } from "@ant-design/icons";
import { useMutation } from "@tanstack/react-query";
import { Button, Space, Typography } from "antd";
import { downloadFile } from "../../shared/api/client";

// Exports the data on screen as Excel with the same parameters (SPEC 16), or a Word report (SPEC 22);
// the server logs each export.
export default function ExportButton({ path, params, label = "Xuất Excel", fallbackName = "bao-cao.xlsx" }: { path: string; params: URLSearchParams; label?: string; fallbackName?: string }) {
  const download = useMutation({ mutationFn: () => downloadFile(`/api/v1${path}?${params}`, fallbackName) });
  return <Space size="small" wrap>
    <Button icon={<DownloadOutlined />} loading={download.isPending} onClick={() => download.mutate()}>{label}</Button>
    {download.isError && <Typography.Text type="danger">{download.error.message}</Typography.Text>}
  </Space>;
}
