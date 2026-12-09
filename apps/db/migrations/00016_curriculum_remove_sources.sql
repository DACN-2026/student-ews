-- +goose Up
-- Retain academic values and links; discard file provenance and original uploads.
-- +goose StatementBegin
CREATE FUNCTION curriculum_decode_document(value jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
 IF jsonb_typeof(value)='string' THEN
  BEGIN RETURN convert_from(decode(value #>> '{}','base64'),'UTF8')::jsonb;
  EXCEPTION WHEN OTHERS THEN RETURN value;
  END;
 END IF;
 RETURN value;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION curriculum_remove_source_metadata(value jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE result jsonb; r jsonb;
BEGIN
 IF value IS NULL THEN RETURN NULL; END IF;
 IF jsonb_typeof(value)='array' THEN
  SELECT coalesce(jsonb_agg(curriculum_remove_source_metadata(element) ORDER BY ordinal),'[]'::jsonb) INTO result FROM jsonb_array_elements(value) WITH ORDINALITY AS a(element,ordinal);
  RETURN result;
 ELSIF jsonb_typeof(value)<>'object' THEN RETURN value;
 END IF;
 SELECT coalesce(jsonb_object_agg(key,curriculum_remove_source_metadata(CASE WHEN key IN ('document','snapshot') THEN curriculum_decode_document(val) ELSE val END)),'{}'::jsonb) INTO result
 FROM jsonb_each(value) AS e(key,val)
 WHERE key NOT LIKE 'source\_%' ESCAPE '\' AND key NOT IN ('raw','origin_index','filename','parser_version','raw_data','sha256','description_pdf_page','snapshot_checksum');
 IF value ? 'source_index' THEN result:=result || jsonb_build_object('position',value->'source_index'); END IF;
 IF value ? 'source_cohort' THEN result:=result || jsonb_build_object('cohort_code',value->'source_cohort'); END IF;
 IF value ? 'base_source_code' THEN result:=(result-'base_source_code') || jsonb_build_object('base_code',value->'base_source_code'); END IF;
 IF value ? 'raw_source' THEN result:=(result-'raw_source') || jsonb_build_object('description',value->'raw_source'); END IF;
 IF value ? 'raw' AND jsonb_typeof(value->'raw')='object' THEN
  r:=value->'raw';
  result:=jsonb_strip_nulls(jsonb_build_object(
'theory_periods',coalesce(nullif(r->'theory_periods','null'),r->'LT'),
'practice_periods',coalesce(nullif(r->'practice_periods','null'),r->'TH'),
'theory_credits',coalesce(r#>'{relationship,lt_bt_th,0}',r->'theory_credits',r#>'{course,lt}'),
'exercise_credits',coalesce(r#>'{relationship,lt_bt_th,1}',r->'exercise_credits',r#>'{course,bt}'),
'practice_credits',coalesce(r#>'{relationship,lt_bt_th,2}',r->'practice_credits',r#>'{course,th}'),
'major_assignment_credits',r->'major_assignment_credits',
'continuous_assessment_percent',r->'continuous_assessment_percent',
'final_exam_percent',r->'final_exam_percent',
'credits_counted_toward_graduation',r->'credits_counted_toward_graduation',
'exam_format',r->'exam_format',
'department_code',coalesce(r->'department_code',r->'BoMon'),
'prior_courses',coalesce(r->'prior_courses',r->'HPHocTruoc'),
'prerequisite',coalesce(r->'prerequisite',r->'HPTienQuyet'),
'academic_year',coalesce(r->'academic_year',r->'YearStudy'),
'term_code',coalesce(r->'term_code',r->'TermID'))) || result;
 END IF;
 RETURN result;
END $$;
-- +goose StatementEnd

ALTER TABLE curriculum_items ADD COLUMN IF NOT EXISTS course_id bigint REFERENCES courses(id);
UPDATE curriculum_items i SET course_id=s.course_id FROM course_source_identities s WHERE i.source_identity_id=s.id;
ALTER TABLE curriculum_items DROP COLUMN source_identity_id, DROP COLUMN payload;
ALTER TABLE curriculum_items RENAME COLUMN source_index TO position;
ALTER TABLE curriculum_versions DROP COLUMN source_id;

UPDATE curriculum_versions SET document=curriculum_remove_source_metadata(document),snapshot=curriculum_remove_source_metadata(snapshot);
-- Snapshot bytes change after metadata removal, so retire the obsolete checksum.
ALTER TABLE curriculum_versions DROP COLUMN snapshot_checksum;
UPDATE audit_events SET before_data=curriculum_remove_source_metadata(before_data),after_data=curriculum_remove_source_metadata(after_data) WHERE entity_type IN ('curriculum','course');
DELETE FROM curriculum_issue_resolutions WHERE issue_key IN ('source-notes','source-ts');
DROP TABLE course_source_identities;
DROP TABLE curriculum_sources;
DROP FUNCTION curriculum_remove_source_metadata(jsonb);
DROP FUNCTION curriculum_decode_document(jsonb);

-- +goose Down
-- Restore the former schema; removed file contents and provenance stay absent.
CREATE TABLE curriculum_sources (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 filename text NOT NULL,
 sha256 text NOT NULL CHECK (length(sha256)=64),
 raw_data bytea NOT NULL,
 parser_version text NOT NULL,
 admin_id smallint NOT NULL REFERENCES admin_accounts(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(sha256)
);
CREATE TABLE course_source_identities (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 source_id bigint NOT NULL REFERENCES curriculum_sources(id),
 source_index integer NOT NULL,
 source_code text NOT NULL,
 source_name text NOT NULL,
 credits numeric NOT NULL,
 course_id bigint REFERENCES courses(id),
 UNIQUE(source_id,source_index)
);

ALTER TABLE curriculum_versions ADD COLUMN source_id bigint REFERENCES curriculum_sources(id), ADD COLUMN snapshot_checksum text;
ALTER TABLE curriculum_items RENAME COLUMN position TO source_index;
ALTER TABLE curriculum_items ADD COLUMN source_identity_id bigint REFERENCES course_source_identities(id), ADD COLUMN payload jsonb NOT NULL DEFAULT '{}';
-- Keep course_id during rollback so direct course links are not lost.
