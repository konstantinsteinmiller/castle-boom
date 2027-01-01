import type { InstancedMesh, Material, Mesh, Object3D } from 'three'
import { PCFShadowMap } from 'three'
import { app, type GameMode } from './engine/app'
import { getRenderer } from './engine/renderer'
import { deviceTier, noteBuilt, shadowsOn } from './engine/sceneTier'
import { afterPaint, createBuildSlicer, yieldToBrowser, type Slice } from './engine/slicer'
import { installSynth, loadSfxOverrides } from './audio/synth'
import { BattleMode, type Figures } from './battle/mode'
import { hud } from './battle/hud'
import { loadGag } from './battle/gags'
import { readFigure } from './battle/rig'
import { castlePlan } from './data/castles'
import { dragon } from './data/dragon'
import { battleBegun, battleDecided, createBootBattle, duelDecided, finishBattle, flow, registerBattleFactory, registerDuelFactory } from './flow'
import { loadDuel, preloadUiChunks } from './lazy'
import { installPlaytestLog } from './playtestLog'
import { dragonDay, dragonStep, initProfile, profile, saveProfile } from './state/profile'
import { isGamePaused } from '@/use/useGamePause'
import useUser from '@/use/useUser'
import { exposeAnalytics } from '@/use/useAnalytics'
import { isLocalhost } from '@/utils/isLocalhost'
import gunnerUrl from '@/assets/models/cast-gunner.glb?url'
import cannoneerUrl from '@/assets/models/cast-cannoneer.glb?url'
import mageUrl from '@/assets/models/cast-mage.glb?url'
import kingUrl from '@/assets/models/cast-king.glb?url'
import leanGunner from '@/assets/models/lean/cast-gunner.glb?url'
import leanCannoneer from '@/assets/models/lean/cast-cannoneer.glb?url'
import leanMage from '@/assets/models/lean/cast-mage.glb?url'
import leanKing from '@/assets/models/lean/cast-king.glb?url'

/**
 * ─── Boot priming ────────────────────────────────────────────────────────────
 *
 * Called by the LOADER (`useAssets.preloadAssets`) while the splash is up:
 * loads the progress, creates the renderer, builds the castle the player has
 * got to and compiles its shaders. When the splash clears, the first frame is
 * ready to draw. There is no menu.
 *
 * Three rules, each one a measured failure before it was a rule:
 * - The loader PAINTS FIRST: nothing heavy starts before the splash has been on
 *   screen for a frame.
 * - The build is time-sliced, so the bar keeps moving.
 * - The scene NEVER builds its own copy: `GameScene` waits on `adoptBootMode`.
 */

// ─── The cast ────────────────────────────────────────────────────────────────

const cast: { full: Promise<Figures> | null; lean: Promise<Figures> | null } = { full: null, lean: null }
const URLS = { full: [gunnerUrl, cannoneerUrl, mageUrl, kingUrl], lean: [leanGunner, leanCannoneer, leanMage, leanKing] }
const fetchFigure = async (url: string): Promise<ArrayBuffer> => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return r.arrayBuffer()
}
/** The four sculpts (weak devices: thinned ones, a fifth of the size), fetched once; a failed fetch is asked for again next time. */
const loadCast = (kind: 'full' | 'lean'): Promise<Figures> => (cast[kind] ??= (async () => {
  const [gunner, cannoneer, mage, king] = await Promise.all(URLS[kind].map(u => fetchFigure(u).catch(() => fetchFigure(u))))
  return { gunner: readFigure(gunner!), cannoneer: readFigure(cannoneer!), mage: readFigure(mage!), king: readFigure(king!) }
})().catch((e) => { cast[kind] = null; throw e }))

// ─── Shaders ─────────────────────────────────────────────────────────────────

/**
 * One picture with everything in it, the hidden and the not yet used too, while
 * the loader still covers the canvas: meshes, textures and shadow shaders reach
 * the GPU here and not at the first shot.
 */
const drawOnce = (mode: GameMode): void => {
  const back: (() => void)[] = []
  mode.scene.traverse((o) => {
    const m = o as InstancedMesh
    const { visible, frustumCulled, count } = m
    if (visible && !frustumCulled && count !== 0) return
    back.push(() => { m.visible = visible; m.frustumCulled = frustumCulled; if (m.isInstancedMesh) m.count = count })
    m.visible = true
    m.frustumCulled = false
    if (m.isInstancedMesh && count === 0) m.count = 1
  })
  try { getRenderer().render(mode.scene, mode.camera) } finally { for (const b of back) b() }
}

/**
 * Compile a scene's shader programs off the critical frame. `compileAsync`
 * derives EVERY material's parameters in one synchronous task, so programs are
 * created one material at a time (sliced; the GPU still compiles them in
 * parallel) and their readiness is polled.
 */
const precompile = async (mode: GameMode, slice: Slice, onProgress: (p01: number) => void): Promise<void> => {
  try {
    const renderer = getRenderer()
    const seen = new Set<string>()
    const reps: Object3D[] = []
    mode.scene.traverse((o) => {
      const mat = (o as Mesh).material as Material | Material[] | undefined
      if (!mat) return
      // (Instanced and plain draws of one material are two programs.)
      const key = (Array.isArray(mat) ? mat : [mat]).map(m => m.uuid).join() + ((o as { isInstancedMesh?: boolean }).isInstancedMesh ? 'i' : (o as { isSkinnedMesh?: boolean }).isSkinnedMesh ? 's' : '')
      if (seen.has(key)) return
      seen.add(key)
      reps.push(o)
    })
    const pending = new Set<Material>()
    // `compile` walks only what is visible: a thing hidden until its moment
    // would compile on its first draw, mid-play. Shown for the call, then put back.
    const hidden: Object3D[] = []
    for (let i = 0; i < reps.length; i++) {
      hidden.length = 0
      for (let o: Object3D | null = reps[i]!; o; o = o.parent) if (!o.visible) { hidden.push(o); o.visible = true }
      try {
        for (const m of renderer.compile(reps[i]!, mode.camera, mode.scene)) pending.add(m)
      } finally {
        for (const o of hidden) o.visible = false
      }
      onProgress((i + 1) / reps.length * 0.6)
      await slice()
    }
    const started = performance.now()
    await new Promise<void>((resolve) => {
      const check = () => {
        for (const m of pending) {
          const prog = (renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram
          if (!prog || prog.isReady()) pending.delete(m)
        }
        // Capped: a driver that never reports completion must not hold the boot.
        if (pending.size === 0 || performance.now() - started > 8000) resolve()
        else setTimeout(check, 16)
      }
      check()
    })
    // A program's FIRST USE reads its log and uniforms back from the GPU, a
    // blocking round trip: paid here, one a slice, not on the first live frame.
    const progs = renderer.info.programs as unknown as Array<{ getUniforms(): unknown }> | null
    for (const p of progs ?? []) { p.getUniforms(); await slice() }
    drawOnce(mode)
    onProgress(1)
  } catch (e) {
    console.warn('[boot] shader precompile failed (will compile on first draw)', e)
  }
}

// ─── Battles ─────────────────────────────────────────────────────────────────

const calmMotion = (): boolean => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

registerBattleFactory(async (castle, quick, onProgress) => {
  const tier = deviceTier(), weak = tier === 'weak'
  if (!quick) loadGag(castle)
  const figures = await loadCast(weak ? 'lean' : 'full')
  onProgress?.(0.1)
  const slice = createBuildSlicer(12)
  // (A new day since the last battle: he has grown.)
  dragonDay()
  const { step, seen, told } = profile.dragon, grown = dragon.on && step > Math.max(seen, told)
  const mine = dragon.on ? { step: dragonStep(), ate: { ...profile.dragon.ate }, meter: profile.dragon.meter, grown } : null
  const mode = new BattleMode(castlePlan(castle, profile.stats.lostHere, useUser().userDifficulty.value, weak), profile.upgrades, { tier, calm: calmMotion(), quick, dragon: mine })
  mode.onEnd = battleDecided
  mode.onResult = (r) => { void finishBattle(r) }
  mode.onEnter = () => { if (grown) { profile.dragon.told = step; saveProfile() } hud.rallyBest = profile.stats.rally; noteBuilt(tier); battleBegun(castle) }
  await mode.build(figures, slice, (p) => onProgress?.(0.1 + p * 0.55))
  mode.resize(app.width, app.height)
  const r = getRenderer()
  r.shadowMap.type = PCFShadowMap
  r.shadowMap.enabled = shadowsOn(tier)
  await precompile(mode, slice, (p) => onProgress?.(0.65 + p * 0.33))
  onProgress?.(1)
  return mode
})

/** Two players: two worlds, each from behind one's gun. */
registerDuelFactory(async (castle, quick, onProgress) => {
  const tier = deviceTier()
  const [{ DuelMode, DUEL_LEVELS, SIDE_COLORS, duelPlan, redCoat }, figures] = await Promise.all([loadDuel(), loadCast(tier === 'weak' ? 'lean' : 'full')])
  onProgress?.(0.08)
  // Each has the other's crew on the walls over there
  const at = (side: 0 | 1): BattleMode => new BattleMode(duelPlan(castle, side ? 0 : 1), DUEL_LEVELS, { tier, calm: calmMotion(), quick, versus: SIDE_COLORS[side]! })
  const worlds: [BattleMode, BattleMode] = [at(0), at(1)]
  const slice = createBuildSlicer(12)
  const r = getRenderer()
  r.shadowMap.type = PCFShadowMap
  r.shadowMap.enabled = shadowsOn(tier)
  for (const [n, w] of worlds.entries()) {
    const p = (from: number, size: number) => (p01: number): void => onProgress?.(0.08 + (n + from + p01 * size) * 0.46)
    await w.build(n ? { ...figures, gunner: redCoat(figures.gunner) } : figures, slice, p(0, 0.65))
    w.resize(app.width, app.height)
    await precompile(w, slice, p(0.65, 0.35))
  }
  const mode = new DuelMode(worlds)
  mode.live = () => !flow.modal && !flow.loading && !isGamePaused.value
  mode.onEnd = battleDecided
  mode.onRound = () => { void duelDecided() }
  return mode
})

/** The live battle, if there is one (with two players: the one on the screen). */
export const currentBattle = (): BattleMode | null =>
  app.mode instanceof BattleMode ? app.mode : (app.mode as { battle?: BattleMode } | null)?.battle ?? null

let prepared: GameMode | null = null
let primed: Promise<void> | null = null

export const primeGame = (onProgress: (p01: number) => void): Promise<void> => {
  if (primed) return primed
  primed = (async () => {
    void loadCast(deviceTier() === 'weak' ? 'lean' : 'full').catch(() => { /* the build asks again */ })
    await afterPaint()
    // Milestones as User Timing marks (`scripts/boot-timeline.mjs` reads them).
    performance.mark('boot:prime-start')
    initProfile()
    installSynth()
    installPlaytestLog(() => flow.modal || flow.screen, () => profile.castle)
    if (isLocalhost()) exposeAnalytics()
    onProgress(0.03)
    await yieldToBrowser()
    getRenderer()
    onProgress(0.08)
    performance.mark('boot:build-start')
    const mode = await createBootBattle((p) => onProgress(0.08 + p * 0.92))
    performance.mark('boot:built')
    prepared = mode
    performance.mark('boot:primed')
    prefetchUi()
    loadSfxOverrides()
  })()
  return primed
}

/** The modals' chunk, when the browser is idle. */
const prefetchUi = (): void => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
  const go = () => { void preloadUiChunks() }
  if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 4000 })
  else setTimeout(go, 1500)
}

/** Longest the scene waits on priming before building its own battle. */
const ADOPT_CAP_MS = 20000

/**
 * The first battle for `GameScene`: the loader's, once priming has finished
 * (starting it if nothing has). Capped, so a prime that hangs ends in a direct
 * build rather than a black screen for good.
 */
export const adoptBootMode = async (): Promise<GameMode> => {
  const p = primed ?? primeGame(() => {})
  await Promise.race([
    p.catch((e) => console.error('[boot] priming failed', e)),
    new Promise((resolve) => setTimeout(resolve, ADOPT_CAP_MS))
  ])
  const m = prepared
  prepared = null
  performance.mark(m ? 'boot:adopted' : 'boot:fallback-build')
  if (m) return m
  initProfile()
  return createBootBattle()
}
