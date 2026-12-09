-- +goose Up
ALTER TABLE students ADD COLUMN is_in_class boolean NOT NULL DEFAULT true;

UPDATE students SET is_in_class = coalesce(
    (detail_data->>'IsInClass')::boolean,
    (overview_data->>'IsInClass')::boolean,
    true
);

-- +goose Down
ALTER TABLE students DROP COLUMN is_in_class;
