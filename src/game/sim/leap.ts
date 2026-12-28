import type { Enemy, World } from './world'
import { groundAt, moveCircle } from '../world/nav'

/**
 * ─── A machine's leap between floors (#237, #238) ───────────────────────────
 *
 * The Steel Hound and the two Masters of the Twin hall jump up onto a platform
 * after Flux and down again. While a machine is in the air its `floor` stays
 * the one it left and `y` carries the whole arc, so whatever draws it or
 * tests a hit adds the two as always; it lands with its `floor` the new one
 * and `y` at 0. Cut short up there (a parry, a full charge) it falls to what is
 * under it (`dropFoe`).
 */
export interface Leap {
  x0: number; z0: number; y0: number
  x1: number; z1: number; y1: number
  t: number; dur: number
  /** How far the arc rises over the straight line between the two (m). */
  h: number
}

/** The height of its feet in the world. */
export const feetY = (e: Enemy): number => (e.floor ?? 0) + e.y

/** Its floor is now `y`; where it stands in the world does not change. */
export const refloor = (e: Enemy, y: number): void => {
  const d = y - (e.floor ?? 0)
  e.floor = y
  e.y -= d
  e.py -= d
}

/** An arc that clears an edge `rise` m up: more over the line the higher it goes. */
export const leapRise = (y0: number, y1: number, dist: number): number => 0.9 + Math.abs(y1 - y0) * 0.62 + dist * 0.05

export const startLeap = (e: Enemy, x1: number, z1: number, y1: number, dur: number, h?: number): void => {
  const y0 = feetY(e)
  e.leap = { x0: e.x, z0: e.z, y0, x1, z1, y1, t: 0, dur, h: h ?? leapRise(y0, y1, Math.hypot(x1 - e.x, z1 - e.z)) }
}

/** One tick of it; true when it lands. */
export const stepLeap = (e: Enemy, dt: number): boolean => {
  const l = e.leap
  if (!l) return true
  l.t = Math.min(l.dur, l.t + dt)
  const u = l.t / l.dur
  e.x = l.x0 + (l.x1 - l.x0) * u
  e.z = l.z0 + (l.z1 - l.z0) * u
  e.y = l.y0 + (l.y1 - l.y0) * u + 4 * l.h * u * (1 - u) - (e.floor ?? 0)
  if (u < 1) return false
  landFoe(e, l.y1)
  return true
}

export const landFoe = (e: Enemy, y: number): void => {
  e.leap = undefined
  refloor(e, y)
  e.y = 0
  e.safeX = e.x
  e.safeZ = e.z
}

/** How fast it drops out of a leap cut short (m/s). */
const DROP = 11

/** Stunned (or dead) in the air: down to whatever is under it. True while it still falls. */
export const dropFoe = (w: World, e: Enemy, dt: number): boolean => {
  if (!e.leap) return false
  const g = groundAt(w.map, e.x, e.z)
  const y = Math.max(feetY(e) - DROP * dt, g)
  e.y = y - (e.floor ?? 0)
  if (y > g + 1e-3) return true
  landFoe(e, g)
  return false
}

const _o: [number, number] = [0, 0]

/** Over a rim test: the share of its radius that must stand on its own floor's height. */
const RIM = 0.8

/** (x, z) is on the floor it stands on, all of its body: no raised block in it, its middle over no drop. */
export const levelFor = (w: World, e: Enemy, x: number, z: number): boolean => {
  const f = e.floor ?? 0
  const near = (px: number, pz: number): number => groundAt(w.map, px, pz)
  if (Math.abs(near(x, z) - f) > 0.5) return false
  const r = e.def.radius * RIM
  return near(x + r, z) <= f + 0.5 && near(x - r, z) <= f + 0.5 && near(x, z + r) <= f + 0.5 && near(x, z - r) <= f + 0.5
}

/**
 * A walk on a floor with platforms on it: against the walls like any
 * machine's, but no step into a platform's side or off its edge (it leaps up
 * and down, it never falls). Slides along what stops it. The share it made.
 */
export const walkLevel = (w: World, e: Enemy, dx: number, dz: number): number => {
  const want = Math.hypot(dx, dz)
  if (want < 1e-6) return 1
  const x0 = e.x
  const z0 = e.z
  for (const [mx, mz] of [[dx, dz], [dx, 0], [0, dz]] as const) {
    if (!mx && !mz) continue
    moveCircle(w.nav, x0, z0, mx, mz, e.def.radius, _o)
    if (!levelFor(w, e, _o[0], _o[1])) continue
    e.x = _o[0]
    e.z = _o[1]
    return Math.hypot(e.x - x0, e.z - z0) / want
  }
  // Standing where it does not fit (shoved half over an edge): let it off again
  if (!levelFor(w, e, x0, z0)) {
    moveCircle(w.nav, x0, z0, dx, dz, e.def.radius, _o)
    if (groundAt(w.map, _o[0], _o[1]) <= (e.floor ?? 0) + 0.5) {
      e.x = _o[0]
      e.z = _o[1]
    }
  }
  return 0
}

/** How far a straight run from (x, z) goes on its own floor before a platform's side or an edge (m). */
export const levelRun = (w: World, e: Enemy, ax: number, az: number, len: number): number => {
  for (let d = 0.4; d <= len; d += 0.4) if (!levelFor(w, e, e.x + ax * d, e.z + az * d)) return Math.max(0, d - 0.4)
  return len
}

/** Something of the terrain stands in the straight line between two points (feet heights `ya`, `yb`, taken 0.9 m over them). */
export const terrainBetween = (w: Pick<World, 'map'>, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
  if (!w.map.terrain) return false
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5))
  for (let k = 1; k < n; k++) {
    const u = k / n
    if (groundAt(w.map, ax + (bx - ax) * u, az + (bz - az) * u) > ay + (by - ay) * u + 0.9) return true
  }
  return false
}

/** Dragged by the Crimson's lasso: this much a second (m). */
const TUG = 3.4
export const stepTug = (w: World, e: Enemy, dt: number): void => {
  const t = e.tug
  if (!t) return
  t.t -= dt
  if (t.t <= 0 || e.state === 'dead') { e.tug = null; return }
  if (!e.leap) walkLevel(w, e, t.x * TUG * dt, t.z * TUG * dt)
}

/** Where a machine of radius `r` lands to have Flux at (px, pz) right before its jaws, coming from (x, z):
 *  short of him, on his own floor. */
export const landBefore = (w: World, e: Enemy, px: number, pz: number, gap: number): { x: number; z: number; y: number } => {
  const y = groundAt(w.map, px, pz)
  const d = Math.hypot(e.x - px, e.z - pz) || 1
  const ax = (e.x - px) / d
  const az = (e.z - pz) / d
  const probe = { ...e, floor: y } as Enemy
  // Straight before him; else round him; else right onto his spot (he is pushed off it)
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2, Math.PI]) {
    const c = Math.cos(turn)
    const s = Math.sin(turn)
    const x = px + (ax * c - az * s) * gap
    const z = pz + (ax * s + az * c) * gap
    moveCircle(w.nav, x, z, 0, 0, e.def.radius, _o)
    if (Math.hypot(_o[0] - x, _o[1] - z) < 0.3 && levelFor(w, probe, _o[0], _o[1])) return { x: _o[0], z: _o[1], y }
  }
  moveCircle(w.nav, px, pz, 0, 0, e.def.radius, _o)
  return { x: _o[0], z: _o[1], y: groundAt(w.map, _o[0], _o[1]) }
}
