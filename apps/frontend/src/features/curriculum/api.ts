import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

export type Item = {
  theory_periods?: number | null;
  practice_periods?: number | null;
  theory_credits?: number | null;
  practice_credits?: number | null;
  exercise_credits?: number | null;
  major_assignment_credits?: number | null;
  continuous_assessment_percent?: number | null;
  final_exam_percent?: number | null;
  credits_counted_toward_graduation?: number | null;
  exam_format?: string;
  department_code?: string;
  academic_year?: string;
  term_code?: string;
  position: number;
  row_type?: string;
  member_codes?: string[];
  selection_group?: string;
  registration_rule?: string;
  registration_note?: string;
  semester: number;
  course_code: string;
  course_name: string;
  credits: number;
  requirement: string;
  block_code?: string;
  track?: string;
  is_non_accumulating: boolean;
  origin: string;
};
export type Block = {
  code: string;
  parent?: string;
  name: string;
  required_credits: number | null;
  is_non_accumulating: boolean;
};
export type Selection = {
  code: string;
  name?: string;
  group_type?: string;
  minimum_credits: number | null;
  semester?: number;
  block_code?: string;
  track?: string;
  eligible_course_codes: string[];
};
export type Document = {
  plan_track?: string;
  semester?: number;
  academic_year?: string;
  term_code?: string;
  schema_version: string;
  kind: string;
  code: string;
  name: string;
  semester_count: number;
  duration_years: number;
  graduation_credits: number | null;
  strategy: string;
  replacement_semesters: number[] | null;
  // A specialized curriculum cloned from its common part records the common part's code and revision.
  base_code?: string;
  base_revision?: number;
  // A plan copied from another curriculum's plan records its source (SPEC 19).
  cloned_from?: { id: number; code: string; version: number; revision: number };
  framework_evidence: string;
  framework_track?: string;
  items: Item[];
  blocks: Block[];
  selection_groups: Selection[];
  semester_summaries: Record<string, unknown>[];
};
export type Version = {
  id: number;
  kind: string;
  code: string;
  name: string;
  version: number;
  revision: number;
  status: string;
  major_id: number | null;
  cohort_id: number | null;
  specialization_id: number | null;
  framework_id: number | null;
  base_id: number | null;
  academic_term_id?: number | null;
  document: Document;
};
export type Issue = {
  key: string;
  severity: string;
  message: string;
  position: number;
  status: string;
  reason?: string;
};
export type Totals = {
  offered: number;
  required: number;
  elective_offered: number;
  non_accumulating: number;
  required_to_select: number | null;
  to_register: number;
  to_register_non_accumulating: number;
  mandatory_elective: number;
};
export type PlanMatch = {
  item_index: number;
  status: string;
  method: string;
  applied_item_ids: number[];
  applied_courses: string[];
  mapping_types: string[];
  evidence: string;
  message: string;
};
export type Detail = {
  plan_matches?: PlanMatch[];
  version: Version;
  document: Document;
  issues: Issue[];
  totals: Totals;
  mappings: {
    item_index: number;
    // ADDITION maps to a framework elective group instead of a course row.
    framework_item_id: number | null;
    framework_selection_code?: string | null;
    mapping_type: string;
    status: string;
    evidence: string;
  }[];
};
export type ImportRequest = {
  part_only?: boolean;
  // With base_id: copy the common part again into a specialized curriculum (SPEC 18).
  clone?: boolean;
  kind: string;
  track: string;
  source?: unknown;
  source_text?: string;
  major_id?: number;
  cohort_id?: number;
  specialization_id?: number;
  framework_id?: number;
  base_id?: number;
  academic_term_id?: number;
  target_id?: number;
  expected_revision?: number;
  preview_token?: string;
  idempotency_key?: string;
};
export type Preview = {
  document: Document;
  issues: Issue[];
  totals: Totals;
  preview_token: string;
  can_commit: boolean;
};
const prefix = "/api/v1/curriculum";
const documentSchema = z
  .object({
    schema_version: z.string(),
    kind: z.string(),
    code: z.string(),
    name: z.string(),
    items: z.array(z.object({ course_code: z.string() }).passthrough()),
  })
  .passthrough();
const versionSchema = z
  .object({
    id: z.number(),
    kind: z.string(),
    code: z.string(),
    name: z.string(),
    status: z.string(),
    version: z.number(),
    revision: z.number(),
    document: documentSchema,
  })
  .passthrough();
const planMatchSchema = z.object({
  item_index: z.number(),
  status: z.string(),
  method: z.string(),
  applied_item_ids: z.array(z.number()),
  applied_courses: z.array(z.string()),
  mapping_types: z.array(z.string()),
  evidence: z.string(),
  message: z.string(),
});
const detailSchema = z.object({
  plan_matches: z.array(planMatchSchema).default([]),
  version: versionSchema,
  document: documentSchema,
  issues: z.array(
    z.object({
      key: z.string(),
      severity: z.string(),
      message: z.string(),
      status: z.string(),
      position: z.number(),
    }),
  ),
  totals: z.object({
    offered: z.number(),
    required: z.number(),
    elective_offered: z.number(),
    non_accumulating: z.number(),
    required_to_select: z.number().nullable(),
    to_register: z.number().default(0),
    to_register_non_accumulating: z.number().default(0),
    mandatory_elective: z.number().default(0),
  }),
  mappings: z.array(
    z.object({
      item_index: z.number(),
      framework_item_id: z.number().nullable(),
      framework_selection_code: z.string().nullable().default(null),
      mapping_type: z.string(),
      status: z.string(),
      evidence: z.string(),
    }),
  ),
});
export async function listVersions(
  kind = "",
  page = 1,
): Promise<{ items: Version[]; pagination: { total_count: number } }> {
  const result = await fetchJSON(
    `${prefix}/versions?kind=${kind}&page=${page}&page_size=100`,
    z.object({
      items: z.array(versionSchema),
      pagination: z.object({ total_count: z.number() }),
    }),
  );
  return result as unknown as {
    items: Version[];
    pagination: { total_count: number };
  };
}
export async function allVersions(): Promise<Version[]> {
  const result: Version[] = [];
  let page = 1;
  for (;;) {
    const batch = await listVersions("", page++);
    result.push(...batch.items);
    if (result.length >= batch.pagination.total_count) return result;
  }
}
export async function getVersion(id: number): Promise<Detail> {
  return (await fetchJSON(
    `${prefix}/versions/${id}`,
    detailSchema,
  )) as unknown as Detail;
}
export async function previewImport(body: ImportRequest): Promise<Preview> {
  return (await fetchJSON(
    `${prefix}/imports/preview`,
    z.object({
      document: documentSchema,
      issues: detailSchema.shape.issues,
      totals: detailSchema.shape.totals,
      preview_token: z.string(),
      can_commit: z.boolean(),
    }),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  )) as unknown as Preview;
}
export async function commitImport(body: ImportRequest): Promise<Detail> {
  return (await fetchJSON(`${prefix}/imports/commit`, detailSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })) as unknown as Detail;
}
export async function act(
  id: number,
  body: Record<string, unknown>,
): Promise<Detail> {
  return (await fetchJSON(`${prefix}/versions/${id}/actions`, detailSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })) as unknown as Detail;
}
export type Target = {
  id: number;
  position: number;
  course_code: string;
  course_name: string;
  credits: string;
  track: string | null;
};
export const getTargets = (id: number) =>
  fetchJSON(
    `${prefix}/versions/${id}/items`,
    z.array(
      z.object({
        id: z.number(),
        position: z.number(),
        course_code: z.string(),
        course_name: z.string(),
        credits: z.union([z.number(), z.string()]),
        track: z.string().nullable(),
      }),
    ),
  );
export const getHistory = (id: number) =>
  fetchJSON(
    `${prefix}/versions/${id}/history`,
    z.array(
      z
        .object({
          id: z.number(),
          action: z.string(),
          admin_id: z.number(),
          actor_name: z.string().nullish(),
          occurred_at: z.string(),
        })
        .passthrough(),
    ),
  );
export const getDiff = (id: number, other: number) =>
  fetchJSON(
    `${prefix}/versions/${id}/diff?other_id=${other}`,
    z.array(
      z.object({
        change: z.string(),
        before: z.unknown().optional(),
        after: z.unknown().optional(),
      }),
    ),
  );
export const getSuggestions = (id: number) =>
  fetchJSON(
    `${prefix}/versions/${id}/suggestions`,
    z.array(
      z.object({
        item_index: z.number(),
        framework_item_id: z.number(),
        framework_course_code: z.string(),
        framework_course_name: z.string(),
        status: z.string(),
      }),
    ),
  );

export type PlanTerm = {
  version_id: number;
  code: string;
  status: string;
  semester: number;
  academic_year: string;
  term_code: string;
  plan_track: string;
  totals: Totals;
};
export type PlanOverviewResult = {
  parts: Version[];
  terms: PlanTerm[];
  document: Document;
  totals: Totals;
  matches: PlanMatch[];
  issues: Issue[];
};
export async function getPlanOverview(
  majorID: number,
  cohortID: number,
  specializationID: number,
): Promise<PlanOverviewResult> {
  return (await fetchJSON(
    `${prefix}/plans/overview?major_id=${majorID}&cohort_id=${cohortID}&specialization_id=${specializationID}`,
    z.object({
      parts: z.array(versionSchema),
      terms: z.array(
        z.object({
          version_id: z.number(),
          code: z.string(),
          status: z.string(),
          semester: z.number(),
          academic_year: z.string(),
          term_code: z.string(),
          plan_track: z.string(),
          totals: detailSchema.shape.totals,
        }),
      ),
      document: documentSchema,
      totals: detailSchema.shape.totals,
      issues: detailSchema.shape.issues,
      matches: z.array(planMatchSchema),
    }),
  )) as unknown as PlanOverviewResult;
}

export type PlanImportRequest = {
  source_text: string;
  common_base_id: number;
  software_base_id: number;
  network_base_id: number;
  // Plans of the file to save; the others are only previewed (SPEC 19).
  selected_codes?: string[];
  preview_token?: string;
  idempotency_key?: string;
};
export type PlanImportResult = {
  plans: {
    code: string;
    name: string;
    semester: number;
    academic_year: string;
    term_code: string;
    plan_track: string;
    rows: number;
    action: string;
    version_id?: number;
    totals: Totals;
    issues: Issue[];
    can_import: boolean;
    selected?: boolean;
  }[];
  skipped_rows: number;
  preview_token: string;
  can_commit: boolean;
  confirmed: boolean;
};
const planImportSchema = z.object({
  plans: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      semester: z.number(),
      academic_year: z.string(),
      term_code: z.string(),
      plan_track: z.string(),
      rows: z.number(),
      action: z.string(),
      version_id: z.number().optional(),
      totals: detailSchema.shape.totals,
      issues: detailSchema.shape.issues,
      can_import: z.boolean(),
      selected: z.boolean().default(false),
    }),
  ),
  skipped_rows: z.number(),
  preview_token: z.string(),
  can_commit: z.boolean(),
  confirmed: z.boolean(),
});
const postPlanImport = async (action: string, body: PlanImportRequest) =>
  (await fetchJSON(`${prefix}/plans/imports/${action}`, planImportSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })) as unknown as PlanImportResult;
export const previewPlanImport = (body: PlanImportRequest) =>
  postPlanImport("preview", body);
export const commitPlanImport = (body: PlanImportRequest) =>
  postPlanImport("commit", body);

// Every plan that is not archived with its reconciliation and issue counts, and the published
// applied curricula they belong to (SPEC 20).
export type PlanStatus = {
  version_id: number;
  code: string;
  name: string;
  version: number;
  status: string;
  major_id: number | null;
  cohort_id: number | null;
  specialization_id: number | null;
  base_id: number | null;
  base_current: boolean;
  semester: number;
  academic_year: string;
  term_code: string;
  plan_track: string;
  rows: number;
  totals: Totals;
  matches: Record<string, number>;
  unreconciled: number;
  blockers: number;
  open_warnings: number;
  source_mismatch: boolean;
  cloned_from: { id: number; code: string; version: number; revision: number } | null;
};
export type PlanCurriculum = {
  id: number;
  code: string;
  version: number;
  major_id: number | null;
  cohort_id: number | null;
  specialization_id: number | null;
  semester_count: number;
  graduation_credits: number | null;
};
export type PlanSummaryReport = { plans: PlanStatus[]; curricula: PlanCurriculum[] };
const nullableID = z.number().nullable();
export const getPlanSummary = async (): Promise<PlanSummaryReport> =>
  (await fetchJSON(
    `${prefix}/plans/summary`,
    z.object({
      plans: z.array(
        z
          .object({
            version_id: z.number(),
            code: z.string(),
            status: z.string(),
            cohort_id: nullableID,
            specialization_id: nullableID,
            base_id: nullableID,
            semester: z.number(),
            totals: detailSchema.shape.totals,
            matches: z.record(z.string(), z.number()),
            unreconciled: z.number(),
            blockers: z.number(),
            open_warnings: z.number(),
          })
          .passthrough(),
      ),
      curricula: z.array(
        z
          .object({
            id: z.number(),
            code: z.string(),
            cohort_id: nullableID,
            specialization_id: nullableID,
            semester_count: z.number(),
            graduation_credits: z.number().nullable(),
          })
          .passthrough(),
      ),
    }),
  )) as unknown as PlanSummaryReport;

// Copies plans of other curricula into one published applied curriculum as drafts (SPEC 19).
export type PlanCloneRequest = {
  target_id: number;
  source_ids: number[];
  preview_token?: string;
  idempotency_key?: string;
};
const postPlanClone = async (action: string, body: PlanCloneRequest) =>
  (await fetchJSON(`${prefix}/plans/clones/${action}`, planImportSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })) as unknown as PlanImportResult;
export const previewPlanClone = (body: PlanCloneRequest) =>
  postPlanClone("preview", body);
export const commitPlanClone = (body: PlanCloneRequest) =>
  postPlanClone("commit", body);

export type CoverageReconciliation = {
  total: number;
  approved: number;
  stale: number;
  proposed: number;
  rejected: number;
  unreviewed: number;
  quick_candidates: number;
  by_type: Record<string, number>;
  by_semester: {
    semester: number;
    approved: number;
    stale: number;
    proposed: number;
    rejected: number;
    unreviewed: number;
  }[];
  differences: {
    position: number;
    course_code: string;
    course_name: string;
    credits: number;
    framework_course_code: string;
    framework_course_name: string;
    framework_credits: number;
    code_differs: boolean;
    name_differs: boolean;
    credits_differ: boolean;
  }[];
};
export type BlockProgress = {
  code: string;
  parent?: string;
  name: string;
  is_non_accumulating: boolean;
  is_out_of_scope: boolean;
  target_credits: number;
  covered_credits: number;
  potential_credits: number;
  required_courses: number;
  required_covered: number;
  courses?: BlockCourse[];
};
export type BlockCourse = {
  course_code: string;
  course_name: string;
  credits: number;
  is_elective: boolean;
  is_covered: boolean;
  is_proposed: boolean;
  is_addition: boolean;
};
export type SelectionProgress = {
  code: string;
  name?: string;
  block_code?: string;
  track?: string;
  minimum_credits: number | null;
  covered_credits: number;
  potential_credits: number;
  eligible_courses: number;
  courses: {
    course_code: string;
    course_name: string;
    credits: number;
    is_addition: boolean;
  }[];
};
export type Coverage = {
  status: string;
  framework: {
    id: number;
    code: string;
    name: string;
    version: number;
    graduation_credits: number | null;
  } | null;
  track: string;
  // The common part a specialized curriculum was cloned from, for reference (SPEC 18).
  base: {
    id: number;
    code: string;
    version: number;
    status: string;
    revision: number;
    cloned_revision: number;
    replacement_semesters: number[] | null;
  } | null;
  origins: Record<string, number>;
  reconciliation: CoverageReconciliation;
  summary: {
    required_courses: number;
    required_covered: number;
    required_credits: number;
    required_covered_credits: number;
    non_accumulating_courses: number;
    non_accumulating_covered: number;
    selections: number;
    selections_met: number;
    target_credits: number;
    covered_credits: number;
    potential_credits: number;
  };
  blocks: BlockProgress[];
  selections: SelectionProgress[];
  missing: {
    course_code: string;
    course_name: string;
    credits: number;
    block_code?: string;
    track?: string;
    requirement: string;
    selection_code?: string;
    is_proposed: boolean;
  }[];
  outside: {
    position: number;
    course_code: string;
    course_name: string;
    credits: number;
    semester: number;
    selection_code?: string;
  }[];
};
const coverageSchema = z
  .object({
    status: z.string(),
    track: z.string(),
    origins: z.record(z.string(), z.number()),
    reconciliation: z.object({ total: z.number() }).passthrough(),
    summary: z.object({ target_credits: z.number() }).passthrough(),
    blocks: z.array(z.object({ code: z.string() }).passthrough()),
    selections: z.array(z.object({ code: z.string() }).passthrough()),
    missing: z.array(z.object({ course_code: z.string() }).passthrough()),
    outside: z.array(z.object({ course_code: z.string() }).passthrough()),
  })
  .passthrough();
export const getCoverage = async (id: number) =>
  (await fetchJSON(
    `${prefix}/versions/${id}/coverage`,
    coverageSchema,
  )) as unknown as Coverage;
