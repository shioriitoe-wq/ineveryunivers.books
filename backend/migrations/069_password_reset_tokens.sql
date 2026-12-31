CREATE TABLE IF NOT EXISTS app_password_reset_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_password_reset_tokens_user
    ON app_password_reset_tokens (user_id);

CREATE INDEX IF NOT EXISTS idx_app_password_reset_tokens_expiry
    ON app_password_reset_tokens (expires_at);
