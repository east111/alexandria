# 22 PR 3 docs, store spec and review notes

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 13, 14, 15, 16, 17, 18, 19, 20, 21

Spec: Decisions 16–18.

## What to build

- `docs/plugins.md`: identity, downloads, lifecycle, sharing, updates.
- `docs/plugin-store-spec.md`: a licence binds to the plugin name and covers all versions; community platform rule.
- App Review notes: the `window.alex` capability list and the in-WebKit interpreters the editors ship.
- `docs/network-profiles.md`: the origin list.

## Acceptance criteria

- [x] `scripts/check-docs.sh` passes.
- [x] Owner approves the doc diff before merge.

## Pointers

`docs/plugins.md`, `docs/plugin-store-spec.md`, `docs/network-profiles.md`.

## Notes

### 2026-12-04

Owner approved the doc changes in advance on 2026-12-04.

Built:

- `docs/plugins.md`: new sections Downloads (sources in order, hash checks, the device store, what the learner sees, the 20 MB mobile-data gate, metered detection), Keeping and removing (what keeps a plugin, release, leave and restart, earlier passing submissions still count), Sharing with peers (phones only off metered connections) and Updates (old screen until verified, practice on an old screen). The community five-platform rule and `test_record` under identity; new backend modules; `pickFiles` in the `window.alex` table; Workout Assist now names Thunder; an App Review notes section (WebKit-only downloads, the editors' in-WebKit interpreters, the bridge and its capability list, the website index).
- `docs/plugin-store-spec.md`: a licence binds to the plugin's name and covers all versions, as lessons do; submissions must declare every platform with a test record, the same rule the app enforces at install.
- `docs/network-profiles.md`: the origin list was documented by ticket 13; the consumers list now says when the origins are tried.

Deviations:

- App Review notes live in `docs/plugins.md` rather than a separate file, beside the bridge they describe.
