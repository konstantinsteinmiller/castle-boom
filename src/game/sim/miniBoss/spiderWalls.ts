import { Matrix4, Quaternion, Vector3 } from 'three'
import type { MapData, Room } from '../../world/levelGen'
import { roomBox, segDist } from './kit'

/**
 * ─── The Arc Spider's ways up its hall ───────────────────────────────────────
 *
 * Where it can walk but Flux cannot: up the walls and along the ceiling
 * (`world/spiderHall.ts`). All of it is the way of its body's MIDDLE, which stays
 * `OFF` m from whatever it stands on: a box in the room's box. Heights are over
 * the room's floor. In a room without a ceiling (the flat labyrinths) it keeps to
 * the walls, as high as they are.
 */

/** Its middle over its feet (m): its `aimY`. */
export const OFF = 1.1
/** The ceiling's ribs and rails hang this far down (m). */
const RIBS = 0.35
/** How high it gets where there is no ceiling (m). */
const LOW_TOP = 2.9
/** A corner is cut this far either side of it (m). */
const CUT = 1
const STEP = 0.2

/** What it stands on: a wall by its side of the room (0: north, 1: east, 2: south, 3: west). */
export type Side = 'floor' | 'roof' | 0 | 1 | 2 | 3
type V = readonly [number, number, number]

const UP: Record<Side, V> = {
  floor: [0, 1, 0], roof: [0, -1, 0], 0: [0, 0, 1], 1: [-1, 0, 0], 2: [0, 0, -1], 3: [1, 0, 0]
}

export interface Hall {
  /** The box its middle keeps to (x0, z0, x1, z1), and its highest (m). */
  box: [number, number, number, number]
  top: number
  roof: boolean
}

export interface Spot { x: number; y: number; z: number; on: Side }

export const hallOf = (room: Room, floor: number, roofY: number): Hall => {
  const roof = Number.isFinite(roofY)
  return { box: roomBox(room, OFF), top: roof ? roofY - floor - OFF - RIBS : LOW_TOP, roof }
}

const onWall = (h: Hall, side: 0 | 1 | 2 | 3, x: number, z: number, y: number): Spot => {
  const [x0, z0, x1, z1] = h.box
  const [cx, cz] = [Math.min(x1, Math.max(x0, x)), Math.min(z1, Math.max(z0, z))]
  return { x: side === 1 ? x1 : side === 3 ? x0 : cx, z: side === 0 ? z0 : side === 2 ? z1 : cz, y, on: side }
}

const WALLS = [0, 1, 2, 3] as const

/** The wall it goes up from (x, z): near, away from Flux, and no pillar on the way there. */
export const wallFrom = (h: Hall, map: Pick<MapData, 'pillars'>, x: number, z: number, px: number, pz: number): Spot => {
  let best = onWall(h, 0, x, z, OFF)
  let least = Infinity
  for (const k of WALLS) {
    const s = onWall(h, k, x, z, OFF)
    let cost = Math.hypot(s.x - x, s.z - z)
    if (map.pillars.some(p => !p.gone && segDist(p.x, p.z, x, z, s.x, s.z) < p.r + 1.4)) cost += 20
    if (segDist(px, pz, x, z, s.x, s.z) < 2.2) cost += 6
    if (cost < least) { least = cost; best = s }
  }
  return best
}

/**
 * Where it rests next: away from Flux but not over his head, so he can look up at
 * it, off the place it left, and over no pillar. The `nth` time: ceiling and walls in turn,
 * lower and lower on these.
 */
const HEIGHTS = [8.6, 7, 5.6, 4.6]
export const restSpot = (h: Hall, map: Pick<MapData, 'pillars'>, from: Spot, px: number, pz: number, nth: number): Spot => {
  const [x0, z0, x1, z1] = h.box
  const up = h.roof && nth % 2 === 0
  let best = from
  let least = Infinity
  for (let k = 0; k < 28; k++) {
    const [x, z] = [x0 + 0.9 + Math.random() * (x1 - x0 - 1.8), z0 + 0.9 + Math.random() * (z1 - z0 - 1.8)]
    const y = h.roof ? Math.min(h.top - 1.5, HEIGHTS[Math.min(HEIGHTS.length - 1, nth >> 1)]! + (Math.random() - 0.5)) : h.top - Math.random() * 0.6
    const s: Spot = up ? { x, y: h.top, z, on: 'roof' } : onWall(h, WALLS[k & 3]!, x, z, y)
    const d = Math.hypot(s.x - px, s.z - pz)
    let cost = Math.abs(d - 9.5)
    if (d < 6.5) cost += 8
    if (Math.hypot(s.x - from.x, s.y - from.y, s.z - from.z) < 5) cost += 6
    if (map.pillars.some(p => !p.gone && Math.hypot(p.x - s.x, p.z - s.z) < p.r + 1.8)) cost += up ? 25 : 3
    if (cost < least) { least = cost; best = s }
  }
  return best
}

/** A way over the surfaces: a point each STEP m (x, y, z and which way is up there). */
export interface Way { p: number[]; n: number; at: number }

/** Lay the way from `from` to `to`: over the floor to a wall, up it, along the
 *  ceiling (or, without one, round the walls) and down again. */
export const layWay = (h: Hall, map: Pick<MapData, 'pillars'>, from: Spot, to: Spot, px: number, pz: number): Way => {
  const pts: Array<{ x: number; y: number; z: number }> = [from]
  const ups: V[] = []
  const go = (x: number, y: number, z: number, on: Side): void => {
    const a = pts[pts.length - 1]!
    if (Math.hypot(x - a.x, y - a.y, z - a.z) < 0.05) return
    pts.push({ x, y, z })
    ups.push(UP[on])
  }
  let on = from.on
  let [x, z] = [from.x, from.z]
  if (on === 'floor') {
    const foot = wallFrom(h, map, x, z, px, pz)
    go(foot.x, OFF, foot.z, 'floor')
    on = foot.on
    x = foot.x
    z = foot.z
  }
  const goal = to.on === 'floor' ? { ...wallFrom(h, map, to.x, to.z, px, pz), y: OFF } : to
  if (on !== goal.on) {
    if (h.roof) {
      if (on !== 'roof') go(x, h.top, z, on)
      go(goal.x, h.top, goal.z, 'roof')
    } else {
      // Round the walls, the short way
      const [x0, z0, x1, z1] = h.box
      const corners = [[x1, z0], [x1, z1], [x0, z1], [x0, z0]] as const
      const y = Math.max(from.y, h.top - 0.6)
      go(x, y, z, on)
      let k = on as number
      const fwd = ((goal.on as number) - k + 4) % 4 <= 2
      while (k !== goal.on) {
        const [cx, cz] = corners[fwd ? k : (k + 3) % 4]!
        go(cx, y, cz, k as Side)
        k = (k + (fwd ? 1 : 3)) % 4
      }
      go(goal.x, y, goal.z, goal.on)
    }
  }
  go(goal.x, goal.y, goal.z, goal.on)
  if (to.on === 'floor') go(to.x, OFF, to.z, 'floor')
  return sample(pts, ups)
}

const sample = (pts: Array<{ x: number; y: number; z: number }>, ups: V[]): Way => {
  const p: number[] = []
  const add = (x: number, y: number, z: number, n: V): void => { p.push(x, y, z, ...n) }
  const legs = ups.map((n, i) => {
    const [a, b] = [pts[i]!, pts[i + 1]!]
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    return { a, n, len, d: [(b.x - a.x) / len, (b.y - a.y) / len, (b.z - a.z) / len] as V }
  })
  let from = 0
  legs.forEach((l, i) => {
    const next = legs[i + 1]
    const cut = next ? Math.min(CUT, l.len / 2, next.len / 2) : 0
    for (let s = from; s < l.len - cut; s += STEP) add(l.a.x + l.d[0] * s, l.a.y + l.d[1] * s, l.a.z + l.d[2] * s, l.n)
    from = cut
    if (!next) {
      const b = pts[pts.length - 1]!
      add(b.x, b.y, b.z, l.n)
      return
    }
    // Round the corner, turning with it
    const b = pts[i + 1]!
    const k = Math.max(2, Math.round((cut * 1.6) / STEP))
    for (let q = 0; q < k; q++) {
      const t = q / k
      const [u, v] = [(1 - t) * (1 - t) * cut, t * t * cut]
      const n: V = [l.n[0] * (1 - t) + next.n[0] * t, l.n[1] * (1 - t) + next.n[1] * t, l.n[2] * (1 - t) + next.n[2] * t]
      const m = Math.hypot(...n) || 1
      add(b.x - l.d[0] * u + next.d[0] * v, b.y - l.d[1] * u + next.d[1] * v, b.z - l.d[2] * u + next.d[2] * v, [n[0] / m, n[1] / m, n[2] / m])
    }
  })
  return { p, n: p.length / 6, at: 0 }
}

/** Where it is on its way (m, up, the way it goes); it has gone `s` m further. */
export const stepWay = (w: Way, s: number, at: Vector3, up: Vector3, fwd: Vector3): boolean => {
  if (w.n < 2) return true
  while (s > 0 && w.at < w.n - 1) {
    const k = Math.floor(w.at)
    const [i, j] = [k * 6, (k + 1) * 6]
    const len = Math.hypot(w.p[j]! - w.p[i]!, w.p[j + 1]! - w.p[i + 1]!, w.p[j + 2]! - w.p[i + 2]!)
    const left = (1 - (w.at - k)) * len
    if (s < left) { w.at += s / len; s = 0 } else { s -= left; w.at = k + 1 }
  }
  const k = Math.min(w.n - 2, Math.floor(w.at))
  const f = w.at - k
  const [i, j] = [k * 6, (k + 1) * 6]
  const lerp = (o: number): number => w.p[i + o]! + (w.p[j + o]! - w.p[i + o]!) * f
  at.set(lerp(0), lerp(1), lerp(2))
  up.set(lerp(3), lerp(4), lerp(5)).normalize()
  fwd.set(w.p[j]! - w.p[i]!, w.p[j + 1]! - w.p[i + 1]!, w.p[j + 2]! - w.p[i + 2]!).normalize()
  return w.at >= w.n - 1
}

const _x = new Vector3()
const _z = new Vector3()
const _m = new Matrix4()
/** How it stands with its feet to −`up`, its head along `fwd`. */
export const standing = (out: Quaternion, up: Vector3, fwd: Vector3): Quaternion => {
  _z.copy(fwd).addScaledVector(up, -fwd.dot(up))
  if (_z.lengthSq() < 1e-6) return out
  _z.normalize()
  _x.crossVectors(up, _z)
  return out.setFromRotationMatrix(_m.makeBasis(_x, up, _z))
}

export const upOf = (on: Side, out: Vector3): Vector3 => out.set(...UP[on])
