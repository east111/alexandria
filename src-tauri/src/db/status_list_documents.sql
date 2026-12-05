-- The issuer's signed BitstringStatusListCredential for these bits replaces
-- the bare signature, which nothing reads. NULL until signed here or received.
ALTER TABLE credential_status_lists DROP COLUMN signature;
ALTER TABLE credential_status_lists ADD COLUMN document TEXT;

-- 1 for a list this device issues, 0 for a copy received by gossip or fetch.
-- New rows default to issued here, which is how `status_list::ensure` creates
-- them. Rows already held are marked received: issuing again adopts this
-- issuer's own lists, and a received copy must never be taken for one.
ALTER TABLE credential_status_lists
    ADD COLUMN issued_here INTEGER NOT NULL DEFAULT 1 CHECK (issued_here IN (0, 1));
UPDATE credential_status_lists SET issued_here = 0;
