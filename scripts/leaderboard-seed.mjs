/**
 * ─── The seeded board, for the builds that can never gain a player ──────────
 *
 * Poki forbids every external runtime request, Yandex rejects third-party
 * storage URLs and the Playgama archive doubles as the YouTube Playables
 * submission (no external calls), so those builds ship `VITE_LEADERBOARD_URL`
 * empty. They can neither READ the live board nor WRITE to it: their baked copy
 * is the whole board for the life of the build, and nobody playing it ever
 * appears on it.
 *
 * So it is generated from a stated RETENTION CURVE instead of copied from the
 * live board (which is a survivorship sample of everyone who ever opened the
 * game). It is modelled data, and the file says so (`source`).
 *
 * ── Histogram only, NO rows ──
 *
 * The owner's call (2026-09-24): on these builds the game shows the rank badge
 * ("#1,204 of 2,500 players") and no top-100 list, so the seed publishes no
 * rows at all and therefore no invented player names. `rankFromDist` needs
 * only `dist` and `total` to place a player exactly.
 *
 * ── What the score is ──
 *
 * FAME (`fameFor` in `src/game/data/pay.ts`), the same number the live builds
 * post, not the castle's number. The curve below is stated in CASTLES because
 * that is how the design intent is phrased ("most stop by castle 5"), and each
 * modelled player is then given the fame a player at that castle has: what the
 * castles before it brought, plus part of this one. A histogram of castles
 * ranked against fame would tell every player they are #1.
 *
 * ── Determinism ──
 *
 * Everything comes out of a seeded PRNG, so re-running this reproduces the
 * committed file byte for byte. A board that churned per build would move every
 * player's rank for no reason.
 *
 *     pnpm leaderboard:seed
 */

import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** This script's own path, or null where `import.meta.url` is not a file URL
 *  (vitest imports this module to check it against the game). */
const SELF = (() => {
  try { return fileURLToPath(import.meta.url) } catch { return null }
})()

export const SEED_FILE = resolve(SELF ? dirname(SELF) : 'scripts', '../data/leaderboard-seed.json')

/**
 * How many players the board claims. Sized to what these portals plausibly
 * bring a new game (the studio's live boards run from a few hundred to ~5 000),
 * not to what looks impressive: six figures beside an unknown game is the tell
 * that a board was invented.
 */
export const TOTAL = 2_500

// ─── A copy of the game's fame (`src/game/data/pay.ts`) ─────────────────────
// This is plain Node and the game is TypeScript behind an alias, so this is a
// COPY. `tests/game/leaderboardSeed.test.ts` compares it with the game's own
// and fails if they drift: regenerate the seed after changing it.
/** The last castle anybody is modelled at (the game goes on for ever). */
export const MAX_CASTLE = 60
/** What a castle brings a middling player: two stars. */
export const fameOf = (castle) => castle * 150
/** Fame at the gates of `castle`: all before it are down. */
export const fameToReach = (castle) => {
  let sum = 0
  for (let n = 1; n < castle; n++) sum += fameOf(n)
  return sum
}

/**
 * The retention curve: `castle → fraction of players who get at least there`.
 *
 *    1 → 1.00     everyone starts at castle 1
 *    2 → 0.80     a fifth never bring the first one down
 *    5 → 0.42     most stop somewhere in castles 2–4
 *   12 → 0.12     one in eight sees every country twice
 *   25 → 0.022    ~2 % are still playing at castle 25
 *   60 → 0.0016   a handful (~4 of 2 500)
 *
 * Interpolated log-linearly between anchors, so each band decays smoothly
 * instead of stepping at the anchors.
 */
export const SURVIVAL = [
  [1, 1],
  [2, 0.8],
  [3, 0.63],
  [5, 0.42],
  [8, 0.24],
  [12, 0.12],
  [18, 0.055],
  [25, 0.022],
  [40, 0.0055],
  [60, 0.0016],
  [61, 0]
]

/** Fraction of players still going at `castle`. */
export const survival = (castle) => {
  if (castle <= 1) return 1
  for (let i = 0; i < SURVIVAL.length - 1; i++) {
    const [x0, y0] = SURVIVAL[i]
    const [x1, y1] = SURVIVAL[i + 1]
    if (castle < x0 || castle > x1) continue
    const t = (castle - x0) / (x1 - x0)
    if (y1 <= 0 || y0 <= 0) return y0 + (y1 - y0) * t
    return y0 * Math.pow(y1 / y0, t)
  }
  return 0
}

/**
 * Round to two significant figures. The histogram ships inside the bundle, and
 * 2 500 distinct values would be ~30 kB of buckets; two figures keep it to a
 * few hundred without changing anyone's placing by more than the model's own
 * noise.
 */
const twoFigures = (x) => {
  if (x < 100) return Math.round(x)
  const p = Math.pow(10, Math.floor(Math.log10(x)) - 1)
  return Math.round(x / p) * p
}

/** Any fixed integer. */
const SEED = 20261230
/** The curve's stated date. A CONSTANT, so the file stays byte-reproducible. */
const SEED_EPOCH = Date.UTC(2026, 11, 30)

/** Deterministic PRNG — mulberry32. */
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// ─── Build ──────────────────────────────────────────────────────────────────

export const buildSeed = () => {
  const r = rng(SEED)

  // Players per castle, from the survival curve.
  const perCastle = []
  for (let n = 1; n <= MAX_CASTLE; n++) perCastle.push([n, Math.round(TOTAL * (survival(n) - survival(n + 1)))])
  // Rounding leaves the sum a little off; correct it at the biggest one.
  const sum = perCastle.reduce((a, [, n]) => a + n, 0)
  let biggest = 0
  for (let i = 1; i < perCastle.length; i++) if (perCastle[i][1] > perCastle[biggest][1]) biggest = i
  perCastle[biggest][1] += TOTAL - sum

  // Each player's fame: the castles that are down, plus part of this one.
  const buckets = new Map()
  for (const [castle, n] of perCastle) {
    for (let i = 0; i < n; i++) {
      const score = twoFigures(fameToReach(castle) + r() * fameOf(castle))
      buckets.set(score, (buckets.get(score) ?? 0) + 1)
    }
  }
  const dist = [...buckets.entries()].sort((a, b) => b[0] - a[0])

  return {
    source: 'seeded:retention-curve',
    // FIXED, not `Date.now()`: a regeneration that changed nothing must not
    // land as a diff. Nothing reads either field on the seeded path.
    fetchedAt: SEED_EPOCH,
    updatedAt: SEED_EPOCH,
    total: dist.reduce((a, [, n]) => a + n, 0),
    // No rows: these builds show the rank badge only (see the header).
    entries: [],
    dist
  }
}

// ─── CLI ────────────────────────────────────────────────────────────────────

if (SELF && process.argv[1] && resolve(process.argv[1]) === resolve(SELF)) {
  const seed = buildSeed()
  mkdirSync(dirname(SEED_FILE), { recursive: true })
  const json = JSON.stringify(seed) + '\n'
  writeFileSync(SEED_FILE, json, 'utf-8')

  const atLeast = (f) => seed.dist.filter(([v]) => v >= f).reduce((a, [, n]) => a + n, 0)
  console.log(`[seed] ${seed.total} players, ${seed.dist.length} buckets, ${(json.length / 1024).toFixed(1)} kB, top ${seed.dist[0][0]} fame`)
  for (const n of [2, 5, 12, 25, 60]) console.log(`[seed]   reached castle ${String(n).padStart(2)}  ${((100 * atLeast(fameToReach(n))) / seed.total).toFixed(1)}%`)
  console.log(`[seed] wrote ${SEED_FILE}`)
}
