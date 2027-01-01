-- Email verification tokens. Existing accounts are grandfathered as verified.
UPDATE app_users
SET email_verified_at = COALESCE(email_verified_at, created_at), updated_at = updated_at
WHERE email_verified_at IS NULL;

CREATE TABLE IF NOT EXISTS app_email_verification_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_email_verification_tokens_user
    ON app_email_verification_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_app_email_verification_tokens_expiry
    ON app_email_verification_tokens (expires_at);
