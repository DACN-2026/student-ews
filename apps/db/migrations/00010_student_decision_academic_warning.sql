-- +goose Up
ALTER TABLE student_decisions
ADD COLUMN is_academic_warning boolean GENERATED ALWAYS AS (coalesce(source_data->>'FullText', '') ~* '^[[:space:]]*cảnh[[:space:]]+báo[[:space:]]+học[[:space:]]+vụ([[:space:][:punct:]]|$)') STORED NOT NULL;

-- +goose Down
ALTER TABLE student_decisions DROP COLUMN is_academic_warning;
