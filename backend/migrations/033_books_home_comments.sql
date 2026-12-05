-- Add a dedicated shared discussion thread for the main Books landing page.
-- Existing book/chapter comments are preserved.
ALTER TABLE app_content_comments
    DROP CONSTRAINT IF EXISTS app_content_comments_resource_type_check;

ALTER TABLE app_content_comments
    ADD CONSTRAINT app_content_comments_resource_type_check
    CHECK (resource_type IN ('chapter', 'book', 'volume', 'track', 'video', 'community_thread', 'books_home'));
