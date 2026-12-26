-- Separate the decorative Filmoteka cover from the actual video stream.
ALTER TABLE media_videos ADD COLUMN IF NOT EXISTS cover_url TEXT NOT NULL DEFAULT '';
ALTER TABLE media_videos ADD COLUMN IF NOT EXISTS cover_position_x DOUBLE PRECISION NOT NULL DEFAULT 50;
ALTER TABLE media_videos ADD COLUMN IF NOT EXISTS cover_position_y DOUBLE PRECISION NOT NULL DEFAULT 50;
ALTER TABLE media_videos ADD COLUMN IF NOT EXISTS cover_scale DOUBLE PRECISION NOT NULL DEFAULT 1;

-- Preserve existing uploaded poster images as the new list cover.
UPDATE media_videos
SET cover_url = poster_url
WHERE COALESCE(cover_url, '') = ''
  AND COALESCE(poster_url, '') <> '';
