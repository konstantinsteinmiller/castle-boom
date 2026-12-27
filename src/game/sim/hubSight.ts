import {
  AIRLOCK_END, AIRLOCK_HALF, DOOR_HALF, GATE_HALF, HALL_END, HALL_HALF, LAB_R, NICHE_HALF, ROW_PITCH, ROWS, rowZ
} from '../world/hubLayout'

/**
 * ─── What can be seen from where in the hub ──────────────────────────────────
 *
 * The camera's view does not know the walls: every Master's hologram along the
 * hall was drawn while Flux stood in the lab with a wall before him, and each
 * is the dearest thing in its niche (owner, 2026-12-27: "use portal rooms").
 * The lab sees the hall only through its door, and a niche is seen only
 * through its mouth, so straight lines on the floor plan answer it.
 *
 * Plain functions on the layout's numbers. They err toward "seen": a round
 * thing is seen by its middle or any of its four sides, and every opening is
 * a hand wider than it is.
 */

/** The door's plane, where the lab ends. */
const DOOR_Z = Math.sqrt(LAB_R * LAB_R - (DOOR_HALF + 0.3) ** 2)

/** Where the line from (x0, z0) to (x1, z1) is at z = `at` (its x). */
const xAt = (x0: number, z0: number, x1: number, z1: number, at: number): number => x0 + (x1 - x0) * ((at - z0) / (z1 - z0))

/** Does z lie in the mouth of the niche that `of` is in (with `r` to spare)? */
const inMouth = (z: number, of: number, r: number): boolean => {
  const row = Math.max(0, Math.min(ROWS - 1, Math.round((of - rowZ(0)) / ROW_PITCH)))
  return Math.abs(z - rowZ(row)) <= NICHE_HALF + r
}

/** How much wider every opening counts (m). */
const SPARE = 0.3

/** Can something `r` metres round at (x, z) be seen by an eye at (ex, ez)? */
export const canSee = (ex: number, ez: number, x: number, z: number, r: number): boolean =>
  clear(ex, ez, x, z) || clear(ex, ez, x - r, z) || clear(ex, ez, x + r, z) || clear(ex, ez, x, z - r) || clear(ex, ez, x, z + r)

const clear = (ex: number, ez: number, x: number, z: number): boolean => {
  const r = SPARE
  // Between the lab and the hall: through the door, and the airlock's end.
  for (const [at, half] of [[DOOR_Z, DOOR_HALF], [AIRLOCK_END, AIRLOCK_HALF]] as const) {
    if ((ez < at) !== (z < at) && Math.abs(z - at) > r && Math.abs(xAt(ex, ez, x, z, at)) > half + r) return false
  }
  // The gate's niche at the hall's end.
  if (z > HALL_END && ez < HALL_END && Math.abs(xAt(ex, ez, x, z, HALL_END)) > GATE_HALF + r) return false
  // Niches: out of the eye's own, into the thing's.
  for (const s of [-1, 1]) {
    const wall = s * HALL_HALF
    const [eIn, tIn] = [ez > AIRLOCK_END && ex * s > HALL_HALF, z > AIRLOCK_END && x * s > HALL_HALF]
    if (eIn && tIn) {
      if (Math.abs(ez - z) > NICHE_HALF * 2 + r) return false
    } else if (eIn !== tIn && Math.abs(x - wall) > r && !inMouth(ez + (z - ez) * ((wall - ex) / (x - ex)), tIn ? z : ez, r)) return false
  }
  return true
}
