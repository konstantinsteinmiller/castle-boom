// ─── GameSnacks SDK plugin ──────────────────────────────────────────────────
//
// Everything the game says to, and hears from, `window.GameSnacks`. Every
// other build aliases this module to `gamesnacksPlugin.stub.ts`
// (`vite.config.ts`), so no other portal's archive carries a GameSnacks name.
//
// The SDK (https://developers.google.com/gamesnacks/developer/sdk) is injected
// by the host — no script tag — and is fully SYNCHRONOUS:
//
//   game     firstFrameReady() · ready() · levelComplete(n) · gameOver()
//            onPause(cb) · onResume(cb)
//   audio    isEnabled() · subscribe(cb)
//   score    update(n)
//   storage  getItem · setItem · removeItem · clear      (strings only)
//   ad       break({ type, name, beforeAd, afterAd, beforeReward,
//                    adDismissed, adViewed, adBreakDone })  — the Ad Placement
//            API's adBreak; we never load adsbygoogle.js ourselves.
//
// Rules this file carries (each a MUST in the requirements):
//   • `firstFrameReady()` when the first frame can render; `ready()` only once
//     the player can interact — never while a splash or loader is up.
//   • Pause ONLY on `onPause`, never the Page Visibility API; show a paused
//     state; save on pause (main.ts flushes on the pause edge).
//   • Respect `audio.isEnabled()`; read it once at start AND subscribe.
//   • A reward prompt appears only after `beforeReward` fired; the reward is
//     granted only on `adViewed`.
//   • `levelComplete(level)` for every cleared level, `gameOver()` for every
//     failure or abandon, `score.update(score)` with the progress metric.

import { ref } from 'vue'
import { isGameSnacks } from '@/use/useUser'
import { isDebug } from '@/use/useMatch'
import { pauseGame, resumeGame, onForceResume } from '@/use/useGamePause'
import { setPlatformAudioMuted } from '@/use/useGamePauseAudio'
import type { SaveStrategy } from '@/utils/save/types'
import { GameSnacksStrategy } from '@/utils/save/GameSnacksStrategy'

// ─── SDK shape (typed defensively: every member optional) ───────────────────

export interface PlacementInfo {
  breakType?: string
  breakName?: string
  breakFormat?: 'interstitial' | 'reward'
  /** notReady · timeout · invalid · error · noAdPreloaded · frequencyCapped ·
   *  ignored · other · dismissed · viewed */
  breakStatus?: string
}

export interface AdBreakOptions {
  type: 'preroll' | 'start' | 'pause' | 'next' | 'browse' | 'reward'
  name?: string
  beforeAd?: () => void
  afterAd?: () => void
  beforeReward?: (showAdFn: () => void) => void
  adDismissed?: () => void
  adViewed?: () => void
  adBreakDone?: (info: PlacementInfo) => void
}

export interface GameSnacksStorageApi {
  getItem?: (key: string) => string | null
  setItem?: (key: string, value: string) => void
  removeItem?: (key: string) => void
  clear?: () => void
}

export interface GameSnacksSdk {
  game?: {
    firstFrameReady?: () => void
    ready?: () => void
    levelComplete?: (level: number) => void
    gameOver?: () => void
    onPause?: (cb: () => void) => void
    onResume?: (cb: () => void) => void
  }
  audio?: {
    isEnabled?: () => boolean
    subscribe?: (cb: (enabled: boolean) => void) => void
  }
  score?: { update?: (score: number) => void }
  storage?: GameSnacksStorageApi
  ad?: { break?: (o: AdBreakOptions) => void }
}

declare global {
  interface Window { GameSnacks?: GameSnacksSdk }
}

const TAG = '[gamesnacks]'
const dlog = (...args: unknown[]): void => {
  if (isDebug.value) console.info(TAG, ...args)
}

/** How long boot waits for the host to inject `window.GameSnacks`. It is
 *  normally there before our first script runs; off-platform (a plain preview
 *  of the folder) the game goes on without it after this. */
const SDK_WAIT_MS = 2500
const SDK_POLL_MS = 50

// ─── Reactive state ─────────────────────────────────────────────────────────

/** The SDK is present and its handlers are wired. */
export const isGameSnacksSdkActive = ref(false)
/** A rewarded ad is on offer RIGHT NOW: `beforeReward` fired and the break has
 *  not finished. Drives every reward button (`GameSnacksProvider`). */
export const isGameSnacksRewardOffered = ref(false)

let sdk: GameSnacksSdk | null = null
let initPromise: Promise<void> | null = null

/** The live SDK, or null off-platform / before init. `GameSnacksStrategy`
 *  reads `storage` through this. */
export const getGameSnacks = (): GameSnacksSdk | null => sdk

const readSdk = (): GameSnacksSdk | null => {
  try {
    const g = typeof window !== 'undefined' ? window.GameSnacks : undefined
    return g && typeof g === 'object' ? g : null
  } catch {
    return null
  }
}

/** Call an SDK method without ever letting it throw into the game. */
const safe = (what: string, fn: () => void): void => {
  try { fn() } catch (e) { console.warn(`${TAG} ${what} threw`, e) }
}

// ─── Pause aggregate ────────────────────────────────────────────────────────
//
// Two reasons to hold `isPlatformPaused`, tracked apart so neither can release
// the other: the platform's `onPause` (its own overlay, the app going to the
// background), and an ad of ours that is on screen. `useAds` already pauses
// via `isAdShowing` while it waits; this second hold covers an ad that opens
// after `useAds` released its wait on its "never opened" cap.

let platformPaused = false
let adOnScreen = false

const applyPause = (): void => {
  if (platformPaused || adOnScreen) pauseGame()
  else resumeGame()
}

onForceResume(() => { platformPaused = false; adOnScreen = false })

const setAdOnScreen = (on: boolean): void => {
  if (adOnScreen === on) return
  adOnScreen = on
  applyPause()
}

// ─── Init ───────────────────────────────────────────────────────────────────

const waitForSdk = async (): Promise<GameSnacksSdk | null> => {
  const t0 = Date.now()
  let found = readSdk()
  while (!found && Date.now() - t0 < SDK_WAIT_MS) {
    await new Promise((r) => setTimeout(r, SDK_POLL_MS))
    found = readSdk()
  }
  return found
}

/**
 * Find the SDK and wire pause / resume / audio. Awaited by `main.ts` BEFORE
 * `SaveManager.init()`: the save hydrates from `GameSnacks.storage`. Never
 * rejects; off-platform it resolves with the SDK inactive and the game runs
 * without persistence or ads.
 */
export const gameSnacksPlugin = (): Promise<void> => {
  if (initPromise) return initPromise
  if (!isGameSnacks) {
    initPromise = Promise.resolve()
    return initPromise
  }
  initPromise = (async () => {
    const found = await waitForSdk()
    if (!found) {
      console.warn(`${TAG} window.GameSnacks not found — no save, no ads this session`)
      return
    }
    sdk = found
    isGameSnacksSdkActive.value = true
    console.info(`${TAG} SDK found`)

    // Pause / resume: the ONLY pause source on this build.
    safe('game.onPause', () => sdk?.game?.onPause?.(() => {
      dlog('onPause')
      platformPaused = true
      applyPause()
    }))
    safe('game.onResume', () => sdk?.game?.onResume?.(() => {
      dlog('onResume')
      platformPaused = false
      applyPause()
    }))

    // Audio: the initial value FIRST (a host that starts muted never sends a
    // change for the state it started in), then every change. A platform mute
    // is its own audio slot, not a pause — the game keeps running, silent.
    safe('audio.isEnabled', () => {
      const enabled = sdk?.audio?.isEnabled?.()
      if (typeof enabled === 'boolean') setPlatformAudioMuted(!enabled)
    })
    safe('audio.subscribe', () => sdk?.audio?.subscribe?.((enabled) => {
      dlog('audio enabled:', enabled)
      setPlatformAudioMuted(enabled === false)
    }))
  })()
  return initPromise
}

// ─── Lifecycle signals ──────────────────────────────────────────────────────

let firstFrameSent = false
let readySent = false

/** The first frame is on screen (the static splash). Once. */
export const gameSnacksFirstFrameReady = (): void => {
  if (firstFrameSent || !sdk) return
  firstFrameSent = true
  safe('game.firstFrameReady', () => sdk?.game?.firstFrameReady?.())
  dlog('firstFrameReady')
}

/** The player can interact: loader gone, a scene taking input. Once. */
export const gameSnacksReady = (): void => {
  if (readySent || !sdk) return
  // `firstFrameReady` must come first; a host that missed it gets it now.
  gameSnacksFirstFrameReady()
  readySent = true
  safe('game.ready', () => sdk?.game?.ready?.())
  dlog('ready')
}

/** A level was cleared. `level` is 1-based for ordered levels, 0 for an
 *  unordered one (a side job). */
export const gameSnacksLevelComplete = (level: number): void => {
  if (!sdk) return
  const n = Number.isFinite(level) && level > 0 ? Math.floor(level) : 0
  safe('game.levelComplete', () => sdk?.game?.levelComplete?.(n))
  dlog('levelComplete', n)
}

/** A failure outcome or an abandoned run (defeat, Abandon from the pause menu). */
export const gameSnacksGameOver = (): void => {
  if (!sdk) return
  safe('game.gameOver', () => sdk?.game?.gameOver?.())
  dlog('gameOver')
}

let lastScore = -1
/** The progress metric (lifetime XP). Only sent when it changed. */
export const gameSnacksScore = (score: number): void => {
  if (!sdk || !Number.isFinite(score)) return
  const n = Math.max(0, Math.floor(score))
  if (n === lastScore) return
  lastScore = n
  safe('score.update', () => sdk?.score?.update?.(n))
  dlog('score', n)
}

// ─── Ads ────────────────────────────────────────────────────────────────────

/** The last `breakStatus` an ad break reported — for the QA console. */
export const gameSnacksLastBreak = ref<PlacementInfo | null>(null)

/**
 * An interstitial at a natural break ('next' — between levels). Resolves when
 * the break is done, shown or not (`adBreakDone` always runs last). Never
 * rejects. GameSnacks decides fill and frequency; a capped break resolves at
 * once without opening anything.
 */
export const showInterstitialGS = (name: string, onImpression?: () => void): Promise<void> =>
  new Promise<void>((resolve) => {
    const brk = sdk?.ad?.break
    if (!brk) { resolve(); return }
    let settled = false
    let cap: ReturnType<typeof setTimeout> | null = null
    const finish = (): void => {
      if (settled) return
      settled = true
      if (cap !== null) clearTimeout(cap)
      setAdOnScreen(false)
      resolve()
    }
    try {
      brk({
        type: 'next',
        name,
        // Must pause and mute SYNCHRONOUSLY: the ad shows the moment this
        // returns. `useAds` already muted before the call; this holds the
        // pause even if its wait was released early.
        beforeAd: () => { setAdOnScreen(true); onImpression?.() },
        afterAd: () => setAdOnScreen(false),
        adBreakDone: (info) => {
          gameSnacksLastBreak.value = info ?? null
          dlog('interstitial done:', info?.breakStatus)
          finish()
        }
      })
    } catch (e) {
      console.warn(`${TAG} ad.break(next) threw`, e)
      finish()
    }
    // A break that never reports must not hold the game.
    cap = setTimeout(finish, 90_000)
  })

// ── Rewarded: the beforeReward handshake ──
//
// The Ad Placement API never says "a rewarded ad is loaded"; it OFFERS one by
// calling `beforeReward(showAdFn)` on a pending `reward` break. So a reward
// break stays ARMED in the background; while it is offering, the reward buttons
// show (`isGameSnacksRewardOffered`), and a tap calls the latest `showAdFn`.
// Every finished break re-arms after a pause — short after a real ad, backing
// off when there is no fill, so a dry inventory is not asked every frame.

let rewardArmed = false
let showAdFn: (() => void) | null = null
let rewardWatch: { viewed: boolean, resolve: (granted: boolean) => void, onImpression?: () => void } | null = null
let rearmTimer: ReturnType<typeof setTimeout> | null = null
let noFillStreak = 0

const REARM_AFTER_AD_MS = 1_000
const REARM_BACKOFF_MS = [5_000, 15_000, 30_000, 60_000] as const

const scheduleRearm = (status: string | undefined): void => {
  if (rearmTimer !== null) clearTimeout(rearmTimer)
  const real = status === 'viewed' || status === 'dismissed'
  noFillStreak = real ? 0 : noFillStreak + 1
  const delay = real
    ? REARM_AFTER_AD_MS
    : REARM_BACKOFF_MS[Math.min(noFillStreak - 1, REARM_BACKOFF_MS.length - 1)]!
  rearmTimer = setTimeout(() => { rearmTimer = null; armRewarded() }, delay)
}

/** Ask GameSnacks for a reward opportunity. A no-op while one is pending. */
export const armRewarded = (): void => {
  const brk = sdk?.ad?.break
  if (!brk || rewardArmed) return
  rewardArmed = true
  try {
    brk({
      type: 'reward',
      name: 'reward',
      beforeReward: (fn) => {
        // Always the MOST RECENT showAdFn: earlier ones are void.
        showAdFn = fn
        isGameSnacksRewardOffered.value = true
        dlog('reward offered')
      },
      beforeAd: () => {
        setAdOnScreen(true)
        rewardWatch?.onImpression?.()
      },
      afterAd: () => setAdOnScreen(false),
      adViewed: () => { if (rewardWatch) rewardWatch.viewed = true },
      adDismissed: () => { if (rewardWatch) rewardWatch.viewed = false },
      adBreakDone: (info) => {
        gameSnacksLastBreak.value = info ?? null
        dlog('reward break done:', info?.breakStatus)
        rewardArmed = false
        showAdFn = null
        isGameSnacksRewardOffered.value = false
        setAdOnScreen(false)
        const w = rewardWatch
        rewardWatch = null
        // Granted ONLY on adViewed — never on a close.
        w?.resolve(w.viewed)
        scheduleRearm(info?.breakStatus)
      }
    })
  } catch (e) {
    console.warn(`${TAG} ad.break(reward) threw`, e)
    rewardArmed = false
    scheduleRearm('error')
  }
}

/**
 * Play the offered rewarded ad. Resolves `true` only when the player watched it
 * through (`adViewed`). Resolves `false` at once when nothing is on offer —
 * the button should not have been there.
 */
export const showRewardedGS = (onImpression?: () => void): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    const fn = showAdFn
    if (!fn || rewardWatch) { resolve(false); return }
    let settled = false
    let cap: ReturnType<typeof setTimeout> | null = null
    const done = (granted: boolean): void => {
      if (settled) return
      settled = true
      if (cap !== null) clearTimeout(cap)
      resolve(granted)
    }
    rewardWatch = { viewed: false, resolve: done, onImpression }
    // The prompt is being taken: it is no longer on offer.
    isGameSnacksRewardOffered.value = false
    showAdFn = null
    try {
      fn()
    } catch (e) {
      console.warn(`${TAG} showAdFn threw`, e)
      rewardWatch = null
      done(false)
    }
    if (settled) return
    cap = setTimeout(() => {
      if (rewardWatch?.resolve === done) rewardWatch = null
      setAdOnScreen(false)
      done(false)
    }, 120_000)
  })

// ─── Save strategy ──────────────────────────────────────────────────────────

/** Non-GameSnacks builds never reach this (their resolver arm is dead). */
export const createGameSnacksSaveStrategy = async (): Promise<SaveStrategy> => new GameSnacksStrategy()

/** Test seam: forget everything this module learned. */
export const __resetGameSnacksPlugin = (): void => {
  sdk = null
  initPromise = null
  isGameSnacksSdkActive.value = false
  isGameSnacksRewardOffered.value = false
  firstFrameSent = false
  readySent = false
  lastScore = -1
  platformPaused = false
  adOnScreen = false
  rewardArmed = false
  showAdFn = null
  rewardWatch = null
  noFillStreak = 0
  if (rearmTimer !== null) clearTimeout(rearmTimer)
  rearmTimer = null
}
