-- name: ListCurriculumVersions :many
SELECT * FROM curriculum_versions
WHERE (sqlc.arg(kind)::text = '' OR kind=sqlc.arg(kind))
ORDER BY id DESC LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountCurriculumVersions :one
SELECT count(*) FROM curriculum_versions WHERE (sqlc.arg(kind)::text = '' OR kind=sqlc.arg(kind));

-- name: GetCurriculumVersion :one
SELECT * FROM curriculum_versions WHERE id=$1;

-- name: LockCurriculumVersion :one
SELECT * FROM curriculum_versions WHERE id=$1 FOR UPDATE;

-- name: ListCurriculumItems :many
SELECT * FROM curriculum_items WHERE version_id=$1 ORDER BY position;

-- name: GetCurriculumItem :one
SELECT * FROM curriculum_items WHERE id=$1;

-- name: ListCurriculumMappings :many
SELECT * FROM curriculum_mappings WHERE version_id=$1 ORDER BY item_index;

-- name: ListCurriculumResolutions :many
SELECT * FROM curriculum_issue_resolutions WHERE version_id=$1 ORDER BY issue_key;

-- name: ListStandardCourses :many
SELECT * FROM courses ORDER BY canonical_code,id;

-- name: ListCurriculumPlanMappings :many
SELECT * FROM curriculum_plan_mappings WHERE version_id=$1 ORDER BY item_index,applied_item_id;
