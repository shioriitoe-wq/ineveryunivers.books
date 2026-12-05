-- Uživatelské filmové sbírky v komunitních profilech.
-- Aditivní migrace: nezasahuje do existujících playlistů ani uložených oblíbených položek.

CREATE TABLE IF NOT EXISTS app_user_video_collections (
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
CREATE INDEX IF NOT EXISTS idx_app_user_video_collections_owner_order
    ON app_user_video_collections(user_id, sort_order, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_user_video_collections_public
    ON app_user_video_collections(visibility, updated_at DESC) WHERE visibility = 'public';

CREATE TABLE IF NOT EXISTS app_user_video_collection_items (
    collection_id BIGINT NOT NULL REFERENCES app_user_video_collections(id) ON DELETE CASCADE,
    video_id BIGINT NOT NULL REFERENCES media_videos(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (collection_id, video_id)
);
CREATE INDEX IF NOT EXISTS idx_app_user_video_collection_items_order
    ON app_user_video_collection_items(collection_id, sort_order, added_at);
