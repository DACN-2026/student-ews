-- +goose Up
CREATE TABLE curriculum_plan_mappings (
 version_id bigint NOT NULL REFERENCES curriculum_versions(id),
 item_index integer NOT NULL CHECK(item_index>=0),
 applied_item_id bigint NOT NULL REFERENCES curriculum_items(id),
 evidence text NOT NULL CHECK(btrim(evidence)<>''),
 admin_id smallint NOT NULL REFERENCES admin_accounts(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,item_index,applied_item_id)
);

-- +goose Down
DROP TABLE curriculum_plan_mappings;
