-- +goose Up
ALTER TABLE curriculum_versions ADD COLUMN academic_term_id bigint REFERENCES academic_terms(id);
CREATE UNIQUE INDEX curriculum_versions_one_effective_plan ON curriculum_versions(academic_term_id,major_id,cohort_id,COALESCE(specialization_id,0)) WHERE kind='PLAN' AND status='PUBLISHED' AND academic_term_id IS NOT NULL;

-- +goose Down
DROP INDEX curriculum_versions_one_effective_plan;
ALTER TABLE curriculum_versions DROP COLUMN academic_term_id;
