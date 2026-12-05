# The palette shows meaning results

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/06-meaning-search-layer.md

Spec: (a) On-device search → Palette, Pack (offered once in the palette); Testing Decisions → Vitest, Desktop UI suite; User Stories 1 to 12, 14.

## What to build

- The search palette uses the merged result list from ticket 06. Results from the meaning layer carry an "On this device" marker. A corrected query shows above the results as "Showing results for {query}".
- Typing is never blocked by pack loading or indexing; until meaning results are ready the palette shows the lower layers.
- The pack is offered once in the palette with its size, using ticket 04's download command. Declining or dismissing the offer does not bring it back; Settings still lists the pack.
- No error is ever shown for a missing, loading or damaged pack. New strings go into all nine locale catalogues.

## Acceptance criteria

- [ ] Vitest (`useOmniSearch`), with the pack: meaning results carry the marker and the corrected query is exposed; without it: results equal ticket 05's behaviour and no error state is set.
- [ ] Vitest: the offer appears once, shows the size, and does not reappear after it is dismissed.
- [ ] Desktop UI suite (Chromium and WebKit, stubbed backend): marker and corrected-query line in light and dark, at desktop and phone width; the offer usable by keyboard.
- [ ] `vue-tsc -b --noEmit` and the existing palette tests pass.

## Pointers

- `src/composables/useOmniSearch.ts`, `src/components/omni/OmniSearch.vue` and their tests; `src/locales/*/omni.json`; `tests/desktop-ui/`.

## Notes

- 2026-12-05: ticket written with the spec.
