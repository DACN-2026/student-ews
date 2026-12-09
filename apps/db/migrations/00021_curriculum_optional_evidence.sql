-- +goose Up
ALTER TABLE curriculum_issue_resolutions ALTER COLUMN evidence SET DEFAULT '', DROP CONSTRAINT curriculum_issue_resolutions_evidence_check;
ALTER TABLE curriculum_plan_mappings ALTER COLUMN evidence SET DEFAULT '', DROP CONSTRAINT curriculum_plan_mappings_evidence_check;

-- +goose Down
UPDATE curriculum_issue_resolutions SET evidence='Không ghi căn cứ' WHERE btrim(evidence)='';
UPDATE curriculum_plan_mappings SET evidence='Không ghi căn cứ' WHERE btrim(evidence)='';
ALTER TABLE curriculum_issue_resolutions ALTER COLUMN evidence DROP DEFAULT, ADD CONSTRAINT curriculum_issue_resolutions_evidence_check CHECK(btrim(evidence)<>'');
ALTER TABLE curriculum_plan_mappings ALTER COLUMN evidence DROP DEFAULT, ADD CONSTRAINT curriculum_plan_mappings_evidence_check CHECK(btrim(evidence)<>'');
