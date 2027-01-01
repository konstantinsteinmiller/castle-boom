import { mulberry32, randInt, type Rng } from '../world/rng'
import type { Difficulties } from '@/utils/enums'

/**
 * ─── The castles ─────────────────────────────────────────────────────────────
 *
 * The first dozen are laid out by hand, each on an idea of its own (a bridge, a
 * stair, a crown of towers...); the rest grow from their number. Always the same
 * castle for the same number. A row of text is a row of columns, front row
 * first, each letter a column's storeys in base 36; 0 is open ground. `gaps`
 * are columns that begin in the air: bridges and arches that hang on both sides.
 *
 * Each castle is a group of TOWERS, and most of them stand on a foot of their own, one column
 * wide and at most two deep: nobody has to dig through rows of masonry before the first one
 * falls. Low walls, high bridges and turrets that branch off a tower join them. Only a keep
 * is thicker. The first five are the same on every device (35 to 85 modules).
 */

export type ShooterKind = 'cannon' | 'fire' | 'ice'
export interface ShooterSpot { kind: ShooterKind; i: number; j: number }
export type LandId = 'snow' | 'meadow' | 'autumn' | 'desert' | 'dusk'
export type RoofKind = 'roof' | 'cone' | 'dome' | 'gable'
/** Column, row, kind, and how many times as big as a common one (from 2 on it covers the columns beside its own too). */
export type RoofSpot = readonly [number, number, RoofKind, number?]
/** A column that begins only at a storey: column, row, storey. */
export type Gap = readonly [number, number, number]

/** What a castle is made of: its walls, windows and battlements. */
export interface Style {
  readonly wall: 'brick' | 'plaster' | 'rock'
  readonly top: 'merlon' | 'swallow' | 'hoard'
  readonly slits: boolean
  /** The colour of its roofs. */
  readonly roof: string
}

export interface CastlePlan {
  /** 1 for the first castle. */
  readonly n: number
  readonly difficulty: Difficulties
  readonly heights: readonly (readonly number[])[]
  readonly gaps: readonly Gap[]
  readonly shooters: readonly ShooterSpot[]
  /** Columns with a roof instead of battlements. */
  readonly roofs: readonly RoofSpot[]
  readonly style: Style
  /** Where the king watches from. */
  readonly king: readonly [number, number]
  /** The column of the front row with the gate. */
  readonly gate: number
  readonly color: string
  readonly land: LandId
  /** Strength of one frame of the upper half. */
  readonly hp: number
  /** What the lowest storey has on top of that (0: nothing), less with every storey up to the middle. */
  readonly girt: number
  /** Shots that come at the same time. */
  readonly together: number
  /** What one shot takes from the player's fort (of `strengthOf`). */
  readonly bite: number
  /** Coins for bringing it down. */
  readonly coins: number
}

interface Sketch { rows: string[]; gaps?: Gap[]; roofs: RoofSpot[]; king: [number, number]; style: Style; gate?: number }

const COLORS = ['#ee4a5a', '#9a68e6', '#f09a3a', '#38bca8', '#ea62a2', '#dcb648', '#78b04a', '#6f84ec'] as const
const LANDS: readonly LandId[] = ['snow', 'meadow', 'desert', 'autumn', 'dusk']

/** The same storey for a run of columns: a bridge from `from` to `to`. */
const span = (from: number, to: number, j: number, k: number): Gap[] => Array.from({ length: to - from + 1 }, (_, n) => [from + n, j, k] as const)

const HAND: readonly Sketch[] = [
  { // The watch house: two slim towers before it, two turrets on its shoulders
    rows: ['6223225', '0045400', '0006000'], gaps: [[2, 1, 3], [4, 1, 3]],
    roofs: [[3, 2, 'roof', 1.15], [0, 0, 'cone'], [6, 0, 'cone']], king: [3, 1], style: { wall: 'brick', top: 'merlon', slits: false, roof: '#b23a5a' }
  },
  { // Two towers and a timbered bridge, a little one outside of each
    rows: ['427232724', '007666700', '050000050'], gaps: span(3, 5, 1, 4),
    roofs: [[2, 1, 'gable'], [6, 1, 'gable'], [1, 2, 'cone'], [7, 2, 'cone']], king: [4, 1], style: { wall: 'plaster', top: 'hoard', slits: false, roof: '#7a4ac8' }
  },
  { // The stair: five towers, each a storey over the last, and a turret on the highest
    rows: ['425262728', '40506089a', '000000009'], gaps: [[7, 1, 6]],
    roofs: [[8, 1, 'cone', 1.15], [6, 1, 'cone'], [2, 1, 'cone']], king: [4, 0], style: { wall: 'brick', top: 'swallow', slits: false, roof: '#3a7fae' }
  },
  { // The keep in its ring: four towers stand round it by themselves
    rows: ['622232227', '000666000', '000090000', '700000006'],
    roofs: [[0, 0, 'cone'], [8, 0, 'cone'], [0, 3, 'cone'], [8, 3, 'cone'], [4, 2, 'roof']], king: [4, 1],
    style: { wall: 'rock', top: 'merlon', slits: true, roof: '#c85a3a' }
  },
  { // The gorge: three towers, and nothing but bridges between them
    rows: ['508020905', '038676930', '060000060'], gaps: [[3, 1, 4], [5, 1, 4]],
    roofs: [[2, 1, 'gable'], [6, 1, 'gable'], [1, 2, 'cone'], [7, 2, 'cone']], king: [4, 1], style: { wall: 'plaster', top: 'hoard', slits: false, roof: '#b8447e' }
  },
  { // The temple: a tower for every corner, and the high one under its dome
    rows: ['52225352225', '60003630006', '00500a00500', '80000400008'],
    roofs: [[5, 2, 'dome', 1.3], [0, 3, 'dome'], [10, 3, 'dome'], [2, 2, 'dome'], [8, 2, 'dome']], king: [5, 1], style: { wall: 'brick', top: 'swallow', slits: false, roof: '#2f9aa8' }
  },
  { // The crown: a ring of towers round an open yard
    rows: ['00305350300', '06700000760', '80000000008', '0b0a0c0a0b0'],
    roofs: [[1, 3, 'cone'], [3, 3, 'cone'], [5, 3, 'cone'], [7, 3, 'cone'], [9, 3, 'cone']], king: [5, 0],
    style: { wall: 'rock', top: 'merlon', slits: true, roof: '#e0a83a' }
  },
  { // The islands: towers with nothing but bridges between them
    rows: ['00003530000', '955a666a559', 'b77d888d77b', '00000c00000'],
    gaps: [...span(1, 2, 1, 3), ...span(4, 6, 1, 4), ...span(8, 9, 1, 3), ...span(1, 2, 2, 5), ...span(4, 6, 2, 6), ...span(8, 9, 2, 5)],
    roofs: [[3, 2, 'roof'], [7, 2, 'roof'], [5, 3, 'dome', 1.2], [0, 2, 'cone'], [10, 2, 'cone']], king: [5, 2],
    style: { wall: 'plaster', top: 'merlon', slits: false, roof: '#3b56b8' }
  },
  { // The needle, held up by flying buttresses
    rows: ['50203330206', '00008b80000', '0766cfc6670', '08000d00080'], gaps: [...span(2, 3, 2, 4), ...span(7, 8, 2, 4)],
    roofs: [[5, 2, 'cone', 1.2], [1, 2, 'cone'], [9, 2, 'cone'], [0, 0, 'gable'], [10, 0, 'gable']], king: [5, 1],
    style: { wall: 'rock', top: 'swallow', slits: true, roof: '#8a2f4a' }
  },
  { // The cathedral: two spires, a nave, a dome where they cross
    rows: ['2b23532b2', '0b08980b0', '707aca707', '0009b9000'],
    roofs: [[1, 0, 'cone'], [7, 0, 'cone'], [4, 1, 'gable'], [4, 2, 'dome'], [4, 3, 'gable'], [0, 2, 'cone'], [8, 2, 'cone']], king: [3, 1],
    style: { wall: 'brick', top: 'swallow', slits: false, roof: '#4a6a5a' }
  },
  { // The horns: each of them one tower that grows out of another
    rows: ['30223332203', '0a007c700a0', '8e605d506e8', '00600000600'],
    roofs: [[1, 2, 'cone', 1.2], [9, 2, 'cone', 1.2], [5, 1, 'dome']], king: [5, 2], style: { wall: 'rock', top: 'hoard', slits: true, roof: '#c4502e' }
  },
  { // The mountain: a tall cluster in the middle, towers round it
    rows: ['60223432207', '60500800506', '00909690900', '80b0ded0b09'],
    roofs: [[5, 3, 'cone', 1.15], [2, 3, 'cone'], [8, 3, 'cone'], [0, 3, 'gable'], [10, 3, 'gable']], king: [5, 1],
    style: { wall: 'brick', top: 'merlon', slits: true, roof: '#3a4a9a' }
  }
]

/** So many of the first castles are the same everywhere. */
const SAME = 5
/**
 * The same ideas for weak devices: seven columns, about as many modules as the first castle has,
 * from the first one that differs to the last. What grows is their strength.
 */
const SMALL: readonly Sketch[] = ([
  ...HAND.slice(0, SAME),
  { rows: ['2223222', '6046406', '7008007'], roofs: [[3, 2, 'dome', 1.25], [0, 2, 'dome'], [6, 2, 'dome']], king: [3, 1] },
  { rows: ['0305030', '6000006', '7529257'], roofs: [[0, 2, 'cone'], [3, 2, 'cone'], [6, 2, 'cone']], king: [3, 0] },
  { rows: ['3023203', '7557557', '8006008'], gaps: [...span(1, 2, 1, 3), ...span(4, 5, 1, 3)], roofs: [[0, 2, 'cone'], [6, 2, 'cone'], [3, 2, 'dome']], king: [3, 1] },
  { rows: ['4023205', '0557550', '060b060'], gaps: [...span(2, 2, 1, 3), ...span(4, 4, 1, 3)], roofs: [[3, 2, 'cone', 1.15], [1, 2, 'gable'], [5, 2, 'gable']], king: [3, 1] },
  { rows: ['2823282', '0806080', '5007005'], roofs: [[1, 0, 'cone'], [5, 0, 'cone'], [3, 1, 'gable'], [3, 2, 'dome']], king: [3, 0] },
  { rows: ['3223223', '9405049', '9006009'], roofs: [[0, 1, 'cone', 1.15], [6, 1, 'cone', 1.15], [3, 2, 'dome']], king: [3, 1] },
  { rows: ['5223226', '5006006', '0708070'], roofs: [[3, 2, 'cone', 1.15], [1, 2, 'gable'], [5, 2, 'gable']], king: [3, 1] }
] satisfies Omit<Sketch, 'style'>[]).map((s, n) => ({ ...s, style: HAND[n]!.style }))
/** No small castle nobody drew has more modules. */
const SMALL_MOST = 80
/** Fewer modules, each this much stronger in the end; fewer shots, together as hard as all of them (`tests/battle/balance`). */
const SMALL_HOLDS = 2, SMALL_BITES = 2

const read = (row: string): number[] => [...row].map(c => parseInt(c, 36))
const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!

/** The outlines a castle nobody drew can have: how high it stands (0..1) at a share across (0 the middle, 1 the edge) and back. */
const FORMS: readonly ((side: number, back: number, lean: number) => number)[] = [
  (s, b) => (1 - s) * (0.15 + 0.85 * b), // a keep
  (s, b) => Math.max(0, 1 - Math.abs(s - 0.6) * 2.6) * (0.3 + 0.7 * b), // twins with a bridge
  (_s, b, x) => (0.12 + 0.88 * x) * (0.25 + 0.75 * b), // a stair, up to one side
  (s, b) => Math.max(s > 0.85 ? 0.95 : 0, b > 0.9 ? 0.55 + 0.35 * Math.cos(s * 9) : 0, b < 0.1 ? 0.22 : -1), // a crown round a yard
  (s, b) => Math.min(1, 0.16 + 0.95 * Math.min(1 - s, 0.1 + b)), // a stepped pyramid
  (s, b) => s < 0.12 ? 0.35 + 0.65 * b : (0.34 - 0.2 * s) * (0.5 + 0.5 * b) // a needle
]

/** Yards between the towers: every other column is a low wall in front and behind, or nothing, and a tower is two rows deep. */
const clear = (rows: number[][], mid: number, form: number): void => {
  // (A bridge keeps its feet, and a keep its three columns.)
  const keep = form === 1 ? 2 : form === 0 || form === 5 ? 1 : 0
  const deep = rows.length, wide = rows[0]!.length
  for (let i = 0; i < wide; i++) {
    const side = Math.abs(i - mid)
    if (side <= keep) {
      // (The twins stand in the two rows of their bridges.)
      if (side === 2) rows.forEach((r, j) => { r[i] = j === 1 || j === 2 ? Math.max(7, r[i]!) : 0 })
      continue
    }
    if ((side - keep) % 2) { rows.forEach((r, j) => { r[i] = j === 0 ? 2 : 0 }); continue }
    // The highest pair of rows stays; before it a low wall at most
    let at = 0, most = -1
    for (let j = 0; j < deep - 1; j++) { const sum = rows[j]![i]! + rows[j + 1]![i]!; if (sum > most) { most = sum; at = j } }
    const high = Math.max(rows[at]![i]!, rows[at + 1]![i]!)
    rows.forEach((r, j) => { r[i] = j === at || j === at + 1 ? Math.max(deep > 3 ? 6 : 5, high - (j === at ? 1 : 0)) : j === 0 ? 2 : 0 })
  }
}

/** A castle nobody drew, two sides alike but for a few storeys. */
const grown = (n: number, small = false): Sketch => {
  const rng = mulberry32(0xca57 + n * 7919)
  const form = (n * 5 + 1) % FORMS.length
  const wide = small ? 7 : form === 5 || rng() < 0.3 ? 9 : 11
  const deep = small ? 3 : 4
  const mid = (wide - 1) / 2
  const peak = small ? 8 + n % 2 : Math.min(15, 11 + Math.floor((n - 12) / 4) + randInt(rng, 0, 1))
  const rows: number[][] = []
  for (let j = 0; j < deep; j++) {
    const row = new Array<number>(wide).fill(0)
    for (let i = 0; i < wide; i++) {
      const v = FORMS[form]!(Math.abs(i - mid) / mid, j / (deep - 1), i / (wide - 1))
      if (v < 0) continue
      const twin = form !== 2 && i > mid ? row[wide - 1 - i]! : 0
      row[i] = twin ? Math.max(2, twin + (rng() < 0.25 ? 1 : 0)) : Math.max(2, Math.min(15, Math.round(2 + (peak - 2) * v + (rng() - 0.5) * 2)))
    }
    if (j === 0) for (let i = 0; i < wide; i++) row[i] = Math.min(row[i]!, 4)
    rows.push(row)
  }
  // (Under a bridge the gate is lower.)
  rows[0]![mid] = form === 1 ? 2 : 3
  clear(rows, mid, form)
  // (Storeys off the middling ones until there are few enough: the towers stay tall)
  for (let round = 0; small && rows.flat().reduce((a, h) => a + h, 0) > SMALL_MOST; round++) {
    const top = Math.max(...rows.flat()), least = round < 6 ? 2 : 1
    for (const row of rows) for (let i = 0; i < wide; i++) if (row[i]! > least && (row[i]! < top - 1 || round > 8)) row[i]!--
  }
  const gaps: Gap[] = []
  if (form === 1) {
    // The bridge between the twins, over an open yard
    for (const [j, up] of small ? [[1, 3]] as const : [[1, 3], [2, 5]] as const) {
      const side = Math.min(rows[j]![mid - 2]!, rows[j]![mid + 2]!)
      const k = Math.min(up, side - 2)
      if (k < 2) continue
      for (let i = mid - 1; i <= mid + 1; i++) { rows[j]![i] = k + 2; gaps.push([i, j, k]) }
    }
    for (let i = mid - 1; i <= mid + 1; i++) rows[deep - 1]![i] = 0
  }
  // Roofs on the highest of the back rows, never two side by side
  const roofs: RoofSpot[] = []
  const kinds = [pick(rng, ['cone', 'roof', 'dome', 'gable'] as const), pick(rng, ['cone', 'gable'] as const)]
  const tall = rows.flatMap((r, j) => r.map((h, i) => ({ i, j, h }))).filter(c => c.j >= 1 && c.h > (small ? 4 : 5) && !gaps.some(g => g[0] === c.i && g[1] === c.j)).sort((a, b) => b.h - a.h || a.i - b.i)
  for (const c of tall) {
    if (roofs.length >= (small ? 3 : 5)) break
    if (roofs.some(r => Math.abs(r[0] - c.i) + Math.abs(r[1] - c.j) < 2)) continue
    // (The highest wears the biggest; a house's roof would stand in its neighbours.)
    const kind = kinds[roofs.length ? 1 : 0]!
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => rows[c.j + b!]?.[c.i + a!] ?? 0)
    // (Its deck reaches over the wall: into the battlements of one just as high.)
    if (beside.includes(c.h)) continue
    const free = beside.every(h => h < c.h - 1)
    roofs.push(free && kind !== 'gable' && !roofs.length ? [c.i, c.j, kind, 1.2] : [c.i, c.j, kind])
  }
  const seat = rows[1]![mid]! > 0 && !roofs.some(r => r[0] === mid && r[1] === 1) ? 1 : 0
  return {
    rows: rows.map(r => r.map(h => h.toString(36)).join('')), gaps, roofs, king: [mid, seat],
    style: { wall: pick(rng, ['brick', 'plaster', 'rock'] as const), top: pick(rng, ['merlon', 'swallow', 'hoard'] as const), slits: rng() < 0.5, roof: pick(rng, COLORS.filter((_, k) => k !== (n - 1) % COLORS.length)) }
  }
}

// ─── Who shoots ──────────────────────────────────────────────────────────────

/** Defenders on the walls: more with every castle. */
export const MOST_SHOOTERS = 11
export const shootersAt = (n: number, d: Difficulties): number =>
  Math.min(d === 'hard' ? MOST_SHOOTERS : d === 'medium' ? 10 : 7, d === 'hard' ? n + 2 : d === 'medium' ? n + 1 : 2 + Math.floor(n / 2))
/** On weak devices: with the king, four stand on a castle. */
export const FEW_SHOOTERS = 3
/** How many of their shots come at the same time: slowly more on medium, fast on hard. */
export const MOST_TOGETHER = 8
export const togetherAt = (n: number, d: Difficulties): number =>
  Math.min(d === 'hard' ? MOST_TOGETHER : d === 'medium' ? 5 : 3, 1 + Math.floor(d === 'hard' ? n : d === 'medium' ? (n + 1) / 3 : (n + 1) / 6))

/** Places with a free view of the fort, spread over the whole castle. */
const postsFor = (n: number, heights: number[][], gaps: readonly Gap[], roofs: readonly RoofSpot[], king: readonly [number, number], count: number): [number, number][] => {
  const wide = heights[0]!.length, mid = (wide - 1) / 2
  const rng = mulberry32(0x9057 + n * 131)
  const all: { i: number; j: number; k: number }[] = []
  for (let j = 0; j < heights.length; j++) {
    for (let i = 0; i < wide; i++) {
      const h = heights[j]![i]!
      if (!h || (i === king[0] && j === king[1]) || (i === mid && j < king[1])) continue
      if (roofs.some(r => r[0] === i && r[1] === j) || gaps.some(g => g[0] === i && g[1] === j)) continue
      let free = true
      for (let f = 0; f < j; f++) if (heights[f]![i]! >= h) free = false
      // Low and in front first: those can be reached
      if (free) all.push({ i, j, k: j * 1.1 + h * 0.16 + rng() * 1.6 })
    }
  }
  all.sort((a, b) => a.k - b.k)
  const out: [number, number][] = []
  for (const apart of [3, 2, 1]) {
    for (const c of all) {
      if (out.length >= count) return out
      if (out.every(o => Math.abs(o[0] - c.i) + Math.abs(o[1] - c.j) * 0.9 >= apart)) out.push([c.i, c.j])
    }
  }
  return out
}
/** Ice comes with the third castle; after that a third of them have it. */
const kindAt = (n: number, k: number, few = false): ShooterKind => {
  if (n < 3) return k % 2 ? 'fire' : 'cannon'
  if (few) return (['cannon', 'fire', 'ice'] as const)[(k + n) % 3]!
  return (['cannon', 'fire', 'ice', 'cannon', 'fire', 'cannon', 'ice', 'fire'] as const)[(k + (n > 3 ? n : 0)) % 8]!
}

/** Every defeat at a castle takes this from its shots, down to the least. */
const MERCY = 0.68, LEAST = 0.4
const BITE: Record<Difficulties, number> = { easy: 0.75, medium: 1, hard: 1.15 }
/** What comes through hurts twice as much as it once did: every shot can be shot down. */
const HURTS = 2
/** Harder pays better. */
export const PAYS: Record<Difficulties, number> = { easy: 1, medium: 1.1, hard: 1.35 }

/** What a frame of the first castle's towers takes: two balls, so that none comes down by one. Every castle's take more. */
const HOLDS = 86, HARDER = 1.06
/** Walls of no more than so many storeys take this much of it: one ball makes a hole. */
const LOW = 3
export const lowHolds = (high: number): number => high <= LOW ? 0.55 : 1

const readAll = (s: Sketch): number[][] => s.rows.map(read)
const modulesOf = (s: Sketch): number =>
  readAll(s).flat().reduce((a, h) => a + h, 0) - (s.gaps ?? []).reduce((a, g) => a + g[2], 0)

/**
 * `lost`: how often this castle has already won; it hits softer each time.
 * `small`: for a weak device, fewer modules and shooters. It pays the same.
 */
export const castlePlan = (n: number, lost = 0, difficulty: Difficulties = 'medium', small = false): CastlePlan => {
  const full = HAND[n - 1] ?? grown(n)
  const sketch = small ? SMALL[n - 1] ?? grown(n, true) : full
  const heights = readAll(sketch)
  const gaps = sketch.gaps ?? []
  const count = shootersAt(n, difficulty)
  const posts = postsFor(n, heights, gaps, sketch.roofs, sketch.king, small ? Math.min(FEW_SHOOTERS, count) : count)
  return {
    n, difficulty, heights, gaps, roofs: sketch.roofs, king: sketch.king, style: sketch.style,
    shooters: posts.map(([i, j], k) => ({ kind: kindAt(n, k, small), i, j })),
    gate: sketch.gate ?? (heights[0]!.length - 1) / 2,
    color: COLORS[(n - 1) % COLORS.length]!,
    land: LANDS[Math.floor((n - 1) / 2) % LANDS.length]!,
    hp: Math.round(HOLDS * Math.pow(HARDER, n - 1) * (small && n > SAME ? Math.min(SMALL_HOLDS, 1 + (n - 1) * 0.12) : 1)),
    girt: n < 4 ? 0 : Math.min(1.4, 0.2 + (n - 4) * 0.08),
    together: togetherAt(n, difficulty),
    // Many shooters hurt more than two, but not as many times as much. The first two castles forgive a beginner's aim.
    bite: Math.round(100 * Math.pow(1.085, n - 1) * Math.pow(2 / Math.max(2, count), 0.7) * (small ? (1 + (SMALL_BITES - 1) * Math.min(1, (n - 1) / 8)) * count / Math.max(1, posts.length) : 1) * BITE[difficulty] * HURTS
      * (n === 1 ? 0.6 : n === 2 ? 0.8 : 1) * Math.max(LEAST, Math.pow(MERCY, lost))) / 10,
    coins: Math.round((60 + modulesOf(full) * 0.5) * Math.pow(1.145, n - 1))
  }
}

/** A frame's strength: the lower half of the later castles is girt with iron. `high`: the storeys of its column. */
export const strengthAt = (plan: Pick<CastlePlan, 'hp' | 'girt'>, k: number, levels: number, high = levels): number =>
  plan.hp * lowHolds(high) * (1 + plan.girt * Math.max(0, 1 - k / Math.max(1, levels * 0.5)))
/** Storeys that show it: stone and iron bands instead of the castle's own walls. */
export const GIRT_SHOWS = 1.3

// ─── The player's fort ───────────────────────────────────────────────────────

/** The player's fort, grown step by step; row 0 looks at the castle. The gun stands on the two middle columns. */
const FORTS: readonly { rows: string[]; roofs?: RoofSpot[] }[] = [
  { rows: ['3223'] },
  { rows: ['232232'] },
  { rows: ['332233'] },
  { rows: ['332233', '220022'] },
  { rows: ['23322332', '02200220'] },
  { rows: ['34322343', '23200232'] },
  { rows: ['34322343', '35200253'], roofs: [[1, 1, 'cone'], [6, 1, 'cone']] },
  { rows: ['44322344', '46300364'], roofs: [[1, 1, 'cone'], [6, 1, 'cone']] },
  { rows: ['54422445', '57400475'], roofs: [[1, 1, 'cone'], [6, 1, 'cone']] }
]
export const FORT_STEPS = FORTS.length - 1
export interface FortPlan { readonly heights: readonly (readonly number[])[]; readonly roofs: readonly RoofSpot[] }
export const fortPlan = (step: number): FortPlan => {
  const f = FORTS[Math.max(0, Math.min(FORT_STEPS, step))]!
  return { heights: f.rows.map(read), roofs: f.roofs ?? [] }
}
export const FORT_COLOR = '#6b97f5'
export const FORT_ROOF = '#d8584a'
