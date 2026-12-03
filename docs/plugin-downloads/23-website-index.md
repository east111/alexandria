# 23 Plugin index page on the website

Triage: done
Type: task
Repos: website
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 13

Spec: Decision 18.

## What to build

- The app's release step publishes the screen index (ticket 13) with plugin names, descriptions and versions.
- The website renders a plugin index page from it, one entry per built-in, each with a universal link.
- Website repo, own pull request.

## Acceptance criteria

- [x] Page renders from a sample index in the website's checks.
- [x] Links resolve.

## Pointers

`website/` (Nuxt 4), ticket 13's index format.

## Notes

### 2026-12-04

Built:

- Website: `/plugins` lists every built-in from `plugin-index.json` (merged in the website repository). At build time it fetches the file from the newest app release that carries it, validates it, and falls back to a committed copy. Each listing's **Open in Alexandria** link is `/open?route=/plugins/browse?plugin=<manifest id>`, an app-link path that already existed.
- App release: `alexandria-plugin-screens stage <root> <out> --release <tag>` also writes `plugin-index.json` (`format` 1, `release`, and per plugin: id, slug, name, description, version, kinds, platforms, subject tags, scope, first-use download bytes counting each distinct file once). The `plugin-screens` release job passes the tag, so the file uploads with the screen files. A crate test covers the catalog; the real output passes the website's validator.
- App: catalog entries for built-ins carry `plugin_id` (from the embedded manifest; no schema change). Browse outlines and scrolls to the plugin a `?plugin=` link names.

Deviations:

- No new app-link paths: the generic `/open` route carries the link.
- The website picks up a new release's index on its next deploy.
