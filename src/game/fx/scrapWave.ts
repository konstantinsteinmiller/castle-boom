import { BoxGeometry, BufferGeometry, CylinderGeometry, Group, Mesh, type IUniform } from 'three'
import { sceneQuality } from '../engine/quality'
import { Bursts, INK, at, debrisMaterial, dustRoll, flights, noise, pieces, solid, vert, type Chunk } from './debris'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'

/**
 * ─── The Scrapyard Master's scrap (what he has for an element) ───────────────
 *
 * Splintered crate boards, bent plates, cogs, nuts and lengths of pipe. His
 * ring attacks throw them up out of the floor where the ring hits, a low roll
 * of dust along its front (`GroundWave`); in his whirlwind they fly round him
 * (`whirl`); and what he breaks, lands on or throws bursts into them
 * (`burst`). Every piece tumbles in the vertex shader: one geometry each,
 * nothing uploaded per frame, solid and inked like the rest of the game.
 */

/** How far a wave can run (m). */
export const SCRAP_REACH = 13
/** How far round him the whirlwind's scrap flies (m): inside where it hits. */
export const WHIRL_OUT = 2.3
/** Bursts at once. */
const BURSTS = 8
export { BURST_S } from './debris'
const WHIRL_S = 0.25

const WOOD = ['#c68a3e', '#a8712f', '#d9a45a'] as const
const TRIM = '#5f4630'
const METAL = ['#aab3c6', '#7d879c', '#a5603a'] as const
const BRASS = '#d9a53a'


/** A piece about 1 m long, round its own middle: 0 a board, 1 a crate's corner, 2 a plate, 3 a cog, 4 a nut, 5 a pipe. */
export const scrapPiece = (kind: number, rnd: () => number): Chunk => {
  const pick = (a: readonly string[]): string => a[Math.floor(rnd() * a.length)]!
  if (kind === 0) {
    // A board, one end splintered
    const g = new BoxGeometry(0.26, 1, 0.09)
    const p = g.attributes.position!
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) - (p.getX(i) > 0 ? 0.32 : 0))
    return [[g, pick(WOOD)]]
  }
  // The corner of a crate: a board and the post it is nailed to
  if (kind === 1) {
    return [
      [at(new BoxGeometry(0.7, 0.34, 0.08), 0.28, 0.1, 0.06, 0, 0, 0.08), pick(WOOD)],
      [at(new BoxGeometry(0.14, 0.86, 0.16), -0.06, 0, -0.04), TRIM]
    ]
  }
  if (kind === 2) {
    // A plate, bent across
    const g = new BoxGeometry(0.7, 0.8, 0.05, 1, 2, 1)
    const p = g.attributes.position!
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i)) < 0.01) p.setZ(i, p.getZ(i) + 0.2)
    return [[g.toNonIndexed(), pick(METAL)]]
  }
  if (kind === 3) {
    // A cog: every other pair of its rim's points stands out
    const g = new CylinderGeometry(0.42, 0.42, 0.16, 16)
    const p = g.attributes.position!
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i))
      if (r < 0.1) continue
      const k = Math.round((Math.atan2(p.getX(i), p.getZ(i)) / (Math.PI * 2)) * 16 + 16) % 4
      if (k < 2) p.setXYZ(i, p.getX(i) * 0.74, p.getY(i), p.getZ(i) * 0.74)
    }
    return [[g.toNonIndexed(), rnd() < 0.5 ? BRASS : METAL[0]]]
  }
  if (kind === 4) return [[new CylinderGeometry(0.3, 0.3, 0.24, 6), pick(METAL)]]
  return [[new CylinderGeometry(0.1, 0.1, 0.95, 5), pick(METAL)]]
}
/** How often each kind comes: wood before all, it is his crates that break. */
const MIX = [0, 1, 2, 0, 3, 1, 0, 4, 2, 5, 0, 1] as const
const scrap = (k: number, rnd: () => number): Chunk => scrapPiece(MIX[k % MIX.length]!, rnd)

/** Pieces a square metre on a device that is not weak. (0.85 with rounder ones
 *  was 25,000 triangles a wave, up to three at once: owner, 2026-12-26) */
export const FEET = 0.55
/** Where the wave's pieces lie, `per` a square metre: no gap to stand in. */
export const scrapFeet = (per: number): Array<{ x: number; z: number; d: number }> => {
  const n = Math.round(Math.PI * SCRAP_REACH * SCRAP_REACH * per)
  return Array.from({ length: n }, (_, k) => {
    const d = SCRAP_REACH * Math.sqrt((k + 0.5) / n)
    const a = k * 2.39996
    return { x: Math.sin(a) * d, z: Math.cos(a) * d, d }
  })
}

// ─── Shaders ─────────────────────────────────────────────────────────────────

const WAVE_VERT = vert(/* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake;
// aFoot: where it lies (x, z), how far out, a random
void place(out vec3 c, out float size, out float turn) {
  float age = (uFront - aFoot.z) / uWake;
  bool on = age > 0.0 && age < 1.0 && aFoot.z <= uReach && uFront >= 0.0;
  vec2 way = aFoot.xy / max(0.1, aFoot.z);
  // Up fast as the front passes, over, and down behind it
  float t = pow(clamp(age, 0.0, 1.0), 0.62);
  c = vec3(aFoot.x + way.x * age * 1.1, 0.12 + (0.75 + 1.05 * aFoot.w) * 4.0 * t * (1.0 - t), aFoot.y + way.y * age * 1.1);
  size = on ? smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.86, 1.0, age)) : 0.0;
  turn = aFoot.w * 40.0 + aSpin.w * age * 9.0;
}`)
const WHIRL_VERT = vert(/* glsl */`
uniform float uTime;
uniform float uGrow;
// aFoot: where round him, how far out (0..1), how high, a random
void place(out vec3 c, out float size, out float turn) {
  float a = aFoot.x + uTime * (7.5 + 3.0 * aFoot.w);
  float r = (0.35 + 0.65 * uGrow) * aFoot.y * ${WHIRL_OUT.toFixed(1)};
  c = vec3(sin(a) * r, aFoot.z * uGrow + 0.12 * sin(uTime * 6.0 + aFoot.w * 30.0) + 0.15, cos(a) * r);
  size = uGrow;
  turn = aFoot.w * 40.0 + aSpin.w * uTime * 8.0;
}`)
export class ScrapWave extends GroundWave {
  private readonly ring: { root: Group; time: IUniform<number>; grow: IUniform<number>; seen: number }
  private readonly bursts: Bursts

  constructor() {
    const low = sceneQuality() === 'low'
    const rnd = noise(71)
    const geo = pieces(scrapFeet(low ? 0.4 : FEET).map(f => ({ foot: [f.x, f.z, f.d, rnd()] as const, size: 0.26 + rnd() * 0.28 })), 17, scrap)
    const dust = dustRoll(low)
    const uniforms = (): Record<string, IUniform> => ({ uFront: { value: 0 }, uReach: { value: SCRAP_REACH }, uWake: { value: 1 } })
    super(geo, () => [
      debrisMaterial(WAVE_VERT, uniforms(), 0), ...(low ? [] : [debrisMaterial(WAVE_VERT, uniforms(), INK)]),
      dust.material(uniforms())
    ], SCRAP_REACH, 4.5, (g, m) => (m.name === 'dust' ? dust.mesh(m) : new Mesh(g, m)))
    // Round him: from his knees to over his head, never through his middle
    const n = low ? 14 : 30
    const time = { value: 0 }
    const grow = { value: 0 }
    const flying = pieces(Array.from({ length: n }, (_, k) => ({ foot: [k * 2.39996, 0.68 + rnd() * 0.32, 0.2 + 2.1 * ((k + 0.5) / n), rnd()] as const, size: 0.28 + rnd() * 0.24 })), 29, scrap)
    this.ring = { root: solid(flying, WHIRL_VERT, { uTime: time, uGrow: grow }, low), time, grow, seen: 0 }
    this.root.add(this.ring.root)
    this.bursts = new Bursts(pieces(flights(low ? 8 : 15, rnd), 41, scrap), low, this.root, BURSTS)
  }

  /** Scrap flies round (x, z): said every tick while he whirls. */
  whirl(x: number, z: number): void {
    this.ring.seen = 0.05
    this.ring.root.position.set(x, 0, z)
    this.ring.root.visible = true
  }

  /** How much of it is up (0..1). */
  get whirling(): number {
    return this.ring.grow.value
  }

  /** Something breaks at (x, y, z), over a floor at `floor`: boards and iron fly. */
  burst(x: number, y: number, z: number, size = 1, floor = 0): void {
    this.bursts.burst(x, y, z, size, floor)
  }

  /** Bursts lying about now. */
  get bursting(): number {
    return this.bursts.active
  }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    super.update(dt, fx)
    const r = this.ring
    if (r.root.visible) {
      r.seen -= dt
      r.time.value += dt
      r.grow.value = Math.min(1, Math.max(0, r.grow.value + (r.seen > 0 ? dt : -dt) / WHIRL_S))
      if (r.grow.value <= 0) r.root.visible = false
    }
    this.bursts.update(dt)
  }

  /** Dust off the front. */
  protected crest(x: number, z: number, r: number, speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 1 : 2); k++) {
      const a = Math.random() * Math.PI * 2
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.3, z: z + Math.cos(a) * r, vx: Math.sin(a) * speed * 0.3, vy: 0.8 + Math.random(), vz: Math.cos(a) * speed * 0.3,
        color: Math.random() < 0.5 ? '#8a6a48' : '#6b5238', size: 0.5, sizeEnd: 0.9, life: 0.45
      })
    }
  }
}
