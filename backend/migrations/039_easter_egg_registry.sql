-- Registry for discoverable hidden interactions. Existing badge event rows are preserved.
CREATE TABLE IF NOT EXISTS app_easter_eggs (
  id BIGSERIAL PRIMARY KEY,
  egg_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  series_key TEXT NOT NULL DEFAULT 'obecne',
  egg_type TEXT NOT NULL DEFAULT 'secret',
  placement TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_app_easter_eggs_active_series ON app_easter_eggs(is_active,series_key);

-- Expand the event check constraint without requiring a rewrite of migration 037.
DO $$
DECLARE constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name FROM pg_constraint
   WHERE conrelid='app_badge_events'::regclass AND contype='c'
     AND pg_get_constraintdef(oid) ILIKE '%event_type%';
  IF constraint_name IS NOT NULL THEN EXECUTE format('ALTER TABLE app_badge_events DROP CONSTRAINT %I',constraint_name); END IF;
END $$;
ALTER TABLE app_badge_events ADD CONSTRAINT app_badge_events_event_type_check CHECK (event_type IN (
 'registration','login','private_message','video_play','soundtrack_play','chapter_read',
 'comment_created','post_created','reaction_received','section_visit','page_visit','secret_found','site_visit',
 'lyrics_opened','soundtrack_download','playlist_created','video_download','character_view','poll_vote',
 'character_defended','questionnaire_completed','special_event_joined','creative_challenge_joined',
 'theory_created','theory_confirmed','gallery_image_click','trailer_play','behind_scenes_play'
));
