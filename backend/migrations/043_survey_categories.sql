-- Add category grouping for public survey navigation. Existing surveys remain in Community.
BEGIN;
ALTER TABLE surveys ADD COLUMN IF NOT EXISTS category VARCHAR(24) NOT NULL DEFAULT 'community';
ALTER TABLE surveys DROP CONSTRAINT IF EXISTS surveys_category_check;
ALTER TABLE surveys ADD CONSTRAINT surveys_category_check CHECK (category IN ('community','books','music','design','ideas','other'));
CREATE INDEX IF NOT EXISTS idx_surveys_public_category ON surveys(category, status, created_at DESC);
COMMIT;
