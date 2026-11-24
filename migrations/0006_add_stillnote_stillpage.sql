-- Monitor Stillnote and Stillpage, which share one account system. One statement per site,
-- each skipped if that URL is already monitored (e.g. added by hand).

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Stillnote', 'https://stillnote.baniamin.com/', 250, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://stillnote.baniamin.com/', 'https://stillnote.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Stillpage', 'https://stillpage.baniamin.com/', 260, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://stillpage.baniamin.com/', 'https://stillpage.baniamin.com'));
