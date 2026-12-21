-- Activity data comes from the activity-management system's API; these read what it is matched with.

-- Every term of the catalog with its codes, to place the activities of the API by year and term code.
-- name: ActivityCatalogTerms :many
SELECT t.id, t.code AS term_code, y.code AS year_code, t.is_current FROM academic_terms t
JOIN academic_years y ON y.id = t.academic_year_id
ORDER BY y.code DESC, t.code DESC;

-- The student codes the account may see.
-- name: VisibleStudentCodes :many
SELECT s.student_id FROM students s
WHERE access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id);

-- The students of the codes the account may see, class by class, then Vietnamese name order: given
-- name (the last word) first.
-- name: ActivityStudents :many
SELECT sqlc.embed(s), coalesce(c.code, '')::text AS class_code
FROM students s
LEFT JOIN student_classes c ON c.id = s.student_class_id
WHERE s.student_id = ANY (sqlc.arg(student_codes)::text[])
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id)
ORDER BY c.code,
    regexp_replace(btrim(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')), '^.*\s', '') COLLATE "vi-x-icu",
    btrim(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) COLLATE "vi-x-icu",
    s.student_id;
