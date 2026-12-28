import { Group, type Mesh, type MeshBasicMaterial } from 'three'
import { BOSSES } from '../data/bosses'
import { DARK_BACK, HoloMaterial, holoFrontOnly, setHoloTime } from '../fx/holoMaterial'
import { NEON_PINK, NEON_VIOLET } from '../fx/neonWave'
import { newBossAnim, stepBossAnim } from '../models/bossAnim'
import type { BossId } from '../models/bosses'
import type { Rig } from '../models/kit'
import { moveCircle } from '../world/nav'
import { chill } from './constants'
import { createBoss, syncBossVisual } from './bosses'
import { keepOffPlayer, stepMotion } from './enemies'
import type { Enemy, World } from './world'

/**
 * ─── The Neon Master's shadow copies ─────────────────────────────────────────
 *
 * He turns the arena's lights down for SHADOW_S and splits: two of him run at
 * Flux and cut at him from both sides, while he himself stands off in the
 * dark and winds up (`sim/bosses.ts` 'shadowCopies'). The copies are light:
 * they are no enemies, nothing hits them and their blades go through Flux
 * without a scratch. They move on his own skeleton and motion layer. What
 * tells them apart: scan lines and a glowing rim round a dark body, where he
 * is solid.
 */

/** How long the lights are down and the copies fight (s), how far down. */
export const SHADOW_S = 5
export const SHADOW_DARK = 0.78
/** The lights go and come back over this long (s). */
const DIM_S = 0.35
/** How fast a copy runs (m/s), and from where it cuts (m). */
const RUN = 8.5
const CUT_FROM = 2.3
/** A cut: its wind-up, the cut, the breather (s). */
const WIND = 0.34
const CUT = 0.36
const REST = 0.3
/** Formed out of him, and gone again, over this long (s). */
const FORM_S = 0.25

interface Copy { e: Enemy; mat: HoloMaterial; back: MeshBasicMaterial; side: number; color: string; n: number; cut: boolean }

export class ShadowCopies {
  readonly root = new Group()
  private readonly copies: Copy[]
  /** s since they split (−1: none). */
  private t = -1
  private of: Enemy | null = null

  /** `rig`: his model, where it is not the game's own (the boss lab). */
  constructor(id: BossId, rigOf?: () => Rig) {
    this.root.visible = false
    this.copies = [[-1, NEON_PINK], [1, NEON_VIOLET]].map(([side, color]) => {
      const e = createBoss(id, 1, 0, 0, 0, rigOf?.())
      const mat = new HoloMaterial(color as string, 1)
      const { rig } = e
      rig.root.traverse((o) => {
        const m = o as Mesh
        if (m.isMesh) m.material = mat
      })
      if (rig.outline) rig.outline.visible = false
      // The dark body behind the light (his own, so the two never fade together)
      const back = DARK_BACK.clone()
      holoFrontOnly(rig.mesh, true).material = back
      e.offstage = false
      e.awake = true
      e.mo.boss = newBossAnim(e.id)
      this.root.add(e.root)
      return { e, mat, back, side: side as number, color: color as string, n: 0, cut: false }
    })
  }

  /** Out of `e` where he stands. */
  split(e: Enemy): void {
    this.t = 0
    this.of = e
    this.root.visible = true
    for (const c of this.copies) {
      Object.assign(c.e, { x: e.x, z: e.z, px: e.x, pz: e.z, y: 0, py: 0, yaw: e.yaw, state: 'engage', attack: '', st: 0, step: 0, flash: 0 })
      c.n = 0
      c.cut = false
    }
  }

  get active(): boolean {
    return this.t >= 0
  }

  /** How dark the arena is for them (0..1). */
  get dark(): number {
    if (this.t < 0) return 0
    return SHADOW_DARK * Math.max(0, Math.min(1, this.t / DIM_S, (SHADOW_S - this.t) / DIM_S))
  }

  /** Where they stand (tests, the lab). */
  get at(): Array<{ x: number; z: number; state: string }> {
    return this.copies.map(c => ({ x: c.e.x, z: c.e.z, state: c.e.state }))
  }

  update(w: World, dt: number): void {
    if (this.t < 0) return
    this.t += dt
    // Beaten in the dark: the lights come up, his copies go with him
    if (this.of?.state === 'dead') this.t = Math.max(this.t, SHADOW_S - DIM_S)
    if (this.t >= SHADOW_S) {
      this.t = -1
      this.of = null
      this.root.visible = false
      return
    }
    for (const c of this.copies) this.step(w, c, dt)
  }

  private step(w: World, c: Copy, dt: number): void {
    const { e } = c
    const p = w.player
    e.px = e.x
    e.pz = e.z
    e.py = e.y
    e.st += dt
    e.anim += dt
    e.mo.pyaw = e.yaw
    const to = Math.atan2(p.x - e.x, p.z - e.z)
    const d = Math.hypot(p.x - e.x, p.z - e.z)
    const turn = Math.atan2(Math.sin(to - e.yaw), Math.cos(to - e.yaw))
    e.yaw += Math.max(-9 * dt, Math.min(9 * dt, turn))
    const go = (dx: number, dz: number, v: number): void => {
      const l = Math.hypot(dx, dz)
      if (l < 0.05) return
      const s = Math.min(l, v * dt * chill(e))
      moveCircle(w.nav, e.x, e.z, (dx / l) * s, (dz / l) * s, e.def.radius, _to)
      e.x = _to[0]
      e.z = _to[1]
    }
    const set = (state: Enemy['state']): void => {
      e.state = state
      e.st = 0
      e.step = 0
    }
    const y = (e.floor ?? 0) + 1.15
    if (e.state === 'engage') {
      // Each to its own side of what Flux sees, so both are in his view
      const a = p.yaw + Math.PI + c.side * 0.55
      go(p.x + Math.sin(a) * CUT_FROM * 0.95 - e.x, p.z + Math.cos(a) * CUT_FROM * 0.95 - e.z, RUN)
      if (d < CUT_FROM + 0.25 && e.st > (c.n ? REST : 0.3)) {
        e.attack = 'dashSlash'
        e.teleDur = WIND * (c.n === 0 && c.side > 0 ? 1.7 : 1)
        set('tele')
      }
    } else if (e.state === 'tele') {
      if (e.st >= e.teleDur) set('act')
    } else if (e.state === 'act') {
      if (e.step === 0) {
        // Through him: light has no weight
        go(p.x - e.x, p.z - e.z, 6)
        if (e.st >= 0.07) {
          e.step = 1
          c.n++
          const s = c.n % 2 ? 1 : -1
          w.neon?.slash(e.x, y, e.z, e.yaw, s, c.color)
          w.fx.sparks(e.x + Math.sin(e.yaw) * 1.4, y, e.z + Math.cos(e.yaw) * 1.4, c.color, 5, 3, 0.14)
          w.sfx('dash', e.x, e.z)
        }
      } else if (e.st > CUT) set('engage')
    }
    keepOffPlayer(w, e)
    stepMotion(e, dt)
    const def = BOSSES[e.bossId!]
    stepBossAnim(e.mo.boss!, e, e.mo, def.fly, e.rig.height * def.scale * 0.85, p.x, p.z, dt)
  }

  /** Once a frame: `alpha` into the tick, `time` the holograms' clock. */
  sync(alpha: number, time: number): void {
    if (this.t < 0) return
    setHoloTime(time)
    const k = Math.max(0, Math.min(1, this.t / FORM_S, (SHADOW_S - this.t) / FORM_S))
    for (const c of this.copies) {
      syncBossVisual(c.e, alpha)
      // A flicker now and then, as of a bad projector
      const bad = Math.sin(time * 23 + c.side * 2) * Math.sin(time * 7.3 + c.side) > 0.86 ? 0.45 : 1
      c.mat.alpha = 1.15 * k * bad
      c.back.opacity = 0.88 * k
    }
  }
}
const _to: [number, number] = [0, 0]
