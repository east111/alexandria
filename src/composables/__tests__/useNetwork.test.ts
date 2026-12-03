import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))

import { WIFI_GATE_BYTES, formatDownloadSize, useNetwork, waitsForWifi } from '@/composables/useNetwork'

describe('useNetwork', () => {
  beforeEach(() => invoke.mockReset())

  it('waits for Wi-Fi only on a metered connection and only above 20 MB', () => {
    expect(WIFI_GATE_BYTES).toBe(20_000_000)
    expect(waitsForWifi(20_000_001, true)).toBe(true)
    expect(waitsForWifi(20_000_000, true)).toBe(false)
    expect(waitsForWifi(50_000_000, false)).toBe(false)
  })

  it('shows sizes in decimal megabytes with one decimal', () => {
    expect(formatDownloadSize(7_300_000, 'en')).toBe('7.3\u00a0MB')
    expect(formatDownloadSize(17_000_000, 'en')).toBe('17.0\u00a0MB')
    expect(formatDownloadSize(420_000, 'en')).toBe('420\u00a0kB')
  })

  it('reads the backend answer and treats a failure as metered', async () => {
    const { metered, refresh } = useNetwork()
    invoke.mockResolvedValueOnce(false)
    expect(await refresh()).toBe(false)
    expect(invoke).toHaveBeenCalledWith('network_is_metered')
    invoke.mockRejectedValueOnce(new Error('no bridge'))
    expect(await refresh()).toBe(true)
    expect(metered.value).toBe(true)
  })
})
