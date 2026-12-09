-- +goose Up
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
CREATE TABLE curriculum_versions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('FRAMEWORK','APPLIED','PLAN')),
 code text NOT NULL CHECK(btrim(code)<>''),
 name text NOT NULL CHECK(btrim(name)<>''),
 version integer NOT NULL CHECK(version>0),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','IN_REVIEW','APPROVED','PUBLISHED','ARCHIVED')),
 major_id bigint REFERENCES majors(id),
 cohort_id bigint REFERENCES cohorts(id),
 specialization_id bigint REFERENCES specializations(id),
 framework_id bigint REFERENCES curriculum_versions(id),
 base_id bigint REFERENCES curriculum_versions(id),
 source_id bigint REFERENCES curriculum_sources(id),
 document jsonb NOT NULL,
 snapshot jsonb,
 snapshot_checksum text CHECK(snapshot_checksum IS NULL OR length(snapshot_checksum)=64),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(kind,code,version),
 CHECK(base_id IS NULL OR base_id<>id),
 CHECK(framework_id IS NULL OR framework_id<>id),
 CHECK(status NOT IN ('PUBLISHED','ARCHIVED') OR snapshot IS NOT NULL)
);
CREATE TABLE courses (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 canonical_code text NOT NULL UNIQUE CHECK(btrim(canonical_code)<>''),
 canonical_name text NOT NULL CHECK(btrim(canonical_name)<>''),
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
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
CREATE TABLE curriculum_items (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 version_id bigint NOT NULL REFERENCES curriculum_versions(id),
 source_index integer NOT NULL CHECK(source_index>=0),
 source_identity_id bigint REFERENCES course_source_identities(id),
 semester integer CHECK(semester BETWEEN 1 AND 20),
 course_code text NOT NULL,
 course_name text NOT NULL,
 credits numeric NOT NULL CHECK(credits>=0),
 requirement text NOT NULL CHECK(requirement IN ('REQUIRED','ELECTIVE')),
 block_code text,
 track text,
 payload jsonb NOT NULL,
 UNIQUE(version_id,source_index)
);
CREATE INDEX curriculum_items_lookup ON curriculum_items(version_id,semester,course_code);
CREATE TABLE curriculum_mappings (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 version_id bigint NOT NULL REFERENCES curriculum_versions(id),
 item_index integer NOT NULL CHECK(item_index>=0),
 framework_item_id bigint NOT NULL REFERENCES curriculum_items(id),
 mapping_type text NOT NULL CHECK(mapping_type IN ('SAME','EQUIVALENT','SUBSTITUTION')),
 status text NOT NULL CHECK(status IN ('POSSIBLE_MATCH','CONFIRMED_EQUIVALENT','REJECTED')),
 evidence text NOT NULL DEFAULT '',
 admin_id smallint NOT NULL REFERENCES admin_accounts(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(version_id,item_index)
);
CREATE TABLE curriculum_issue_resolutions (
 version_id bigint NOT NULL REFERENCES curriculum_versions(id),
 issue_key text NOT NULL,
 status text NOT NULL CHECK(status IN ('RESOLVED','WAIVED_WITH_REASON')),
 reason text NOT NULL CHECK(btrim(reason)<>''),
 evidence text NOT NULL CHECK(btrim(evidence)<>''),
 admin_id smallint NOT NULL REFERENCES admin_accounts(id),
 PRIMARY KEY(version_id,issue_key)
);
CREATE TABLE curriculum_import_keys (
 idempotency_key text PRIMARY KEY,
 payload_hash text NOT NULL,
 version_id bigint NOT NULL REFERENCES curriculum_versions(id)
);
CREATE INDEX curriculum_versions_list ON curriculum_versions(kind,cohort_id,specialization_id,id);

-- +goose Down
DROP TABLE curriculum_import_keys;
DROP TABLE curriculum_issue_resolutions;
DROP TABLE curriculum_mappings;
DROP TABLE curriculum_items;
DROP TABLE course_source_identities;
DROP TABLE courses;
DROP TABLE curriculum_versions;
DROP TABLE curriculum_sources;
