-- +goose Up
-- An advisor is assigned to a class as a whole: the class's records of every academic year are
-- visible, whichever year the assignment names. This replaces the per-year limit of 00027.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION access_record_visible(scope_account_id smallint, student_class_id bigint, academic_year_id bigint) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT access_student_visible(scope_account_id, student_class_id)
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION access_record_visible(scope_account_id smallint, student_class_id bigint, academic_year_id bigint) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT scope_account_id IS NULL OR EXISTS (
        SELECT 1 FROM advisor_assignments a
        WHERE a.account_id = scope_account_id AND a.student_class_id = access_record_visible.student_class_id
        AND a.academic_year_id = access_record_visible.academic_year_id)
$$;
-- +goose StatementEnd
