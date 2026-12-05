-- Textual acquisition conditions, separate from the public italic badge comment.
ALTER TABLE app_badges
    ADD COLUMN IF NOT EXISTS conditions TEXT NOT NULL DEFAULT '';
