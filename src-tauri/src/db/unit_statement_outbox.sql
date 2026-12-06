-- Per recipient, the statements cmi5 units wrote on their own (rows of
-- `cmi5_statements` with no verb) queued for it, beside the learning records
-- in `learning_record_outbox`, and how sending them went. Filled and drained
-- by the sending code; deleting a statement drops it from every queue.
-- Device-local. See `crate::record_sending::outbox`.
CREATE TABLE unit_statement_outbox (
    recipient_id TEXT NOT NULL,
    statement_id TEXT NOT NULL REFERENCES cmi5_statements(id) ON DELETE CASCADE,
    state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'sent', 'failed', 'skipped')), -- failed: the last try failed; retried at next_attempt_at. skipped: a record share does not take it (its object is under no course); never tried again
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),                      -- tries so far
    last_error TEXT,                                                                -- why the last try failed, shown in the activity log
    next_attempt_at TEXT,                                                           -- when to try again after a failure
    sent_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (recipient_id, statement_id)
) WITHOUT ROWID;

CREATE INDEX idx_unit_statement_outbox_statement ON unit_statement_outbox(statement_id, state);
