-- Anonymous alert devices: severe-weather push without accounts.
-- The worker also creates this table on first use (alert-devices.js), so applying this is optional.
CREATE TABLE IF NOT EXISTS alert_devices (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  token TEXT,
  endpoint TEXT,
  p256dh TEXT,
  auth TEXT,
  places TEXT NOT NULL,
  settings TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
