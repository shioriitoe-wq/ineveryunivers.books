-- Soukromé podněty běžných registrovaných uživatelů.
-- Oddělené od beta_issues a beta_ideas, aby se nemíchala interní beta zpětná vazba.
CREATE TABLE IF NOT EXISTS beta_user_feedback (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('issue','idea')),
    title VARCHAR(180) NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'other',
    body_html TEXT NOT NULL,
    direct_url TEXT NOT NULL DEFAULT '',
    status VARCHAR(32) NOT NULL DEFAULT 'new',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT beta_user_feedback_status_check CHECK (
      status IN ('new','reviewing','waiting_user','in_progress','resolved','rejected','planned')
    )
);
CREATE INDEX IF NOT EXISTS idx_beta_user_feedback_kind_updated
    ON beta_user_feedback(kind, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_beta_user_feedback_user_updated
    ON beta_user_feedback(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS beta_user_feedback_messages (
    id BIGSERIAL PRIMARY KEY,
    feedback_id BIGINT NOT NULL REFERENCES beta_user_feedback(id) ON DELETE CASCADE,
    author_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    body_html TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_beta_user_feedback_messages_thread
    ON beta_user_feedback_messages(feedback_id, created_at, id);
