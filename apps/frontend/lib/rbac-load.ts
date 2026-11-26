const SOURCES = {
  users: ["/api/v1/rbac/users", "tài khoản"],
  roles: ["/api/v1/rbac/roles", "vai trò"],
  permissions: ["/api/v1/rbac/permissions", "quyền hạn"],
  advisors: ["/api/v1/rbac/advisors", "phân công cố vấn"],
  classes: ["/api/v1/classes", "lớp học"],
  years: ["/api/v1/academic-years", "năm học"],
} as const;

export type RbacResource = keyof typeof SOURCES;

/** Loads each list on its own, so a failed request is reported rather than shown as an empty list. */
export async function loadRbacData<T = never>(fetcher: (url: string) => Promise<Response>) {
  const keys = Object.keys(SOURCES) as RbacResource[];
  const lists = await Promise.all(keys.map(async key => {
    try {
      const response = await fetcher(SOURCES[key][0]);
      if (!response.ok) return null;
      const body = await response.json();
      const items = Array.isArray(body?.items) ? body.items : body;
      return Array.isArray(items) ? items as T[] : null;
    } catch {
      return null;
    }
  }));
  const data: Partial<Record<RbacResource, T[]>> = {};
  const failed: RbacResource[] = [];
  keys.forEach((key, index) => {
    const list = lists[index];
    if (list) data[key] = list;
    else failed.push(key);
  });
  return { data, failed };
}

export function loadFailureMessage(failed: RbacResource[]) {
  return failed.length ? `Chưa tải được: ${failed.map(key => SOURCES[key][1]).join(", ")}. Số liệu trên trang có thể thiếu.` : "";
}
