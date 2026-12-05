-- Queue for one-time, site-wide badge award popups.
-- A popup is acknowledged only after the frontend has displayed it.
CREATE TABLE IF NOT EXISTS app_badge_award_notifications (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    badge_id BIGINT NOT NULL REFERENCES app_badges(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    acknowledged_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_badge_award_notifications_pending
    ON app_badge_award_notifications(user_id, created_at ASC)
    WHERE acknowledged_at IS NULL;
