-- +goose Up
CREATE TABLE audit_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entity_type text NOT NULL,
    entity_id bigint NOT NULL,
    action text NOT NULL,
    before_data jsonb,
    after_data jsonb NOT NULL,
    admin_id smallint NOT NULL REFERENCES admin_accounts (id),
    request_id varchar(128),
    occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_events_entity_history_idx
    ON audit_events (entity_type, entity_id, occurred_at DESC, id DESC);

INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id, occurred_at)
SELECT 'catalog.' || entity_type, entity_id, action,
       before_data - 'source_kind' - 'source_reference' - 'source_recorded_at',
       after_data - 'source_kind' - 'source_reference' - 'source_recorded_at',
       admin_id, request_id, occurred_at
FROM catalog_changes
ORDER BY id;

DROP TABLE catalog_changes;

ALTER TABLE departments DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE majors DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE specializations DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE cohorts DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE student_classes DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE academic_years DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE academic_terms DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE graduate_levels DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE study_types DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;
ALTER TABLE campuses DROP COLUMN source_kind, DROP COLUMN source_reference, DROP COLUMN source_recorded_at;

-- +goose Down
-- The removed source values cannot be reconstructed.
ALTER TABLE departments ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE majors ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE specializations ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE cohorts ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE student_classes ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE academic_years ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE academic_terms ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE graduate_levels ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE study_types ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE campuses ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy', ADD COLUMN source_reference text NOT NULL DEFAULT 'unavailable', ADD COLUMN source_recorded_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE catalog_changes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entity_type text NOT NULL,
    entity_id bigint NOT NULL,
    action text NOT NULL,
    before_data jsonb,
    after_data jsonb NOT NULL,
    source_kind text NOT NULL DEFAULT 'legacy',
    source_reference text NOT NULL DEFAULT 'unavailable',
    reason text NOT NULL DEFAULT 'unavailable',
    admin_id smallint NOT NULL REFERENCES admin_accounts (id),
    request_id varchar(128),
    occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX catalog_changes_entity_history_idx ON catalog_changes (entity_type, entity_id, occurred_at DESC, id DESC);
INSERT INTO catalog_changes (entity_type, entity_id, action, before_data, after_data, admin_id, request_id, occurred_at)
SELECT substring(entity_type from 9), entity_id, action, before_data, after_data, admin_id, request_id, occurred_at
FROM audit_events WHERE entity_type LIKE 'catalog.%' ORDER BY id;
DROP TABLE audit_events;
