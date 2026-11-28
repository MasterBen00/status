-- Skip the insert if the URL is already monitored.
INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Redact', 'https://redact.baniamin.com/', 270, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://redact.baniamin.com/', 'https://redact.baniamin.com'));
