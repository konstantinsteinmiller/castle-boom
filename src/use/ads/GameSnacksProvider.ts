// GameSnacks ad provider — `GameSnacks.ad.break` (the Ad Placement API's
// adBreak) behind the cross-platform `AdProvider` surface.
//
// The plugin is imported STATICALLY: on every other build `vite.config.ts`
// aliases both this file and `@/utils/gamesnacksPlugin` to stubs, so nothing
// here reaches another portal's bundle.
//
// Readiness:
//   • interstitial — "ready" whenever the SDK is up. The Ad Placement API owns
//     fill and frequency; a break it will not serve resolves at once
//     (`frequencyCapped` / `notReady`) without pausing anything.
//   • rewarded — ready ONLY while GameSnacks is offering a reward
//     (`beforeReward` fired, break not done). A reward prompt shown before that
//     is a requirement violation, so every reward button binds to this gate.

import { computed } from 'vue'
import type { AdProvider } from './types'
import {
  armRewarded,
  gameSnacksPlugin,
  isGameSnacksRewardOffered,
  isGameSnacksSdkActive,
  showInterstitialGS,
  showRewardedGS
} from '@/utils/gamesnacksPlugin'

export const createGameSnacksProvider = (): AdProvider => {
  const isReady = computed(() => isGameSnacksSdkActive.value)
  return {
    name: 'gamesnacks',
    isReady,
    isRewardedReady: computed(() => isReady.value && isGameSnacksRewardOffered.value),
    isInterstitialReady: isReady,
    // No ad-block detection in the API: a blocked break reports `error` /
    // `notReady` and simply shows nothing.
    isAdsBlocked: computed(() => false),
    init: async () => {
      await gameSnacksPlugin()
      armRewarded()
    },
    showRewardedAd: (onImpression) => showRewardedGS(onImpression),
    // The one interstitial placement is the break before a level (flow.ts).
    showMidgameAd: (onImpression) => showInterstitialGS('level-start', onImpression)
  }
}
