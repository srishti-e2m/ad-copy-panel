CREATE TABLE clients (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    share_key UUID UNIQUE,
    UNIQUE (id, owner_id)
);
CREATE UNIQUE INDEX clients_owner_name ON clients (owner_id, lower(name));

ALTER TABLE briefs ADD COLUMN client_id UUID;
ALTER TABLE briefs ADD CONSTRAINT brief_client_owner_required CHECK (client_id IS NULL OR owner_id IS NOT NULL);
ALTER TABLE briefs ADD CONSTRAINT brief_client_owner_fk
    FOREIGN KEY (client_id, owner_id) REFERENCES clients (id, owner_id) ON DELETE CASCADE;
CREATE INDEX briefs_client_history ON briefs (client_id, created_at DESC);

CREATE TABLE headline_feedback (
    brief_id UUID NOT NULL,
    headline_id SMALLINT NOT NULL,
    verdict TEXT NOT NULL CHECK (verdict IN ('keep', 'revise', 'avoid')),
    note TEXT NOT NULL CHECK (char_length(note) <= 240),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (brief_id, headline_id),
    FOREIGN KEY (brief_id, headline_id) REFERENCES headlines (brief_id, id) ON DELETE CASCADE
);
