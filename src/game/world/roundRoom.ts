import { CELL, type MapData } from './levelGen'

/**
 * ─── A round room on the cell grid (#236) ───────────────────────────────────
 *
 * The grid knows squares; this room's walls are two half circles of radius `r`
 * round (x, z0) and (x, z1), a straight stretch between them. Its cells stay
 * what they are, less the corner ones wholly behind the curve; what is new is
 * the line: bodies are pushed in off it, sight and shots end on it
 * (`world/nav.ts`), and the level mesh draws its wall there
 * (`roundWall`, `climbMesh.ts`) in place of the straight faces behind it.
 * Its doorways open where the curve all but touches the straight wall.
 */
export interface RoundRoom {
  room: number
  x: number; z0: number; z1: number; r: number
  /** The doorways: in the side wall at `x ± r`, `z` ± half a cell. */
  doors: Array<{ x: number; z: number }>
}

const HALF = CELL / 2

/** How far (x, z) is from the room's own line: the wall is at `r`. −1: not this room's. */
const reach = (q: RoundRoom, x: number, z: number): number => {
  if (Math.abs(x - q.x) > q.r + 0.01 || z < q.z0 - q.r - 0.01 || z > q.z1 + q.r + 0.01) return -1
  for (const d of q.doors) if (Math.abs(z - d.z) <= HALF && Math.abs(x - d.x) < q.r * 0.3) return -1
  return Math.hypot(x - q.x, z - Math.max(q.z0, Math.min(q.z1, z)))
}

/** In the room's square, but behind its curved wall. */
export const behindCurve = (map: MapData, x: number, z: number): boolean => {
  const all = map.round
  if (!all) return false
  for (const q of all) if (reach(q, x, z) > q.r) return true
  return false
}

/** A body of radius `r` held in by the curve. Writes `out`. */
export const holdInCurve = (map: MapData, r: number, out: [number, number]): void => {
  for (const q of map.round!) {
    const d = reach(q, out[0], out[1])
    const lim = q.r - r
    if (d <= lim) continue
    const cz = Math.max(q.z0, Math.min(q.z1, out[1]))
    out[0] = q.x + (out[0] - q.x) * lim / d
    out[1] = cz + (out[1] - cz) * lim / d
  }
}

/**
 * How tall a round room's walls are (m over its floor), a third storey on the
 * grid's two (owner, 2026-12-26). They stand higher than every room round it
 * and close over its doorways (`DOOR_HEAD`), so from in there nothing of the
 * level or the city shows over them: the mission draws neither
 * (`Mission.updateRoomCulling`).
 */
export const ROUND_WALL = 12
/** The wall over a doorway starts this high (m): at the walls' first storey, so
 *  its panels line up with theirs. */
export const DOOR_HEAD = ROUND_WALL / 3
/** The room is a drum of this many flat sides: its doorways and the cells of its
 *  straight stretches are sides like any other (owner, 2026-12-26). */
export const ROUND_SIDES = 32

/** Is (x, z) on a round room's own floor (a corridor it owns is not)? */
export const inRoundRoom = (map: MapData, x: number, z: number): boolean => {
  if (!map.round) return false
  const i = Math.floor(x / CELL)
  const j = Math.floor(z / CELL)
  if (i < 0 || j < 0 || i >= map.w || j >= map.h) return false
  const r = map.room[j * map.w + i]!
  return map.round.some(q => q.room === r)
}

export interface CurvePiece { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; /** Out behind it, on the room's square. */ oa: [number, number]; ob: [number, number] }

/** The curve as flat sides, each with its normal into the room; none across a doorway. */
export const curvePieces = (q: RoundRoom): CurvePiece[] => {
  const r = q.r
  // What a quarter without a doorway gets of ROUND_SIDES: all but the straight stretches' cells
  const each = Math.PI * 2 / (ROUND_SIDES - 2 * Math.round((q.z1 - q.z0) / CELL))
  const out: CurvePiece[] = []
  // Where a ray from a half circle's middle leaves the cells: the square's side, or the corner cell cut out
  const edge = (c: number, s: number): number => {
    const full = q.r / Math.max(Math.abs(c), Math.abs(s))
    const cut = (q.r - CELL) / Math.min(Math.abs(c), Math.abs(s))
    return Math.min(cut, full)
  }
  const quarter = (sx: 1 | -1, sz: 1 | -1): void => {
    const cz = sz > 0 ? q.z1 : q.z0
    // From the side (0) to the end wall's middle (90°); past a doorway's edge first
    let from = 0
    for (const d of q.doors) {
      if (Math.sign(d.x - q.x) !== sx) continue
      const past = sz < 0 ? cz - (d.z - HALF) : d.z + HALF - cz
      if (past > 0) from = Math.max(from, Math.asin(Math.min(1, past / r)))
    }
    const n = Math.round((Math.PI / 2 - from) / each)
    const at = Array.from({ length: n + 1 }, (_, k) => from + (Math.PI / 2 - from) * k / n)
    const p = (a: number, d: number): [number, number] => [q.x + sx * Math.cos(a) * d, cz + sz * Math.sin(a) * d]
    for (let k = 0; k + 1 < at.length; k++) {
      const [a, b] = [at[k]!, at[k + 1]!]
      const m = (a + b) / 2
      const [ax, az] = p(a, r)
      const [bx, bz] = p(b, r)
      const lean = (t: number): number => edge(Math.cos(t), Math.sin(t))
      out.push({ ax, az, bx, bz, nx: -sx * Math.cos(m), nz: -sz * Math.sin(m), oa: p(a, lean(a + (b - a) * 1e-3)), ob: p(b, lean(b - (b - a) * 1e-3)) })
    }
  }
  for (const sx of [1, -1] as const) for (const sz of [1, -1] as const) quarter(sx, sz)
  return out
}
