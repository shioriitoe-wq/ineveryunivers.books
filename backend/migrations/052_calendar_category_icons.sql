ALTER TABLE calendar_event_categories
    ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT '✨';

UPDATE calendar_event_categories
SET icon = CASE slug
    WHEN 'nova-kapitola' THEN '📖'
    WHEN 'nove-video' THEN '🎬'
    WHEN 'nova-pisnicka' THEN '🎵'
    WHEN 'nova-kniha' THEN '📚'
    WHEN 'nove-tema' THEN '💬'
    WHEN 'nova-rubrika' THEN '✨'
    WHEN 'novinka' THEN '🌟'
    ELSE '✨'
END;
