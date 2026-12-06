// The preview build alone registers this device-scoped key in the profile DB.
import { readonly, ref } from 'vue'
import { useLocalApi } from './useLocalApi'
import { useSettings } from './useSettings'

const OFFER_SEEN = 'ui.search_pack_offer_seen'
const settings = useSettings()
const { invoke } = useLocalApi()
type Offer = { bytes: number; stage: 'available' | 'installing' | 'metered' | 'unknown_cost' }
const offer = ref<Offer | null>(null)
let session = 0
let preview = Promise.resolve(false)

export const packOffer = readonly(offer)
export const meaningPreviewEnabled = () => preview

export function openPalettePack() {
  const opening = ++session
  preview = settings.initialize().then(() => settings.byKey.value.has(OFFER_SEEN)).catch(() => false)
  void preview.then(async enabled => {
    if (!enabled || opening !== session) return
    const seen = settings.byKey.value.get(OFFER_SEEN)
    if (seen?.current_value !== 'false') return
    const bytes = await invoke<number | null>('claim_search_pack_offer')
    if (opening === session && bytes !== null) offer.value = { bytes, stage: 'available' }
  }).catch(() => { /* Pack availability never interrupts search. */ })
}

export function dismissPackOffer() {
  offer.value = null
}

export function closePalettePack() {
  session++
  preview = Promise.resolve(false)
  dismissPackOffer()
}

export async function installOfferedPack() {
  const current = offer.value
  if (!current || current.stage === 'installing') return
  const allowMetered = current.stage === 'metered' || current.stage === 'unknown_cost'
  current.stage = 'installing'
  try {
    const outcome = await invoke<'installed' | 'needs_consent' | 'unknown_cost' | 'cancelled'>('search_pack_install', { allowMetered })
    if (offer.value !== current) return
    if (outcome === 'needs_consent') current.stage = 'metered'
    else if (outcome === 'unknown_cost') current.stage = 'unknown_cost'
    else dismissPackOffer()
  } catch {
    if (offer.value === current) dismissPackOffer()
  }
}
