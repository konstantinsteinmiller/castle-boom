import { CELL, type Room } from '../world/levelGen'
import { findPath, groundAt, hasLineOfSight, isSolidAt, moveCircle } from '../world/nav'
import { PLAYER_R, chill } from './constants'
import { levelFor, refloor, terrainBetween, walkLevel } from './leap'
import type { Enemy, World } from './world'

/**
 * ─── A Core Master on a floor that is not level (#256) ──────────────────────
 *
 * The Gale Master's arena has docks standing on it. He walks on his own level
 * (`leap.ts` `walkLevel`), sees Flux up there, and comes up or down in one
 * leap: onto a spot he fits on (`landAt`), along an arc nothing stands in
 * (`clearArc`). With a pillar or a dock in the way of that arc, or between
 * the two of them, no leap starts: he walks round it to where it is open
 * (`roundabout`). In every arena alike, so nobody sits out a fight behind a
 * pillar.
 */

/** A dock is this much over the arena's lowest floor, at least (m). */
const RAISED = 0.9
/** Flux this far over or under him stands on another level (m). */
export const APART = 0.9
/** What a cover pillar stands over its floor (m), and how much of its body must pass it. */
const PILLAR_H = 3.2
const BODY = 0.75
/** Air between him and Flux where a leap lands (m). */
const BESIDE = 0.15

const unevenQ = new WeakMap<Room, boolean>()

/** `room` has floors of more than one height a body can stand on. */
export const unevenRoom = (w: World, room: Room | null | undefined): boolean => {
  const t = w.map.terrain
  if (!t || !room) return false
  let v = unevenQ.get(room)
  if (v === undefined) {
    let lo = Infinity
    let hi = -Infinity
    for (let j = room.z0; j < room.z0 + room.h; j++) {
      for (let i = room.x0; i < room.x0 + room.w; i++) {
        const k = j * w.map.w + i
        if (w.map.room[k] !== room.id || t.pit[k]) continue
        lo = Math.min(lo, t.floor[k]!)
        hi = Math.max(hi, t.floor[k]!)
      }
    }
    unevenQ.set(room, v = hi - lo > RAISED)
  }
  return v
}

/** …the one he fights in. */
export const uneven = (w: World, e: Enemy): boolean => !!w.map.terrain && unevenRoom(w, w.map.rooms[e.room])

/** Flux stands on another level than he does. */
export const apart = (w: World, e: Enemy): boolean => uneven(w, e) && Math.abs((w.player.y ?? 0) - (e.floor ?? 0)) > APART

const _p: [number, number] = [0, 0]

/** `e` fits on (x, z), on the floor there: not in a wall or a pillar, not over an edge, not on a stair. Its height, or null. */
const fits = (w: World, e: Enemy, x: number, z: number): number | null => {
  const map = w.map
  const k = Math.floor(z / CELL) * map.w + Math.floor(x / CELL)
  if (isSolidAt(w.nav, x, z) || map.terrain?.ramp[k]) return null
  moveCircle(w.nav, x, z, 0, 0, e.def.radius, _p)
  if (Math.hypot(_p[0] - x, _p[1] - z) > 0.05) return null
  if (!map.terrain) return 0
  const y = groundAt(map, x, z)
  return levelFor(w, { ...e, floor: y } as Enemy, x, z) ? y : null
}

/** (x, z) on floor `y` is where Flux stands: their bodies would push him off again (a dock is one cell wide). */
const onHim = (w: World, e: Enemy, x: number, z: number, y: number): boolean =>
  Math.abs((w.player.y ?? 0) - y) < APART && Math.hypot(w.player.x - x, w.player.z - z) < e.def.radius + PLAYER_R + BESIDE

/** Where a leap at (x, z) comes down: there, or as near it as he fits, beside Flux and not on him. */
export const landAt = (w: World, e: Enemy, x: number, z: number): { x: number; z: number; y: number } => {
  const back = Math.atan2(e.x - x, e.z - z)
  const want = w.map.terrain ? groundAt(w.map, x, z) : 0
  let other: { x: number; z: number; y: number } | null = null
  for (const r of [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8]) {
    for (let n = 0; n < (r ? 10 : 1); n++) {
      const a = back + Math.ceil(n / 2) * 0.628 * (n % 2 ? 1 : -1)
      const [lx, lz] = [x + Math.sin(a) * r, z + Math.cos(a) * r]
      const y = fits(w, e, lx, lz)
      if (y === null || onHim(w, e, lx, lz, y)) continue
      // (On Flux's own level if there is room for him)
      if (Math.abs(y - want) < APART) return { x: lx, z: lz, y }
      other ??= { x: lx, z: lz, y }
    }
  }
  return other ?? { x: e.x, z: e.z, y: e.floor ?? 0 }
}

/**
 * Nothing stands in the arc from (x0, y0, z0) to (x1, y1, z1), `rise(k)` m
 * over the straight line `k` of the way along: no wall, no pillar, no dock.
 */
export const clearArc = (w: World, r: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, rise: (k: number) => number): boolean => {
  const far = Math.hypot(x1 - x0, z1 - z0)
  const n = Math.max(1, Math.ceil(far / 0.4))
  const terrain = !!w.map.terrain
  const [sx, sz] = far > 0.1 ? [(z1 - z0) / far * r * BODY, -(x1 - x0) / far * r * BODY] : [0, 0]
  for (let s = 1; s < n; s++) {
    const k = s / n
    const x = x0 + (x1 - x0) * k
    const z = z0 + (z1 - z0) * k
    const y = y0 + (y1 - y0) * k + rise(k)
    if (isSolidAt(w.nav, x, z)) return false
    for (const p of w.map.pillars) {
      if (p.gone || Math.hypot(p.x - x, p.z - z) > p.r + r * BODY) continue
      if (y < (terrain ? groundAt(w.map, p.x, p.z) : 0) + PILLAR_H) return false
    }
    // (His own body's width; the last step is the landing's, checked by itself)
    if (terrain && (1 - k) * far > r) for (const o of [-1, 0, 1]) if (groundAt(w.map, x + sx * o, z + sz * o) > y + 0.15) return false
  }
  return true
}

/** Flux is in his sight: no wall, pillar or dock between his eyes and Flux's chest. */
export const seesFlux = (w: { nav: World['nav']; map: World['map']; player: { x: number; z: number; y?: number } }, x: number, y: number, z: number): boolean => {
  const p = w.player
  if (!hasLineOfSight(w.nav, x, z, p.x, p.z)) return false
  return !terrainBetween(w, x, y + 1.3, z, p.x, (p.y ?? 0) + 0.3, p.z)
}

/** Off a stair or an edge he was shoved onto: down to the floor under him, or a step back onto his own. */
export const keepFooting = (w: World, e: Enemy, dt: number): void => {
  if (!uneven(w, e) || levelFor(w, e, e.x, e.z)) return
  const g = groundAt(w.map, e.x, e.z)
  const fell = g < (e.floor ?? 0) - 0.5
  // (Cut short in his leap over a dock: onto it)
  if ((g > (e.floor ?? 0) + 0.5 && (e.floor ?? 0) + e.y > g - 0.4)) {
    refloor(e, g)
    return
  }
  // (Flux pushed him over the edge: a step back while he can, else down)
  for (const r of fell ? [0.4, 0.8] : [0.4, 0.8, 1.2, 1.7]) {
    for (let n = 0; n < 12; n++) {
      const a = (n / 12) * Math.PI * 2
      const [x, z] = [e.x + Math.sin(a) * r, e.z + Math.cos(a) * r]
      if (isSolidAt(w.nav, x, z) || !levelFor(w, e, x, z) || (fell && onHim(w, e, x, z, e.floor ?? 0))) continue
      const s = Math.min(1, ((fell ? 9 : 4) * dt) / r)
      moveCircle(w.nav, e.x, e.z, (x - e.x) * s, (z - e.z) * s, e.def.radius, _p)
      e.x = _p[0]
      e.z = _p[1]
      return
    }
  }
  if (fell) refloor(e, g)
}

/** How long Flux is out of his sight, or his leap, before he sets off round (s). */
export const ROUND_AFTER = 0.5
const LOOK_AGAIN = 0.5
/** He hurries (× his walk). */
const ROUND_PACE = 1.5
interface Round { lost: number; look: number; x: number; z: number; on: boolean; path: Array<[number, number]> | null }
const roundQ = new WeakMap<Enemy, Round>()

/**
 * Flux out of his sight, or on another level with something in the arc of his
 * leap: he walks round it. `rise`: his leap's arc (null: he has none, he only
 * wants to see him). True while he is on his way (nothing else moves him).
 */
export const roundabout = (w: World, e: Enemy, room: Room | null, rise: ((k: number) => number) | null, dt: number): boolean => {
  const p = w.player
  const y = e.floor ?? 0
  const py = p.y ?? 0
  const high = apart(w, e)
  const open = (x: number, z: number): boolean => {
    if (!seesFlux(w, x, y, z)) return false
    if (!high || !rise) return true
    const to = landAt(w, e, p.x, p.z)
    return Math.abs(to.y - py) < APART && clearArc(w, e.def.radius, x, y, z, to.x, to.y, to.z, rise)
  }
  let q = roundQ.get(e)
  if (!q) roundQ.set(e, q = { lost: 0, look: 0, x: 0, z: 0, on: false, path: null })
  q.look -= dt
  if (q.look <= 0) {
    q.look = LOOK_AGAIN
    if (open(e.x, e.z)) {
      q.lost = 0
      q.on = false
    } else {
      q.lost += LOOK_AGAIN
      q.on = false
      let best = Infinity
      for (const r of [4, 6, 8, 10]) {
        for (let n = 0; n < 16; n++) {
          const a = (n / 16) * Math.PI * 2
          const x = p.x + Math.sin(a) * r
          const z = p.z + Math.cos(a) * r
          const far = Math.hypot(x - e.x, z - e.z) + Math.abs(r - 6) * 0.3
          if (far >= best || (room && (x < (room.x0 + 0.4) * CELL || x > (room.x0 + room.w - 0.4) * CELL || z < (room.z0 + 0.4) * CELL || z > (room.z0 + room.h - 0.4) * CELL))) continue
          const f = fits(w, e, x, z)
          if (f === null || Math.abs(f - y) > 0.3 || !open(x, z)) continue
          best = far
          q.x = x
          q.z = z
          q.on = true
        }
      }
      q.path = q.on && !straight(w, e, q.x, q.z) ? findPath(w.nav, e.x, e.z, q.x, q.z, 500) : null
    }
  }
  if (!q.on || q.lost < ROUND_AFTER) return false
  while (q.path?.length && Math.hypot(q.path[0]![0] - e.x, q.path[0]![1] - e.z) < 0.8) q.path.shift()
  const [gx, gz] = q.path?.[0] ?? [q.x, q.z]
  const d = Math.hypot(gx - e.x, gz - e.z)
  if (d < 0.25) return false
  const s = Math.min(e.def.speed * ROUND_PACE * chill(e) * dt, d)
  const [x0, z0] = [e.x, e.z]
  if (uneven(w, e)) walkLevel(w, e, (gx - e.x) / d * s, (gz - e.z) / d * s)
  else {
    moveCircle(w.nav, e.x, e.z, (gx - e.x) / d * s, (gz - e.z) / d * s, e.def.radius, _p)
    e.x = _p[0]
    e.z = _p[1]
  }
  // Held fast: his own walk gets him off it
  if (Math.hypot(e.x - x0, e.z - z0) < s * 0.2) q.on = false
  return q.on
}

/** He can walk straight there. */
const straight = (w: World, e: Enemy, x: number, z: number): boolean => {
  const d = Math.hypot(x - e.x, z - e.z)
  const n = Math.ceil(d / 0.6)
  for (let k = 1; k <= n; k++) {
    const [ax, az] = [e.x + (x - e.x) * k / n, e.z + (z - e.z) * k / n]
    moveCircle(w.nav, ax, az, 0, 0, e.def.radius, _p)
    if (Math.hypot(_p[0] - ax, _p[1] - az) > 0.3 || (uneven(w, e) && !levelFor(w, e, ax, az))) return false
  }
  return true
}

