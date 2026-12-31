-- Final set of 16 image-based secret interactions.
INSERT INTO app_easter_eggs
  (egg_key,title,description,series_key,egg_type,placement,is_active,placement_config,action_type,target_url,reward_message)
VALUES
  ('dragonfly_notes','Vážka v Zápiscích','Skrytá vážka v Zápiscích z vesmíru.','lovci_tajemstvi','dragonfly','/community/newsletter',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('dragonfly_surveys','Vážka v dotaznících','Skrytá vážka v dotaznících a anketách.','lovci_tajemstvi','dragonfly','/community/surveys',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('dragonfly_aeil','Vážka v AEIL','Skrytá vážka v úvodní stránce AEIL.','lovci_tajemstvi','dragonfly','/books/aeil',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('dragonfly_vespera','Vážka ve Vesperě','Skrytá vážka v úvodní stránce Vespery.','lovci_tajemstvi','dragonfly','/books/vespera',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('film_camera','Filmová kamera','Kliknutí na kameru ve Filmotéce ji zapne nebo vypne.','lovci_tajemstvi','camera','/videos',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('vespera_ring','Prsten Vespery','Tajemný prsten v dokumentech Vespery.','lovci_tajemstvi','ring','/books/vespera/documents',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('aeil_castle','Hrad AEIL','Skryté tajemství hradu na úvodní stránce AEIL.','lovci_tajemstvi','castle','/books/aeil',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('winter_ornament','Vánoční ozdoba','Ozdoba v zimní kapitole s Alexem a Benem.','lovci_tajemstvi','chapter','/books/nezacalo/chapters',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('autumn_leaves','Podzimní listy','Listy v podzimní kapitole s Tádou a Matym.','lovci_tajemstvi','chapter','/books/nezacalo/chapters',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('secret_key','Tajný klíč','Klíč na profilu Benjamina Faita otevírá bonusový příběh.','lovci_tajemstvi','key','/project/1/characters/2',TRUE,'{"page_path":"__embedded__","start":"21:00","end":"23:00"}'::jsonb,'link','/tajne/klic',''),
  ('volume_star','Hvězdička ve svazcích','Skrytá hvězdička u popisů svazků.','lovci_tajemstvi','volume','/books/nezacalo-series',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('feedback_envelope','Zapečetěná obálka','Tajný symbol v části Stížnosti a problémy.','lovci_tajemstvi','envelope','/account',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('calendar_constellation','Souhvězdí','Souhvězdí v nočním režimu kalendáře.','lovci_tajemstvi','constellation','/community/calendar',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('music_record','Ztracená deska','Hudební stopa vedoucí na Spotify.','lovci_tajemstvi','music','/soundtracks',TRUE,'{"page_path":"__embedded__"}'::jsonb,'link','https://open.spotify.com/search/In%20Every%20Universe',''),
  ('users_brain','Mozek komunity','Skrytý obrázek v seznamu uživatelů.','lovci_tajemstvi','community','/community/fans',TRUE,'{"page_path":"__embedded__"}'::jsonb,'reward','',''),
  ('secret_brush','Tajný štětec','Štětec v jarní kapitole otevírá bonusový příběh.','lovci_tajemstvi','chapter','/books/nezacalo/chapters',TRUE,'{"page_path":"__embedded__","start":"21:00","end":"00:00"}'::jsonb,'link','/tajne/stetec','')
-- Existing discoveries may have been customized directly in production.
-- Keep those values intact; only create records that are genuinely missing.
ON CONFLICT (egg_key) DO NOTHING;

UPDATE app_badges SET condition_config='{"version":2,"logic":"all","conditions":[{"event":"secret_found","metric":"distinct_subjects","threshold":4,"filters":{"egg_type":{"op":"eq","value":"dragonfly"}}}]}'::jsonb, updated_at=NOW() WHERE lower(title)=lower('Lovec vážek') AND condition_config IS DISTINCT FROM '{"version":2,"logic":"all","conditions":[{"event":"secret_found","metric":"distinct_subjects","threshold":4,"filters":{"egg_type":{"op":"eq","value":"dragonfly"}}}]}'::jsonb;
UPDATE app_badges SET condition_config='{"version":2,"logic":"all","conditions":[{"event":"secret_found","metric":"distinct_subjects","threshold":16,"filters":{"series_key":{"op":"eq","value":"lovci_tajemstvi"}}}]}'::jsonb, updated_at=NOW() WHERE lower(title)=lower('Detektivní ústav') AND condition_config IS DISTINCT FROM '{"version":2,"logic":"all","conditions":[{"event":"secret_found","metric":"distinct_subjects","threshold":16,"filters":{"series_key":{"op":"eq","value":"lovci_tajemstvi"}}}]}'::jsonb;
UPDATE app_badges SET condition_config='{"version":2,"logic":"all","conditions":[{"event":"secret_found","metric":"distinct_subjects","threshold":16}]}'::jsonb, updated_at=NOW() WHERE lower(title)=lower('CSI: InEveryUniverse') AND condition_config IS DISTINCT FROM '{"version":2,"logic":"all","conditions":[{"event":"secret_found","metric":"distinct_subjects","threshold":16}]}'::jsonb;
