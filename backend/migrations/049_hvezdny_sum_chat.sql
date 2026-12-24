-- Shared short-message chat for Hvězdný šum.
CREATE TABLE IF NOT EXISTS hvezdny_sum_chat_messages (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    body VARCHAR(1000) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (char_length(body) BETWEEN 1 AND 1000)
);
CREATE INDEX IF NOT EXISTS idx_hvezdny_sum_chat_messages_created
    ON hvezdny_sum_chat_messages (id DESC);
