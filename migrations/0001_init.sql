-- Monitors: what to check and how.
CREATE TABLE monitors (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT    NOT NULL,
  url               TEXT    NOT NULL,
  method            TEXT    NOT NULL DEFAULT 'GET',          -- GET | HEAD
  interval_minutes  INTEGER NOT NULL DEFAULT 5,
  timeout_ms        INTEGER NOT NULL DEFAULT 15000,
  slow_ms           INTEGER NOT NULL DEFAULT 3000,           -- response time above this = degraded
  expected_status   INTEGER,                                 -- NULL = any 2xx/3xx
  keyword           TEXT,                                    -- must appear in the body
  follow_redirects  INTEGER NOT NULL DEFAULT 1,
  paused            INTEGER NOT NULL DEFAULT 0,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  -- runtime state
  state             TEXT    NOT NULL DEFAULT 'unknown',      -- unknown | up | degraded | down
  last_checked_at   INTEGER,                                 -- epoch ms
  last_change_at    INTEGER,
  last_alert_at     INTEGER,
  last_alert_state  TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

-- Raw check results (kept ~30 days).
CREATE TABLE checks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id   INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  ts           INTEGER NOT NULL,                             -- epoch ms
  state        TEXT    NOT NULL,                             -- up | degraded | down
  http_status  INTEGER,
  response_ms  INTEGER,
  ttfb_ms      INTEGER,
  error        TEXT
);
CREATE INDEX idx_checks_monitor_ts ON checks(monitor_id, ts);
CREATE INDEX idx_checks_ts ON checks(ts);

-- Daily rollups (kept ~1 year). day = YYYY-MM-DD in STATUS_TIMEZONE.
CREATE TABLE daily (
  monitor_id       INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  day              TEXT    NOT NULL,
  total            INTEGER NOT NULL DEFAULT 0,
  up               INTEGER NOT NULL DEFAULT 0,
  degraded         INTEGER NOT NULL DEFAULT 0,
  down             INTEGER NOT NULL DEFAULT 0,
  response_sum     INTEGER NOT NULL DEFAULT 0,
  response_count   INTEGER NOT NULL DEFAULT 0,
  worst            INTEGER NOT NULL DEFAULT 0,               -- 0 up, 1 degraded, 2 down
  PRIMARY KEY (monitor_id, day)
);

-- Incidents: opened when a monitor goes degraded/down, closed when it recovers.
CREATE TABLE incidents (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id   INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  severity     TEXT    NOT NULL,                             -- degraded | down (worst seen)
  started_at   INTEGER NOT NULL,
  ended_at     INTEGER,
  cause        TEXT
);
CREATE INDEX idx_incidents_monitor ON incidents(monitor_id, started_at);
CREATE INDEX idx_incidents_open ON incidents(ended_at);

-- The owner's sites.
INSERT INTO monitors (name, url, sort_order, created_at, updated_at) VALUES
  ('Portfolio',       'https://baniamin.com/',          10, unixepoch() * 1000, unixepoch() * 1000),
  ('Portfolio (www)', 'https://www.baniamin.com/',      20, unixepoch() * 1000, unixepoch() * 1000),
  ('Burnrate',        'https://burnrate.baniamin.com/', 30, unixepoch() * 1000, unixepoch() * 1000),
  ('DevTools',        'https://tools.baniamin.com/',    40, unixepoch() * 1000, unixepoch() * 1000),
  ('Present Me',      'https://present.baniamin.com/',  50, unixepoch() * 1000, unixepoch() * 1000),
  ('Drop',            'https://drop.baniamin.com/',     60, unixepoch() * 1000, unixepoch() * 1000);
