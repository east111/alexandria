# Spike: which on-device search model, if any

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md

Spec: (a) On-device search → Spike first, Ship rule; Testing Decisions → Offline evaluation (search), Not automated; Further Notes (owner approves the spike report; held-out and development splits).

## What to build

No product code. Answer the spike's nine questions and record the result as a short report in this ticket's Notes:

1. The checkpoint: multilingual, under a licence that allows shipping it as a pack, covering all nine app languages (`src/locales/meta.ts`). English-only models are out.
2. Size on disk and memory at load, per quantisation.
3. Whether it loads and runs through candle or tract (both already in `src-tauri/Cargo.toml`) on macOS, Windows, Linux, iOS and Android, with no new native dependency.
4. Cold load time and time to embed one query on a low-end phone.
5. Vector width, and whether shortened vectors keep enough quality.
6. Quality on a relevance judgement set in each app language (typos, synonyms, cross-language queries), against keyword search alone (SQLite FTS5 with ranking and prefix matching).
7. Whether skill vectors computed at build time agree closely enough with query vectors computed on each platform to ship ready-made.
8. Time, battery and heat to index a catalogue of realistic size on a phone, and when indexing should run.
9. Where the pack is hosted, at which pinned revision, and how the download behaves on a metered connection (`src-tauri/src/net.rs` has the existing metered detection).

Also commit the relevance judgement set, split into a held-out set and a development set, as test data ticket 06 scores against. Throwaway measurement code stays off the default branch.

## Acceptance criteria

- [ ] Notes hold the report: one answer per question, with the measurement behind each number and the device or platform it was taken on.
- [ ] The report states whether a candidate meets the ship rule (works on all five platforms) and names the checkpoint, revision, file sizes and hashes for ticket 04; or says that none does.
- [x] The judgement set is committed with a held-out and a development split, covering all nine app languages, with the three query kinds labelled.
- [ ] The owner's approval of the report is recorded as a dated note before this ticket is set to done. If no candidate meets the ship rule, the owner decides what happens to tickets 04, 06 and 07; ticket 05 can still ship.

## Pointers

- `src-tauri/src/speech/registry.rs` (how packs are pinned today), `crates/alexandria-studio/src/jd_parser.rs` (the lexical matcher the ranking sits beside).
- Background: docs/cheap-model-use-cases-research.md.

## Notes

- 2026-12-05: ticket written with the spec.

### 2026-12-05 owner decision

Keep the spike open and investigate why tract and ONNX Runtime produce different embeddings for the same fixed graph and inputs. Use the development split to localise the discrepancy. The measured report and the keyword-first release recommendation remain under review. The model pack and semantic-search rollout await a further decision.

### 2026-12-05 pre-approval measurement

**Ship decision pending.** No candidate has demonstrated the five-platform rule. The tested INT8 path also lost relevant results against keywords on held-out queries. Tickets 04, 06 and 07 await the owner's decision. Ticket 05 can proceed independently under the spec.

1. **Checkpoint.** The publisher tags `intfloat/multilingual-e5-small` MIT and lists en, zh, es, fr, hi, ur, te, mr and bn. Redistribution under MIT requires preserving the copyright and permission notice. The tested Xenova export names this base model. The upstream card is pinned independently of the export. Language tags establish claimed coverage. [Publisher card](https://huggingface.co/intfloat/multilingual-e5-small/blob/614241f622f53c4eeff9890bdc4f31cfecc418b3/README.md) · [Export card](https://huggingface.co/Xenova/multilingual-e5-small/blob/761b726dd34fb83930e26aab4e9ac3899aa1fa78/README.md) · [MIT terms](https://opensource.org/license/mit)
2. **Storage and load memory.** The two downloaded files total **135,137,323 bytes** (hashes below). On an Apple M4 Pro, macOS 27.3 ARM64, one fresh native tract process reported RSS of 2,719,744 bytes before graph parsing and 179,273,728 after constructing a runnable plan, before the first query. That run reads pretokenized IDs. A separate Python reference process sampled 53,035,008 bytes after imports, 444,612,608 after loading the tokenizer and 712,491,008 after creating the ONNX Runtime CPU session. These are point samples including process and allocator overhead. Upstream lists the following byte counts for other graphs. FP32 470,268,533, FP16 235,336,732, UINT8 118,054,630, `quantized` 118,308,185, BNB4 397,322,585, Q4 398,649,233 and Q4F16 204,777,691. Their load memory and local hashes are unmeasured. [Export inventory](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78/onnx)
3. **Runtime.** The macOS Rust probe linked the app's tract-onnx 0.21.10. Optimizing the supplied symbolic graph panicked in `wire_for_variable_n`. Merely setting concrete input shapes conflicted with stored symbolic annotations. Clearing intermediate `value_info` in memory and fixing all three i64 inputs to `[1,64]` produced a finite `[1,64,384]` output. A Linux x86-64 Docker container on the ARM64 Mac also ran all 18 fixed-shape inputs under the published tract 0.21.10 Python binding. The iOS 27.0 ARM64 simulator build linked and installed, but the device tool reported `DEVICE_IN_USE` at launch and again after a 45-second wait. There is no iOS inference result. The probes feed token IDs generated from the pinned tokenizer. App-side tokenization, arbitrary-length production input and packaging remain unverified. Android's allocated emulator was reserved, the local Windows VM was stopped, and Candle was not exercised.
4. **Low-end phone latency.** Device inventory exposed simulators and emulators. Cold process load and one-query latency on a physical low-end phone are unknown. Host load was already above the Mac's 14 logical CPUs. No latency is inferred from these runs.
5. **Vector width.** Masked mean pooling produces 384 values. For a width trial we kept the first 256 or 128 components and normalized again on both sides. On development, tract dense retrieval placed the judged target in the first five for 5/54, 5/54 and 6/54 queries at widths 384, 256 and 128. The corresponding unpadded ONNX Runtime reference found 41, 38 and 33. The tract retrieval result at full width is itself weak. No reduced width is validated. Held-out used 384 throughout.
6. **Search quality.** The table gives the held-out results in the same 149-entry mixed-language index for every query. Each cell counts queries whose labelled target appeared in the first five (six queries per locale). On all 54, FTS alone placed the target first 19 times and the tract hybrid 12 times. For typos, synonyms and cross-language queries respectively, FTS top-five hits were 16/18, 9/18 and 0/18. The tract hybrid gave 16/18, 5/18 and 2/18. The reference runtime uses the same serialized fixed graph and CPU inputs as the tract scoring run. It is an experimental control outside the app. The runtime discrepancy remains unexplained.
7. **Build-time skill vectors.** Replayed one development query per language and its target passage, using identical precomputed token IDs. The nine passages include eight taxonomy skills and one localized course. For macOS tract versus the fixed-graph ONNX Runtime reference, same-input cosine ranged from 0.74444 to 0.79401. Replacing the Mac tract passage vectors with reference vectors kept the native top result for only 2/9 queries. Linux tract versus Mac tract gave minimum cosine 0.99902 and median 0.99984 across the 18 vectors, yet substituting the Mac passage vectors kept the Linux native top result for only 7/9 queries. Nine passages can expose rank changes but cannot establish a general agreement tolerance. Ready-made skill vectors remain unvalidated.
8. **Indexing.** The bundled snapshot has 113 skills. The fixture adds 18 courses and 18 classrooms. At 384 float32 components the 149 raw vectors alone occupy 228,864 bytes by calculation. Phone catalogue build time, battery use and thermal response are unknown. For a device trial, queue changed entries off the typing path, begin the initial batch while idle and charging, and record elapsed time, charge/energy and OS thermal state against an idle control on the same physical device.
9. **Hosting and metering.** Hugging Face hosts both files at Xenova revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`. A local download verified both byte counts and SHA-256 digests below. For a future pack, ticket 04 requires displaying the size and waiting for the person's choice before transfer on metered data. The current detector uses Android's active-network metering and iOS's expensive/constrained path flags, treats unknown mobile state as metered, and reports desktop as unmetered. Search-pack download behavior on a metered device remains unmeasured. [Registry](../../src-tauri/src/speech/registry.rs) · [Detector](../../src-tauri/src/net.rs) · [Ticket 04](04-search-pack.md)

| Pinned input | Bytes | SHA-256 |
|---|---:|---|
| [onnx/model_int8.onnx](https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/onnx/model_int8.onnx) | 118,054,593 | `4d24e2bc01a447951524466ef533e52944bf48509e6552810bcee1a2711cb02c` |
| [tokenizer.json](https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/tokenizer.json) | 17,082,730 | `0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39` |

| Query language | Queries | FTS5 | tract dense | FTS5 + tract | FTS5 + reference |
|---|---:|---:|---:|---:|---:|
| en | 6 | 3 | 0 | 2 | 4 |
| zh | 6 | 0 | 0 | 0 | 6 |
| es | 6 | 2 | 1 | 3 | 4 |
| fr | 6 | 2 | 1 | 2 | 4 |
| hi | 6 | 3 | 1 | 3 | 5 |
| ur | 6 | 3 | 1 | 4 | 5 |
| te | 6 | 4 | 1 | 3 | 3 |
| mr | 6 | 4 | 0 | 3 | 5 |
| bn | 6 | 4 | 0 | 3 | 5 |
| all | 54 | 25 | 5 | 23 | 41 |

**Reproduction.** Fixture commit `4ebcff54` adds [localized catalogue entries](../../crates/alexandria-studio/tests/fixtures/search-relevance/catalogue.jsonl), [development](../../crates/alexandria-studio/tests/fixtures/search-relevance/development.jsonl) and [held-out](../../crates/alexandria-studio/tests/fixtures/search-relevance/held-out.jsonl) judgements. Combine all 36 titles with the 113 skill rows from [the bundled taxonomy](../../bootstrap/public_taxonomy.json) at `f298420c`. Skill text is `name + ". " + description`. Each split has two purpose-written queries of each kind in each locale. Target IDs are disjoint across splits. `relevant_ids` gives the expected catalogue ID(s). These authored examples have one target each and await independent native-speaker review.

The FTS5 baseline indexes one text column with `unicode61 remove_diacritics 2`. Tokenize queries the same way, OR the quoted token prefixes, then sort by ascending BM25 and ID. For dense search, prepend `query: ` or `passage: `, tokenize one input at a time, pad to 64 with ID 1 and mask pads. Mean-pool the last hidden state over non-pad tokens, L2-normalize and rank by cosine. Fuse the top ten from each list with equal reciprocal-rank contributions `1/(60 + one-based rank)`, breaking ties by ID. Held-out labels did not set ranking parameters. macOS runs used Python 3.12.15, SQLite 3.53.1, NumPy 2.2.6, tokenizers 0.22.1, tract 0.21.10 and ONNX Runtime 1.23.2 CPU. Private experiment commit `b456fb2f` contains the exact runners and commands under `research/search-model-spike`.

Checks on the fixture and Notes passed `bash scripts/check-docs.sh` and `git diff --check`. The scorer verified the two file hashes, unique query IDs and text, two queries per language and kind in both splits, distinct target sets and the language direction of every judgement. The owner approval box is open.
