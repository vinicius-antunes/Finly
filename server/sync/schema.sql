-- Tables of the sync server (Cloudflare D1). Safe to run more than once.
-- The server only holds encrypted text: the key never leaves the person's devices.
CREATE TABLE IF NOT EXISTS vaults (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS versions (
  vault TEXT NOT NULL,
  version INTEGER NOT NULL,
  upload TEXT NOT NULL,
  parts INTEGER NOT NULL,
  size INTEGER NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (vault, version),
  UNIQUE (vault, upload)
);
CREATE TABLE IF NOT EXISTS parts (
  vault TEXT NOT NULL,
  upload TEXT NOT NULL,
  part INTEGER NOT NULL,
  data TEXT NOT NULL,
  size INTEGER NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (vault, upload, part)
);
CREATE TABLE IF NOT EXISTS failures (
  origin TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  until INTEGER NOT NULL
);
-- Connection codes: each one is deleted when read or replaced, and is worth nothing after it expires.
CREATE TABLE IF NOT EXISTS pairings (
  id TEXT PRIMARY KEY,
  vault TEXT NOT NULL,
  data TEXT NOT NULL,
  expires INTEGER NOT NULL
);
-- Encrypted receipts. They are kept apart from the versions, so each file travels once. "size" comes before "data" so
-- adding up the sizes does not read the contents.
CREATE TABLE IF NOT EXISTS file_parts (
  vault TEXT NOT NULL,
  file TEXT NOT NULL,
  part INTEGER NOT NULL,
  size INTEGER NOT NULL,
  created INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (vault, file, part)
);
