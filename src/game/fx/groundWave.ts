import { Group, Mesh, type BufferGeometry, type Object3D, type ShaderMaterial } from 'three'
import { sceneQuality } from '../engine/quality'
import { FIRE } from './fireGlow'
import type { Particles } from './particles'

/**
 * ─── A Master's element running outwards over the floor ──────────────────────
 *
 * The part the frost wave (`frostWave.ts`), the fire wave (`fireWave.ts`),
 * the volt wave (`voltWave.ts`), the wind (`wind.ts`), the magnet's field
 * (`magnetWave.ts`), the tide (`tideWave.ts`), the scrap (`scrapWave.ts`),
 * the neon (`neonWave.ts`), the rotor wash (`rotorWave.ts`), the broken
 * ground (`drillWave.ts`) and Dr. Vex's core (`vexWave.ts`) share: a ring that runs out from its caster at a constant speed, drawn
 * exactly where it hits. Everything that stands in it is ONE geometry that
 * never changes; the front's radius is a uniform and the vertex shader raises
 * what it passes. Nothing is uploaded per frame or drawn between two casts, and
 * a few can run at once (a ring attack sends two).
 */
interface Slot { root: Group; mats: ShaderMaterial[]; r: number; max: number; speed: number; wake: number; n: number }

/** How many run at once; one more takes the oldest. */
const SLOTS = 3
/** …and how long whatever stands in it lasts at least (s). */
const WAKE_S = FIRE.life

export abstract class GroundWave {
  /** Add to the scene while the level is built (its shaders compile with it). */
  readonly root = new Group()
  protected readonly low = sceneQuality() === 'low'
  private readonly slots: Slot[] = []
  private casts = 0

  /** `wake`: metres behind the front at which all has gone again (a fast one
   *  leaves more behind it, or it would be gone before it is seen). */
  constructor(geo: BufferGeometry, mats: () => ShaderMaterial[], private readonly far: number, private readonly wake: number, draw?: (geo: BufferGeometry, m: ShaderMaterial) => Object3D) {
    for (let k = 0; k < SLOTS; k++) {
      const s: Slot = { root: new Group(), mats: mats(), r: -1, max: 0, speed: 0, wake, n: 0 }
      for (const m of s.mats) {
        const mesh = draw?.(geo, m) ?? new Mesh(geo, m)
        // (The shader moves it all: its box says nothing.)
        mesh.frustumCulled = false
        s.root.add(mesh)
      }
      s.root.visible = false
      this.root.add(s.root)
      this.slots.push(s)
    }
  }

  /** What the front throws up as it runs. */
  protected abstract crest(x: number, z: number, r: number, speed: number, fx: Pick<Particles, 'emit'>): void

  /** From (x, z), out to `reach` metres at `speed` m/s, on the floor at `y`. */
  cast(x: number, z: number, reach: number, speed = 20, y = 0): void {
    const s = this.slots.find(q => q.r < 0) ?? this.slots.reduce((a, b) => (a.n < b.n ? a : b))
    s.root.position.set(x, y, z)
    s.r = 0
    s.max = Math.min(this.far, reach)
    s.speed = speed
    s.wake = Math.max(this.wake, speed * WAKE_S)
    s.n = ++this.casts
    s.root.visible = true
    for (const m of s.mats) {
      m.uniforms.uFront!.value = 0
      m.uniforms.uReach!.value = s.max
      if (m.uniforms.uWake) m.uniforms.uWake.value = s.wake
    }
  }

  /** Every wave gone, at once. */
  halt(): void {
    for (const s of this.slots) {
      s.r = -1
      s.root.visible = false
    }
  }

  /** How far out the latest front is now (m); below zero: no wave. */
  get front(): number {
    return this.slots.reduce((a, b) => (a.n > b.n ? a : b)).r
  }

  update(dt: number, fx: Pick<Particles, 'emit'>): void {
    for (const s of this.slots) {
      if (s.r < 0) continue
      s.r += s.speed * dt
      if (s.r > s.max + s.wake) {
        s.r = -1
        s.root.visible = false
        continue
      }
      for (const m of s.mats) {
        m.uniforms.uFront!.value = s.r
      }
      if (s.r <= s.max) this.crest(s.root.position.x, s.root.position.z, s.r, s.speed, fx)
    }
  }
}

/** The wave `e`'s outward attacks are made of: one it has of its own (a mini-boss's), or its Master's: ice, fire, lightning, wind, a magnet's field, water, a scrapyard's scrap, tubes of neon, a rotor's wash, broken ground, Dr. Vex's core (his volt ring is lightning), or none of its own. */
export const elementWave = (w: { frost?: GroundWave | null; fire?: GroundWave | null; volt?: GroundWave | null; wind?: GroundWave | null; magnet?: GroundWave | null; tide?: GroundWave | null; scrap?: GroundWave | null; neon?: GroundWave | null; rotor?: GroundWave | null; drill?: GroundWave | null; vexWave?: GroundWave | null }, e: { bossId?: string | null; attack?: string; wave?: GroundWave | null }): GroundWave | null =>
  e.wave ?? (e.bossId === 'frostMaster' ? w.frost : e.bossId === 'blazeMaster' ? w.fire : e.bossId === 'voltMaster' ? w.volt : e.bossId === 'galeMaster' ? w.wind : e.bossId === 'magnetMaster' ? w.magnet : e.bossId === 'tideMaster' ? w.tide : e.bossId === 'scrapper' ? w.scrap : e.bossId === 'neonMaster' ? w.neon : e.bossId === 'rotorMaster' ? w.rotor : e.bossId === 'drillMaster' ? w.drill : e.bossId === 'vexMk1' ? (e.attack === 'voltRing' ? w.volt : w.vexWave) : null) ?? null
