-- Monitor the ten projects launched in November 2026. One statement per site (D1 caps
-- compound SELECTs), each skipped if that URL is already monitored (e.g. added by hand).

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'System Design Playground', 'https://design.baniamin.com/', 110, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://design.baniamin.com/', 'https://design.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Dhaka Air', 'https://air.baniamin.com/', 120, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://air.baniamin.com/', 'https://air.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Bangladesh in Data', 'https://data.baniamin.com/', 130, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://data.baniamin.com/', 'https://data.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Digest', 'https://digest.baniamin.com/', 140, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://digest.baniamin.com/', 'https://digest.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Rides', 'https://rides.baniamin.com/', 150, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://rides.baniamin.com/', 'https://rides.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Prayer Companion', 'https://prayer.baniamin.com/', 160, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://prayer.baniamin.com/', 'https://prayer.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Desk Break', 'https://fitness.baniamin.com/', 170, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://fitness.baniamin.com/', 'https://fitness.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Medicine Reminder', 'https://meds.baniamin.com/', 180, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://meds.baniamin.com/', 'https://meds.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Carousel Studio', 'https://carousel.baniamin.com/', 190, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://carousel.baniamin.com/', 'https://carousel.baniamin.com'));

INSERT INTO monitors (name, url, sort_order, created_at, updated_at)
SELECT 'Learn Java Visually', 'https://java.baniamin.com/', 200, unixepoch() * 1000, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM monitors WHERE url IN ('https://java.baniamin.com/', 'https://java.baniamin.com'));
