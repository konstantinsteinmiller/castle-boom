import type { World } from './world'
import { CELL, WALL_H, cellCenter, type Room } from '../world/levelGen'
import { groundAt, isSolidAt } from '../world/nav'
import { behindCurve } from '../world/roundRoom'
import { wallTopAt } from './combat'
import type { RoomCrane } from './roomCrane'

/**
 * ─── How the Crimson leaves (owner, 2026-12-27) ─────────────────────────────
 *
 * He used to fly off in a straight slant, 16 m out while he rose 15: through
 * the wall of any room, and halfway up it in the tutorial's round hall. Now he
 * goes the way a body with two thrusters on its back would: a leap that clears
 * the wall's top before it reaches the wall, onto its rim, where he looks back
 * once; then off it on the far side, gone behind the wall before he is taken
 * away. This is where on the rim, and the leap's arc.
 */

/** A spot on a wall's top, `d` m from where he leaps; `n` points out of the room. */
export interface Rim { x: number; y: number; z: number; nx: number; nz: number; d: number }

/** He stands this far in from the wall's edge (m): his toes at it. */
export const RIM_IN = 0.3
/** His body, before the wall: over its top by the time he is this near its face (m). */
export const BODY = 0.6
/** How high over the rim the leap goes (m). */
const OVER = 1.2
/** How far out he still is about the rim's height, off it (m). */
const OFF_REACH = 3.6
const MAX_D = 24
const DIRS = 48

/** The leap: up to `OVER` over the rim and down onto it. */
export interface RimLeap { up: number; g: number; v: number; dur: number; pow: number }

/** `h`: how much higher the rim is; `d`: how far away. */
export const rimLeap = (h: number, d: number): RimLeap => {
  const rise = Math.max(1.6, h + OVER)
  const up = 0.5 + 0.036 * rise
  const g = (2 * rise) / (up * up)
  const dur = up + Math.sqrt((2 * (rise - h)) / g)
  // When his feet are over the rim: by then he may be at the wall, no sooner
  const clear = up - Math.sqrt((2 * Math.max(0, rise - h - 0.15)) / g)
  const pow = Math.max(1, Math.log(Math.max(0.02, 1 - (RIM_IN + BODY) / d)) / Math.log(clear / dur))
  return { up, g, v: g * up, dur, pow }
}

/** Where he is at `t`: how much of the way (0..1), how high over his start. */
export const leapAt = (l: RimLeap, t: number, out: { u: number; h: number }): void => {
  out.u = Math.pow(Math.min(1, t / l.dur), l.pow)
  out.h = l.v * t - (l.g * t * t) / 2
}

const _a = { u: 0, h: 0 }

/** The room's own wall top (m). */
const topOf = (w: World, r: Room): number => w.map.terrain?.wallTop[r.id] ?? WALL_H

/**
 * The best spot on the room's walls to leap to from (x, y, z): nothing in the
 * arc's way, no doorway, no crane's rail or bridge there, no higher wall right
 * behind; a few metres off, and in Flux's view as he looks at him. Null: none.
 */
export const rimSpot = (w: World, r: Room, x: number, y: number, z: number, cranes: readonly RoomCrane[] = []): Rim | null => {
  const { nav, map } = w
  const top = topOf(w, r)
  if (!Number.isFinite(top) || top < y + 0.5) return null
  const own = (px: number, pz: number): boolean => {
    const i = Math.floor(px / CELL)
    const j = Math.floor(pz / CELL)
    return i >= 0 && j >= 0 && i < map.w && j < map.h && map.room[j * map.w + i] === r.id && !behindCurve(map, px, pz)
  }
  const p = w.player
  const fx = x - p.x
  const fz = z - p.z
  const fl = Math.hypot(fx, fz) || 1
  let best: Rim | null = null
  let bc = Infinity
  for (let k = 0; k < DIRS; k++) {
    const a = (k / DIRS) * Math.PI * 2
    const nx = Math.sin(a)
    const nz = Math.cos(a)
    let d = 0
    while (d < MAX_D && !isSolidAt(nav, x + nx * d, z + nz * d) && own(x + nx * d, z + nz * d)) d += 0.1
    // (The first point in the wall, or out of the room: a doorway or a gap)
    const wx = x + nx * d
    const wz = z + nz * d
    if (d >= MAX_D || d < BODY + 0.5 || !isSolidAt(nav, wx, wz) || own(wx, wz)) continue
    const at: Rim = { x: wx + nx * RIM_IN, y: top, z: wz + nz * RIM_IN, nx, nz, d: d + RIM_IN }
    if (own(at.x, at.z) || !isSolidAt(nav, at.x, at.z)) continue
    // Its corner: a wall that runs along the way is no rim to land on
    if (own(at.x + nz * 0.5, at.z - nx * 0.5) || own(at.x - nz * 0.5, at.z + nx * 0.5)) continue
    if (map.doors.some(q => Math.hypot(cellCenter(q.i) - at.x, cellCenter(q.j) - at.z) < CELL * 1.2)) continue
    const l = rimLeap(top - y, at.d)
    const feet = (share: number): number => {
      // (When he is that far along: `leapAt`'s u, turned round)
      leapAt(l, Math.pow(share, 1 / l.pow) * l.dur, _a)
      return y + _a.h
    }
    if (cranes.some(c => c.spot.room === r.id && c.inWay(x, z, at.x, at.z, at.x + nx * OFF_REACH, at.z + nz * OFF_REACH, feet))) continue
    // Nothing stands higher under the arc
    let free = true
    for (let t = 0; t < l.dur && free; t += 0.05) {
      leapAt(l, t, _a)
      const s = _a.u * at.d
      if (s > d - BODY) break
      if (groundAt(map, x + nx * s, z + nz * s) > y + _a.h + 0.05) free = false
    }
    if (!free) continue
    let c = Math.abs(at.d - 5.5) * 0.45
    // Beyond him as Flux sees him, and far enough off to see him up there
    c += (1 - (nx * fx + nz * fz) / fl) * 4
    c += Math.max(0, 7 - Math.hypot(at.x - p.x, at.z - p.z)) * 1.2
    // Behind it nothing higher he would drop into in plain view
    for (const f of [1.5, 3, 4.5]) {
      if (wallTopAt(nav, Math.floor((wx + nx * f) / CELL), Math.floor((wz + nz * f) / CELL)) > top + 0.2) c += 2
    }
    if (c < bc) { bc = c; best = at }
  }
  return best
}
