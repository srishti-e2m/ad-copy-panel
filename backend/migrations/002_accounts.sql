CREATE TABLE accounts (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
);

CREATE TABLE account_sessions (
    token_digest TEXT PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX account_sessions_expiry ON account_sessions (expires_at);

CREATE TABLE auth_attempts (
    bucket TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL,
    PRIMARY KEY (bucket, window_start)
);

CREATE INDEX auth_attempts_window ON auth_attempts (window_start);

ALTER TABLE briefs ADD COLUMN owner_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
CREATE INDEX briefs_owner_created ON briefs (owner_id, created_at DESC) WHERE owner_id IS NOT NULL;
