-- +goose Up
-- What the conduct score adds to each academic warning result. The level itself never depends on it;
-- this is the only place that holds the threshold of 65.
CREATE VIEW academic_warning_conduct AS
SELECT a.id AS assessment_id, s.term_id AS conduct_term_id,
    (c.source_data->>'LastScore')::numeric AS score,
    coalesce(a.level IN (1, 2) AND (c.source_data->>'LastScore')::numeric < 65, false) AS review_priority
FROM academic_warning_assessments a
JOIN academic_terms t ON t.id = a.academic_term_id
JOIN academic_years y ON y.id = t.academic_year_id
-- The latest term up to the assessed one that has any conduct score.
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
DROP VIEW academic_warning_conduct;
