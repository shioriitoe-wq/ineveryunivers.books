-- Independent pre-launch mode. Existing maintenance and site status settings stay unchanged.
ALTER TABLE site_settings
    ADD COLUMN IF NOT EXISTS countdown_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS countdown_target_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS countdown_title TEXT NOT NULL DEFAULT 'Brány vesmíru se brzy otevřou',
    ADD COLUMN IF NOT EXISTS countdown_message TEXT NOT NULL DEFAULT 'Připravujeme pro vás nový svět. Těšíme se na společné setkání.';
