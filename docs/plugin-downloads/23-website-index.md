# 23 Plugin index page on the website

Triage: ready-for-agent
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

- [ ] Page renders from a sample index in the website's checks.
- [ ] Links resolve.

## Pointers

`website/` (Nuxt 4), ticket 13's index format.
