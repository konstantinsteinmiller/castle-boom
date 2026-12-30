import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three'
import { mulberry32, type Rng } from '../world/rng'
import type { Chunk } from './chunks'
import type { Debris } from './debris'
import { BRICK_W, bricksOf, kitMaterial, models, part, type PartId } from './kit'
import { deeper, stoneOf } from './kitPainted'
import { LEDGE, THICK } from './shape'
import { roomAt } from './rooms'
import { Structure, U, type Cell } from './structure'
import { FORT_COLOR, FORT_ROOF, GIRT_SHOWS, strengthAt, type CastlePlan, type FortPlan, type RoofKind, type Style } from '../data/castles'

/**
 * ─── A building, drawn ───────────────────────────────────────────────────────
 *
 * Puts the kit's parts (`kit.ts`) on a structure's modules and takes them off
 * again: a wall that is hit becomes single bricks, those near the shot fly, and
 * the timber behind shows; a module that breaks is all debris; a piece that
 * falls takes its parts along (their matrices ride the chunk's).
 */

const GONE = new Matrix4().makeScale(0, 0, 0)

/** One part, instanced: places are handed out and given back. */
export class PartPool {
  readonly mesh: InstancedMesh
  private readonly free: number[] = []
  private used = 0

  constructor(name: string, geo: BufferGeometry, mat: Material, readonly max: number) {
    this.mesh = new InstancedMesh(geo, mat, Math.max(1, max))
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.name = name
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.setColorAt(0, new Color('#fff'))
    // (Nothing in it: no draw.)
    this.mesh.visible = false
  }

  get room(): number { return this.max - this.used + this.free.length }

  add(at: Matrix4, color: Color): number {
    const n = this.free.pop() ?? (this.used < this.max ? this.used++ : -1)
    if (n < 0) return -1
    this.mesh.count = this.used
    this.mesh.visible = true
    this.mesh.setMatrixAt(n, at)
    this.mesh.setColorAt(n, color)
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true
    return n
  }

  move(n: number, at: Matrix4): void {
    this.mesh.setMatrixAt(n, at)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  drop(n: number): void {
    this.mesh.setMatrixAt(n, GONE)
    this.mesh.instanceMatrix.needsUpdate = true
    this.free.push(n)
    this.mesh.visible = this.free.length < this.used
  }
}

export type AnyPart = PartId | 'banner'

/** The pools both buildings draw from. */
export class Kit {
  readonly root = new Group()
  private readonly pools = new Map<AnyPart, PartPool>()

  constructor(need: ReadonlyMap<AnyPart, number>, banner: { geo: BufferGeometry; mat: Material } | null, lean = false) {
    for (const [id, n] of need) {
      const pool = id === 'banner'
        ? new PartPool(id, banner!.geo, banner!.mat, n)
        : new PartPool(id, part(id, lean), kitMaterial(), n)
      this.pools.set(id, pool)
      this.root.add(pool.mesh)
    }
  }

  pool(id: AnyPart): PartPool | undefined { return this.pools.get(id) }
  dispose(): void { for (const p of this.pools.values()) p.mesh.dispose() }
}

/** The way out of a side, 0 +z, 1 +x, 2 -z, 3 -x: each one's right hand is the next. */
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const

interface Item { id: AnyPart; n: number; at: Matrix4; side: number; brick: number; v: number }

export interface Look {
  color: string
  /** The fort's rougher stone, and gun ports in place of windows. */
  stone?: boolean
  roofs?: readonly (readonly [number, number, RoofKind])[]
  /** Walls, windows, battlements and the roofs' colour. */
  style?: Style
  /** A column of the front row with the gate in its foot. */
  gate?: number
  seed?: number
  /** Columns that carry no battlement at the back (the gunner's place). */
  open?: readonly number[]
}

const up = new Vector3(0, 1, 0)
const p1 = new Vector3()
const p2 = new Vector3()
const q1 = new Quaternion()
const s1 = new Vector3()
const m1 = new Matrix4()
const m2 = new Matrix4()
const tint = new Color()
const CREAM = new Color('#fff0d8')
const GREY = new Color('#8d8ba0')
const wood = new Color('#8a5a36')

export class Building {
  private readonly items: Item[][]
  private readonly framed = new Set<number>()
  private readonly base: Color
  /** What its loose stones look like. */
  private readonly stone: Color
  private readonly bricks = bricksOf()
  private readonly roof: Color
  private readonly rng: Rng

  constructor(private readonly kit: Kit, readonly s: Structure, look: Look, private readonly debris: Debris, private readonly thrift: number) {
    this.base = new Color(look.color)
    if (models.painted && look.stone) deeper(this.base)
    this.stone = models.painted ? stoneOf(this.base.clone()) : this.base
    this.roof = new Color(look.style?.roof ?? look.color)
    this.rng = mulberry32(look.seed ?? 1)
    this.items = s.cells.map(() => [])
    for (const c of s.cells) this.dress(c, look)
  }

  /** What a building will need at most, before any pool is made. */
  static need(s: Structure, look: Look, into: Map<AnyPart, number>): void {
    // Dressed on paper: the same choices, counted
    const count = { add: (id: AnyPart) => { into.set(id, (into.get(id) ?? 0) + 1) } }
    const rng = mulberry32(look.seed ?? 1)
    for (const c of s.cells) Building.parts(s, c, look, rng, (id) => count.add(id))
    for (const c of s.cells) count.add(homeOf(c))
  }

  private static open(s: Structure, c: Cell, d: number): boolean {
    const [x, z] = DIRS[d]!
    return !s.get(c.i + x, c.j - z * s.face, c.k)
  }

  /** Every part of one module: which, on which side, shifted how. */
  private static parts(s: Structure, c: Cell, look: Look, rng: Rng, put: (id: AnyPart, side: number, x: number, y: number, z: number, scale?: number) => void): void {
    const front = s.face === 1 ? 0 : 2
    const isTop = !s.get(c.i, c.j, c.k + 1)
    const roof = isTop ? look.roofs?.find(r => r[0] === c.i && r[1] === c.j)?.[2] : undefined
    const sides = [0, 1, 2, 3].filter(d => Building.open(s, c, d))
    const { style } = look
    const girt = !look.stone && c.max >= Building.plain(s) * GIRT_SHOWS
    const strong = girt || style?.wall === 'rock'
    const crown = look.stone ? 'top' : style?.top === 'swallow' ? 'swallow' : style?.top === 'hoard' ? 'hoard' : 'top'
    for (const d of sides) {
      const side = d % 2 === 1
      const isFront = d === front
      const gated = c.j === 0 && look.gate === c.i
      if (isFront && c.k === 0 && gated) put('gate', d, 0, 0, 0)
      else if (look.stone) put(side ? 'stoneSide' : c.i % 3 !== 1 ? 'port' : c.k === 0 && !isFront ? 'gate' : 'stone', d, 0, 0, 0)
      else if (isFront && c.k === 1 && gated) put('face', d, 0, 0, 0)
      else if (girt) put(side ? 'ironSide' : 'iron', d, 0, 0, 0)
      else if (style?.wall === 'rock') put(side ? 'rockSide' : 'rock', d, 0, 0, 0)
      // (A house of timber stands on a storey of brick.)
      else if (style?.wall === 'plaster' && c.k > 0) put(side ? 'plasterSide' : 'plaster', d, 0, 0, 0)
      else if (style?.slits && (c.k + c.i) % 2) put(side ? 'slitSide' : 'slit', d, 0, 0, 0)
      else put(side ? 'windowSide' : 'window', d, 0, 0, 0)
      const next = (d + 1) % 4
      if (sides.includes(next) && !(style?.wall === 'plaster' && c.k > 0 && !girt && !look.stone)) put('ledgeCorner', d, U / 2, models.painted ? -0.016 * (c.i % 2) : 0, 0) // (two towers that touch at a corner)
      if (c.k === 0 && isFront && !look.stone && c.j === 0 && !gated) {
        if (strong) put('buttress', d, 0, 0, 0)
        else {
          put('spike', d, -1.55, 0, 0, 0.8 + rng() * 0.4)
          if (rng() < 0.7) put('spike', d, 1.5, 0, 0, 0.7 + rng() * 0.4)
        }
      }
      if (isTop && !roof && !(look.open?.includes(c.i) && !isFront)) {
        const lower = !s.get(c.i + DIRS[d]![0], c.j - DIRS[d]![1] * s.face, c.k)
        if (lower) {
          put(`${crown}${side ? 'Side' : ''}`, d, 0, U, 0)
          if (sides.includes(next)) put(crown === 'hoard' ? 'hoardCorner' : 'topCorner', d, U / 2, U, 0)
          if (isFront && !look.stone) {
            const r = rng()
            if (c.k >= 3 && r < 0.17) put('banner', d, 0, 3.7, 0)
            else if (r < 0.85) { put('pennant', d, -1.05, 3.62, 0); put('pennant', d, 1.05, 3.62, 0) }
          }
        }
      }
    }
    if (look.gate === c.i && c.j === 0 && c.k === 1) put('banner', front, 0, 3.3, 0)
    // A bridge's underside: nothing was ever under it
    if (c.k > 0 && !s.get(c.i, c.j, c.k - 1)) put('vault', 0, 0, 0, -U / 2)
    if (isTop) put(roof ?? 'floor', 0, 0, U, -U / 2)
  }
  /** The strength of a frame nobody girt: the highest storey's. */
  private static plain(s: Structure): number {
    let least = plains.get(s)
    if (least === undefined) { least = Math.min(...s.cells.map(c => c.max)); plains.set(s, least) }
    return least
  }

  /** The place of a side: its middle at the storey's foot, z out of the wall. */
  private place(c: Cell, d: number, out = new Matrix4()): Matrix4 {
    const [x, z] = DIRS[d]!
    q1.setFromAxisAngle(up, d * Math.PI / 2)
    p1.set(this.s.cx(c) + x * U / 2, c.k * U, this.s.cz(c) + z * U / 2)
    return out.compose(p1, q1, s1.set(1, 1, 1))
  }

  private put(c: Cell, id: AnyPart, side: number, at: Matrix4, color: Color, brick = -1, v = 1): boolean {
    const n = this.kit.pool(id)?.add(at, color) ?? -1
    if (n < 0) return false
    this.items[c.id]!.push({ id, n, at, side, brick, v })
    return true
  }

  private dress(c: Cell, look: Look): void {
    const v = 0.96 + 0.08 * (((c.i * 7 + c.j * 13 + c.k * 5) % 9) / 8)
    Building.parts(this.s, c, look, this.rng, (id, side, x, y, z, scale = 1) => {
      const at = this.place(c, side)
      at.multiply(m1.makeTranslation(x, y, z))
      if (scale !== 1) at.multiply(m1.makeScale(1, scale, 1))
      this.put(c, id, side, at, this.shade(id, v), -1, v)
    })
  }

  /** What a part is tinted with: most in the castle's colour, timber and plaster in their own. */
  private shade(id: AnyPart, v: number): Color {
    // (The painted parts know for themselves what is stone, oak or cloth.)
    if (models.painted) return id === 'banner' ? white : tint.copy(ROOFS.has(id) ? this.roof : this.base).multiplyScalar(v)
    if (id === 'banner' || id === 'vault' || id.startsWith('hoard')) return white
    if (ROOFS.has(id)) return tint.copy(this.roof).multiplyScalar(v)
    if (id.startsWith('plaster')) return tint.copy(this.base).lerp(CREAM, 0.74).multiplyScalar(v)
    if (id.startsWith('iron')) return tint.copy(this.base).lerp(GREY, 0.62).multiplyScalar(v)
    return tint.copy(this.base).multiplyScalar(v)
  }

  /** The timber inside a module shows from now on, and who lived there. */
  private frame(c: Cell): void {
    if (this.framed.has(c.id)) return
    this.framed.add(c.id)
    m1.makeTranslation(this.s.cx(c), c.k * U, this.s.cz(c))
    this.put(c, homeOf(c), -1, m1.clone(), white)
  }

  private around(c: Cell): Cell[] {
    return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
      .map(([a, b, h]) => this.s.get(c.i + a!, c.j + b!, c.k + h!)).filter((o): o is Cell => !!o)
  }

  private takeItem(c: Cell, n: number): Item {
    const list = this.items[c.id]!
    const it = list[n]!
    this.kit.pool(it.id)!.drop(it.n)
    list[n] = list[list.length - 1]!
    list.pop()
    return it
  }

  /** One brick (or a part's worth of stone) thrown off its place. */
  private fling(at: Matrix4, b: { x: number; y: number; w: number; h: number; ledge: boolean }, ride: Matrix4 | null, v: number, px: number, py: number, pz: number, push: number, vel: Vector3 | null, of = this.stone): void {
    m2.copy(at)
    if (ride) m2.premultiply(ride)
    p2.set(b.x, b.y, -THICK / 2).applyMatrix4(m2)
    m2.decompose(p1, q1, s1)
    let vx = 0, vy = 0, vz = 0
    if (push) {
      const dx = p2.x - px, dy = p2.y - py, dz = p2.z - pz
      const d = Math.max(0.6, Math.hypot(dx, dy, dz))
      const f = push * (0.5 + 0.9 * Math.random()) / (0.6 + d * 0.45)
      vx = dx / d * f; vy = dy / d * f + push * 0.3 * Math.random(); vz = dz / d * f
      // Out of the wall rather than into it
      p1.set(0, 0, 1).transformDirection(m2)
      const o = push * (0.35 + 0.6 * Math.random())
      vx += p1.x * o; vz += p1.z * o
    }
    if (vel) { vx += vel.x; vy += vel.y; vz += vel.z }
    const j = 2.2
    tint.copy(of).multiplyScalar(v * (0.82 + 0.3 * Math.random()))
    this.debris.add(p2.x, p2.y, p2.z, vx + (Math.random() - 0.5) * j, vy + (Math.random() - 0.5) * j, vz + (Math.random() - 0.5) * j,
      b.w * 0.96, b.h * 0.94, b.ledge ? THICK + LEDGE : THICK, tint, q1)
  }

  /**
   * A blast at a point, `radius` wide: walls of the module open into bricks, those
   * near it fly. `push`: how hard.
   */
  crack(c: Cell, x: number, y: number, z: number, radius: number, push: number): void {
    this.frame(c)
    const list = this.items[c.id]!
    for (let n = list.length - 1; n >= 0; n--) {
      const it = list[n]!
      if (it.side < 0 || it.id === 'floor' || it.id === 'vault' || ROOFS.has(it.id)) continue
      if (it.brick >= 0) {
        const b = this.bricks[it.brick]!
        // (A brick's own matrix is already its middle.)
        p2.setFromMatrixPosition(it.at)
        if (p2.distanceTo(p1.set(x, y, z)) < radius * (0.7 + 0.45 * Math.random())) {
          const got = this.takeItem(c, n)
          this.fling(this.place(c, got.side, new Matrix4()), b, null, got.v, x, y, z, push, null)
        }
        continue
      }
      const isWall = WALLS.has(it.id)
      const near = p2.setFromMatrixPosition(it.at).distanceTo(p1.set(x, y, z)) < radius + (isWall ? 2.6 : 0.4)
      if (!near) continue
      this.takeItem(c, n)
      if (!isWall) {
        for (let k = 0; k < 2; k++) this.fling(it.at, { x: (k - 0.5) * 0.9, y: 0, w: 0.8, h: 0.5, ledge: false }, null, it.v, x, y, z, push, null)
        continue
      }
      for (let k = 0; k < this.bricks.length; k++) {
        const b = this.bricks[k]!
        p2.set(b.x, b.y, 0).applyMatrix4(it.at)
        const flies = p2.distanceTo(p1.set(x, y, z)) < radius * (0.7 + 0.45 * Math.random())
        if (!flies) {
          const v = it.v * (0.88 + 0.12 * (((k * 7 + c.id * 3) % 11) / 10))
          const dz = b.ledge ? (LEDGE - THICK) / 2 : -THICK / 2
          m1.makeTranslation(b.x, b.y, dz).multiply(m2.makeScale(b.w - 0.05, b.h - 0.04, b.ledge ? THICK + LEDGE : THICK))
          tint.copy(this.stone).multiplyScalar(b.ledge ? v * 0.68 : v)
          if (this.put(c, 'brick', it.side, it.at.clone().multiply(m1), tint, k, v)) continue
        }
        if (flies || k % 3 === 0) this.fling(it.at, b, null, it.v, x, y, z, push, null)
      }
    }
  }

  /** The module is no more: all its parts are debris. `ride`: the piece it fell with. */
  shatter(c: Cell, x: number, y: number, z: number, push: number, ride: Matrix4 | null = null, vel: Vector3 | null = null): void {
    const list = this.items[c.id]!
    while (list.length) {
      const it = this.takeItem(c, list.length - 1)
      if (it.brick >= 0) {
        this.fling(this.place(c, it.side, new Matrix4()), this.bricks[it.brick]!, ride, it.v, x, y, z, push, vel)
      } else if (WALLS.has(it.id)) {
        for (let k = 0; k < this.bricks.length; k++) if (Math.random() < this.thrift) this.fling(it.at, this.bricks[k]!, ride, it.v, x, y, z, push, vel)
      } else if (it.side < 0) this.timber(c, ride, x, y, z, push, vel)
      else if (ROOFS.has(it.id)) {
        for (let k = 0; k < 34 * this.thrift; k++) {
          this.fling(it.at, { x: (Math.random() - 0.5) * 4, y: 0.5 + Math.random() * 4.5, w: 0.95, h: 0.8, ledge: false }, ride, it.v, x, y, z, push, vel, this.roof)
        }
        this.timber(c, ride, x, y, z, push, vel)
      } else if (TOPS.has(it.id)) {
        for (let k = 0; k < 4; k++) this.fling(it.at, { x: -1.5 + k, y: 0.6, w: 0.85, h: 0.6, ledge: false }, ride, it.v, x, y, z, push, vel, it.id.startsWith('hoard') ? wood : this.stone)
      } else if (it.id === 'vault') this.timber(c, ride, x, y, z, push * 0.6, vel)
      else if (it.id !== 'floor') {
        this.fling(it.at, { x: 0, y: 0, w: BRICK_W * 0.6, h: 0.4, ledge: false }, ride, it.v * 0.8, x, y, z, push, vel)
      }
    }
    if (!this.framed.has(c.id)) this.timber(c, ride, x, y, z, push, vel)
    if (!ride) for (const o of this.around(c)) this.frame(o)
  }

  private timber(c: Cell, ride: Matrix4 | null, x: number, y: number, z: number, push: number, vel: Vector3 | null): void {
    const n = Math.max(2, Math.round(7 * this.thrift))
    for (let k = 0; k < n; k++) {
      p2.set(this.s.cx(c) + (Math.random() - 0.5) * 2.8, c.k * U + 0.4 + Math.random() * 3, this.s.cz(c) + (Math.random() - 0.5) * 2.8)
      if (ride) p2.applyMatrix4(ride)
      const dx = p2.x - x, dy = p2.y - y, dz = p2.z - z
      const d = Math.max(0.8, Math.hypot(dx, dy, dz))
      const f = push * (0.3 + 0.5 * Math.random()) / (0.7 + d * 0.3)
      const upright = k % 2
      // Mostly timber; now and then a blanket, a shield, somebody's Sunday coat
      tint.copy(k % 5 === 4 ? HOME[c.id % HOME.length]! : wood).multiplyScalar(0.7 + 0.5 * Math.random())
      this.debris.add(p2.x, p2.y, p2.z, dx / d * f + (vel?.x ?? 0), dy / d * f + push * 0.25 * Math.random() + (vel?.y ?? 0), dz / d * f + (vel?.z ?? 0),
        upright ? 0.3 : 1.6 + Math.random() * 1.4, upright ? 1.6 + Math.random() * 1.4 : 0.3, 0.32, tint, null, 0.6)
    }
  }

  /** What comes loose shows its timber, and so does what it leaves standing. */
  tear(piece: readonly Cell[]): void {
    for (const c of piece) this.frame(c)
    for (const c of piece) for (const o of this.around(c)) this.frame(o)
  }

  /** The parts of a falling piece ride along. */
  carry(chunk: Chunk): void {
    for (const c of chunk.cells) {
      for (const it of this.items[c.id]!) this.kit.pool(it.id)!.move(it.n, m1.multiplyMatrices(chunk.matrix, it.at))
    }
  }
}

const white = new Color('#fff')
const HOME = ['#d8344a', '#3a6ad0', '#f4ead8', '#e0a838'].map(c => new Color(c))
const plains = new WeakMap<Structure, number>()
const homeOf = (c: Cell): PartId => `room${roomAt(c.i, c.j, c.k) as 0}`
const ROOFS: ReadonlySet<AnyPart> = new Set<AnyPart>(['roof', 'cone', 'dome', 'gable'])
const TOPS: ReadonlySet<AnyPart> = new Set<AnyPart>(['top', 'topSide', 'swallow', 'swallowSide', 'hoard', 'hoardSide'])
const WALLS: ReadonlySet<AnyPart> = new Set<AnyPart>([
  'face', 'faceSide', 'window', 'windowSide', 'slit', 'slitSide', 'plaster', 'plasterSide', 'rock', 'rockSide', 'iron', 'ironSide', 'gate', 'stone', 'stoneSide', 'port'
])

/** The castle of a plan, and how it is dressed. */
export const castleOf = (p: CastlePlan): Structure => new Structure(p.heights, (k, levels) => strengthAt(p, k, levels), 0, 0, 1, p.gaps)
export const lookOf = (p: CastlePlan): Look => ({ color: p.color, roofs: p.roofs, style: p.style, gate: p.gate, seed: p.n })
/** The player's own: open at the back where the gun and its crew stand. */
export const fortLook = (f: FortPlan): Look => {
  const wide = f.heights[0]!.length
  return { color: FORT_COLOR, stone: true, seed: 3, open: [wide / 2 - 1, wide / 2], roofs: f.roofs, style: { wall: 'brick', top: 'merlon', slits: false, roof: FORT_ROOF } }
}
