-- Monitor the Endpoints Worker on all three hosts: the API Mock Server, the Webhook Inspector
-- and the combined landing page. Each insert is skipped if that URL is already monitored
-- (e.g. added by hand from the admin page).
INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT v.name, v.url, v.sort_order, unixepoch() * 1000, unixepoch() * 1000
FROM (
  SELECT 'API Mock Server'   AS name, 'https://mock.baniamin.com/'      AS url, 80 AS sort_order
  UNION ALL SELECT 'Webhook Inspector', 'https://hook.baniamin.com/',      90
  UNION ALL SELECT 'Endpoints',         'https://endpoints.baniamin.com/', 100
) AS v
WHERE NOT EXISTS (
  SELECT 1 FROM monitors m WHERE m.url IN (v.url, rtrim(v.url, '/'))
);
