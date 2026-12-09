-- +goose Up
ALTER TABLE courses ADD COLUMN credits numeric CHECK (credits >= 0);

-- +goose Down
ALTER TABLE courses DROP COLUMN credits;
