-- Monitor tasnia.baniamin.com (Vercel). Skips the insert if a monitor for this URL already exists,
-- e.g. one added by hand from the admin page.
INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Tasnia', 'https://tasnia.baniamin.com/', 70, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (
  SELECT 1 FROM monitors WHERE url IN ('https://tasnia.baniamin.com/', 'https://tasnia.baniamin.com')
);
