# 14 Plugin file fetcher and per-device store

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 13

Spec: Decisions 7, 8, 13.

## What to build

- Fetch each screen file by hash through the content resolver: local store, peers, then the profile's origins in order. Verify the hash; refuse a mismatch.
- Resume: files already present are skipped; a partial file restarts.
- Store plugin files once per device, keyed by hash, shared across profiles; each profile's plugin directory points at them.
- Debug builds read from `plugins/builtin/` on disk instead.
- Report needed bytes when space is short; never evict.

## Acceptance criteria

- [ ] Tests with a fake resolver: peer first, origin fallback, hash mismatch refused, resume skips present files.
- [ ] Test: two profiles installing the same plugin store its files once.
- [ ] Test: out-of-space returns the needed byte count.
- [ ] fmt, clippy pass.

## Pointers

`src-tauri/src/content_store/resolver.rs` (~500-585), `content_store/fetch.rs`, `src-tauri/src/profile/manager.rs` (~84).
