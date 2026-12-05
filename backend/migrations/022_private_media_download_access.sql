-- Private audio/video storage and independent download permissions.
-- Existing public media is migrated by the one-time script; no files are deleted here.
ALTER TABLE media_videos
    ADD COLUMN IF NOT EXISTS allow_download BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO access_resources (resource_key, label, resource_type, is_active)
VALUES
    ('media:download:soundtrack', 'Stahování skladeb', 'other', TRUE),
    ('media:download:videos', 'Stahování videí', 'other', TRUE)
ON CONFLICT (resource_key) DO NOTHING;

-- Place the download controls below their corresponding media sections. The
-- catalog synchronizer also enforces these parents on every catalog refresh.
UPDATE access_resources AS child
SET parent_resource_id = parent.id, updated_at = NOW()
FROM access_resources AS parent
WHERE (child.resource_key = 'media:download:soundtrack' AND parent.resource_key = 'section:soundtrack')
   OR (child.resource_key = 'media:download:videos' AND parent.resource_key = 'section:filmoteka');

-- Safe default: downloads require an authenticated account until changed in
-- Nastavení webu → Přístupová práva. Existing playback remains public.
INSERT INTO access_rules (resource_id, access_mode, locked_message)
SELECT id, 'authenticated', 'Odemkni si cestu do dalších světů. Přihlas se ke svému účtu.'
FROM access_resources
WHERE resource_key IN ('media:download:soundtrack', 'media:download:videos')
ON CONFLICT (resource_id) DO NOTHING;
