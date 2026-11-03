-- P02 review round R1 (security L2): Aaron's takedown. A row in 'hidden' has left the visitors' lane, /api/room and
-- the page; its drafts are deleted from R2 by hand (README, "Taking a wish down"). It is reachable from 'done',
-- 'promoted' and 'rendering' (db.ts MOVES_INTO). Aaron's moderation overrides the witness rule (a witnessed wish stays
-- in the world): this status is the one way a witnessed wish leaves it.
--
-- SQLite cannot change a CHECK in place, so visitor_nodes is rebuilt with 'hidden' added to its status CHECK. Every
-- column, constraint and index is as 0001 and 0002 made them; the rows are copied across unchanged.
CREATE TABLE visitor_nodes_new (
  id            TEXT    NOT NULL PRIMARY KEY CHECK (id = printf('v%03d', seq)),
  seq           INTEGER NOT NULL UNIQUE CHECK (typeof(seq) = 'integer' AND seq >= 1),
  email_hash    TEXT    NOT NULL CHECK (length(email_hash) = 64 AND email_hash NOT GLOB '*[^0-9a-f]*'),
  created_ms    INTEGER NOT NULL CHECK (typeof(created_ms) = 'integer'),
  reading_day   TEXT    NOT NULL CHECK (reading_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  status        TEXT    NOT NULL DEFAULT 'read' CHECK (status IN ('read', 'taken', 'left', 'rendering', 'done', 'failed', 'promoted', 'hidden')),
  lane_head_seq INTEGER NOT NULL CHECK (typeof(lane_head_seq) = 'integer' AND lane_head_seq >= 0),
  wish_json     TEXT    NOT NULL CHECK (typeof(wish_json) = 'text'),
  arbiter_json  TEXT    NOT NULL CHECK (typeof(arbiter_json) = 'text'),
  witnessed_at  TEXT              CHECK (witnessed_at IS NULL OR typeof(witnessed_at) = 'text'),
  branch        TEXT              CHECK (branch IS NULL OR typeof(branch) = 'text'),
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
  credits_day   TEXT    CHECK (credits_day IS NULL OR credits_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  credits_month TEXT    CHECK (credits_month IS NULL OR credits_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  reading_refunded_ms INTEGER CHECK (reading_refunded_ms IS NULL OR typeof(reading_refunded_ms) = 'integer'),
  refund_token  TEXT    CHECK (refund_token IS NULL OR typeof(refund_token) = 'text'),
  claude_in     INTEGER NOT NULL DEFAULT 0 CHECK (typeof(claude_in) = 'integer' AND claude_in >= 0),
  claude_out    INTEGER NOT NULL DEFAULT 0 CHECK (typeof(claude_out) = 'integer' AND claude_out >= 0),
  last_polled_ms INTEGER NOT NULL DEFAULT 0 CHECK (typeof(last_polled_ms) = 'integer' AND last_polled_ms >= 0),
  promoted_as   TEXT    CHECK (promoted_as IS NULL OR (typeof(promoted_as) = 'text' AND promoted_as GLOB 'n[0-9]*'))
);
INSERT INTO visitor_nodes_new (
  id, seq, email_hash, created_ms, reading_day, status, lane_head_seq, wish_json, arbiter_json, witnessed_at, branch,
  wished_task_id, wished_status, wished_clip_key, wished_credits, wished_refunded_ms,
  billed_task_id, billed_status, billed_clip_key, billed_credits, billed_refunded_ms,
  credits_day, credits_month, reading_refunded_ms, refund_token, claude_in, claude_out, last_polled_ms, promoted_as
)
SELECT
  id, seq, email_hash, created_ms, reading_day, status, lane_head_seq, wish_json, arbiter_json, witnessed_at, branch,
  wished_task_id, wished_status, wished_clip_key, wished_credits, wished_refunded_ms,
  billed_task_id, billed_status, billed_clip_key, billed_credits, billed_refunded_ms,
  credits_day, credits_month, reading_refunded_ms, refund_token, claude_in, claude_out, last_polled_ms, promoted_as
FROM visitor_nodes;
DROP TABLE visitor_nodes;
ALTER TABLE visitor_nodes_new RENAME TO visitor_nodes;
CREATE INDEX visitor_nodes_by_status ON visitor_nodes (status, seq);
CREATE INDEX visitor_nodes_by_hash ON visitor_nodes (email_hash, seq);
