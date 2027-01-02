import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Sphere, Vector3, type BufferGeometry, type Material, type MeshLambertMaterial } from 'three'
import { mulberry32, type Rng } from '../world/rng'
import type { Debris } from './debris'
import { BRICK_W, bricksOf, isBig, kitMaterial, models, part, type PartId } from './kit'
import { deeper, stoneOf } from './kitPainted'
import { LEDGE, THICK } from './shape'
import { roomAt } from './rooms'
import { inView, type Sight } from './sight'
import { Structure, U, capHeight, capWidth, type Cell } from './structure'
import { FORT_COLOR, FORT_ROOF, GIRT_SHOWS, lowHolds, strengthAt, type CastlePlan, type FortPlan, type Style } from '../data/castles'

/**
 * ─── A building, drawn ───────────────────────────────────────────────────────
 *
 * Puts the kit's parts (`kit.ts`) on a structure's modules and takes them off
 * again: a wall that is hit becomes single bricks, those near the shot fly, and
 * the timber behind shows; a module that breaks is all debris; a piece that
 * falls takes its parts along (their matrices ride the chunk's).
 *
 * A castle on wheels or in the air moves as a whole: its parts' places are its own
 * (x and y from where `Structure` has its foot now), and `Kit.root` carries them all.
 */

/** Seen from so far behind its own plane (m) a wall shows nothing but, past a free edge, a little of its ledge. */
const BEHIND = 0.7
/** Seen so much from the side (metres aside a metre behind), that little is worth drawing. */
const ASIDE = 0.1
/** What a wall with nothing open behind it is: closed, and which of its two edges has no wall beside it. */
const CLOSED = 2, LEFT_FREE = 4, RIGHT_FREE = 8
/** x y z r of the ball round it, the plane of its front (nx ny nz d), and the one across its middle. */
const ROUND = 12

/**
 * One part, instanced: places are handed out and given back. `cull` puts those the
 * camera sees first in the buffers and draws no others; the shadows' own pass gets all.
 */
export class PartPool {
  readonly mesh: InstancedMesh
  private readonly free: number[] = []
  private used = 0
  private readonly at: Float32Array
  private readonly tints: Float32Array
  private readonly round: Float32Array
  /** 0: nothing there; 1: a part; from 2 on: a wall whose back cannot be seen, and its free edges. */
  private readonly state: Uint8Array
  private readonly shown: Uint8Array
  private dirty = true
  /** How many are in the buffers: more than are drawn where shadows need them too. */
  private all = 0
  private readonly ball = new Sphere()

  constructor(name: string, geo: BufferGeometry, mat: Material, readonly max: number) {
    const n = Math.max(1, max)
    this.mesh = new InstancedMesh(geo, mat, n)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.name = name
    // (For the list of what is drawn)
    this.mesh.userData.part = name
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.setColorAt(0, new Color('#fff'))
    // (Nothing in it: no draw.)
    this.mesh.visible = false
    this.at = new Float32Array(n * 16)
    this.tints = new Float32Array(n * 3)
    this.round = new Float32Array(n * ROUND)
    this.state = new Uint8Array(n)
    this.shown = new Uint8Array(n)
    geo.computeBoundingSphere()
    let drawn = 0
    this.mesh.onBeforeShadow = () => { drawn = this.mesh.count; this.mesh.count = Math.max(drawn, this.all) }
    this.mesh.onAfterShadow = () => { this.mesh.count = drawn }
  }

  get room(): number { return this.max - this.used + this.free.length }

  add(at: Matrix4, color: Color, closed = 0): number {
    const n = this.free.pop() ?? (this.used < this.max ? this.used++ : -1)
    if (n < 0) return -1
    this.state[n] = closed || 1
    color.toArray(this.tints, n * 3)
    this.move(n, at)
    return n
  }

  move(n: number, at: Matrix4): void {
    at.toArray(this.at, n * 16)
    // (Across its width and height, whatever its size.)
    const e = at.elements, nx = e[1]! * e[6]! - e[2]! * e[5]!, ny = e[2]! * e[4]! - e[0]! * e[6]!, nz = e[0]! * e[5]! - e[1]! * e[4]!, l = Math.hypot(nx, ny, nz) || 1
    const r = this.round, o = n * ROUND, { center, radius } = this.ball.copy(this.mesh.geometry.boundingSphere!).applyMatrix4(at)
    r[o] = center.x; r[o + 1] = center.y; r[o + 2] = center.z; r[o + 3] = radius
    r[o + 4] = nx / l; r[o + 5] = ny / l; r[o + 6] = nz / l
    r[o + 7] = (nx * e[12]! + ny * e[13]! + nz * e[14]!) / l - BEHIND
    r[o + 8] = e[0]!; r[o + 9] = e[1]!; r[o + 10] = e[2]!
    r[o + 11] = e[0]! * e[12]! + e[1]! * e[13]! + e[2]! * e[14]!
    this.dirty = true
  }

  /** There is a hole by it: seen from behind too from now on. */
  open(n: number): void { if (this.state[n]) this.state[n] = 1 }

  /** Its colour, times this. */
  tone(n: number, r: number, g: number, b: number): void {
    this.tints[n * 3]! *= r; this.tints[n * 3 + 1]! *= g; this.tints[n * 3 + 2]! *= b
    this.dirty = true
  }

  drop(n: number): void {
    this.state[n] = 0
    this.free.push(n)
    this.dirty = true
  }

  /** Written anew next time. */
  touch(): void { this.dirty = true }

  private sees(n: number, sight: Sight): boolean {
    const r = this.round, o = n * ROUND, { eye } = sight
    const state = this.state[n]!
    if (state > 1) {
      const front = r[o + 4]! * eye.x + r[o + 5]! * eye.y + r[o + 6]! * eye.z - r[o + 7]!
      if (front < 0) {
        const side = r[o + 8]! * eye.x + r[o + 9]! * eye.y + r[o + 10]! * eye.z - r[o + 11]!
        if (!(state & (side < 0 ? LEFT_FREE : RIGHT_FREE)) || Math.abs(side) - U / 2 < ASIDE * -front) return false
      }
    }
    return inView(sight, r[o]!, r[o + 1]!, r[o + 2]!, r[o + 3]!)
  }

  /** Before a picture. No `sight`: all of it is drawn. Buffers are written only when something came, went or moved. */
  cull(sight: Sight | null, shadows: boolean): void {
    const { state, shown, used } = this
    let stale = this.dirty
    for (let n = 0; n < used; n++) {
      const s = state[n] && (!sight || this.sees(n, sight)) ? 1 : 0
      if (shown[n] !== s) { shown[n] = s; stale = true }
    }
    if (!stale) return
    this.dirty = false
    const m = this.mesh.instanceMatrix, c = this.mesh.instanceColor!
    let k = 0, drawn = 0
    for (let pass = 1; pass >= (shadows ? 0 : 1); pass--) {
      for (let n = 0; n < used; n++) {
        if (!state[n] || shown[n] !== pass) continue
        for (let i = 0; i < 16; i++) m.array[k * 16 + i] = this.at[n * 16 + i]!
        for (let i = 0; i < 3; i++) c.array[k * 3 + i] = this.tints[n * 3 + i]!
        k++
      }
      if (pass) drawn = k
    }
    this.all = k
    this.mesh.count = drawn
    this.mesh.visible = k > 0
    if (!k) return
    m.clearUpdateRanges(); m.addUpdateRange(0, k * 16)
    c.clearUpdateRanges(); c.addUpdateRange(0, k * 3)
    m.needsUpdate = c.needsUpdate = true
  }
}

export type AnyPart = PartId | 'banner'

/** The pools both buildings draw from. */
export class Kit {
  readonly root = new Group()
  private lit = false
  private readonly pools = new Map<AnyPart, PartPool>()

  constructor(need: ReadonlyMap<AnyPart, number>, private readonly banner: { geo: BufferGeometry; mat: MeshLambertMaterial } | null, readonly lean = false) {
    for (const [id, n] of need) {
      const pool = id === 'banner'
        ? new PartPool(id, banner!.geo, banner!.mat, n)
        : new PartPool(id, part(id, lean), kitMaterial(lean), n)
      this.pools.set(id, pool)
      this.root.add(pool.mesh)
    }
  }

  pool(id: AnyPart): PartPool | undefined { return this.pools.get(id) }

  /** Before every picture: only what the camera sees is drawn. `shadows`: the rest still throws them. */
  cull(sight: Sight | null = null, shadows = false): void {
    const { x, y } = this.root.position
    sight &&= sight.off(x, y)
    for (const p of this.pools.values()) {
      if (shadows !== this.lit) p.touch()
      p.cull(sight, shadows)
    }
    this.lit = shadows
  }

  dispose(): void {
    for (const p of this.pools.values()) p.mesh.dispose()
    // (Painted for this castle alone; all else is shared.)
    this.banner?.geo.dispose()
    this.banner?.mat.map?.dispose()
    this.banner?.mat.dispose()
  }
}

/** The way out of a side, 0 +z, 1 +x, 2 -z, 3 -x: each one's right hand is the next. */
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const

interface Item { id: AnyPart; n: number; at: Matrix4; side: number; brick: number; v: number }

export interface Look {
  color: string
  /** The fort's rougher stone, and gun ports in place of windows. */
  stone?: boolean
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
  /** Modules one could look into through a hole near them. */
  private readonly bared = new Set<number>()
  private readonly base: Color
  /** What its loose stones look like. */
  private readonly stone: Color
  private readonly bricks: ReturnType<typeof bricksOf>
  private readonly roof: Color
  private readonly rng: Rng

  constructor(private readonly kit: Kit, readonly s: Structure, look: Look, private readonly debris: Debris, private readonly thrift: number) {
    this.bricks = bricksOf(kit.lean)
    this.base = new Color(look.color)
    if (models.painted && look.stone) deeper(this.base)
    this.stone = models.painted ? stoneOf(this.base.clone()) : this.base
    this.roof = new Color(look.style?.roof ?? look.color)
    this.rng = mulberry32(look.seed ?? 1)
    this.items = [...s.cells, ...s.caps].map(() => [])
    for (const c of [...s.cells, ...s.caps]) this.dress(c, look)
  }

  /** What a building will need at most, before any pool is made. */
  static need(s: Structure, look: Look, into: Map<AnyPart, number>, lean = false): void {
    // Dressed on paper: the same choices, counted
    const count = { add: (id: AnyPart) => { into.set(id, (into.get(id) ?? 0) + 1) } }
    const rng = mulberry32(look.seed ?? 1)
    for (const c of [...s.cells, ...s.caps]) Building.parts(s, c, look, rng, (id) => count.add(id))
    for (const c of s.cells) count.add(homeOf(c, lean))
  }

  private static open(s: Structure, c: Cell, d: number): boolean {
    const [x, z] = DIRS[d]!
    return !s.get(c.i + x, c.j - z * s.face, c.k)
  }

  /** Every part of one module: which, on which side, shifted how. */
  private static parts(s: Structure, c: Cell, look: Look, rng: Rng, put: (id: AnyPart, side: number, x: number, y: number, z: number, scale?: number) => void): void {
    if (c.cap) { put(c.cap, 0, 0, HAIR(), -U / 2, c.size); return }
    const front = s.face === 1 ? 0 : 2
    const isTop = !s.get(c.i, c.j, c.k + 1)
    const roof = isTop && s.covered(c)
    const sides = [0, 1, 2, 3].filter(d => Building.open(s, c, d))
    const { style } = look
    const girt = !look.stone && Building.held(s, c) >= Building.plain(s) * GIRT_SHOWS
    const strong = girt || style?.wall === 'rock'
    const crown = look.stone ? 'top' : style?.top === 'swallow' ? 'swallow' : style?.top === 'hoard' ? 'hoard' : 'top'
    for (const d of sides) {
      const side = d % 2 === 1
      const isFront = d === front
      const gated = c.j === 0 && look.gate === c.i
      // Every other block has a window or a loop: they are a fifth to a half of a wall's triangles
      const holed = (c.i + c.j + c.k) % 2 === 1
      if (isFront && c.k === 0 && gated) put('gate', d, 0, 0, 0)
      else if (look.stone) put(side ? 'stoneSide' : c.i % 3 !== 1 ? 'port' : c.k === 0 && !isFront ? 'gate' : 'stone', d, 0, 0, 0)
      else if (isFront && c.k === 1 && gated) put('face', d, 0, 0, 0)
      else if (girt) put(`${holed ? 'iron' : 'blind'}${side ? 'Side' : ''}`, d, 0, 0, 0)
      else if (style?.wall === 'rock') put(`${holed ? 'rock' : 'stone'}${side ? 'Side' : ''}`, d, 0, 0, 0)
      // (A house of timber stands on a storey of brick.)
      else if (style?.wall === 'plaster' && c.k > 0) put(side ? 'plasterSide' : 'plaster', d, 0, 0, 0)
      else put(`${!holed ? 'face' : style?.slits && c.k % 2 ? 'slit' : 'window'}${side ? 'Side' : ''}`, d, 0, 0, 0)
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
          if (sides.includes(next)) put(crown === 'hoard' ? 'hoardCorner' : 'topCorner', d, U / 2, U + HAIR(), 0)
          if (isFront && !look.stone) {
            const r = rng()
            if (c.k >= 3 && r < 0.17) put('banner', d, 0, 3.7, 0)
            else if (r < 0.85) { put('pennant', d, -1.05, 3.62, 0); put('pennant', d, 1.05, 3.62, 0) }
          }
        }
      }
    }
    if (look.gate === c.i && c.j === 0 && c.k === 1) put('banner', front, 0, 3.3, 0)
    // The underside of a bridge or a turret: nothing was ever under it
    if (c.k > 0 && !s.get(c.i, c.j, c.k - 1)) put('vault', 0, 0, 0, -U / 2)
    // (Under a roof too: it can be shot off.)
    if (isTop) put('floor', 0, 0, U, -U / 2)
  }
  /** A frame's strength, as if its column were no low wall. */
  private static held(s: Structure, c: Cell): number { return c.max / (s.face === 1 ? lowHolds(s.heights[c.j]![c.i]!) : 1) }
  /** The strength of a frame nobody girt: the highest storey's. */
  private static plain(s: Structure): number {
    let least = plains.get(s)
    if (least === undefined) { least = Math.min(...s.cells.map(c => Building.held(s, c))); plains.set(s, least) }
    return least
  }

  /** The place of a side: its middle at the storey's foot, z out of the wall. */
  private place(c: Cell, d: number, out = new Matrix4()): Matrix4 {
    const [x, z] = DIRS[d]!
    q1.setFromAxisAngle(up, d * Math.PI / 2)
    p1.set(this.footX(c) + x * U / 2, c.k * U, this.s.cz(c) + z * U / 2)
    return out.compose(p1, q1, s1.set(1, 1, 1))
  }
  /** The middle of a storey's floor, in the castle's own measures. */
  private footX(c: Cell): number { return this.s.cx(c) - this.s.x }

  private put(c: Cell, id: AnyPart, side: number, at: Matrix4, color: Color, brick = -1, v = 1): boolean {
    // (A side's right hand is the next side.)
    const closed = !WALLS.has(id) || this.bared.has(c.id) ? 0
      : CLOSED | (Building.open(this.s, c, (side + 3) % 4) ? LEFT_FREE : 0) | (Building.open(this.s, c, (side + 1) % 4) ? RIGHT_FREE : 0)
    const n = this.kit.pool(id)?.add(at, color, closed) ?? -1
    if (n < 0) return false
    this.items[c.id]!.push({ id, n, at, side, brick, v })
    return true
  }

  private dress(c: Cell, look: Look): void {
    const v = 0.96 + 0.08 * (((c.i * 7 + c.j * 13 + c.k * 5) % 9) / 8)
    Building.parts(this.s, c, look, this.rng, (id, side, x, y, z, scale = 1) => {
      const at = this.place(c, side)
      at.multiply(m1.makeTranslation(x, y, z))
      // (A spike is longer or shorter; a hat is bigger all round.)
      if (scale !== 1) at.multiply(m1.makeScale(c.cap ? scale : 1, scale, c.cap ? scale : 1))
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
    if (c.cap || this.framed.has(c.id)) return
    this.framed.add(c.id)
    this.put(c, homeOf(c, this.kit.lean), -1, new Matrix4().makeTranslation(this.footX(c), c.k * U, this.s.cz(c)), white)
    this.bare(c)
  }

  /** There is a hole here: the walls round it are seen from inside as well. */
  private bare(c: Cell): void {
    for (const o of this.s.cells) {
      if (this.bared.has(o.id) || Math.abs(o.i - c.i) > LOOK_IN || Math.abs(o.j - c.j) > LOOK_IN || Math.abs(o.k - c.k) > LOOK_IN) continue
      this.bared.add(o.id)
      for (const it of this.items[o.id]!) this.kit.pool(it.id)!.open(it.n)
    }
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

  /** Black from the fire that went over it (0..1), or white with frost. */
  scorch(c: Cell, much: number, cold = false): void {
    const k = Math.min(1, much), [r, g, b] = cold ? [1 - 0.25 * k, 1 + 0.06 * k, 1 + 0.35 * k] : [1 - 0.62 * k, 1 - 0.70 * k, 1 - 0.74 * k]
    for (const it of this.items[c.id]!) this.kit.pool(it.id)?.tone(it.n, r, g, b)
  }

  /** One brick (or a part's worth of stone) thrown off its place. */
  private fling(at: Matrix4, b: { x: number; y: number; w: number; h: number; ledge: boolean }, ride: Matrix4 | null, v: number, px: number, py: number, pz: number, push: number, vel: Vector3 | null, of = this.stone): void {
    m2.copy(at)
    if (ride) m2.premultiply(ride); else { m2.elements[12]! += this.s.x; m2.elements[13]! += this.s.y }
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
    if (c.cap) { this.knock(c, x, y, z, push); return }
    this.frame(c)
    // (The blow as the castle measures it.)
    const bx = x - this.s.x, by = y - this.s.y
    const list = this.items[c.id]!
    for (let n = list.length - 1; n >= 0; n--) {
      const it = list[n]!
      if (it.side < 0 || it.id === 'floor' || it.id === 'vault') continue
      if (it.brick >= 0) {
        const b = this.bricks[it.brick]!
        // (A brick's own matrix is already its middle.)
        p2.setFromMatrixPosition(it.at)
        if (p2.distanceTo(p1.set(bx, by, z)) < radius * (0.7 + 0.45 * Math.random())) {
          const got = this.takeItem(c, n)
          this.fling(this.place(c, got.side, new Matrix4()), b, null, got.v, x, y, z, push, null)
        }
        continue
      }
      const isWall = WALLS.has(it.id)
      const near = p2.setFromMatrixPosition(it.at).distanceTo(p1.set(bx, by, z)) < radius + (isWall ? 2.6 : 0.4)
      if (!near) continue
      this.takeItem(c, n)
      if (!isWall) {
        for (let k = 0; k < 2; k++) this.fling(it.at, { x: (k - 0.5) * 0.9, y: 0, w: 0.8, h: 0.5, ledge: false }, null, it.v, x, y, z, push, null)
        continue
      }
      for (let k = 0; k < this.bricks.length; k++) {
        const b = this.bricks[k]!
        p2.set(b.x, b.y, 0).applyMatrix4(it.at)
        const flies = p2.distanceTo(p1.set(bx, by, z)) < radius * (0.7 + 0.45 * Math.random())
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
        this.shingles(c, it, 40 * this.thrift, ride, x, y, z, push, vel)
        this.timber(c, ride, x, y, z, push, vel)
      } else if (TOPS.has(it.id)) {
        for (let k = 0; k < 4; k++) this.fling(it.at, { x: -1.5 + k, y: 0.6, w: 0.85, h: 0.6, ledge: false }, ride, it.v, x, y, z, push, vel, it.id.startsWith('hoard') ? wood : this.stone)
      } else if (it.id === 'vault') this.timber(c, ride, x, y, z, push * 0.6, vel)
      else if (it.id !== 'floor') {
        this.fling(it.at, { x: 0, y: 0, w: BRICK_W * 0.6, h: 0.4, ledge: false }, ride, it.v * 0.8, x, y, z, push, vel)
      }
    }
    if (!c.cap && !this.framed.has(c.id)) this.timber(c, ride, x, y, z, push, vel)
    if (!ride && !c.cap) for (const o of this.around(c)) this.frame(o)
  }

  /** Shingles off a roof, from all round it and all the way up. */
  private shingles(c: Cell, it: Item, n: number, ride: Matrix4 | null, x: number, y: number, z: number, push: number, vel: Vector3 | null): void {
    // (A big hat has more of them, but its place is measured in its own size)
    const high = capHeight(c.cap!)
    for (let k = 0; k < n * (c.size ?? 1); k++) {
      // (More below, where it is wide)
      const h = high * (0.2 + 0.75 * Math.random() * Math.random())
      const at = it.at.clone().multiply(m1.makeRotationY(Math.random() * Math.PI * 2)).multiply(m1.makeTranslation(0, h, capWidth(c.cap!, h)))
      this.fling(at, { x: 0, y: 0, w: 0.95, h: 0.8, ledge: false }, ride, it.v, x, y, z, push, vel, this.roof)
    }
  }

  /** A roof that was hit and holds: shingles fly, and it sits askew from now on. */
  private knock(c: Cell, x: number, y: number, z: number, push: number): void {
    const it = this.items[c.id]![0]
    if (!it) return
    this.shingles(c, it, 12 * this.thrift, null, x, y, z, push, null)
    const foot = c.k * U
    // Away from the blow, and to one side or the other
    const a = Math.atan2(this.s.cx(c) - x, this.s.cz(c) - z) + (0.7 + 0.5 * Math.random()) * (Math.random() < 0.5 ? 1 : -1)
    q1.setFromAxisAngle(p1.set(Math.cos(a), 0, -Math.sin(a)), 0.15 + 0.06 * Math.random())
    const mx = this.footX(c)
    m2.makeTranslation(mx, foot, this.s.cz(c)).multiply(m1.makeRotationFromQuaternion(q1)).multiply(m1.makeTranslation(-mx, -foot, -this.s.cz(c)))
    this.kit.pool(it.id)!.move(it.n, it.at.premultiply(m2))
  }

  private timber(c: Cell, ride: Matrix4 | null, x: number, y: number, z: number, push: number, vel: Vector3 | null): void {
    const n = Math.max(2, Math.round(7 * this.thrift))
    for (let k = 0; k < n; k++) {
      p2.set(this.footX(c) + (Math.random() - 0.5) * 2.8, c.k * U + 0.4 + Math.random() * 3, this.s.cz(c) + (Math.random() - 0.5) * 2.8)
      if (ride) p2.applyMatrix4(ride); else { p2.x += this.s.x; p2.y += this.s.y }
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

  /** The parts of a falling piece ride along (or of a tower that sways). `ride`: from the castle's measures to the world. */
  carry(piece: { readonly cells: readonly Cell[]; readonly ride: Matrix4 }): void {
    m2.makeTranslation(-this.s.x, -this.s.y, 0).multiply(piece.ride)
    for (const c of piece.cells) {
      for (const it of this.items[c.id]!) this.kit.pool(it.id)!.move(it.n, m1.multiplyMatrices(m2, it.at))
    }
  }
}

/** The plain kit's corners and roofs stand this much higher: a tower across the corner has its parapet at the same height. */
const HAIR = (): number => models.painted ? 0 : 0.012
const white = new Color('#fff')
/** So many modules deep one sees into a building through a hole. */
const LOOK_IN = 3
const HOME = ['#d8344a', '#3a6ad0', '#f4ead8', '#e0a838'].map(c => new Color(c))
const plains = new WeakMap<Structure, number>()
/** (Two kinds of room among the big bricks: a draw less for each of the others.) */
const homeOf = (c: Cell, lean: boolean): PartId => isBig(lean) ? (c.k ? 'room0' : 'room5') : `room${roomAt(c.i, c.j, c.k) as 0}`
const ROOFS: ReadonlySet<AnyPart> = new Set<AnyPart>(['roof', 'cone', 'dome', 'gable'])
const TOPS: ReadonlySet<AnyPart> = new Set<AnyPart>(['top', 'topSide', 'swallow', 'swallowSide', 'hoard', 'hoardSide'])
const WALLS: ReadonlySet<AnyPart> = new Set<AnyPart>([
  'face', 'faceSide', 'window', 'windowSide', 'slit', 'slitSide', 'plaster', 'plasterSide', 'rock', 'rockSide', 'iron', 'ironSide', 'blind', 'blindSide', 'gate', 'stone', 'stoneSide', 'port'
])

/** The castle of a plan, and how it is dressed. */
export const castleOf = (p: CastlePlan): Structure => new Structure(p.heights, (k, levels, high) => strengthAt(p, k, levels, high), 0, 0, 1, p.gaps, p.roofs)
/** The player's own, at its place. */
export const fortOf = (f: FortPlan, z: number): Structure => new Structure(f.heights, 100, 0, z, -1, [], f.roofs)
export const lookOf = (p: CastlePlan): Look => ({ color: p.color, style: p.style, gate: p.gate, seed: p.n })
/** The player's own: open at the back where the gun and its crew stand. */
export const fortLook = (f: FortPlan, own = { wall: FORT_COLOR, roof: FORT_ROOF }): Look => {
  const wide = f.heights[0]!.length
  return { color: own.wall, stone: true, seed: 3, open: [wide / 2 - 1, wide / 2], style: { wall: 'brick', top: 'merlon', slits: false, roof: own.roof } }
}
