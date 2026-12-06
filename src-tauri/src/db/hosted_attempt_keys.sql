-- The App Attest key an attested hosted attempt registered when it opened,
-- per service origin and attempt, so the attempt can assert its next answer
-- after the app restarts (see `crate::assessment::hosted::keys`). Deleted
-- when the attempt closes or the service reports it gone; rows older than a
-- day are pruned when an attempt opens. `created_at` is unix seconds.
CREATE TABLE hosted_attempt_keys (
    origin TEXT NOT NULL,
    attempt_id TEXT NOT NULL,
    key_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (origin, attempt_id)
) WITHOUT ROWID;
