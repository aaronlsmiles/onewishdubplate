-- The room's records (P02 sub-plan D2). Times are Unix milliseconds, UTC. Days are 'YYYY-MM-DD' and months 'YYYY-MM',
-- both UTC. An email never enters this file's tables: only email_hash, the keyed hash from identity.ts (64 hex).
-- Types are checked with typeof() rather than left to column affinity (and without STRICT, so the same file runs on D1),
-- as F5's migration does: a text or fractional count would otherwise compare as "later" than every integer.

-- One row per reading. A row is made after the arbiter has answered, so a refused reading never takes a seq. Rows are
-- never deleted (nothing in db.ts deletes), which is what keeps seq gapless: it is MAX(seq)+1 at insert time.
CREATE TABLE visitor_nodes (
  id            TEXT    NOT NULL PRIMARY KEY CHECK (id = printf('v%03d', seq)),
  seq           INTEGER NOT NULL UNIQUE CHECK (typeof(seq) = 'integer' AND seq >= 1),
  email_hash    TEXT    NOT NULL CHECK (length(email_hash) = 64 AND email_hash NOT GLOB '*[^0-9a-f]*'),
  created_ms    INTEGER NOT NULL CHECK (typeof(created_ms) = 'integer'),
  -- The UTC day the reading was reserved against, so a refund finds the same counter after midnight.
  reading_day   TEXT    NOT NULL CHECK (reading_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  status        TEXT    NOT NULL DEFAULT 'read' CHECK (status IN ('read', 'taken', 'left', 'rendering', 'done', 'failed', 'promoted')),
  -- The lane's last taken seq when the reading was made (0: the lane was empty). A take is stale if the lane has moved.
  lane_head_seq INTEGER NOT NULL CHECK (typeof(lane_head_seq) = 'integer' AND lane_head_seq >= 0),
  -- The wish and the arbiter's answer, as JSON text. Stored, not validated, here.
  wish_json     TEXT    NOT NULL CHECK (typeof(wish_json) = 'text'),
  arbiter_json  TEXT    NOT NULL CHECK (typeof(arbiter_json) = 'text'),
  witnessed_at  TEXT              CHECK (witnessed_at IS NULL OR typeof(witnessed_at) = 'text'),
  branch        TEXT              CHECK (branch IS NULL OR typeof(branch) = 'text'),
  -- The two drafts (lanes). credits is what the take reserved for the lane; refunded_ms says it was given back.
  wished_task_id     TEXT    CHECK (wished_task_id IS NULL OR typeof(wished_task_id) = 'text'),
  wished_status      TEXT    CHECK (wished_status IS NULL OR typeof(wished_status) = 'text'),
  wished_clip_key    TEXT    CHECK (wished_clip_key IS NULL OR typeof(wished_clip_key) = 'text'),
  wished_credits     INTEGER NOT NULL DEFAULT 0 CHECK (typeof(wished_credits) = 'integer' AND wished_credits >= 0),
  wished_refunded_ms INTEGER CHECK (wished_refunded_ms IS NULL OR typeof(wished_refunded_ms) = 'integer'),
  billed_task_id     TEXT    CHECK (billed_task_id IS NULL OR typeof(billed_task_id) = 'text'),
  billed_status      TEXT    CHECK (billed_status IS NULL OR typeof(billed_status) = 'text'),
  billed_clip_key    TEXT    CHECK (billed_clip_key IS NULL OR typeof(billed_clip_key) = 'text'),
  billed_credits     INTEGER NOT NULL DEFAULT 0 CHECK (typeof(billed_credits) = 'integer' AND billed_credits >= 0),
  billed_refunded_ms INTEGER CHECK (billed_refunded_ms IS NULL OR typeof(billed_refunded_ms) = 'integer'),
  -- The day and month the credits were reserved against (set with them), so a refund finds the same counters.
  credits_day   TEXT    CHECK (credits_day IS NULL OR credits_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  credits_month TEXT    CHECK (credits_month IS NULL OR credits_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  -- The reading's own quota refund, so a second refund of it changes nothing.
  reading_refunded_ms INTEGER CHECK (reading_refunded_ms IS NULL OR typeof(reading_refunded_ms) = 'integer'),
  -- Written by a refund and read by the counter updates in the same batch, to tell this refund from an earlier one.
  refund_token  TEXT    CHECK (refund_token IS NULL OR typeof(refund_token) = 'text'),
  claude_in     INTEGER NOT NULL DEFAULT 0 CHECK (typeof(claude_in) = 'integer' AND claude_in >= 0),
  claude_out    INTEGER NOT NULL DEFAULT 0 CHECK (typeof(claude_out) = 'integer' AND claude_out >= 0),
  last_polled_ms INTEGER NOT NULL DEFAULT 0 CHECK (typeof(last_polled_ms) = 'integer' AND last_polled_ms >= 0)
);
CREATE INDEX visitor_nodes_by_status ON visitor_nodes (status, seq);
CREATE INDEX visitor_nodes_by_hash ON visitor_nodes (email_hash, seq);

-- Readings spent per visitor per day. Rows are only ever raised by reserveReading and lowered by a refund.
CREATE TABLE quota_day (
  email_hash TEXT    NOT NULL CHECK (length(email_hash) = 64 AND email_hash NOT GLOB '*[^0-9a-f]*'),
  day        TEXT    NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  readings   INTEGER NOT NULL DEFAULT 0 CHECK (typeof(readings) = 'integer' AND readings >= 0),
  PRIMARY KEY (email_hash, day)
);

-- The room-wide day: readings and credits. last_token marks the latest reading reservation (see db.ts).
CREATE TABLE quota_global (
  day        TEXT    NOT NULL PRIMARY KEY CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  readings   INTEGER NOT NULL DEFAULT 0 CHECK (typeof(readings) = 'integer' AND readings >= 0),
  credits    INTEGER NOT NULL DEFAULT 0 CHECK (typeof(credits) = 'integer' AND credits >= 0),
  last_token TEXT    CHECK (last_token IS NULL OR typeof(last_token) = 'text')
);

-- Credits per month. last_token marks the latest credit reservation (see db.ts).
CREATE TABLE quota_month (
  month      TEXT    NOT NULL PRIMARY KEY CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  credits    INTEGER NOT NULL DEFAULT 0 CHECK (typeof(credits) = 'integer' AND credits >= 0),
  last_token TEXT    CHECK (last_token IS NULL OR typeof(last_token) = 'text')
);
