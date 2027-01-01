import { reactive, watch } from 'vue'
import { app, type GameMode } from './engine/app'
import { afterPaint } from './engine/slicer'
import { setMusicMood } from './audio/engine'
import { loadStings, playJingle, type TrackId } from './audio/music'
import type { BattleResult } from './battle/hud'
import { fameFor, payFor } from './data/pay'
import * as playtest from './playtestLog'
import { duel, type Side } from './duel/state'
import { dragonHatches, isCheatedSave, lifetimeFame, profile, saveProfile } from './state/profile'
import { MEALS_KEPT } from './data/dragon'
import { flushSaveNow } from '@/use/useSaveStatus'
import { setMusicTrack, startGameMusic } from '@/use/useSound'
import { showMidgameAd } from '@/use/useAds'
import { canShowInterstitial, markInterstitialShown } from '@/use/useAdGate'
import { isAdShowing, isPageHidden } from '@/use/useGamePause'
import { triggerHappytime } from '@/use/useCrazyGames'
import { reportRun } from '@/use/useLeaderboard'
import { joinPortalBoard, reportPortalBest } from '@/use/usePortalLeaderboard'
import { gameSnacksGameOver, gameSnacksLevelComplete, gameSnacksScore } from '@/utils/gamesnacksPlugin'

/**
 * ─── What comes after what ───────────────────────────────────────────────────
 *
 * A battle, its results, the workshop, the next battle. There is no menu: the
 * game opens on the castle the player has got to. The battle knows nothing of
 * saves, coins or ads; all of that is here.
 */

export type Screen = 'boot' | 'battle'
export type Modal = '' | 'results' | 'workshop' | 'pause' | 'duel'

export interface ResultsData extends BattleResult {
  coins: number
  /** This battle opened a new castle. */
  next: number
}

export const flow = reactive({
  screen: 'boot' as Screen,
  modal: '' as Modal,
  /** Where the two players' window goes back to when it is closed. */
  before: '' as Modal,
  /** A castle is being built behind the loading screen. */
  loading: false,
  loadProgress: 0,
  loadingCastle: 0,
  results: null as ResultsData | null
})

export type BattleFactory = (castle: number, quick: boolean, onProgress?: (p01: number) => void) => Promise<GameMode>
let factory: BattleFactory | null = null
export const registerBattleFactory = (f: BattleFactory): void => { factory = f }

/** The king's castle (every fifth) has its own piece. */
const songOf = (n: number): TrackId => n % 5 === 0 ? 'boss' : 'play'
// Results, workshop, pause: the music stays, behind a wall.
watch(() => flow.modal !== '', setMusicMood)

/** No ad break before this castle: the first minutes are the player's own. */
export const FIRST_BREAK_CASTLE = 4

/** The boot's first battle, built behind the splash. */
export const createBootBattle = async (onProgress?: (p01: number) => void): Promise<GameMode> => {
  if (!factory) throw new Error('no battle factory')
  setMusicTrack(songOf(profile.castle))
  const mode = await factory(profile.castle, false, onProgress)
  flow.screen = 'battle'
  // A row on the portal's own board from the first visit on (never awaited, never in the way).
  void joinPortalBoard(lifetimeFame())
  return mode
}

/** Castles begun this session: the second look at one skips the flight round it. */
let lastCastle = 0

/** On to the castle the player has got to (again, after a defeat). */
export const startBattle = async (): Promise<void> => {
  if (!factory || flow.loading) return
  const n = profile.castle
  flow.loading = true
  flow.loadProgress = 0
  flow.loadingCastle = n
  flow.modal = ''
  try {
    // The loading screen is up before the build starts, and the last battle
    // stops drawing behind it: the build gets the whole CPU.
    await afterPaint()
    app.setWanted(false)
    const mode = await factory(n, n === lastCastle, (p) => { flow.loadProgress = p })
    // The break between battles (#ads): the castle is built, nobody has seen it.
    // `showMidgameAd` freezes loop and audio, and the music starts only after it.
    if (n >= FIRST_BREAK_CASTLE && canShowInterstitial()) {
      markInterstitialShown()
      playtest.breakBefore(n)
      await showMidgameAd()
    }
    await waitForAdGate()
    flow.results = null
    flow.screen = 'battle'
    setMusicTrack(songOf(n))
    startGameMusic()
    app.setMode(mode)
  } finally {
    app.setWanted(true)
    flow.loading = false
  }
}

// ─── Two players (`duel/`) ───────────────────────────────────────────────────
//
// It pays nothing and saves nothing: the campaign's own castle waits as it was.

export type DuelFactory = (castle: number, quick: boolean, onProgress?: (p01: number) => void) => Promise<GameMode>
let duelFactory: DuelFactory | null = null
export const registerDuelFactory = (f: DuelFactory): void => { duelFactory = f }

/** A round of two players. `fresh`: the score starts at nothing. */
export const startDuel = async (castle: number, starts: Side, fresh: boolean): Promise<void> => {
  if (!duelFactory || flow.loading) return
  flow.loading = true
  flow.loadProgress = 0
  flow.loadingCastle = castle
  flow.modal = flow.before = ''
  try {
    await afterPaint()
    app.setWanted(false)
    const mode = await duelFactory(castle, !fresh, (p) => { flow.loadProgress = p })
    if (profile.castle >= FIRST_BREAK_CASTLE && canShowInterstitial()) {
      markInterstitialShown()
      playtest.breakBefore(castle)
      await showMidgameAd()
    }
    await waitForAdGate()
    if (fresh) duel.wins = [0, 0]
    Object.assign(duel, { castle, starts })
    flow.results = null
    setMusicTrack(songOf(castle))
    startGameMusic()
    app.setMode(mode)
    playtest.duelStart(castle)
  } catch (e) {
    // (The chunk or a figure did not come: what was there is still there.)
    console.error('[duel] no round', e)
    flow.modal = 'duel'
  } finally {
    app.setWanted(true)
    flow.loading = false
  }
}

/** A round is won: the score. */
export const duelDecided = async (): Promise<void> => {
  await waitForAdGate()
  flow.before = ''
  flow.modal = 'duel'
  triggerHappytime()
}

/** Back to the castle the player has got to. */
export const leaveDuel = async (): Promise<void> => { flow.before = ''; await startBattle() }

/** The moment a battle takes the screen (`boot.ts` wires it to the mode). */
export const battleBegun = (castle: number): void => {
  lastCastle = castle
  startedAt = Date.now()
  playtest.battleStart(castle)
  loadStings()
}
let startedAt = 0

/** The banner over the ruins is up: its fanfare. */
export const battleDecided = (won: boolean): void => { playJingle(won ? 'victory' : 'defeat') }

/** A battle is over: pay, save, and show what it brought. */
export const finishBattle = async (r: BattleResult): Promise<void> => {
  const coins = payFor(r, profile.upgrades)
  const s = profile.stats
  profile.coins += coins
  profile.battles++
  s.fame += fameFor(r)
  s.stars += r.stars
  s.volleys += r.volleys
  s.felled += r.felled
  s.shotDown += r.shotDown
  s.rally = Math.max(s.rally, r.rally ?? 0)
  const seconds = Math.min(3600, Math.round((Date.now() - startedAt) / 1000))
  s.playSeconds += seconds
  if (r.won) { profile.castle = Math.max(profile.castle, r.castle + 1); s.lostHere = 0 } else { s.lost++; s.lostHere++ }
  if (r.hatched) dragonHatches()
  if (r.meter !== undefined) profile.dragon.meter = r.meter
  // (There is something in every castle's rubble that he likes.)
  if (r.won && profile.dragon.step) profile.dragon.meals = Math.min(MEALS_KEPT, profile.dragon.meals + 1)
  saveProfile()
  // A battle's end is a checkpoint: pushed to the cloud (paced to the portals' write limits).
  void flushSaveNow()
  playtest.battleEnd(r, seconds)
  // No ad of our own here (it plays when the next castle has loaded), but one
  // another placement started may still be up: the results never open under it.
  await waitForAdGate()
  flow.results = { ...r, coins, next: profile.castle }
  flow.modal = 'results'
  if (r.won) triggerHappytime()
  if (import.meta.env.VITE_APP_GAMESNACKS === 'true') {
    if (r.won) gameSnacksLevelComplete(r.castle)
    else gameSnacksGameOver()
  }
  // A save a dev cheat touched posts no score anywhere.
  if (isCheatedSave()) return
  // The leaderboards AFTER the results are up and never awaited: a decoration
  // on a game that works without them. Fame grows on a defeat too.
  void reportRun(lifetimeFame(), profile.castle, { force: true })
  void reportPortalBest(lifetimeFame())
  if (import.meta.env.VITE_APP_GAMESNACKS === 'true') gameSnacksScore(lifetimeFame())
}

/** The rewarded offer on the results: the battle's coins `mul` times over in all. */
export const multiplyCoins = (mul: number): void => {
  const r = flow.results
  if (!r) return
  profile.coins += r.coins * (mul - 1)
  r.coins *= mul
  saveProfile()
}

/** Longest a screen waits for an ad that another placement left up. */
const AD_GATE_WAIT_MS = 8000
const waitForAdGate = async (): Promise<void> => {
  const t0 = Date.now()
  while (isAdShowing.value && Date.now() - t0 < AD_GATE_WAIT_MS) await new Promise((r) => setTimeout(r, 100))
}

/** The player's progress is saved every 30 s (each push to a portal is paced too). */
export const AUTOSAVE_MS = 30_000
let autosaveTimer: ReturnType<typeof setInterval> | null = null
export const startAutosave = (): void => {
  if (autosaveTimer || import.meta.env.VITEST) return
  autosaveTimer = setInterval(() => {
    if (isPageHidden() || flow.loading || flow.screen !== 'battle') return
    saveProfile()
    void flushSaveNow()
  }, AUTOSAVE_MS)
}
startAutosave()
