-- SPEC 19 §6: remove every term plan before the plans are imported again per applied curriculum.
-- One-off repair, not a migration. Back up the database first, then run:
--   psql -v ON_ERROR_STOP=1 -f apps/db/repairs/2026-11-12-purge-term-plans.sql
-- Nothing outside the curriculum tables points at a plan: registrations look plans up when read.
BEGIN;

CREATE TEMP TABLE purged_plans ON COMMIT DROP AS
SELECT v.* FROM curriculum_versions v WHERE v.kind = 'PLAN';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM curriculum_versions v
    WHERE v.kind <> 'PLAN' AND (v.base_id IN (SELECT id FROM purged_plans) OR v.framework_id IN (SELECT id FROM purged_plans))
  ) THEN
    RAISE EXCEPTION 'a curriculum still refers to a term plan';
  END IF;
END $$;

-- Keep the history: one audit event per removed plan with its full record.
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
SELECT 'curriculum', p.id, 'purge', to_jsonb(p), '{"repair": "2026-11-12-purge-term-plans"}'::jsonb, a.id, 'repair-2026-11-12-purge-term-plans'
FROM purged_plans p
CROSS JOIN (SELECT id FROM admin_accounts ORDER BY id LIMIT 1) a;

DELETE FROM curriculum_plan_mappings WHERE version_id IN (SELECT id FROM purged_plans);
DELETE FROM curriculum_issue_resolutions WHERE version_id IN (SELECT id FROM purged_plans);
DELETE FROM curriculum_import_keys WHERE version_id IN (SELECT id FROM purged_plans);
DELETE FROM curriculum_mappings WHERE version_id IN (SELECT id FROM purged_plans);
DELETE FROM curriculum_items WHERE version_id IN (SELECT id FROM purged_plans);
DELETE FROM curriculum_versions WHERE id IN (SELECT id FROM purged_plans);

SELECT count(*) AS removed_plans FROM purged_plans;

COMMIT;
