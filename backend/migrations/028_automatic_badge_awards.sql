-- Event ledger used by the automatic badge-award engine.
-- NULL reference keys intentionally allow repeated events (e.g. separate plays).
CREATE TABLE IF NOT EXISTS app_badge_events (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL CHECK (event_type IN (
        'registration', 'login', 'private_message', 'video_play', 'soundtrack_play'
    )),
    reference_key TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_app_badge_events_reference
    ON app_badge_events(user_id, event_type, reference_key)
    WHERE reference_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_app_badge_events_user_type
    ON app_badge_events(user_id, event_type, created_at DESC);

-- The built-in starter badge is awarded on registration through the same engine.
-- Existing awarded badges are not modified.
UPDATE app_badges
SET condition_config = '{"event":"registration","threshold":1}'::jsonb,
    updated_at = NOW()
WHERE badge_key = 'first_steps'
  AND (condition_config IS NULL OR condition_config = '{}'::jsonb);
