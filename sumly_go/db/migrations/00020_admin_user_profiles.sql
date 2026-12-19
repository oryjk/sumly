-- +goose Up
CREATE TABLE admin_user_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    user_type TEXT NOT NULL DEFAULT 'normal' CHECK (user_type IN ('normal', 'internal', 'test')),
    admin_note TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_admin_user_profiles_user_type
    ON admin_user_profiles (user_type);

CREATE TABLE user_client_channels (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    first_channel TEXT NOT NULL CHECK (first_channel IN ('appstore', 'testflight', 'debug')),
    last_channel TEXT NOT NULL CHECK (last_channel IN ('appstore', 'testflight', 'debug')),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_client_channels_last
    ON user_client_channels (last_channel);

-- +goose Down
DROP INDEX IF EXISTS idx_user_client_channels_last;
DROP TABLE IF EXISTS user_client_channels;
DROP INDEX IF EXISTS idx_admin_user_profiles_user_type;
DROP TABLE IF EXISTS admin_user_profiles;
