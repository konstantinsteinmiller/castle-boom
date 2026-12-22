// ─── GameSnacks platform module ─────────────────────────────────────────────
//
// GameSnacks (Google; uploads through the GameSnacks Developer Console inside
// AdSense) hosts the uploaded folder itself and serves it on gamesnacks.com,
// Google Play Games and many partner sites and apps. Its rules shape this build
// as much as its SDK does — https://developers.google.com/gamesnacks/developer/requirements:
//
//   • The SDK (`window.GameSnacks`) is INJECTED by the host. No script tag.
//   • NO other storage: not localStorage, sessionStorage, IndexedDB or cookies.
//     `GameSnacks.storage` (sync, string-only) is the only save. The build
//     swaps Web Storage for an in-memory stand-in before any script reads it
//     (`public/js/storage-shim.js` in its `data-memory-only` mode, switched on
//     by `vite.config.ts`), and `GameSnacksStrategy` persists the save blob.
//   • NO Page Visibility API: pause and resume come from `game.onPause/onResume`.
//   • NO external request of any kind, NO user data, NO external links, NO
//     sharing prompts, NO quit button, NO other ad or analytics system.
//   • Ads only through `GameSnacks.ad.break` (the Ad Placement API underneath).
//     Never inject adsbygoogle.js.
//   • Platform audio: respect `audio.isEnabled()` / `subscribe`, and show no
//     overall mute button of our own.
//   • NO URL gating: the same upload runs on every partner's domain.
//
// Heavy code lives in `@/utils/gamesnacksPlugin` (aliased to a stub elsewhere).

export type { PlatformModule } from '../types'

export const platform = {
  id: 'gamesnacks' as const,
  envFlag: 'GAMESNACKS',
  capabilities: {
    // `GameSnacks.storage` is the portal's own save, per player.
    hasCloudSave: true,
    // `GameSnacks.ad.break` — interstitial ('next') and rewarded ('reward').
    hasAds: true,
    // Informational only. NO hostname gate: partner sites embed the game on
    // their own domains, and the console Preview runs it on another one.
    hostnameMatcher: 'gamesnacks',
    portalEnforcesAgeGate: false,
    // Content rule: games must not target children.
    childDirectedAdSignal: false,
    needsParentOriginCheck: false
  }
}
