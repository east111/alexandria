import { readonly, ref } from 'vue'
import { useLocalApi } from './useLocalApi'

/** Downloads larger than this wait for an unmetered connection unless the
 *  learner chooses Download now (decimal megabytes, as sizes are shown). */
export const WIFI_GATE_BYTES = 20_000_000

/** Whether a download of `bytes` waits for Wi-Fi on this connection. */
export function waitsForWifi(bytes: number, metered: boolean): boolean {
  return metered && bytes > WIFI_GATE_BYTES
}

/** A download size as the learner sees it: decimal kB below a megabyte,
 *  otherwise MB with one decimal ("7.3 MB", "17.0 MB"). */
export function formatDownloadSize(bytes: number, locale: string): string {
  const large = bytes >= 1_000_000
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: large ? 'megabyte' : 'kilobyte',
    minimumFractionDigits: large ? 1 : 0,
    maximumFractionDigits: large ? 1 : 0,
  })
    .format(bytes / (large ? 1_000_000 : 1_000))
    // Keep the number and its unit on one line ("25.1 MB", never "25.1 / MB").
    .replace(/ /g, '\u00a0')
}

// Module-level singleton: every caller shares the last known answer.
const metered = ref(false)

/**
 * The device's connection cost. `metered` is true on mobile data or a
 * hotspot (phones only; desktop is always unmetered). Call `refresh` before
 * deciding; the backend reads the platform's current answer.
 */
export function useNetwork() {
  const { invoke } = useLocalApi()

  async function refresh(): Promise<boolean> {
    try {
      metered.value = await invoke<boolean>('network_is_metered')
    } catch {
      // Unknown counts as metered, as on the backend.
      metered.value = true
    }
    return metered.value
  }

  return { metered: readonly(metered), refresh }
}
