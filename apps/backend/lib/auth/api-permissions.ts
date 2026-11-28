export function requiredPermission(pathname: string, method: string): string | string[] | null {
  if (pathname.startsWith("/api/v1/rbac/users")) return "user.manage";
  if (pathname.startsWith("/api/v1/rbac/roles") || pathname.startsWith("/api/v1/rbac/permissions")) {
    return "role.manage";
  }
  if (
    pathname.startsWith("/api/v1/rbac/advisors") ||
    pathname.startsWith("/api/v1/rbac/advisor-assignments")
  ) return "advisor_assignment.manage";

  if (pathname.startsWith("/api/v1/sync")) {
    // Every signed-in user sees when the data was last updated; the rest is for whoever may update it.
    return pathname === "/api/v1/sync/status" && ["GET", "HEAD"].includes(method) ? null : "data.sync";
  }

  // School data is read-only: every other method is denied unless the caller may finalize term grades.
  if (/^\/api\/v1\/(students|grades|decisions|decision-types|fee-policies|fee-policy-types|classes|cohorts|courses|academic-years|training-programs)(\/|$)/.test(pathname)
    && !["GET", "HEAD", "OPTIONS"].includes(method)) return "academic_term.manage";

  if (pathname.startsWith("/api/v1/students")) {
    if (pathname.includes("/grades")) return pathname.includes("/export") ? "grade.export" : "grade.read";
    if (pathname.endsWith("/timeline")) return "grade.read";
    if (pathname.includes("/decisions")) return pathname.includes("/export") ? "decision.export" : "decision.read";
    if (pathname.includes("/fee-policies")) return pathname.includes("/export") ? "fee_policy.export" : "fee_policy.read";
    return pathname.includes("/export") ? "student.export" : "student.read";
  }
  if (pathname.startsWith("/api/v1/grades")) return "grade.read";
  if (pathname.startsWith("/api/v1/decisions") || pathname.startsWith("/api/v1/decision-types")) return "decision.read";
  if (pathname.startsWith("/api/v1/fee-policies") || pathname.startsWith("/api/v1/fee-policy-types")) return "fee_policy.read";
  if (pathname.startsWith("/api/v1/classes") || pathname.startsWith("/api/v1/cohorts")) return ["student.read", "progress.read"];
  if (
    pathname.startsWith("/api/v1/academic-years") ||
    pathname.startsWith("/api/v1/courses") ||
    pathname.startsWith("/api/v1/training-programs")
  ) return ["academic_term.manage", "progress.read", "student.read"];
  if (pathname.startsWith("/api/v1/training-progress")) {
    if (
      pathname.includes("/calculate") ||
      ((pathname.includes("/completion/runs") || pathname.includes("/completion-runs")) && method === "POST")
    ) {
      return "progress.calculate";
    }
    if (method !== "GET") return "progress.plan.manage";
    return "progress.read";
  }
  if (pathname.startsWith("/api/v1/graduation-evaluations")) {
    if (pathname.includes("/export")) return "graduation.export";
    if (pathname.endsWith("/preview")) return "graduation.read";
    if (pathname.endsWith("/groups")) return "graduation.evaluate";
    if (method === "POST") return "graduation.evaluate";
    return "graduation.read";
  }
  if (pathname.startsWith("/api/v1/academic-warnings")) {
    if (/\/runs\/[^/]+\/export$/.test(pathname)) return "report.export";
    if (pathname.includes("/students/") && pathname.endsWith("/standing") && method === "POST") return "academic_warning.action.update";
    if (pathname === "/api/v1/academic-warnings/policies/early-warning") return "academic_warning.policy.manage";
    if (pathname.includes("/policies") && method !== "GET") return "academic_warning.policy.manage";
    if (pathname.endsWith("/reconcile") && method === "POST") return "academic_warning.calculate";
    if (pathname.includes("/terms/") && pathname.endsWith("/retry") && method === "POST") {
      return "academic_warning.calculate";
    }
    if (pathname.includes("/runs") && method === "POST") return "academic_warning.calculate";
    if (pathname.includes("/interventions/")) {
      if (pathname.includes("/assignment") && (method === "PATCH" || method === "PUT")) {
        return "academic_warning.case.assign";
      }
      if (pathname.includes("/activities") && method === "POST") return "academic_warning.action.create";
      if (pathname === "/api/v1/academic-warnings/interventions/close" && method === "POST") return "academic_warning.action.update";
      if ((pathname.includes("/status") || pathname.includes("/follow-up")) && (method === "PATCH" || method === "PUT")) {
        return "academic_warning.action.update";
      }
    }
    if (pathname.includes("/actions") && method === "POST") return "academic_warning.action.create";
    if (pathname.includes("/actions") && (method === "PATCH" || method === "PUT")) {
      return "academic_warning.action.update";
    }
    return "academic_warning.read";
  }
  if (pathname.startsWith("/api/v1/academic-context")) return ["progress.read", "student.read", "academic_warning.read", "graduation.read"];
  if (pathname.startsWith("/api/v1/reports/export")) return "report.export";
  if (pathname.startsWith("/api/v1/dashboard")) return null;
  return null;
}
