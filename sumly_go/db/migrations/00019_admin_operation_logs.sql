-- +goose Up
-- target_id deliberately has no foreign key: operation logs must survive account deletion.
CREATE TABLE admin_operation_logs (
    id BIGSERIAL PRIMARY KEY,
    admin_user_id BIGINT NULL REFERENCES admin_users(id) ON DELETE SET NULL,
    admin_username TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id BIGINT NOT NULL,
    before_json JSONB NULL,
    after_json JSONB NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_admin_operation_logs_target
    ON admin_operation_logs (target_type, target_id, created_at DESC);
CREATE INDEX idx_admin_operation_logs_created_at
    ON admin_operation_logs (created_at DESC);
CREATE INDEX idx_admin_operation_logs_admin_user
    ON admin_operation_logs (admin_user_id, created_at DESC);

-- +goose Down
DROP INDEX IF EXISTS idx_admin_operation_logs_admin_user;
DROP INDEX IF EXISTS idx_admin_operation_logs_created_at;
DROP INDEX IF EXISTS idx_admin_operation_logs_target;
DROP TABLE IF EXISTS admin_operation_logs;
