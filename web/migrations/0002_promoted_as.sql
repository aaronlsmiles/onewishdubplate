-- P02 D3 follow-up: a promoted wish keeps its place in the visitors' lane and records the canonical node it became
-- (engine witness writes it with the move to 'promoted'). A new column rather than a reused one, so `branch` keeps
-- meaning the lane branch the reading was made on. Null until promotion.
ALTER TABLE visitor_nodes ADD COLUMN promoted_as TEXT CHECK (promoted_as IS NULL OR (typeof(promoted_as) = 'text' AND promoted_as GLOB 'n[0-9]*'));
