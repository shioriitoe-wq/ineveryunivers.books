-- Kalendář: nahrazení emoji ikon kategorií vlastními WebP obrázky.
-- Soubory musí být dostupné ve frontend/public/symboly/.

ALTER TABLE calendar_event_categories
    ALTER COLUMN icon SET DEFAULT '/symboly/rubrika.webp';

UPDATE calendar_event_categories
SET icon = CASE slug
    WHEN 'nova-kapitola' THEN '/symboly/kapitola.webp'
    WHEN 'nova-kniha' THEN '/symboly/kniha.webp'
    WHEN 'novinka' THEN '/symboly/novinka.webp'
    WHEN 'nova-pisnicka' THEN '/symboly/pisnicka.webp'
    WHEN 'nova-rubrika' THEN '/symboly/rubrika.webp'
    WHEN 'nove-tema' THEN '/symboly/tema.webp'
    WHEN 'nove-video' THEN '/symboly/video.webp'
    ELSE '/symboly/rubrika.webp'
END
WHERE slug IN (
    'nova-kapitola',
    'nova-kniha',
    'novinka',
    'nova-pisnicka',
    'nova-rubrika',
    'nove-tema',
    'nove-video'
);

-- Nově vytvořené kategorie dostanou výchozí ikonu rubriky.
