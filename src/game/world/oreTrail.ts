import { CELL, Cell, WALL_H, cellCenter, crusherX, type MapData } from './levelGen'
import { groundAt } from './nav'

/**
 * #254: the Blaze Refinery's hanging trail (pure): an overhead rail from the
 * depot, where the ore comes in, over every room on the way to the Blaze
 * Master's forge. Worked out from the finished map (doors, floors, hammers), so
 * a mirrored level needs nothing of its own.
 *
 * It never breaks off (owner, 2026-12-29): it runs on over the very doors Flux
 * takes next, in plain sight along the open slot over each passage, and through
 * one closed box on top of the door itself. The box hides that the next room is
 * not drawn while its door is shut: up to the door's middle the trail is the
 * room's before it, from there on the next one's (`sim/stages/oreTrail.ts`).
 */

/** The rail's underside over the floor at a door (m); a Master's gate has a screen on top. */
export const RAIL_UP = 6.2
const RAIL_UP_BOSS = 7.45
/** A wagon's lowest point under the rail (m), and what it keeps over a floor. */
export const WAGON_DROP = 1.6
const CLEAR = 3.4
/** The hammers' beams (`sim/climb.ts`) reach this high over their walk (m). */
const HAMMER_TOP = 5.9
/** A passage's walls end this high over its floor (`climbMesh.ts`, m). */
const PASS_TOP = WALL_H + 0.8
/** Bends (m), and how fine the trail is laid (m). */
const BEND = 1.8
const STEP = 1
/** In the arena, whose walls are low, it hangs this far over their tops (m). */
const ARENA_OVER = 1.25
/** The housings: how far into the room and out of it they reach (m). */
export const HOUSE_IN = 0.5
export const HOUSE_OUT = 1.7
/** The box on a door: this long on either side of the door's middle (m), and a
 *  wagon is seen no nearer to the middle than this: whole inside it. */
export const GATE_L = 1.75
const GATE_HIDE = 0.84

export interface TrailMouth {
  x: number; y: number; z: number
  /** Into the room. */
  nx: number; nz: number
  /** One half of the box on a door, from its middle: the passage walls' tops (m;
   *  0: the half in the room behind the door, off those walls). */
  gate?: number
}

export interface TrailRoom {
  room: number
  /** The rail (m), a point each metre or less, from where it comes in. */
  pts: Array<[number, number, number]>
  len: number
  /** How far along the whole trail it starts (m). */
  s0: number
  /** Its first and last metres a wagon shows at (from `s0`). */
  from: number
  to: number
  /** Its closed housings: where it comes in, where it leaves. */
  mouths: TrailMouth[]
  /** Cross-beams it hangs from: ends on two walls (m), their tops there. */
  beams: Array<{ x0: number; z0: number; x1: number; z1: number; y: number; t0: number; t1: number }>
}

export interface OreTrail {
  rooms: TrailRoom[]
  len: number
  /** Where the wagons tip: metres along, over the forge's bed. */
  tip: number
}

type P2 = [number, number]

/** The doorway from room `a` to room `b`: the middle of a's edge and of b's
 *  (the door stands there), the way through, and the rail's height over it. */
const doorway = (map: MapData, a: number, b: number): { out: P2; into: P2; d: P2; y: number; rail: number } | null => {
  const door = map.doors.find(d => d.from === a && d.to === b && !d.shortcut)
  if (!door) return null
  const d: P2 = door.axis === 'x' ? [door.dir, 0] : [0, door.dir]
  let [i, j] = [door.i, door.j]
  const at = (p: number, q: number): number => (map.cell[q * map.w + p] === Cell.Room ? map.room[q * map.w + p]! : -1)
  while (at(i, j) !== a) {
    i -= d[0]
    j -= d[1]
    if (i < 0 || j < 0 || i >= map.w || j >= map.h) return null
  }
  const y = map.terrain!.floor[door.j * map.w + door.i]!
  return {
    out: [cellCenter(i) + d[0] * CELL / 2, cellCenter(j) + d[1] * CELL / 2],
    into: [cellCenter(door.i) + d[0] * CELL / 2, cellCenter(door.j) + d[1] * CELL / 2],
    d, y, rail: y + (door.boss ? RAIL_UP_BOSS : RAIL_UP)
  }
}

/** From `a` heading `da` to `b` heading `db`, by square corners. */
const corners = (a: P2, da: P2, b: P2, db: P2): P2[] => {
  const along = (p: P2, d: P2, m: number): P2 => [p[0] + d[0] * m, p[1] + d[1] * m]
  const off = (b[0] - a[0]) * da[1] - (b[1] - a[1]) * da[0]
  const ahead = (b[0] - a[0]) * da[0] + (b[1] - a[1]) * da[1]
  if (Math.abs(da[0] * db[0] + da[1] * db[1]) < 0.5) return [a, along(a, da, ahead), b]
  if (da[0] === db[0] && da[1] === db[1]) {
    if (Math.abs(off) < 0.1) return [a, b]
    return [a, along(a, da, ahead / 2), along(b, db, -ahead / 2), b]
  }
  // Back out of the wall it came in by
  const deep = Math.max(ahead, 0) + CELL * 1.5
  return [a, along(a, da, deep), along(b, db, ahead - deep), b]
}

/** The corners rounded, a point each STEP. */
const lay = (cs: P2[]): P2[] => {
  const out: P2[] = [cs[0]!]
  const line = (to: P2): void => {
    const from = out[out.length - 1]!
    const l = Math.hypot(to[0] - from[0], to[1] - from[1])
    const n = Math.max(1, Math.ceil(l / STEP))
    if (l > 1e-6) for (let k = 1; k <= n; k++) out.push([from[0] + (to[0] - from[0]) * k / n, from[1] + (to[1] - from[1]) * k / n])
  }
  for (let k = 1; k < cs.length - 1; k++) {
    const [p, c, q] = [cs[k - 1]!, cs[k]!, cs[k + 1]!]
    const la = Math.hypot(c[0] - p[0], c[1] - p[1])
    const lb = Math.hypot(q[0] - c[0], q[1] - c[1])
    const r = Math.min(BEND, la / 2, lb / 2)
    if (r < 0.05) continue
    const a: P2 = [c[0] - (c[0] - p[0]) / la * r, c[1] - (c[1] - p[1]) / la * r]
    const b: P2 = [c[0] + (q[0] - c[0]) / lb * r, c[1] + (q[1] - c[1]) / lb * r]
    line(a)
    for (let s = 1; s <= 5; s++) {
      const u = s / 5
      out.push([a[0] * (1 - u) ** 2 + 2 * c[0] * u * (1 - u) + b[0] * u * u, a[1] * (1 - u) ** 2 + 2 * c[1] * u * (1 - u) + b[1] * u * u])
    }
  }
  line(cs[cs.length - 1]!)
  return out
}

/** The lowest the rail may hang over (x, z). */
const need = (map: MapData, x: number, z: number): number => {
  const t = map.terrain!
  let y = -Infinity
  for (const [dx, dz] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]] as const) y = Math.max(y, groundAt(map, x + dx, z + dz))
  y += CLEAR + WAGON_DROP
  for (const c of t.crushers) if (Math.hypot(crusherX(c) - x, cellCenter(c.j) - z) < 2.6) y = Math.max(y, c.y + HAMMER_TOP + WAGON_DROP)
  return y
}

const cache = new WeakMap<MapData, OreTrail | null>()

/** The level's trail (null: it has none). */
export const oreTrail = (map: MapData): OreTrail | null => {
  let o = cache.get(map)
  if (o === undefined) cache.set(map, (o = plan(map)))
  return o
}

const plan = (map: MapData): OreTrail | null => {
  const t = map.terrain
  const ids = t?.trail
  const bed = t?.forge
  if (!t || !ids?.length || !bed) return null
  const rooms: TrailRoom[] = []
  let s0 = 0
  let last: ReturnType<typeof doorway> = null
  for (let n = 0; n < ids.length; n++) {
    const room = ids[n]!
    const next = n < ids.length - 1 ? doorway(map, room, ids[n + 1]!) : null
    if (n < ids.length - 1 && !next) return null
    const mouths: TrailMouth[] = []
    let cs: P2[]
    let y0: number
    let y1: number
    if (!last) {
      // The depot: in through the wall across from its way out
      const r = map.rooms[room]!
      const d = next!.d
      const far: P2 = [d[0] ? (d[0] < 0 ? r.x0 + r.w : r.x0) * CELL : next!.out[0], d[1] ? (d[1] < 0 ? r.z0 + r.h : r.z0) * CELL : next!.out[1]]
      cs = [far, next!.out]
      y0 = y1 = next!.rail
      mouths.push({ x: far[0], y: y0, z: far[1], nx: d[0], nz: d[1] })
    } else if (next) {
      cs = corners(last.into, last.d, next.out, next.d)
      y0 = last.rail
      y1 = next.rail
    } else {
      // The forge: straight over its bed and out behind the wall
      const [dx, dz] = [-bed.nx, -bed.nz]
      const wall = Math.abs(dx) ? (dx < 0 ? map.rooms[room]!.x0 : map.rooms[room]!.x0 + map.rooms[room]!.w) * CELL : (dz < 0 ? map.rooms[room]!.z0 : map.rooms[room]!.z0 + map.rooms[room]!.h) * CELL
      const end: P2 = [dx ? wall : bed.x, dz ? wall : bed.z]
      cs = corners(last.into, last.d, end, [dx, dz])
      y0 = last.rail
      y1 = t.wallTop[room]! + ARENA_OVER
      mouths.push({ x: end[0], y: y1, z: end[1], nx: -dx, nz: -dz })
    }
    if (last) mouths.push({ x: last.into[0], y: y0, z: last.into[1], nx: last.d[0], nz: last.d[1], gate: 0 })
    // On through the passage to the door, level
    if (next) {
      cs.push(next.into)
      mouths.push({ x: next.into[0], y: y1, z: next.into[1], nx: -next.d[0], nz: -next.d[1], gate: next.y + PASS_TOP })
    }
    const flat = lay(cs)
    const at: number[] = [0]
    for (let k = 1; k < flat.length; k++) at.push(at[k - 1]! + Math.hypot(flat[k]![0] - flat[k - 1]![0], flat[k]![1] - flat[k - 1]![1]))
    const len = at[at.length - 1]!
    const b = len - (next ? Math.hypot(next.into[0] - next.out[0], next.into[1] - next.out[1]) : 0)
    // (Level through the box on the door behind it, too)
    const k0 = last ? at.findIndex(s => s >= GATE_L) : 0
    const a = at[k0]!
    const k1 = at.length - 1 - at.slice().reverse().findIndex(s => s < b + 1e-6)
    const mid = hull(at.slice(k0, k1 + 1), flat.slice(k0, k1 + 1).map((p, k, q) => (k === 0 ? y0 : k === q.length - 1 ? y1 : Math.max(need(map, p[0], p[1]), y0 + (y1 - y0) * (at[k0 + k]! - a) / (b - a)))))
    const ys = flat.map((_, k) => (k < k0 ? y0 : k > k1 ? y1 : mid[k - k0]!))
    rooms.push({
      room, pts: flat.map((p, k) => [p[0], ys[k]!, p[1]]), len, s0, mouths, beams: beams(map, room, flat, ys),
      from: last ? GATE_HIDE : -HOUSE_IN - 0.4, to: next ? len - GATE_HIDE : len + HOUSE_IN + 0.4
    })
    s0 += len
    last = next
  }
  const end = rooms[rooms.length - 1]!
  let tip = 0
  let best = Infinity
  let s = end.s0
  end.pts.forEach((p, k) => {
    if (k) s += Math.hypot(p[0] - end.pts[k - 1]![0], p[2] - end.pts[k - 1]![2])
    const d = Math.hypot(p[0] - bed.x, p[2] - bed.z)
    if (d < best) { best = d; tip = s }
  })
  return { rooms, len: s0, tip }
}

/** A taut line over the points (x, y): their upper hull, read at every x. */
const hull = (x: number[], y: number[]): number[] => {
  const h: number[] = []
  for (let k = 0; k < x.length; k++) {
    while (h.length > 1) {
      const [a, b] = [h[h.length - 2]!, h[h.length - 1]!]
      if ((y[b]! - y[a]!) * (x[k]! - x[a]!) > (y[k]! - y[a]!) * (x[b]! - x[a]!)) break
      h.pop()
    }
    h.push(k)
  }
  const out = y.slice()
  for (let n = 1; n < h.length; n++) {
    const [a, b] = [h[n - 1]!, h[n]!]
    for (let k = a; k <= b; k++) out[k] = y[a]! + (y[b]! - y[a]!) * (x[k]! - x[a]!) / (x[b]! - x[a]!)
  }
  return out
}

/** A cross-beam about this often (m), and the longest there is. */
const BEAM_EVERY = 8
const BEAM_MAX = 30

const beams = (map: MapData, room: number, p: P2[], y: number[]): TrailRoom['beams'] => {
  const t = map.terrain!
  const out: TrailRoom['beams'] = []
  const inside = (x: number, z: number): number => {
    const k = Math.floor(z / CELL) * map.w + Math.floor(x / CELL)
    return map.cell[k] === Cell.Room && map.room[k] === room ? k : -1
  }
  let since = BEAM_EVERY / 2
  for (let k = 1; k < p.length - 1; k++) {
    since += Math.hypot(p[k]![0] - p[k - 1]![0], p[k]![1] - p[k - 1]![1])
    if (since < BEAM_EVERY) continue
    const [dx, dz] = [p[k + 1]![0] - p[k - 1]![0], p[k + 1]![1] - p[k - 1]![1]]
    // Square to a straight stretch only
    if (Math.min(Math.abs(dx), Math.abs(dz)) > 1e-3 || inside(p[k]![0], p[k]![1]) < 0) continue
    const [ax, az] = Math.abs(dx) > Math.abs(dz) ? [0, 1] : [1, 0]
    const reach = (s: number): number => {
      let r = 0
      let hi = -Infinity
      while (r < BEAM_MAX) {
        const c = inside(p[k]![0] + ax * s * r, p[k]![1] + az * s * r)
        if (c < 0) break
        if (!t.pit[c]) hi = Math.max(hi, t.floor[c]! + t.rise[c]!)
        r += 0.25
      }
      // Something stands up into it there (a climb's tower)
      if (hi > y[k]! - 2.6) return -1
      // To the wall's plane: a cell's edge
      const e = (ax ? p[k]![0] : p[k]![1]) + s * r
      return Math.abs(Math.round(e / CELL) * CELL - (ax ? p[k]![0] : p[k]![1]))
    }
    const a = reach(-1)
    const b = reach(1)
    if (a < 0 || b < 0 || a + b > BEAM_MAX) continue
    since = 0
    const top = t.wallTop[room]!
    out.push({ x0: p[k]![0] - ax * a, z0: p[k]![1] - az * a, x1: p[k]![0] + ax * b, z1: p[k]![1] + az * b, y: y[k]!, t0: top, t1: top })
  }
  return out
}

/** Where the trail is `s` metres along, in one of its rooms: its point and its
 *  way; false in a wall or past an end. */
export const trailAt = (r: TrailRoom, s: number, out: { x: number; y: number; z: number; yaw: number }): boolean => {
  let u = s - r.s0
  if (u < r.from || u > r.to) return false
  // (In its housing: straight on)
  const n = r.pts.length
  let k = 1
  if (u > 0) {
    for (; k < n - 1; k++) {
      const l = Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![2] - r.pts[k - 1]![2])
      if (u <= l) break
      u -= l
    }
  }
  const [a, b] = [r.pts[k - 1]!, r.pts[k]!]
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
  const q = u / l
  out.x = a[0] + (b[0] - a[0]) * q
  out.y = a[1] + (b[1] - a[1]) * q
  out.z = a[2] + (b[2] - a[2]) * q
  out.yaw = Math.atan2(b[0] - a[0], b[2] - a[2])
  return true
}
