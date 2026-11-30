-- Skip the insert if Bookshelf is already monitored.
INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Bookshelf', 'https://bookshelf.baniamin.com/', 290, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://bookshelf.baniamin.com/', 'https://bookshelf.baniamin.com'));
