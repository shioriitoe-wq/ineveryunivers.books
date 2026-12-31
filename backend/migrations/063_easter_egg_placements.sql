-- Configurable frontend placement and direct badge reward for hidden discoveries.
ALTER TABLE app_easter_eggs
  ADD COLUMN IF NOT EXISTS badge_key TEXT NULL,
  ADD COLUMN IF NOT EXISTS placement_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS action_type TEXT NOT NULL DEFAULT 'reward',
  ADD COLUMN IF NOT EXISTS target_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reward_message TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_app_easter_eggs_badge_key ON app_easter_eggs(badge_key);
