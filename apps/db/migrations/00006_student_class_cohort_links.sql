-- +goose Up
ALTER TABLE students
    ADD COLUMN student_class_id bigint REFERENCES student_classes (id),
    ADD COLUMN cohort_id bigint REFERENCES cohorts (id);

CREATE INDEX students_student_class_id_idx ON students (student_class_id);
CREATE INDEX students_cohort_id_idx ON students (cohort_id);

-- Preserve source snapshots; resolve existing profiles using the same S2/S1 priority as import.
UPDATE students AS s
SET student_class_id = c.id, cohort_id = c.cohort_id
FROM student_classes AS c
WHERE c.code = coalesce(
    nullif(btrim(s.detail_data->>'ClassStudentID'), ''),
    nullif(btrim(s.overview_data->>'ClassStudentID'), '')
);

-- +goose Down
ALTER TABLE students DROP COLUMN cohort_id, DROP COLUMN student_class_id;
