-- +goose Up
-- ADDITION maps a new elective of an applied curriculum to an elective group of the framework
-- (SPEC 06): it has no framework course row, only the group code.
ALTER TABLE curriculum_mappings
 ALTER COLUMN framework_item_id DROP NOT NULL,
 ADD COLUMN framework_selection_code text,
 DROP CONSTRAINT curriculum_mappings_mapping_type_check,
 ADD CONSTRAINT curriculum_mappings_mapping_type_check CHECK(mapping_type IN ('SAME','EQUIVALENT','SUBSTITUTION','ADDITION')),
 ADD CONSTRAINT curriculum_mappings_target_check CHECK(CASE WHEN mapping_type='ADDITION' THEN framework_item_id IS NULL AND btrim(framework_selection_code)<>'' ELSE framework_item_id IS NOT NULL AND framework_selection_code IS NULL END);

-- +goose Down
DELETE FROM curriculum_mappings WHERE mapping_type='ADDITION';
ALTER TABLE curriculum_mappings
 DROP CONSTRAINT curriculum_mappings_target_check,
 DROP CONSTRAINT curriculum_mappings_mapping_type_check,
 ADD CONSTRAINT curriculum_mappings_mapping_type_check CHECK(mapping_type IN ('SAME','EQUIVALENT','SUBSTITUTION')),
 DROP COLUMN framework_selection_code,
 ALTER COLUMN framework_item_id SET NOT NULL;
