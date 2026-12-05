# Android safe-area insets from the native shell

Triage: needs-info
Type: task
Repos: alexandria
Part of: docs/phone-chrome-spec.md

Spec: Safe areas; Testing Decisions → Manual device checklist.

## What to build

- `MainActivity.kt` reads the window insets (system bars and display cutout) and sets `--sat`, `--sab`, `--sal` and `--sar` on the document root in CSS pixels, on start once the page exists and whenever the insets change (rotation, navigation mode). The stylesheet's `safe-area-*` utilities already prefer these variables over `env()`.
- The status bar stays hidden, so the top value is the cutout. The minimum Android version (API 28) does not change. iOS is untouched.
- The mobile build guide's "Safe-area insets" paragraph then describes real code. Check its wording against what was built; propose any edit to the owner and wait for the go-ahead.

## Acceptance criteria

- [ ] On an API 28 emulator image with a display cutout, with gesture and with three-button navigation: the tab bar, player footer and top bar clear the cutout and the navigation bar; after rotation the side insets follow. Noted in the ticket Notes.
- [ ] On a current emulator image the four variables equal the WebView's own `env()` values (read over the WebView's DevTools protocol), so nothing is padded twice.
- [x] The Android debug build succeeds with `minSdk` unchanged.

## Notes

### 2026-12-05

- `ed8d0c23` publishes cutout and system-bar insets on page startup and on inset changes. It leaves WebView inset dispatch intact and rounds up to whole CSS pixels as Chromium does. `ce44add5` excludes the hidden status bar on older Android. `70a2b6e6` applies the native values beyond the phone breakpoint and reserves the gesture inset below the landscape player controls.
- Measured the running debug WebView over DevTools. Each tuple below is in CSS pixels, ordered **top, right, bottom, left**. Rotations updated the existing document.

| Android and navigation | Orientation | Native properties | CSS environment |
|---|---|---|---|
| API 28, three buttons, no cutout | Portrait | 0, 0, 48, 0 | 0, 0, 0, 0 |
| API 28, three buttons, no cutout | Landscape | 0, 48, 0, 0 | 0, 0, 0, 0 |
| Android 16, tall cutout, gestures | Portrait | 52, 0, 24, 0 | 52, 0, 0, 0 |
| Android 16, tall cutout, gestures | Landscape | 0, 0, 24, 52 | 0, 0, 0, 52 |
| Android 16, tall cutout, three buttons | Portrait | 52, 0, 48, 0 | 52, 0, 0, 0 |
| Android 16, tall cutout, three buttons | Landscape | 0, 48, 0, 52 | 0, 0, 0, 52 |

- The API 28 controller failed twice while selecting a cutout. Its stock WebView 66 also rejected the production JavaScript bundle before Vue mounted, so the top bar, tab bar and player could not be inspected on this device. A symbol-stripped debug install was used to recheck the legacy fix. Stock fully gestural navigation starts at API 29. Owner decision requested on accepting separate API 28 three-button and later Android gesture coverage. [Android gesture navigation](https://developer.android.com/develop/ui/views/touch-and-input/gestures/gesturenav)
- Android 16 shipped with WebView 133 on this emulator. The environment values tracked the cutout but omitted the navigation bar. In portrait, the rendered onboarding layout had 52 px top and 48 px bottom padding with three buttons. Full parity still needs a WebView with system-bar environment insets. The proposed guide edit would qualify the opening sentence under “Safe-area insets” to say that older Android WebViews may report zero for system bars. [Chromium WebView inset support](https://chromium.googlesource.com/chromium/src/+/HEAD/android_webview/docs/insets.md)
- All ten Android JVM tests passed. The conversion tests caught fractional cutout rounding, and both landscape layout tests failed before their fixes. After integrating the compact top bar and player footer in `17311262`, all 108 safe-area, phone-shell, phone-player and phone-top-bar tests passed across Chromium and WebKit. All 11 player unit tests passed. The debug APK manifest reports minimum SDK 28 and target SDK 36.
