-- P02 review round R1 (security M3): a room-wide ceiling on arbiter calls. calls goes up by one with every reading
-- reserved and is never given back (a refunded reading still made, or tried to make, a paid call), so the room's
-- spend on Claude has a hard daily stop whatever the refunds do. reserveReading checks it beside the readings caps.
ALTER TABLE quota_global ADD COLUMN calls INTEGER NOT NULL DEFAULT 0 CHECK (typeof(calls) = 'integer' AND calls >= 0);
