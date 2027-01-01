/**
 * ─── What holds a castle up ──────────────────────────────────────────────────
 *
 * A castle is a grid of square columns: every storey of a column is one MODULE,
 * a timber frame with bricks round it. This file knows only the timber: how much
 * each frame still carries, what is left standing when some are gone, and what
 * comes down. No three.js, no clock: the battle plays it, the tests check it.
 *
 * The rules, all of them:
 *  - a frame has strength (`hp` of `max`); a blast takes some from every frame it reaches;
 *  - a column stands while every storey under it does;
 *  - a column whose foot was shot away HANGS on its neighbours, as long as enough
 *    of its storeys are joined to columns that stand (`HANG`);
 *  - a weakened frame with too much above it creaks, and then gives way
 *    (`overloaded`), so a castle goes on falling after the last ball;
 *  - what nothing holds comes loose in whole pieces (`loosen`);
 *  - a roof (`caps`) sits on a column's last storey: balls meet its own shape, it is shot
 *    off by itself, and it comes down with the storey under it. It carries nothing and
 *    does not count as a part of the castle that stands.
 */
import type { RoofKind, RoofSpot } from '../data/castles'

/** One module's edge (world units; a man is about 3.2 tall). */
export const U = 4

export interface Cell {
  readonly id: number
  /** Column across, row back from the front, storey up. */
  readonly i: number
  readonly j: number
  readonly k: number
  /** What it still carries of `max`. */
  hp: number
  readonly max: number
  /** Shot open: bricks are gone and the timber shows. */
  cracked: boolean
  state: 'stands' | 'falls' | 'gone'
  /** When a creaking frame gives way (battle clock, s); 0: it does not creak. */
  creak: number
  /** A roof on top of a column, no storey: `k` is the first one it has not. */
  readonly cap?: RoofKind
  /** How many times as big as a common one the roof is. */
  readonly size?: number
}

export interface Hit { cell: Cell; damage: number; killed: boolean }

/** A hanging run holds while this many times its joined storeys cover its length. */
export const HANG = 1.6
/** Storeys a frame carries with no strength left, and more with all of it. */
const BEARS_BROKEN = 4.5
const BEARS_WHOLE = 15

/** A roof's strength, of the storey's it sits on: a ball that hits it squarely mostly takes it off. */
const CAP_HP = 0.7
/** A hat of this size covers the columns beside its own too. */
const COVERS = 2
/** How far a ball's middle stays off the shingles. */
const PAD = 0.25
/** The outline of each roof: half its width at heights over its foot. */
const OUTLINE: Record<RoofKind, readonly (readonly [number, number])[]> = {
  roof: [[0, 2.6], [1.2, 2.5], [2.5, 2.5], [2.55, 3.3], [7.2, 0.05]],
  cone: [[0, 2.05], [1.8, 2.05], [1.86, 2.85], [3.7, 1.55], [7.3, 0.05]],
  dome: [[0, 1.95], [1.46, 2.05], [2.2, 2.5], [3.1, 2.55], [3.9, 2.1], [4.7, 1.25], [5.4, 0.5], [6.1, 0.05]],
  gable: [[0, 2.2], [0.9, 2.2], [0.95, 2.55], [4.45, 0.05]]
}
/** Half a roof's width at a height over its foot (0: there is nothing). */
export const capWidth = (kind: RoofKind, y: number, size = 1): number => {
  const line = OUTLINE[kind]
  if (size !== 1) return size * capWidth(kind, y / size)
  if (y < 0) return 0
  for (let n = 1; n < line.length; n++) {
    const [y1, w1] = line[n]!, [y0, w0] = line[n - 1]!
    if (y <= y1) return w0 + (w1 - w0) * (y - y0) / (y1 - y0)
  }
  return 0
}
export const capHeight = (kind: RoofKind, size = 1): number => size * OUTLINE[kind][OUTLINE[kind].length - 1]![0]

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

export class Structure {
  readonly cells: Cell[] = []
  /** The roofs, numbered on from the storeys. */
  readonly caps: Cell[] = []
  readonly total: number
  readonly levels: number
  private readonly grid: (Cell | null)[]

  /** `heights[j][i]`: storeys of each column, row 0 in front. `face`: which way
   *  the front looks (1: +z). The front's plane lies at `z`, the middle at `x`. */
  constructor(
    readonly heights: readonly (readonly number[])[],
    /** One strength for all, or one for each storey. */
    hp: number | ((k: number, levels: number, high: number) => number),
    public x = 0,
    readonly z = 0,
    readonly face: 1 | -1 = 1,
    /** Columns that begin only at a storey: bridges. */
    gaps: readonly (readonly [number, number, number])[] = [],
    /** Columns with a roof on. */
    roofs: readonly RoofSpot[] = []
  ) {
    this.wide = Math.max(...heights.map(r => r.length))
    this.deep = heights.length
    this.levels = Math.max(...heights.map(r => Math.max(...r)))
    this.grid = new Array<Cell | null>(this.wide * this.deep * this.levels).fill(null)
    for (let j = 0; j < this.deep; j++) {
      for (let i = 0; i < this.wide; i++) {
        const from = gaps.find(g => g[0] === i && g[1] === j)?.[2] ?? 0
        for (let k = from; k < (heights[j]![i] ?? 0); k++) {
          const max = typeof hp === 'number' ? hp : hp(k, this.levels, heights[j]![i]!)
          const c: Cell = { id: this.cells.length, i, j, k, hp: max, max, cracked: false, state: 'stands', creak: 0 }
          this.cells.push(c)
          this.grid[this.at(i, j, k)] = c
        }
      }
    }
    this.total = this.cells.length
    for (const [i, j, cap, size = 1] of roofs) {
      const on = this.topOf(i, j)
      if (!on) continue
      const max = on.max * CAP_HP * Math.min(1.5, size)
      this.caps.push({ id: this.total + this.caps.length, i, j, k: on.k + 1, hp: max, max, cracked: false, state: 'stands', creak: 0, cap, size })
    }
  }

  readonly wide: number
  readonly deep: number
  /** How high its foot stands. With `x` it is where the whole castle is now: one on wheels or in the air moves (`carrier.ts`). */
  y = 0
  /** The floor round its foot that goes with it: half its width, and from where to where (z). */
  deck: { half: number; front: number; back: number } | null = null

  private at(i: number, j: number, k: number): number {
    return (k * this.deep + j) * this.wide + i
  }

  /** The module standing there, or null. */
  get(i: number, j: number, k: number): Cell | null {
    if (i < 0 || j < 0 || k < 0 || i >= this.wide || j >= this.deep || k >= this.levels) return null
    return this.grid[this.at(i, j, k)] ?? null
  }

  /** The middle of a column. */
  cx(c: { i: number }): number { return this.x + (c.i - (this.wide - 1) / 2) * U }
  /** The foot of a storey. */
  foot(c: { k: number }): number { return this.y + c.k * U }
  cy(c: { k: number }): number { return this.foot(c) + U / 2 }
  cz(c: { j: number }): number { return this.z - this.face * (c.j + 0.5) * U }

  /** What a thing at a point of the world falls on, if no wall is in its way: the deck, or the ground. */
  floorAt(x: number, y: number, z: number): number {
    const d = this.deck
    return d && Math.abs(x - this.x) < d.half && z < d.front && z > d.back && y > this.y - 1.2 ? this.y : 0
  }

  /** The module standing at a point of the world, or null. */
  cellAt(x: number, y: number, z: number): Cell | null {
    const j = Math.floor((this.z - z) * this.face / U), k = Math.floor((y - this.y) / U)
    if (j < 0 || j >= this.deep || k < 0 || k >= this.levels) return null
    const i = Math.floor((x - this.x) / U + this.wide / 2)
    return this.get(i, j, k)
  }

  /** How far a point is from a roof's shape (0: in it). */
  private off(c: Cell, x: number, y: number, z: number): number {
    const h = y - this.foot(c), size = c.size ?? 1
    const high = capHeight(c.cap!, size), dy = Math.max(0, -h, h - high), at = Math.max(0, Math.min(high, h))
    const dx = Math.abs(x - this.cx(c)), dz = Math.abs(z - this.cz(c))
    const w = capWidth(c.cap!, at, size)
    // Round ones are round, the balcony is square, and a house is as deep all the way up
    const out = c.cap === 'gable' ? Math.hypot(Math.max(0, dx - w), Math.max(0, dz - 2 * size))
      : c.cap === 'roof' ? Math.hypot(Math.max(0, dx - w), Math.max(0, dz - w))
        : Math.max(0, Math.hypot(dx, dz) - w)
    return Math.hypot(out, dy)
  }

  /** The roof standing at a point of the world, or null. */
  capAt(x: number, y: number, z: number, pad = 0): Cell | null {
    for (const c of this.caps) {
      const far = U * (c.size ?? 1) * 1.25
      if (c.state === 'stands' && y > this.foot(c) - pad && Math.abs(z - this.cz(c)) < far && Math.abs(x - this.cx(c)) < far && this.off(c, x, y, z) <= pad) return c
    }
    return null
  }

  /** The roof on a storey, or null. */
  capOn(c: Cell): Cell | null {
    return this.caps.find(o => o.state === 'stands' && o.i === c.i && o.j === c.j && o.k === c.k + 1) ?? null
  }

  /** How high it is (m over its foot), with the lower half of its hats. */
  get high(): number { return Math.max(this.levels * U, ...this.caps.map(c => c.k * U + ((c.size ?? 1) < COVERS ? 0 : capHeight(c.cap!, c.size) * 0.45))) }

  /** How far it reaches to a side from its middle (m). */
  get half(): number { return Math.max(...this.cells.map(c => Math.abs(this.cx(c) - this.x) + U / 2)) }

  /** How high it is to its highest tip (m over its foot). */
  get peak(): number { return Math.max(this.levels * U, ...this.caps.map(c => c.k * U + capHeight(c.cap!, c.size))) }

  /** The roof that lies over a storey, or null: its own, or a big hat from beside it. */
  covered(c: Cell): Cell | null {
    return this.caps.find(o => o.state === 'stands' && o.k === c.k + 1 && (o.i === c.i && o.j === c.j
      || (o.size ?? 1) >= COVERS && Math.abs(o.i - c.i) <= 1 && Math.abs(o.j - c.j) <= 1)) ?? null
  }

  /** How far somebody on a storey steps up and out, where a big hat's deck lies on it and its room is behind them (m). */
  brim(c: Cell): { up: number; out: number } {
    const hat = this.covered(c), size = hat?.size ?? 1
    return hat && size >= COVERS && hat.j > c.j ? { up: 0.21 * size, out: Math.max(0, 2.15 * size - U * (hat.j - c.j)) + 0.1 } : { up: 0, out: 0 }
  }

  /** Roofs with nothing under them any more. */
  bare(): Cell[] {
    return this.caps.filter(c => c.state === 'stands' && !this.get(c.i, c.j, c.k - 1))
  }

  /** Storeys standing in a column, from the ground up to the first gap. */
  columnHeight(i: number, j: number): number {
    let k = 0
    while (this.get(i, j, k)) k++
    return k
  }

  /** The highest module standing in a column, or null. */
  topOf(i: number, j: number): Cell | null {
    for (let k = this.levels - 1; k >= 0; k--) {
      const c = this.get(i, j, k)
      if (c) return c
    }
    return null
  }

  get standing(): number {
    let n = 0
    for (const c of this.cells) if (c.state === 'stands') n++
    return n
  }

  /** How much of it stands (1: all). */
  get share(): number { return this.total ? this.standing / this.total : 0 }

  /**
   * A blast at a point: `power` to the frame it goes off in, less to those
   * around it, nothing past `radius`. Gives back every module it reached.
   */
  blast(x: number, y: number, z: number, power: number, radius: number): Hit[] {
    const out: Hit[] = []
    for (const c of this.cells) {
      if (c.state !== 'stands') continue
      // From the point to the module's box, not to its middle: a ball between two hurts both.
      const dx = Math.max(0, Math.abs(x - this.cx(c)) - U / 2)
      const dy = Math.max(0, Math.abs(y - this.cy(c)) - U / 2)
      const dz = Math.max(0, Math.abs(z - this.cz(c)) - U / 2)
      const d = Math.hypot(dx, dy, dz)
      if (d >= radius) continue
      const near = 1 - d / radius
      // (Inside the box: all of it. Outside: at most 70 %, falling with the way.)
      const damage = power * (d < 0.01 ? 1 : 0.7 * near)
      if (damage < 1) continue
      out.push(this.hurt(c, damage))
    }
    for (const c of this.caps) {
      if (c.state !== 'stands') continue
      const d = this.off(c, x, y, z)
      const damage = d >= radius ? 0 : power * (d <= PAD ? 1 : 0.7 * (1 - d / radius))
      if (damage >= 1) out.push(this.hurt(c, damage))
    }
    return out
  }

  /** Take strength from one frame. At nothing it is gone. */
  hurt(c: Cell, damage: number): Hit {
    c.hp -= damage
    if (damage > c.max * 0.18) c.cracked = true
    const killed = c.hp <= 0
    if (killed) this.remove(c, 'gone')
    return { cell: c, damage, killed }
  }

  /** It no longer stands: gone, or on its way down. */
  remove(c: Cell, state: 'falls' | 'gone'): void {
    c.state = state
    const at = this.at(c.i, c.j, c.k)
    if (this.grid[at] === c) this.grid[at] = null
  }

  /** Storeys standing without a gap on top of this one. */
  loadOn(c: Cell): number {
    let n = 0
    for (let k = c.k + 1; this.get(c.i, c.j, k); k++) n++
    return n
  }

  /** Storeys a frame can still carry. */
  bears(c: Cell): number {
    return BEARS_BROKEN + BEARS_WHOLE * Math.max(0, c.hp / c.max)
  }

  /** Weakened frames with more above them than they carry. */
  overloaded(): Cell[] {
    return this.cells.filter(c => c.state === 'stands' && c.hp < c.max * 0.7 && this.loadOn(c) > this.bears(c))
  }

  /** A storey and the ones standing without a gap on top of it. */
  over(c: Cell): Cell[] {
    const out: Cell[] = []
    for (let o = this.get(c.i, c.j, c.k); o; o = this.get(o.i, o.j, o.k + 1)) out.push(o)
    return out
  }

  /** Its foot was shot away: what is over it hangs on its neighbours. (A bridge was built that way.) */
  hangs(c: Cell): boolean {
    return c.k > 0 && !this.get(c.i, c.j, c.k - 1) && this.cells.some(o => o.i === c.i && o.j === c.j && o.k === c.k - 1)
  }

  /** What comes down when a storey gives way, itself first. `torn`: the tower over it is torn off its neighbours too. */
  fallsWith(c: Cell, torn = false): Cell[] {
    const away = torn ? this.over(c) : [c]
    for (const a of away) this.grid[this.at(a.i, a.j, a.k)] = null
    const rest = this.unheld()
    for (const a of away) this.grid[this.at(a.i, a.j, a.k)] = a
    return [...away, ...rest]
  }

  /** Tear the tower over a storey off its neighbours: one piece, with its roof. The storey itself is the caller's. */
  tear(c: Cell): Cell[] {
    const piece = this.over(c).slice(1)
    if (!piece.length) return piece
    const cap = this.capOn(piece[piece.length - 1]!)
    if (cap) piece.push(cap)
    for (const o of piece) this.remove(o, 'falls')
    return piece
  }

  /** The modules nothing holds, and no more: they still stand (see `loosen`). */
  unheld(): Cell[] {
    const held = new Set<Cell>()
    interface Run { cells: Cell[] }
    const runs: Run[] = []
    for (let j = 0; j < this.deep; j++) {
      for (let i = 0; i < this.wide; i++) {
        let k = 0
        for (; this.get(i, j, k); k++) held.add(this.get(i, j, k)!)
        let run: Cell[] = []
        for (; k <= this.levels; k++) {
          const c = this.get(i, j, k)
          if (c) run.push(c)
          else if (run.length) { runs.push({ cells: run }); run = [] }
        }
      }
    }
    // Runs over a gap: they hang on what stands, or on runs that hang themselves.
    let open = runs
    for (;;) {
      const next: Run[] = []
      const now: Cell[] = []
      for (const r of open) {
        const joined = r.cells.filter(c => SIDES.some(([a, b]) => {
          const n = this.get(c.i + a, c.j + b, c.k)
          return !!n && held.has(n)
        })).length
        if (joined * HANG >= r.cells.length) now.push(...r.cells)
        else next.push(r)
      }
      if (!now.length) break
      for (const c of now) held.add(c)
      open = next
    }
    return open.flatMap(r => r.cells)
  }

  /** Take what nothing holds out of the castle, in pieces that hang together. */
  loosen(): Cell[][] {
    const loose = new Set(this.unheld())
    const out: Cell[][] = []
    for (const first of loose) {
      loose.delete(first)
      const piece = [first]
      for (let n = 0; n < piece.length; n++) {
        const c = piece[n]!
        for (const [a, b, h] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
          const o = this.get(c.i + a, c.j + b, c.k + h)
          if (o && loose.has(o)) { loose.delete(o); piece.push(o) }
        }
      }
      out.push(piece)
    }
    for (const p of out) for (const c of p) this.remove(c, 'falls')
    // A roof goes down with its storey; where that was shot away, all alone
    for (const cap of this.bare()) {
      const piece = out.find(p => p.some(c => c.i === cap.i && c.j === cap.j && c.k === cap.k - 1))
      if (piece) piece.push(cap); else out.push([cap])
      this.remove(cap, 'falls')
    }
    return out
  }

  /**
   * The first module or roof on the way from a to b, and where the way enters it.
   * Steps finely enough that no corner is jumped (a ball moves ~1 unit a step).
   */
  strike(ax: number, ay: number, az: number, bx: number, by: number, bz: number): { cell: Cell; x: number; y: number; z: number } | null {
    const len = Math.hypot(bx - ax, by - ay, bz - az)
    const n = Math.max(1, Math.ceil(len / 0.25))
    for (let s = 0; s <= n; s++) {
      const t = s / n
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t
      const cell = this.cellAt(x, y, z) ?? this.capAt(x, y, z, PAD)
      if (cell) return { cell, x, y, z }
    }
    return null
  }
}
