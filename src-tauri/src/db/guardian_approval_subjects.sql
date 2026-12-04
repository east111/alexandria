-- What a supervised profile asked its guardians to allow, kept on this
-- device until a guardian answers. See `crate::guardian_approval` for the
-- queue itself; these rows are the parts only this device needs.

-- A record destination waiting for a guardian. The store is not contacted
-- and nothing is queued while it waits. Once allowed, the next sending pass
-- negotiates with the store, adds the destination under `recipient_id` and
-- deletes the secret. A declined or cancelled request leaves no row.
CREATE TABLE record_destination_requests (
    request_id TEXT PRIMARY KEY REFERENCES guardian_approval_requests(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL UNIQUE,                                              -- the destination's id once added
    endpoint TEXT NOT NULL,
    location TEXT NOT NULL CHECK (location IN ('device', 'private_network', 'remote')),
    username TEXT NOT NULL,                                                         -- the key the store issued to this learner
    identifier TEXT NOT NULL CHECK (identifier IN ('pairwise', 'real_did')),
    actor_name TEXT NOT NULL,
    course_ids TEXT NOT NULL CHECK (json_valid(course_ids)),
    include_interactions INTEGER NOT NULL CHECK (include_interactions IN (0, 1)),
    created_at TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'waiting'
        CHECK (state IN ('waiting', 'adding', 'added', 'removing', 'removed')),     -- adding: allowed, not yet added; removing: withdrawn, not yet removed
    last_error TEXT,                                                                -- why adding failed last time; tried again on the next pass
    voided INTEGER,                                                                 -- once removed after a withdrawal: records the store was asked to void
    void_error TEXT
);

-- The secret half of a waiting store's credentials, kept apart like
-- `record_destination_secrets` and gone once the destination is added.
CREATE TABLE record_destination_request_secrets (
    request_id TEXT PRIMARY KEY REFERENCES record_destination_requests(request_id) ON DELETE CASCADE,
    secret TEXT NOT NULL
);

-- An organisation grant, or a later change that shares more (keeping it up
-- to date), waiting for a guardian. Nothing is signed or sent to the
-- organisation while it waits. Once allowed, the grant is signed and sent
-- while the profile is unlocked; a guardian's withdrawal stops sending at
-- once and revokes the grant when the organisation can be reached.
CREATE TABLE org_grant_requests (
    request_id TEXT PRIMARY KEY REFERENCES guardian_approval_requests(id) ON DELETE CASCADE,
    change TEXT NOT NULL CHECK (change IN ('grant', 'keep_in_sync')),
    access_request_id TEXT,                                                         -- the organisation's access request it answers, for a grant
    grant_id TEXT,                                                                  -- the grant once made, or the grant a change applies to
    choices_json TEXT NOT NULL CHECK (json_valid(choices_json)),                    -- what the learner chose, to sign once allowed
    state TEXT NOT NULL DEFAULT 'waiting'
        CHECK (state IN ('waiting', 'closed', 'allowed', 'done', 'lapsed', 'withdrawing', 'withdrawn')), -- closed: declined, cancelled or expired, choices deleted; lapsed: allowed, but the access request expired before it could be sent
    last_error TEXT,                                                                -- why sending failed last time; tried again
    created_at TEXT NOT NULL
);
CREATE INDEX idx_org_grant_requests_grant ON org_grant_requests(grant_id);
