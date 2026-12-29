import { Color, Float32BufferAttribute, BufferGeometry } from 'three'

/**
 * ─── Beams along a course, and cut-corner blocks (2026-12-29) ────────────────
 *
 * The maglev track, the mine tracks and the ore trail's rail are each one
 * section drawn along a line of points. A box per stretch had its two ends and
 * its rounded edges inside its neighbours; here every stretch shares its corners
 * with the next, and a course laid in short chords is thinned to the few that
 * can be told apart (`thinCourse`). No round shapes: a square section with cut
 * corners, whose corners are shared, so an ink hull round it has no cracks.
 */

export interface P3 { x: number; y: number; z: number }

/** The course without the points that lie within `tol` (m) of the line through
 *  the ones kept (Douglas-Peucker). */
export const thinCourse = <T extends P3>(pts: readonly T[], tol: number): T[] => {
  if (pts.length < 3) return pts.slice()
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const todo: Array<[number, number]> = [[0, pts.length - 1]]
  while (todo.length) {
    const [a, b] = todo.pop()!
    const [p, q] = [pts[a]!, pts[b]!]
    const [dx, dy, dz] = [q.x - p.x, q.y - p.y, q.z - p.z]
    const l2 = dx * dx + dy * dy + dz * dz
    let far = tol
    let at = -1
    for (let n = a + 1; n < b; n++) {
      const c = pts[n]!
      const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((c.x - p.x) * dx + (c.y - p.y) * dy + (c.z - p.z) * dz) / l2)) : 0
      const d = Math.hypot(c.x - p.x - dx * t, c.y - p.y - dy * t, c.z - p.z - dz * t)
      if (d > far) { far = d; at = n }
    }
    if (at < 0) continue
    keep[at] = 1
    todo.push([a, at], [at, b])
  }
  return pts.filter((_, n) => keep[n])
}

/** Where a section stands at a point of the course: its middle, across, up and
 *  (at a bend) how much wider it is there. */
export interface Station extends P3 { sx: number; sz: number; ux: number; uy: number; uz: number; k: number; s: number }

/** A station for every point of the course (`s`: metres along it). */
export const stations = (pts: readonly P3[]): Station[] => {
  let s = 0
  return pts.map((p, n) => {
    const a = pts[Math.max(0, n - 1)]!
    const b = pts[Math.min(pts.length - 1, n + 1)]!
    if (n) s += Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z)
    const dir = (o: P3, q: P3): [number, number, number] => {
      const l = Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z) || 1
      return [(q.x - o.x) / l, (q.y - o.y) / l, (q.z - o.z) / l]
    }
    const [i, o] = [n ? dir(a, p) : dir(p, b), n < pts.length - 1 ? dir(p, b) : dir(a, p)]
    const t = [i[0] + o[0], i[1] + o[1], i[2] + o[2]] as const
    const h = Math.hypot(t[0], t[2]) || 1
    // Across is level; up is square to it and to the way on
    const [sx, sz] = [-t[2] / h, t[0] / h]
    const l = Math.hypot(...t) || 1
    const [tx, ty, tz] = [t[0] / l, t[1] / l, t[2] / l]
    const flat = Math.hypot(i[0], i[2]) * Math.hypot(o[0], o[2]) || 1
    const half = Math.sqrt(Math.max(0.25, (1 + (i[0] * o[0] + i[2] * o[2]) / flat) / 2))
    return { x: p.x, y: p.y, z: p.z, sx, sz, ux: -sz * ty, uy: sz * tx - sx * tz, uz: sx * ty, k: 1 / half, s }
  }).map(q => (q.uy < 0 ? { ...q, ux: -q.ux, uy: -q.uy, uz: -q.uz } : q))
}

/** A corner of a section: across, up, and its face's normal there. */
export type Corner = readonly [u: number, v: number, nu: number, nv: number]

/** A square section `w` × `h` with cut corners, its middle `y` over the course. */
export const cutSection = (w: number, h: number, cut: number, y = 0): Corner[] => {
  const [a, b] = [w / 2, h / 2]
  return [
    [a, y - b + cut, 1, 0], [a, y + b - cut, 1, 0], [a - cut, y + b, 0, 1], [-a + cut, y + b, 0, 1],
    [-a, y + b - cut, -1, 0], [-a, y - b + cut, -1, 0], [-a + cut, y - b, 0, -1], [a - cut, y - b, 0, -1]
  ]
}

/** The section's faces from station `from` to `to` (two triangles a face and
 *  stretch, no ends). `open`: the last corner does not close on the first. */
export const beamAlong = (st: readonly Station[], from: number, to: number, section: readonly Corner[], hex: string, open = false): BufferGeometry => {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const m = section.length
  for (let n = from; n <= to; n++) {
    const q = st[n]!
    for (const [u, v, nu, nv] of section) {
      const w = u * q.k
      pos.push(q.x + q.sx * w + q.ux * v, q.y + q.uy * v, q.z + q.sz * w + q.uz * v)
      nor.push(q.sx * nu + q.ux * nv, q.uy * nv, q.sz * nu + q.uz * nv)
    }
  }
  for (let n = 0; n < to - from; n++) for (let c = 0; c < (open ? m - 1 : m); c++) {
    const next = section[(c + 1) % m]!
    // (Two corners in one place: an edge between two faces, not a face)
    if (next[0] === section[c]![0] && next[1] === section[c]![1]) continue
    const [a, b] = [n * m + c, n * m + (c + 1) % m]
    idx.push(a, a + m, b, b, a + m, b + m)
  }
  return paintAll(pos, nor, wound(pos, nor, idx), hex)
}

/** Every triangle turned the way its corners' normals look. */
const wound = (pos: number[], nor: number[], idx: number[]): number[] => {
  for (let k = 0; k < idx.length; k += 3) {
    const [a, b, c] = [idx[k]! * 3, idx[k + 1]! * 3, idx[k + 2]! * 3]
    const [ex, ey, ez] = [pos[b]! - pos[a]!, pos[b + 1]! - pos[a + 1]!, pos[b + 2]! - pos[a + 2]!]
    const [fx, fy, fz] = [pos[c]! - pos[a]!, pos[c + 1]! - pos[a + 1]!, pos[c + 2]! - pos[a + 2]!]
    const d = (o: number): number => nor[a + o]! + nor[b + o]! + nor[c + o]!
    if ((ey * fz - ez * fy) * d(0) + (ez * fx - ex * fz) * d(1) + (ex * fy - ey * fx) * d(2) < 0) [idx[k + 1], idx[k + 2]] = [idx[k + 2]!, idx[k + 1]!]
  }
  return idx
}

const paintAll = (pos: number[], nor: number[], idx: number[], hex: string): BufferGeometry => {
  const c = new Color(hex)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: pos.length }, (_, k) => (k % 3 ? (k % 3 === 1 ? c.g : c.b) : c.r)), 3))
  g.setIndex(idx)
  return g
}

/**
 * A block standing along Y with its four upright edges cut, `kx`, `kz` times as
 * wide and deep at its top: 16 triangles, and 6 for each end asked for (`y` the
 * foot, `Y` the top). What is never looked at is not built.
 */
export const block = (w: number, h: number, d: number, cut: number, hex: string, ends = '', kx = 1, kz = kx): BufferGeometry => {
  const [a, b] = [w / 2, d / 2]
  const round: Array<[number, number, number, number]> = [
    [a, -b + cut, 1, 0], [a, b - cut, 1, 0], [a - cut, b, 0, 1], [-a + cut, b, 0, 1],
    [-a, b - cut, -1, 0], [-a, -b + cut, -1, 0], [-a + cut, -b, 0, -1], [a - cut, -b, 0, -1]
  ]
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const ring = (y: number, up: number): void => {
    for (const [x, z, nx, nz] of round) {
      pos.push(y > 0 ? x * kx : x, y, y > 0 ? z * kz : z)
      nor.push(up ? 0 : nx, up, up ? 0 : nz)
    }
  }
  ring(-h / 2, 0)
  ring(h / 2, 0)
  for (let k = 0; k < 8; k++) {
    const n = (k + 1) % 8
    idx.push(k, k + 8, n, n, k + 8, n + 8)
  }
  for (const [f, y, up] of [['y', -h / 2, -1], ['Y', h / 2, 1]] as const) {
    if (!ends.includes(f)) continue
    const o = pos.length / 3
    ring(y, up)
    for (let k = 1; k < 7; k++) idx.push(o, o + k, o + k + 1)
  }
  return paintAll(pos, nor, wound(pos, nor, idx), hex)
}

/** A beam along x or z in `n` bands of two colours in turn, its lower edges cut,
 *  its ends open (they stand in the walls): 12 triangles a band, 10 `bare` of its top. */
export const bandBeam = (len: number, h: number, d: number, n: number, a: string, b: string, axis: 'x' | 'z', bare = false): BufferGeometry[] => {
  const cut = Math.min(h, d) * 0.22
  const up = bare ? 0 : 0.7
  // (From one upper edge round underneath to the other, and over the top)
  const section: Corner[] = [[-d / 2, h / 2, bare ? -1 : -up, up], [-d / 2, -h / 2 + cut, -1, 0], [-d / 2 + cut, -h / 2, 0, -1], [d / 2 - cut, -h / 2, 0, -1], [d / 2, -h / 2 + cut, 1, 0], [d / 2, h / 2, bare ? 1 : up, up]]
  const st = stations(Array.from({ length: n + 1 }, (_, k) => {
    const u = (k / n - 0.5) * len
    return axis === 'x' ? { x: u, y: 0, z: 0 } : { x: 0, y: 0, z: u }
  }))
  return Array.from({ length: n }, (_, k) => beamAlong(st, k, k + 1, section, k % 2 ? b : a, bare))
}

/** A lump of cloud as it is seen from above (radius 1, as high): eight corners at
 *  its foot, four on top, no underside: 14 triangles, unlit. */
export const cloudLump = (hex: string): BufferGeometry => {
  const pos: number[] = []
  for (let k = 0; k < 8; k++) pos.push(Math.sin(k * Math.PI / 4), -0.35, Math.cos(k * Math.PI / 4))
  for (let k = 0; k < 4; k++) pos.push(Math.sin(k * Math.PI / 2 + 0.4) * 0.6, 0.85, Math.cos(k * Math.PI / 2 + 0.4) * 0.6)
  const idx: number[] = [8, 9, 10, 8, 10, 11]
  for (let k = 0; k < 4; k++) {
    const [a, b, c, u, v] = [k * 2, k * 2 + 1, (k * 2 + 2) % 8, 8 + k, 8 + (k + 1) % 4]
    idx.push(a, b, u, b, c, v, b, v, u)
  }
  const nor = pos.map((v, k) => (k % 3 === 1 ? 1 : v))
  return paintAll(pos, nor, wound(pos, nor, idx), hex)
}
