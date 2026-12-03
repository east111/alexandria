# 19 Sharing plugin files with peers

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 14

Spec: Decision 15.

## What to build

- Devices holding plugin files announce and serve them like course content. Phones serve only on Wi-Fi.

## Acceptance criteria

- [x] Test: a stored plugin file is announced to the provider index; serving is off on a metered phone connection.
- [x] fmt, clippy pass.

## Pointers

`src-tauri/src/content_store/`, `src-tauri/src/p2p/discovery.rs`.

## Notes

### 2026-12-03

Owner decision: build native metered-network detection. Phones serve plugin files only on an unmetered connection; desktop always serves.

Built:

- `net.rs`: `is_metered()` and `is_phone()`. Android asks `ConnectivityManager.isActiveNetworkMetered()` over JNI through the Application context (`ACCESS_NETWORK_STATE` is already declared). iOS starts a Network.framework path monitor at launch (`nw_path_monitor_*`, C API through `block2`) and records whether each path is expensive or constrained (Low Data Mode). Desktop is always unmetered. An unknown answer counts as metered. `network_is_metered` exposes it to the UI (`useNetwork`, with the 20 MB `waitsForWifi` rule ticket 18 uses).
- `plugins/sharing.rs`: stored plugin files join the profile's blob store by reference to the device store copy (no second copy, tag `plugin-file/<hash>`) and their hashes are announced on the content-discovery topic. This happens after a profile starts (every file the device stores), after a plugin's screen is fetched, and after a screen update downloads.
- The content node intercepts blob get requests (`ContentNode::set_serve_gate`, default `sharing::may_serve`). A plugin file is served only while it is in the device store and the device may share; other blobs are unaffected.
- Tests: the sharing policy (a metered phone refuses, desktop ignores metering), the gate touches only plugin files, and two live nodes: a stored file is offered and a peer that learns of it fetches it, while the same fetch fails with serving refused.

Deviations:

- iOS uses Network.framework's C API from Rust instead of a Swift bridge, so no Xcode project edits were needed.
- The announce itself is covered by the offered-hash assertion; the test seeds the peer's provider table directly instead of waiting for gossip, as the resolver's peer test does.
- `plugins/lifecycle.rs` called into the command layer (ticket 16), which `check:tauri-commands` refuses. The example-course snapshot helpers moved to a new `example_courses` module, and the lifecycle test builds its example course without the import command.

Checks: `cargo check --target aarch64-apple-ios --features tutoring-video-ios` and `cargo check --target aarch64-linux-android` pass locally.
