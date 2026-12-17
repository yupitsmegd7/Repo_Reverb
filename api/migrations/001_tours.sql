-- Portable initial schema. JSON payloads stay UTF-8 so the same schema runs on SQLite.
CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    owner_hash TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('tours','renders')),
    digest TEXT NOT NULL,
    payload TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','analyzing','rendering','ready','cancelled','failed')),
    message TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0,
    attempt INTEGER NOT NULL DEFAULT 0,
    run_id TEXT,
    lease_until BIGINT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS work ON jobs (status,lease_until,created_at);
CREATE INDEX IF NOT EXISTS expiry ON jobs (expires_at);
CREATE TABLE IF NOT EXISTS tour_revisions (
    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    created_at BIGINT NOT NULL,
    document TEXT NOT NULL,
    PRIMARY KEY (job_id,revision)
);
CREATE TABLE IF NOT EXISTS events (
    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    created_at BIGINT NOT NULL,
    status TEXT NOT NULL,
    message TEXT NOT NULL,
    PRIMARY KEY (job_id,seq)
);
CREATE TABLE IF NOT EXISTS workers (
    id TEXT PRIMARY KEY,
    heartbeat BIGINT NOT NULL
);
