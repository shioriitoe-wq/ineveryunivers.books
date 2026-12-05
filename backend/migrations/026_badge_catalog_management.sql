-- Additive badge catalog management. Existing badges and user awards are preserved.
CREATE TABLE IF NOT EXISTS app_badge_categories (
    id BIGSERIAL PRIMARY KEY,
    category_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE app_badges
    ADD COLUMN IF NOT EXISTS category_id BIGINT NULL REFERENCES app_badge_categories(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS condition_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS max_awards INTEGER NULL,
    ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_app_badges_category ON app_badges(category_id, created_at);

INSERT INTO app_badge_categories (category_key, title, description, sort_order) VALUES
 ('fakt-posledni-stranka', 'Fakt poslední stránka!', 'Knihy, kapitoly a čtenářské výkony.', 1),
 ('posledni-mozkova-bunka', '#poslednímozkovábuňka', 'Komunita, komentáře, zprávy a přátelství.', 2),
 ('plot-twist', 'Plot twist!', 'Objevování webu, hledání a skrytá překvapení.', 3),
 ('thetractorlvldk', 'TheTractorlvlDK', 'Hudba, soundtracky a písničky.', 4),
 ('not-your-theo-official', '#notYOURTheoOfficial', 'Videa a Filmotéka.', 5),
 ('nech-me-domluvit', 'Nech mě domluvit!', 'Vlastní názory, příspěvky a kreativita.', 6),
 ('omylem-legendarni', 'Omylem legendární', 'Speciální, časově omezené a tajné odznaky.', 7)
ON CONFLICT (category_key) DO NOTHING;
