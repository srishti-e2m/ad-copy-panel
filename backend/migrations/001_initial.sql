CREATE TABLE IF NOT EXISTS briefs (
    id UUID PRIMARY KEY,
    seed_key TEXT UNIQUE,
    product TEXT NOT NULL,
    audience TEXT NOT NULL,
    rules TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('demo','ai')),
    descriptions JSONB NOT NULL,
    rejected JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS headlines (
    brief_id UUID NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
    id SMALLINT NOT NULL,
    text TEXT NOT NULL,
    count SMALLINT NOT NULL CHECK (count BETWEEN 1 AND 30),
    starred BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (brief_id, id)
);

CREATE TABLE IF NOT EXISTS scores (
    brief_id UUID NOT NULL,
    headline_id SMALLINT NOT NULL,
    agent TEXT NOT NULL CHECK (agent IN ('customer', 'brand')),
    score SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 10),
    reason TEXT NOT NULL,
    compliant BOOLEAN,
    PRIMARY KEY (brief_id, headline_id, agent),
    FOREIGN KEY (brief_id, headline_id) REFERENCES headlines(brief_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS shortlists (
    brief_id UUID NOT NULL,
    headline_id SMALLINT NOT NULL,
    rank SMALLINT NOT NULL CHECK (rank BETWEEN 1 AND 5),
    reason TEXT NOT NULL,
    PRIMARY KEY (brief_id, rank),
    UNIQUE (brief_id, headline_id),
    FOREIGN KEY (brief_id, headline_id) REFERENCES headlines(brief_id, id) ON DELETE CASCADE
);
