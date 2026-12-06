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
