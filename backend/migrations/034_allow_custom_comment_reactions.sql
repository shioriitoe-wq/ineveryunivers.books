-- Allow the 48 custom InEveryUniverse emojis as comment reactions.
-- Preserve the existing eight standard reactions.

ALTER TABLE app_content_comment_reactions
    DROP CONSTRAINT IF EXISTS app_content_comment_reactions_emoji_check;

ALTER TABLE app_content_comment_reactions
    ADD CONSTRAINT app_content_comment_reactions_emoji_check
    CHECK (
        emoji IN ('❤️', '😂', '😍', '😮', '👏', '😢', '🔥', '👍')
        OR emoji ~ '^:iu_(4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]):$'
    );
