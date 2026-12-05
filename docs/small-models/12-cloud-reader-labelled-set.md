# Draft the labelled job-description set and its margins

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud
Part of: docs/small-models-spec.md

Spec: (b) Job-description reading in Cloud → Evaluation gate; Further Notes (the labelled set is never used for tuning; a separate development split).

## What to build

- About 50 job descriptions, public or purpose-written only, never customer documents, each with its source and licence or "purpose-written" recorded. Labelled to Cloud's labelling guide and Bloom rubric, in the corpus format `corpus eval` reads, against the active taxonomy.
- A held-out set (the ~50) and a separate, smaller development split for prompt work. The two share no descriptions.
- Coverage that reflects real roles: a range of seniority, sectors, lengths and requirement counts, including descriptions with skills outside the taxonomy and some with no mappable skill. State the languages covered; languages not covered stay on the current model.
- A margins file, written before any model is run on the set: for skill recall, precision, level error and overstatement, quote validity and schema failures, the largest acceptable gap between the candidate and the current model.

## Acceptance criteria

- [ ] `corpus stats` runs on both files and its output is in Notes.
- [ ] Every example names its source and licence, or says purpose-written; a check (test or script) fails on an example without one and on any description present in both splits.
- [ ] The margins file is committed, dated, and in Notes, before any model has scored the held-out set.
- [ ] No model has been run on the held-out set; Notes say so.

## Pointers

- `corpus/LABELLING.md`, `docs/bloom-rubric.md`, `corpus/seed.jsonl`, `src/corpus.rs` (`Example`, `Provenance`), `src/bin/corpus.rs`.

## Notes

- 2026-12-05: ticket written with the spec. Ticket 13 is the owner's review of this set.
