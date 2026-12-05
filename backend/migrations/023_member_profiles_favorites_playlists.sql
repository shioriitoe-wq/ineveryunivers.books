-- Rozšíření veřejných členských profilů, oblíbených položek a uživatelských playlistů.
-- Migrace je aditivní: zachovává stávající účty, profily, odznaky i soundtracky.

ALTER TABLE app_user_profiles
    ADD COLUMN IF NOT EXISTS profile_motto TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS show_bio BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS show_motto BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS show_favorites BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS show_playlists BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS show_activity BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE app_user_profiles
    DROP CONSTRAINT IF EXISTS app_user_profiles_profile_motto_length;
ALTER TABLE app_user_profiles
    ADD CONSTRAINT app_user_profiles_profile_motto_length
    CHECK (char_length(profile_motto) <= 180);

CREATE TABLE IF NOT EXISTS app_user_favorites (
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    item_type TEXT NOT NULL CHECK (item_type IN ('book','character','track','video','quote')),
    item_id BIGINT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, item_type, item_id)
);
CREATE INDEX IF NOT EXISTS idx_app_user_favorites_user_order
    ON app_user_favorites(user_id, item_type, sort_order, created_at DESC);

CREATE TABLE IF NOT EXISTS app_user_playlists (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    cover_url TEXT NOT NULL DEFAULT '',
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (char_length(title) BETWEEN 1 AND 80),
    CHECK (char_length(description) <= 500),
    CHECK (char_length(cover_url) <= 2048)
);
CREATE INDEX IF NOT EXISTS idx_app_user_playlists_owner_order
    ON app_user_playlists(user_id, sort_order, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_user_playlists_public
    ON app_user_playlists(visibility, updated_at DESC) WHERE visibility = 'public';

CREATE TABLE IF NOT EXISTS app_user_playlist_tracks (
    playlist_id BIGINT NOT NULL REFERENCES app_user_playlists(id) ON DELETE CASCADE,
    track_id BIGINT NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (playlist_id, track_id)
);
CREATE INDEX IF NOT EXISTS idx_app_user_playlist_tracks_order
    ON app_user_playlist_tracks(playlist_id, sort_order, added_at);

CREATE TABLE IF NOT EXISTS app_user_activity (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    activity_type TEXT NOT NULL,
    description TEXT NOT NULL,
    entity_id BIGINT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (char_length(activity_type) <= 40),
    CHECK (char_length(description) BETWEEN 1 AND 240)
);
CREATE INDEX IF NOT EXISTS idx_app_user_activity_user_date
    ON app_user_activity(user_id, created_at DESC, id DESC);
