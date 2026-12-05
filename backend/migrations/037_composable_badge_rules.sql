-- Extensible event ledger and composable badge condition support.
-- Existing rows, badge awards, and legacy condition_config JSON remain intact.
ALTER TABLE app_badge_events
    ADD COLUMN IF NOT EXISTS event_data JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT conname INTO constraint_name
    FROM pg_constraint
    WHERE conrelid = 'app_badge_events'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%event_type%';
    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE app_badge_events DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE app_badge_events
    ADD CONSTRAINT app_badge_events_event_type_check CHECK (event_type IN (
        'registration','login','private_message','video_play','soundtrack_play',
        'chapter_read','comment_created','post_created','reaction_received',
        'section_visit','page_visit','secret_found','lyrics_opened',
        'soundtrack_download','playlist_created','video_download','character_view',
        'poll_vote','character_defended','questionnaire_completed',
        'special_event_joined','creative_challenge_joined','theory_created',
        'theory_confirmed','gallery_image_click','trailer_play','behind_scenes_play'
    ));

CREATE INDEX IF NOT EXISTS idx_app_badge_events_event_data
    ON app_badge_events USING GIN (event_data);
