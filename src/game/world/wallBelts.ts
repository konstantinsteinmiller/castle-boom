import type { MapData, WallBelt, WallBeltRun } from './levelGen'
import { CELL } from './levelGen'

/**
 * #259: the numbers of a conveyor along a room's wall (pure): shared by the
 * level's mesh, the set dressing (which keeps off it) and the sim
 * (`sim/stages/wallBelts.ts`).
 */

/** Its middle line, this far from the wall it runs along (m). */
export const WALL_BELT_OFF = 1.05
/** The belt's width between its side rails, and how high its top lies (m). */
export const WALL_BELT_W = 0.96
export const WALL_BELT_TOP = 0.72
/** Nothing walks nearer to its middle line than this (m). */
export const WALL_BELT_HALF = 0.6
/** About five loads pass a spot in ten seconds: this far apart, this fast (m, m/s). */
export const WALL_BELT_GAP = 3
export const WALL_BELT_V = 1.5
/** Half a load's width (m). */
export const LOAD_R = 0.42

export interface RunLine {
  run: WallBeltRun
  dx: number
  dz: number
  len: number
  /** How far along the whole belt it starts (m): the walls between count. */
  s0: number
}

/** A belt's runs in order, each with its way, its length and where it starts. */
export const runLines = (b: WallBelt): RunLine[] => {
  const first = b.runs[0]!
  return b.runs.map(run => {
    const len = Math.hypot(run.x1 - run.x0, run.z1 - run.z0)
    return { run, len, dx: (run.x1 - run.x0) / len, dz: (run.z1 - run.z0) / len, s0: Math.hypot(run.x0 - first.x0, run.z0 - first.z0) }
  })
}

/** The whole belt's length (m): to where a load is all the way in the wall. */
export const beltLength = (b: WallBelt): number => {
  const l = runLines(b).pop()!
  return l.s0 + l.len + (b.out ? WALL_BELT_OFF - LOAD_R : 0) + LOAD_R * 2
}

/** Where the load `s` metres along lies on run `l`, or false off it (it is in a wall). */
export const loadAt = (b: WallBelt, l: RunLine, last: boolean, s: number, out: { x: number; z: number }): boolean => {
  const u = s - l.s0
  const side = last && b.out ? Math.max(0, u - (l.len - LOAD_R)) : 0
  if (u < -LOAD_R || (side ? side > WALL_BELT_OFF + LOAD_R : u > l.len + LOAD_R)) return false
  const a = side ? l.len - LOAD_R : u
  out.x = l.run.x0 + l.dx * a + b.wall[0] * side
  out.z = l.run.z0 + l.dz * a + b.wall[1] * side
  return true
}

/** The box a run fills, from its wall out to its open side (m): x0, z0, x1, z1. */
export const runBox = (b: WallBelt, r: WallBeltRun): [number, number, number, number] => {
  const [wx, wz] = b.wall
  const xs = [r.x0, r.x1, r.x0 + wx * WALL_BELT_OFF, r.x0 - wx * WALL_BELT_HALF]
  const zs = [r.z0, r.z1, r.z0 + wz * WALL_BELT_OFF, r.z0 - wz * WALL_BELT_HALF]
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]
}

/** The cells a run lies over. */
export const runCells = (r: WallBeltRun): Array<[number, number]> => {
  const n = Math.max(1, Math.round(Math.hypot(r.x1 - r.x0, r.z1 - r.z0) / CELL))
  const out: Array<[number, number]> = []
  for (let k = 0; k < n; k++) out.push([Math.floor((r.x0 + (r.x1 - r.x0) * (k + 0.5) / n) / CELL), Math.floor((r.z0 + (r.z1 - r.z0) * (k + 0.5) / n) / CELL)])
  return out
}

/** The wall faces a belt runs along or goes through (`"<cell>:<di>,<dj>"`): nothing else hangs there. */
export const wallBeltFaces = (belts: readonly WallBelt[], W: MapData['w']): string[] => {
  const out: string[] = []
  for (const b of belts) {
    for (const l of runLines(b)) {
      const cells = runCells(l.run)
      for (const [i, j] of cells) out.push(`${j * W + i}:${b.wall[0]},${b.wall[1]}`)
      const [a, z] = [cells[0]!, cells[cells.length - 1]!]
      out.push(`${a[1] * W + a[0]}:${-Math.round(l.dx)},${-Math.round(l.dz)}`, `${z[1] * W + z[0]}:${Math.round(l.dx)},${Math.round(l.dz)}`)
    }
  }
  return out
}
