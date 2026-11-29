import { apiFetch } from "./api-client";
import { readApiJson } from "./api-data";

/** Saves a file the API builds. A refusal comes back as the server's own reason. */
export async function downloadFile(path: string, fallbackName: string) {
  const response = await apiFetch(path);
  if (!response.ok) await readApiJson(response);
  const named = /filename="?([^";]+)"?/.exec(response.headers.get("content-disposition") || "")?.[1];
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = named || fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
