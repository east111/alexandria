# Device check for on-device search

Triage: ready-for-human
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/07-palette-meaning-results.md

Spec: Testing Decisions → Not automated (pack load, speed and heat on real devices).

## What to build

Needs a person with the devices. On a build of the integration branch, on macOS, Windows, Linux, an iPhone and a low-end Android phone:

- Download the pack on Wi-Fi and on a metered connection (the size is shown first; a metered download waits for a choice), then remove it in Settings.
- Search with the pack: a misspelling, a synonym, and a Hindi query for an English-named course. The "On this device" marker and the corrected-query line appear.
- Search while the pack loads and while a large catalogue indexes: typing stays instant. Note load time, indexing time, battery use and heat on the phones against the spike's figures.
- Airplane mode: search still works with the pack; without it, today's search works with no spinner or error.

## Acceptance criteria

- [ ] Each step above is recorded in Notes per device with pass or fail, and the measured figures sit beside ticket 03's.
- [ ] Any failure has its own follow-up ticket before this one is set to done.

## Notes

- 2026-12-05: ticket written with the spec.

### 2026-12-06 physical Android, integration build 51916769

The realme RMX3761 ran Android 15 on arm64 with 3.67 GiB physical RAM. Android advertised normal RAM class. The isolated debug APK used a synthetic profile with two draft English courses. AndroidJUnitRunner observed the real palette and Settings through the app WebView.

| Check | Observed result |
|---|---|
| Unmetered Wi-Fi install | Passed. Android reported unmetered Wi-Fi. Both Settings and the palette displayed 135.1 MB before download. The palette fetched both files. Both installed SHA-256 values matched the pinned pack and Settings showed Installed. |
| Metered Wi-Fi | Passed. Android reported metered Wi-Fi on the same network. Settings asked “Download 135.1 MB on this metered connection?” with Cancel and Use metered data. No staged or installed files appeared during three seconds awaiting consent. Cancel returned to Download. Explicit consent installed the pack and both hashes matched. The policy write exited 255 and device readback showed the override had applied. Phone-local cleanup and a separate live readback both confirmed the original Automatic override. |
| Search | The typo `sourdogh bread` returned *Sourdough bread* at the first 1.007 s sample on a fresh launch. The initial query showed no corrected-query line. On the third entry after reopening the installed preview, the palette displayed “Showing results for Sourdough bread” by the 4.535 s sample. For the English synonym, *Mending torn clothes* moved from sixth at 1.006 s to first by 5.041 s. For the Hindi query `फटे कपड़ों की मरम्मत कैसे करें`, the palette showed no results at 1.006 s and the English course first with “On this device” by 4.060 s. Sampling was about once per second. |
| Remove and search | Passed on Wi-Fi. Settings Remove returned the control to Download. Searching for “Mending” then returned the draft course without a meaning marker. |
| Typing | Seven synthetic input events in the foreground WebView took 14.5, 3.3, 474.9, 2.7, 19.2, 20.2 and 19.0 ms to the next animation frame. The slow frame leaves the instant-typing criterion open. Worker phase and physical IME latency were unmeasured. |
| Airplane mode | Unverified. The handset radios stayed available. A separate native test blocked socket creation and exercised both installed-pack and absent-pack search. |

Two fresh optimized native processes on the same phone used the shipping tokenizer, encoder and ranker with the 149-entry public fixture. Both accepted the bundled canary, reused 113 skill vectors and computed 36 passage embeddings. The OS file cache was left intact. The load interval excludes separate hash verification. Ticket 03 used padded inputs on emulators and estimated indexing all 149 passages.

| Measurement | Physical runs 1 / 2 | Ticket 03 Android emulators |
|---|---|---|
| Encoder and tokenizer load | 5.677 / 5.522 s | 1.0–3.9 s, one 22 s cold outlier |
| RSS before / after load | 8.83 / 396.73 MiB and 8.79 / 396.73 MiB | 4–5 / 136–139 MB |
| Peak RSS during load | 632.38 / 632.45 MiB | Unmeasured |
| 149-entry index | 18.338 / 11.707 s | 45–66 s estimated |
| Median warm embedding, nine calls per run | 578 / 356 ms | 299–446 ms |
| Median embedding plus local retrieval | 581 / 359 ms | Unmeasured |

With IPv4 and IPv6 socket creation denied, both native runs returned the corrected bread title first, the synonym’s English course first, and the Hindi query’s English course third. A separate empty-pack process returned the expected keyword hit in 1.067 ms. These three examples do not establish broader relevance. The native fixture used an in-memory SQLite database and excluded Tauri, SQLCipher and worker pacing. One post-download sample of the actual APK process reported 666,272 KiB PSS and 789,004 KiB RSS.

During the first 39 s workload, a 39 s idle control and a 23 s repeat, the unplugged phone reported 62%, 3,100,000 µAh and Android thermal status 0 at every sample. Battery temperature stayed at 27.3 °C for the first workload, fell to 27.1 °C during the control, and fell to 26.9 °C during the repeat. These intervals did not resolve energy cost or sustained heat.

### Physical iPhone 17 · 2026-12-06

Xcode confirmed a paired physical iPhone 17 (iPhone18,3) running iOS 27.3 (24C5049f) over Wi-Fi, with Developer Mode enabled. Xcode installed the instrumented arm64 app from `51916769`, built with `meaning-search-preview` and `tutoring-video-ios`, under the separate identifier `org.alexandria.searchpreview08`. It also installed a signed native probe linked to the same build’s Rust encoder and ranker.

**Launch blocked.** SpringBoard denied both foreground launches while the phone was locked (`FBSOpenApplicationErrorDomain` 7). Neither process reached search. Xcode copied the pinned pack into the isolated preview container over Wi-Fi. Both files read back from that container matched the registry SHA-256 hashes on the Mac (135,137,323 bytes total), and the revision marker matched. The in-app download and hash check, cold and warm timings, memory, catalogue indexing, battery and thermal state, palette and Settings behaviour, and Wi-Fi, metered and airplane-mode checks remain unmeasured. Wi-Fi was the only control link and stayed enabled.

#### Unlocked iPhone follow-up

The isolated preview and native probe both launched on the same physical phone after unlock. Two fresh probe processes verified both pinned file hashes and the bundled skill-vector canary. Each used the shipping Rust encoder and ranker with 149 public entries in an in-memory SQLite database. The OS file cache stayed warm. The load interval excludes hashing and the canary.

| Measurement | iPhone 17, runs 1 / 2 | Ticket 03 iOS simulator |
|---|---|---|
| Pack hash verification | 536 / 534 ms | Unmeasured |
| Tokenizer and encoder load | 491 / 473 ms | 0.66–6.1 s |
| First query embedding after canary | 31.4 / 31.1 ms | Unmeasured |
| Process physical footprint before / after load | 11.1 → 590.4 MiB / 11.1 → 589.7 MiB | 235–242 → 440–446 MB RSS (different metric) |
| Peak process RSS through load | 731.0 / 730.9 MiB | Peak unmeasured |
| Index 113 verified skill vectors and 36 new passages | 1.134 / 1.147 s without worker pacing | 13–93 s estimated for embedding all 149 |
| Warm embedding and ranked search, median of 30 | 36.2 / 37.2 ms | 84–623 ms for embedding alone, padded to 64 tokens |

Both probes returned *Sourdough bread* first for `Sourdough bred` and supplied the corrected title. The course missed the top five for both `bake a loaf with a wild yeast starter` and `खट्टे आटे की रोटी बनाना`. With no query embedding, the keyword path returned the bread course for `Sourdough`.

The instrumented preview mounted the shipping palette and Settings components, used their Tauri commands and ran the normal background index worker against the same 149 entries. The fixture used an in-memory profile without a wallet. Input events were dispatched in the foreground WebView.

| Check | Physical iPhone preview |
|---|---|
| Download | The app reported unmetered. Both Settings and the palette offered 135.1 MB before transfer. Settings Download fetched the pack and displayed Installed by the 7.009 s poll. The worker loaded the verified pack. |
| Metered consent | With Low Data Mode enabled on the same Wi-Fi network, the app reported metered. Settings asked “Download 135.1 MB on this metered connection?” and offered Cancel and Use metered data. The state remained Absent for the 3.5 s wait, and repeated Xcode listings showed zero staged or installed files. Cancel restored Download. On a second attempt, choosing Use metered data started staging and Settings showed Installed. The owner confirmed restoring the original Low Data Mode setting after the test. |
| Typo and synonyms | At the 850 ms sample, `Sourdough bred` displayed “Showing results for Sourdough bread” and the course first. “how to patch a rip in my trousers” placed *Mending torn clothes* first. The wild-yeast query placed *Sourdough bread* ninth, marked “On this device”. |
| Hindi to English | `खट्टे आटे की रोटी बनाना` placed *Sourdough bread* third. `फटे कपड़ों की मरम्मत कैसे करें` placed *Mending torn clothes* third. Both English courses displayed “On this device” at the 850 ms sample. |
| Index and typing | All 149 rows were indexed by 20.445 s after the palette opened following the ordinary Wi-Fi installation and by 24.466 s in the Low Data Mode run. Input-to-next-animation-frame took 1 ms as the count advanced from zero to one and 3 ms while the index held one row. Both queries returned their lexical course during indexing. The five post-index samples ranged from 4 to 20 ms. These timings exclude the software keyboard and finger-to-screen latency. |
| Remove and fallback | Settings Remove returned the pack state to Absent and restored Download. Before install and after removal, `Sourdough` returned the single bread course with no error, spinner or meaning marker at the respective 550 and 650 ms samples. |
| Memory and heat | The app process reached 598.4 MiB sampled physical footprint during indexing and 773.4 MiB peak RSS. Sampled footprint was about 409 MiB during post-index searches and 189 MiB after removal. These figures exclude the separate WebView process. The phone was charging at 95% with nominal iOS thermal state throughout this run. |

A separate probe recorded 45 s idle and the first 35 s of repeated encoder-and-ranker queries at 95%, charging, with nominal thermal samples. The console timed out before the final active sample. The charging runs cannot quantify battery drain. Handset airplane mode remains unverified because Xcode used the only Wi-Fi control link.
