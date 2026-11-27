-- DrBulja chatbot storage and locale-filtered full-text index.
--
-- The base table already exists in production. Keeping its complete,
-- idempotent definition here makes fresh local/staging databases reproducible.

CREATE TABLE IF NOT EXISTS chatbot_chunks (
  chunk_id TEXT PRIMARY KEY,

  collection TEXT NOT NULL
    CHECK (
      collection IN (
        'pages',
        'posts',
        'products',
        'services'
      )
    ),

  entry_id TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en',
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  heading TEXT,
  body TEXT NOT NULL,
  source_url TEXT NOT NULL,

  chunk_index INTEGER NOT NULL
    CHECK (chunk_index >= 0),

  content_hash TEXT NOT NULL,
  source_revision_id TEXT,

  indexed_at TEXT NOT NULL
    DEFAULT (datetime('now')),

  updated_at TEXT NOT NULL
    DEFAULT (datetime('now')),

  UNIQUE (
    collection,
    entry_id,
    locale,
    chunk_index
  )
);

CREATE INDEX IF NOT EXISTS chatbot_chunks_entry_revision
  ON chatbot_chunks (
    collection,
    entry_id,
    locale,
    source_revision_id
  );

-- External-content FTS keeps the searchable text in chatbot_chunks while
-- FTS5 owns only its inverted index. unicode61 preserves multilingual and
-- scientific terms; Porter stemming remains useful for English queries while
-- the locale column on chatbot_chunks enforces exact-language retrieval.
CREATE VIRTUAL TABLE IF NOT EXISTS chatbot_chunks_fts USING fts5(
  title,
  heading,
  body,
  content = 'chatbot_chunks',
  content_rowid = 'rowid',
  tokenize = 'porter unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS chatbot_chunks_fts_insert
AFTER INSERT ON chatbot_chunks
BEGIN
  INSERT INTO chatbot_chunks_fts (
    rowid,
    title,
    heading,
    body
  )
  VALUES (
    new.rowid,
    new.title,
    new.heading,
    new.body
  );
END;

CREATE TRIGGER IF NOT EXISTS chatbot_chunks_fts_delete
AFTER DELETE ON chatbot_chunks
BEGIN
  INSERT INTO chatbot_chunks_fts (
    chatbot_chunks_fts,
    rowid,
    title,
    heading,
    body
  )
  VALUES (
    'delete',
    old.rowid,
    old.title,
    old.heading,
    old.body
  );
END;

CREATE TRIGGER IF NOT EXISTS chatbot_chunks_fts_update
AFTER UPDATE OF title, heading, body ON chatbot_chunks
BEGIN
  INSERT INTO chatbot_chunks_fts (
    chatbot_chunks_fts,
    rowid,
    title,
    heading,
    body
  )
  VALUES (
    'delete',
    old.rowid,
    old.title,
    old.heading,
    old.body
  );

  INSERT INTO chatbot_chunks_fts (
    rowid,
    title,
    heading,
    body
  )
  VALUES (
    new.rowid,
    new.title,
    new.heading,
    new.body
  );
END;

-- Populate the index for chunks that existed before this migration.
INSERT INTO chatbot_chunks_fts(chatbot_chunks_fts)
VALUES ('rebuild');
