-- Editable beta submissions and a consistent timestamp for revisions.
ALTER TABLE beta_task_submissions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE beta_task_messages ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Keep indexes useful for task -> tester -> submission administration.
CREATE INDEX IF NOT EXISTS idx_beta_task_submissions_task_user ON beta_task_submissions(task_id, user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_beta_announcements_published_date ON beta_announcements(is_published, created_at DESC);
