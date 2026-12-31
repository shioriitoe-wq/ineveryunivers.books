-- Add the dedicated chapter-open event to the database constraint as well as
-- the Python badge engine. Keep every previously supported event.
DO $$
DECLARE constraint_name TEXT;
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

ALTER TABLE app_badge_events ADD CONSTRAINT app_badge_events_event_type_check CHECK (event_type IN (
    'registration','login','private_message','video_play','soundtrack_play',
    'chapter_opened','chapter_read','comment_created','post_created','reaction_received',
    'section_visit','page_visit','secret_found','site_visit','lyrics_opened',
    'soundtrack_download','playlist_created','video_download','character_view','poll_vote',
    'character_defended','questionnaire_completed','special_event_joined',
    'creative_challenge_joined','theory_created','theory_confirmed',
    'gallery_image_click','trailer_play','behind_scenes_play'
));

-- Launch badge rules for book reading and community activity.
-- Idempotent and non-destructive: only updates existing matching badges;
-- existing awards and badge catalog entries are preserved.

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"chapter_opened","metric":"count","threshold":1,"filters":{"chapter_number":{"op":"eq","value":1}}}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Jen nakouknu');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"chapter_read","metric":"distinct_subjects","threshold":3}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Ještě jednu!');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"chapter_read","metric":"distinct_days","threshold":3,"time":{"timezone":"Europe/Prague"}}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Musíš si srovnat priority!');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"comment_created","metric":"count","threshold":1}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('První komentář');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"comment_created","metric":"count","threshold":5}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Komentátor');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"post_created","metric":"count","threshold":1}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Mám k tomu poznámku!');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"post_created","metric":"count","threshold":3}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Nech mě domluvit!');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"theory_created","metric":"count","threshold":1}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Teorie číslo 14');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"theory_created","metric":"count","threshold":3}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Neberte mi mikrofon');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"private_message","metric":"count","threshold":1}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Sociální experiment');

UPDATE app_badges
SET condition_config = '{"version":2,"logic":"all","conditions":[{"event":"private_message","metric":"distinct_subjects","threshold":3}]}'::jsonb,
    updated_at = NOW()
WHERE lower(title) = lower('Mamí, můžu za kámošema?');
