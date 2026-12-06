# Move the decision-tier pin from 1.13 to 1.14

Triage: needs-info
Type: task
Repos: alexandria, alexandria-cloud, alexandria-monitoring
Part of: docs/small-models-spec.md

Spec: Shared → Jev stays the decision tier; Testing Decisions → Offline evaluation (the Jev pin change); Further Notes (monitoring vendors the decisions crate).

## What to build

- Record 1.14 responses for the decisions crate's existing evaluation manifest and contract-test cases, saved as fixtures. Run the contract tests and the offline evaluator (`examples/evaluate.rs`) against them and against the saved 1.13 responses, and record both reports in this ticket's Notes.
- Only if 1.14 passes: change `MODEL` in `crates/alexandria-decisions` to `jev-1.14.0`. The crate still rejects a reply naming any other model.
- In the same change, refresh the vendored `alexandria-decisions` (and `alexandria-learning-contracts`, if it differs) in Cloud and monitoring from the app's crates, with each repo's vendor manifest or checksums updated. Three pull requests, merged together.
- Task approvals for assist, request limits and deadlines do not change. Interface copy stays **Optional AI checks**, **AI provider API key** and **Check with AI**.
- Propose, do not make, the doc edits that name the pin: the app's `jev-integration.md`, Cloud's `jev-contracts.md` and monitoring's `jev-integration.md`.

## Acceptance criteria

- [ ] Decisions crate tests: a 1.14 reply is accepted; a 1.13 reply, or any other model name, is rejected.
- [ ] Offline evaluator reports for 1.13 and 1.14 on the same manifest are in Notes, and the 1.14 run passes the manifest's thresholds.
- [ ] `scripts/check-vendor.py --source <app crates>` passes in Cloud and in monitoring; each repo's CI vendor check passes.
- [ ] fmt and clippy pass in all three repos; Cloud's and monitoring's existing decision tests pass unchanged apart from the model string.

## Pointers

- `crates/alexandria-decisions/src/lib.rs` (`MODEL`), `src/evaluation.rs`, `examples/evaluate.rs`.
- Cloud: `vendor/`, `scripts/check-vendor.py`, `src/decisions.rs`. Monitoring: `vendor/`, `vendor/checksums.json`, `scripts/check-vendor.py`.

## Notes

- 2026-12-05: ticket written with the spec.

- 2026-12-06: The checkout contained contract mocks and an evaluator schema, with no saved provider responses or independently labelled decision corpus. The owner authorized one English synthetic job-description smoke comparison, up to USD 1 total. The operator owns credential entry and the live run. This preparation contains no provider recordings or acceptance reports.
- Both vendor manifests verify internally in the prepared service checkouts. Against the app source, both services' taxonomy exporters differ and Cloud's decision client also differs. Coordinate the refresh after acceptance.

- Runner commit `003726c8`. On Rust 1.91.0, `run.sh MODEL test` passed all eight decision-crate tests, three fixture-runner tests and all-target Clippy for each pin. Both previews matched apart from the pin. The three lexical baselines matched the app's JD matcher on the exported skill names. App, Cloud and observer formatting passed, as did the eight vendored decision tests and all-target decision-crate Clippy for each service.

### First comparison

The [smoke manifest](../../scripts/jev-fixtures/english-jd-smoke/manifest.json) fixes the task, language, taxonomy digest, rubric and confidence cutoffs at 0.50 and 0.80. The three [job descriptions and expected labels](../../scripts/jev-fixtures/english-jd-smoke/inputs.jsonl) are agent-authored and cover required, preferred, excluded and unsupported skills. The lexical baseline uses display-name matches on the [exported taxonomy](../../scripts/jev-fixtures/english-jd-smoke/taxonomy.json), counting a match as required with unknown Bloom. Each row fixes its two candidates to test classification. Human-held-out quality review and assist approvals remain separate.

The [runner](../../scripts/jev-fixtures/run.sh) builds isolated copies for both exact pins. For each pin it sends three contract requests (Choice, Score and Noul on the first job description) and one learning request per description. Only the source passages and selected skill definitions enter learning requests. Both pins receive identical states and questions. Across the pair, 12 requests contain 42 questions. The preflight reserves 65,536 input tokens per question, or 2,752,512 tokens and USD 0.115605504 total. It refuses a plan above USD 1 before sending. Both versions cost USD 0.042 per million input tokens, with free output. [Provider model limits and prices](https://docs.typesafe.ai/models)

Run the following from the app repo. Set `evidence` to one persistent private directory for this comparison. Use the same directory if interrupted. A shared Cargo target directory avoids rebuilding dependencies between commands. Preview and replay work offline with cached build dependencies. The operator provides `ALEXANDRIA_JEV_API_KEY` through their secret environment only for capture.

```sh
umask 077
runner=scripts/jev-fixtures/run.sh
mkdir -p "${evidence:?set evidence to the private comparison directory}"
for model in jev-1.13.0 jev-1.14.0; do
  "$runner" "$model" test || exit 1
  "$runner" "$model" preview > "$evidence/$model.requests.json" || exit 1
done
```

After inspecting both previews, run once per missing version. Capture opens each file exclusively, sends each request once with redirects and retries disabled, and records elapsed time, the original successful HTTP response body or a failure. Preserve partial captures for inspection. A failed or interrupted attempt still counts against the authorization.

```sh
for model in jev-1.13.0 jev-1.14.0; do
  fixture="$evidence/$model.capture.jsonl"
  if [ ! -e "$fixture" ]; then
    "$runner" "$model" record-approved-synthetic "$fixture"
  fi
  "$runner" "$model" replay "$fixture" > "$evidence/$model.report.json"
done
```

Replay checks the corpus and request hashes, both model pins and all three answer contracts. It runs `examples/evaluate.rs` on the saved replies. Failed calls count as missed predictions. Record both genuine reports here after capture. The evaluator's confidence cutoffs select predictions and its reports always set `rollout_approved` to false. A claim about model quality still needs independently labelled examples and pre-agreed metric targets.

### Live results, 2026-12-06

The first six Rust requests per version returned transport errors. A read-only request using the same Rust client reproduced a connection timeout on this host. The system HTTPS client authenticated. The owner approved one repeat of the same twelve requests through that client within the original USD 1 total budget. All twelve encoded bodies matched the original request hashes. All twelve responses returned HTTP 200 and named the requested version. Offline replay passed the Choice, Score and Noul contracts for both pins.

| Model report | Expected skills found at 0.50 | Expected skills found at 0.80 | False positives at either cutoff |
|---|---:|---:|---:|
| [1.13](../../scripts/jev-fixtures/english-jd-smoke/recordings/jev-1.13.0.report.json) | 4/4 | 3/4 | 0 |
| [1.14](../../scripts/jev-fixtures/english-jd-smoke/recordings/jev-1.14.0.report.json) | 3/4 | 3/4 | 0 |

On the database-reviewer description, 1.13 marked SQL required at 0.63 confidence. Version 1.14 classified it as mentioned at 0.42. The lexical baseline found four expected skills and one false positive. The development credential was used for this smoke test only. The twelve successful calls reported 10,138 input tokens, an estimated USD 0.000425796 at the published rate. The transport failures supplied no billing information.

The [1.13 capture](../../scripts/jev-fixtures/english-jd-smoke/recordings/jev-1.13.0.capture.jsonl) and [1.14 capture](../../scripts/jev-fixtures/english-jd-smoke/recordings/jev-1.14.0.capture.jsonl) can be replayed offline. Keep the existing 1.13 pin. The three synthetic cases do not justify a version upgrade. A packaged-app transport check and independent task-specific quality evaluation remain open.
