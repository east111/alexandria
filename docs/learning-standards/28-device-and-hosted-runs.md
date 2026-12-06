# Device runs, external stores and the hosted conformance run

Triage: ready-for-human
Repos: alexandria, alexandria-cloud
Part of: docs/learning-standards-spec.md
Blocked by: docs/learning-standards/27-conformance-statement-and-docs.md

Spec: Testing Decisions → last paragraph.

Needs the owner:

- A run on a physical iOS and Android device per phase, covering a package with large video and focus mode, and whatever ticket 23 left for a phone.
- A package with media above the 32 MiB whole-file cap on Linux desktop. In CI, WebKitGTK opens such a file with no range, gets 416, and does not play it; a first chunk instead plays only that chunk. If the app's scheme behaves the same, large media needs a streamed response on Linux.
- The identifier compatibility check repeated with real records against external stores.
- The hosted xAPI conformance run that issues the certificate, against a deployed record store.
- CATAPULT's manual procedure (`lts/procedure.md` in the CATAPULT repository) on a dev build: it covers what the host-seam replay cannot, the units' own JavaScript and the desktop own window.
- On every webview, storage clearing reports success (a launch whose clearing fails does not start).
- At the custom scheme, in the installed app on each platform: whether the webview delivers `Range` and `Service-Worker` headers to the handler, whether `Clear-Site-Data` is honoured, and whether WKWebView plays video from the custom scheme.

Record each result in the [conformance statement](../learning-standards-conformance.md).

### cmi5 endpoint checklist (from ticket 23)

iOS, release build, physical phone:

1. Fetch and XHR with bodies from `package://localhost` to `http://127.0.0.1:<port>` succeed (no ATS block), and no Local Network prompt appears.
2. The Origin header is `package://localhost`.
3. Background mid-session (home, app switcher, lock, more than 30 s), then resume. Is the listening socket reclaimed? Does the rebind on resume keep the port, and does the next statement succeed with the same token?
4. What happens to a request in flight at the moment of suspension?
5. The app is killed while suspended: the next open writes `abandoned`.

Android, release build, physical phone:

6. Cleartext to `127.0.0.1` works under the release network security config, which admits only that host (release sets `usesCleartextTraffic=false`). Confirm that without the config the WebView refuses.
7. No Local Network Access refusal or prompt in the installed WebView version.
8. The Origin header is `http://package.localhost`, and preflights reach the listener.
9. Background (home, recents, screen off for minutes, Doze), then resume: the listener is still alive and the next statement succeeds.
10. Process death in the background leads to `abandoned` on the next open.
11. When the target SDK moves to 37: loopback is unaffected by `ACCESS_LOCAL_NETWORK`.
12. Own-window units fill the screen in forced focus mode.

Desktop:

13. Windows WebView2: the runtime version; the unit works as is; a preview with `--enable-features=LocalNetworkAccessChecks,msWebViewAllowLocalNetworkAccessChecks` fails until the permission is granted; binding `127.0.0.1` raises no firewall prompt.
14. Linux WebKitGTK: the Origin header is `package://localhost`, and CORS from the custom scheme to http works.
15. macOS: the real app window instead of the standalone WKWebView harness, and the own window has no commands.
