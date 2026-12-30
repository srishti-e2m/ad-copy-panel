-- Existing campaigns retain their original campaign-level assets.
ALTER TABLE headlines ADD COLUMN description TEXT
    CHECK (char_length(description) BETWEEN 1 AND 90);
