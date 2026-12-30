-- Preserve saved boards and their original moderator decisions across upgrades.
ALTER TABLE briefs ADD COLUMN ranking_method TEXT NOT NULL DEFAULT 'legacy'
    CHECK (ranking_method IN ('legacy', 'overall_v1'));
