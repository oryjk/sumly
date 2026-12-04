-- +goose Up
CREATE TABLE product_events (
    id BIGSERIAL PRIMARY KEY,
    install_id UUID NOT NULL,
    event_name TEXT NOT NULL,
    platform TEXT NOT NULL,
    app_version TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT '',
    props JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_product_events_created_at
    ON product_events (created_at DESC);

CREATE INDEX idx_product_events_event_name_created_at
    ON product_events (event_name, created_at DESC);

CREATE INDEX idx_product_events_install_id_created_at
    ON product_events (install_id, created_at DESC);

-- +goose Down
DROP INDEX IF EXISTS idx_product_events_install_id_created_at;
DROP INDEX IF EXISTS idx_product_events_event_name_created_at;
DROP INDEX IF EXISTS idx_product_events_created_at;
DROP TABLE IF EXISTS product_events;
