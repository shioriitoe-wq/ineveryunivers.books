-- Universal comments foundation. Additive migration; existing content is untouched.
CREATE TABLE IF NOT EXISTS app_content_comments (
    id BIGSERIAL PRIMARY KEY,
    resource_type TEXT NOT NULL,
    resource_id BIGINT NOT NULL,
    parent_id BIGINT NULL REFERENCES app_content_comments(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ NULL,
    CHECK (char_length(body) BETWEEN 1 AND 3000),
    CHECK (resource_type IN ('chapter', 'book', 'volume', 'track', 'video', 'community_thread'))
);

CREATE INDEX IF NOT EXISTS idx_content_comments_resource
    ON app_content_comments(resource_type, resource_id, created_at, id)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_content_comments_parent
    ON app_content_comments(parent_id, created_at, id)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS app_content_comment_reactions (
    comment_id BIGINT NOT NULL REFERENCES app_content_comments(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (comment_id, user_id, emoji),
    CHECK (emoji IN ('❤️', '😂', '😍', '😮', '👏', '😢', '🔥', '👍'))
);

CREATE INDEX IF NOT EXISTS idx_content_comment_reactions_comment
    ON app_content_comment_reactions(comment_id);
