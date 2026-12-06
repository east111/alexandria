# Skill graph: two views (Simple and Detailed)

Status: implemented
Updated: 2026-12-06
Triage: done
Repos: alexandria

Follows the implemented [Web view spec](skill-graph-web-view-spec.md) and [navigation spec](skill-graph-navigation-spec.md), both frozen. This spec replaces their three-view decisions. Everything else in those specs — the web graph's layout, interactions, camera, search, keyboard path, sidebar graph and floating inspector — stands.

## Problem Statement

Once the Web view gained map navigation, search and at-rest labels, the earlier layered Simple view overlapped with it and left the view switch carrying three modes where learners only need two: a whole-graph dot view and the Detailed card map.

## Solution

Retire the layered Simple view and rename the Web view to **Simple**. Both the skills page and the graph expanded from the sidebar offer **Simple** and **Detailed**, and both open in **Simple** by default.

## Implementation Decisions

**View switch.** The switch offers **Simple** and **Detailed**, in that order. The Simple button keeps the former Web icon. On phones the two buttons share the full width.

**Old Simple layout removed.** The layered Simple layout, its geometry helpers and its tests (`simpleLayout.ts`, `simpleGeometry.ts`, `simpleLayout.test.ts`) are deleted. The shared Detailed edge drawing moves into `atlasLayout.ts`.

**Settings and defaults.** Both synced preferences (`ui.skill_graph_view` for the skills page and `ui.skill_graph_expanded_view` for the expanded sidebar graph) now accept only `simple` or `detailed` and default to `simple`. Local writes and inbound sync rows carrying `web` are refused by the shared registry validator. No data migration is written (pre-launch test data); if a profile already holds `web`, `useSkillGraphView` treats any unknown value as `simple`.

**Internal naming.** Internal identifiers (`WebGraph.vue`, `useWebGraph`, `useExplorerWeb`, `webCamera`, and the sidebar graph) keep `web` in code. Only the user-facing label and the stored setting value change.

**Translations.** The five locale keys no longer used by the retired view are removed from all nine locales. Each locale keeps its existing translation for **Simple**.

## Testing Decisions

- Rust settings tests check that both keys allow only `simple` and `detailed`, default to `simple` and refuse `web` on local write and inbound sync.
- Frontend unit tests cover `useSkillGraphView`, the two-way switch and the explorer without the retired layout.
- Desktop UI Playwright tests (Chromium and WebKit) cover Simple and Detailed across the skills page, sidebar and expanded dialog.

## Notes

- 2026-12-06: Implemented on desktop/web tests; native Mac app and mobile builds were not re-checked by hand for this pass.
