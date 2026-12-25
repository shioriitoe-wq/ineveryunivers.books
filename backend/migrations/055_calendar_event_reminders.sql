-- User subscriptions to one-day-before calendar reminders.
CREATE TABLE IF NOT EXISTS calendar_event_reminders (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    event_id BIGINT NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ,
    email_sent_at TIMESTAMPTZ,
    CONSTRAINT uq_calendar_event_reminders_user_event UNIQUE (user_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_calendar_event_reminders_due
    ON calendar_event_reminders (event_id, sent_at, email_sent_at);
