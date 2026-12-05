-- Add a media identifier to badge events so badges can require distinct videos/tracks.
ALTER TABLE app_badge_events
    ADD COLUMN IF NOT EXISTS subject_key TEXT;

CREATE INDEX IF NOT EXISTS idx_app_badge_events_subject
    ON app_badge_events(user_id, event_type, subject_key)
    WHERE subject_key IS NOT NULL;
