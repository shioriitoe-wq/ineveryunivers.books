-- Add scheduled publication support for book chapters.
-- Scheduled chapters remain concepts and are activated by the chapter API
-- after their timestamp has passed.
ALTER TABLE chapters
    ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_chapters_scheduled_publication
    ON chapters (scheduled_at, book_id)
    WHERE status = 'concept' AND scheduled_at IS NOT NULL;
