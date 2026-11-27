-- Resumable background synchronization for exact-locale chatbot indexes.
-- English was indexed before multilingual rollout; the six additional public
-- locales are seeded here and processed incrementally by the existing cron.

CREATE TABLE IF NOT EXISTS chatbot_sync_cursors (
  locale TEXT NOT NULL
    CHECK (locale IN ('fr', 'de', 'es', 'ja', 'ko', 'zh')),
  collection TEXT NOT NULL
    CHECK (collection IN ('pages', 'posts', 'products', 'services')),
  after_id TEXT NOT NULL DEFAULT '',
  chunk_offset INTEGER NOT NULL DEFAULT 0
    CHECK (chunk_offset >= 0),
  expected_revision_id TEXT,
  next_run_at TEXT NOT NULL DEFAULT (datetime('now')),
  lease_until TEXT,
  cycle_count INTEGER NOT NULL DEFAULT 0
    CHECK (cycle_count >= 0),
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (locale, collection)
);

INSERT OR IGNORE INTO chatbot_sync_cursors (locale, collection)
VALUES
  ('fr', 'pages'), ('fr', 'posts'), ('fr', 'products'), ('fr', 'services'),
  ('de', 'pages'), ('de', 'posts'), ('de', 'products'), ('de', 'services'),
  ('es', 'pages'), ('es', 'posts'), ('es', 'products'), ('es', 'services'),
  ('ja', 'pages'), ('ja', 'posts'), ('ja', 'products'), ('ja', 'services'),
  ('ko', 'pages'), ('ko', 'posts'), ('ko', 'products'), ('ko', 'services'),
  ('zh', 'pages'), ('zh', 'posts'), ('zh', 'products'), ('zh', 'services');

CREATE INDEX IF NOT EXISTS chatbot_sync_cursors_due
  ON chatbot_sync_cursors (next_run_at, lease_until, updated_at);
