-- Monitor the four engineering-lab projects. One statement per site (D1 caps
-- compound SELECTs), each skipped if that URL is already monitored (e.g. added by hand).

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Rate Limit Lab', 'https://ratelimit.baniamin.com/', 210, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://ratelimit.baniamin.com/', 'https://ratelimit.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Query Explain Visualizer', 'https://explain.baniamin.com/', 220, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://explain.baniamin.com/', 'https://explain.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Idempotency Playground', 'https://idempotency.baniamin.com/', 230, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://idempotency.baniamin.com/', 'https://idempotency.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Cron Watch', 'https://cron.baniamin.com/', 240, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://cron.baniamin.com/', 'https://cron.baniamin.com'));
