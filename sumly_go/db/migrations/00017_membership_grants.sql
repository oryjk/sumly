-- +goose Up
-- Server grants are independent of App Store transactions. One current grant per account.
CREATE TABLE membership_grants (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    reason TEXT NOT NULL CHECK (btrim(reason) <> '')
);

-- +goose Down
DROP TABLE membership_grants;
