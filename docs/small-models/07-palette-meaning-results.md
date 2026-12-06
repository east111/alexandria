# The palette shows meaning results

Status: implemented
Triage: done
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

- [x] Vitest (`useOmniSearch`), with the pack: meaning results carry the marker and the corrected query is exposed; without it: results equal ticket 05's behaviour and no error state is set.
- [x] Vitest: the offer appears once, shows the size, and does not reappear after it is dismissed.
- [x] Desktop UI suite (Chromium and WebKit, stubbed backend): marker and corrected-query line in light and dark, at desktop and phone width; the offer usable by keyboard.
- [x] `vue-tsc -b --noEmit` and the existing palette tests pass.

## Pointers

- `src/composables/useOmniSearch.ts`, `src/components/omni/OmniSearch.vue` and their tests; `src/locales/*/omni.json`; `tests/desktop-ui/`.

## Notes

- 2026-12-05: ticket written with the spec.

### 2026-12-06 implementation and verification

The top-bar button and both search shortcuts open the same palette. In a `meaning-search-preview` build, keyword and substring matches appear before meaning retrieval finishes. The palette shows the corrected query above the results and marks meaning hits with “On this device”. Keyboard navigation keeps the selected result in place when a later ranking arrives. The optional Jev check uses the original query and its existing candidate fields. The local-only override still applies. Default builds continue to use ranked keyword and substring search.

The preview offers an absent pack once per profile on this device. The profile database records the offer before the palette displays it. Opening the palette checks for the pack without hashing model files or waiting for a download. The offer shows the registry download size and requests separate confirmation for metered data. Settings remains available after dismissal. All nine catalogues include the new palette strings.

The full Vitest suite passed 1,241 tests. Chromium and WebKit passed all 24 palette and search-pack cases, including light and dark mode at 360 and 1280 pixels, the Enter target, and keyboard access to the offer. Rust tests covered reopening a profile, exclusion from device sync, an independent second profile, pack fallback, the local-only override and the model-task disclosures. Ticket 08 owns physical-device measurements and the rollout decision.
