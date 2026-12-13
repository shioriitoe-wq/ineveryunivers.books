-- Real editorial storage for Zápisky z vesmíru.
-- Deliberately creates an empty table: frontend demo articles are not imported.
CREATE TABLE IF NOT EXISTS newsletter_articles (
    id BIGSERIAL PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title VARCHAR(180) NOT NULL,
    excerpt TEXT NOT NULL DEFAULT '',
    body_html TEXT NOT NULL DEFAULT '',
    category VARCHAR(80) NOT NULL DEFAULT 'Oznámení',
    tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    cover_image TEXT NOT NULL DEFAULT '',
    cover_class VARCHAR(40) NOT NULL DEFAULT 'picnic',
    cover_eyebrow VARCHAR(80) NOT NULL DEFAULT '',
    author VARCHAR(120) NOT NULL DEFAULT '',
    status VARCHAR(16) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),
    placements TEXT[] NOT NULL DEFAULT ARRAY['zapiski']::TEXT[],
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_newsletter_articles_public
    ON newsletter_articles (status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_newsletter_articles_placements
    ON newsletter_articles USING GIN (placements);

-- Existing demo comment IDs must not accidentally attach to the first real article.
-- New article IDs begin above every resource_id already used by newsletter comments.
SELECT setval(
    pg_get_serial_sequence('newsletter_articles', 'id'),
    GREATEST(
        COALESCE((SELECT MAX(resource_id) FROM app_content_comments
                  WHERE resource_type = 'newsletter_article'), 0),
        0
    ) + 1,
    FALSE
);
