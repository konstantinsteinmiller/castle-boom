/**
 * Which room of a staged level is built next while he plays (pure; for
 * `Mission.stepBackfill`): by what he can see, then by doors. A room that shows
 * over the walls before it is built pops up in front of him.
 *
 *   1  he is in it, at its door, or sees it from the room he is in
 *   2  two doors on, or in sight from a room next door
 *   n  that many doors on
 */
export const buildRank = (r: number, hops: readonly number[], sight: readonly (readonly number[])[], at: number): number => {
  const h = hops[r] ?? Infinity
  if (h <= 1 || (at >= 0 && sight[at]?.includes(r))) return 1
  if (h === 2) return 2
  for (let n = 0; n < sight.length; n++) if (hops[n] === 1 && sight[n]!.includes(r)) return 2
  return h
}

/** The next one of `pend` (−1: none left). */
export const nextToBuild = (pend: Iterable<number>, hops: readonly number[], sight: readonly (readonly number[])[], at: number): number => {
  let best = -1
  let rank = Infinity
  for (const r of pend) {
    const k = buildRank(r, hops, sight, at)
    if (best >= 0 && (k > rank || (k === rank && (hops[r] ?? Infinity) >= (hops[best] ?? Infinity)))) continue
    best = r
    rank = k
  }
  return best
}
