ALTER TABLE beta_tasks ADD COLUMN IF NOT EXISTS external_url TEXT NOT NULL DEFAULT '';
ALTER TABLE beta_tasks ADD COLUMN IF NOT EXISTS active_until TIMESTAMPTZ;
ALTER TABLE beta_tasks ADD COLUMN IF NOT EXISTS questions JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS beta_task_submissions (
    id BIGSERIAL PRIMARY KEY,
    task_id BIGINT NOT NULL REFERENCES beta_tasks(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    note TEXT NOT NULL DEFAULT '',
    external_url TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','needs_info','approved')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    UNIQUE(task_id, user_id)
);

CREATE TABLE IF NOT EXISTS beta_task_messages (
    id BIGSERIAL PRIMARY KEY,
    submission_id BIGINT NOT NULL REFERENCES beta_task_submissions(id) ON DELETE CASCADE,
    sender_id BIGINT REFERENCES app_users(id) ON DELETE SET NULL,
    sender_role VARCHAR(12) NOT NULL CHECK (sender_role IN ('admin','tester')),
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_beta_task_submissions_task ON beta_task_submissions(task_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_beta_task_submissions_user ON beta_task_submissions(user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_beta_task_messages_submission ON beta_task_messages(submission_id, created_at);

-- Preserve existing one-click completions as completed submissions for backwards compatibility.
INSERT INTO beta_task_submissions (task_id, user_id, submitted_at, status)
SELECT task_id, user_id, completed_at, 'approved'
FROM beta_task_completions
ON CONFLICT (task_id, user_id) DO NOTHING;
