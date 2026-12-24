/**
 * ─── Flux walks to the lesson board (#233) ──────────────────────────────────
 *
 * The weapon lesson behind the boss asks for the copied weapon, and a player
 * who shoots wave after wave down with the buster has not seen what is asked.
 * After more than two such waves in a row (`lessons.WEAPON_FAILS_OK`) the game
 * takes over for a moment: Flux walks up to the room's lesson board, looks at
 * it squarely and stands still for BOARD_LOOK seconds, while the board plays
 * its loop from just before the key press. Then he turns round to the room,
 * where the next wave comes: left facing the board, he had it at his back.
 * The player's input is out of it from the first step to the last.
 *
 * Pure bookkeeping: the mission walks and turns him by what `step` returns.
 */

export type BoardPhase = 'walk' | 'look' | 'turn' | 'done'

/** How long he stands before the board (s). */
export const BOARD_LOOK = 2
/** The walk gives up (and he looks from where he is) after this long (s). */
export const BOARD_WALK_MAX = 5
/** The turn back to the room takes at most this long (s). */
export const BOARD_TURN_MAX = 1.2
/** The view counts as on the board within this (rad). */
const BOARD_ON = 0.05
/** The nearest and farthest he stands from it (m). */
export const BOARD_NEAR = 2.8
export const BOARD_FAR = 6.5

/**
 * How far off a board `halfW` × `halfH` (m, its frame included) fits a view
 * of `fov` degrees (vertical) and `aspect`, with room round it for the HUD.
 */
export const boardDistance = (halfW: number, halfH: number, fov: number, aspect: number): number => {
  const ty = Math.tan((fov * Math.PI) / 360)
  const d = Math.max((halfW * 1.12) / (ty * aspect), (halfH * 1.9) / ty)
  return Math.max(BOARD_NEAR, Math.min(BOARD_FAR, d))
}

export class BoardShow {
  phase: BoardPhase = 'walk'
  /** Seconds into the current phase. */
  t = 0

  /** `path`: the way to the spot before the board, its last point the spot. */
  constructor(private readonly path: Array<[number, number]>) {}

  /**
   * One step, Flux at (x, z), his view `off` radians from where it should be
   * (the board; in the `turn`, the room behind him). Returns
   * the way to walk (a unit vector, shorter as he arrives), or null to stand.
   */
  step(dt: number, x: number, z: number, off: number): [number, number] | null {
    this.t += dt
    if (this.phase === 'walk') {
      while (this.path.length) {
        const [tx, tz] = this.path[0]!
        const d = Math.hypot(tx - x, tz - z)
        const last = this.path.length === 1
        if (d < (last ? 0.12 : 0.5)) { this.path.shift(); continue }
        if (this.t >= BOARD_WALK_MAX) break
        const k = last ? Math.min(1, Math.max(0.25, d / 0.9)) : 1
        return [((tx - x) / d) * k, ((tz - z) / d) * k]
      }
      // There (or out of time): the look begins once the view is on the board.
      if (off < BOARD_ON || this.t >= BOARD_WALK_MAX + 1) this.next('look')
      return null
    }
    if (this.phase === 'look' && this.t >= BOARD_LOOK) this.next('turn')
    else if (this.phase === 'turn' && (off < BOARD_ON * 2 || this.t >= BOARD_TURN_MAX)) this.next('done')
    return null
  }

  private next(p: BoardPhase): void {
    this.phase = p
    this.t = 0
  }
}
