// `?platform=<name>` stubs the OS plugin's platform before anything reads it
// (`usePlatform` caches it on first import), so a spec can render the screens
// as iOS, Android or Windows would. Without it the platform stays unknown.
// main.ts imports this module first.
const platform = new URLSearchParams(location.search).get('platform')
if (platform) {
  Object.defineProperty(window, '__TAURI_OS_PLUGIN_INTERNALS__', { configurable: true, value: { platform } })
}
