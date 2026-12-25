-- Calendar events and editable event categories.
CREATE TABLE IF NOT EXISTS calendar_event_categories (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS calendar_events (
    id BIGSERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    event_date DATE NOT NULL,
    category_id BIGINT REFERENCES calendar_event_categories(id) ON DELETE SET NULL,
    icon TEXT NOT NULL DEFAULT '✨',
    image_url TEXT NOT NULL DEFAULT '',
    body_html TEXT NOT NULL DEFAULT '',
    video_url TEXT NOT NULL DEFAULT '',
    audio_url TEXT NOT NULL DEFAULT '',
    link_url TEXT NOT NULL DEFAULT '',
    comments_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    created_by BIGINT REFERENCES app_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_date_status
    ON calendar_events (event_date, status);
CREATE INDEX IF NOT EXISTS idx_calendar_events_category
    ON calendar_events (category_id);

INSERT INTO calendar_event_categories (name, slug) VALUES
    ('Nová kapitola', 'nova-kapitola'),
    ('Nové video', 'nove-video'),
    ('Nová písnička', 'nova-pisnicka'),
    ('Nová kniha', 'nova-kniha'),
    ('Nové téma', 'nove-tema'),
    ('Nová rubrika', 'nova-rubrika'),
    ('Novinka', 'novinka')
ON CONFLICT (slug) DO NOTHING;
