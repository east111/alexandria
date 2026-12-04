-- Guardian approval: one queue for every kind of request a supervised
-- profile makes (a remote model connection, a record destination, an
-- organisation grant), replacing the model-connection-only tables. Requests
-- and answers travel sealed over the guardian link; like every guardian
-- table these never device-sync. See `crate::guardian_approval`.
DROP TABLE ai_connection_approvals;
DROP TABLE guardian_ai_requests;

-- Ward side: what this profile asked its guardians to allow.
CREATE TABLE guardian_approval_requests (
    id TEXT PRIMARY KEY,                                                            -- the request id both sides use
    kind TEXT NOT NULL CHECK (kind IN ('ai_connection', 'record_destination', 'org_grant')),
    subject TEXT NOT NULL,                                                          -- what it is about here: the connection, the pending destination or the access request
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),                    -- what the guardian sees, as sent
    binding TEXT NOT NULL,                                                          -- an answer applies only with this binding: a connection's endpoint, else a digest of the payload
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'declined', 'cancelled', 'withdrawn', 'expired')),
    expires_at TEXT,                                                                -- when it lapses (a grant's access request), RFC 3339
    decided_by_link TEXT,                                                           -- the guardian link whose answer or withdrawal settled it
    decided_by_name TEXT,                                                           -- that guardian's name as the link knew it
    note TEXT,                                                                      -- how its kind ended it, such as allowed_after_expiry
    requested_at TEXT NOT NULL,
    decided_at TEXT,
    dismissed INTEGER NOT NULL DEFAULT 0 CHECK (dismissed IN (0, 1))               -- the ward dismissed the notice of its outcome
);
CREATE INDEX idx_guardian_approval_requests_subject
    ON guardian_approval_requests(kind, subject, requested_at);

-- Ward side: per guardian link, the status of each request that link has
-- acknowledged. A request whose status differs is sent again.
CREATE TABLE guardian_approval_deliveries (
    request_id TEXT NOT NULL REFERENCES guardian_approval_requests(id) ON DELETE CASCADE,
    link_id TEXT NOT NULL REFERENCES guardian_links(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    PRIMARY KEY (request_id, link_id)
) WITHOUT ROWID;

-- Guardian side: requests a ward sent, and this guardian's answer until the
-- ward acknowledges it.
CREATE TABLE guardian_ward_requests (
    id TEXT NOT NULL,
    link_id TEXT NOT NULL REFERENCES guardian_links(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('ai_connection', 'record_destination', 'org_grant')),
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
    binding TEXT NOT NULL,
    requested_at TEXT NOT NULL,
    expires_at TEXT,
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'declined', 'cancelled', 'withdrawn', 'expired')),
    by_other INTEGER NOT NULL DEFAULT 0 CHECK (by_other IN (0, 1)),                 -- another guardian answered or withdrew it
    by_name TEXT,                                                                   -- that guardian, as the ward knows them
    answer TEXT CHECK (answer IN ('allow', 'decline', 'withdraw')),                 -- this guardian's latest answer
    delivered INTEGER NOT NULL DEFAULT 0 CHECK (delivered IN (0, 1)),               -- that answer reached the ward
    received_at TEXT NOT NULL,
    decided_at TEXT,
    PRIMARY KEY (id, link_id)
) WITHOUT ROWID;
