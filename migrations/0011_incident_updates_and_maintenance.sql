CREATE TABLE incident_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  posted_at INTEGER NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('investigating', 'identified', 'monitoring', 'resolved')),
  message TEXT NOT NULL
);
CREATE INDEX idx_incident_updates ON incident_updates(incident_id, posted_at, id);

CREATE TABLE maintenance_windows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  cancelled_at INTEGER
);
CREATE INDEX idx_maintenance_monitor_time ON maintenance_windows(monitor_id, starts_at, ends_at);

ALTER TABLE checks ADD COLUMN planned INTEGER NOT NULL DEFAULT 0;
