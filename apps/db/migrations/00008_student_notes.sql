-- +goose Up
CREATE TABLE student_notes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    content varchar(5000) NOT NULL CHECK (btrim(content) <> ''),
    created_by smallint NOT NULL REFERENCES admin_accounts (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz,
    deleted_at timestamptz
);

CREATE INDEX student_notes_timeline_idx
    ON student_notes (student_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL;

-- +goose Down
DROP TABLE student_notes;
