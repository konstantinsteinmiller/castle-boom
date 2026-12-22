// @vitest-environment jsdom
// ─── GameSnacks: the SDK contract and the build rules ───────────────────────
//
// https://developers.google.com/gamesnacks/developer/requirements — pinned here:
//   • firstFrameReady once, then ready once (ready implies firstFrameReady);
//   • onPause / onResume are the ONLY pause source, and an ad on screen holds
//     the pause on its own (neither can release the other);
//   • platform audio: the initial value AND every change;
//   • rewarded: a prompt only after beforeReward; the reward only on adViewed;
//   • the build: no own mute button, no Pointer Lock, no dev tooling, no Page
//     Visibility API, lowercase served paths.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEV_TOOL_STUBS, devToolAliases, resolvePlatformPolicy } from '@/platforms/policy'
import { gameSnacksSafeName, isValidGameSnacksPath } from '@/platforms/gamesnacks/release'
import { servedPath } from '@/utils/servedPath'
import { hud } from '@/game/state/hud'
import { whenInteractive } from '@/use/whenInteractive'

vi.mock('@/use/useUser', async (orig) => ({ ...(await orig<object>()), isGameSnacks: true }))

const ROOT = resolve(__dirname, '..', '..')
const read = (rel: string): string => readFileSync(resolve(ROOT, rel), 'utf8')

type Brk = Parameters<NonNullable<NonNullable<import('@/utils/gamesnacksPlugin').GameSnacksSdk['ad']>['break']>>[0]

const makeSdk = (audioOn = true) => {
  const calls: string[] = []
  const pause: Array<() => void> = []
  const resume: Array<() => void> = []
  const audio: Array<(on: boolean) => void> = []
  const breaks: Brk[] = []
  const sdk = {
    game: {
      firstFrameReady: vi.fn(() => calls.push('firstFrameReady')),
      ready: vi.fn(() => calls.push('ready')),
      levelComplete: vi.fn(),
      gameOver: vi.fn(),
      onPause: (cb: () => void) => pause.push(cb),
      onResume: (cb: () => void) => resume.push(cb)
    },
    audio: { isEnabled: vi.fn(() => audioOn), subscribe: (cb: (on: boolean) => void) => audio.push(cb) },
    score: { update: vi.fn() },
    storage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} },
    ad: { break: vi.fn((o: Brk) => { breaks.push(o) }) }
  }
  return { sdk, calls, pause, resume, audio, breaks }
}

const boot = async (audioOn = true) => {
  vi.resetModules()
  const fake = makeSdk(audioOn)
  ;(window as unknown as { GameSnacks: unknown }).GameSnacks = fake.sdk
  const plugin = await import('@/utils/gamesnacksPlugin')
  const pauseMod = await import('@/use/useGamePause')
  const audioMod = await import('@/use/useGamePauseAudio')
  plugin.__resetGameSnacksPlugin()
  await plugin.gameSnacksPlugin()
  return { ...fake, plugin, pauseMod, audioMod }
}

afterEach(() => {
  delete (window as unknown as { GameSnacks?: unknown }).GameSnacks
  vi.useRealTimers()
})

describe('lifecycle signals', () => {
  it('ready sends firstFrameReady first when it was missed; each goes once', async () => {
    const { plugin, calls } = await boot()
    plugin.gameSnacksReady()
    plugin.gameSnacksReady()
    plugin.gameSnacksFirstFrameReady()
    expect(calls).toEqual(['firstFrameReady', 'ready'])
  })

  it('levelComplete is 1-based for story sectors, 0 for a side job; score only on change', async () => {
    const { plugin, sdk } = await boot()
    plugin.gameSnacksLevelComplete(3)
    plugin.gameSnacksLevelComplete(0)
    plugin.gameSnacksLevelComplete(-1)
    expect(sdk.game.levelComplete.mock.calls.map((c) => c[0])).toEqual([3, 0, 0])
    plugin.gameSnacksScore(120.7)
    plugin.gameSnacksScore(120)
    plugin.gameSnacksScore(150)
    expect(sdk.score.update.mock.calls.map((c) => c[0])).toEqual([120, 150])
  })
})

describe('pause and audio come from the host', () => {
  it('onPause pauses, onResume resumes', async () => {
    const { pause, resume, pauseMod } = await boot()
    expect(pauseMod.isPlatformPaused.value).toBe(false)
    pause.forEach((cb) => cb())
    expect(pauseMod.isPlatformPaused.value).toBe(true)
    resume.forEach((cb) => cb())
    expect(pauseMod.isPlatformPaused.value).toBe(false)
  })

  it('an ad on screen holds the pause through a host resume', async () => {
    const { plugin, pause, resume, breaks, pauseMod } = await boot()
    void plugin.showInterstitialGS('level-start')
    const brk = breaks.find((b) => b.type === 'next')!
    brk.beforeAd?.()
    pause.forEach((cb) => cb())
    resume.forEach((cb) => cb())
    expect(pauseMod.isPlatformPaused.value).toBe(true)
    brk.afterAd?.()
    brk.adBreakDone?.({ breakStatus: 'viewed' })
    expect(pauseMod.isPlatformPaused.value).toBe(false)
  })

  it('reads the initial audio state (a host that starts muted) and follows changes', async () => {
    const { audio, audioMod } = await boot(false)
    expect(audioMod.isPlatformAudioMuted.value).toBe(true)
    audio.forEach((cb) => cb(true))
    expect(audioMod.isPlatformAudioMuted.value).toBe(false)
    audio.forEach((cb) => cb(false))
    expect(audioMod.isPlatformAudioMuted.value).toBe(true)
  })
})

describe('rewarded: the beforeReward handshake', () => {
  beforeEach(() => { vi.useFakeTimers() })

  it('nothing on offer until beforeReward; granted only on adViewed', async () => {
    const { plugin, breaks } = await boot()
    plugin.armRewarded()
    expect(plugin.isGameSnacksRewardOffered.value).toBe(false)
    expect(await plugin.showRewardedGS()).toBe(false)
    const brk = breaks.find((b) => b.type === 'reward')!
    const showAd = vi.fn()
    brk.beforeReward?.(showAd)
    expect(plugin.isGameSnacksRewardOffered.value).toBe(true)
    const granted = plugin.showRewardedGS()
    expect(showAd).toHaveBeenCalledTimes(1)
    expect(plugin.isGameSnacksRewardOffered.value).toBe(false)
    brk.beforeAd?.()
    brk.adViewed?.()
    brk.afterAd?.()
    brk.adBreakDone?.({ breakStatus: 'viewed' })
    expect(await granted).toBe(true)
  })

  it('a dismissed ad grants nothing, and the break re-arms', async () => {
    const { plugin, breaks } = await boot()
    plugin.armRewarded()
    const brk = breaks.find((b) => b.type === 'reward')!
    brk.beforeReward?.(() => {})
    const granted = plugin.showRewardedGS()
    brk.beforeAd?.()
    brk.adDismissed?.()
    brk.adBreakDone?.({ breakStatus: 'dismissed' })
    expect(await granted).toBe(false)
    vi.advanceTimersByTime(1100)
    expect(breaks.filter((b) => b.type === 'reward')).toHaveLength(2)
  })

  it('no fill backs off before asking again', async () => {
    const { plugin, breaks } = await boot()
    plugin.armRewarded()
    breaks[0]!.adBreakDone?.({ breakStatus: 'noAdPreloaded' })
    vi.advanceTimersByTime(4000)
    expect(breaks.filter((b) => b.type === 'reward')).toHaveLength(1)
    vi.advanceTimersByTime(1100)
    expect(breaks.filter((b) => b.type === 'reward')).toHaveLength(2)
  })
})

describe('the build', () => {
  it('policy: no own mute button, no Pointer Lock, no dev tooling — and nobody else changes', () => {
    const gs = resolvePlatformPolicy({ isPoki: false, isGameSnacks: true })
    expect(gs).toEqual({ freeOptionFirst: false, devTools: false, ownMuteButton: false, pointerLock: false })
    expect(devToolAliases(gs)).toEqual({ ...DEV_TOOL_STUBS })
    expect(resolvePlatformPolicy({ isPoki: false })).toEqual({ freeOptionFirst: false, devTools: true, ownMuteButton: true, pointerLock: true })
  })

  it('served paths: lowercase on GameSnacks only, the cache-buster kept', () => {
    expect(servedPath('./audio/voice/de/atlas_bossAhead.ogg?v=AbC')).toBe('./audio/voice/de/atlas_bossAhead.ogg?v=AbC')
    vi.stubEnv('VITE_APP_GAMESNACKS', 'true')
    try {
      expect(servedPath('./audio/voice/de/atlas_bossAhead.ogg?v=AbC')).toBe('./audio/voice/de/atlas_bossahead.ogg?v=AbC')
      expect(servedPath('./images/masters/blazeMaster.webp')).toBe('./images/masters/blazemaster.webp')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('file names: lowercase RFC 3986 unreserved characters only', () => {
    expect(isValidGameSnacksPath('assets/index-0a1b2c.js')).toBe(true)
    expect(isValidGameSnacksPath('audio/sfx/beamin.mp3')).toBe(true)
    expect(isValidGameSnacksPath('audio/sfx/beamIn.mp3')).toBe(false)
    expect(isValidGameSnacksPath('a b.js')).toBe(false)
    expect(isValidGameSnacksPath('/abs.js')).toBe(false)
    expect(gameSnacksSafeName('useCrazyGames.stub')).toBe('usecrazygames.stub')
    expect(gameSnacksSafeName('Mission HUD')).toBe('mission-hud')
  })

  it('ready waits for input; on GameSnacks an intro taking input counts', async () => {
    hud.phase = 'boot'
    let introTakesInput = false
    const { reactive } = await import('vue')
    const flag = reactive({ on: false })
    const fn = vi.fn()
    whenInteractive(fn, 8000, () => flag.on || introTakesInput)
    await Promise.resolve()
    expect(fn).not.toHaveBeenCalled()
    introTakesInput = true
    flag.on = true
    await new Promise((r) => setTimeout(r, 0))
    expect(fn).toHaveBeenCalledTimes(1)
    hud.phase = 'boot'
  })

  it('every Page Visibility use in the app is switched off on GameSnacks', () => {
    // Each file that touches the API must name the GameSnacks flag (or the
    // shared helper that does) right where it does.
    const files = [
      'src/App.vue', 'src/use/useGameState.ts', 'src/use/useGamePause.ts', 'src/game/engine/input.ts',
      'src/game/playtestLog.ts', 'src/main.ts'
    ]
    for (const f of files) {
      const src = read(f)
      if (!/visibilitychange|visibilityState|document\.hidden|pagehide/.test(src)) continue
      expect(src, f).toMatch(/GAMESNACKS|mayUseVisibilityApi|isPageHidden|VISIBILITY_API/)
    }
    const mini = read('public/js/mini-game.js')
    expect(mini).toMatch(/data-no-visibility-api/)
    expect(mini).toMatch(/if \(!NOVIS\) L\.push\(\[document, 'visibilitychange', vis\]\)/)
    expect(read('vite.config.ts')).toMatch(/<html data-no-visibility-api/)
  })

  it('the storage shim swaps Web Storage for memory on this build, before any game script', () => {
    expect(read('public/js/storage-shim.js')).toMatch(/data-memory-only/)
    expect(read('vite.config.ts')).toMatch(/data-memory-only><\/script>/)
    expect(read('src/use/useUser.ts')).toMatch(/VITE_APP_GAMESNACKS !== 'true' && typeof window !== 'undefined' && window\.indexedDB/)
  })
})
