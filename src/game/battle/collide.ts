import { Vector3 } from 'three'
import type { Chunk } from './chunks'
import { U, capHeight, capWidth, type Cell, type Structure } from './structure'

/**
 * ─── Falling pieces meet each other, and the towers beside them ──────────────
 *
 * Every module is a box (a roof is two, the upper one narrower) that turns with its
 * piece. Where two boxes overlap, the pieces are pushed apart and trade a blow at the
 * point they touch: the lighter one is thrown the further, and both start to spin.
 * What stands does not move: a piece that leans on it slides down its side. (What a
 * piece LANDS on is `Chunk.step`'s: there the storeys break.)
 */

/** One box of a module where it stood: its middle, half its size. */
export interface Box { cell: Cell; x: number; y: number; z: number; w: number; h: number; d: number }
/** Two pieces hit each other: where, how fast (m/s), and the modules that met. */
export interface Knock { a: Chunk; b: Chunk; ca: Cell; cb: Cell; x: number; y: number; z: number; speed: number }

export const boxesOf = (s: Structure, c: Cell): Box[] => {
  const x = s.cx(c), z = s.cz(c), y = s.foot(c)
  if (!c.cap) return [{ cell: c, x, y: y + U / 2, z, w: U / 2, h: U / 2, d: U / 2 }]
  const size = c.size ?? 1, high = capHeight(c.cap, size)
  return [0.25, 0.75].map((at) => {
    const w = Math.min(U / 2 * size, capWidth(c.cap!, high * at, size))
    return { cell: c, x, y: y + high * at, z, w, h: high / 4, d: c.cap === 'gable' ? U / 2 * size : w }
  })
}

type V = readonly [number, number, number]
type Axes = readonly [V, V, V]
const UPRIGHT: Axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const size = (b: Box): V => [b.w, b.h, b.d]
const axesOf = (c: Chunk): Axes => {
  const e = c.matrix.elements
  return [[e[0]!, e[1]!, e[2]!], [e[4]!, e[5]!, e[6]!], [e[8]!, e[9]!, e[10]!]]
}

/** Overlaps smaller than this are neighbours that touch. */
const SLACK = 0.06
/** A side of a module with another of its own piece behind it is no side at all. */
type Bare = (box: Box, axis: number, way: number) => boolean

interface Touch { n: V; deep: number }
/** How two boxes overlap: the way out for the first one, and how far; null: not at all. `d`: from the second's middle to the first's. */
const touch = (p: Box, P: Axes, bareP: Bare, q: Box, Q: Axes, bareQ: Bare, d: V): Touch | null => {
  const sp = size(p), sq = size(q)
  const reach = (n: V, s: V, axes: Axes): number => Math.abs(dot(n, axes[0])) * s[0] + Math.abs(dot(n, axes[1])) * s[1] + Math.abs(dot(n, axes[2])) * s[2]
  let best: Touch | null = null
  for (let k = 0; k < 6; k++) {
    const own = k < 3, n = own ? P[k]! : Q[k - 3]!
    const off = dot(d, n), deep = reach(n, sp, P) + reach(n, sq, Q) - Math.abs(off)
    if (deep <= SLACK) return null
    const way = off < 0 ? -1 : 1
    if (best && deep >= best.deep) continue
    if (own ? !bareP(p, k, -way) : !bareQ(q, k - 3, way)) continue
    best = { n: [n[0] * way, n[1] * way, n[2] * way], deep }
  }
  // Edge against edge: only to know that they miss each other
  for (const a of P) for (const b of Q) {
    const n: V = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n)
    if (l > 0.05 && (reach(n, sp, P) + reach(n, sq, Q) - Math.abs(dot(d, n))) / l <= SLACK) return null
  }
  return best
}

/** The middle of the side, edge or corner that reaches furthest that way. */
const furthest = (m: V, s: V, axes: Axes, n: V, way: number): V => {
  const out: [number, number, number] = [m[0], m[1], m[2]]
  axes.forEach((a, k) => {
    const t = dot(a, n)
    if (Math.abs(t) < 0.08) return
    for (let i = 0; i < 3; i++) out[i]! += a[i]! * s[k]! * Math.sign(t) * way
  })
  return out
}

const at = new Vector3()
const placeOf = (c: Chunk, b: Box): V => { at.set(b.x, b.y, b.z).applyMatrix4(c.matrix); return [at.x, at.y, at.z] }
const less = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const pointOf = (p: V, sp: V, P: Axes, q: V, sq: V, Q: Axes, n: V): V => {
  const a = furthest(p, sp, P, n, -1), b = furthest(q, sq, Q, n, 1)
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
}

/** How much of a blow comes back, and how much the sides rub. */
const BOUNCE = 0.15
const RUB = 0.25
/** So far (m) an overlap is undone in one step: seen as a shove, never as a jump. */
const SHOVE = 0.22

/** The blow at a point: `n` drives a away from b (or from what stands). Gives back how fast they met. */
const strike = (a: Chunk, b: Chunk | null, p: V, n: V, deep: number): number => {
  const va = a.speedAt(p), vb = b ? b.speedAt(p) : [0, 0, 0] as V
  const v = less(va, vb), into = dot(v, n)
  const ia = 1 / a.mass, ib = b ? 1 / b.mass : 0
  const out = Math.min(SHOVE, deep - SLACK / 2)
  a.shift(n, out * ia / (ia + ib))
  b?.shift(n, -out * ib / (ia + ib))
  if (into >= 0) return 0
  const j = -(1 + BOUNCE) * into / (a.gives(p, n) + (b ? b.gives(p, n) : 0))
  a.push(p, n, j)
  b?.push(p, n, -j)
  const along: V = [v[0] - n[0] * into, v[1] - n[1] * into, v[2] - n[2] * into], l = Math.hypot(...along)
  if (l > 0.05) {
    const t: V = [along[0] / l, along[1] / l, along[2] / l]
    const f = Math.min(RUB * j, l / (a.gives(p, t) + (b ? b.gives(p, t) : 0)))
    a.push(p, t, -f)
    b?.push(p, t, f)
  }
  return -into
}

/** Two pieces: the deepest overlap first, a few times over. */
const meet = (a: Chunk, b: Chunk): Knock | null => {
  let out: Knock | null = null
  for (let round = 0; round < 4; round++) {
    const ma = a.middle(), mb = b.middle()
    if (Math.hypot(ma[0] - mb[0], ma[1] - mb[1], ma[2] - mb[2]) > a.reach + b.reach) return out
    const A = axesOf(a), B = axesOf(b), qs = b.boxes.map(q => placeOf(b, q))
    let best: (Touch & { p: Box; q: Box; mp: V; mq: V }) | null = null
    for (const p of a.boxes) {
      const mp = placeOf(a, p)
      b.boxes.forEach((q, k) => {
        const mq = qs[k]!, d = less(mp, mq), far = Math.hypot(p.w, p.h, p.d) + Math.hypot(q.w, q.h, q.d)
        if (dot(d, d) > far * far) return
        const t = touch(p, A, a.bare, q, B, b.bare, d)
        if (t && (!best || t.deep > best.deep)) best = { ...t, p, q, mp, mq }
      })
    }
    const hit = best as (Touch & { p: Box; q: Box; mp: V; mq: V }) | null
    if (!hit) return out
    const p = pointOf(hit.mp, size(hit.p), A, hit.mq, size(hit.q), B, hit.n)
    const speed = strike(a, b, p, hit.n, hit.deep)
    if (!out || speed > out.speed) out = { a, b, ca: hit.p.cell, cb: hit.q.cell, x: p[0], y: p[1], z: p[2], speed }
  }
  return out
}

/** A piece against the walls that stand beside it. */
const lean = (a: Chunk): void => {
  const s = a.from
  for (let round = 0; round < 2; round++) {
    const A = axesOf(a)
    let best: (Touch & { p: Box; q: Box; mp: V }) | null = null
    for (const p of a.boxes) {
      const mp = placeOf(a, p)
      const i0 = Math.floor((mp[0] - s.x) / U + s.wide / 2), j0 = Math.floor((s.z - mp[2]) * s.face / U), k0 = Math.floor((mp[1] - s.y) / U)
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (let k = k0 - 1; k <= k0 + 1; k++) {
        const c = s.get(i, j, k)
        if (!c) continue
        const q = boxesOf(s, c)[0]!
        // (`way` is along the world's axes; a building may face the other way)
        const t = touch(p, A, a.bare, q, UPRIGHT, (_, axis, way) => !s.get(i + (axis === 0 ? way : 0), j - (axis === 2 ? way * s.face : 0), k + (axis === 1 ? way : 0)), less(mp, [q.x, q.y, q.z]))
        // On top of it is a landing, no push
        if (t && Math.abs(t.n[1]) < 0.6 && (!best || t.deep > best.deep)) best = { ...t, p, q, mp }
      }
    }
    const hit = best as (Touch & { p: Box; q: Box; mp: V }) | null
    if (!hit) return
    strike(a, null, pointOf(hit.mp, size(hit.p), A, [hit.q.x, hit.q.y, hit.q.z], size(hit.q), UPRIGHT, hit.n), hit.n, hit.deep)
  }
}

/** After every step of the pieces that fall. Gives back who hit whom. */
export const collide = (chunks: readonly Chunk[]): Knock[] => {
  const out: Knock[] = []
  chunks.forEach((a, n) => {
    if (a.done) return
    for (let m = n + 1; m < chunks.length; m++) {
      const k = chunks[m]!.done ? null : meet(a, chunks[m]!)
      if (k && k.speed > 0) out.push(k)
    }
  })
  for (const a of chunks) if (!a.done) lean(a)
  return out
}

/** How far any box of one piece is still inside one of the other (m). */
export const overlapOf = (a: Chunk, b: Chunk): number => {
  const A = axesOf(a), B = axesOf(b), all: Bare = () => true
  let deep = 0
  for (const p of a.boxes) for (const q of b.boxes) deep = Math.max(deep, touch(p, A, all, q, B, all, less(placeOf(a, p), placeOf(b, q)))?.deep ?? 0)
  return deep
}
