-- Category-level completion and permanent Hall of Fame awards.
ALTER TABLE app_badge_categories ADD COLUMN IF NOT EXISTS is_completed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS app_badge_category_completions (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    category_id BIGINT NOT NULL REFERENCES app_badge_categories(id) ON DELETE RESTRICT,
    category_title TEXT NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_badge_category_completion UNIQUE(user_id, category_id)
);
CREATE INDEX IF NOT EXISTS idx_badge_category_completions_date
    ON app_badge_category_completions(completed_at DESC, id DESC);
