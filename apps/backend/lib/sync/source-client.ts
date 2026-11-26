import { ApiError } from "../utils/api-error";

export const SOURCE_ENDPOINTS = ["LayDanhSachSinhVienTheoLop", "LayDanhSachHocPhanTheoCTDT", "LayBangDiemSinhVien",
  "LayDanhSachQuyetDinh", "LayDanhSachMienGiamHocPhi", "LayBangDiemRenLuyenTheoLop"] as const;
export type SourceEndpoint = typeof SOURCE_ENDPOINTS[number];
export type SourceCall = (endpoint: SourceEndpoint, body: Record<string, string>) => Promise<unknown>;
export type SourceConfig = { baseUrl: string; apiKey: string; retryDelayMs?: number };

/** The source answers 404 for a class code it does not know. It publishes no list of classes. */
export const NO_SUCH_CLASS = Symbol("no such class");

const DEFAULT_BASE_URL = "https://quan-ly-dao-tao-api.nguyentronghieu.io.vn/api/v1";

/** The key is read from the environment only; it is never discovered elsewhere. */
export function sourceConfig(env: NodeJS.ProcessEnv): SourceConfig {
  const apiKey = env.APIDOG_SOURCE_API_KEY?.trim();
  if (!apiKey) throw new ApiError("Chưa cấu hình khoá truy cập nguồn dữ liệu (APIDOG_SOURCE_API_KEY).", "SYNC_SOURCE_NOT_CONFIGURED", 422);
  return { baseUrl: (env.SOURCE_API_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, ""), apiKey };
}

export function createSourceCall(config: SourceConfig, fetchImpl: typeof fetch = fetch): SourceCall {
  // Whatever a failing server or library says, the key never leaves this function in an error.
  const redact = (text: string) => text.split(config.apiKey).join("***");
  return async (endpoint, body) => {
    let failure = "";
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const response = await fetchImpl(`${config.baseUrl}/${endpoint}`, { method: "POST",
          headers: { "Content-Type": "application/json", "X-API-KEY": config.apiKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
        if (response.status === 404 && endpoint === "LayDanhSachSinhVienTheoLop") return NO_SUCH_CLASS;
        if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
        const payload = await response.json() as { ok?: boolean; body?: unknown } | null;
        if (!payload || payload.ok !== true) throw new Error("the source reported an unsuccessful result");
        return payload.body;
      } catch (error) {
        failure = redact(error instanceof Error ? error.message : String(error));
        if (attempt < 4) await new Promise(resolve => setTimeout(resolve, (config.retryDelayMs ?? 400) * attempt));
      }
    }
    throw new ApiError(`Không lấy được dữ liệu nguồn (${endpoint}): ${failure}`, "SYNC_SOURCE_FAILED", 502);
  };
}
