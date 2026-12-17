PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
PRAGMA synchronous=NORMAL;

CREATE TABLE IF NOT EXISTS pool(day TEXT PRIMARY KEY, total INT NOT NULL, reserved INT NOT NULL DEFAULT 0, spent INT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS agent_state(id TEXT PRIMARY KEY, overruns INT NOT NULL DEFAULT 0, suspended INT NOT NULL DEFAULT 0, silent_days INT NOT NULL DEFAULT 0, mode TEXT NOT NULL DEFAULT 'stream', budget_scale REAL NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sources(name TEXT PRIMARY KEY, runs INT NOT NULL DEFAULT 0, noisy INT NOT NULL DEFAULT 0, sample TEXT);
CREATE TABLE IF NOT EXISTS artifacts(hash TEXT PRIMARY KEY, body TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'live', created_at TEXT NOT NULL, expires_at TEXT NOT NULL, archived_at TEXT);
CREATE INDEX IF NOT EXISTS art_state ON artifacts(state, expires_at);
CREATE TABLE IF NOT EXISTS opportunities(id TEXT PRIMARY KEY, competitor TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', review_by TEXT NOT NULL, extensions INT NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS opp_open ON opportunities(state, review_by);
CREATE TABLE IF NOT EXISTS snapshots(competitor TEXT PRIMARY KEY, payload TEXT NOT NULL, captured_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reports(kind TEXT NOT NULL, host TEXT NOT NULL, payload TEXT NOT NULL, captured_at TEXT NOT NULL, PRIMARY KEY(kind, host));
CREATE TABLE IF NOT EXISTS intake(id TEXT PRIMARY KEY, payload TEXT NOT NULL, seen_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, agent TEXT NOT NULL, at TEXT NOT NULL, est INT, actual INT, outcome TEXT);

CREATE TABLE IF NOT EXISTS findings(id INTEGER PRIMARY KEY, agent TEXT NOT NULL, run_at TEXT NOT NULL,
  severity INT NOT NULL, confidence REAL NOT NULL, dest TEXT NOT NULL, payload TEXT NOT NULL, verdict TEXT);
CREATE INDEX IF NOT EXISTS finding_agent_sev ON findings(agent, severity);

CREATE TABLE IF NOT EXISTS published(idempotency_key TEXT PRIMARY KEY, proposal_hash TEXT NOT NULL,
  channel TEXT NOT NULL, adapter TEXT NOT NULL DEFAULT 'file', state TEXT NOT NULL DEFAULT 'pending',
  external_id TEXT, rollback TEXT, at TEXT NOT NULL, approved_by TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY, proposal_hash TEXT NOT NULL, channel TEXT NOT NULL,
  proposal TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', enqueued_at TEXT NOT NULL,
  decided_by TEXT, decided_at TEXT, reject_reason TEXT, published_key TEXT, last_error TEXT);
CREATE INDEX IF NOT EXISTS review_state ON reviews(state);

CREATE TABLE IF NOT EXISTS dispatches(id INTEGER PRIMARY KEY, job TEXT NOT NULL, source_engine TEXT NOT NULL,
  source_ref TEXT NOT NULL, payload TEXT NOT NULL, depth INT NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, ran_at TEXT, error TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS dispatch_dedupe ON dispatches(job, source_ref);
CREATE INDEX IF NOT EXISTS dispatch_state ON dispatches(state, id);

CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, subject TEXT NOT NULL, body TEXT NOT NULL,
  channel TEXT NOT NULL, history_count INT NOT NULL DEFAULT 0, received_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending');
