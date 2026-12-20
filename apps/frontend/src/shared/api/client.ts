import { z } from "zod";

const readyResponseSchema = z.object({
  status: z.literal("ready"),
});

const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    request_id: z.string(),
  }),
});

const timestampSchema = z.string().datetime({ offset: true });

const loginResponseSchema = z.object({
  username: z.string(),
  expires_at: timestampSchema,
});

export const roleCodes = ["ADMIN", "FACULTY_BOARD", "SPECIALIST", "STUDENT_AFFAIRS", "ADVISOR"] as const;
export type RoleCode = (typeof roleCodes)[number];
export const roleLabels: Record<RoleCode, string> = {
  ADMIN: "Quản trị hệ thống",
  FACULTY_BOARD: "Ban chủ nhiệm Khoa",
  SPECIALIST: "Chuyên viên",
  STUDENT_AFFAIRS: "Trợ lý CTSV",
  ADVISOR: "GVCN",
};

// Permissions guarding write actions (docs/specs/13-SPEC-Access-Control-Permission-Matrix.md §2.1).
export type Permission =
  | "catalog.write"
  | "curriculum.write"
  | "students.import"
  | "students.contacts.write"
  | "students.notes.write"
  | "decisions.import"
  | "tuition.import"
  | "conduct.import"
  | "activities.import"
  | "registrations.import"
  | "scores.import"
  | "warnings.criteria.write"
  | "warnings.run"
  | "warnings.review"
  | "curriculum_progress.run"
  | "accounts.manage";

const adminSessionSchema = z.object({
  id: z.number(),
  username: z.string(),
  full_name: z.string(),
  roles: z.array(z.enum(roleCodes)),
  permissions: z.array(z.string()),
  full_scope: z.boolean(),
  must_change_password: z.boolean(),
  expires_at: timestampSchema,
});

const catalogRecordSchema = z.object({ id: z.number() }).passthrough();
const catalogPaginationSchema = z.object({
  page: z.number(),
  page_size: z.number(),
  total_count: z.number(),
});
const catalogPageSchema = z.object({
  items: z.array(catalogRecordSchema),
  pagination: catalogPaginationSchema,
});
const catalogHistoryPageSchema = z.object({
  items: z.array(z.object({
    id: z.number(),
    action: z.string(),
    before_data: z.unknown(),
    after_data: z.unknown(),
    admin_id: z.number(),
    request_id: z.string().nullable(),
    occurred_at: timestampSchema,
  })),
  pagination: catalogPaginationSchema,
});
const currentTermSchema = z.object({ item: catalogRecordSchema.nullable() });
const catalogImportSchema = z.object({
  total: z.number(),
  create: z.number(),
  unchanged: z.number(),
  errors: z.array(z.object({ row: z.number(), field: z.string(), message: z.string() })),
});

export type ReadyResponse = z.infer<typeof readyResponseSchema>;
export type AdminSession = z.infer<typeof adminSessionSchema>;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
export type CatalogRecord = z.infer<typeof catalogRecordSchema>;
export type CatalogPage = z.infer<typeof catalogPageSchema>;
export type CatalogHistoryPage = z.infer<typeof catalogHistoryPageSchema>;
export type CatalogResource =
  | "departments"
  | "majors"
  | "specializations"
  | "cohorts"
  | "student-classes"
  | "academic-years"
  | "academic-terms"
  | "graduate-levels"
  | "study-types"
  | "campuses";
export type CatalogImportResult = z.infer<typeof catalogImportSchema>;

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly requestId?: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

// A request the server refused (4xx) gets the same answer the next time; the rest may pass on retry.
export const retryQuery = (failures: number, error: Error) =>
  !(error instanceof ApiClientError && error.status !== undefined && error.status < 500) && failures < 3;

export async function fetchJSON<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiClientError("Không kết nối được tới dịch vụ.", "network_error");
  }

  const requestId = response.headers.get("X-Request-ID") ?? undefined;
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsedError = errorResponseSchema.safeParse(body);
    const apiError = parsedError.success ? parsedError.data.error : undefined;
    if (
      response.status === 401 &&
      path !== "/api/v1/auth/me" &&
      path !== "/api/v1/auth/login"
    ) {
      window.dispatchEvent(new Event("academic360:unauthorized"));
    }
    throw new ApiClientError(
      apiError?.message ?? "Đã xảy ra lỗi khi gọi dịch vụ.",
      apiError?.code ?? "request_failed",
      requestId ?? apiError?.request_id,
      response.status,
    );
  }

  const parsedBody = schema.safeParse(body);
  if (!parsedBody.success) {
    throw new ApiClientError(
      "Phản hồi từ dịch vụ không hợp lệ.",
      "invalid_response",
      requestId,
      response.status,
    );
  }
  return parsedBody.data;
}

// The file name of an attachment, preferring the UTF-8 form (filename*=utf-8''…) of RFC 6266.
export function attachmentName(disposition: string | null, fallback: string) {
  const encoded = disposition?.match(/filename\*=(?:utf-8|UTF-8)''([^;]+)/)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return fallback;
    }
  }
  return disposition?.match(/filename="?([^";]+)"?/)?.[1] ?? fallback;
}

// Downloads a file from the API with the session cookie; errors read like those of fetchJSON.
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: "same-origin" });
  } catch {
    throw new ApiClientError("Không kết nối được tới dịch vụ.", "network_error");
  }
  if (!response.ok) {
    const parsedError = errorResponseSchema.safeParse(await response.json().catch(() => null));
    const apiError = parsedError.success ? parsedError.data.error : undefined;
    if (response.status === 401) window.dispatchEvent(new Event("academic360:unauthorized"));
    throw new ApiClientError(apiError?.message ?? "Không xuất được file.", apiError?.code ?? "request_failed", apiError?.request_id, response.status);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = attachmentName(response.headers.get("Content-Disposition"), fallbackName);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function loginAdmin(credentials: {
  username: string;
  password: string;
}): Promise<LoginResponse> {
  return fetchJSON(
    "/api/v1/auth/login",
    loginResponseSchema,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
    },
  );
}

export async function getAuthProviders(): Promise<{ google: boolean }> {
  return fetchJSON("/api/v1/auth/providers", z.object({ google: z.boolean() }));
}

// Full-page navigation: the API redirects to Google and back to the app (SPEC 13 §5.4).
export const googleLoginPath = "/api/v1/auth/google/start";

export async function getCurrentAdmin(): Promise<AdminSession> {
  return fetchJSON("/api/v1/auth/me", adminSessionSchema);
}

export async function changePassword(body: { current_password: string; new_password: string }): Promise<void> {
  await fetchJSON("/api/v1/auth/change-password", z.null(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function logoutAdmin(): Promise<void> {
  let response: Response;
  try {
    response = await fetch("/api/v1/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new ApiClientError("Không kết nối được tới dịch vụ.", "network_error");
  }

  if (response.status === 204) {
    return;
  }
  const requestId = response.headers.get("X-Request-ID") ?? undefined;
  const body: unknown = await response.json().catch(() => null);
  const parsedError = errorResponseSchema.safeParse(body);
  const apiError = parsedError.success ? parsedError.data.error : undefined;
  if (response.status === 401) {
    window.dispatchEvent(new Event("academic360:unauthorized"));
  }
  throw new ApiClientError(
    apiError?.message ?? "Đã xảy ra lỗi khi đăng xuất.",
    apiError?.code ?? "request_failed",
    requestId ?? apiError?.request_id,
    response.status,
  );
}

export async function getReadiness(): Promise<ReadyResponse> {
  return fetchJSON("/health/ready", readyResponseSchema);
}

export async function getCatalogRecords(
  resource: CatalogResource,
  filters: { code?: string; name?: string; parent_id?: number; page?: number; page_size?: number } = {},
): Promise<CatalogPage> {
  const query = new URLSearchParams({ page: String(filters.page ?? 1), page_size: String(filters.page_size ?? 100) });
  if (filters.code) query.set("code", filters.code);
  if (filters.name) query.set("name", filters.name);
  if (filters.parent_id) query.set("parent_id", String(filters.parent_id));
  return fetchJSON("/api/v1/catalog/" + resource + "?" + query, catalogPageSchema);
}

export async function getCatalogRecord(resource: CatalogResource, id: number): Promise<CatalogRecord> {
  return fetchJSON("/api/v1/catalog/" + resource + "/" + id, catalogRecordSchema);
}

export async function createCatalogRecord(
  resource: CatalogResource,
  body: Record<string, unknown>,
): Promise<CatalogRecord> {
  return fetchJSON("/api/v1/catalog/" + resource, catalogRecordSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function updateCatalogRecord(
  resource: CatalogResource,
  id: number,
  body: Record<string, unknown>,
): Promise<CatalogRecord> {
  return fetchJSON("/api/v1/catalog/" + resource + "/" + id, catalogRecordSchema, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function getCatalogHistory(resource: CatalogResource, id: number): Promise<CatalogHistoryPage> {
  return fetchJSON(
    "/api/v1/catalog/" + resource + "/" + id + "/history?page=1&page_size=100",
    catalogHistoryPageSchema,
  );
}

export async function getCurrentAcademicTerm(): Promise<CatalogRecord | null> {
  const response = await fetchJSON("/api/v1/catalog/academic-terms/current", currentTermSchema);
  return response.item;
}

export async function setCurrentAcademicTerm(
  id: number,
): Promise<CatalogRecord> {
  return fetchJSON(
    "/api/v1/catalog/academic-terms/" + id + "/make-current",
    catalogRecordSchema,
    {
      method: "POST",
    },
  );
}

export async function importCatalog(
  resource: CatalogResource,
  contents: string,
  confirm: boolean,
): Promise<CatalogImportResult> {
  return fetchJSON(
    "/api/v1/catalog/" + resource + "/imports/" + (confirm ? "confirm" : "preview"),
    catalogImportSchema,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: contents },
  );
}
