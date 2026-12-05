import { computed, effectScope } from 'vue'
import { notificationFeedback, selectionFeedback } from '@tauri-apps/plugin-haptics'
import { currentPlatform } from './usePlatform'
import { useSetting } from './useSettings'

// Haptics run through the official Tauri plugin, which exists on phones only.
// They answer to their own device-scoped switch, never to the motion level:
// Reduced motion does not silence them. The phone's own system haptics
// setting still decides whether anything is felt.
const SETTING_KEY = 'ui.haptics'
const HAPTICS_PLATFORMS: readonly string[] = ['ios', 'android']

// Made on first use, in a detached scope, so the first caller does not own it.
let setting: ReturnType<typeof useSetting<boolean>> | undefined
function hapticsSetting() {
  setting ??= effectScope(true).run(() => useSetting<boolean>(SETTING_KEY))!
  return setting
}

const available = HAPTICS_PLATFORMS.includes(currentPlatform)
// Null before the registry loads: the setting's default (on) applies.
const enabled = computed(() => available && hapticsSetting().ref.value !== false)

async function play(feedback: () => Promise<unknown>): Promise<void> {
  if (!enabled.value) return
  // A missing haptic engine must never interrupt the action it decorates.
  try { await feedback() } catch { /* Stay silent. */ }
}

/**
 * The only two events that vibrate: a success notification when a lesson is
 * completed and a selection tick when the phone tab bar changes tab.
 */
export function useHaptics() {
  return {
    /** True on platforms with haptics; the Motion settings show the switch only here. */
    available,
    enabled,
    setEnabled: (value: boolean): Promise<void> => hapticsSetting().set(value),
    lessonCompleted: (): Promise<void> => play(() => notificationFeedback('success')),
    tabChanged: (): Promise<void> => play(() => selectionFeedback()),
  }
}
