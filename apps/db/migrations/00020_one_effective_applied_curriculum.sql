-- +goose Up
CREATE UNIQUE INDEX curriculum_versions_one_effective_applied ON curriculum_versions(major_id,cohort_id,COALESCE(specialization_id,0)) WHERE kind='APPLIED' AND status='PUBLISHED';

-- +goose Down
DROP INDEX curriculum_versions_one_effective_applied;
