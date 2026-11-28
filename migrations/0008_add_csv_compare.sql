-- Skip the insert if the URL is already monitored.
INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'CSV Compare', 'https://csv-compare.baniamin.com/', 280, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://csv-compare.baniamin.com/', 'https://csv-compare.baniamin.com'));
