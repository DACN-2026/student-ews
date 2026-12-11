-- name: ListCatalogRecords :many
WITH catalog AS (
    SELECT id, 'departments'::text AS entity_type, code, name, NULL::bigint AS parent_id, NULL::text AS academic_year_code, to_jsonb(departments) AS data FROM departments
    UNION ALL
    SELECT id, 'majors', code, name, department_id, NULL::text, to_jsonb(majors) FROM majors
    UNION ALL
    SELECT id, 'specializations', code, name, major_id, NULL::text, to_jsonb(specializations) FROM specializations
    UNION ALL
    SELECT id, 'cohorts', code, name, NULL::bigint, NULL::text, to_jsonb(cohorts) FROM cohorts
    UNION ALL
    SELECT id, 'student-classes', code, name, cohort_id, NULL::text, to_jsonb(student_classes) FROM student_classes
    UNION ALL
    SELECT id, 'academic-years', code, NULL::text, NULL::bigint, NULL::text, to_jsonb(academic_years) FROM academic_years
    UNION ALL
    SELECT academic_terms.id, 'academic-terms', academic_terms.code, NULL::text, academic_terms.academic_year_id, academic_years.code, to_jsonb(academic_terms)
    FROM academic_terms
    JOIN academic_years ON academic_years.id = academic_terms.academic_year_id
    UNION ALL
    SELECT id, 'graduate-levels', code, name, NULL::bigint, NULL::text, to_jsonb(graduate_levels) FROM graduate_levels
    UNION ALL
    SELECT id, 'study-types', code, name, NULL::bigint, NULL::text, to_jsonb(study_types) FROM study_types
    UNION ALL
    SELECT id, 'campuses', code, name, NULL::bigint, NULL::text, to_jsonb(campuses) FROM campuses
)
SELECT data
FROM catalog
WHERE entity_type = sqlc.arg(entity_type)::text
  AND (sqlc.narg(code_filter)::text IS NULL OR search_text(code) LIKE '%' || search_text(sqlc.narg(code_filter)::text) || '%')
  AND (sqlc.narg(name_filter)::text IS NULL OR search_text(name) LIKE '%' || search_text(sqlc.narg(name_filter)::text) || '%')
  AND (sqlc.narg(parent_id)::bigint IS NULL OR parent_id = sqlc.narg(parent_id)::bigint)
ORDER BY academic_year_code DESC NULLS LAST,
         CASE WHEN entity_type = 'academic-terms' THEN code END ASC NULLS LAST,
         code NULLS LAST,
         id
LIMIT sqlc.arg(page_size)::integer
OFFSET sqlc.arg(page_offset)::integer;

-- name: CountCatalogRecords :one
WITH catalog AS (
    SELECT id, 'departments'::text AS entity_type, code, name, NULL::bigint AS parent_id FROM departments
    UNION ALL SELECT id, 'majors', code, name, department_id FROM majors
    UNION ALL SELECT id, 'specializations', code, name, major_id FROM specializations
    UNION ALL SELECT id, 'cohorts', code, name, NULL::bigint FROM cohorts
    UNION ALL SELECT id, 'student-classes', code, name, cohort_id FROM student_classes
    UNION ALL SELECT id, 'academic-years', code, NULL::text, NULL::bigint FROM academic_years
    UNION ALL SELECT id, 'academic-terms', code, NULL::text, academic_year_id FROM academic_terms
    UNION ALL SELECT id, 'graduate-levels', code, name, NULL::bigint FROM graduate_levels
    UNION ALL SELECT id, 'study-types', code, name, NULL::bigint FROM study_types
    UNION ALL SELECT id, 'campuses', code, name, NULL::bigint FROM campuses
)
SELECT count(*)::bigint
FROM catalog
WHERE entity_type = sqlc.arg(entity_type)::text
  AND (sqlc.narg(code_filter)::text IS NULL OR search_text(code) LIKE '%' || search_text(sqlc.narg(code_filter)::text) || '%')
  AND (sqlc.narg(name_filter)::text IS NULL OR search_text(name) LIKE '%' || search_text(sqlc.narg(name_filter)::text) || '%')
  AND (sqlc.narg(parent_id)::bigint IS NULL OR parent_id = sqlc.narg(parent_id)::bigint);

-- name: GetCatalogRecord :one
WITH catalog AS (
    SELECT id, 'departments'::text AS entity_type, to_jsonb(departments) AS data FROM departments
    UNION ALL SELECT id, 'majors', to_jsonb(majors) FROM majors
    UNION ALL SELECT id, 'specializations', to_jsonb(specializations) FROM specializations
    UNION ALL SELECT id, 'cohorts', to_jsonb(cohorts) FROM cohorts
    UNION ALL SELECT id, 'student-classes', to_jsonb(student_classes) FROM student_classes
    UNION ALL SELECT id, 'academic-years', to_jsonb(academic_years) FROM academic_years
    UNION ALL SELECT id, 'academic-terms', to_jsonb(academic_terms) FROM academic_terms
    UNION ALL SELECT id, 'graduate-levels', to_jsonb(graduate_levels) FROM graduate_levels
    UNION ALL SELECT id, 'study-types', to_jsonb(study_types) FROM study_types
    UNION ALL SELECT id, 'campuses', to_jsonb(campuses) FROM campuses
)
SELECT data FROM catalog WHERE entity_type = sqlc.arg(entity_type)::text AND id = sqlc.arg(id)::bigint;

-- name: GetCurrentAcademicTerm :one
SELECT to_jsonb(academic_terms) AS data
FROM academic_terms
WHERE is_current;

-- name: GetCatalogHistory :many
SELECT id, action, before_data, after_data, admin_id, request_id, occurred_at
FROM audit_events
WHERE entity_type = 'catalog.' || sqlc.arg(entity_type)::text AND entity_id = sqlc.arg(entity_id)::bigint
ORDER BY occurred_at DESC, id DESC
LIMIT sqlc.arg(page_size)::integer
OFFSET sqlc.arg(page_offset)::integer;

-- name: CountCatalogHistory :one
SELECT count(*)::bigint
FROM audit_events
WHERE entity_type = 'catalog.' || sqlc.arg(entity_type)::text AND entity_id = sqlc.arg(entity_id)::bigint;

-- name: CreateDepartment :one
INSERT INTO departments (code, name)
VALUES (sqlc.arg(code), sqlc.arg(name))
RETURNING id, to_jsonb(departments) AS data;

-- name: UpdateDepartment :one
UPDATE departments SET code = sqlc.arg(code), name = sqlc.arg(name), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(departments) AS data;

-- name: CreateMajor :one
INSERT INTO majors (department_id, code, name)
VALUES (sqlc.arg(department_id), sqlc.arg(code), sqlc.arg(name))
RETURNING id, to_jsonb(majors) AS data;

-- name: UpdateMajor :one
UPDATE majors SET department_id = sqlc.arg(department_id), code = sqlc.arg(code), name = sqlc.arg(name), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(majors) AS data;

-- name: CreateSpecialization :one
INSERT INTO specializations (major_id, code, name)
VALUES (sqlc.arg(major_id), sqlc.narg(code), sqlc.arg(name))
RETURNING id, to_jsonb(specializations) AS data;

-- name: UpdateSpecialization :one
UPDATE specializations SET major_id = sqlc.arg(major_id), code = sqlc.narg(code), name = sqlc.arg(name), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(specializations) AS data;

-- name: CreateCohort :one
INSERT INTO cohorts (code, name, enroll_year, course_time)
VALUES (sqlc.arg(code), sqlc.arg(name), sqlc.narg(enroll_year), sqlc.narg(course_time))
RETURNING id, to_jsonb(cohorts) AS data;

-- name: UpdateCohort :one
UPDATE cohorts SET code = sqlc.arg(code), name = sqlc.arg(name), enroll_year = sqlc.narg(enroll_year), course_time = sqlc.narg(course_time), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(cohorts) AS data;

-- name: CreateStudentClass :one
INSERT INTO student_classes (cohort_id, code, name)
VALUES (sqlc.arg(cohort_id), sqlc.arg(code), sqlc.arg(name))
RETURNING id, to_jsonb(student_classes) AS data;

-- name: UpdateStudentClass :one
UPDATE student_classes SET cohort_id = sqlc.arg(cohort_id), code = sqlc.arg(code), name = sqlc.arg(name), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(student_classes) AS data;

-- name: CreateAcademicYear :one
INSERT INTO academic_years (code)
VALUES (sqlc.arg(code))
RETURNING id, to_jsonb(academic_years) AS data;

-- name: UpdateAcademicYear :one
UPDATE academic_years SET code = sqlc.arg(code), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(academic_years) AS data;

-- name: CreateAcademicTerm :one
INSERT INTO academic_terms (academic_year_id, code)
VALUES (sqlc.arg(academic_year_id), sqlc.arg(code))
RETURNING id, to_jsonb(academic_terms) AS data;

-- name: UpdateAcademicTerm :one
UPDATE academic_terms SET academic_year_id = sqlc.arg(academic_year_id), code = sqlc.arg(code), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(academic_terms) AS data;

-- name: CreateGraduateLevel :one
INSERT INTO graduate_levels (code, name)
VALUES (sqlc.arg(code), sqlc.narg(name))
RETURNING id, to_jsonb(graduate_levels) AS data;

-- name: UpdateGraduateLevel :one
UPDATE graduate_levels SET code = sqlc.arg(code), name = sqlc.narg(name), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(graduate_levels) AS data;

-- name: CreateStudyType :one
INSERT INTO study_types (code, name)
VALUES (sqlc.arg(code), sqlc.narg(name))
RETURNING id, to_jsonb(study_types) AS data;

-- name: UpdateStudyType :one
UPDATE study_types SET code = sqlc.arg(code), name = sqlc.narg(name), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(study_types) AS data;

-- name: CreateCampus :one
INSERT INTO campuses (code, name)
VALUES (sqlc.arg(code), sqlc.narg(name))
RETURNING id, to_jsonb(campuses) AS data;

-- name: UpdateCampus :one
UPDATE campuses SET code = sqlc.arg(code), name = sqlc.narg(name), updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(campuses) AS data;

-- name: InsertAuditEvent :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('catalog.' || sqlc.arg(entity_type), sqlc.arg(entity_id), sqlc.arg(action), sqlc.narg(before_data), sqlc.arg(after_data), sqlc.arg(admin_id), sqlc.narg(request_id));

-- name: AcquireCurrentTermLock :exec
SELECT pg_advisory_xact_lock(7040001);

-- name: ClearCurrentAcademicTerm :execrows
UPDATE academic_terms SET is_current = false, updated_at = now()
WHERE is_current
RETURNING id, to_jsonb(academic_terms) AS data;

-- name: SetCurrentAcademicTerm :one
UPDATE academic_terms SET is_current = true, updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id, to_jsonb(academic_terms) AS data;
