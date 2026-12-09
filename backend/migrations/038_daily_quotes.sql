-- Jeden společný veřejný citát pro všechny návštěvníky v rámci jednoho dne.
-- Při smazání citátu se denní výběr automaticky uvolní a může se vylosovat nový.
CREATE TABLE IF NOT EXISTS app_daily_quotes (
    quote_date DATE PRIMARY KEY,
    quote_id INTEGER NOT NULL REFERENCES character_quotes(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_daily_quotes_quote_id
    ON app_daily_quotes(quote_id);
