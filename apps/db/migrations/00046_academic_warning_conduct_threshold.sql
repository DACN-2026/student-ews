-- +goose Up
ALTER TABLE academic_warning_criteria_sets
    ADD COLUMN conduct_score_threshold smallint NOT NULL DEFAULT 65
    CHECK (conduct_score_threshold BETWEEN 0 AND 100);

CREATE OR REPLACE VIEW academic_warning_conduct AS
SELECT a.id AS assessment_id, s.term_id AS conduct_term_id,
    (c.source_data->>'LastScore')::numeric AS score,
    coalesce(a.level IN (1, 2) AND (c.source_data->>'LastScore')::numeric < coalesce((r.criteria_snapshot->>'conduct_score_threshold')::smallint, 65), false) AS review_priority
FROM academic_warning_assessments a
JOIN academic_warning_runs r ON r.id = a.run_id
JOIN academic_terms t ON t.id = a.academic_term_id
JOIN academic_years y ON y.id = t.academic_year_id
LEFT JOIN LATERAL (
    SELECT t2.id AS term_id FROM academic_terms t2
    JOIN academic_years y2 ON y2.id = t2.academic_year_id
    WHERE y2.code || '/' || t2.code <= y.code || '/' || t.code
    AND EXISTS (SELECT 1 FROM student_conduct_scores x
        WHERE x.academic_term_id = t2.id AND jsonb_typeof(x.source_data->'LastScore') = 'number')
    ORDER BY y2.code DESC, t2.code DESC LIMIT 1
) s ON true
LEFT JOIN student_conduct_scores c ON c.student_id = a.student_id AND c.academic_term_id = s.term_id
    AND jsonb_typeof(c.source_data->'LastScore') = 'number';

-- +goose Down
CREATE OR REPLACE VIEW academic_warning_conduct AS
SELECT a.id AS assessment_id, s.term_id AS conduct_term_id,
    (c.source_data->>'LastScore')::numeric AS score,
    coalesce(a.level IN (1, 2) AND (c.source_data->>'LastScore')::numeric < 65, false) AS review_priority
FROM academic_warning_assessments a
JOIN academic_terms t ON t.id = a.academic_term_id
JOIN academic_years y ON y.id = t.academic_year_id
LEFT JOIN LATERAL (
    SELECT t2.id AS term_id FROM academic_terms t2
    JOIN academic_years y2 ON y2.id = t2.academic_year_id
    WHERE y2.code || '/' || t2.code <= y.code || '/' || t.code
    AND EXISTS (SELECT 1 FROM student_conduct_scores x
        WHERE x.academic_term_id = t2.id AND jsonb_typeof(x.source_data->'LastScore') = 'number')
    ORDER BY y2.code DESC, t2.code DESC LIMIT 1
) s ON true
LEFT JOIN student_conduct_scores c ON c.student_id = a.student_id AND c.academic_term_id = s.term_id
    AND jsonb_typeof(c.source_data->'LastScore') = 'number';

ALTER TABLE academic_warning_criteria_sets DROP COLUMN conduct_score_threshold;
