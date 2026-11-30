INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Quran & Hadith', 'https://quran.baniamin.com/', 300, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://quran.baniamin.com/', 'https://quran.baniamin.com'));
