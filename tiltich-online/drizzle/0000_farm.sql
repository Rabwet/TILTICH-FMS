CREATE TABLE farm_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  mutation TEXT NOT NULL UNIQUE,
  actor TEXT NOT NULL,
  target TEXT NOT NULL,
  body TEXT NOT NULL,
  recorded INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX farm_log_latest ON farm_log (target,seq);
--> statement-breakpoint
CREATE TABLE field_access (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  digest TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL,
  revoked INTEGER
);
--> statement-breakpoint
CREATE TABLE receipts (
  id TEXT PRIMARY KEY REFERENCES farm_log(mutation),
  data TEXT NOT NULL
);
