-- +goose Up
ALTER TABLE student_course_registrations ADD COLUMN result_status text;
-- Earlier imports kept no result; re-importing the file replaces UNRECORDED.
UPDATE student_course_registrations SET result_status = CASE WHEN has_score THEN 'UNRECORDED' ELSE 'PENDING' END;
ALTER TABLE student_course_registrations
    ALTER COLUMN result_status SET NOT NULL,
    ADD CONSTRAINT course_registrations_result_status_check
        CHECK (result_status IN ('PASSED', 'FAILED', 'ABSENT', 'NO_RESULT', 'PENDING', 'UNRECORDED')),
    DROP COLUMN has_score;

-- +goose Down
ALTER TABLE student_course_registrations ADD COLUMN has_score boolean;
UPDATE student_course_registrations SET has_score = result_status <> 'PENDING';
ALTER TABLE student_course_registrations
    ALTER COLUMN has_score SET NOT NULL,
    DROP COLUMN result_status;
