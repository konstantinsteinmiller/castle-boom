/**
 * Picking a move by its reach (`sim/attackReach.ts` has the numbers and the why).
 * A file of its own, with no imports: whoever fights can read it, in any order.
 */

/** Ranged or room-wide: reaches him wherever he is. */
export const ANYWHERE = Infinity

/** The first of `want, ...alt` that reaches `d` m, or null (close in first). */
export const firstInReach = <A extends string>(reach: Readonly<Record<A, number>>, d: number, want: A, ...alt: A[]): A | null => {
  if (d <= reach[want]) return want
  for (const a of alt) if (d <= reach[a]) return a
  return null
}
