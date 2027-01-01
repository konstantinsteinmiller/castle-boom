// A whole battle without a picture: the real mode, its real walls, shots and
// cast, driven by hand. The renderer and the painted textures are stand-ins.
import { readFileSync } from 'node:fs'
import { Vector3, type Camera } from 'three'
import { vi } from 'vitest'
import { readFigure } from '@/game/battle/rig'
import type { BattleMode, Figures } from '@/game/battle/mode'
import { returns } from '@/game/battle/rally'
import { rips } from '@/game/battle/harpoon'
import { gags } from '@/game/battle/gags'
import { modes } from '@/game/battle/carriage'
import { cheers } from '@/game/battle/cheerOn'
import { dragon, type DragonSave } from '@/game/data/dragon'
import { hud, type BattleResult } from '@/game/battle/hud'
import type { Cell, Structure } from '@/game/battle/structure'
import type { CastlePlan } from '@/game/data/castles'
import { noLevels, type Levels } from '@/game/data/upgrades'

// (Whatever this machine's `.env` says: the tests of these turn them on themselves.)
returns.on = false
rips.on = false
gags.on = false
modes.on = false
dragon.on = false
cheers.on = false

/** Call in `vi.mock('@/game/engine/renderer', …)`. */
export const fakeRenderer = () => ({
  getRenderer: () => ({ info: { reset() {} }, clear() {}, render() {}, shadowMap: {}, capabilities: { getMaxAnisotropy: () => 1, maxTextureSize: 4096 }, initTexture() {} }),
  hasRenderer: () => true, resizeRenderer: () => {}, fovForAspect: () => 50, pixelRatioFor: () => 1
})
/** A canvas that takes every stroke and shows nothing (jsdom has none). */
export const fakeCanvas = (): void => {
  const ctx: unknown = new Proxy({}, { get: (_t, k) => k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'measureText' ? () => ({ width: 10 }) : () => ctx, set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as never)
}
const load = (n: string) => { const b = readFileSync(`src/assets/models/cast-${n}.glb`); return readFigure(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) }
let figures: Figures | null = null

export const begin = async (plan: CastlePlan, levels: Levels = noLevels(), tier: 'weak' | 'strong' = 'weak', beast: Pick<DragonSave, 'step' | 'ate' | 'meter'> | null = null): Promise<{ m: BattleMode; ended: BattleResult[] }> => {
  const { BattleMode: Mode } = await import('@/game/battle/mode')
  figures ??= { gunner: load('gunner'), cannoneer: load('cannoneer'), mage: load('mage'), king: load('king') }
  const m = new Mode(plan, levels, { tier, calm: true, quick: true, dragon: beast })
  const ended: BattleResult[] = []
  m.onResult = (r) => { ended.push(r) }
  await m.build(figures, () => undefined, () => {})
  m.resize(1280, 720)
  m.enter()
  return { m, ended }
}

/** The two worlds of a duel, built and not yet begun (`duel/mode.ts` leads them). */
export const duelWorlds = async (castle: number): Promise<[BattleMode, BattleMode]> => {
  const { BattleMode: Mode } = await import('@/game/battle/mode')
  const { DUEL_LEVELS, SIDE_COLORS, duelPlan } = await import('@/game/duel/plan')
  figures ??= { gunner: load('gunner'), cannoneer: load('cannoneer'), mage: load('mage'), king: load('king') }
  const at = async (side: 0 | 1): Promise<BattleMode> => {
    const m = new Mode(duelPlan(castle, side ? 0 : 1), DUEL_LEVELS, { tier: 'weak', calm: true, quick: true, versus: SIDE_COLORS[side]! })
    await m.build(figures!, () => undefined, () => {})
    m.resize(1280, 720)
    return m
  }
  return [await at(0), await at(1)]
}

/** Runs it to its end. `aim` puts the reticle; `guard01`: how often an enemy shot is shot down. */
export const playThrough = (m: BattleMode, ended: BattleResult[], o: { aim?: (m: BattleMode) => void; guard01?: number; each?: () => void; seconds?: number } = {}): number => {
  let t = 0, looked = 0
  while (!ended.length && t < (o.seconds ?? 600)) {
    // (Aims as a person does: once the camera has come to rest behind the gun.)
    if (hud.phase === 'aim') { o.aim?.(m); if ((looked += 1 / 30) > 1.1) m.fire() } else looked = 0
    if (hud.phase === 'enemy' && hud.incoming && hud.guard > 0 && Math.random() < (o.guard01 ?? 0) * 0.05) m.fire()
    m.render(0, 1 / 30)
    o.each?.()
    t += 1 / 30
  }
  return t
}

/** A player who aims at what still stands: at those who shoot or low at what carries most, `off` units beside it at worst. */
export const aimLikeAPlayer = (off: number, rng: () => number) => {
  // One spot a turn, held in the reticle while the camera still moves
  let of: BattleMode | null = null, turn = -1, spot: Vector3 | null = null
  return (m: BattleMode): void => {
    if (of !== m || turn !== hud.volleys || !spot) { of = m; turn = hud.volleys; spot = pickSpot(m, off, rng) }
    if (!spot) return
    const { camera } = m as unknown as { camera: Camera }
    camera.updateMatrixWorld()
    const p = spot.clone().project(camera)
    m.setAim(p.x, p.y)
  }
}
const pickSpot = (m: BattleMode, off: number, rng: () => number): Vector3 | null => {
  const inner = m as unknown as { castle: Structure; shooters: { cell: Cell; out: boolean }[] }
  const s = inner.castle
  const stand = s.cells.filter(c => c.state === 'stands')
  // What can be seen: nothing stands in front of it
  const seen = stand.filter(c => !stand.some(o => o.i === c.i && o.k === c.k && o.j < c.j))
  const heavy = seen.filter(c => c.k < 5).sort((a, b) => s.loadOn(b) - s.loadOn(a)).slice(0, 6)
  // Every other turn at the ones who shoot
  const armed = inner.shooters.filter(o => !o.out && o.cell.state === 'stands').map(o => o.cell)
  const list = armed.length && rng() < 0.5 ? armed : heavy.length ? heavy : seen
  const c = list[Math.floor(rng() * list.length)]
  return c ? new Vector3(s.cx(c) + (rng() - 0.5) * 2 * off, s.cy(c) + (rng() - 0.5) * 2 * off, s.cz(c) + 2) : null
}
