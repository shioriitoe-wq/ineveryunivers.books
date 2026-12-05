-- Place legacy uncategorized badges into the seven existing collection categories.
-- Additive, idempotent updates only; no badge or award rows are deleted.
UPDATE app_badges
SET category_id=(SELECT id FROM app_badge_categories WHERE category_key='fakt-posledni-stranka'), updated_at=NOW()
WHERE badge_key='bookworm' AND category_id IS NULL;

UPDATE app_badges
SET category_id=(SELECT id FROM app_badge_categories WHERE category_key='plot-twist'), updated_at=NOW()
WHERE badge_key='first_steps' AND category_id IS NULL;

UPDATE app_badges
SET category_id=(SELECT id FROM app_badge_categories WHERE category_key='omylem-legendarni'), updated_at=NOW()
WHERE badge_key='pioneer' AND category_id IS NULL;

-- The automatic-award engine was introduced after some accounts already existed.
-- Backfill one idempotent registration event per existing account so registration
-- badges can be awarded to those members as well.
INSERT INTO app_badge_events(user_id,event_type,reference_key,created_at)
SELECT id,'registration','account-created',created_at
FROM app_users
WHERE created_at IS NOT NULL
ON CONFLICT (user_id,event_type,reference_key) WHERE reference_key IS NOT NULL DO NOTHING;

-- Award all active registration badges whose configured threshold is already met.
-- Existing awards are preserved; the composite primary key prevents duplicates.
INSERT INTO app_user_badges(user_id,badge_id,awarded_by)
SELECT DISTINCT e.user_id,b.id,NULL::BIGINT
FROM app_badge_events e
JOIN app_badges b ON b.is_active=TRUE
WHERE e.event_type='registration'
  AND COALESCE(b.condition_config->>'event',CASE WHEN b.badge_key='first_steps' THEN 'registration' ELSE '' END)='registration'
  AND (
    SELECT COUNT(*)
    FROM app_badge_events counted
    WHERE counted.user_id=e.user_id AND counted.event_type='registration'
  ) >= COALESCE(NULLIF(b.condition_config->>'threshold','')::INTEGER,1)
ON CONFLICT (user_id,badge_id) DO NOTHING;

