CREATE TABLE IF NOT EXISTS hvezdny_sum_threads (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    category VARCHAR(32) NOT NULL CHECK (category IN ('theories','fanfiction','fanart','soundtrack','filmoteka','free')),
    book_id INTEGER NULL REFERENCES books(id) ON DELETE SET NULL,
    title VARCHAR(140) NOT NULL,
    body TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'published' CHECK (status IN ('published','hidden','deleted')),
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hvezdny_sum_threads_feed
    ON hvezdny_sum_threads (status, is_pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hvezdny_sum_threads_category
    ON hvezdny_sum_threads (category, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hvezdny_sum_threads_book
    ON hvezdny_sum_threads (book_id, status, created_at DESC);
