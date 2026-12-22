// ─── GameSnacksProvider no-op stub (non-GameSnacks builds only) ────────────
// See `CrazyGamesProvider.stub.ts`: `resolveAdProvider` imports every provider
// statically, so the real one is aliased away on every other build.
import { ref } from 'vue'
import type { AdProvider } from './types'

const inertRef = ref(false)

export const createGameSnacksProvider = (): AdProvider => ({
  name: '',
  isReady: inertRef,
  isRewardedReady: inertRef,
  isInterstitialReady: inertRef,
  isAdsBlocked: inertRef,
  init: async () => {},
  showRewardedAd: async () => false,
  showMidgameAd: async () => {}
})
