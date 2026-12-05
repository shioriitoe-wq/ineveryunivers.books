-- Přidání svazků knih mezi položky, které si člen může uložit do oblíbených.
-- Stávající oblíbené položky zůstávají zachované.
ALTER TABLE app_user_favorites
    DROP CONSTRAINT IF EXISTS app_user_favorites_item_type_check;

ALTER TABLE app_user_favorites
    ADD CONSTRAINT app_user_favorites_item_type_check
    CHECK (item_type IN ('book','volume','character','track','video','quote'));
