import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three'
import { levelInk, OUTLINE_COLOR } from '../models/toon'
import { perfFlag } from '@/use/perfVariants'

/**
 * ─── Ink on bare walls ───────────────────────────────────────────────────────
 *
 * The walls' cartoon outline hangs on their trim (caps, posts, skirting), and
 * a light build (`liteDecor`) leaves the trim out: its rooms had no line at
 * all (owner, 2026-12-23). The lines alone cost next to nothing: a strip along
 * the top edge, one along the foot, one down each side of every corner, runs
 * of cells joined, one mesh a room. They are decals on the wall's own face
 * (`levelInk`: polygon offset).
 *
 * On a weak device they are drawn only above LEVEL_INK_MIN_FPS
 * (`engine/outlineWatch.ts`). `?perf=ink-legacy` builds none.
 */
const INK_LEGACY = perfFlag('ink-legacy')
/** The lines' width (m): the wall's silhouette against the sky, the rest. */
export const INK_TOP = 0.075
export const INK_LINE = 0.05
/** How far off the wall they lie (m), besides the polygon offset. */
export const INK_PROUD = 0.012

/** One cell's wall: its line a→b as its face is wound, its facing, its heights. */
export interface InkWall {
  owner: number
  ax: number; az: number; bx: number; bz: number
  nx: number; nz: number
  low: number; top: number
  /** The floor's height at its foot; null where there is none to draw on (a pit, a ramp). */
  foot: number | null
  /** Lines across it at these heights as well (a window's sill and lintel). */
  across?: number[]
}

/** A wall end's key: walls that meet share it. */
export const cornerKey = (x: number, z: number): string => `${Math.round(x * 10)},${Math.round(z * 10)}`
/** Which ways the walls run that meet at each end: 1 along x, 2 along z, 3 a true corner. */
export const cornerAxes = (walls: readonly InkWall[]): Map<string, number> => {
  const axes = new Map<string, number>()
  for (const w of walls) {
    const bit = Math.abs(w.nx) > 0.5 ? 2 : 1
    for (const key of [cornerKey(w.ax, w.az), cornerKey(w.bx, w.bz)]) axes.set(key, (axes.get(key) ?? 0) | bit)
  }
  return axes
}

/** Pieces of the same wall line, room and heights joined: each run starts at
 *  `w`'s own start and goes `len` metres along it. */
export const joinRuns = (items: ReadonlyArray<{ w: InkWall; y0: number; y1: number }>): Array<{ w: InkWall; len: number; y0: number; y1: number }> => {
  const runs = new Map<string, Array<{ w: InkWall; u0: number; u1: number; y0: number; y1: number }>>()
  for (const { w, y0, y1 } of items) {
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az)
    // Along its own direction from the origin, so neighbours line up
    const u0 = (w.ax * (w.bx - w.ax) + w.az * (w.bz - w.az)) / len
    const line = w.ax * w.nx + w.az * w.nz
    const key = `${w.owner}|${w.nx},${w.nz}|${line.toFixed(2)}|${y0.toFixed(3)}|${y1.toFixed(3)}`
    let r = runs.get(key)
    if (!r) runs.set(key, (r = []))
    r.push({ w, u0, u1: u0 + len, y0, y1 })
  }
  const out: Array<{ w: InkWall; len: number; y0: number; y1: number }> = []
  for (const r of runs.values()) {
    r.sort((a, b) => a.u0 - b.u0)
    let head = r[0]!
    let end = head.u1
    const close = (): void => { out.push({ w: head.w, len: end - head.u0, y0: head.y0, y1: head.y1 }) }
    for (const s of r.slice(1)) {
      if (s.u0 <= end + 1e-3) { end = Math.max(end, s.u1); continue }
      close()
      head = s
      end = s.u1
    }
    close()
  }
  return out
}

/** The ink of every room `keep` asks for, by room. Corners are found over ALL
 *  the walls, so a room built later gets the same lines. */
export const wallInk = (walls: readonly InkWall[], keep: (owner: number) => boolean): Map<number, BufferGeometry> => {
  const out = new Map<number, BufferGeometry>()
  if (INK_LEGACY) return out
  const axes = cornerAxes(walls)
  const at = cornerKey
  const pos = new Map<number, number[]>()
  /** A strip on `w`'s plane from u0 to u1 along a→b (m from a), y0 to y1. */
  const strip = (w: InkWall, u0: number, u1: number, y0: number, y1: number): void => {
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az)
    const dx = (w.bx - w.ax) / len
    const dz = (w.bz - w.az) / len
    const ox = w.ax + w.nx * INK_PROUD
    const oz = w.az + w.nz * INK_PROUD
    let p = pos.get(w.owner)
    if (!p) pos.set(w.owner, (p = []))
    const [px, pz, qx, qz] = [ox + dx * u0, oz + dz * u0, ox + dx * u1, oz + dz * u1]
    p.push(qx, y0, qz, qx, y1, qz, px, y1, pz, px, y0, pz)
  }
  const lines: Array<{ w: InkWall; y0: number; y1: number }> = []
  const level = (w: InkWall, y0: number, y1: number): void => { lines.push({ w, y0, y1 }) }
  for (const w of walls) {
    if (!keep(w.owner) || w.top - w.low < INK_TOP * 2) continue
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az)
    if (axes.get(at(w.ax, w.az)) === 3) strip(w, 0, INK_LINE, w.low, w.top)
    if (axes.get(at(w.bx, w.bz)) === 3) strip(w, len - INK_LINE, len, w.low, w.top)
    level(w, w.top - INK_TOP, w.top)
    if (w.foot !== null) level(w, w.foot, w.foot + INK_LINE)
    for (const y of w.across ?? []) level(w, y, y + INK_LINE)
  }
  for (const { w, len, y0, y1 } of joinRuns(lines)) strip(w, 0, len, y0, y1)
  for (const [owner, p] of pos) {
    const n = p.length / 3
    const idx: number[] = []
    for (let i = 0; i < n; i += 4) idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    const col = new Float32Array(p.length)
    for (let i = 0; i < n; i++) OUTLINE_COLOR.toArray(col, i * 3)
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('color', new Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeBoundingSphere()
    out.set(owner, g)
  }
  return out
}

/** A room's ink as its mesh, standing still at the level's origin. */
export const inkMesh = (g: BufferGeometry): Mesh => {
  const m = new Mesh(g, levelInk())
  m.name = 'wallInk'
  m.matrixAutoUpdate = false
  m.updateMatrix()
  return m
}
