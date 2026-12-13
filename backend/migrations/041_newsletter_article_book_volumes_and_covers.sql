-- Link editorial articles to the existing book/volume hierarchy and store reusable default covers.
-- Existing article rows remain untouched and receive NULL book/volume links.
BEGIN;

ALTER TABLE newsletter_articles
    ADD COLUMN IF NOT EXISTS book_id BIGINT REFERENCES books(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS volume_id BIGINT REFERENCES volumes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_newsletter_articles_book_volume
    ON newsletter_articles (book_id, volume_id);

CREATE TABLE IF NOT EXISTS newsletter_cover_settings (
    id BIGSERIAL PRIMARY KEY,
    scope_type VARCHAR(16) NOT NULL CHECK (scope_type IN ('category', 'book', 'volume')),
    scope_key TEXT NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT '',
    book_id BIGINT REFERENCES books(id) ON DELETE CASCADE,
    volume_id BIGINT REFERENCES volumes(id) ON DELETE CASCADE,
    cover_image TEXT NOT NULL,
    cover_class VARCHAR(40) NOT NULL DEFAULT 'picnic',
    cover_eyebrow VARCHAR(80) NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (scope_type, scope_key)
);

CREATE INDEX IF NOT EXISTS idx_newsletter_cover_settings_book_volume
    ON newsletter_cover_settings (book_id, volume_id);

COMMIT;
