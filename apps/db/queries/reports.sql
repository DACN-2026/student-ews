-- Students of a scope with their facts for one term (SPEC 12 §3–4). Cohorts enrolled after the
-- term's academic year are not part of that term's population.
-- name: StudentsForStatistics :many
WITH regs AS (
    SELECT r.student_id, count(*) AS registration_count,
        coalesce(sum(r.credits) FILTER (WHERE NOT (r.is_non_accumulating OR r.is_civic_activity)), 0) AS registered_credits,
        coalesce(sum(r.credits) FILTER (WHERE NOT (r.is_non_accumulating OR r.is_civic_activity) AND r.result_status = 'PASSED'), 0) AS passed_credits,
        coalesce(sum(r.credits) FILTER (WHERE NOT (r.is_non_accumulating OR r.is_civic_activity) AND (r.result_status IN ('FAILED', 'ABSENT') OR r.result_status = 'NO_RESULT' AND t.scores_finalized_at IS NOT NULL)), 0) AS unfinished_credits,
        -- Non-accumulating and civic activity attempts never count as unfinished (SPEC 12 §4.4).
        count(*) FILTER (WHERE NOT (r.is_non_accumulating OR r.is_civic_activity) AND (r.result_status IN ('FAILED', 'ABSENT') OR r.result_status = 'NO_RESULT' AND t.scores_finalized_at IS NOT NULL)) AS unfinished_count,
        count(*) FILTER (WHERE r.result_status = 'PENDING' OR r.result_status = 'NO_RESULT' AND t.scores_finalized_at IS NULL) AS pending_count,
        count(*) FILTER (WHERE r.result_status = 'UNRECORDED') AS unrecorded_count,
        count(*) FILTER (WHERE r.result_status IN ('PASSED', 'FAILED') AND sc.registration_id IS NULL) AS missing_score_count
    FROM student_course_registrations r
    JOIN academic_terms t ON t.id = r.academic_term_id
    LEFT JOIN student_course_scores sc ON sc.registration_id = r.id
    WHERE r.academic_term_id = sqlc.arg(academic_term_id)
    GROUP BY r.student_id
), target AS (
    SELECT y.code AS year_code, ltrim(regexp_replace(t.code, '[^0-9]', '', 'g'), '0') AS term_no, t.scores_finalized_at IS NOT NULL AS finalized
    FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
    WHERE t.id = sqlc.arg(academic_term_id)
)
SELECT sqlc.embed(s), coalesce(c.code, '')::text AS class_code, coalesce(h.code, '')::text AS cohort_code,
    coalesce(regs.registration_count, 0)::bigint AS registration_count,
    coalesce(regs.registered_credits, 0)::float8 AS registered_credits,
    coalesce(regs.passed_credits, 0)::float8 AS passed_credits,
    coalesce(regs.unfinished_credits, 0)::float8 AS unfinished_credits,
    coalesce(regs.unfinished_count, 0)::bigint AS unfinished_count,
    coalesce(regs.pending_count, 0)::bigint AS pending_count,
    coalesce(regs.unrecorded_count, 0)::bigint AS unrecorded_count,
    coalesce(regs.missing_score_count, 0)::bigint AS missing_score_count,
    -- Source summaries of a term not finalized are placeholders and are not read (SPEC 08 §6).
    (SELECT finalized FROM target)::boolean AS scores_finalized,
    (tr.id IS NOT NULL AND (SELECT finalized FROM target))::boolean AS has_term_result,
    (CASE WHEN (SELECT finalized FROM target) THEN coalesce(tr.classification, '') ELSE '' END)::text AS classification,
    (CASE WHEN (SELECT finalized FROM target) THEN tr.term_gpa_4 END)::numeric AS term_gpa_4,
    (CASE WHEN (SELECT finalized FROM target) THEN tr.cumulative_gpa_4 END)::numeric AS cumulative_gpa_4,
    (CASE WHEN (SELECT finalized FROM target) THEN tr.cumulative_passed_credits END)::numeric AS cumulative_passed_credits,
    (cs.id IS NOT NULL)::boolean AS has_conduct_score,
    (CASE WHEN jsonb_typeof(cs.source_data->'LastScore') = 'number' THEN (cs.source_data->>'LastScore')::numeric END)::numeric AS conduct_score,
    -- Warning decisions are issued later and name the evaluated term, as in AcademicWarningFacts.
    EXISTS (SELECT 1 FROM student_decisions d WHERE d.student_id = s.id AND d.is_academic_warning
        AND academic_warning_decision_term(d.source_data->>'FullText') = ARRAY[(SELECT term_no FROM target), (SELECT year_code FROM target)])::boolean AS has_official_warning,
    (w.id IS NOT NULL)::boolean AS warning_evaluated,
    w.level AS warning_level,
    coalesce(w.review_status, '')::text AS warning_review_status,
    -- Criteria at level 1 or above, as "<criterion type>:<level>" (SPEC 09 §3).
    ARRAY(SELECT (e->>'criterion_type') || ':' || (e->>'level') FROM jsonb_array_elements(w.evidence) e
        WHERE jsonb_typeof(e->'level') = 'number' AND (e->>'level')::integer >= 1)::text[] AS warning_criteria
FROM students s
LEFT JOIN student_classes c ON c.id = s.student_class_id
LEFT JOIN cohorts h ON h.id = s.cohort_id
LEFT JOIN regs ON regs.student_id = s.id
LEFT JOIN student_term_results tr ON tr.student_id = s.id AND tr.academic_term_id = sqlc.arg(academic_term_id)
LEFT JOIN student_conduct_scores cs ON cs.student_id = s.id AND cs.academic_term_id = sqlc.arg(academic_term_id)
LEFT JOIN academic_warning_assessments w ON w.student_id = s.id AND w.academic_term_id = sqlc.arg(academic_term_id)
WHERE (sqlc.narg(student_class_id)::bigint IS NULL OR s.student_class_id = sqlc.narg(student_class_id))
AND (sqlc.narg(cohort_id)::bigint IS NULL OR s.cohort_id = sqlc.narg(cohort_id))
AND (h.enroll_year IS NULL OR h.enroll_year <= substring((SELECT year_code FROM target), 1, 4)::integer)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id, (SELECT ty.academic_year_id FROM academic_terms ty WHERE ty.id = sqlc.arg(academic_term_id)))
ORDER BY s.student_id;

-- Attempts of a term that did not pass; codes differing only by the trailing D suffix are one course.
-- name: UnfinishedCoursesForStatistics :many
SELECT r.student_id, regexp_replace(upper(r.course_code), 'D$', '')::text AS course_code, r.course_name, r.result_status
FROM student_course_registrations r
JOIN students s ON s.id = r.student_id
JOIN academic_terms t ON t.id = r.academic_term_id
WHERE r.academic_term_id = sqlc.arg(academic_term_id)
AND (r.result_status IN ('FAILED', 'ABSENT') OR r.result_status = 'NO_RESULT' AND t.scores_finalized_at IS NOT NULL) AND NOT r.is_non_accumulating AND NOT r.is_civic_activity
AND (sqlc.narg(student_class_id)::bigint IS NULL OR s.student_class_id = sqlc.narg(student_class_id))
AND (sqlc.narg(cohort_id)::bigint IS NULL OR s.cohort_id = sqlc.narg(cohort_id))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id, (SELECT ty.academic_year_id FROM academic_terms ty WHERE ty.id = sqlc.arg(academic_term_id)))
ORDER BY r.student_id, r.course_code, r.id;

-- The latest run of a term, whatever its scope; results are kept per student and term (SPEC 09 §5).
-- name: LatestAcademicWarningRunForTerm :one
SELECT r.id, r.created_at, cs.code AS criteria_set_code, cs.name AS criteria_set_name, r.scores_finalized
FROM academic_warning_runs r
JOIN academic_warning_criteria_sets cs ON cs.id = r.criteria_set_id
WHERE r.academic_term_id = $1
ORDER BY r.created_at DESC, r.id DESC LIMIT 1;

-- Latest change of each source used by a term report.
-- name: StatisticsSourceTimes :one
SELECT
    (SELECT max(st.imported_at) FROM students st)::timestamptz AS students,
    (SELECT max(r.updated_at) FROM student_course_registrations r WHERE r.academic_term_id = sqlc.arg(academic_term_id))::timestamptz AS course_registrations,
    (SELECT max(tr.updated_at) FROM student_term_results tr WHERE tr.academic_term_id = sqlc.arg(academic_term_id))::timestamptz AS term_results,
    (SELECT max(cs.updated_at) FROM student_conduct_scores cs WHERE cs.academic_term_id = sqlc.arg(academic_term_id))::timestamptz AS conduct_scores,
    (SELECT max(d.updated_at) FROM student_decisions d WHERE d.is_academic_warning)::timestamptz AS student_decisions;

-- Specialization of each published applied curriculum code (SPEC 12 §3).
-- name: PublishedAppliedSpecializations :many
SELECT v.code, s.id AS specialization_id, coalesce(s.code, '')::text AS specialization_code
FROM curriculum_versions v
JOIN specializations s ON s.id = v.specialization_id
WHERE v.kind = 'APPLIED' AND v.status = 'PUBLISHED';

-- name: SpecializationsForStatistics :many
SELECT id, code, name FROM specializations WHERE code IS NOT NULL ORDER BY code;

-- An export of report data is logged like a data change (SPEC 16 §5, N03).
-- name: RecordReportExportAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, after_data, admin_id, request_id)
VALUES ('report_export', sqlc.arg(academic_term_id), sqlc.arg(action), sqlc.arg(after_data), sqlc.arg(admin_id), sqlc.narg(request_id));

-- Study program codes of the students an account sees, as profile() reads them (detail before
-- overview), with how many students carry each (SPEC 14 §4.2).
-- name: StatisticsProgramCodes :many
SELECT p.code::text AS code, count(*)::bigint AS students
FROM students s
CROSS JOIN LATERAL (SELECT coalesce(
    CASE WHEN jsonb_typeof(s.detail_data->'StudyProgramID') = 'string' THEN nullif(btrim(s.detail_data->>'StudyProgramID'), '') END,
    CASE WHEN jsonb_typeof(s.overview_data->'StudyProgramID') = 'string' THEN nullif(btrim(s.overview_data->>'StudyProgramID'), '') END) AS code) p
WHERE p.code IS NOT NULL
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id)
GROUP BY p.code
ORDER BY p.code;
