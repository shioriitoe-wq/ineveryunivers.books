-- Enable independent comment threads on individual character profiles.
ALTER TABLE app_content_comments
    DROP CONSTRAINT IF EXISTS app_content_comments_resource_type_check;

ALTER TABLE app_content_comments
    ADD CONSTRAINT app_content_comments_resource_type_check
    CHECK (resource_type IN (
        'chapter', 'book', 'volume', 'track', 'video', 'community_thread',
        'books_home', 'character', 'vespera_character'
    ));
