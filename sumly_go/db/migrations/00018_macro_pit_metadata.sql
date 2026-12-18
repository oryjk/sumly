-- +goose Up
ALTER TABLE macro_observations
    ADD COLUMN period_end DATE,
    ADD COLUMN release_date DATE,
    ADD COLUMN ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE macro_cot_observations
    ADD COLUMN period_end DATE,
    ADD COLUMN release_date DATE,
    ADD COLUMN ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Move legacy labels before the next upsert so each year has one row.
UPDATE macro_observations
SET obs_date = CASE WHEN series_id = 'CB_GOLD_NET' THEN obs_date + INTERVAL '1 year - 1 day'
                    WHEN obs_date < DATE '1977-01-01' THEN obs_date + INTERVAL '6 months - 1 day'
                    ELSE obs_date + INTERVAL '9 months - 1 day' END
WHERE series_id IN ('CB_GOLD_NET', 'FISCAL_STRESS') AND EXTRACT(DOY FROM obs_date) = 1;

-- +goose Down
UPDATE macro_observations SET obs_date = date_trunc('year',obs_date)::date
WHERE series_id IN ('CB_GOLD_NET','FISCAL_STRESS');
ALTER TABLE macro_observations DROP COLUMN period_end, DROP COLUMN release_date, DROP COLUMN ingested_at;
ALTER TABLE macro_cot_observations DROP COLUMN period_end, DROP COLUMN release_date, DROP COLUMN ingested_at;
