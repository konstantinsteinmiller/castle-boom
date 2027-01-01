import type { ShooterKind } from '../data/castles'

/** What of a castle must stand: with less it all comes down. */
export const FALLS_AT = 0.42

/**
 * Where the balls of a volley land beside the reticle: one ragged hole. The first
 * three go close together, the last ones round its edge, so that more balls make
 * it wider too.
 */
export const SPREAD: readonly (readonly [number, number])[] = [
  [0, 0], [0.9, 0.5], [-0.8, 0.7], [0.4, -0.9], [-0.5, -0.4],
  [1.6, -0.5], [-1.7, 0.2], [0.2, 1.6], [-1.2, -1.4], [1.7, 1.2]
]
/** Between two balls of a volley (s): many follow each other faster, a full volley takes little more than a second. */
export const gapFor = (balls: number): number => Math.min(0.21, 1.25 / Math.max(1, balls - 1))

/** An enemy's wind-up (s), and between two waves of shots, and between the shots of one. */
export const WIND_UP = 1.6
export const WAVE = 1.9
export const WITHIN = 0.2
/**
 * What the three kinds of shot are like. A cannonball is honest. Fire is quick,
 * swerves, and goes on burning (`after`). Ice is slow, but its shell takes one
 * hit more, and where it strikes whole the small guns freeze.
 */
export const SHOTS: Record<ShooterKind, { flight: number; hits: number; bite: number; after: number; swerve: number; size: number }> = {
  cannon: { flight: 1.75, hits: 1, bite: 1, after: 0, swerve: 0, size: 0.72 },
  fire: { flight: 1.5, hits: 1, bite: 0.85, after: 0.35, swerve: 6.5, size: 1.15 },
  ice: { flight: 2.05, hits: 2, bite: 1.15, after: 0, swerve: 1.2, size: 1.5 }
}
/** A lance of ice without its shell does this share, and freezes nothing. */
export const BROKEN_ICE = 0.5
/** How long ice holds a small gun (s). */
export const FREEZE = 3.2
/** Hurt once a defender misses a turn, hurt twice they are off the wall. */
export const NERVE = 2
/** What a storey that lands on another takes from it (share of a whole frame). */
export const LANDS = 0.34
/** A roof that lands is lighter: this much of that. */
export const ROOF_LANDS = 0.5

// ─── What they shoot down ────────────────────────────────────────────────────

/** So often somebody over there shoots at our volley; then at most this much of it, but one ball always can be. */
export const STOPS = 0.5
export const STOPS_MOST = 0.25
export const mostStops = (balls: number): number => Math.max(1, Math.floor(balls * STOPS_MOST))
/** How many balls of a volley they shoot down (`dice`: 0..1, whether at all and how many). */
export const stopsFor = (balls: number, whether: number, many: number): number => whether < STOPS ? 1 + Math.floor(many * mostStops(balls)) : 0
/** On its way (share of the flight) somebody fires at the ball, and there the two meet. */
export const STOP_FIRES = 0.36
export const STOP_MEETS = 0.74
