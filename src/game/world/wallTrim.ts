import type { BufferGeometry } from 'three'
import { cap, paint, rbox, sph, tube, xform, type V3 } from '../models/kit'
import { cornerAxes, cornerKey, joinRuns, type InkWall } from './wallInk'

/**
 * ─── A light build's share of the wall decoration ────────────────────────────
 *
 * A light build (`liteDecor`) left out all of it; above 25 fps about 40 % is
 * back, cartoon outline included (owner, 2026-12-25). A share picked at random
 * would leave gap-toothed walls, so it goes by kind:
 *  - the wall tops' caps, all of them: they carry the room's outline against
 *    the sky. Joined along a wall, one piece a run and not one a cell;
 *  - posts on the true corners only, none on a straight wall's joints;
 *  - two in five of the pipes, the light strips and the wall props;
 *  - no baseboards and no storey bands (the walls' ink lines stay there);
 *  - window frames whole: a window is a rare thing.
 *
 * It is merged behind the room's other decoration, so it costs no draw call of
 * its own where there is any, and hides by draw range (`TrimRange`) when the
 * device turns out too slow (`engine/trimWatch.ts`).
 */

/** Of every 5 pipes, strips or props, this many are kept. */
export const TRIM_KEEP = 2
/** Is the n-th one (from 0) kept? Evenly spread, the first one always. */
export const trimPick = (n: number): boolean => (n * TRIM_KEEP) % 5 < TRIM_KEEP

/** The caps and corner posts of every room `keep` asks for, by room. Corners
 *  are found over ALL the walls, so a room built later gets the same ones. */
export const wallTrim = (
  walls: readonly InkWall[], keep: (owner: number) => boolean, colors: { trim: string; pilaster: string }, snowy = false
): Map<number, BufferGeometry[]> => {
  // (A round room's pieces bring their own, `climbMesh.ts`)
  walls = walls.filter(w => !w.soft)
  const out = new Map<number, BufferGeometry[]>()
  const add = (o: number, g: BufferGeometry): void => {
    const l = out.get(o)
    if (l) l.push(g)
    else out.set(o, [g])
  }
  for (const { w, len, y1 } of joinRuns(walls.filter(w => keep(w.owner)).map(w => ({ w, y0: w.top, y1: w.top })))) {
    const L = Math.hypot(w.bx - w.ax, w.bz - w.az)
    const alongX = Math.abs(w.nz) > 0.5
    const x = w.ax + (w.bx - w.ax) / L * len / 2
    const z = w.az + (w.bz - w.az) / L * len / 2
    const along: V3 = alongX ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0]
    add(w.owner, xform(paint(cap(0.2, len - 0.4, 8, 2), colors.trim), [x, y1, z], along))
    if (snowy) add(w.owner, xform(paint(rbox(0.62, 0.26, len + 0.1, 0.45, 8, 4), '#f7fcff'), [x, y1 + 0.2, z], alongX ? [0, Math.PI / 2, 0] : [0, 0, 0]))
  }
  const axes = cornerAxes(walls)
  const posts = new Map<string, { x: number; z: number; owner: number; lo: number; hi: number }>()
  for (const w of walls) {
    for (const [x, z] of [[w.ax, w.az], [w.bx, w.bz]] as const) {
      const key = cornerKey(x, z)
      if (axes.get(key) !== 3) continue
      const c = posts.get(key)
      if (!c) posts.set(key, { x, z, owner: w.owner, lo: w.low, hi: w.top })
      else { c.lo = Math.min(c.lo, w.low); c.hi = Math.max(c.hi, w.top) }
    }
  }
  for (const { x, z, owner, lo, hi } of posts.values()) {
    if (!keep(owner)) continue
    const h = hi - lo + 0.25
    // (Its ends are under the ball and in the floor: a plain tube, a tenth of the full build's.)
    add(owner, xform(paint(tube(0.3, 0.3, h, 10), colors.pilaster), [x, lo + h / 2, z]))
    add(owner, xform(paint(sph(0.34, 10, 6), colors.trim), [x, hi + 0.25, z]))
  }
  return out
}

/** A merged mesh whose tail, from index `from` on, is a light build's trim. */
export interface TrimRange { geo: BufferGeometry; from: number }

const indices = (g: BufferGeometry): number => g.index ? g.index.count : g.getAttribute('position').count
/** Where the trim starts in a mesh merged from `base` and then the trim. */
export const trimRange = (geo: BufferGeometry, base: readonly BufferGeometry[]): TrimRange =>
  ({ geo, from: base.reduce((a, g) => a + indices(g), 0) })
/** Draw it with its trim, or without. */
export const showTrimRange = ({ geo, from }: TrimRange, on: boolean): void => { geo.setDrawRange(0, on ? Infinity : from) }
