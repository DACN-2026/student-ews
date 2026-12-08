-- Updates from the School's source: runs, the changes each made, and the classes that are read.
CREATE TABLE "sync_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mode" VARCHAR(16) NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "actor_id" UUID,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "summary" JSONB NOT NULL DEFAULT '{}',
    "error" TEXT,
    CONSTRAINT "sync_runs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sync_runs_started_idx" ON "sync_runs"("started_at" DESC);
-- Only one update runs at a time.
CREATE UNIQUE INDEX "sync_runs_one_active" ON "sync_runs" ("status") WHERE "status" = 'running';

CREATE TABLE "sync_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "table_name" VARCHAR(64) NOT NULL,
    "natural_key" TEXT NOT NULL,
    "action" VARCHAR(16) NOT NULL,
    "before" JSONB,
    "after" JSONB,
    CONSTRAINT "sync_changes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sync_changes_run_idx" ON "sync_changes"("run_id", "table_name", "natural_key");

CREATE TABLE "sync_classes" (
    "class_code" VARCHAR(16) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sync_classes_pkey" PRIMARY KEY ("class_code")
);
INSERT INTO "sync_classes" ("class_code") VALUES ('ITK46A'), ('ITK46B'), ('ITK47A'), ('ITK47B'), ('ITK47C'), ('ITK48A'), ('ITK48B'), ('ITK49A'), ('ITK49B'), ('ITK49C')
ON CONFLICT ("class_code") DO NOTHING;

INSERT INTO "permissions" ("id", "code", "name", "resource", "action", "is_assignable", "created_at")
VALUES (gen_random_uuid(), 'data.sync', 'Cập nhật dữ liệu từ hệ thống Trường', 'data', 'sync', true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id", "created_at")
SELECT r."id", p."id", CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."code" = 'admin' AND p."code" = 'data.sync'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
